// Execução conferida sozinha: o que o report recomendou (vender, comprar, abrir posição) contra o que a B3
// registra depois da data do report. Nada a confirmar no app: a execução aparece quando o relatório da B3
// do mês seguinte (ou o extrato) chega ao Drive.
import { $, esc, brl, brlC, mesCurto, mesLongo, estado, temToken, SESSAO_VENCIDA } from "./core.js";
import { historicoB3, execucoes } from "./b3.js";
import { posicaoCripto } from "./cripto.js";

export const ACAO = { VENDER: "venda", COMPRAR: "compra", REDUZIR: "venda", AUMENTAR: "compra", ZERAR: "venda", TROCAR: "troca", ABRIR: "abrir" };
const TICKER = /\b([A-Z]{4}\d{1,2})\b/;
const tickerDe = (it) => (String(it.item || "").match(TICKER) || String(it.id || "").toUpperCase().match(TICKER) || [])[1] || null;
const dataBr = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "");

/** Situação de cada recomendação acionável da edição, conferida nos meses da B3 já lidos. */
export function conferirExecucao(e, meses) {
  const desde = e.data_base || `${e.edicao}-31`;
  const lidos = Object.keys(meses || {}).filter((m) => !meses[m].erro).sort();
  const ultimo = lidos[lidos.length - 1];
  const depois = lidos.filter((m) => m > e.edicao);
  return (e.registro || []).filter((it) => ACAO[it.ordem]).map((it) => {
    const t = tickerDe(it);
    const nome = it.titulo || it.item || it.id;
    const txt = `${it.item || ""} ${it.titulo || ""} ${it.id || ""}`;
    // Compra sem ticker de renda fixa (prefixado, IPCA+, CDB...) é abrir posição: confere pelas posições novas.
    const rfAlvo = /prefixad|\bpr[eé]\b/i.test(txt) ? /PRE/i : /ipca/i.test(txt) ? /IPCA/i : /cdi|p[oó]s.?fixad/i.test(txt) ? /CDI|DI\b/i : /renda fixa|cdb|lca|lci|tesouro|deb[eê]nt|cri\b|cra\b/i.test(txt) ? /./ : null;
    const tipo = ACAO[it.ordem] === "compra" && !t && rfAlvo ? "abrir" : ACAO[it.ordem];
    // v0.9.8: cripto direta (Nubank Cripto) não passa pela B3: confere nos registros que você fez no app.
    const cr = !t && (tipo === "compra" || tipo === "venda") && /bitcoin|ethereum|\bbtc\b|\beth\b|cripto/i.test(txt);
    if (cr) {
      const ativo = /ethereum|\beth\b/i.test(txt) && !/bitcoin|\bbtc\b/i.test(txt) ? "ETH" : /bitcoin|\bbtc\b/i.test(txt) && !/ethereum|\beth\b/i.test(txt) ? "BTC" : null;
      const ms = posicaoCripto().movs.filter((m) => m.tipo === tipo && m.data > desde && (!ativo || m.ativo === ativo));
      const v = ms.reduce((s, m) => s + m.valor_brl, 0);
      return { it, nome, tipo, cripto: true, feito: ms.length ? true : false, detalhe: ms.length ? `${tipo === "compra" ? "Comprou" : "Vendeu"} ${brl(v)} em ${[...new Set(ms.map((m) => m.ativo))].join(" e ")} (${ms.map((m) => dataBr(m.data)).join(", ")}), registro no app` : null, ultimo, depois };
    }
    if (tipo === "abrir") {
      // Posição nova de renda fixa (do indexador citado) que aparece na B3 depois do report.
      const filtro = rfAlvo || /PRE/i;
      const novos = depois.flatMap((m) => (meses[m].rf || []).filter((r) => filtro.test(r.indexador || "") && !(meses[e.edicao]?.rf || []).some((x) => x.codigo === r.codigo)).map((r) => ({ ...r, mes: m })));
      return { it, nome, tipo, feito: novos.length > 0, detalhe: novos.length ? `${novos[0].tipo} ${novos[0].emissor}: ${brl(novos.reduce((s, r) => s + r.valor, 0))} em ${mesCurto(novos[0].mes)}` : null, ultimo, depois };
    }
    if (!t) return { it, nome, tipo, feito: null, ultimo, depois };
    const ex = execucoes(meses, t, desde).filter((n) => (tipo === "venda" ? n.venda : tipo === "compra" ? n.compra : n.venda || n.compra));
    const q = ex.reduce((s, n) => s + (tipo === "compra" ? n.compra : n.venda), 0);
    const pm = q ? ex.reduce((s, n) => s + (tipo === "compra" ? n.compra * (n.pmCompra || 0) : n.venda * (n.pmVenda || 0)), 0) / q : null;
    return { it, nome, tipo, t, feito: ex.length > 0, detalhe: ex.length ? `${tipo === "compra" ? "Comprou" : "Vendeu"} ${q} ${t} a ${brlC(pm)} (${ex.map((n) => dataBr(n.de)).join(", ")})` : null, ultimo, depois };
  });
}

