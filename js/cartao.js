// Face Cartão: Mês (fatura contra a meta do mês) · Orçamento (meta volante, placar e motivos) ·
// Parcelas (cauda contratada) · Simular (cortes por categoria contra a meta).
// v0.6: a meta deixa de ser um número fixo. Você define a meta do próximo mês; ela vale até ser mudada
// (meta volante) e cada mês é julgado contra a meta que valia para ele. O plano (R$ 10 mil) e o piso
// estrutural (R$ 8 mil) ficam como referências para ir comprimindo.
import { $, $$, esc, brl, brlD, brlK, brlMil, pctAbs, clsGasto, mesCurto, mesLongo, mesNome, ICONE, abrirSheet, estado, ler, gravar, somaMeses, difMeses, salvarConfig } from "./core.js";
import { barras, kEixo } from "./charts.js";
import { bullet } from "./viz.js";
import { chips, segCard, ligar, ligarIr, ranking, capsulas, metricas, callout, acaoLinha, anel } from "./ui.js";
import { categorizar } from "./taxonomia.js";

const SUBS = [["mes", "Mês"], ["orcamento", "Orçamento"], ["parcelas", "Parcelas"], ["simular", "Simular"]];
const ALIAS = { tendencia: "orcamento", plano: "simular" };   // rotas antigas continuam funcionando
const CORES = { novo: "var(--serie-1)", rigida: "var(--serie-neutra)" };

export function renderCartao(el, subPedido, irSub) {
  const pedido = ALIAS[subPedido] || subPedido;
  const sub = SUBS.some(([k]) => k === pedido) ? pedido : "mes";
  const e = estado.faces.cartao.edicao;
  el.innerHTML = `
    <h1 class="large-title">Cartão</h1>
    <p class="large-sub">Fatura de ${mesLongo(e.edicao)}${e.revisao > 1 ? ` · revisão ${e.revisao}` : ""}</p>
    <div class="seg" role="tablist" aria-label="Seções do cartão">
      ${SUBS.map(([k, r]) => `<button role="tab" data-sub="${k}" aria-selected="${k === sub}">${r}</button>`).join("")}
    </div>
    <div id="cartao-corpo"></div>`;
  $$(".seg button", el).forEach((b) => b.addEventListener("click", () => irSub(b.dataset.sub)));
  ({ mes: telaMes, orcamento: telaOrcamento, parcelas: telaParcelas, simular: telaSimular })[sub]($("#cartao-corpo", el), e);
}

// =====================================================================
// Metas (metas_cartao.json no Drive)
// =====================================================================
/** Plano = meta do report (R$ 10 mil até dez/26); piso = referência estrutural histórica (R$ 8 mil). */
export function metasCartao(e) {
  const cfg = estado.config.metas || {};
  return { plano: e.meta.valor, prazo: e.meta.prazo, piso: e.meta.ref_estrutural ?? null, mensal: cfg.mensal || {} };
}
/** Piso estrutural do plano em vigor: a proporção piso/plano do report aplicada à meta atual, em múltiplos de R$ 50. */
export function pisoDe(e, metaAtual) {
  const { plano, piso } = metasCartao(e);
  if (!piso || !plano) return null;
  return Math.round((metaAtual * (piso / plano)) / 50) * 50;
}
/** Meta que valia para o mês: a última definida até ele; antes de qualquer definição, a do plano. */
export function metaDe(e, ym) {
  const { plano, mensal } = metasCartao(e);
  const k = Object.keys(mensal).filter((x) => x <= ym).sort().pop();
  return k ? mensal[k].valor : plano;
}
function desdeDe(e, ym) {
  const { mensal } = metasCartao(e);
  return Object.keys(mensal).filter((x) => x <= ym).sort().pop() || null;
}
export const proximoMes = (e) => somaMeses(e.edicao, 1);
/** Mês da próxima fatura a julgar: o primeiro cuja fatura ainda não fechou. Quase sempre edição + 1; entre o
 *  fechamento (dia 13) e o report do Cowork (dia 19) essa fatura já fechou (CSV no histórico ou "fechada, sem CSV"
 *  no Open Finance) e a meta, o livre e a projeção passam para a seguinte (v0.9.5). */
export function mesAlvo(e) {
  let m = proximoMes(e);
  const h = estado.historicoCartao || {};
  const fechados = [...Object.keys(h).filter((x) => h[x]?.l?.length), ...(estado.pluggy?.aberta || []).filter((a) => a?.fechada && a.mes).map((a) => a.mes)].sort();
  for (const x of fechados) if (x >= m) m = somaMeses(x, 1);
  return m;
}
/** Horizonte das parcelas: o prazo do plano enquanto ele está à frente; vencido (a partir da fatura de dez/26),
 *  o fim do ano do próximo mês. Sem isso, em janeiro a lista "Até dez/26" ficaria vazia e o pico/libera sem referência. */
export const horizonte = (e) => (e.meta.prazo > e.edicao ? e.meta.prazo : `${proximoMes(e).slice(0, 4)}-12`);
const prazoVencido = (e) => e.meta.prazo <= e.edicao;
function definirMeta(e, ym, valor) {
  const cfg = estado.config.metas || {};
  const mensal = { ...(cfg.mensal || {}), [ym]: { valor: Math.max(0, Math.round(valor / 50) * 50), em: new Date().toISOString() } };
  salvarConfig("metas", { mensal }, `Meta de ${mesCurto(ym)} salva`);
}

const fechados = (e) => (e.serie || []).filter((s) => s.status === "fechado");

/** Comprometido por fatura futura (v0.9.4). O report traz as parcelas calculadas no fechamento de e.edicao; o que
 *  entrou depois (faturas fechadas mais novas no histórico e a fatura aberta do Open Finance) soma por cima:
 *  compra parcelada nova ("Parcela 1/N") distribui as parcelas seguintes nos meses à frente, e o lançado na
 *  própria fatura (à vista + primeira parcela) já conta para ela. Parcela de compra antiga (n > 1) não soma de
 *  novo: já está na cauda do report. Retorna [{ mes, valor, parcelas, lancado, aberta, fechada }] para mês > edição. */
export function compromissos(e) {
  // v0.9.7: as parcelas de cada mês vêm da agenda compra a compra (mesma regra), para o total do gráfico e a
  // lista da fatura serem o mesmo número (a soma das compras do report difere de parcelas_futuras por arredondamento).
  const base = new Map(agendaParcelas(e).meses.map((m) => [m.mes, m.total]));
  const lanc = new Map();
  const h = estado.historicoCartao || {};
  const fontes = Object.keys(h).filter((m) => m > e.edicao && h[m]?.l?.length).sort()
    .map((m) => ({ mes: m, l: h[m].l.map((x) => [x[1], x[2]]), fechada: true }));
  for (const a of estado.pluggy?.aberta || []) {
    if (a?.mes > e.edicao && Array.isArray(a.linhas) && !fontes.some((f) => f.mes === a.mes)) fontes.push({ mes: a.mes, l: a.linhas.map((x) => [x[1], x[2]]), fechada: !!a.fechada });
  }
  for (const f of fontes.sort((a, b) => a.mes.localeCompare(b.mes))) {
    let g = 0;
    for (const [t, v0] of f.l) {
      const v = +v0 || 0, tt = String(t || "");
      if (/^pagamento recebido/i.test(tt)) continue;
      const m = tt.match(/parcela\s+(\d+)\s*\/\s*(\d+)/i);
      if (m && +m[1] > 1) continue;
      g += v;
    }
    lanc.set(f.mes, { g, fechada: f.fechada });
  }
  const meses = [...new Set([...base.keys(), ...lanc.keys()])].filter((m) => m > e.edicao).sort();
  return meses.map((mes) => {
    const parcelas = base.get(mes) || 0, l = lanc.get(mes);
    return { mes, parcelas: Math.round(parcelas), lancado: l ? Math.round(l.g) : 0, valor: Math.round(parcelas + (l ? l.g : 0)), aberta: !!l && !l.fechada, fechada: !!l?.fechada };
  });
}
/** Comprometido de um mês (0 se nada). */
export const comprometido = (e, ym) => compromissos(e).find((p) => p.mes === ym) || { mes: ym, parcelas: 0, lancado: 0, valor: 0, aberta: false, fechada: false };

/** Agenda das parcelas (v0.9.7): cada parcela em cada fatura futura, compra por compra. Mesma regra do
 *  compromissos(): as compras do report (`recorrentes`, ancoradas no mês da última parcela) e as parceladas
 *  depois da edição ("Parcela 1/N" no histórico ou na fatura aberta). O que `parcelas_futuras` tiver a mais que
 *  a soma das compras do report vira a linha "Outras parcelas do report", para o total de cada mês bater com
 *  o comprometido. Retorna { meses: [{ mes, itens, total }], compras: [{ nome, cat, v, fim, N, origem, por }] }. */
