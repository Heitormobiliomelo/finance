// Histórico da B3 lido direto dos relatórios consolidados mensais (.xlsx) que já estão no Drive.
// Sem script e sem upload extra: cada arquivo novo vira um mês a mais no Explorar e na conferência
// automática de execução. Regras de parsing da skill analise-investimentos (armadilhas já pagas):
// ações alugadas (Doador) somam à custódia; sufixo F (fracionário) cai; renda fixa tem pares de colunas
// MTM e CURVA e um terceiro par sem cabeçalho; linhas "Total" e cabeçalhos repetidos ficam de fora.
import { CFG, DEMO, estado, ler, gravar, mesDoArquivo, baixarArquivo } from "./core.js";
import { lerXlsx } from "./xlsx.js";

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const num = (v) => {
  if (typeof v === "number") return v;
  const t = String(v ?? "").replace(/R\$|\s/g, "");
  if (!t || t === "-") return 0;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : 0;
};
const TICKER = /^[A-Z0-9]{4}\d{1,2}F?$/;
const tickerDe = (produto) => String(produto ?? "").split(" - ")[0].trim().replace(/F$/, "");
const dataIso = (s) => { const m = String(s ?? "").match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };

/** Linhas de dados de uma aba: depois do cabeçalho, sem "Total", sem cabeçalho repetido. */
function tabela(abas, nomeNorm, primeira) {
  const nome = Object.keys(abas).find((k) => norm(k) === nomeNorm);
  if (!nome) return null;
  const linhas = abas[nome];
  const h = linhas.findIndex((l) => norm(l[0]) === norm(primeira));
  if (h < 0) return null;
  const cab = linhas[h].map(norm);
  const dados = [];
  for (const l of linhas.slice(h + 1)) {
    if (norm(l[0]) === norm(primeira)) continue;                       // cabeçalho repetido
    if (l.some((c) => norm(c) === "total") || !String(l[0] ?? "").trim()) continue;
    dados.push(l);
  }
  return { col: (n) => cab.indexOf(norm(n)), dados, cab };
}

/** Resumo de um relatório consolidado mensal da B3. */
export function resumirB3(abas) {
  const rv = new Map();
  const somaRv = (t, nome, classe, qtd, valor, alugado = 0) => {
    const a = rv.get(t) || { t, nome, classe, qtd: 0, valor: 0, alugado: 0 };
    a.qtd += qtd; a.valor += valor; a.alugado += alugado; if (!a.nome) a.nome = nome;
    rv.set(t, a);
  };
  for (const [aba, classe] of [["posicao - acoes", "acao"], ["posicao - bdr", "bdr"], ["posicao - etf", "etf"]]) {
    const tb = tabela(abas, aba, "Produto"); if (!tb) continue;
    const it = tb.col("Código de Negociação"), iq = tb.col("Quantidade"), iv = tb.col("Valor Atualizado");
    for (const l of tb.dados) {
      const t = String(l[it] ?? tickerDe(l[0])).trim().replace(/F$/, "");
      if (t) somaRv(t, String(l[0]).split(" - ").slice(1).join(" - ").trim(), classe, num(l[iq]), num(l[iv]));
    }
  }
  const emp = tabela(abas, "posicao - emprestimos", "Produto");
  if (emp) {
    const inat = emp.col("Natureza"), iq = emp.col("Quantidade"), iv = emp.col("Valor Atualizado");
    for (const l of emp.dados) if (norm(l[inat]) === "doador") {
      const t = tickerDe(l[0]), atual = rv.get(t);
      somaRv(t, String(l[0]).split(" - ").slice(1).join(" - ").trim(), atual?.classe || "acao", num(l[iq]), num(l[iv]), num(l[iq]));
    }
  }
  const rf = [];
  const trf = tabela(abas, "posicao - renda fixa", "Produto");
  if (trf) {
    const iMtm = trf.col("Valor Atualizado MTM"), iCur = trf.col("Valor Atualizado CURVA");
    const ic = trf.col("Código"), ii = trf.col("Indexador"), ive = trf.col("Vencimento"), iq = trf.col("Quantidade"), ie = trf.col("Emissor");
    for (const l of trf.dados) {
      if (!String(l[ic] ?? "").trim()) continue;
      const mtm = num(l[iMtm]), cur = num(l[iCur]), terc = iCur >= 0 ? num(l[iCur + 2]) : 0;
      const [base, valor] = mtm ? ["MTM", mtm] : cur ? ["CURVA", cur] : ["SEM_CABECALHO", terc];
      rf.push({ tipo: String(l[0]).split(" - ")[0].trim(), emissor: String(l[ie] ?? "").trim(), codigo: String(l[ic]).trim(),
        indexador: String(l[ii] ?? "").trim(), venc: dataIso(l[ive]), qtd: num(l[iq]), valor, base });
    }
  }
  const prov = [];
  const tp = tabela(abas, "proventos recebidos", "Produto");
  if (tp) {
    const id = tp.col("Pagamento"), it = tp.col("Tipo de Evento"), iv = tp.col("Valor líquido");
    for (const l of tp.dados) {
      const t = tickerDe(l[0]);
      prov.push({ t, rf: !TICKER.test(t), data: dataIso(l[id]), tipo: String(l[it] ?? "").trim(), valor: num(l[iv]) });
    }
  }
  const neg = [];
  const tn = tabela(abas, "negociacoes", "Código de Negociação");
  if (tn) {
    const ic = tn.col("Quantidade (Compra)"), iv = tn.col("Quantidade (Venda)"), ipc = tn.col("Preço Médio (Compra)"), ipv = tn.col("Preço Médio (Venda)");
    const iIni = tn.col("Período (Inicial)"), iFim = tn.col("Período (Final)");
    const vistos = new Set();
    for (const l of tn.dados) {
      const chave = l.join("|"); if (vistos.has(chave)) continue; vistos.add(chave);   // a B3 às vezes repete o bloco
      neg.push({ t: String(l[0]).trim().replace(/F$/, ""), de: dataIso(l[iIni]), ate: dataIso(l[iFim]) || dataIso(l[iIni]),
        compra: num(l[ic]), venda: num(l[iv]), pmCompra: num(l[ipc]) || null, pmVenda: num(l[ipv]) || null });
    }
  }
  const ativos = [...rv.values()].filter((a) => a.qtd > 0 || a.valor > 0).map((a) => ({ ...a, valor: Math.round(a.valor * 100) / 100 }));
  const tot = {
    rv: ativos.reduce((s, a) => s + a.valor, 0),
    rf: rf.reduce((s, a) => s + a.valor, 0),
    proventos: prov.reduce((s, p) => s + p.valor, 0),
  };
  return { rv: ativos, rf, prov, neg, tot, temNegociacoes: !!tn };
}

