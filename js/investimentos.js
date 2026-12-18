// Face Investimentos (v0.6): Visão · Ações · Renda fixa · Global · Premissas.
// Visão = patrimônio, alocação contra as premissas, retorno esperado, benchmarks e TWR.
// Ações = a estratégia de seguir as casas: conclusão, track record contra o Ibovespa, movimentos do mês
//         (ordens do report + trocas calculadas pelas premissas, ponderadas por volatilidade), consenso, efetividade.
// Renda fixa = pós × IPCA+ × pré contra o alvo, destino do aporte, régua do prefixado, crédito e FGC.
// Global = dolarização (moeda) e risco estrangeiro (EUA, China) contra o alvo.
// Premissas = as variáveis que governam tudo acima; salvas em premissas.json no Drive (o Cowork lê).
import { $, $$, esc, brl, brlD, brlK, pct, pctAbs, pp, cls, n1, mesCurto, mesLongo, ICONE, estado, CFG, abrirSheet, salvarConfig, edicaoDe } from "./core.js";
import { linhas } from "./charts.js";
import { halteres, divergente, concentracao } from "./viz.js";
import { statusTxt } from "./adaptador.js";
import { chips, segCard, ligar, ligarIr, ranking, acaoLinha, callout, brief, metricas } from "./ui.js";

const SUBS = [["visao", "Visão"], ["acoes", "Ações"], ["rf", "Renda fixa"], ["global", "Global"], ["premissas", "Premissas"]];
const ALIAS = { mes: "visao", evolucao: "visao", carteira: "acoes", alocacao: "rf" };   // rotas antigas

export function renderInvest(el, subPedido, irSub) {
  const pedido = ALIAS[subPedido] || subPedido;
  const sub = SUBS.some(([k]) => k === pedido) ? pedido : "visao";
  const e = edicaoDe("investimentos");
  el.innerHTML = `
    <h1 class="large-title">Investimentos</h1>
    <p class="large-sub">Report de ${mesLongo(e.edicao)}${e.revisao > 1 ? ` · revisão ${e.revisao}` : ""}</p>
    <div class="seg seg-5" role="tablist" aria-label="Seções de investimentos">
      ${SUBS.map(([k, r]) => `<button role="tab" data-sub="${k}" aria-selected="${k === sub}">${r}</button>`).join("")}
    </div>
    <div id="inv-corpo"></div>`;
  $$(".seg button", el).forEach((b) => b.addEventListener("click", () => irSub(b.dataset.sub)));
  ({ visao: telaVisao, acoes: telaAcoes, rf: telaRF, global: telaGlobal, premissas: telaPremissas })[sub]($("#inv-corpo", el), e);
}

// =====================================================================
// Modelo: classificação, exposição atual, premissas
// =====================================================================
export function classe(papel) {
  const c = CFG.ativos?.[papel];
  if (c) return c;
  if (/3[1-59]$/.test(papel)) return { mercado: "EUA", moeda: "USD", tipo: "bdr" };
  if (/11$/.test(papel)) return { mercado: "Brasil", moeda: "BRL", tipo: "etf" };
  return { mercado: "Brasil", moeda: "BRL", tipo: "acao" };
}
const isenta = (papel) => classe(papel).tipo === "acao";   // só ação à vista tem a isenção de R$ 20 mil/mês
const IDX = { DI: "pos", CDI: "pos", SELIC: "pos", IPCA: "ipca", "IPCA+": "ipca", PRE: "pre", PREFIXADO: "pre" };
const ROT_RF = { pos: "Pós (CDI)", ipca: "IPCA+", pre: "Prefixado" };
const ROT_CL = { rf: "Renda fixa", brasil: "Ações Brasil", eua: "EUA", china: "China", outros: "Outros exterior" };

/** Exposição atual em R$ e % do patrimônio total. */
export function exposicao(e) {
  const acoes = (e.acoes || []).map((a) => ({ ...a, ...classe(a.papel) }));
  const rfItens = e.renda_fixa || [];
  const somar = (xs) => xs.reduce((s, x) => s + (x.valor || 0), 0);
  const rv = somar(acoes), rf = e.composicao?.rf ?? somar(rfItens);
  const tot = e.patrimonio?.atual ?? rv + rf;
  const mk = (m) => somar(acoes.filter((a) => a.mercado === m));
  const brl_ = { rf, brasil: mk("Brasil"), eua: mk("EUA"), china: mk("China") };
  brl_.outros = rv - brl_.brasil - brl_.eua - brl_.china;
  const rfIdx = { pos: 0, ipca: 0, pre: 0 };
  rfItens.forEach((r) => { rfIdx[IDX[String(r.indexador).toUpperCase()] || "pos"] += r.valor || 0; });
  const somaRF = rfIdx.pos + rfIdx.ipca + rfIdx.pre || 1;
  return {
    tot, rv, rf, acoes, brl: brl_,
    pct: Object.fromEntries(Object.entries(brl_).map(([k, v]) => [k, (v / tot) * 100])),
    usd: somar(acoes.filter((a) => a.moeda === "USD")),
    rfIdx, rfPct: Object.fromEntries(Object.entries(rfIdx).map(([k, v]) => [k, (v / somaRF) * 100])),
  };
}

/** Aporte líquido médio dos últimos 6 meses da série (só entradas positivas contam como capacidade de aporte). */
function aporteMedio() {
  const s = (estado.faces.investimentos.serie || []).slice(-6).map((r) => +r.fluxo_brl).filter((v) => Number.isFinite(v));
  if (!s.length) return 0;
  return Math.max(0, Math.round(s.reduce((a, v) => a + v, 0) / s.length / 100) * 100);
}

/** Premissas padrão: a alocação de hoje arredondada, com o plano aprovado (China até 3%, prefixado no alvo). */
function padrao(e) {
  const x = exposicao(e), r05 = (v) => Math.round(v * 2) / 2;
  const prePct = e.prefixado?.alvo_brl && x.rf ? Math.round((e.prefixado.alvo_brl / x.rf) * 100) : 10;
  return {
    alocacao: { brasil: r05(x.pct.brasil), eua: r05(x.pct.eua + x.pct.outros), china: Math.min(3, r05(x.pct.china)) },
    rf: { ipca: Math.round(x.rfPct.ipca), pre: prePct },
    banda: 2,
    limites: { acao_max: 4, sem_fgc_max: 25, mcmv_max: 15, cripto_max: 0 },
    execucao: { teto_vendas: 20000, sem_aporte_acoes: true, trocas_mes: 2, votos_min: 5, limiar_vol: 10, custo_bps: 25, aporte_mensal: null, modo_troca: "saiu" },
    retornos: { cdi: 13.7, pre: 14.5, ipca: 12, brasil: 15, eua: 10, china: 10 },
  };
}
const temSalvas = (c) => !!c && Object.keys(c).some((k) => k !== "schema" && k !== "atualizado_em");
/** Premissas em vigor: padrão + o que você salvou (premissas.json). */
export function premissas(e) {
  const p = padrao(e), s = estado.config.premissas || {};
  const m = (k) => ({ ...p[k], ...(s[k] || {}) });
  const P = { alocacao: m("alocacao"), rf: m("rf"), limites: m("limites"), execucao: m("execucao"), retornos: m("retornos"), banda: s.banda ?? p.banda };
  P.alocacao.rf = Math.max(0, 100 - P.alocacao.brasil - P.alocacao.eua - P.alocacao.china);
  P.rf.pos = Math.max(0, 100 - P.rf.ipca - P.rf.pre);
  P.aporte = P.execucao.aporte_mensal ?? aporteMedio();
  P.salvas = temSalvas(estado.config.premissas);
  return P;
}
function salvarPremissa(caminho, valor) {
  const s = JSON.parse(JSON.stringify(estado.config.premissas || {}));
  delete s.schema; delete s.atualizado_em; delete s.origem;
  const [g, k] = caminho.split(".");
  if (valor === null) { if (k && s[g]) { delete s[g][k]; if (!Object.keys(s[g]).length) delete s[g]; } else delete s[g]; }   // volta ao padrão
  else if (k) (s[g] ||= {})[k] = valor; else s[g] = valor;
  salvarConfig("premissas", s, "Premissa salva");
}

/** Retorno esperado (% a.a.) de uma carteira em % do total, com os retornos das premissas. */
function retornoEsperado(pesos, rfMix, R) {
  const rf = (rfMix.pos * R.cdi + rfMix.ipca * R.ipca + rfMix.pre * R.pre) / 100;
  return (pesos.rf * rf + pesos.brasil * R.brasil + pesos.eua * R.eua + pesos.china * R.china + (pesos.outros || 0) * R.eua) / 100;
}

/** Status contra a banda de tolerância. */
/** Banda efetiva: a das premissas, menor para alvos pequenos (China 3% não pode ter banda de 2 p.p.). */
export const bandaDe = (alvo, P) => Math.min(P.banda, Math.max(0.5, alvo / 3));
const statusBanda = (atual, alvo, banda) => (atual > alvo + banda ? ["acima", "warn"] : atual < alvo - banda ? ["abaixo", "warn"] : ["no alvo", "pos"]);

// =====================================================================
// Visão
// =====================================================================
let janela = 24;
const SERIES = [
  { k: "r_consolidado", nome: "Consolidado", cor: "var(--serie-1)" },
  { k: "r_acoes", nome: "Ações", cor: "var(--serie-2)" },
  { k: "r_rf", nome: "Renda fixa", cor: "var(--serie-3)" },
  { k: "ibov", nome: "Ibovespa", cor: "var(--serie-bench-1)", bench: true },
  { k: "cdi", nome: "CDI", cor: "var(--serie-4)", bench: true },
];
const COR_CL = { rf: "var(--serie-3)", brasil: "var(--serie-2)", eua: "var(--serie-1)", china: "var(--serie-4)" };