// v0.9.9: compra parcelada cancelada. O Nubank devolve o que já cobrou num "Estorno de compra" (muitas vezes sem o
// nome da loja) e apaga as parcelas futuras; o report do mês e o Open Finance continuam projetando todas. Liga o
// estorno à compra pelo valor: estorno = parcela × parcelas já cobradas (1 a 2 meses antes ou no mesmo mês).
const baseNome = (t) => String(t || "").replace(/\s*-?\s*parcela\s+\d+\s*\/\s*\d+\s*$/i, "").replace(/\s+\d+\s*\/\s*\d+\s*$/, "").trim();
const chaveNome = (t) => baseNome(t).toLowerCase().replace(/[^a-z0-9*]/g, "");
export function parcelasCanceladas() {
  const h = estado.historicoCartao || {};
  const fontes = Object.keys(h).filter((m) => h[m]?.l?.length).map((m) => ({ mes: m, l: h[m].l }));
  for (const a of estado.pluggy?.aberta || []) if (a?.mes && Array.isArray(a.linhas) && !fontes.some((f) => f.mes === a.mes)) fontes.push({ mes: a.mes, l: a.linhas });
  fontes.sort((a, b) => a.mes.localeCompare(b.mes));
  const out = [];
  for (const f of fontes) {
    for (const [, t, v0] of f.l) {
      const v = +v0 || 0;
      if (v >= 0 || !/^estorno\b/i.test(String(t || "").trim()) || /\biof\b/i.test(t)) continue;
      const dev = -v, loja = String(t).replace(/^estorno\s+(de\s+)?/i, "").replace(/\s*-\s*nupay$/i, "").trim();
      const generico = !loja || /^compra$/i.test(loja);
      let achou = null;
      for (const g of fontes.filter((x) => x.mes <= f.mes && x.mes >= somaMeses(f.mes, -2)).reverse()) {
        for (const [, tl, vl0] of g.l) {
          const m = String(tl || "").match(/parcela\s+(\d+)\s*\/\s*(\d+)/i), vl = +vl0 || 0;
          if (!m || vl <= 0 || +m[1] >= +m[2]) continue;
          if (!generico && !chaveNome(tl).startsWith(chaveNome(loja).slice(0, 6))) continue;
          if (Math.abs(dev - vl * +m[1]) > 0.05) continue;
          achou = { nome: baseNome(tl), chave: chaveNome(tl), v: vl, n: +m[1], N: +m[2], mes: f.mes, estorno: dev };
          break;
        }
        if (achou) break;
      }
      if (achou && !out.some((x) => x.chave === achou.chave && Math.abs(x.v - achou.v) < 1)) out.push(achou);
    }
  }
  return out;
}
const ehCancelada = (cancel, nome, v) => cancel.find((x) => x.chave === chaveNome(nome) && Math.abs(x.v - v) <= 1);

export function agendaParcelas(e) {
  const porMes = new Map(), compras = [], cancel = parcelasCanceladas(), cortado = {};
  const add = (c, mes, n) => { if (mes <= e.edicao) return; (porMes.get(mes) || porMes.set(mes, []).get(mes)).push({ ...c, n }); c.por[mes] = (c.por[mes] || 0) + c.v; };
  for (const r of e.recorrentes || []) {
    const N = +r.total || 0, v = +r.valor || 0;
    if (!r.fim || !v || r.fim <= e.edicao) continue;
    const x = ehCancelada(cancel, r.estabelecimento, v);
    if (x) { for (let m = somaMeses(e.edicao, 1); m <= r.fim; m = somaMeses(m, 1)) if (m > x.mes) cortado[m] = (cortado[m] || 0) + v; continue; }
    const c = { nome: r.estabelecimento || "Compra parcelada", cat: r.categoria || "", v, fim: r.fim, N, origem: "report", por: {} };
    for (let m = somaMeses(e.edicao, 1); m <= r.fim; m = somaMeses(m, 1)) add(c, m, N ? N - difMeses(m, r.fim) : null);
    compras.push(c);
  }
  const h = estado.historicoCartao || {};
  const fontes = Object.keys(h).filter((m) => m > e.edicao && h[m]?.l?.length).map((m) => ({ mes: m, l: h[m].l }));
  for (const a of estado.pluggy?.aberta || []) {
    if (a?.mes > e.edicao && Array.isArray(a.linhas) && !fontes.some((f) => f.mes === a.mes)) fontes.push({ mes: a.mes, l: a.linhas.map(([d, t, v]) => [d, t, v, categorizar(t)]) });
  }
  for (const f of fontes.sort((a, b) => a.mes.localeCompare(b.mes))) {
    for (const [, t, v0, cat] of f.l) {
      const m = String(t || "").match(/parcela\s+(\d+)\s*\/\s*(\d+)/i), v = +v0 || 0;
      if (!m || +m[1] !== 1 || +m[2] < 2 || !v) continue;
      if (ehCancelada(cancel, t, v)) continue;
      const N = +m[2], fim = somaMeses(f.mes, N - 1);
      const c = { nome: String(t).replace(/\s*-?\s*parcela\s+\d+\s*\/\s*\d+\s*$/i, "").trim(), cat: cat || "", v, fim, N, origem: "nova", desde: f.mes, por: {} };
      for (let k = 1; k < N; k++) add(c, somaMeses(f.mes, k), k + 1);
      compras.push(c);
    }
  }
  for (const p of e.parcelas_futuras || []) {
    if (p.mes <= e.edicao) continue;
    const doReport = (porMes.get(p.mes) || []).filter((x) => x.origem === "report").reduce((s, x) => s + x.v, 0);
    const resto = Math.round((+p.valor || 0) - doReport - (cortado[p.mes] || 0));
    if (Math.abs(resto) >= 5) {
      let c = compras.find((x) => x.origem === "outras");
      if (!c) { c = { nome: "Outras parcelas do report", cat: "sem detalhe por compra", v: 0, fim: p.mes, N: null, origem: "outras", por: {} }; compras.push(c); }
      c.fim = p.mes > c.fim ? p.mes : c.fim;
      add({ ...c, v: resto, por: c.por }, p.mes, null);
    }
  }
  const meses = [...porMes.keys()].sort().map((mes) => {
    const itens = porMes.get(mes).sort((a, b) => (a.origem === "outras") - (b.origem === "outras") || b.v - a.v);
    return { mes, itens, total: Math.round(itens.reduce((s, x) => s + x.v, 0)) };
  });
  compras.sort((a, b) => (a.origem === "outras") - (b.origem === "outras") || a.fim.localeCompare(b.fim) || b.v - a.v);
  return { meses, compras, canceladas: cancel.filter((x) => somaMeses(x.mes, x.N - x.n) > e.edicao) };
}
/** Nome de loja da fatura quebra depois de "*" (Mercadolivre*Loja), não no meio da palavra. */
const quebra = (t) => esc(t).replace(/\*/g, "*<wbr>");
const nParc = (x) => (x.n && x.N ? `parcela ${x.n} de ${x.N}` : "");
/** Barra empilhada parcelas + novo, com a parte acima da meta separada em vermelho. */
export function partesMeta(parc, novo, meta) {
  const exc = meta != null ? Math.max(0, parc + novo - meta) : 0, excNovo = Math.min(exc, novo);
  return [{ v: parc, cor: CORES.rigida, padrao: "hachura" }, { v: novo - excNovo, cor: CORES.novo }, { v: excNovo, cor: "var(--ruim)" }];
}
export const rotGap = (t, meta) => (meta == null ? "" : t > meta ? `+${brlK(t - meta)}` : `folga ${brlK(meta - t)}`);
const LEG_META = `<span><i class="hachura" style="--c:var(--serie-neutra)"></i>Parcelas antigas</span><span><i style="background:var(--serie-1)"></i>Gasto novo</span><span><i style="background:var(--ruim)"></i>Acima da meta</span><span><i class="tracejado" style="border-color:var(--label)"></i>Meta do mês</span>`;
const consumoNovo = (s) => s.avista + s.parcelas_novas;