// ---------- Carga do histórico (cache por arquivo) ----------
const CHAVE = "b3:historico1";
let carregando = null;

/** Um arquivo por mês: entre cópias do mesmo mês ("(1)", "-1"), a modificada por último. */
function arquivosB3() {
  const fonte = CFG.fontes.find((f) => f.id === "b3_mensal");
  const re = new RegExp(fonte.padrao, "i");
  const porMes = {};
  for (const f of estado.inventario || []) {
    if (!re.test(f.name) || !fonte.pastas.some((p) => f.parents?.includes(p))) continue;
    const mes = mesDoArquivo(fonte, f.name); if (!mes) continue;
    if (!porMes[mes] || String(f.modifiedTime) > String(porMes[mes].modifiedTime)) porMes[mes] = { ...f, mes };
  }
  return Object.values(porMes).sort((a, b) => a.mes.localeCompare(b.mes));
}

async function listaDemo() {
  try { return (await (await fetch(CFG.demo.b3 + "index.json")).json()).map((n) => ({ id: n, name: n, modifiedTime: "demo", mes: mesDoArquivo(CFG.fontes.find((f) => f.id === "b3_mensal"), n) })).filter((f) => f.mes); }
  catch { return []; }
}

/** Lê (com cache) todos os meses da B3. progresso(feitos, total) é chamado a cada arquivo. */
export function historicoB3(progresso = () => { }) {
  return (carregando ||= (async () => {
    const arqs = DEMO ? await listaDemo() : arquivosB3();
    const cache = ler(CHAVE) || {};
    const novo = {}, meses = {};
    let feitos = 0, semSessao = null;
    const fila = [...arqs];
    const trabalhar = async () => {
      while (fila.length) {
        const f = fila.shift(), k = `${f.id}@${f.modifiedTime}`;
        try {
          if (!cache[k]) {
            if (semSessao) throw semSessao;
            const buf = DEMO ? await (await fetch(CFG.demo.b3 + encodeURIComponent(f.name))).arrayBuffer() : await baixarArquivo(f.id, true);
            cache[k] = resumirB3(await lerXlsx(buf));
          }
          novo[k] = cache[k]; meses[f.mes] = { ...cache[k], mes: f.mes, arquivo: f.name };
        } catch (e) { if (e.sessao) semSessao = e; else meses[f.mes] = { mes: f.mes, arquivo: f.name, erro: e.message }; }
        progresso(++feitos, arqs.length);
      }
    };
    await Promise.all(Array.from({ length: 4 }, trabalhar));
    if (!semSessao) gravar(CHAVE, novo);   // só o que ainda existe na nuvem (incompleto: mantém o cache)
    estado.b3 = meses; estado.b3Incompleto = !!semSessao;
    if (semSessao && !Object.keys(meses).length) { estado.b3 = null; throw semSessao; }
    return meses;
  })().finally(() => { carregando = null; }));
}

/** Execuções detectadas para um papel depois de uma data (AAAA-MM-DD), nos meses já lidos. */
export function execucoes(meses, papel, desde) {
  const out = [];
  for (const m of Object.values(meses || {})) for (const n of m.neg || []) {
    if (n.t !== papel) continue;
    if (desde && (n.ate || n.de || `${m.mes}-31`) < desde) continue;
    out.push({ ...n, mes: m.mes });
  }
  return out.sort((a, b) => String(a.de).localeCompare(String(b.de)));
}