export function telaVisao(el, e) {
  const p = e.patrimonio || {}, x = exposicao(e), P = premissas(e);
  const varP = p.atual != null && p.anterior != null ? p.atual - p.anterior : null;
  const dataBase = e.data_base ? e.data_base.split("-").reverse().join("/") : "";
  const cl = ["rf", "brasil", "eua", "china"];
  const atualPct = { ...x.pct, eua: x.pct.eua + x.pct.outros };
  const linhasAl = cl.map((k) => {
    const gap = ((P.alocacao[k] - atualPct[k]) / 100) * x.tot;
    return { k, atual: atualPct[k], alvo: P.alocacao[k], gap, st: statusBanda(atualPct[k], P.alocacao[k], bandaDe(P.alocacao[k], P)) };
  });
  const rvAtual = atualPct.brasil + atualPct.eua + atualPct.china, rvAlvo = 100 - P.alocacao.rf;
  const reAtual = retornoEsperado({ ...atualPct, outros: 0 }, x.rfPct, P.retornos);
  const reAlvo = retornoEsperado(P.alocacao, P.rf, P.retornos);
  const fora = linhasAl.filter((l) => l.st[0] !== "no alvo");
  const oQueFazer = () => {
    if (!fora.length) return callout("Dentro das bandas.", `Todas as classes estão a até ${n1(P.banda)} p.p. do alvo. O aporte do mês segue para a renda fixa mais abaixo do alvo.`, "bom");
    const rv = fora.filter((l) => l.k !== "rf");
    const partes = [];
    rv.filter((l) => l.gap < 0).forEach((l) => partes.push(`${ROT_CL[l.k]} ${n1(l.atual - l.alvo)} p.p. acima: reduzir cerca de ${brl(-l.gap)} por venda, até ${brl(P.execucao.teto_vendas)}/mês`));
    rv.filter((l) => l.gap > 0).forEach((l) => partes.push(`${ROT_CL[l.k]} ${n1(l.alvo - l.atual)} p.p. abaixo: ${P.execucao.sem_aporte_acoes ? "sem aporte em ações, só sobe por troca dentro da renda variável" : `aportar cerca de ${brl(l.gap)}`}`));
    const rf = fora.find((l) => l.k === "rf");
    if (rf) partes.push(`Renda fixa ${rf.gap > 0 ? "abaixo" : "acima"} do alvo: ${rf.gap > 0 ? `o aporte de ${brl(P.aporte)}/mês vai todo para ela` : "o aporte segue para ela mesmo assim; o ajuste vem pelo lado das ações"}`);
    return callout("Fora da banda.", esc(partes.join(". ")) + ".", "warn");
  };

  el.innerHTML = `
    <div class="eyebrow">Leitura do mês</div>
    <h2 class="insight">${esc(e.titulo)}</h2>
    ${e.subtitulo ? `<p class="insight-sub">${esc(e.subtitulo)}</p>` : ""}

    <div class="card heroi">
      <div class="rotulo">Patrimônio B3 · ${esc(dataBase)}</div>
      <div class="valor num">${brl(p.atual)}</div>
      <div class="delta num">${varP != null ? `<span class="${cls(varP)}">${brlD(varP)}</span> <span style="color:var(--label-2)">no mês</span>` : ""}</div>
      <div class="ponte num">
        <div><span>TWR do mês</span><b class="${cls(p.twr_mes_pct)}">${pct(p.twr_mes_pct)}</b></div>
        <div><span>Rendimento</span><b class="${cls(p.rendimento_brl)}">${brl(p.rendimento_brl)}</b></div>
        <div><span>Aportes líquidos</span><b>${brl(p.fluxo_brl)}</b></div>
      </div>
      ${e.fora_b3 && p.atual != null ? `<p class="rodape-secao num" style="margin:12px 0 0">Fora da B3, pelo Open Finance: ${brl(e.fora_b3.total)}, já sem dupla contagem. Somando, ${brl(p.atual + e.fora_b3.total)}.</p>` : ""}
    </div>

    ${(e.correcoes || []).length ? `<div class="lista" style="margin-top:12px"><details class="cel">
      <summary><div class="t"><span class="chip warn">${e.correcoes.length}</span> ${e.correcoes.length === 1 ? "correção" : "correções"} nesta edição</div>${ICONE.chev}</summary>
      ${e.correcoes.map((c) => `<div class="mais"><b>${esc(c.titulo)}</b>${esc(c.texto)}</div>`).join("")}
    </details></div>` : ""}

    <section class="secao">
      <div class="secao-cab"><h2>Alocação contra as premissas</h2><button class="link-btn" data-ir="investimentos" data-sub="premissas">Premissas</button></div>
      <div class="card">
        <div class="split-rot" style="margin-bottom:12px"><span>Renda variável</span><span class="num">hoje ${pctAbs(rvAtual)} · alvo ${pctAbs(rvAlvo)}</span></div>
        ${halteres(linhasAl.map((l) => {
          const b = bandaDe(l.alvo, P);
          return { rot: ROT_CL[l.k], sub: `${l.st[0] === "no alvo" ? "na banda" : `${l.st[0]} da banda`} · ${l.gap >= 0 ? "faltam" : "sobram"} ${brlK(Math.abs(l.gap))}`,
            a: l.alvo, b: l.atual, estado: l.st[0] === "no alvo" ? "bom" : "alerta", banda: [Math.max(0, l.alvo - b), l.alvo + b],
            ir: "investimentos", irSub: l.k === "rf" ? "rf" : l.k === "brasil" ? "acoes" : "global" };
        }), { fmt: (v) => pctAbs(v, 1), fmtDif: (d) => (Math.abs(d) < 0.05 ? "no alvo" : `${d > 0 ? "+" : "−"}${n1(Math.abs(d))} p.p.`), rotA: "alvo", rotB: "hoje", min: 0 })}
        <div class="legenda"><span><i style="background:var(--bom-soft);box-shadow:inset 0 0 0 1px var(--bom)"></i>Banda sem mexer</span><span><i style="background:var(--alerta);border-radius:50%"></i>Fora da banda</span></div>
      </div>
      ${oQueFazer()}
      <p class="rodape-secao">Anel = alvo; ponto = hoje; faixa verde = banda de até ${n1(P.banda)} p.p. antes de sugerir mexer. Toque numa classe para abrir a aba dela. EUA inclui BDRs de empresas americanas; BDR de empresa brasileira (ex.: Nubank) conta como Brasil.</p>
    </section>

    <section class="secao">
      <div class="secao-cab"><h2>Retorno esperado</h2><span class="acessorio">premissas, ao ano</span></div>
      <div class="card">
        <div class="ponte num" style="border:0;margin:0;padding:0">
          <div><span>Carteira de hoje</span><b>${pctAbs(reAtual, 1)}</b></div>
          <div><span>Carteira alvo</span><b class="${cls(reAlvo - reAtual)}">${pctAbs(reAlvo, 1)}</b></div>
          <div><span>CDI premissa</span><b>${pctAbs(P.retornos.cdi, 1)}</b></div>
        </div>
        <p class="rodape-secao" style="margin:12px 0 0">Em reais, ${brl((reAtual / 100) * x.tot)}/ano hoje e ${brl((reAlvo / 100) * x.tot)}/ano no alvo, antes de imposto. ${difRe(reAtual, reAlvo, rvAtual, rvAlvo, x.tot)} É conta com as premissas, não previsão.</p>
      </div>
    </section>

    <section class="secao">
      <div class="secao-cab"><h2>Contra o benchmark</h2><span class="acessorio">12 meses</span></div>
      <div class="card">
        ${halteres((e.cards || []).filter((c) => c.carteira_pct != null && c.benchmark_pct != null).map((c) => ({
          k: c.id, rot: c.rotulo, sub: `${c.benchmark_nome} ${pct(c.benchmark_pct, 1)} · ${c.janela}${c.leitura_brl != null ? ` · ${brlD(c.leitura_brl)}` : ""}`, a: c.benchmark_pct, b: c.carteira_pct,
        })), { fmt: (v) => pct(v, 1), fmtDif: (d) => pp(d), rotA: "benchmark", rotB: "carteira", maiorMelhor: true })}
      </div>
      <p class="rodape-secao">${(() => { const cs = (e.cards || []).filter((c) => c.carteira_pct != null && c.benchmark_pct != null), ganha = cs.filter((c) => c.carteira_pct >= c.benchmark_pct).length;
        return `${ganha} de ${cs.length} ${cs.length === 1 ? "frente bate" : "frentes batem"} o benchmark.`; })()} A diferença em pontos percentuais vai escrita; o traço entre anel e ponto é o tamanho dela. Toque para a nota de cada linha.</p>
    </section>

    ${evolucaoHtml(e)}
    ${rodape(e)}`;

  ligarIr(el);
  $$(".vz-halt-l[data-k]", el).forEach((b) => b.addEventListener("click", () => sheetCard(e, b.dataset.k)));
  ligarEvolucao(el, e);
}

function difRe(a, b, rvA, rvB, tot) {
  const d = ((b - a) / 100) * tot;
  if (Math.abs(d) < 500) return "Alvo e carteira de hoje rendem parecido.";
  const risco = rvB - rvA > 0.5 ? ", com mais ações" : rvB - rvA < -0.5 ? ", com menos ações" : "";
  return `O alvo rende ${brl(Math.abs(d))}/ano a ${d > 0 ? "mais" : "menos"} pelas premissas${risco}.`;
}

function sheetCard(e, id) {
  const c = (e.cards || []).find((x) => x.id === id); if (!c) return;
  const gap = c.carteira_pct != null && c.benchmark_pct != null ? c.carteira_pct - c.benchmark_pct : null;
  abrirSheet(c.rotulo, `<div class="card"><div class="ponte num" style="border:0;margin:0;padding:0">
    <div><span>Carteira · ${esc(c.janela)}</span><b>${pct(c.carteira_pct)}</b></div>
    <div><span>${esc(c.benchmark_nome)}</span><b>${pct(c.benchmark_pct)}</b></div>
    <div><span>Diferença</span><b class="${cls(gap)}">${pp(gap)}</b></div></div>
    ${c.leitura_brl != null ? `<p class="rodape-secao" style="margin:12px 0 0">Em reais: <b class="${cls(c.leitura_brl)}">${brlD(c.leitura_brl)}</b></p>` : ""}</div>
    ${c.nota ? `<p class="rodape-secao">${esc(c.nota)}</p>` : ""}`);
}