// =====================================================================
// Motivos: por que o mês atingiu ou não a meta
// =====================================================================
export function motivosMes(e, ym) {
  const serie = fechados(e), s = serie.find((x) => x.mes === ym);
  if (!s) return null;
  const meta = metaDe(e, ym), gap = s.fatura - meta;
  const ant = serie.filter((x) => x.mes < ym).slice(-12);
  const cm = e.categorias_mes || {};
  const cats = new Set([...Object.keys(cm[ym] || {}), ...ant.flatMap((x) => Object.keys(cm[x.mes] || {}))]);
  const desvios = [...cats].filter((c) => c !== "Pagamento").map((c) => {
    const v = cm[ym]?.[c] || 0, media = ant.length ? ant.reduce((a, x) => a + (cm[x.mes]?.[c] || 0), 0) / ant.length : v;
    return { nome: c, valor: v, media, delta: v - media, teto: (e.categorias || []).find((k) => k.nome === c)?.teto ?? null };
  });
  const acima = desvios.filter((d) => d.delta > 50).sort((a, b) => b.delta - a.delta);
  const abaixo = desvios.filter((d) => d.delta < -50).sort((a, b) => a.delta - b.delta);
  // O que teria fechado: voltar à média as categorias que mais subiram, até cobrir o gap.
  let falta = gap; const fecharia = [];
  if (gap > 0) for (const d of acima) { if (falta <= 0) break; const r = Math.min(d.delta, falta); fecharia.push({ ...d, reducao: r }); falta -= r; }
  const mediaFat = ant.length ? ant.reduce((a, x) => a + x.fatura, 0) / ant.length : null;
  return {
    ym, fatura: s.fatura, meta, gap, atingiu: gap <= 0, novo: consumoNovo(s), parc: s.parcelas_contratadas,
    acima, abaixo, fecharia, faltaMesmoNaMedia: gap > 0 && falta > 0 ? falta : 0, mediaFat,
    maiores: estado.historicoCartao?.[ym]?.maiores || [],
  };
}
/** Uma frase: o motivo principal. */
function motivoCurto(m) {
  if (!m) return "";
  if (m.atingiu) return m.abaixo[0] ? `${m.abaixo[0].nome} ${brlD(m.abaixo[0].delta)} vs média` : "dentro da média";
  if (m.acima[0]) return `${m.acima[0].nome} ${brlD(m.acima[0].delta)} vs média`;
  return m.mediaFat && m.fatura > m.mediaFat ? "acima da média geral" : "nível de gasto acima da meta";
}

// =====================================================================
// Mês
// =====================================================================
const selMes = { nat: "mes", teto: "12m" };
const COR_NAT = { compressivel: "var(--serie-2)", prioritario: "var(--serie-1)", essencial: "var(--serie-neutra)", diversos: "var(--serie-4)" };

function destinoAlavanca(a) {
  const t = (a.titulo + " " + a.texto).toLowerCase();
  if (t.includes("diversos") || t.includes("classific")) return { botao: "Ver gastos", ir: "explorar", sub: "c-gastos" };
  if (t.includes("parcela")) return { botao: "Ver parcelas", ir: "cartao", sub: "parcelas" };
  return { botao: "Simular", ir: "cartao", sub: "simular" };
}

export function telaMes(el, e) {
  const f = e.fatura, meta = metaDe(e, e.edicao), mot = motivosMes(e, e.edicao);
  const gap = f.atual - meta, varMes = f.anterior != null ? f.atual - f.anterior : null;
  const nat = e.natureza || [];
  const campo = selMes.nat === "mes" ? "valor" : "media_12m";
  const totNat = nat.reduce((s, n) => s + n[campo], 0) || 1;
  const comTeto = (e.categorias || []).filter((c) => c.teto);
  const vTeto = (c) => (selMes.teto === "12m" ? c.media_12m : c.valor);
  const acimaTeto = comTeto.filter((c) => vTeto(c) > c.teto);
  const excesso = acimaTeto.reduce((s, c) => s + vTeto(c) - c.teto, 0);
  const prox = mesAlvo(e);

  el.innerHTML = `
    <div class="eyebrow">Leitura do mês</div>
    <h2 class="insight">${esc(e.titulo)}</h2>
    ${e.subtitulo ? `<p class="insight-sub">${esc(e.subtitulo)}</p>` : ""}

    <div class="card heroi">
      <div class="rotulo">Fatura fechada · ${mesCurto(e.edicao)}</div>
      <div class="valor num">${brl(f.atual)}</div>
      <div class="delta num">${varMes != null ? `<span class="${clsGasto(varMes)}">${brlD(varMes)}</span> <span style="color:var(--label-2)">vs ${mesNome(prevMes(e.edicao))}</span>` : ""}</div>
      ${bullet({ valor: f.atual, meta, fmt: brl, rotuloMeta: `Meta de ${mesCurto(e.edicao)}:` })}
      ${mot ? `<button class="motivo-linha" data-mot="${e.edicao}"><span>${gap > 0 ? "Por que passou" : "Por que fechou"}: ${esc(motivoCurto(mot))}</span>${ICONE.chev}</button>` : ""}
    </div>
    ${acaoLinhaMeta(e, prox)}

    ${(e.alavancas || []).length ? `<section class="secao">
      <div class="secao-cab"><h2>O que fazer</h2><span class="acessorio">por impacto</span></div>
      <div class="card">${e.alavancas.map((a) => acaoLinha({ titulo: a.titulo, texto: a.texto, impacto: a.impacto_brl != null ? brl(a.impacto_brl) : "", impactoRot: a.impacto_rotulo, ...destinoAlavanca(a) })).join("")}</div>
    </section>` : ""}

    <section class="secao">
      <div class="secao-cab"><h2>Resultado do mês</h2></div>
      ${metricas([
        { v: brl(f.consumo_novo), rot: "Consumo novo", d: "decidido no próprio mês" },
        { v: brl(f.parcelas_contratadas), rot: "Parcelas antigas", d: `${pctAbs(f.rigidez_pct)} da fatura já vinha contratada` },
        { v: brl(f.avista), rot: "À vista", d: `${f.n_txn ?? "n/d"} lançamentos no mês` },
        e.aberta ? { v: brl(e.aberta.valor_parcial), rot: `Aberta · ${mesCurto(e.aberta.mes)}`, d: `parcial; ${brl(e.aberta.parcelas_contratadas)} já contratados` }
                 : { v: brl(f.parcelas_novas), rot: "Parcelas novas", d: "compras parceladas no mês" },
      ])}
    </section>

    <section class="secao">
      <div class="secao-cab"><h2>Por natureza</h2>${segCard("sel-nat", [["mes", mesCurto(e.edicao)], ["12m", "12m"]], selMes.nat)}</div>
      <div class="card">
        ${capsulas(nat.map((n) => {
          const d = n.valor - n.media_12m;
          return { rot: n.rotulo, v: n[campo], txt: pctAbs((n[campo] / totNat) * 100), cor: COR_NAT[n.id] || "var(--tint)", destaque: n.id === "compressivel",
            valor: brlK(n[campo]), delta: selMes.nat === "mes" ? brlD(d) : "", deltaCls: clsGasto(d) };
        }))}
      </div>
      <p class="rodape-secao">${selMes.nat === "mes" ? "Embaixo, a diferença contra a média de 12 meses. " : ""}Compressível (delivery, refeições, online, vestuário, lazer, casa) é a alavanca; educação e saúde ficam protegidas.</p>
    </section>

    ${comTeto.length ? `<section class="secao">
      <div class="secao-cab"><h2>Tetos</h2>${segCard("sel-teto", [["12m", "12m"], ["mes", mesCurto(e.edicao)]], selMes.teto)}</div>
      <div class="card">
        ${ranking(comTeto.map((c) => ({ k: c.nome, rot: c.nome, sub: `teto ${brl(c.teto)}`, v: vTeto(c), ref: c.teto, txt: brl(vTeto(c)), estado: vTeto(c) > c.teto ? "acima" : "dentro" })), { refRot: "teto" })}
      </div>
      <p class="rodape-secao num">${acimaTeto.length ? `${acimaTeto.length} de ${comTeto.length} acima do teto, somando ${brl(excesso)}/mês de excesso.` : "Todas dentro do teto."} A marca é o teto do documento base; toque para ver os 12 meses.</p>
    </section>` : ""}

    ${rodape(e)}`;

  ligar(el, "sel-nat", (k) => { selMes.nat = k; telaMes(el, e); });
  ligar(el, "sel-teto", (k) => { selMes.teto = k; telaMes(el, e); });
  ligarIr(el);
  $$(".rk[data-k]", el).forEach((b) => b.addEventListener("click", () => sheetCategoria(e, b.dataset.k)));
  $$("[data-mot]", el).forEach((b) => b.addEventListener("click", () => sheetMotivos(e, b.dataset.mot)));
}