/** Seção nativa acrescentada ao report de investimentos. */
export const secaoExecucao = {
  num: null, curto: "Execução", titulo: "Execução, conferida na B3",
  render(el) {
    const e = estado.faces.investimentos.edicao;
    if (!e) { el.innerHTML = `<p class="rodape-secao">Sem edição carregada.</p>`; return; }
    const desenhar = (meses) => {
      const xs = conferirExecucao(e, meses);
      const ult = xs[0]?.ultimo || Object.keys(meses).sort().pop();
      const semMesSeguinte = !xs[0]?.depois?.length;
      el.innerHTML = `
        <p class="rpt-p">O app lê as negociações e as posições nos relatórios da B3 que chegam ao Drive e marca sozinho o que foi feito. Você não precisa confirmar nada.</p>
        ${estado.b3Incompleto ? `<div class="callout warn"><b>Pode faltar mês da B3.</b> ${esc(SESSAO_VENCIDA)}</div>` : ""}
        ${xs.length ? `<div class="lista">${xs.map((x) => `<div class="cel"><div class="principal"><div class="t">${esc(x.nome)}</div>
            <div class="d">${x.feito ? esc(x.detalhe) : x.cripto ? "Cripto direta não passa pela B3: registre a compra em Explorar › Investimentos › Cripto" : x.feito === null ? "Sem ticker no registro: confira no próximo report" : semMesSeguinte ? `Aguardando o relatório da B3 de ${esc(mesCurto(nextMes(e.edicao)))}` : `Nada registrado na B3 até ${esc(mesCurto(ult))}`}</div></div>
            <div class="direita"><span class="chip ${x.feito ? "pos" : x.cripto || x.feito === null || semMesSeguinte ? "" : "warn"}">${x.feito ? "Feito" : x.cripto ? "Aguardando" : x.feito === null ? "n/d" : semMesSeguinte ? "Aguardando" : "Não feito"}</span></div></div>`).join("")}</div>`
          : `<div class="callout tint"><b>Nenhuma compra ou venda recomendada.</b> Este report não pediu ordem na corretora.</div>`}
        ${negociacoesDoMes(meses, e)}
        <p class="rodape-secao">Relatórios da B3 lidos até ${esc(mesLongo(ult || e.edicao))}. A conferência considera o que aconteceu depois de ${esc(dataBr(e.data_base) || mesCurto(e.edicao))}.</p>`;
    };
    if (estado.b3 && Object.keys(estado.b3).length && !(estado.b3Incompleto && temToken())) return desenhar(estado.b3);
    el.innerHTML = `<div class="estado-face"><b>Conferindo na B3</b>Lendo os relatórios do Drive…</div>`;
    historicoB3().then((m) => { if (el.isConnected) desenhar(m); }).catch((err) => { el.innerHTML = `<div class="estado-face"><b>Não consegui ler a B3</b>${esc(err.message)}</div>`; });
  },
};
const nextMes = (am) => { const [a, m] = am.split("-").map(Number); return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`; };

function negociacoesDoMes(meses, e) {
  const m = meses[e.edicao]; if (!m?.neg?.length) return "";
  return `<div class="rotulo-grupo">Negociações de ${esc(mesLongo(e.edicao))} na B3</div><div class="lista">${m.neg.map((n) => `<div class="cel"><div class="principal"><div class="t">${esc(n.t)} · ${n.compra ? `compra de ${n.compra}` : `venda de ${n.venda}`}</div><div class="d">${esc(dataBr(n.de))}</div></div><div class="direita num">${brl(n.compra * (n.pmCompra || 0) || n.venda * (n.pmVenda || 0))}</div></div>`).join("")}</div>`;
}