function evolucaoHtml(e) {
  const serie = estado.faces.investimentos.serie;
  if (!serie?.length) return `<section class="secao"><div class="estado-face"><b>Série mensal indisponível</b>O arquivo ${esc(CFG.faces.investimentos.serie)} não foi encontrado.</div></section>`;
  const rows = janela ? serie.slice(-janela) : serie;
  const ativas = SERIES.filter((s) => rows.every((r) => r[s.k] != null));
  const ultimo = serie[serie.length - 1].mes;
  return `<section class="secao" id="sec-evol">
    <div class="secao-cab"><h2>Evolução</h2><span class="acessorio">TWR acumulado</span></div>
    <div class="card">
      <div class="seg" role="tablist" aria-label="Janela" style="margin-bottom:12px">${[[12, "1A"], [24, "2A"], [36, "3A"], [0, "Tudo"]].map(([n, r]) => `<button role="tab" data-j="${n}" aria-selected="${n === janela}">${r}</button>`).join("")}</div>
      <div class="grafico" id="g-twr"></div>
      <div class="leitura" id="l-twr"></div>
    </div>
    <p class="rodape-secao">Série até ${mesLongo(ultimo)}. Nome e valor de cada linha na ponta; tracejado é benchmark. A área entre Consolidado e CDI fica verde quando a carteira lidera e vermelha quando fica atrás. Toque ou arraste para ler um mês.${ultimo < e.edicao ? " A série ainda não inclui o mês desta edição." : ""}${ativas.length < SERIES.length ? " Renda fixa sai da janela quando há meses sem cobertura." : ""}</p>
    <details class="recolhe"><summary><span>Por ano civil</span>${ICONE.chev}</summary><div class="tabela" style="margin-top:8px">${tabelaAnual(serie)}</div></details>
    ${(e.panorama || []).length ? `<details class="recolhe"><summary><span>Panorama por janela</span>${ICONE.chev}</summary>
      <div class="tabela" style="margin-top:8px"><table><thead><tr><th>Janela</th><th>Ações</th><th>RF</th><th>Consol.</th><th>Ibov</th><th>CDI</th></tr></thead><tbody>
        ${e.panorama.map((l) => `<tr><td>${esc(l.janela)}</td>
          <td class="${l.acoes != null && l.ibov != null ? cls(l.acoes - l.ibov) : ""}">${pct(l.acoes, 1)}</td>
          <td class="${l.rf != null && l.cdi != null ? cls(l.rf - l.cdi) : ""}">${pct(l.rf, 1)}</td>
          <td class="${l.consolidado != null && l.cdi != null ? cls(l.consolidado - l.cdi) : ""}">${pct(l.consolidado, 1)}</td>
          <td>${pct(l.ibov, 1)}</td><td>${pct(l.cdi, 1)}</td></tr>`).join("")}
      </tbody></table><p class="rodape-secao" style="margin:0;padding:8px 16px 12px">Verde e vermelho: ações contra Ibovespa; RF e consolidado contra CDI.</p></div>
    </details>` : ""}
  </section>`;
}
function ligarEvolucao(el, e) {
  const serie = estado.faces.investimentos.serie;
  if (!serie?.length) return;
  $$("[data-j]", el).forEach((b) => b.addEventListener("click", () => {
    janela = +b.dataset.j;
    const sec = $("#sec-evol", el), novo = document.createElement("div");
    novo.innerHTML = evolucaoHtml(e); sec.replaceWith(novo.firstElementChild); ligarEvolucao(el, e);
  }));
  const rows = janela ? serie.slice(-janela) : serie;
  const ativas = SERIES.filter((s) => rows.every((r) => r[s.k] != null));
  const base = antes(rows[0].mes), rot = [base, ...rows.map((r) => r.mes)];
  // Destaque (casos 6 e 40): Consolidado e CDI na frente; sleeves e Ibovespa finos, como contexto.
  const series = ativas.map((s) => ({ ...s, pts: acumulado(rows, s.k), fina: !["r_consolidado", "cdi"].includes(s.k) }));
  const iC = series.findIndex((s) => s.k === "r_consolidado"), iCdi = series.findIndex((s) => s.k === "cdi");
  linhas($("#g-twr", el), rot, series, {
    fmtX: mesCurto, aria: "Retorno acumulado da carteira contra Ibovespa e CDI", altura: 240, rotulosFim: true,
    fmtFim: (v) => pct(v, 1), faixa: iC >= 0 && iCdi >= 0 ? { de: iC, ate: iCdi } : null,
    aoSelecionar: (i) => {
      $("#l-twr", el).innerHTML = `<div class="quando">${i === 0 ? `Base: fim de ${mesLongo(base)}` : `${mesCurto(rows[0].mes)} a ${mesCurto(rot[i])} · ${i} ${i === 1 ? "mês" : "meses"}`}</div>
        <div class="linhas num">${iC >= 0 && iCdi >= 0 ? `<span class="${cls(series[iC].pts[i] - series[iCdi].pts[i])}"><b>${pp(series[iC].pts[i] - series[iCdi].pts[i])}</b> consolidado vs CDI</span>` : ""}${series.map((s) => `<span>${s.nome} <b>${pct(s.pts[i], 1)}</b></span>`).join("")}</div>`;
    },
  });
}
const acumulado = (rows, k) => { let acc = 1; return [0, ...rows.map((r) => ((acc *= 1 + r[k]) - 1) * 100)]; };
const antes = (am) => { const [a, m] = am.split("-").map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`; };

function tabelaAnual(serie) {
  const anos = {};
  for (const r of serie) (anos[r.mes.slice(0, 4)] ||= []).push(r);
  const comp = (rows, k) => (rows.some((r) => r[k] == null) ? null : (rows.reduce((p, r) => p * (1 + r[k]), 1) - 1) * 100);
  const corpo = Object.entries(anos).reverse().map(([a, rows]) => {
    const ac = comp(rows, "r_acoes"), ib = comp(rows, "ibov"), co = comp(rows, "r_consolidado"), cd = comp(rows, "cdi");
    return `<tr><td>${a}${rows.length < 12 ? ` <span style="color:var(--label-2)">${rows.length}m</span>` : ""}</td>
      <td class="${co != null && cd != null ? cls(co - cd) : ""}">${pct(co, 1)}</td><td>${pct(cd, 1)}</td>
      <td class="${ac != null && ib != null ? cls(ac - ib) : ""}">${pct(ac, 1)}</td><td>${pct(ib, 1)}</td></tr>`;
  }).join("");
  return `<table><thead><tr><th>Ano</th><th>Carteira</th><th>CDI</th><th>Ações</th><th>Ibov</th></tr></thead><tbody>${corpo}</tbody></table>
    <p class="rodape-secao" style="margin:0;padding:8px 16px 12px">Verde: carteira acima do CDI, ações acima do Ibovespa.</p>`;
}

// =====================================================================
// Ações: a estratégia de seguir as casas
// =====================================================================
const selAc = { janela: 12, filtro: "todas", ordem: "peso" };

/** Track record da renda variável contra o Ibovespa numa janela da série (TWR real, não backtest). */
export function trackRecord(serie, n) {
  const rows = (n ? serie.slice(-n) : serie).filter((r) => r.r_acoes != null && r.ibov != null);
  if (rows.length < 2) return null;
  const cum = (k) => (rows.reduce((p, r) => p * (1 + r[k]), 1) - 1) * 100;
  const vol = (k) => { const xs = rows.map((r) => r[k]), m = xs.reduce((a, v) => a + v, 0) / xs.length; return Math.sqrt(xs.reduce((a, v) => a + (v - m) ** 2, 0) / (xs.length - 1)) * Math.sqrt(12) * 100; };
  const dd = (k) => { let acc = 1, pico = 1, pior = 0; rows.forEach((r) => { acc *= 1 + r[k]; pico = Math.max(pico, acc); pior = Math.min(pior, acc / pico - 1); }); return pior * 100; };
  return { n: rows.length, de: rows[0].mes, ate: rows[rows.length - 1].mes, rows,
    acoes: cum("r_acoes"), ibov: cum("ibov"), hits: rows.filter((r) => r.r_acoes > r.ibov).length,
    volA: vol("r_acoes"), volB: vol("ibov"), ddA: dd("r_acoes"), ddB: dd("ibov") };
}

const papeisDe = (txt) => String(txt || "").match(/\b[A-Z]{4}\d{1,2}\b/g) || [];

/**
 * Movimentos do mês. Ordens do report mandam; o app calcula trocas a partir das premissas:
 * sai quem SAIU do consenso (Δ, o sinal mais estável) ou, no modo amplo, também quem não tem voto;
 * entra quem tem votos ≥ mínimo e não está na carteira; 1 para 1 (sem aporte em ações), sob o teto de vendas.
 * Volatilidade: papel que caiu além do limiar no mês sai em 2 parcelas (não cristalizar o fundo de uma vez).
 */
export function movimentos(e, P) {
  const x = exposicao(e), E = P.execucao;
  const brasil = x.acoes.filter((a) => a.mercado === "Brasil" && a.tipo === "acao");
  const naCarteira = new Set(x.acoes.map((a) => a.papel));
  const cons = e.consenso;
  const votos = Object.fromEntries((cons?.placar || []).map((c) => [c.papel, c]));
  const gat = new Map(); (e.gatilhos || []).forEach((g) => g.papeis.forEach((p) => gat.set(p, g)));
  const ordens = (e.registro || []).filter((r) => r.ordem === "VENDER" || r.ordem === "COMPRAR").map((r) => {
    const papel = papeisDe(r.item)[0], pos = x.acoes.find((a) => a.papel === papel);
    const valor = pos?.valor ?? (parseFloat(String(r.referencia).replace(/[^\d,]/g, "").replace(",", ".")) || 0);
    return { id: r.id, ordem: r.ordem, papel, item: r.item, valor, isenta: papel ? isenta(papel) : false, resposta: estado.registro.investimentos[e.edicao]?.[r.id]?.valor || null };
  }).filter((o) => o.papel);
  const vendasOrdensIsentas = ordens.filter((o) => o.ordem === "VENDER" && o.isenta).reduce((s, o) => s + o.valor, 0);
  const emOrdem = new Set(ordens.map((o) => o.papel));

  const saiu = (a) => votos[a.papel] ? votos[a.papel].votos === 0 && (votos[a.papel].antes || 0) > 0 : false;
  const semVoto = (a) => !votos[a.papel] || !votos[a.papel].votos;
  const elegivel = (a) => !emOrdem.has(a.papel) && !gat.has(a.papel) && !a.nova;
  const saidas = brasil.filter((a) => elegivel(a) && (saiu(a) || (E.modo_troca === "amplo" && semVoto(a))))
    .map((a) => ({ ...a, motivo: saiu(a) ? `saiu do consenso (${votos[a.papel].antes} → 0)` : "sem voto no consenso", escalonar: (a.r1m_pct ?? 0) <= -E.limiar_vol }))
    // vender força primeiro: quem caiu menos no mês; quem saiu do consenso antes de quem só não tem voto
    .sort((a, b) => (saiu(b) - saiu(a)) || ((b.r1m_pct ?? 0) - (a.r1m_pct ?? 0)));
  const entradas = (cons?.placar || []).filter((c) => !naCarteira.has(c.papel) && c.votos >= E.votos_min)
    .map((c) => ({ ...c, delta: c.antes == null ? null : c.votos - c.antes }))
    .sort((a, b) => b.votos - a.votos || ((b.delta ?? 99) - (a.delta ?? 99)));

  let teto = Math.max(0, E.teto_vendas - vendasOrdensIsentas);
  const trocas = [];
  for (let i = 0; i < Math.min(E.trocas_mes, saidas.length, entradas.length); i++) {
    const s = saidas[i], agora = s.escalonar ? s.valor / 2 : s.valor;
    if (agora > teto) break;
    teto -= agora;
    trocas.push({ sai: s, entra: entradas[i], valor: s.valor, agora });
  }
  const giro = trocas.reduce((a, t) => a + t.agora, 0);
  const custo = giro * 2 * (E.custo_bps / 10000);
  const manter = brasil.filter((a) => votos[a.papel]?.votos > 0 && !emOrdem.has(a.papel));
  const monitorar = [...gat.values()].filter((g, i, arr) => arr.indexOf(g) === i);
  const semVotoLista = brasil.filter((a) => elegivel(a) && semVoto(a) && !saiu(a));
  return { ordens, trocas, saidas, entradas, manter, monitorar, semVotoLista, giro, custo, tetoRestante: teto, vendasOrdensIsentas, consensoParcial: /top|bloquead/i.test(`${cons?.fonte} ${cons?.advfn}`) };
}

export function telaAcoes(el, e) {
  const P = premissas(e), E = P.execucao, x = exposicao(e);
  const serie = estado.faces.investimentos.serie || [];
  const tr = trackRecord(serie, selAc.janela);
  const mv = movimentos(e, P);
  const sl = e.sleeves;
  const gapTR = tr ? tr.acoes - tr.ibov : null;
  const caro = E.custo_bps >= 40;

  // Conclusão em uma linha: o que fazer neste mês.
  const ordensAbertas = mv.ordens.filter((o) => !o.resposta);
  const fazer = [
    ...ordensAbertas.map((o) => `${o.ordem === "VENDER" ? "Vender" : "Comprar"} ${o.papel} (ordem do report)`),
    ...(!caro ? mv.trocas.map((t) => `trocar ${t.sai.papel} por ${t.entra.papel}`) : []),
  ];
  const titulo = fazer.length ? fazer.join("; ").replace(/^./, (c) => c.toUpperCase()) : "Não mexer";
  const resumoTR = tr ? `${tr.n} meses: ações ${pct(tr.acoes, 1)} contra Ibovespa ${pct(tr.ibov, 1)} (${pp(gapTR)}), acima em ${tr.hits} de ${tr.n} meses, volatilidade ${pctAbs(tr.volA, 1)} contra ${pctAbs(tr.volB, 1)}.` : "Série sem dados para a janela.";

  el.innerHTML = `
    <div class="tile-escuro">
      <div class="agora-cab"><div><div class="eyebrow">Estratégia das casas · ${mesCurto(e.base_report || e.edicao)}${e.base_report ? " (último report)" : ""}</div><h2>${esc(titulo)}</h2></div></div>
      ${brief({
        fazer: fazer.length ? `${fazer.length} ${fazer.length === 1 ? "movimento" : "movimentos"}; o resto da carteira fica como está.` : "Nenhuma ordem aberta e nenhum papel saiu do consenso. Não mexer é resultado válido.",
        porque: "O consenso prioriza ideias, não governa giro: no backtest o ganho foi +1,31 p.p./mês bruto, +0,31 líquido a 25 bps e negativo a 40 bps, sem significância.",
        objetivo: esc(resumoTR),
        proximo: `Report do dia ${CFG.ciclo.investimentos.report} confere o consenso completo e a execução na B3.`,
      })}
      ${ordensAbertas.length ? `<p class="rodape-secao" style="margin:12px 0 0;color:var(--tile-ink-2)">A execução aparece sozinha no report, na seção Execução, quando a B3 registrar a ordem.</p>` : ""}
    </div>

    <section class="secao">
      <div class="secao-cab"><h2>Movimentos do mês</h2><span class="acessorio">teto ${brlK(E.teto_vendas)}</span></div>
      ${mv.consensoParcial ? callout("Consenso com fonte parcial.", `${esc(e.consenso.fonte)}${e.consenso.advfn ? `; ADVFN ${esc(e.consenso.advfn)}` : ""}. Use as trocas como fila e confirme no ranking completo antes de executar.`, "warn") : ""}
      ${mv.ordens.length ? `<div class="rotulo-grupo">Ordens do report</div>
        <div class="lista">${mv.ordens.map((o) => `<div class="cel">
          <div class="principal"><div class="t">${o.ordem === "VENDER" ? "Vender" : "Comprar"} ${esc(o.papel)} ${o.resposta ? `<span class="chip pos">${esc(o.resposta)}</span>` : `<span class="chip warn">aberta</span>`}</div>
            <div class="d">${esc(o.item)} · ${o.isenta ? "conta no teto de R$ 20 mil" : `${classe(o.papel).tipo === "etf" ? "ETF" : "BDR"}: sem isenção, 15% sobre o ganho${e.prejuizo_rv?.[`se_vender_${o.papel}`] ? `; realiza ${brl(e.prejuizo_rv[`se_vender_${o.papel}`])} de prejuízo compensável` : ""}`}</div></div>
          <div class="direita num">${brl(o.valor)}</div></div>`).join("")}</div>` : ""}

      <div class="rotulo-grupo">Trocas pelas premissas</div>
      ${mv.trocas.length ? `<div class="card trocas">${mv.trocas.map((t) => `
        <div class="troca">
          <div class="troca-lado"><span class="chip neg">Sai</span><b>${esc(t.sai.papel)}</b><small class="num">${brl(t.valor)} · ${esc(t.sai.motivo)} · ${pct(t.sai.r1m_pct, 1)} no mês</small></div>
          <div class="troca-seta" aria-hidden="true">→</div>
          <div class="troca-lado"><span class="chip pos">Entra</span><b>${esc(t.entra.papel)}</b><small class="num">${t.entra.votos} votos${t.entra.delta == null ? " · entrou agora" : t.entra.delta ? ` · ${t.entra.delta > 0 ? "+" : "−"}${Math.abs(t.entra.delta)}` : ""}</small></div>
          <div class="troca-exec num">${t.sai.escalonar ? `Em 2 parcelas: ${brl(t.agora)} agora, o resto no mês seguinte (caiu mais de ${n1(E.limiar_vol)}% no mês; não cristalizar o fundo de uma vez).` : `Inteira: ${brl(t.valor)}, venda e compra no mesmo pregão.`}</div>
        </div>`).join("")}
        <div class="troca-total num">Vendas isentas no mês: ${brl(mv.giro + mv.vendasOrdensIsentas)} de ${brl(E.teto_vendas)} · custo estimado ${brl(mv.custo)} a ${E.custo_bps} bps por perna${caro ? ". <b>Com esse custo, o histórico do consenso fica negativo: não trocar.</b>" : ""}</div>
      </div>`
      : `<div class="card"><p class="vazio-txt">${E.modo_troca === "saiu" ? "Nenhum papel da carteira saiu do consenso neste mês, então não há troca." : "Nenhuma troca cabe nas premissas (votos mínimos, teto de vendas ou entradas disponíveis)."} ${mv.entradas.length ? `Fila de entrada, para quando houver venda decidida: ${mv.entradas.map((c) => `${esc(c.papel)} (${c.votos})`).join(", ")}.` : ""}</p></div>`}

      ${mv.monitorar.length ? `<div class="rotulo-grupo">Com gatilho definido</div>
        <div class="lista">${mv.monitorar.map((g) => `<details class="cel"><summary>
          <div class="principal"><div class="t">${esc(g.papeis.length ? g.papeis.join(", ") : g.rotulo || "")} <span class="chip warn">monitorar</span></div><div class="d">${esc(statusTxt(g.status))}</div></div>${ICONE.chev}</summary>
          <div class="mais">${esc(g.texto)}</div></details>`).join("")}</div>` : ""}

      ${mv.semVotoLista.length && E.modo_troca === "saiu" ? `<details class="recolhe"><summary><span>Sem voto das casas (${mv.semVotoLista.length})</span>${ICONE.chev}</summary>
        <div class="lista" style="margin-top:8px">${mv.semVotoLista.map((a) => `<div class="cel"><div class="principal"><div class="t">${esc(a.papel)}</div><div class="d num">${pctAbs(a.pct_patr, 1)} do patrimônio · ${pct(a.r1m_pct, 1)} no mês${e.consenso?.secundaria?.placar?.[a.papel] ? ` · ${esc(e.consenso.secundaria.nome)}: ${e.consenso.secundaria.placar[a.papel]} votos` : ""}</div></div></div>`).join("")}</div>
        <p class="rodape-secao">Fora do top do consenso não é sinal de venda: pode ser tese de dividendos ou small cap. Para incluí-los nas trocas, mude o modo em Premissas.</p></details>` : ""}
      <p class="rodape-secao">Trocas são 1 por 1, sem dinheiro novo em ações. ETF e BDR não entram nas trocas (sem isenção; ficam na aba Global). O report decide; o app mostra a conta.</p>
    </section>

    ${teseHtml(e)}

    <section class="secao">
      <div class="secao-cab"><h2>Track record</h2>${segCard("sel-tr", [["12", "12m"], ["24", "24m"], ["36", "36m"], ["0", "Tudo"]], String(selAc.janela))}</div>
      ${tr ? `<div class="card">
        <div class="grafico" id="g-tr"></div>
        <div class="leitura" id="l-tr"></div>
      </div>
      ${metricas([
        { v: pp(gapTR), rot: "Contra o Ibovespa", d: `${pct(tr.acoes, 1)} contra ${pct(tr.ibov, 1)}`, cls: cls(gapTR) },
        { v: `${tr.hits}/${tr.n}`, rot: "Meses acima", d: `${pctAbs((tr.hits / tr.n) * 100)} dos meses` },
        { v: pctAbs(tr.volA, 1), rot: "Volatilidade a.a.", d: `Ibovespa ${pctAbs(tr.volB, 1)}`, cls: tr.volA < tr.volB ? "pos" : "neg" },
        { v: pct(tr.ddA, 1), rot: "Pior queda", d: `Ibovespa ${pct(tr.ddB, 1)}`, cls: tr.ddA > tr.ddB ? "pos" : "neg" },
      ])}
      ${callout(gapTR >= 0 ? "Bateu o índice na janela." : "Ficou atrás do índice na janela.", esc(conclusaoTR(tr, sl)), gapTR >= 0 ? "bom" : "tint")}` : `<div class="card"><p class="vazio-txt">Série insuficiente.</p></div>`}
      <p class="rodape-secao">Verde: distância quando suas ações lideram; vermelho: quando o Ibovespa lidera. TWR da carteira real mês a mês (ações Brasil e exterior juntas), não backtest da composição atual. O Ibovespa só mede bem a parte Brasil.${(estado.faces.investimentos.edicao?.pendencias_dados || []).some((p) => /2022-2024/.test(p)) ? " Série de 2022 a 2024 ainda não auditada." : ""}</p>
    </section>

    ${e.consenso ? `<section class="secao">
      <div class="secao-cab"><h2>Consenso das casas</h2><span class="acessorio">votos</span></div>
      <div class="card">
        ${halteres(e.consenso.placar.slice().sort((a, b) => b.votos - a.votos || (b.votos - (b.antes ?? 0)) - (a.votos - (a.antes ?? 0))).map((c) => ({
          rot: c.papel, sub: `${naCart(x, c.papel) ? "na carteira" : "fora da carteira"}${c.antes == null ? " · entrou agora" : ""}`, a: c.antes ?? 0, b: c.votos,
        })), { fmt: (v) => String(v), fmtDif: (d) => (d === 0 ? "=" : `${d > 0 ? "+" : "−"}${Math.abs(d)}`), sufixo: " votos", rotA: "mês anterior", rotB: "agora", maiorMelhor: true, min: 0 })}
      </div>
      <p class="rodape-secao">${esc(e.consenso.fonte)}. Peso igual por casa; o que entrou e saiu (Δ, o traço entre anel e ponto) é o sinal mais estável.${e.consenso.secundaria ? ` Fonte secundária (${esc(e.consenso.secundaria.nome)}) não entra na conta.` : ""}</p>
    </section>` : ""}

    ${efetividadeHtml(e, x)}
    ${fluxoHtml(e)}

    ${concContrHtml(e, x, P)}

    <section class="secao">
      <div class="secao-cab"><h2>Carteira de ações</h2>${segCard("sel-ordem", [["peso", "Peso"], ["1m", "1m"]], selAc.ordem)}</div>
      ${chips("sel-filtro", [{ k: "todas", rot: "Todas", n: x.acoes.length }, { k: "Brasil", rot: "Brasil", n: x.acoes.filter((a) => a.mercado === "Brasil").length }, { k: "exterior", rot: "Exterior", n: x.acoes.filter((a) => a.mercado !== "Brasil").length }], selAc.filtro)}
      <div class="lista">${listaAcoes(e, x, mv, P)}</div>
      ${e.acoes_nota ? `<p class="rodape-secao">${esc(e.acoes_nota)}</p>` : ""}
    </section>
    ${rodape(e)}`;

  ligarIr(el);
  ligar(el, "sel-tr", (k) => { selAc.janela = +k; telaAcoes(el, e); });
  ligar(el, "sel-filtro", (k) => { selAc.filtro = k; telaAcoes(el, e); });
  ligar(el, "sel-ordem", (k) => { selAc.ordem = k; telaAcoes(el, e); });
  if (tr) {
    const rot = [antes(tr.de), ...tr.rows.map((r) => r.mes)];
    const ser = [{ nome: "Suas ações", cor: "var(--serie-2)", pts: acumulado(tr.rows, "r_acoes") }, { nome: "Ibovespa", cor: "var(--serie-bench-1)", bench: true, pts: acumulado(tr.rows, "ibov") }];
    linhas($("#g-tr", el), rot, ser, {
      fmtX: mesCurto, altura: 200, aria: "Retorno acumulado das ações contra o Ibovespa", faixa: { de: 0, ate: 1 }, rotulosFim: true, fmtFim: (v) => pct(v, 1),
      aoSelecionar: (i) => {
        const g = ser[0].pts[i] - ser[1].pts[i];
        $("#l-tr", el).innerHTML = `<div class="quando">${i === 0 ? `Base: fim de ${mesLongo(rot[0])}` : `até ${mesLongo(rot[i])}`}</div>
          <div class="linhas num"><span>Ações <b>${pct(ser[0].pts[i], 1)}</b></span><span>Ibovespa <b>${pct(ser[1].pts[i], 1)}</b></span><span class="${cls(g)}">${pp(g)}</span></div>`;
      },
    });
  }
}
function teseHtml(e) {
  const t = e.tese_info; if (!t) return "";
  const delta = t.pontuacao != null && t.anterior != null ? t.pontuacao - t.anterior : null;
  const resp = t.decisao ? estado.registro.investimentos[e.edicao]?.[t.decisao]?.valor : null;
  return `<section class="secao">
    <div class="secao-cab"><h2>Tese em teste</h2><span class="acessorio">${esc(t.nome)}</span></div>
    <div class="card">
      <div class="ponte num" style="border:0;margin:0;padding:0">
        <div><span>Pontuação</span><b>${t.pontuacao ?? "n/d"}</b></div>
        <div><span>Mês anterior</span><b>${t.anterior ?? "n/d"}${delta ? ` <small class="${cls(delta)}">(${delta > 0 ? "+" : "−"}${Math.abs(delta)})</small>` : ""}</b></div>
        <div><span>Faixa</span><b style="font-size:calc(15px * var(--esc))">${esc((t.faixa || "n/d").replace(/\s*\(em teste\)/i, ""))}</b></div>
      </div>
      ${t.gatilho ? callout(t.aceso ? "Gatilho aceso na letra." : "Gatilho.", esc(t.gatilho), t.aceso ? "warn" : "tint") : ""}
      ${t.proximo ? `<p class="rodape-secao" style="margin:10px 0 0"><b>Próximo evento.</b> ${esc(t.proximo)}</p>` : ""}
      ${resp ? `<div style="margin-top:12px"><span class="chip pos">Respondido: ${esc(resp)}</span></div>` : ""}
    </div>
  </section>`;
}
const naCart = (x, papel) => x.acoes.some((a) => a.papel === papel);

/** Concentração (k maiores sobre o patrimônio total) e quem fez o retorno de 12 meses, em p.p. da carteira. */
function concContrHtml(e, x, P) {
  const acs = x.acoes.filter((a) => a.pct_patr != null);
  if (acs.length < 3) return "";
  const k = Math.min(5, acs.length - 1);
  const ord = acs.slice().sort((a, b) => b.pct_patr - a.pct_patr), topPatr = ord.slice(0, k).reduce((s, a) => s + a.pct_patr, 0);
  const rvPatr = acs.reduce((s, a) => s + a.pct_patr, 0);
  const acimaTeto = acs.filter((a) => a.tipo === "acao" && a.pct_patr > P.limites.acao_max);
  const contr = acs.filter((a) => a.contr12m_pp != null);
  const somaC = contr.reduce((s, a) => s + a.contr12m_pp, 0);
  const pos = contr.filter((a) => a.contr12m_pp > 0).sort((a, b) => b.contr12m_pp - a.contr12m_pp);
  const neg = contr.filter((a) => a.contr12m_pp < 0).sort((a, b) => a.contr12m_pp - b.contr12m_pp);
  const top2 = pos.slice(0, 2).reduce((s, a) => s + a.contr12m_pp, 0);
  return `<section class="secao">
      <div class="secao-cab"><h2>Concentração</h2><span class="acessorio">% do patrimônio total</span></div>
      <div class="card">${concentracao(acs.map((a) => ({ rot: a.papel, sub: a.mercado !== "Brasil" ? a.mercado : a.tipo !== "acao" ? a.tipo.toUpperCase() : "", v: a.pct_patr })),
        { k, fmt: (v) => pctAbs(v, 1), rotulo: (n) => `${n} maiores = ${pctAbs(topPatr, 1)} do patrimônio (${Math.round((topPatr / rvPatr) * 100)}% das ações)`, max: 10 })}</div>
      <p class="rodape-secao">${acimaTeto.length ? `${acimaTeto.map((a) => esc(a.papel)).join(", ")} ${acimaTeto.length === 1 ? "passa" : "passam"} do teto de ${n1(P.limites.acao_max)}% do patrimônio por ação.` : `Nenhuma ação passa do teto de ${n1(P.limites.acao_max)}% do patrimônio.`} Concentração medida sobre o patrimônio total, não sobre o book de ações.</p>
    </section>
    ${contr.length >= 3 ? `<section class="secao">
      <div class="secao-cab"><h2>Quem fez o retorno</h2><span class="acessorio">12 meses, p.p.</span></div>
      <div class="card">${divergente(contr.map((a) => ({ rot: a.papel, v: a.contr12m_pp })), { fmt: (v) => pp(v), rotuloZero: "0" })}</div>
      <p class="rodape-secao num">Soma ${pp(somaC)}.${pos.length ? ` ${pos.slice(0, 2).map((a) => esc(a.papel)).join(" e ")} ${pos.length > 1 ? "trouxeram" : "trouxe"} ${pp(top2)}` : ""}${neg.length ? `; ${neg.slice(0, 2).map((a) => esc(a.papel)).join(" e ")} ${neg.length > 1 ? "tiraram" : "tirou"} ${pp(neg.slice(0, 2).reduce((s, a) => s + a.contr12m_pp, 0))}` : ""}. Contribuição = peso × retorno de cada papel na carteira de ações.</p>
    </section>` : ""}`;
}

function conclusaoTR(tr, sl) {
  const partes = [];
  const g = tr.acoes - tr.ibov;
  partes.push(`Em ${tr.n} meses as ações ${g >= 0 ? "ganharam" : "perderam"} ${n1(Math.abs(g))} p.p. do Ibovespa`);
  if (tr.volA < tr.volB && tr.ddA > tr.ddB) partes.push(`com menos risco: volatilidade ${n1(tr.volB - tr.volA)} p.p. menor e queda máxima ${n1(tr.ddA - tr.ddB)} p.p. mais rasa`);
  else if (tr.volA > tr.volB) partes.push(`e com mais volatilidade que o índice`);
  let txt = partes.join(", ") + ".";
  if (sl?.brasil && sl?.internacional) {
    const deFora = Math.abs(sl.internacional.contrib_gap ?? 0) > Math.abs(sl.brasil.contrib_gap ?? 0);
    txt += ` No último mês, o pedaço Brasil fez ${pct(sl.brasil.retorno, 1)} (${pp(sl.brasil.gap_ibov)} contra o Ibovespa) e o exterior ${pct(sl.internacional.retorno, 1)}; a diferença para o índice veio mais ${deFora ? "do exterior" : "da escolha das ações brasileiras"}.`;
  }
  txt += " Seguir as casas não mostrou alfa estatisticamente distinguível; serve como filtro de entrada e saída, com giro mínimo.";
  return txt;
}

function efetividadeHtml(e, x) {
  const ef = e.efetividade;
  if (ef) {
    const chipStatus = (s) => (/NÃO|NAO/.test(s) ? "neg" : /EXECUTADO|MANTIDO/.test(s) ? "pos" : "warn");
    return `<section class="secao"><div class="secao-cab"><h2>Efetividade</h2><span class="acessorio">${esc(ef.referencia || "")}</span></div>
      <div class="lista">${(ef.itens || []).map((i) => `<details class="cel"><summary>
        <div class="principal"><div class="t">${esc(i.papel)} <span class="chip ${chipStatus(i.status)}">${esc(i.status)}</span></div><div class="d">${esc(i.recomendado)}</div></div>
        <div class="direita">${i.veredicto ? `<span class="chip">${esc(i.veredicto)}</span>` : ""}</div></summary><div class="mais">${esc(i.consequencia)}</div></details>`).join("")}</div>
      ${ef.aprendizado ? `<p class="rodape-secao"><b>Aprendizado.</b> ${esc(ef.aprendizado)}</p>` : ""}</section>`;
  }
  // Sem bloco de efetividade no estado: reconstrói das negociações do mês (preço de execução contra o fechamento).
  const neg = (e.negociacoes || []).map((n) => {
    const pos = x.acoes.find((a) => a.papel === n.papel), pAtual = pos?.qtd ? pos.valor / pos.qtd : null;
    const compra = n.compra > 0, pm = compra ? n.pm_compra : n.pm_venda;
    const r = pAtual && pm ? (pAtual / pm - 1) * 100 : null;
    const qtd = compra ? n.compra : n.venda;
    return { ...n, compra, pm, pAtual, r, rs: r != null ? (compra ? 1 : -1) * (pAtual - pm) * qtd : null, qtd };
  });
  if (!neg.length) return "";
  return `<section class="secao"><div class="secao-cab"><h2>Negociações do mês</h2><span class="acessorio">execução × fechamento</span></div>
    <div class="lista">${neg.map((n) => `<div class="cel"><div class="principal"><div class="t">${n.compra ? "Comprou" : "Vendeu"} ${esc(n.papel)} <span class="chip">sem veredicto ainda</span></div>
      <div class="d num">${n.qtd} a ${n.pm != null ? "R$ " + n.pm.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "n/d"} em ${esc(n.data)}${n.pAtual ? ` · fechou o mês a R$ ${n.pAtual.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : " · sem posição para comparar"}</div></div>
      <div class="direita num">${n.r != null ? `<span class="${cls(n.compra ? n.r : -n.r)}">${pct(n.r, 1)}</span><div class="d ${cls(n.rs)}">${brlD(n.rs)}</div>` : "n/d"}</div></div>`).join("")}</div>
    <p class="rodape-secao">Dias entre a execução e o fechamento do mês: um mês raramente decide. O report da próxima edição traz o veredicto com o contrafactual e o consenso.</p></section>`;
}

function fluxoHtml(e) {
  const fx = e.fluxo_estrangeiro;
  if (!fx) return "";
  return `<section class="secao"><div class="secao-cab"><h2>Regime de execução</h2><span class="acessorio">fluxo estrangeiro · ${mesCurto(fx.mes)}</span></div>
    <div class="card">
      <div class="ponte num" style="border:0;margin:0;padding:0">
        <div><span>Fluxo</span><b class="${cls(fx.valor_bi)}">${fx.valor_bi == null ? "n/d" : (fx.valor_bi > 0 ? "+" : "−") + "R$ " + n1(Math.abs(fx.valor_bi)) + " bi"}</b></div>
        <div><span>Ibovespa</span><b class="${cls(fx.ibov_mes_pct)}">${pct(fx.ibov_mes_pct, 1)}</b></div>
        <div><span>Suas ações</span><b class="${cls(fx.carteira_acoes_mes_pct)}">${pct(fx.carteira_acoes_mes_pct, 1)}</b></div>
      </div>
      ${fx.leitura ? `<p class="rodape-secao" style="margin:12px 0 0">${esc(fx.leitura)}</p>` : ""}
    </div>
    <p class="rodape-secao">Fluxo explica o mês (r = 0,58) mas não prevê o seguinte (r = −0,04). Uso: venda já decidida ganha urgência com entrada forte e índice esticado; nunca esperar fluxo para comprar.</p></section>`;
}

function listaAcoes(e, x, mv, P) {
  const trocaSai = new Set(mv.trocas.map((t) => t.sai.papel));
  const ordem = new Map(mv.ordens.map((o) => [o.papel, o.ordem]));
  const gat = new Set(mv.monitorar.flatMap((g) => g.papeis));
  const votos = Object.fromEntries((e.consenso?.placar || []).map((c) => [c.papel, c.votos]));
  const lista = x.acoes.filter((a) => selAc.filtro === "todas" || (selAc.filtro === "Brasil" ? a.mercado === "Brasil" : a.mercado !== "Brasil"))
    .sort((a, b) => (selAc.ordem === "peso" ? (b.valor || 0) - (a.valor || 0) : (b.r1m_pct ?? -1e9) - (a.r1m_pct ?? -1e9)));
  const maxPeso = Math.max(...x.acoes.map((a) => a.pct_patr || 0), 1);
  const chipDe = (a) => ordem.has(a.papel) ? [ordem.get(a.papel).toLowerCase(), ordem.get(a.papel) === "VENDER" ? "neg" : "pos"]
    : trocaSai.has(a.papel) ? ["troca", "neg"] : gat.has(a.papel) ? ["gatilho", "warn"] : a.nova ? ["nova", "tint"]
    : votos[a.papel] ? [`${votos[a.papel]} votos`, "pos"] : null;
  return lista.map((a) => {
    const c = chipDe(a), acima = a.tipo === "acao" && a.pct_patr > P.limites.acao_max;
    return `<details class="cel"><summary>
      <div class="principal"><div class="t">${esc(a.papel)} ${c ? `<span class="chip ${c[1]}">${esc(c[0])}</span>` : ""}${acima ? ` <span class="chip warn">acima do teto</span>` : ""}</div>
        <div class="d num">${pctAbs(a.pct_patr, 1)} do patr. · ${a.mercado}${a.tipo !== "acao" ? ` · ${a.tipo.toUpperCase()}` : ""}</div></div>
      <div class="direita num">${brl(a.valor)}<div class="d ${cls(a.r1m_pct)}">${pct(a.r1m_pct, 1)} ${a.nova ? "desde a compra" : "1m"}</div></div>
    </summary>
    <div class="barra" style="margin-top:8px"><i style="width:${((a.pct_patr || 0) / maxPeso) * 100}%"></i></div>
    <div class="mais">${esc(a.posicao)}${a.nota ? ` ${esc(a.nota)}.` : ""}${acima ? ` Acima do teto de ${n1(P.limites.acao_max)}% do patrimônio por ação.` : ""}</div></details>`;
  }).join("");
}

// =====================================================================
// Renda fixa
// =====================================================================
export function telaRF(el, e) {
  const x = exposicao(e), P = premissas(e), R = P.retornos;
  const rfTot = x.rf, rfItens = e.renda_fixa || [];
  if (!rfItens.length || !rfTot) { el.innerHTML = `<div class="estado-face"><b>Sem renda fixa nesta edição</b>O estado do report não trouxe títulos de renda fixa.</div>`; return; }
  const card = (e.cards || []).find((c) => c.id === "renda_fixa");
  const idx = ["pos", "ipca", "pre"].map((k) => {
    const alvoBrl = (P.rf[k] / 100) * rfTot, gap = alvoBrl - x.rfIdx[k];
    return { k, atual: x.rfPct[k], alvo: P.rf[k], valor: x.rfIdx[k], gap, st: statusBanda(x.rfPct[k], P.rf[k], P.banda * 2), ret: k === "pos" ? R.cdi : R[k] };
  });
  // Destino do aporte: preenche do maior déficit ao menor; renda variável só se a regra permitir.
  const def = idx.filter((i) => i.gap > 0).sort((a, b) => b.gap - a.gap);
  let resto = P.aporte; const destino = [];
  for (const d of def) { if (resto <= 0) break; const v = Math.min(resto, d.gap); destino.push({ rot: ROT_RF[d.k], v }); resto -= v; }
  if (resto > 0) destino.push({ rot: ROT_RF.pos, v: resto, sobra: true });
  const al = e.alocacao || {};
  const semFgc = rfItens.filter((r) => r.fgc === false).reduce((s, r) => s + r.valor, 0);
  const comFgc = rfItens.filter((r) => r.fgc === true).reduce((s, r) => s + r.valor, 0);
  const isento = rfItens.filter((r) => r.regime === "isento").reduce((s, r) => s + r.valor, 0);
  const pctTot = (v) => (v / x.tot) * 100;
  const maior = rfItens.slice().sort((a, b) => b.valor - a.valor)[0];
  const PAPEL = {
    pos: "Liquidez e carrego. Rende o CDI do período; é o colchão que recebe o que não tem destino melhor.",
    ipca: "Proteção real. Ganha da inflação por contrato; marcação a mercado oscila com o juro longo.",
    pre: "Trava a taxa de hoje. Ganha se o juro cair; a régua de taxa decide quanto entra.",
  };

  el.innerHTML = `
    <div class="card heroi">
      <div class="rotulo">Renda fixa · ${pctAbs(pctTot(rfTot), 1)} do patrimônio (alvo ${pctAbs(P.alocacao.rf, 1)})</div>
      <div class="valor num">${brl(rfTot)}</div>
      ${card && card.carteira_pct != null && card.benchmark_pct != null ? `<div class="delta num"><span class="${cls(card.carteira_pct - card.benchmark_pct)}">${pp(card.carteira_pct - card.benchmark_pct)}</span> <span style="color:var(--label-2)">contra o CDI em 12 meses (${pct(card.carteira_pct, 1)} × ${pct(card.benchmark_pct, 1)}; isentos com gross-up)</span></div>` : ""}
      <div class="split" role="img" aria-label="Renda fixa por indexador">${idx.map((i) => `<i style="width:${i.atual}%;background:${COR_RF[i.k]}"></i>`).join("")}</div>
      <div class="legenda num">${idx.map((i) => `<span><i style="background:${COR_RF[i.k]}"></i>${ROT_RF[i.k]} <b style="color:var(--label)">${pctAbs(i.atual)}</b></span>`).join("")}</div>
    </div>

    <section class="secao">
      <div class="secao-cab"><h2>Estratégia por indexador</h2><span class="acessorio">% da renda fixa</span></div>
      <div class="lista">${idx.map((i) => `<div class="cel">
        <div class="principal"><div class="t">${ROT_RF[i.k]} <span class="chip ${i.st[1]}">${i.st[0]}</span></div>
          <div class="d num">${brl(i.valor)} · alvo ${pctAbs(i.alvo)} · premissa ${pctAbs(i.ret, 1)} a.a.</div></div>
        <div class="direita num">${pctAbs(i.atual, 1)}<div class="d">${Math.abs(i.gap) < 500 ? "no alvo" : `${i.gap > 0 ? "faltam" : "sobram"} ${brlK(Math.abs(i.gap))}`}</div></div>
        <div class="barra faixa"><s style="left:${Math.max(0, i.alvo - P.banda * 2)}%;width:${P.banda * 4}%"></s><i style="width:${Math.min(100, i.atual)}%"></i><b style="left:${i.alvo}%"></b></div>
        <p class="d" style="grid-column:1/-1;margin:2px 0 0">${PAPEL[i.k]}</p>
      </div>`).join("")}</div>
      <p class="rodape-secao">Faixa cinza = alvo ± ${n1(P.banda * 2)} p.p. da RF (o dobro da banda do patrimônio, porque a base é menor). Pós entra como o resto: ajuste IPCA+ e pré em Premissas.</p>
    </section>

    <section class="secao">
      <div class="secao-cab"><h2>Destino do aporte</h2><span class="acessorio">${brl(P.aporte)}/mês</span></div>
      <div class="card">
        ${destino.map((d) => acaoLinha({ titulo: `${d.rot}: ${brl(d.v)}`, texto: d.sobra ? "Sem déficit nos alvos: o resto fica no pós até ter destino." : `Fecha parte do déficit contra o alvo.` })).join("")}
      </div>
      <p class="rodape-secao">${P.execucao.aporte_mensal == null ? "Aporte = média dos últimos 6 meses de entradas na B3; mude em Premissas." : "Aporte definido em Premissas."} ${P.execucao.sem_aporte_acoes ? "Regra em vigor: dinheiro novo não vai para ações." : ""}</p>
    </section>

    ${e.prefixado ? `<section class="secao">
      <div class="secao-cab"><h2>Prefixado</h2><span class="acessorio">${esc(e.prefixado.titulo)}</span></div>
      <div class="card">
        <div class="ponte num" style="border:0;margin:0;padding:0">
          <div><span>Hoje</span><b>${brl(x.rfIdx.pre)}</b></div>
          <div><span>Alvo do plano</span><b>${brl(e.prefixado.alvo_brl)}</b></div>
          <div><span>Falta</span><b>${brl(Math.max(0, (e.prefixado.alvo_brl || 0) - x.rfIdx.pre))}</b></div>
        </div>
        ${e.prefixado.regua ? `<div class="regua">${e.prefixado.regua.split(";").map((r) => `<div>${esc(r.trim())}</div>`).join("")}</div>` : ""}
        ${e.prefixado.taxa_ref ? `<p class="rodape-secao" style="margin:8px 0 0">Taxa de referência: ${esc(e.prefixado.taxa_ref)}.${e.prefixado.vetados ? ` Vetado: ${esc(e.prefixado.vetados)}.` : ""}</p>` : ""}
      </div>
      ${e.prefixado.recursos ? `<p class="rodape-secao">Recursos: ${esc(e.prefixado.recursos)}. A compra aparece sozinha quando a B3 registrar o título.</p>` : ""}
    </section>` : ""}

    <section class="secao">
      <div class="secao-cab"><h2>Crédito e proteção</h2><span class="acessorio">% do patrimônio</span></div>
      <div class="lista num">
        ${limiteLinha("Crédito sem FGC", semFgc, pctTot(semFgc), P.limites.sem_fgc_max, "debêntures, CRI e CRA")}
        ${al.mcmv_brl != null ? limiteLinha("Fator MCMV", al.mcmv_brl, pctTot(al.mcmv_brl), P.limites.mcmv_max, "construtoras e crédito imobiliário") : ""}
        <div class="cel"><div class="principal"><div class="t">Coberto por FGC ou FGCoop</div><div class="d">${brl(comFgc)} · até R$ 250 mil por CPF e instituição</div></div><div class="direita">${pctAbs((comFgc / rfTot) * 100)}<div class="d">da RF</div></div></div>
        <div class="cel"><div class="principal"><div class="t">Isento de IR</div><div class="d">${brl(isento)} · LCA, LCI, CRI, CRA</div></div><div class="direita">${pctAbs((isento / rfTot) * 100)}<div class="d">da RF</div></div></div>
        ${maior ? `<div class="cel"><div class="principal"><div class="t">Maior título</div><div class="d">${esc(maior.ativo)}${maior.fgc && maior.valor > 250000 ? ` · acima do limite do ${fundo(maior.ativo)}` : maior.fgc ? ` · dentro do ${fundo(maior.ativo)}` : " · sem FGC"}</div></div><div class="direita">${pctAbs(pctTot(maior.valor), 1)}<div class="d">do total</div></div></div>` : ""}
        ${al.protecao_real_pct != null ? `<div class="cel"><div class="principal"><div class="t">Proteção real</div><div class="d">${brl(al.protecao_real_brl)} em IPCA+</div></div><div class="direita">${pctAbs(al.protecao_real_pct, 1)}<div class="d">do total</div></div></div>` : ""}
      </div>
    </section>

    ${rfItens.filter((r) => r.pct_cdi != null).length >= 2 ? `<section class="secao">
      <div class="secao-cab"><h2>Cada título contra o CDI</h2><span class="acessorio">% do CDI do período</span></div>
      <div class="card">${divergente(rfItens.filter((r) => r.pct_cdi != null).map((r) => ({ rot: r.ativo, sub: [r.regime === "isento" ? "isento, bruto equivalente" : r.regime, r.desde ? `desde ${r.desde}` : "", brlK(r.valor)].filter(Boolean).join(" · "), v: r.pct_cdi })),
        { fmt: (v) => pctAbs(v, 0), zero: 100, rotuloZero: "100% do CDI" })}</div>
      <p class="rodape-secao">À direita da régua, o título rendeu mais que o CDI dos mesmos meses em que esteve na carteira; à esquerda, menos. LCA, LCI, CRI e CRA comparados pelo bruto equivalente (÷ 0,85), nunca pelo isento cru.</p>
    </section>` : ""}

    <section class="secao">
      <div class="secao-cab"><h2>Títulos</h2><span class="acessorio">${rfItens.length}</span></div>
      <div class="lista">
        ${rfItens.slice().sort((a, b) => (b.valor || 0) - (a.valor || 0)).map((r) => {
          const sub = [r.indexador, r.regime, r.fgc == null ? "" : r.fgc ? "FGC" : "sem FGC", r.base].filter(Boolean).join(" · ");
          return `<div class="cel"><div class="principal"><div class="t">${esc(r.ativo)}</div><div class="d">${esc(sub)}</div></div><div class="direita num">${brl(r.valor)}<div class="d">${r.pct_patr != null ? pctAbs(r.pct_patr, 1) + " do patr." : ""}</div></div></div>`;
        }).join("")}
      </div>
      ${e.renda_fixa_nota ? `<p class="rodape-secao">${esc(e.renda_fixa_nota)}</p>` : ""}
      <p class="rodape-secao">FGC e IR inferidos pelo tipo do título; debênture só é isenta se incentivada (não informado).</p>
    </section>
    ${rodape(e)}`;
  ligarIr(el);
}
const fundo = (ativo) => (/sicoob|sicredi|cresol|unicred|cooperativ/i.test(ativo) ? "FGCoop" : "FGC");
const COR_RF = { pos: "var(--serie-3)", ipca: "var(--serie-1)", pre: "var(--serie-4)" };
const limiteLinha = (t, v, p, max, d) => `<div class="cel"><div class="principal"><div class="t">${t} <span class="chip ${p > max ? "warn" : "pos"}">${p > max ? "acima do limite" : "dentro"}</span></div><div class="d">${brl(v)} · ${d} · limite ${pctAbs(max)}</div></div>
  <div class="direita">${pctAbs(p, 1)}</div><div class="barra faixa"><i style="width:${Math.min(100, (p / Math.max(max * 1.5, p)) * 100)}%"></i><b style="left:${(max / Math.max(max * 1.5, p)) * 100}%"></b></div></div>`;

// =====================================================================
// Global: dolarização e exposição internacional
// =====================================================================
export function telaGlobal(el, e) {
  const x = exposicao(e), P = premissas(e), sl = e.sleeves?.internacional;
  const usdPct = (x.usd / x.tot) * 100;
  const est = x.acoes.filter((a) => a.mercado !== "Brasil");
  const brUsd = x.acoes.filter((a) => a.mercado === "Brasil" && a.moeda === "USD");
  const mercados = [
    { k: "eua", rot: "EUA", atual: x.pct.eua + x.pct.outros, alvo: P.alocacao.eua, papeis: est.filter((a) => a.mercado !== "China") },
    { k: "china", rot: "China", atual: x.pct.china, alvo: P.alocacao.china, papeis: est.filter((a) => a.mercado === "China") },
  ].map((m) => ({ ...m, gap: ((m.alvo - m.atual) / 100) * x.tot, st: statusBanda(m.atual, m.alvo, bandaDe(m.alvo, P)) }));
  const serieIntl = e.sleeves?.serie_intl_vs_sp_brl ? Object.entries(e.sleeves.serie_intl_vs_sp_brl) : [];
  const china = mercados[1];

  el.innerHTML = `
    <div class="card heroi">
      <div class="rotulo">Dolarização · ativos cotados em dólar</div>
      <div class="valor num">${pctAbs(usdPct, 1)} <span style="font:var(--t-title3);color:var(--label-2)">do patrimônio</span></div>
      <div class="delta num" style="color:var(--label-2)">${brl(x.usd)}; risco estrangeiro de fato ${pctAbs(x.pct.eua + x.pct.outros + x.pct.china, 1)}${brUsd.length ? ` (${brUsd.map((a) => a.papel).join(", ")} é dólar com risco Brasil)` : ""}.</div>
      <div class="ponte num">
        <div><span>EUA</span><b>${pctAbs(mercados[0].atual, 1)}</b></div>
        <div><span>China</span><b>${pctAbs(china.atual, 1)}</b></div>
        <div><span>RF em dólar</span><b>0%</b></div>
      </div>
    </div>

    <section class="secao">
      <div class="secao-cab"><h2>Contra o alvo</h2><button class="link-btn" data-ir="investimentos" data-sub="premissas">Premissas</button></div>
      <div class="lista">${mercados.map((m) => `<div class="cel">
        <div class="principal"><div class="t">${m.rot} <span class="chip ${m.st[1]}">${m.st[0]}</span></div><div class="d num">alvo ${pctAbs(m.alvo, 1)} · ${Math.abs(m.gap) < 300 ? "no alvo" : `${m.gap > 0 ? "faltam" : "sobram"} ${brl(Math.abs(m.gap))}`}</div></div>
        <div class="direita num">${pctAbs(m.atual, 1)}<div class="d">do total</div></div>
        <div class="barra faixa"><i style="width:${Math.min(100, (m.atual / Math.max(m.alvo * 1.6, m.atual, 1)) * 100)}%"></i><b style="left:${(m.alvo / Math.max(m.alvo * 1.6, m.atual, 1)) * 100}%"></b></div>
      </div>`).join("")}</div>
      ${china.gap < -300 ? callout(china.st[0] === "acima" ? `China ${n1(china.atual - china.alvo)} p.p. acima do alvo.` : `China ${brl(-china.gap)} acima do alvo, dentro da banda.`, `Reduzir cerca de ${brl(-china.gap)}.${vendaChina(e, est, -china.gap)} ETF não tem isenção: 15% sobre o ganho.`, china.st[0] === "acima" ? "warn" : "tint")
        : mercados[0].gap > 300 && P.execucao.sem_aporte_acoes ? callout("EUA abaixo do alvo.", `Faltam ${brl(mercados[0].gap)}. Com a regra de não aportar em ações, só sobe por troca dentro da renda variável ou se você liberar o aporte em Premissas.`, "tint") : ""}
    </section>

    ${sl ? `<section class="secao">
      <div class="secao-cab"><h2>Desempenho no mês</h2><span class="acessorio">exterior em reais</span></div>
      <div class="card">
        ${ranking([
          { rot: "Exterior total", sub: `peso ${pctAbs(sl.peso_abertura, 1)} das ações`, v: Math.max(0, sl.retorno), ref: Math.max(0, sl.sp500_brl), txt: pp(sl.retorno - sl.sp500_brl), estado: sl.retorno < sl.sp500_brl ? "acima" : "dentro" },
          sl.ex_china != null ? { rot: "Sem China", sub: "EUA e BDRs", v: Math.max(0, sl.ex_china), ref: Math.max(0, sl.sp500_brl), txt: pp(sl.ex_china - sl.sp500_brl), estado: sl.ex_china < sl.sp500_brl ? "acima" : "dentro" } : null,
          sl.china != null ? { rot: "China", sub: "ETFs", v: Math.max(0, sl.china), ref: Math.max(0, sl.sp500_brl), txt: pct(sl.china, 1), estado: sl.china < 0 ? "acima" : "dentro" } : null,
        ].filter(Boolean), { refRot: "S&P 500 em reais" })}
        <p class="rodape-secao" style="margin:8px 0 0">S&P 500 em reais no mês: ${pct(sl.sp500_brl, 1)}. Exterior ${pct(sl.retorno, 1)}; contribuiu ${pp(sl.contrib_gap)} para a diferença das ações contra o Ibovespa.</p>
      </div>
      ${serieIntl.length > 1 ? `<div class="tabela" style="margin-top:12px"><table><thead><tr><th>Mês</th><th>Exterior</th><th>S&P em R$</th><th>Dif.</th></tr></thead><tbody>
        ${serieIntl.map(([m, [a, b]]) => `<tr><td>${mesCurto(m)}</td><td>${pct(a, 1)}</td><td>${pct(b, 1)}</td><td class="${cls(a - b)}">${pp(a - b)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    </section>` : ""}

    <section class="secao">
      <div class="secao-cab"><h2>Posições</h2><span class="acessorio">${est.length + brUsd.length} em dólar</span></div>
      <div class="lista">${[...est, ...brUsd].sort((a, b) => b.valor - a.valor).map((a) => `<div class="cel">
        <div class="principal"><div class="t">${esc(a.papel)} <span class="chip">${a.tipo.toUpperCase()}</span></div><div class="d">${esc(a.nome || "")}${a.nome ? " · " : ""}${a.mercado}${a.nota ? ` · ${esc(a.nota)}` : ""}</div></div>
        <div class="direita num">${brl(a.valor)}<div class="d ${cls(a.r1m_pct)}">${pct(a.r1m_pct, 1)} ${a.nova ? "desde a compra" : "1m"}</div></div></div>`).join("")}</div>
      <p class="rodape-secao">ETF e BDR não têm a isenção de R$ 20 mil: toda venda paga 15% sobre o ganho. Classificação em config.js (ativos).</p>
    </section>
    ${rodape(e)}`;
  ligarIr(el);
}

/** Vendas de China já ordenadas pelo report e quanto do excesso elas cobrem. */
function vendaChina(e, est, excesso) {
  const china = new Set(est.filter((a) => a.mercado === "China").map((a) => a.papel));
  const vendas = (e.registro || []).filter((r) => r.ordem === "VENDER").flatMap((r) => papeisDe(r.item)).filter((p) => china.has(p));
  if (!vendas.length) return "";
  const v = est.filter((a) => vendas.includes(a.papel)).reduce((s, a) => s + (a.valor || 0), 0);
  return ` A venda já aprovada de ${vendas.join(", ")} (${brl(v)}) cobre ${pctAbs(Math.min(100, (v / excesso) * 100))} disso.`;
}

// =====================================================================
// Premissas: as variáveis que governam as recomendações
// =====================================================================
const DEF = [
  { g: "Alocação do patrimônio", nota: "Em % do patrimônio total; renda fixa é o resto.", itens: [
    { c: "alocacao.brasil", rot: "Ações Brasil", d: "inclui BDRs de empresas brasileiras", passo: 0.5, min: 0, max: 80, fmt: "%", atual: (x) => x.pct.brasil },
    { c: "alocacao.eua", rot: "EUA", d: "ETF S&P e BDRs americanos", passo: 0.5, min: 0, max: 50, fmt: "%", atual: (x) => x.pct.eua + x.pct.outros },
    { c: "alocacao.china", rot: "China", d: "ETFs de China", passo: 0.5, min: 0, max: 20, fmt: "%", atual: (x) => x.pct.china },
  ] },
  { g: "Renda fixa por indexador", nota: "Em % da renda fixa; pós (CDI) é o resto.", itens: [
    { c: "rf.ipca", rot: "IPCA+", d: "proteção contra inflação", passo: 1, min: 0, max: 100, fmt: "%", atual: (x) => x.rfPct.ipca },
    { c: "rf.pre", rot: "Prefixado", d: "trava a taxa de hoje", passo: 1, min: 0, max: 100, fmt: "%", atual: (x) => x.rfPct.pre },
  ] },
  { g: "Limites de risco", nota: "Sobre o patrimônio total, nunca sobre o book de ações.", itens: [
    { c: "banda", rot: "Banda de tolerância", d: "distância do alvo antes de sugerir mexer", passo: 0.5, min: 0.5, max: 10, fmt: "pp" },
    { c: "limites.acao_max", rot: "Teto por ação", d: "ETF fora da conta", passo: 0.5, min: 1, max: 20, fmt: "%" },
    { c: "limites.sem_fgc_max", rot: "Teto de crédito sem FGC", d: "debêntures, CRI, CRA", passo: 1, min: 0, max: 60, fmt: "%" },
    { c: "limites.mcmv_max", rot: "Teto do fator MCMV", d: "construtoras e crédito imobiliário", passo: 1, min: 0, max: 40, fmt: "%" },
    { c: "limites.cripto_max", rot: "Teto de cripto", d: "bitcoin e ethereum; 0 = só acompanhar", passo: 0.5, min: 0, max: 6, fmt: "%" },
  ] },
  { g: "Execução", nota: "Como as trocas da aba Ações são calculadas.", itens: [
    { c: "execucao.aporte_mensal", rot: "Aporte mensal", d: "", passo: 500, min: 0, max: 100000, fmt: "R$", auto: true },
    { c: "execucao.sem_aporte_acoes", rot: "Sem aporte em ações", d: "dinheiro novo só em renda fixa", tipo: "bool" },
    { c: "execucao.modo_troca", rot: "Quem pode sair", d: "", tipo: "opcoes", opcoes: [["saiu", "Saiu do consenso"], ["amplo", "Também sem voto"]] },
    { c: "execucao.teto_vendas", rot: "Teto de vendas de ações", d: "isenção de IR por mês", passo: 1000, min: 0, max: 100000, fmt: "R$" },
    { c: "execucao.trocas_mes", rot: "Trocas por mês", d: "giro máximo", passo: 1, min: 0, max: 6, fmt: "" },
    { c: "execucao.votos_min", rot: "Votos para entrar", d: "mínimo de casas recomendando", passo: 1, min: 1, max: 16, fmt: "" },
    { c: "execucao.limiar_vol", rot: "Limiar de volatilidade", d: "queda no mês que manda vender em 2 parcelas", passo: 1, min: 3, max: 40, fmt: "%" },
    { c: "execucao.custo_bps", rot: "Custo por perna", d: "corretagem, emolumentos e spread", passo: 5, min: 0, max: 100, fmt: "bps" },
  ] },
  { g: "Retornos esperados", nota: "Ao ano, nominal, antes de imposto. Alimentam o retorno esperado da Visão.", itens: [
    { c: "retornos.cdi", rot: "CDI", passo: 0.25, min: 0, max: 30, fmt: "%a" },
    { c: "retornos.pre", rot: "Prefixado", passo: 0.25, min: 0, max: 30, fmt: "%a" },
    { c: "retornos.ipca", rot: "IPCA+ (nominal)", passo: 0.25, min: 0, max: 30, fmt: "%a" },
    { c: "retornos.brasil", rot: "Ações Brasil", passo: 0.5, min: -20, max: 40, fmt: "%a" },
    { c: "retornos.eua", rot: "EUA em reais", passo: 0.5, min: -20, max: 40, fmt: "%a" },
    { c: "retornos.china", rot: "China em reais", passo: 0.5, min: -20, max: 40, fmt: "%a" },
  ] },
];
const lerP = (P, c) => { const [g, k] = c.split("."); return k ? P[g][k] : P[g]; };
const fmtP = (v, f) => (f === "R$" ? brl(v) : f === "bps" ? `${v} bps` : f === "pp" ? `${n1(v)} p.p.` : f === "%" || f === "%a" ? pctAbs(v, Number.isInteger(v) ? 0 : 1) : String(v));

export function telaPremissas(el, e) {
  const P = premissas(e), x = exposicao(e);
  const somaRV = P.alocacao.brasil + P.alocacao.eua + P.alocacao.china, somaRF = P.rf.ipca + P.rf.pre;
  const linha = (it) => {
    const v = it.c === "execucao.aporte_mensal" ? P.aporte : lerP(P, it.c);
    const sub = [it.d, it.atual ? `hoje ${pctAbs(it.atual(x), 1)}` : "", it.auto ? (P.execucao.aporte_mensal == null ? "automático: média de 6 meses de entradas na B3" : "definido por você") : ""].filter(Boolean).join(" · ");
    if (it.tipo === "bool") return `<div class="cel"><div class="principal"><div class="t">${it.rot}</div><div class="d">${esc(sub)}</div></div>
      <button class="switch" role="switch" aria-checked="${!!v}" data-bool="${it.c}" aria-label="${it.rot}"><i></i></button></div>`;
    if (it.tipo === "opcoes") return `<div class="cel empilha"><div class="principal"><div class="t">${it.rot}</div><div class="d">saiu = tinha voto e perdeu (método); sem voto = também quem nunca teve</div></div>
      <div class="seg compacto" role="group" aria-label="${it.rot}">${it.opcoes.map(([k, r]) => `<button data-opc="${it.c}" data-v="${k}" aria-selected="${v === k}">${r}</button>`).join("")}</div></div>`;
    const volta = it.auto && P.execucao.aporte_mensal != null ? ` · <button class="link-btn" data-auto="${it.c}">usar a média</button>` : "";
    return `<div class="cel premissa"><div class="principal"><div class="t">${it.rot}</div>${sub || volta ? `<div class="d num">${esc(sub)}${volta}</div>` : ""}</div>
      <div class="stepper"><button data-c="${it.c}" data-d="-1" aria-label="Diminuir ${it.rot}">−</button><b class="num">${fmtP(v, it.fmt)}</b><button data-c="${it.c}" data-d="1" aria-label="Aumentar ${it.rot}">+</button></div></div>`;
  };

  el.innerHTML = `
    <div class="card heroi">
      <div class="rotulo">Carteira alvo</div>
      <div class="valor num" style="font-size:calc(30px * var(--esc));line-height:1.2">RV ${pctAbs(somaRV, 1)} · RF ${pctAbs(P.alocacao.rf, 1)}</div>
      <div class="split" role="img" aria-label="Alocação alvo">${["rf", "brasil", "eua", "china"].map((k) => `<i style="width:${P.alocacao[k]}%;background:${COR_CL[k]}"></i>`).join("")}</div>
      <div class="legenda num">${["rf", "brasil", "eua", "china"].map((k) => `<span><i style="background:${COR_CL[k]}"></i>${ROT_CL[k]} <b style="color:var(--label)">${pctAbs(P.alocacao[k], 1)}</b></span>`).join("")}</div>
      <div class="ponte num">
        <div><span>Retorno esperado</span><b>${pctAbs(retornoEsperado(P.alocacao, P.rf, P.retornos), 1)} a.a.</b></div>
        <div><span>Exterior alvo</span><b>${pctAbs(P.alocacao.eua + P.alocacao.china, 1)}</b></div>
        <div><span>RF pós · IPCA · pré</span><b>${Math.round(P.rf.pos)} · ${P.rf.ipca} · ${P.rf.pre}</b></div>
      </div>
    </div>
    ${somaRV > 100 || somaRF > 100 ? callout("Soma acima de 100%.", somaRV > 100 ? "As ações somam mais que o patrimônio; reduza alguma." : "IPCA+ e pré somam mais que a renda fixa; reduza algum.", "warn") : ""}
    <p class="rodape-secao">${P.salvas ? `Salvas em premissas.json no Drive${estado.config.premissas?.atualizado_em ? ` · ${new Date(estado.config.premissas.atualizado_em).toLocaleDateString("pt-BR")}` : ""}. O report do Cowork lê este arquivo.` : "Ainda no padrão: a alocação de hoje arredondada e o plano aprovado (China até 3%, prefixado no alvo). Qualquer ajuste é salvo no Drive."}</p>

    ${DEF.map((g) => `<section class="secao">
      <div class="secao-cab"><h2>${g.g}</h2></div>
      <div class="lista">${g.itens.map(linha).join("")}</div>
      <p class="rodape-secao">${g.nota}</p>
    </section>`).join("")}

    <section class="secao">
      <div class="secao-cab"><h2>Para discutir</h2></div>
      <div class="lista">
        ${[
          ["%RV × %RF esconde o crédito.", "Metade da renda fixa sem FGC tem risco parecido com o de ações em estresse. Por isso o teto de crédito sem FGC entra junto."],
          ["Dolarização é moeda, não bolsa.", "BDR de empresa brasileira é dólar com risco Brasil; renda fixa em dólar (Treasury via ETF ou conta global) daria proteção cambial sem risco de bolsa. Vale ter um alvo de dólar separado do alvo de ações no exterior?"],
          ["Pré como % da RF mistura duas decisões.", "Quanto travar (alvo) e quando travar (régua de taxa). O alvo fica aqui; a régua vem do report."],
          ["Sem aporte em ações congela o peso de RV.", "Com aportes indo só para RF, a fatia de ações cai sozinha com o tempo. Se o alvo de RV for fixo, a regra precisa de uma exceção para rebalancear."],
        ].map(([t, d]) => `<div class="cel"><div class="principal"><div class="t">${t}</div><div class="d">${d}</div></div></div>`).join("")}
      </div>
    </section>

    <button class="mais-btn" id="prem-reset">${P.salvas ? "Voltar ao padrão" : ""}</button>`;

  const it = Object.fromEntries(DEF.flatMap((g) => g.itens).map((i) => [i.c, i]));
  $$(".stepper button", el).forEach((b) => b.addEventListener("click", () => {
    const d = it[b.dataset.c], atual = b.dataset.c === "execucao.aporte_mensal" ? P.aporte : lerP(P, b.dataset.c);
    let v = Math.round((atual + +b.dataset.d * d.passo) / d.passo) * d.passo;
    v = Math.max(d.min, Math.min(d.max, +v.toFixed(2)));
    salvarPremissa(b.dataset.c, v); telaPremissas(el, e);
  }));
  $$("[data-auto]", el).forEach((b) => b.addEventListener("click", () => { salvarPremissa(b.dataset.auto, null); telaPremissas(el, e); }));
  $$("[data-bool]", el).forEach((b) => b.addEventListener("click", () => { salvarPremissa(b.dataset.bool, b.getAttribute("aria-checked") !== "true"); telaPremissas(el, e); }));
  $$("[data-opc]", el).forEach((b) => b.addEventListener("click", () => { salvarPremissa(b.dataset.opc, b.dataset.v); telaPremissas(el, e); }));
  const reset = $("#prem-reset", el);
  if (!P.salvas) reset.remove();
  else reset.addEventListener("click", () => { salvarConfig("premissas", {}, "Premissas no padrão"); telaPremissas(el, e); });
}

/** Faixa-alvo escrita em texto ("55% a 65%", "manter ~26%"); usada no Agora. */
export function faixa(alvo) {
  const ns = [...String(alvo || "").matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => +m[1].replace(",", "."));
  if (!ns.length) return null;
  return ns.length >= 2 ? { min: Math.min(ns[0], ns[1]), max: Math.max(ns[0], ns[1]) } : { ref: ns[0] };
}

function rodape(e) {
  return `<div class="rodape">
    ${e.qualidade ? `<p><b>Qualidade de dados.</b> ${esc(e.qualidade)}</p>` : ""}
    ${e.ressalva ? `<p>${esc(e.ressalva)}</p>` : ""}
    <p>${[e.links?.html ? `<a href="${esc(e.links.html)}" target="_blank" rel="noopener">Report completo</a>` : "", e.tese ? `<a href="${esc(e.tese)}" target="_blank" rel="noopener">Tese</a>` : "", e.links?.docs ? `<a href="${esc(e.links.docs)}" target="_blank" rel="noopener">Docs</a>` : ""].filter(Boolean).join(" · ")}</p>
  </div>`;
}