/** Linha de ação para a meta do próximo mês, no Mês e no Agora. */
function acaoLinhaMeta(e, prox) {
  const meta = metaDe(e, prox), desde = desdeDe(e, prox);
  const cp = comprometido(e, prox), parc = cp.valor;
  return `<div class="card" style="margin-top:12px">${acaoLinha({
    titulo: `Meta de ${mesCurto(prox)}: ${brl(meta)}`,
    texto: `${desde ? `Definida por você (vale desde ${mesCurto(desde)}).` : "Ainda é a meta do plano."} ${brl(parc)} ${cp.lancado ? "já gastos ou contratados" : "já contratados"}; sobram ${brl(Math.max(0, meta - parc))} para gasto novo.`,
    botao: "Ajustar", ir: "cartao", sub: "orcamento" })}</div>`;
}

function prevMes(am) { const [a, m] = am.split("-").map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`; }

function sheetCategoria(e, nome) {
  const hist = fechados(e).slice(-12).map((s) => ({ mes: s.mes, v: e.categorias_mes?.[s.mes]?.[nome] ?? 0 }));
  const cat = e.categorias.find((c) => c.nome === nome);
  abrirSheet(nome, `
    <div class="card">
      <div class="ponte num" style="border:0;margin:0;padding:0">
        <div><span>${mesCurto(e.edicao)}</span><b>${brl(cat.valor)}</b></div>
        <div><span>Média 12m</span><b>${brl(cat.media_12m)}</b></div>
        <div><span>Teto</span><b>${cat.teto ? brl(cat.teto) : "—"}</b></div>
      </div>
      <div class="grafico" id="g-cat"></div>
      <div class="leitura" id="l-cat"></div>
    </div>
    <p class="rodape-secao">Últimos 12 meses de fatura fechada.${e.categorias_mes ? "" : " Histórico por categoria ausente nesta edição."}</p>`,
    (sh) => barras($("#g-cat", sh), hist.map((h) => ({ rotulo: mesCurto(h.mes), partes: cat.teto
        ? [{ v: Math.min(h.v, cat.teto), cor: "var(--serie-neutra)" }, { v: Math.max(0, h.v - cat.teto), cor: "var(--ruim)" }]
        : [{ v: h.v, cor: "var(--serie-1)" }] })), {
      meta: cat.teto, metaRotulo: "teto", fmtEixo: kEixo, altura: 170, aria: `Gasto mensal em ${nome}`,
      rotuloSel: (i) => brlK(hist[i].v), classeRotulo: (i) => (cat.teto && hist[i].v > cat.teto ? "neg" : ""),
      aoSelecionar: (i) => { $("#l-cat", sh).innerHTML = `<div class="quando">${mesLongo(hist[i].mes)}</div><div class="linhas num"><span><b>${brl(hist[i].v)}</b></span>${cat.teto ? `<span class="${hist[i].v > cat.teto ? "neg" : "pos"}">${brlD(hist[i].v - cat.teto)} vs teto</span>` : ""}</div>`; },
    }));
}

/** Sheet "Por que": composição, categorias que mais mudaram, maiores lançamentos e o que teria fechado. */
function sheetMotivos(e, ym) {
  const m = motivosMes(e, ym); if (!m) return;
  const linhaCat = (d) => `<div class="cel"><div class="principal"><div class="t">${esc(d.nome)}</div><div class="d num">média ${brl(d.media)}${d.teto ? ` · teto ${brl(d.teto)}` : ""}</div></div><div class="direita num">${brl(d.valor)}<div class="d ${clsGasto(d.delta)}">${brlD(d.delta)}</div></div></div>`;
  abrirSheet(`${m.atingiu ? "Atingiu" : "Não atingiu"} · ${mesLongo(ym)}`, `
    <div class="card">
      <div class="ponte num" style="border:0;margin:0;padding:0">
        <div><span>Fatura</span><b>${brl(m.fatura)}</b></div>
        <div><span>Meta do mês</span><b>${brl(m.meta)}</b></div>
        <div><span>${m.atingiu ? "Folga" : "Passou"}</span><b class="${m.atingiu ? "pos" : "neg"}">${brl(Math.abs(m.gap))}</b></div>
      </div>
      <p class="rodape-secao" style="margin:10px 0 0">Gasto novo ${brl(m.novo)} + parcelas de meses anteriores ${brl(m.parc)}.${m.mediaFat ? ` Média dos 12 meses anteriores: ${brl(m.mediaFat)}.` : ""}</p>
    </div>
    ${!m.atingiu ? (m.fecharia.length
      ? callout(m.faltaMesmoNaMedia ? "Voltar à média não basta." : "O que teria fechado.", m.faltaMesmoNaMedia
        ? `Mesmo com as categorias que subiram de volta à média, faltariam ${brl(m.faltaMesmoNaMedia)}${m.mediaFat ? `: a média dos 12 meses anteriores (${brl(m.mediaFat)}) já passa desta meta` : ""}. O ajuste é de nível, não de um mês.`
        : `Gastar na média em ${m.fecharia.map((d) => `${esc(d.nome)} (${brlD(-d.reducao)})`).join(" e ")} fecharia a meta.`, "warn")
      : callout("Sem categoria fora da curva.", "Nenhuma categoria subiu além da média: o nível de gasto inteiro está acima desta meta.", "warn"))
      : callout("Fechou dentro da meta.", m.abaixo.length ? `Ajudaram: ${m.abaixo.slice(0, 3).map((d) => `${esc(d.nome)} ${brlD(d.delta)}`).join(", ")} contra a média.` : "Gasto em linha com a média.", "bom")}
    ${m.acima.length ? `<div class="secao-cab" style="margin:18px 4px 8px"><h2 style="font:var(--t-headline)">Subiram contra a média</h2></div><div class="lista">${m.acima.slice(0, 5).map(linhaCat).join("")}</div>` : ""}
    ${m.abaixo.length ? `<div class="secao-cab" style="margin:18px 4px 8px"><h2 style="font:var(--t-headline)">Caíram contra a média</h2></div><div class="lista">${m.abaixo.slice(0, 3).map(linhaCat).join("")}</div>` : ""}
    ${m.maiores.length ? `<div class="secao-cab" style="margin:18px 4px 8px"><h2 style="font:var(--t-headline)">Maiores lançamentos</h2></div>
      <div class="lista">${m.maiores.slice(0, 5).map((x) => `<div class="cel"><div class="principal"><div class="t">${esc(String(x.t).replace(/\s*-\s*Parcela \d+\/\d+$/i, ""))}</div>${x.parcela ? `<div class="d">parcela ${esc(x.parcela)}</div>` : ""}</div><div class="direita num">${brl(x.v)}</div></div>`).join("")}</div>` : ""}
    <p class="rodape-secao">Média = 12 meses anteriores ao mês. Lançamentos lidos do CSV da fatura na nuvem.</p>`);
}

// =====================================================================
// Orçamento: meta do próximo mês, placar e mês a mês com motivos
// =====================================================================
const selOrc = { janela: 12 };

export function telaOrcamento(el, e) {
  const prox = mesAlvo(e), metasCfg = metasCartao(e);
  const meta = metaDe(e, prox), desde = desdeDe(e, prox);
  const cp = comprometido(e, prox), parc = cp.valor;
  const fech = fechados(e), ult12 = fech.slice(-12);
  const consumoMedio = ult12.reduce((a, s) => a + consumoNovo(s), 0) / (ult12.length || 1);
  // Livre = o que ainda cabe agora; corte = gasto novo esperado no mês (média, ou o já lançado se for maior) contra a meta menos as parcelas.
  const cabe = Math.max(0, meta - cp.parcelas), livre = Math.max(0, meta - parc), corte = Math.max(0, Math.max(consumoMedio, cp.lancado) - cabe);
  const jaGasto = cp.lancado ? ` Já foram ${brl(cp.lancado)} na fatura aberta; restam ${brl(livre)}.` : "";
  const linhas = (selOrc.janela ? fech.slice(-selOrc.janela) : fech).map((s) => motivosMes(e, s.mes));
  const ating = linhas.filter((m) => m.atingiu).length;
  // Sequência atual (a partir do mês mais recente)
  let seq = 0; for (let i = linhas.length - 1; i >= 0 && linhas[i].atingiu === linhas[linhas.length - 1].atingiu; i--) seq++;
  const ultimaAtingiu = linhas[linhas.length - 1]?.atingiu;
  // v0.9.4: o plano é a meta em vigor (a que você definiu por último, ou a do report antes disso) e vale para
  // todos os meses à frente; o piso acompanha o plano na mesma proporção do plano original (R$ 8 mil / R$ 10 mil).
  const piso = pisoDe(e, meta);
  // Rótulo exato: R$ 1.250 vira "R$ 1,25 mil", não "R$ 1,3 mil" (o chip tem de dizer o valor que aplica).
  const mil = brlMil;
  const presets = [
    { k: "plano", rot: `Plano ${mil(meta)}`, v: meta, ativo: true },
    { k: "m5", rot: "−5%", v: Math.round((meta * 0.95) / 50) * 50 },
    { k: "m10", rot: "−10%", v: Math.round((meta * 0.9) / 50) * 50 },
    ...(piso && piso < meta ? [{ k: "piso", rot: `Piso ${mil(piso)}`, v: piso }] : []),
    ...(metasCfg.plano !== meta ? [{ k: "orig", rot: `Report ${mil(metasCfg.plano)}`, v: metasCfg.plano }] : []),
  ];

  el.innerHTML = `
    <div class="card heroi">
      <div class="rotulo">Meta de ${mesLongo(prox)}</div>
      <div class="meta-editor">
        <button class="passo-btn" data-passo="-250" aria-label="Diminuir R$ 250">−</button>
        <div class="valor num" id="meta-valor">${brl(meta)}</div>
        <button class="passo-btn" data-passo="250" aria-label="Aumentar R$ 250">+</button>
      </div>
      <div class="delta" style="color:var(--label-2)">${desde ? `Definida por você em ${mesCurto(desde)}; vale até você mudar.` : prazoVencido(e) ? `Meta do plano (${brl(metasCfg.plano)}); o prazo de ${mesCurto(metasCfg.prazo)} terminou. Defina a de ${mesCurto(prox)}.` : `Meta do plano (${brl(metasCfg.plano)} até ${mesCurto(metasCfg.prazo)}). Ajuste para ir comprimindo.`}</div>
      <div class="chips-linha">${presets.map((p) => `<button class="chip-btn ${p.ativo ? "ativo" : ""}" data-preset="${p.v}" ${p.ativo ? 'aria-pressed="true"' : ""}>${esc(p.rot)}</button>`).join("")}</div>
      <div class="ponte num">
        <div><span>${cp.lancado ? "Gasto + parcelas" : "Já contratado"}</span><b>${brl(parc)}</b></div>
        <div><span>Livre p/ novo</span><b class="pos">${brl(livre)}</b></div>
        <div><span>Corte vs média</span><b class="${corte > 0 ? "neg" : "pos"}">${corte > 0 ? brl(corte) : "nenhum"}</b></div>
      </div>
    </div>
    ${corte > 0
      ? `<div class="card" style="margin-top:12px">${acaoLinha({ titulo: `Cortar ${brl(corte)} do gasto novo (${pctAbs((corte / consumoMedio) * 100)})`, texto: `Seu gasto novo médio é ${brl(consumoMedio)}/mês. Para caber em ${brl(meta)} em ${mesCurto(prox)}, o gasto novo do mês precisa ficar em ${brl(cabe)}.${jaGasto}`, botao: "Simular", ir: "cartao", sub: "simular" })}</div>`
      : callout("A meta cabe no ritmo atual.", `O gasto novo médio (${brl(consumoMedio)}) cabe nos ${brl(cabe)} que a meta deixa depois das parcelas.${jaGasto} Dá para comprimir mais.`, "bom")}

    <section class="secao">
      <div class="secao-cab"><h2>Placar</h2>${segCard("sel-jan", [["12", "12m"], ["0", "Tudo"]], String(selOrc.janela))}</div>
      <div class="card placar">
        ${anel(linhas.length ? ating / linhas.length : 0, { tam: 64, traco: 6, cor: "var(--bom)", rotulo: "Meses que atingiram a meta", texto: `${ating}/${linhas.length}` })}
        <div><div class="placar-t">${ating === 0 ? "Nenhum mês dentro da meta" : `${ating} de ${linhas.length} meses dentro da meta`}</div>
          <div class="placar-d num">${!linhas.length ? "Sem fatura fechada ainda." : ultimaAtingiu ? `Atingiu nos últimos ${seq} ${seq === 1 ? "mês" : "meses"}.` : `${seq} ${seq === 1 ? "mês seguido" : "meses seguidos"} acima da meta.`}${ating < linhas.length ? ` Passou em média ${brl(linhas.filter((m) => !m.atingiu).reduce((a, m) => a + m.gap, 0) / (linhas.length - ating))} quando não atingiu.` : ""}</div></div>
      </div>
    </section>

    <section class="secao">
      <div class="secao-cab"><h2>Fatura contra a meta do mês</h2></div>
      <div class="card">
        <div class="grafico" id="g-orc"></div>
        <div class="leitura" id="l-orc"></div>
        <div class="legenda">${LEG_META}</div>
      </div>
      <p class="rodape-secao num">${linhas.length ? `Vermelho é o que passou da meta: ${brl(linhas.reduce((a, m) => a + Math.max(0, m.gap), 0))} somados em ${linhas.length - ating} ${linhas.length - ating === 1 ? "mês" : "meses"}.` : ""} A última barra é a próxima fatura: só o que já está contratado${cp.lancado ? " e o já lançado na fatura aberta" : ""}.</p>
    </section>

    <section class="secao">
      <div class="secao-cab"><h2>Mês a mês</h2><span class="acessorio">toque para o porquê</span></div>
      <div class="lista">
        ${linhas.slice().reverse().map((m) => `<button class="cel" data-mot="${m.ym}">
          <div class="principal"><div class="t">${mesCurto(m.ym)} <span class="chip ${m.atingiu ? "pos" : "neg"}">${m.atingiu ? "atingiu" : `+${brl(m.gap)}`}</span></div>
            <div class="d">${esc(motivoCurto(m))}</div></div>
          <div class="direita num">${brl(m.fatura)}<div class="d">meta ${brl(m.meta)}</div></div></button>`).join("")}
      </div>
      <p class="rodape-secao">Cada mês é julgado pela meta que valia para ele. Mudar a meta agora não reescreve o passado.</p>
    </section>`;

  const atual = () => metaDe(e, prox);
  $$("[data-passo]", el).forEach((b) => b.addEventListener("click", () => { definirMeta(e, prox, atual() + +b.dataset.passo); telaOrcamento(el, e); }));
  $$("[data-preset]", el).forEach((b) => b.addEventListener("click", () => { definirMeta(e, prox, +b.dataset.preset); telaOrcamento(el, e); }));
  $$("[data-mot]", el).forEach((b) => b.addEventListener("click", () => sheetMotivos(e, b.dataset.mot)));
  ligar(el, "sel-jan", (k) => { selOrc.janela = +k; telaOrcamento(el, e); });
  ligarIr(el);

  // Gráfico: meses fechados + o próximo mês (só o que já está contratado), meta em degraus.
  // Faturas que já fecharam depois do report (CSV ou Open Finance) entram cheias antes da próxima.
  const entre = [];
  for (let m = proximoMes(e); m < prox; m = somaMeses(m, 1)) { const c = comprometido(e, m); entre.push({ mes: m, novo: c.lancado, parc: c.parcelas, meta: metaDe(e, m), fechado: true }); }
  const itens = linhas.map((m) => ({ mes: m.ym, novo: m.novo, parc: m.parc, meta: m.meta, fechado: true })).concat(entre)
    .concat([{ mes: prox, novo: cp.lancado, parc: cp.parcelas, meta, fechado: false }]);
  const n = itens.length;
  barras($("#g-orc", el), itens.map((x) => ({ rotulo: mesCurto(x.mes), estilo: x.fechado ? "cheia" : "projecao", partes: partesMeta(x.parc, x.novo, x.meta) })), {
    metasItens: itens.map((x) => x.meta), metaRotulo: "meta", fmtEixo: kEixo, aria: "Fatura de cada mês contra a meta daquele mês",
    rotuloSel: (i) => (itens[i].fechado ? rotGap(itens[i].parc + itens[i].novo, itens[i].meta) : `${brlK(Math.max(0, itens[i].meta - itens[i].parc - itens[i].novo))} livres`),
    classeRotulo: (i) => (itens[i].parc + itens[i].novo > itens[i].meta ? "neg" : "pos"), rotuloAcimaDe: (i) => itens[i].meta,
    marcarRotulos: n > 14 ? [0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1] : [0, Math.floor((n - 1) / 2), n - 1],
    selecionado: Math.max(0, n - 2),
    aoSelecionar: (i) => {
      const x = itens[i], t = x.parc + x.novo;
      $("#l-orc", el).innerHTML = x.fechado
        ? `<div class="quando">${mesLongo(x.mes)}</div><div class="linhas num"><span><b>${brl(t)}</b></span><span>meta ${brl(x.meta)}</span><span class="${clsGasto(t - x.meta)}">${t > x.meta ? `passou ${brl(t - x.meta)}` : `folga ${brl(x.meta - t)}`}</span></div>`
        : `<div class="quando">${mesLongo(x.mes)} · próxima fatura</div><div class="linhas num"><span><b>${brl(x.parc + x.novo)}</b> ${x.novo ? `(${brl(x.novo)} já gastos + ${brl(x.parc)} em parcelas)` : "já contratados"}</span><span>meta ${brl(x.meta)}</span><span class="pos">${brl(Math.max(0, x.meta - x.parc - x.novo))} livres</span></div>`;
    },
  });
}

// =====================================================================
// Parcelas
// =====================================================================
const selParc = { mes: null };

/** Seção nativa acrescentada ao report do cartão (v0.9.7): as faturas futuras, mês a mês, compra a compra. */
export const secaoFaturasFuturas = {
  num: null, curto: "Faturas futuras", titulo: "Faturas futuras, mês a mês",
  render(el) {
    const e = estado.faces.cartao.edicao;
    if (!e) { el.innerHTML = `<div class="estado-face"><b>Sem edição do cartão</b>Toque em atualizar para buscar no Drive.</div>`; return; }
    telaParcelas(el, e, { noReport: true });
  },
};

/** Parcelas (v0.9.7): o total por fatura no gráfico; tocar num mês (ou nas setas) abre, logo abaixo, cada parcela
 *  que cai naquela fatura; o calendário cruza compra × mês. opts.noReport: seção nativa do report (sem "Sem categoria"). */
export function telaParcelas(el, e, opts = {}) {
  const hz = horizonte(e);
  const fut = compromissos(e), ag = agendaParcelas(e);
  const janelaMeta = fut.filter((p) => p.mes > e.edicao && p.mes <= hz);
  const ini = janelaMeta.reduce((a, p) => (!a || p.parcelas > a.parcelas ? p : a), null) || fut[0];
  const fimAno = fut.find((p) => p.mes === hz);
  const libera = ini && fimAno ? ini.parcelas - fimAno.parcelas : null;
  const alvo = mesAlvo(e), prox = fut.find((p) => p.mes >= alvo) || null;
  const metaProx = metaDe(e, prox?.mes || alvo);
  const soma = (xs) => xs.reduce((s, r) => s + r.valor, 0);
  const futuras = fut.filter((p) => p.mes >= alvo);
  const pico = futuras.reduce((a, p) => (!a || p.parcelas > a.parcelas ? p : a), null);
  const ultimo = ag.meses.length ? ag.meses[ag.meses.length - 1].mes : null;
  const totalFuturo = ag.meses.filter((m) => m.mes >= alvo).reduce((s, m) => s + m.total, 0);
  // Calendário: até 12 faturas a partir da próxima; o resto numa coluna "depois".
  const colsTodas = ag.meses.filter((m) => m.mes >= alvo).map((m) => m.mes);
  const cols = colsTodas.slice(0, 12), depois = colsTodas.slice(12);
  const linhasCal = ag.compras.filter((c) => colsTodas.some((m) => c.por[m]));
  const cel = (v) => (v ? `<span data-din>${Math.round(v).toLocaleString("pt-BR")}</span>` : "");   // data-din: some no modo privado

  el.innerHTML = `
    <div class="card heroi">
      <div class="rotulo">${prox?.lancado ? "Já gasto e contratado" : "Já contratado"} para ${mesCurto(prox?.mes || alvo)}</div>
      <div class="valor num">${prox ? brl(prox.valor) : brl(0)}</div>
      <div class="delta num"><span class="pos">${brl(Math.max(0, metaProx - (prox?.valor || 0)))}</span> <span style="color:var(--label-2)">livres para gasto novo dentro da meta de ${brl(metaProx)}</span></div>
      ${libera > 0 ? `<div class="delta num" style="color:var(--label-2);margin-top:4px">Parcelas caem do pico de ${brl(ini.parcelas)} em ${mesNome(ini.mes)} para ${brl(fimAno.parcelas)} em ${mesNome(fimAno.mes)}: libera ${brl(libera)}/mês.</div>` : ""}
      <div class="grafico" id="g-cauda"></div>
      <div class="legenda"><span><i class="hachura" style="--c:var(--serie-neutra)"></i>Parcelas</span>${fut.some((p) => p.lancado) ? `<span><i style="background:var(--serie-1)"></i>Já lançado</span>` : ""}<span><i style="background:var(--bom-soft);box-shadow:inset 0 0 0 1px var(--bom)"></i>Livre até a meta</span><span><i class="tracejado" style="border-color:var(--label)"></i>Meta do mês</span></div>
    </div>
    ${ag.canceladas.length ? `<div class="callout tint"><b>${ag.canceladas.length === 1 ? "Compra parcelada cancelada" : "Compras parceladas canceladas"}.</b> ${ag.canceladas.map((x) => `${quebra(x.nome)} (${x.N}x de ${brl(x.v)}): estorno de ${brl(x.estorno)} em ${mesCurto(x.mes)}`).join("; ")}. As parcelas restantes saíram das próximas faturas, mesmo que o report e o Open Finance ainda as listem.</div>` : ""}

    <section class="secao">
      <div class="secao-cab"><h2>Fatura a fatura</h2><span class="acessorio">toque no gráfico ou nas setas</span></div>
      <div class="card fatura-fut" id="fut-mes"></div>
    </section>

    ${linhasCal.length ? `<section class="secao">
      <div class="secao-cab"><h2>Calendário de parcelas</h2><span class="acessorio">R$ por fatura</span></div>
      <div class="tabela cal-parc"><table>
        <thead><tr><th>Compra</th>${cols.map((m) => `<th>${mesCurto(m)}</th>`).join("")}${depois.length ? `<th>depois</th>` : ""}<th>Falta</th></tr></thead>
        <tbody>${linhasCal.map((c) => { const falta = colsTodas.reduce((s, m) => s + (c.por[m] || 0), 0); return `<tr class="${c.origem === "outras" ? "outras" : ""}">
          <td><div class="t">${quebra(c.nome)}</div><div class="d">${c.origem === "outras" ? esc(c.cat) : `${c.N ? `${c.N}× · ` : ""}até ${mesCurto(c.fim)}${c.origem === "nova" ? ` · nova, ${mesCurto(c.desde)}` : ""}`}</div></td>
          ${cols.map((m) => `<td class="${m === c.fim && c.origem !== "outras" ? "ult" : ""}">${cel(c.por[m])}</td>`).join("")}
          ${depois.length ? `<td>${cel(depois.reduce((s, m) => s + (c.por[m] || 0), 0))}</td>` : ""}<td class="falta">${cel(falta)}</td></tr>`; }).join("")}</tbody>
        <tfoot><tr><td><div class="t">Total</div><div class="d">${linhasCal.filter((c) => c.origem !== "outras").length} compras</div></td>${cols.map((m) => `<td>${cel(ag.meses.find((x) => x.mes === m)?.total)}</td>`).join("")}${depois.length ? `<td>${cel(depois.reduce((s, m) => s + (ag.meses.find((x) => x.mes === m)?.total || 0), 0))}</td>` : ""}<td class="falta">${cel(totalFuturo)}</td></tr></tfoot>
      </table></div>
      <p class="rodape-secao num">Em negrito, a última parcela de cada compra: a partir do mês seguinte, aquele valor sai da fatura. ${pico ? `A fatura mais carregada de parcelas é ${mesLongo(pico.mes)} (${brl(pico.parcelas)}); ` : ""}${ultimo ? `a última parcela contratada cai em ${mesLongo(ultimo)}.` : ""} Faltam ${brl(totalFuturo)} no total. Só o que já foi parcelado: não é previsão de gasto.</p>
    </section>` : ""}

    ${!opts.noReport && (e.diversos_top || []).length ? `<section class="secao">
      <div class="secao-cab"><h2>Sem categoria</h2><span class="acessorio">acumulado</span></div>
      <div class="card">
        ${acaoLinha({ titulo: `${e.diversos_top.length} estabelecimentos em Diversos`, texto: e.diversos_top.slice(0, 3).map((d) => `${d.estabelecimento} ${brl(d.valor)}`).join(" · "), impacto: brl(soma(e.diversos_top.map((d) => ({ valor: d.valor })))), impactoRot: "acumulado sem categoria", botao: "Ver gastos", ir: "explorar", sub: "c-gastos" })}
      </div>
      <p class="rodape-secao">O Cowork classifica no report com as regras que você já deu; no Explorar dá para ver cada lançamento.</p>
    </section>` : ""}
    ${opts.noReport ? `<p class="rodape-secao">Montado pelo app com as compras parceladas do report (${mesCurto(e.edicao)}) e as parceladas depois dele, nas faturas seguintes e na aberta. A mesma visão, com filtros por categoria e loja, está no Explorar, período "Futuras".</p>` : ""}`;

  ligarIr(el);
  const box = $("#fut-mes", el);
  if (!fut.length) { $("#g-cauda", el).innerHTML = `<p class="rodape-secao" style="margin:8px 0 0">Nenhuma parcela futura contratada.</p>`; box.innerHTML = `<p class="rodape-secao" style="margin:0">Nenhuma parcela a cair nas próximas faturas.</p>`; return; }

  const mostrar = (i) => {
    const p = fut[i], mt = metaDe(e, p.mes), itens = ag.meses.find((m) => m.mes === p.mes)?.itens || [];
    selParc.mes = p.mes;
    const terminam = itens.filter((x) => x.n && x.N && x.n === x.N);
    const novas = itens.filter((x) => x.origem === "nova").length;
    box.innerHTML = `
      <div class="fut-cab">
        <button class="fut-seta" data-d="-1" aria-label="Fatura anterior" ${i === 0 ? "disabled" : ""}>${ICONE.chev}</button>
        <div class="fut-tit"><b>Fatura de ${esc(mesCurto(p.mes))}</b><span class="num">${p.fechada ? "fechada" : p.aberta ? "aberta" : p.mes < alvo ? "" : `meta ${brl(mt)}`}</span></div>
        <button class="fut-seta prox" data-d="1" aria-label="Próxima fatura" ${i === fut.length - 1 ? "disabled" : ""}>${ICONE.chev}</button>
      </div>
      <div class="linhas num fut-resumo"><span><b>${brl(p.parcelas)}</b> em ${itens.filter((x) => x.origem !== "outras").length} parcelas${novas ? ` (${novas} de compras novas)` : ""}</span>
        ${p.lancado ? `<span>+ ${brl(p.lancado)} já lançados = ${brl(p.valor)}</span>` : ""}
        ${p.fechada ? `<span class="${clsGasto(p.valor - mt)}">${p.valor > mt ? `passou ${brl(p.valor - mt)}` : `folga ${brl(mt - p.valor)}`} na meta</span>` : `<span class="pos">${brl(Math.max(0, mt - p.valor))} livres</span>`}
        ${terminam.length ? `<span>${terminam.length === 1 ? "1 termina" : `${terminam.length} terminam`} aqui: −${brl(terminam.reduce((s, x) => s + x.v, 0))} na seguinte</span>` : ""}</div>
      <div class="lista fut-lista">${itens.map((x) => `<div class="cel"><div class="principal"><div class="t">${quebra(x.nome)}${x.n && x.N && x.n === x.N ? ` <span class="chip pos">última</span>` : ""}${x.origem === "nova" ? ` <span class="chip">nova</span>` : ""}</div>
          <div class="d">${[x.origem === "outras" ? x.cat : esc(x.cat), nParc(x), x.origem !== "outras" && x.fim !== p.mes ? `até ${mesCurto(x.fim)}` : ""].filter(Boolean).join(" · ")}</div></div>
          <div class="direita num">${brl(x.v)}</div></div>`).join("") || `<div class="cel"><div class="principal"><div class="d">Nenhuma parcela nesta fatura.</div></div></div>`}
        ${p.lancado ? `<div class="cel"><div class="principal"><div class="t">Gasto já lançado</div><div class="d">à vista e 1ª parcela das compras do mês, na fatura ${p.fechada ? "fechada" : "aberta"}</div></div><div class="direita num">${brl(p.lancado)}</div></div>` : ""}</div>`;
    $$(".fut-seta", box).forEach((b) => b.addEventListener("click", () => irPara(i + +b.dataset.d)));
  };
  const selIdx = Math.max(0, fut.findIndex((p) => p.mes === selParc.mes) >= 0 ? fut.findIndex((p) => p.mes === selParc.mes) : fut.indexOf(prox ?? fimAno ?? fut[0]));
  const irPara = barras($("#g-cauda", el), fut.map((p) => ({ rotulo: mesCurto(p.mes), estilo: "cheia", partes: [{ v: p.parcelas, cor: p.mes <= hz ? CORES.rigida : "var(--label-3)", padrao: "hachura" }, ...(p.lancado ? [{ v: p.lancado, cor: CORES.novo }] : []), { v: Math.max(0, metaDe(e, p.mes) - p.valor), cor: "var(--bom-soft)" }] })), {
    fmtEixo: kEixo, altura: 170, aria: "Parcelas já contratadas por fatura futura, contra a meta de cada mês",
    metasItens: fut.map((p) => metaDe(e, p.mes)), metaRotulo: "meta",
    rotuloSel: (i) => (fut[i].fechada ? rotGap(fut[i].valor, metaDe(e, fut[i].mes)) : brlK(fut[i].valor)),
    classeRotulo: (i) => (fut[i].fechada && fut[i].valor > metaDe(e, fut[i].mes) ? "neg" : ""),
    marcarRotulos: fut.map((_, i) => i).filter((i) => i % 2 === 0),
    selecionado: selIdx,
    aoSelecionar: mostrar,
  });
}

// =====================================================================
// Simular: cortes por categoria contra a meta de cada mês
// =====================================================================
// Fatura projetada(m) = parcelas já contratadas(m) + consumo novo simulado.
// Consumo novo simulado = média 12m do consumo novo − média das compressíveis + valores escolhidos.
// Premissa explícita: nenhuma parcela nova. É simulação, não previsão.
function baseSimulacao(e) {
  const fech = fechados(e).slice(-12);
  const consumoBase = fech.reduce((s, x) => s + consumoNovo(x), 0) / (fech.length || 1);
  const cats = (e.categorias || []).filter((c) => c.teto);
  const fixo = Math.max(0, consumoBase - cats.reduce((s, c) => s + c.media_12m, 0));
  return { consumoBase, cats, fixo };
}
/** Projeção do próximo mês com os ajustes salvos no Simular (ou a média). Usada no Agora. */
export function projecaoPlano(e) {
  const { cats, fixo } = baseSimulacao(e);
  const salvo = ler(`cartao:plano:${e.edicao}`) || {};
  const consumo = fixo + cats.reduce((s, c) => s + (salvo[c.nome] ?? c.media_12m), 0);
  const mes = mesAlvo(e);
  const cp = comprometido(e, mes), parc = cp.parcelas;
  // Fatura já aberta: o gasto novo do mês é o maior entre o projetado e o já lançado nela.
  const novo = Math.max(consumo, cp.lancado);
  return { mes, total: novo + parc, consumo: novo, parc, lancado: cp.lancado, meta: metaDe(e, mes), ajustado: Object.keys(salvo).length > 0 };
}

export function telaSimular(el, e) {
  const { consumoBase, cats, fixo } = baseSimulacao(e);
  const chave = `cartao:plano:${e.edicao}`;
  const salvo = ler(chave) || {};
  const val = Object.fromEntries(cats.map((c) => [c.nome, salvo[c.nome] ?? c.media_12m]));
  const preAtivo = cats.every((c) => Math.abs(val[c.nome] - c.media_12m) < 50) ? "media" : cats.every((c) => val[c.nome] === c.teto) ? "teto" : null;
  const comp = Object.fromEntries(compromissos(e).map((p) => [p.mes, p]));
  const meses = [];
  for (let m = mesAlvo(e), i = 0; i < 4; m = somaMeses(m, 1), i++) meses.push(m);
  const alvo = meses[0];                              // o herói é o próximo mês, contra a meta dele
  const metaAlvo = metaDe(e, alvo);
  const maxCat = (c) => Math.ceil(Math.max(c.media_12m * 1.3, c.teto * 2, 500) / 50) * 50;

  el.innerHTML = `
    <div class="card heroi">
      <div class="rotulo">Fatura projetada de ${mesCurto(alvo)}</div>
      <div class="valor num" id="pl-valor"></div>
      <div class="delta num" id="pl-delta"></div>
      <div id="pl-bullet"></div>
      <div class="ponte num">
        <div><span>Gasto novo</span><b id="pl-consumo"></b></div>
        <div><span>Economia/mês</span><b id="pl-eco"></b></div>
        <div><span>Cabe na meta</span><b id="pl-teto"></b></div>
      </div>
    </div>
    <div id="pl-acao"></div>
    <p class="rodape-secao">"Cabe na meta" é o máximo de gasto novo em ${mesCurto(alvo)} que ainda fecha em ${brl(metaAlvo)}, dadas as parcelas já contratadas.${comp[alvo]?.lancado ? ` Desse total, ${brl(comp[alvo].lancado)} já foram gastos na fatura aberta: sobram ${brl(Math.max(0, metaAlvo - comp[alvo].valor))}.` : ""} A meta vem da aba Orçamento.</p>

    <section class="secao">
      <div class="secao-cab"><h2>Próximos meses</h2><span class="acessorio">simulação</span></div>
      <div class="card"><div class="grafico" id="g-plano"></div><div class="leitura" id="l-plano"></div>
        <div class="legenda"><span><i class="hachura" style="--c:var(--serie-neutra)"></i>Parcelas contratadas</span><span><i style="background:var(--serie-1)"></i>Gasto novo simulado</span><span><i style="background:var(--ruim)"></i>Acima da meta</span><span><i class="tracejado" style="border-color:var(--label)"></i>Meta</span></div></div>
    </section>

    <section class="secao">
      <div class="secao-cab"><h2>Gasto por mês</h2>
        <div class="seg compacto" role="group" aria-label="Pré-ajustes"><button data-pre="media" aria-selected="${preAtivo === "media"}">Média</button><button data-pre="teto" aria-selected="${preAtivo === "teto"}">Tetos</button></div></div>
      <div class="lista">
        ${cats.map((c) => `<div class="cel controle">
          <div class="principal"><div class="t">${esc(c.nome)}</div><div class="d num">média ${brl(c.media_12m)} · teto ${brl(c.teto)}</div></div>
          <div class="direita num"><b data-v="${esc(c.nome)}"></b><div class="d" data-d="${esc(c.nome)}"></div></div>
          <div class="slider"><input type="range" min="0" max="${maxCat(c)}" step="50" value="${Math.round(val[c.nome] / 50) * 50}" style="--p:${((Math.min(val[c.nome], maxCat(c)) / maxCat(c)) * 100).toFixed(1)}%" data-cat="${esc(c.nome)}" aria-label="Gasto mensal com ${esc(c.nome)}">
            <i class="marca-teto" style="left:calc(14px + (100% - 28px) * ${(c.teto / maxCat(c)).toFixed(4)})" title="teto"></i></div>
        </div>`).join("")}
      </div>
      <p class="rodape-secao num">Demais gastos novos fixados na média de 12 meses (${brl(fixo)}/mês). Supõe nenhuma parcela nova. Os ajustes ficam salvos neste aparelho.</p>
    </section>`;

  let sel = 0;
  const calc = () => {
    const consumo = fixo + cats.reduce((s, c) => s + val[c.nome], 0);
    return { consumo, proj: meses.map((m) => ({ mes: m, parc: comp[m]?.parcelas || 0, novo: Math.max(consumo, comp[m]?.lancado || 0), meta: metaDe(e, m) })) };
  };
  const atualizar = (redesenhar = true) => {
    const { consumo, proj } = calc();
    const fim = proj[0];
    const total = fim.parc + fim.novo, gap = total - metaAlvo;
    $("#pl-valor", el).textContent = brl(total);
    $("#pl-delta", el).innerHTML = `<span class="${clsGasto(total - e.fatura.media_12m)}">${brlD(total - e.fatura.media_12m)}</span> <span style="color:var(--label-2)">vs média 12m</span>`;
    $("#pl-bullet", el).innerHTML = bullet({ valor: total, meta: metaAlvo, fmt: brl, rotuloMeta: `Meta de ${mesCurto(alvo)}:` });
    $("#pl-consumo", el).textContent = brl(fim.novo);
    const eco = consumoBase - consumo;
    $("#pl-eco", el).innerHTML = `<span class="${eco > 0 ? "pos" : eco < 0 ? "neg" : ""}">${brl(eco)}</span>`;
    $("#pl-teto", el).textContent = brl(Math.max(0, metaAlvo - fim.parc));
    $("#pl-acao", el).innerHTML = sugestao(gap);
    $("#pl-aplicar", el)?.addEventListener("click", aplicarSugestao);
    cats.forEach((c) => {
      $(`[data-v="${CSS.escape(c.nome)}"]`, el).textContent = brl(val[c.nome]);
      const d = val[c.nome] - c.media_12m, dEl = $(`[data-d="${CSS.escape(c.nome)}"]`, el);
      dEl.textContent = d === 0 ? "na média" : brlD(d); dEl.className = "d " + clsGasto(d);
    });
    if (redesenhar) desenhar(proj);
  };
  const desenhar = (proj) => barras($("#g-plano", el), proj.map((p) => ({
    rotulo: mesCurto(p.mes), estilo: "cheia", partes: partesMeta(p.parc, p.novo, p.meta),
  })), {
    metasItens: proj.map((p) => p.meta), metaRotulo: "meta", fmtEixo: kEixo, altura: 180, aria: "Fatura projetada por mês contra a meta de cada mês", selecionado: sel,
    rotuloSel: (i) => rotGap(proj[i].parc + proj[i].novo, proj[i].meta), classeRotulo: (i) => (proj[i].parc + proj[i].novo > proj[i].meta ? "neg" : "pos"), rotuloAcimaDe: (i) => proj[i].meta,
    marcarRotulos: proj.map((_, i) => i),
    aoSelecionar: (i) => {
      sel = i; const p = proj[i], t = p.parc + p.novo;
      $("#l-plano", el).innerHTML = `<div class="quando">Fatura de ${mesLongo(p.mes)} · projetada</div>
        <div class="linhas num"><span><b>${brl(t)}</b></span><span class="${clsGasto(t - p.meta)}">${brlD(t - p.meta)} vs meta de ${brl(p.meta)}</span><span style="color:var(--label-2)">${brl(p.parc)} contratados</span></div>`;
    },
  });

  // Menor conjunto de cortes até o teto (maior excesso primeiro) que fecha o gap do mês.
  let cortes = [];
  function sugestao(gap) {
    if (gap <= 0) return callout(`${mesCurto(alvo)} fecha na meta.`, `Sobram ${brl(-gap)} de folga com este plano. Dá para comprimir a meta na aba Orçamento.`, "bom");
    cortes = []; let falta = gap;
    for (const c of cats.slice().sort((a, b) => (val[b.nome] - b.teto) - (val[a.nome] - a.teto))) {
      const exc = val[c.nome] - c.teto; if (exc <= 0 || falta <= 0) continue;
      const corte = Math.min(exc, Math.ceil(falta / 50) * 50); cortes.push({ c, corte }); falta -= corte;
    }
    if (!cortes.length) return callout(`Faltam ${brl(gap)}/mês.`, "As compressíveis já estão no teto: o ajuste tem de vir dos demais gastos.", "warn");
    const txt = cortes.map(({ c, corte }) => `${esc(c.nome)} −${brl(corte)}`).join(", ");
    return `<div class="callout warn"><b>Faltam ${brl(gap)}/mês.</b> ${falta > 0 ? `Mesmo com tudo no teto ainda faltariam ${brl(falta)}. Cortes até o teto: ` : "Fecha a meta cortando: "}${txt}.
      <div style="margin-top:8px"><button class="btn-acao-sec" id="pl-aplicar">Aplicar</button></div></div>`;
  }
  function aplicarSugestao() {
    cortes.forEach(({ c, corte }) => { val[c.nome] = Math.max(0, val[c.nome] - corte); });
    $$('input[type="range"]', el).forEach((r) => { r.value = val[r.dataset.cat]; pintar(r); });
    $$("[data-pre]", el).forEach((x) => x.setAttribute("aria-selected", "false"));
    salvar(); atualizar(true);
  }

  const salvar = () => gravar(chave, val);
  const pintar = (r) => r.style.setProperty("--p", (r.value / r.max) * 100 + "%");
  $$('input[type="range"]', el).forEach((r) => {
    r.addEventListener("input", () => { val[r.dataset.cat] = +r.value; pintar(r); atualizar(false); });
    r.addEventListener("change", () => { salvar(); atualizar(true); $$("[data-pre]", el).forEach((x) => x.setAttribute("aria-selected", "false")); });
  });
  $$("[data-pre]", el).forEach((b) => b.addEventListener("click", () => {
    cats.forEach((c) => { val[c.nome] = b.dataset.pre === "teto" ? c.teto : c.media_12m; });
    $$('input[type="range"]', el).forEach((r) => { r.value = val[r.dataset.cat]; pintar(r); });
    $$("[data-pre]", el).forEach((x) => x.setAttribute("aria-selected", x === b));
    salvar(); atualizar(true);
  }));
  atualizar(true);
}

function rodape(e) {
  return `<div class="rodape">
    ${e.qualidade ? `<p><b>Qualidade de dados.</b> ${esc(e.qualidade)}</p>` : ""}
    ${e.ressalva ? `<p>${esc(e.ressalva)}</p>` : ""}
    <p>Gerado em ${esc(e.gerado_em)}${e.links?.pdf ? ` · <a href="${esc(e.links.pdf)}" target="_blank" rel="noopener">PDF</a>` : ""}</p>
  </div>`;
}
