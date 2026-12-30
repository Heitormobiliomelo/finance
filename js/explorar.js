// Explorar: as duas visões livres, separadas dos reports. Filtros de período, categoria, estabelecimento,
// classe e ativo sobre o histórico inteiro que já está na nuvem (faturas do Nubank e relatórios da B3).
// Nada aqui pede ação: é leitura. Os filtros ficam guardados no aparelho.
import { $, $$, esc, brl, brlC, brlD, brlK, pct, pp, cls, mesCurto, mesLongo, estado, ler, gravar, abrirSheet, hojeAm, temToken, SESSAO_VENCIDA, faturaAberta, dataCurta, CFG, edicaoDe } from "./core.js";
import { barras, linhas, kEixo } from "./charts.js";
import { submerso, concentracao } from "./viz.js";
import { chips, segCard, ligar, ranking, metricas } from "./ui.js";
import { telaParcelas, telaSimular, metaDe, agendaParcelas } from "./cartao.js";
import { telaPadroes } from "./padroes.js";
import { telaCurso } from "./ritmo.js";
import { telaVisao, telaAcoes, telaRF, telaGlobal, classe } from "./investimentos.js";
import { historicoB3 } from "./b3.js";
import { NATUREZA_DE } from "./taxonomia.js";
import { telaCripto } from "./cripto.js";

const SUBS = {
  c: [["curso", "Em curso"], ["gastos", "Gastos"], ["padroes", "Padrões"], ["parcelas", "Parcelas"], ["simular", "Simular"]],
  i: [["historico", "Histórico"], ["ativos", "Ativos"], ["movimentos", "Movimentos"], ["visao", "Carteira hoje"], ["acoes", "Ações"], ["rf", "Renda fixa"], ["global", "Global"], ["cripto", "Cripto"]],
};
const PERIODOS = [["fut", "Futuras"], ["1m", "1 mês"], ["3m", "3 meses"], ["6m", "6 meses"], ["12m", "12 meses"], ["ano", "Este ano"], ["24m", "24 meses"], ["tudo", "Tudo"], ["per", "De… até…"]];
const F = Object.assign({
  c: { per: "1m", mes: null, v094: true, de: null, ate: null, cats: [], tipo: "tudo", q: "", ordem: "valor", ver: 40 },
  i: { per: "24m", de: null, ate: null, classe: "tudo", tipoAtivo: "todos", q: "", mov: "neg", vendidos: true },
}, ler("explorar:filtros") || {});
// v0.9.4: o cartão abre na última fatura (1 mês); filtros salvos antes disso passam a esse padrão uma vez.
if (!F.c.v094) Object.assign(F.c, { per: "1m", mes: null, v094: true });
// Busca, categoria, tipo e fatura escolhida valem só nesta sessão: salvos, o app reabria com o total filtrado
// sem aviso ou numa fatura antiga. O período (1 mês, 3 meses...) e a ordenação continuam salvos.
Object.assign(F.c, { q: "", cats: [], tipo: "tudo", mes: null }); F.i.q = "";
const salvar = () => gravar("explorar:filtros", { c: { ...F.c, q: "", cats: [], tipo: "tudo", mes: null, ver: 40 }, i: { ...F.i, q: "" } });

export function renderExplorar(el, sub, irSub) {
  const [lado0, s0] = String(sub || "c-curso").split("-");
  const lado = SUBS[lado0] ? lado0 : "c";
  const s = SUBS[lado].some(([k]) => k === s0) ? s0 : SUBS[lado][0][0];
  el.innerHTML = `<h1 class="large-title">Explorar</h1>
    <p class="large-sub">Seus dados, do seu jeito. Os reports ficam nas abas Cartão e Investimentos.</p>
    <div class="seg" role="tablist" aria-label="Explorar">
      <button role="tab" data-lado="c" aria-selected="${lado === "c"}">Cartão</button>
      <button role="tab" data-lado="i" aria-selected="${lado === "i"}">Investimentos</button>
    </div>
    ${chips("exp-sub", SUBS[lado].map(([k, r]) => ({ k, rot: r })), s)}
    <div id="exp-corpo"></div>`;
  $$("[data-lado]", el).forEach((b) => b.addEventListener("click", () => irSub(`${b.dataset.lado}-${SUBS[b.dataset.lado][0][0]}`)));
  ligar(el, "exp-sub", (k) => irSub(`${lado}-${k}`));
  const corpo = $("#exp-corpo", el);
  const re = () => renderExplorar(el, `${lado}-${s}`, irSub);
  if (lado === "c") {
    const e = edicaoDe("cartao");
    if (s === "gastos") return telaGastos(corpo, re);
    if (!e) return semEdicao(corpo, "do cartão");
    return ({ curso: telaCurso, padroes: telaPadroes, parcelas: telaParcelas, simular: telaSimular })[s](corpo, e);
  }
  const e = edicaoDe("investimentos");
  if (s === "cripto") return telaCripto(corpo);   // cotações públicas: funciona até sem edição
  if (s === "historico" || s === "ativos" || s === "movimentos") return comB3(corpo, () => ({ historico: telaHistorico, ativos: telaAtivos, movimentos: telaMovimentos })[s](corpo, re));
  if (!e) return semEdicao(corpo, "de investimentos");
  ({ visao: telaVisao, acoes: telaAcoes, rf: telaRF, global: telaGlobal })[s](corpo, e);
}
const semEdicao = (el, de) => { el.innerHTML = `<div class="estado-face"><b>Sem edição ${de}</b>Toque em atualizar para buscar no Drive.</div>`; };

// ---------- Período ----------
function periodo(meses, f) {
  if (!meses.length) return [null, null];
  const ult = meses[meses.length - 1], prim = meses[0];
  const n = { "3m": 3, "6m": 6, "12m": 12, "24m": 24 }[f.per];
  if (f.per === "1m") { const m = f.mes && meses.includes(f.mes) ? f.mes : ult; return [m, m]; }
  if (n) return [meses[Math.max(0, meses.length - n)], ult];
  if (f.per === "ano") { const a = ult.slice(0, 4); return [meses.find((m) => m.startsWith(a)) || ult, ult]; }
  if (f.per === "per") {
    const de = f.de && meses.includes(f.de) ? f.de : prim, ate = f.ate && meses.includes(f.ate) ? f.ate : ult;
    return de <= ate ? [de, ate] : [ate, de];
  }
  return [prim, ult];
}
function filtroPeriodo(meses, f, de, ate, ab = null, fut = null) {
  return `${chips("per", PERIODOS.filter(([k]) => (k !== "1m" && k !== "fut") || f === F.c).map(([k, r]) => ({ k, rot: r })), f.per)}
    ${f.per === "fut" && fut?.length ? `<div class="periodo-custom">
      <label>Fatura <select id="per-fut"><option value="" ${!f.mesFut ? "selected" : ""}>Todas as futuras (${fut.length})</option>${fut.map((m) => `<option value="${m}" ${m === f.mesFut ? "selected" : ""}>${mesLongo(m)}</option>`).join("")}</select></label>
    </div>` : ""}
    ${f.per === "1m" ? `<div class="periodo-custom">
      <label>Fatura <select id="per-mes">${ab ? `<option value="${ab.mes}" ${ab.mes === de ? "selected" : ""}>${mesLongo(ab.mes)} · ${ab.fechada ? "fechada, sem CSV" : "aberta, parcial"}</option>` : ""}${meses.slice().reverse().map((m) => `<option value="${m}" ${m === de ? "selected" : ""}>${mesLongo(m)}</option>`).join("")}</select></label>
    </div>` : ""}
    ${f.per === "per" ? `<div class="periodo-custom">
      <label>De <select id="per-de">${meses.map((m) => `<option value="${m}" ${m === de ? "selected" : ""}>${mesCurto(m)}</option>`).join("")}</select></label>
      <label>Até <select id="per-ate">${meses.map((m) => `<option value="${m}" ${m === ate ? "selected" : ""}>${mesCurto(m)}</option>`).join("")}</select></label>
    </div>` : ""}`;
}
function ligarPeriodo(el, f, re) {
  ligar(el, "per", (k) => { f.per = k; salvar(); re(); });
  $("#per-mes", el)?.addEventListener("change", (ev) => { f.mes = ev.target.value; salvar(); re(); });
  $("#per-fut", el)?.addEventListener("change", (ev) => { f.mesFut = ev.target.value || null; re(); });
  $("#per-de", el)?.addEventListener("change", (ev) => { f.de = ev.target.value; salvar(); re(); });
  $("#per-ate", el)?.addEventListener("change", (ev) => { f.ate = ev.target.value; salvar(); re(); });
}
const rotPeriodo = (de, ate) => (de === ate ? mesLongo(de) : `${mesCurto(de)} a ${mesCurto(ate)}`);
const busca = (id, valor, ph) => `<label class="busca"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
  <input id="${id}" type="search" value="${esc(valor)}" placeholder="${esc(ph)}" autocomplete="off" enterkeyhint="search"></label>`;
function ligarBusca(el, id, f, re) {
  const inp = $("#" + id, el); if (!inp) return;
  let t = null;
  inp.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { f.q = inp.value.trim(); salvar(); re(); requestAnimationFrame(() => { const n = $("#" + id); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }); }, 350); });
}
// Nomes como aparecem na fatura: "ifood" também acha "Ifd*Loja", "uber" acha "Uber *Trip" e "Ubr*".
const SINONIMOS = { ifood: ["ifd*"], uber: ["ubr*"], rappi: ["dl *dlrappi"], mercadolivre: ["mercadolivre", "mercado livre", "mp *"], "mercado livre": ["mercadolivre", "mp *"], amazon: ["amazon", "amzn"], keeta: ["keetabr"] };
const casa = (q) => { const ts = q ? [q, ...(SINONIMOS[q] || [])] : []; return (t) => !ts.length || ts.some((x) => t.includes(x)); };
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// =====================================================================
// Cartão · Gastos
// =====================================================================
const PARC = /\s*-?\s*parcela\s+(\d+)\s*\/\s*(\d+)\s*$/i;
const estabelecimento = (t) => t.replace(PARC, "").replace(/\s+/g, " ").trim();

function telaGastos(el, re) {
  const h0 = estado.historicoCartao || {};
  const meses = Object.keys(h0).filter((m) => h0[m]?.l).sort();
  if (!meses.length) { el.innerHTML = `<div class="estado-face"><b>Sem faturas lidas ainda</b>Toque em atualizar: o app lê as faturas da pasta do Nubank no Drive.</div>`; return; }
  // v0.9.5: a fatura ainda sem CSV (aberta, do Open Finance) entra só quando escolhida em "1 mês": é parcial e
  // não se mistura com as fechadas nos outros períodos nem é julgada contra a meta.
  const ab = faturaAberta(), f = F.c, usarAb = !!ab && f.per === "1m" && f.mes === ab.mes;
  const e = edicaoDe("cartao");
  // v0.9.7: "Futuras" = as faturas depois da última com lançamento real (fechada ou aberta), só com as parcelas já
  // contratadas, compra a compra (a mesma agenda da aba Parcelas). Todos os filtros abaixo valem para elas.
  const ultReal = [meses[meses.length - 1], ab?.mes].filter(Boolean).sort().pop();
  const ag = e ? agendaParcelas(e).meses.filter((x) => x.mes > ultReal) : [];
  const usarFut = f.per === "fut";
  if (usarFut && f.mesFut && !ag.some((x) => x.mes === f.mesFut)) f.mesFut = null;
  const agSel = f.mesFut ? ag.filter((x) => x.mes === f.mesFut) : ag;
  const h = usarFut ? Object.fromEntries(agSel.map((x) => [x.mes, { l: x.itens.map((it) => ["", it.n && it.N ? `${it.nome} - Parcela ${it.n}/${it.N}` : it.nome, it.v, it.origem === "outras" ? "Sem detalhe" : it.cat || "Diversos"]) }]))
    : usarAb ? { ...h0, [ab.mes]: { l: ab.l } } : h0;
  const [de, ate] = usarFut ? [agSel[0]?.mes, agSel[agSel.length - 1]?.mes] : usarAb ? [ab.mes, ab.mes] : periodo(meses, f);
  const noPer = usarFut ? agSel.map((x) => x.mes) : usarAb ? [ab.mes] : meses.filter((m) => m >= de && m <= ate);
  if (usarFut && !noPer.length) {
    el.innerHTML = `${filtroPeriodo(meses, f, de, ate, ab, [])}<div class="estado-face"><b>Nenhuma parcela nas próximas faturas</b>Depois de ${esc(mesLongo(ultReal))} não há compra parcelada a cair.</div>`;
    ligarPeriodo(el, f, re); return;
  }
  const q = semAcento(f.q);
  const todos = noPer.flatMap((m) => h[m].l.map(([d, t, v, c]) => ({ m, d, t, v, c, parc: usarFut || PARC.test(t) })));
  const bate = casa(q);
  const base = todos.filter((x) => (f.tipo === "tudo" || (f.tipo === "parc" ? x.parc : !x.parc)) && bate(semAcento(x.t)));
  const porCat = {};
  base.forEach((x) => { porCat[x.c] = (porCat[x.c] || 0) + x.v; });
  const catsOrd = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
  f.cats = f.cats.filter((c) => porCat[c] != null);
  const sel = f.cats.length ? base.filter((x) => f.cats.includes(x.c)) : base;
  const tot = sel.reduce((s, x) => s + x.v, 0), nm = noPer.length;
  const comMeta = !usarAb && !usarFut && !f.cats.length && !q && f.tipo === "tudo";

  el.innerHTML = `
    ${filtroPeriodo(meses, f, de, ate, ab, ag.map((x) => x.mes))}
    ${usarFut ? `<div class="callout tint"><b>Faturas futuras: só as parcelas já contratadas.</b> Gasto novo ainda não existe, por isso a meta fica de fora; o espaço livre de cada mês está em Parcelas. A última parcela cai em ${esc(mesLongo(ag[ag.length - 1].mes))}.</div>` : ""}
    ${usarAb ? `<div class="callout tint"><b>Fatura ${ab.fechada ? "fechada, à espera do CSV" : "aberta"}, pelo Open Finance${ab.em ? ` (${esc(dataCurta(ab.em))})` : ""}.</b> ${ab.fechada ? "O total pode mudar quando o CSV chegar." : `Parcial: segue mudando até o fechamento do dia ${CFG.ciclo.cartao.fechamento}.`} Parcelas antigas aparecem como lançamentos, como na fatura do Nubank.</div>` : ""}
    ${busca("q-cartao", f.q, "Estabelecimento (ex.: ifood, uber, amazon)")}
    <div class="filtro-linha">${segCard("tipo", [["tudo", "Tudo"], ["avista", "À vista"], ["parc", "Parcelado"]], f.tipo)}</div>
    <div class="chips chips-multi" data-grupo="cats">
      <button data-k="" aria-selected="${!f.cats.length}">Todas</button>
      ${catsOrd.map(([c, v]) => `<button data-k="${esc(c)}" aria-selected="${f.cats.includes(c)}">${esc(c)}<span class="n">${brlK(v).replace("R$ ", "")}</span></button>`).join("")}
    </div>

    <div class="card">
      <div class="card-cab"><h3>${esc(rotPeriodo(de, ate))}${usarAb ? " · parcial" : usarFut ? " · contratado" : ""}</h3><span class="acessorio">${sel.length} ${usarFut ? "parcelas" : "lançamentos"}</span></div>
      ${metricas([
        { v: brl(tot), rot: "Total no período" },
        { v: brl(tot / nm), rot: "Média por fatura", d: `${nm} ${nm === 1 ? "fatura" : "faturas"}` },
        { v: sel.length ? brl(tot / sel.length) : "n/d", rot: "Ticket médio" },
        usarFut ? { v: String(new Set(sel.map((x) => estabelecimento(x.t) + "|" + x.c)).size), rot: "Compras", d: "parceladas no filtro" }
          : { v: tot && todos.length ? pct((tot / todos.reduce((s, x) => s + x.v, 0)) * 100, 0).replace("+", "") : "n/d", rot: "Da fatura no período", d: f.cats.length || q || f.tipo !== "tudo" ? "fatia do filtro" : "tudo" },
      ])}
      <div class="grafico" id="g-gastos"></div>
      <div class="leitura" id="l-gastos"></div>
    </div>

    ${f.cats.length === 1 ? "" : `<section class="secao"><div class="secao-cab"><h2>Por categoria</h2><span class="acessorio">toque para filtrar</span></div>
      <div class="card">${ranking(Object.entries(sel.reduce((o, x) => ((o[x.c] = (o[x.c] || 0) + x.v), o), {})).sort((a, b) => b[1] - a[1]).slice(0, 12)
        .map(([c, v]) => ({ k: c, rot: c, sub: NATUREZA_DE[c] || "", v: Math.max(0, v), txt: `${brl(v)} · ${Math.round((v / (tot || 1)) * 100)}%` })))}</div></section>`}

    <section class="secao"><div class="secao-cab"><h2>Onde mais gastou</h2><span class="acessorio">toque para buscar</span></div>
      <div class="card" id="rk-est">${ranking(topEst(sel).slice(0, 10).map((x) => ({ k: x.nome, rot: x.nome, sub: `${x.n}× · ${x.cat}`, v: Math.max(0, x.v), txt: brl(x.v) })))}</div></section>

    <section class="secao"><div class="secao-cab"><h2>${usarFut ? "Parcelas" : "Lançamentos"}</h2>${segCard("ordem", [["valor", "Maiores"], ["data", usarFut ? "Por fatura" : "Recentes"]], f.ordem)}</div>
      <div class="lista">${ordenar(sel, f.ordem, usarFut).slice(0, f.ver).map((x) => `<div class="cel"><div class="principal"><div class="t">${esc(x.t)}</div><div class="d">${[dataBr(x.d), x.c, x.m !== (x.d || "").slice(0, 7) ? `fatura ${mesCurto(x.m)}` : ""].filter(Boolean).map(esc).join(" · ")}</div></div><div class="direita num ${x.v < 0 ? "pos" : ""}">${brlC(x.v)}</div></div>`).join("") || `<div class="cel"><div class="principal"><div class="d">Nada com esses filtros.</div></div></div>`}</div>
      ${sel.length > f.ver ? `<button class="btn-texto" id="ver-mais">Mostrar mais ${Math.min(80, sel.length - f.ver)} de ${sel.length - f.ver}</button>` : ""}
    </section>
    <p class="rodape-secao">${usarFut ? "Parcelas das compras do report e das parceladas depois dele (mesma agenda da aba Parcelas). " : ""}Categorias pela taxonomia do pipeline do cartão (a mesma do JSON do report). O report do Cowork pode separar pontuais e reclassificar com o que você confirmou; aqui é a regra automática, lançamento por lançamento, de ${noPer.length} ${noPer.length === 1 ? "fatura" : "faturas"}.</p>`;

  ligarPeriodo(el, f, re);
  ligarBusca(el, "q-cartao", f, re);
  ligar(el, "tipo", (k) => { f.tipo = k; salvar(); re(); });
  ligar(el, "ordem", (k) => { f.ordem = k; salvar(); re(); });
  $$('[data-grupo="cats"] button', el).forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.k;
    f.cats = !k ? [] : f.cats.includes(k) ? f.cats.filter((c) => c !== k) : [...f.cats, k];
    salvar(); re();
  }));
  $$(".ranking button", el).forEach((b) => b.addEventListener("click", () => {
    if (b.closest("#rk-est")) { f.q = b.dataset.k; } else { f.cats = [b.dataset.k]; }
    salvar(); re();
  }));
  $("#ver-mais", el)?.addEventListener("click", () => { f.ver += 80; re(); });

  const porMes = noPer.map((m) => ({ m, v: sel.filter((x) => x.m === m).reduce((s, x) => s + x.v, 0), n: sel.filter((x) => x.m === m).length }));
  const leg = $("#l-gastos", el);
  barras($("#g-gastos", el), porMes.map((p) => ({ rotulo: mesCurto(p.m), partes: [{ v: p.v, cor: "var(--serie-1)" }] })), {
    fmtEixo: kEixo, altura: 180, aria: "Gasto por fatura no período",
    metasItens: comMeta && e ? porMes.map((p) => metaDe(e, p.m)) : null, metaRotulo: "meta",
    selecionado: usarFut ? 0 : undefined,   // futuras: abre na próxima fatura
    aoSelecionar: (i) => {
      const p = porMes[i], meta = comMeta && e ? metaDe(e, p.m) : null;
      const top = Object.entries(sel.filter((x) => x.m === p.m).reduce((o, x) => ((o[x.c] = (o[x.c] || 0) + x.v), o), {})).sort((a, b) => b[1] - a[1])[0];
      leg.innerHTML = `<div class="quando">Fatura de ${esc(mesLongo(p.m))}${usarFut ? " · contratado" : ""}</div><div class="linhas num"><span><b>${brl(p.v)}</b></span><span>${p.n} ${usarFut ? (p.n === 1 ? "parcela" : "parcelas") : p.n === 1 ? "lançamento" : "lançamentos"}</span>${meta ? `<span class="${p.v > meta ? "neg" : "pos"}">${brlD(p.v - meta)} vs meta</span>` : ""}${top && !f.cats.length ? `<span>${esc(top[0])} ${brl(top[1])}</span>` : ""}</div>`;
    },
  });
}
function topEst(xs) {
  const o = {};
  xs.forEach((x) => { const k = estabelecimento(x.t); (o[k] ||= { nome: k, v: 0, n: 0, cat: x.c }); o[k].v += x.v; o[k].n++; });
  return Object.values(o).sort((a, b) => b.v - a.v);
}
const ordenar = (xs, o, fut = false) => [...xs].sort((a, b) => (o !== "data" ? b.v - a.v : fut ? a.m.localeCompare(b.m) || b.v - a.v : String(b.d).localeCompare(String(a.d)) || b.v - a.v));
const dataBr = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : iso || "");

// =====================================================================
// Investimentos · histórico da B3
// =====================================================================
function comB3(el, desenhar) {
  const pronto = () => estado.b3 && mesesB3().length;
  const aviso = () => (estado.b3Incompleto ? `<div class="callout warn" style="margin-bottom:12px"><b>Faltam meses da B3.</b> ${esc(SESSAO_VENCIDA)} Os meses já guardados no aparelho estão abaixo.</div>` : "");
  const comAviso = () => { desenhar(); if (estado.b3Incompleto) el.insertAdjacentHTML("afterbegin", aviso()); };
  if (pronto() && !(estado.b3Incompleto && temToken())) return comAviso();
  el.innerHTML = `<div class="estado-face" id="b3-prog"><b>Lendo os relatórios da B3</b>Uma vez só: depois fica guardado no aparelho.</div>`;
  historicoB3((k, n) => { const p = $("#b3-prog", el); if (p) p.innerHTML = `<b>Lendo os relatórios da B3</b>${k} de ${n} meses. Uma vez só: depois fica guardado no aparelho.`; })
    .then(() => { if (!el.isConnected) return; if (!pronto()) el.innerHTML = `<div class="estado-face"><b>Nenhum relatório da B3 lido</b>${Object.keys(estado.b3 || {}).length ? "Os arquivos da pasta da B3 não puderam ser lidos. Toque em Atualizar e tente de novo." : "Os relatórios consolidados mensais entram sozinhos assim que estiverem na pasta da B3."}</div>`; else comAviso(); })
    .catch((e) => { el.innerHTML = `<div class="estado-face"><b>Não consegui ler a B3</b>${esc(e.message)}</div>`; });
}
const mesesB3 = () => Object.keys(estado.b3 || {}).filter((m) => !estado.b3[m].erro).sort();
const mercadoDe = (a) => (a.classe === "rf" ? "rf" : classe(a.t).mercado === "Brasil" ? "brasil" : "exterior");
const ROT_CLASSE = { tudo: "Carteira toda", rv: "Renda variável", brasil: "Ações Brasil", exterior: "Exterior", rf: "Renda fixa" };
const COR = { rf: "var(--serie-neutra)", brasil: "var(--serie-1)", exterior: "var(--serie-2)" };

function partesMes(m) {
  const b = estado.b3[m]; const o = { rf: 0, brasil: 0, exterior: 0 };
  (b.rv || []).forEach((a) => { o[mercadoDe(a)] += a.valor; });
  o.rf = (b.rf || []).reduce((s, x) => s + x.valor, 0);
  return o;
}
const acumular = (rs) => { let a = 1; return [0, ...rs.map((r) => ((a *= 1 + (r || 0)) - 1) * 100)]; };

function telaHistorico(el, re) {
  const meses = mesesB3(), f = F.i, [de, ate] = periodo(meses, f), noPer = meses.filter((m) => m >= de && m <= ate);
  const cl = f.classe;
  const partes = noPer.map((m) => ({ m, ...partesMes(m), prov: (estado.b3[m].prov || []).filter((p) => cl === "tudo" || (cl === "rf" ? p.rf : !p.rf && (cl === "rv" || (cl === "brasil") === (classe(p.t).mercado === "Brasil")))).reduce((s, p) => s + p.valor, 0) }));
  const chaves = cl === "tudo" ? ["rf", "brasil", "exterior"] : cl === "rv" ? ["brasil", "exterior"] : [cl];
  const valorDe = (p) => chaves.reduce((s, k) => s + p[k], 0);
  const ini = partes[0], fim = partes[partes.length - 1];
  const serie = (estado.faces.investimentos.serie || []).filter((r) => r.mes >= de && r.mes <= ate);
  // Retorno do período: série time-weighted do report (a B3 sozinha não separa fluxo de rendimento).
  const col = { tudo: ["r_consolidado", "cdi", "CDI"], rv: ["r_acoes", "ibov", "Ibovespa"], rf: ["r_rf", "cdi", "CDI"] }[cl];
  const twr = col ? acumular(serie.map((r) => r[col[0]])) : null, bench = col ? acumular(serie.map((r) => r[col[1]])) : null;
  const ibov = acumular(serie.map((r) => r.ibov));
  const rend = serie.reduce((s, r) => s + (r.rendimento_brl || 0), 0), fluxo = serie.reduce((s, r) => s + (r.fluxo_brl || 0), 0);
  const provTot = partes.reduce((s, p) => s + p.prov, 0);

  el.innerHTML = `
    ${filtroPeriodo(meses, f, de, ate)}
    ${chips("classe", Object.entries(ROT_CLASSE).map(([k, r]) => ({ k, rot: r })), cl)}
    <div class="card">
      <div class="card-cab"><h3>${esc(ROT_CLASSE[cl])} · ${esc(rotPeriodo(de, ate))}</h3></div>
      ${metricas([
        { v: brl(valorDe(fim)), rot: `Em ${mesCurto(fim.m)}`, d: `${brlD(valorDe(fim) - valorDe(ini))} desde ${mesCurto(ini.m)}`, cls: "" },
        { v: brl(provTot), rot: "Proventos e juros", d: "pagos na B3 no período" },
        ...(twr && serie.length ? [
          { v: pct(twr[twr.length - 1], 1), rot: "Retorno (time-weighted)", d: `${col[2]} ${pct(bench[bench.length - 1], 1)}`, cls: cls(twr[twr.length - 1] - bench[bench.length - 1]) },
          // A série do report só tem rendimento e fluxo em R$ da carteira toda: numa classe, mostrar esse valor
          // ao lado do retorno da classe misturava as duas bases (v0.9.5).
          cl === "tudo" ? { v: brl(rend), rot: "Rendimento em R$", d: `aportes líquidos ${brlD(fluxo)}` }
            : { v: "n/d", rot: "Rendimento em R$", d: "o report mede em R$ só a carteira toda" },
        ] : [{ v: "n/d", rot: "Retorno só desta fatia", d: "a série do report mede Brasil e exterior juntos em Renda variável" }]),
      ])}
      <div class="grafico" id="g-hist"></div>
      <div class="leitura" id="l-hist"></div>
      ${chaves.length > 1 ? `<div class="legenda">${cl === "tudo" ? `<span><i style="background:${COR.rf}"></i>Renda fixa</span>` : ""}<span><i style="background:${COR.brasil}"></i>Ações Brasil</span><span><i style="background:${COR.exterior}"></i>Exterior</span></div>` : ""}
    </div>
    ${twr && serie.length > 1 ? `<section class="secao"><div class="secao-cab"><h2>Retorno acumulado</h2><span class="acessorio">${esc(rotPeriodo(serie[0].mes, serie[serie.length - 1].mes))}</span></div>
      <div class="card"><div class="grafico" id="g-ret"></div><div class="leitura" id="l-ret"></div></div>
      <p class="rodape-secao num">${(() => { const d = twr.at(-1) - bench.at(-1), lid = twr.map((v, i) => v >= bench[i]).slice(1).filter(Boolean).length;
        return `Carteira <b class="${cls(d)}">${pp(d)}</b> contra ${esc(col[2])} no período; à frente em ${lid} de ${twr.length - 1} meses. Verde é a distância quando a carteira lidera; vermelho, quando fica atrás.`; })()}</p></section>
    <section class="secao"><div class="secao-cab"><h2>Quedas e recuperação</h2><span class="acessorio">distância do pico</span></div>
      <div class="card"><div class="vz-sub" id="g-sub"></div></div>
      <p class="rodape-secao num" id="t-sub"></p></section>` : ""}
    <p class="rodape-secao">Valores de fim de mês do relatório consolidado da B3 (${meses.length} meses lidos, ${esc(mesCurto(meses[0]))} a ${esc(mesCurto(meses[meses.length - 1]))}). Retorno é a série time-weighted do report, imune a aporte e resgate.</p>`;

  ligarPeriodo(el, f, re);
  ligar(el, "classe", (k) => { f.classe = k; salvar(); re(); });
  const leg = $("#l-hist", el);
  barras($("#g-hist", el), partes.map((p) => ({ rotulo: mesCurto(p.m), partes: chaves.map((k) => ({ v: p[k], cor: COR[k] })) })), {
    fmtEixo: kEixo, altura: 190, aria: "Patrimônio na B3 por mês",
    aoSelecionar: (i) => {
      const p = partes[i], r = serie.find((x) => x.mes === p.m);
      leg.innerHTML = `<div class="quando">${esc(mesLongo(p.m))}</div><div class="linhas num"><span><b>${brl(valorDe(p))}</b></span>
        ${chaves.length > 1 ? chaves.map((k) => `<span>${{ rf: "RF", brasil: "Brasil", exterior: "Exterior" }[k]} ${brlK(p[k])}</span>`).join("") : ""}
        ${p.prov ? `<span>proventos ${brl(p.prov)}</span>` : ""}${r && col ? `<span class="${cls(r[col[0]])}">mês ${pct((r[col[0]] || 0) * 100)}</span>` : ""}</div>`;
    },
  });
  if (twr && serie.length > 1) {
    const rot = [mesCurto(somaMes(serie[0].mes, -1)), ...serie.map((r) => mesCurto(r.mes))];
    const ss = [{ nome: "Carteira", cor: "var(--face-invest)", pts: twr }, { nome: col[2], cor: "var(--label-2)", pts: bench, bench: true }];
    if (col[1] !== "ibov") ss.push({ nome: "Ibovespa", cor: "var(--label-3)", pts: ibov, bench: true, fina: true });
    const fp = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1).replace(".", ",") + "%";
    const lr = $("#l-ret", el);
    linhas($("#g-ret", el), rot, ss, { altura: 210, faixa: { de: 0, ate: 1 }, rotulosFim: true, fmtFim: fp, aria: `Retorno acumulado da carteira contra ${col[2]}`,
      aoSelecionar: (i) => { lr.innerHTML = `<div class="quando">${esc(rot[i])}</div><div class="linhas num">${ss.map((x) => `<span>${esc(x.nome)} <b>${fp(x.pts[i])}</b></span>`).join("")}<span class="${cls(twr[i] - bench[i])}">${pp(twr[i] - bench[i])} vs ${esc(col[2])}</span></div>`; } });
    // Quedas: índice base 100 da carteira; a maior queda é comparada com a do Ibovespa no mesmo período.
    const sc = submerso(rot, twr.map((v) => 100 + v), { ref: ibov.map((v) => 100 + v), rotRef: "Ibovespa", rotulo: "Carteira" });
    const ng = (v) => v.toFixed(1).replace(".", ",");
    if (sc) {
      $("#g-sub", el).innerHTML = sc.svg;
      $("#t-sub", el).innerHTML = sc.pior
        ? `Maior queda da carteira: <b class="neg">−${ng(Math.abs(sc.pior.queda))}%</b> de ${esc(sc.pior.de)} a ${esc(sc.pior.mes)}; ${esc(sc.pior.recuperacao)}.${sc.piorRef != null && sc.piorRef < -0.5 ? ` No mesmo período o Ibovespa (tracejado) caiu até ${ng(Math.abs(sc.piorRef))}%.` : ""} ${sc.atual < -0.05 ? `Hoje a carteira está ${ng(Math.abs(sc.atual))}% abaixo do pico.` : "Hoje a carteira está no pico."}`
        : `Nenhuma queda no período: a carteira só renovou máximas.${sc.piorRef != null && sc.piorRef < -0.5 ? ` O Ibovespa (tracejado) caiu até ${ng(Math.abs(sc.piorRef))}%.` : ""}`;
    }
  }
}
const somaMes = (am, n) => { const [a, m] = am.split("-").map(Number); const t = a * 12 + m - 1 + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };

// ---------- Ativos ----------
const TIPOS = [["todos", "Todos"], ["acao", "Ações"], ["bdr", "BDR"], ["etf", "ETF"], ["rf", "Renda fixa"]];
const ROT_TIPO = { acao: "Ação", bdr: "BDR", etf: "ETF", rf: "Renda fixa" };
function ativosDoPeriodo(noPer) {
  const o = {};
  noPer.forEach((m) => {
    const b = estado.b3[m];
    (b.rv || []).forEach((a) => { const x = (o[a.t] ||= { k: a.t, nome: a.nome, tipo: a.classe, meses: {}, prov: 0, neg: [] }); x.meses[m] = { v: a.valor, q: a.qtd, alugado: a.alugado }; });
    (b.rf || []).forEach((r) => { const x = (o[r.codigo] ||= { k: r.codigo, nome: `${r.tipo} ${r.emissor}`.trim(), tipo: "rf", indexador: r.indexador, venc: r.venc, meses: {}, prov: 0, neg: [] }); x.meses[m] = { v: (x.meses[m]?.v || 0) + r.valor, q: r.qtd }; });
    (b.prov || []).forEach((p) => { if (o[p.t]) o[p.t].prov += p.valor; });
    (b.neg || []).forEach((n) => { const x = (o[n.t] ||= { k: n.t, nome: "", tipo: classe(n.t).tipo, meses: {}, prov: 0, neg: [] }); x.neg.push({ ...n, mes: m }); });
  });
  const ult = noPer[noPer.length - 1];
  return Object.values(o).map((x) => {
    const ms = Object.keys(x.meses).sort(), ns = x.neg.map((n) => n.mes).sort();
    return { ...x, atual: x.meses[ult]?.v || 0, primeiro: ms[0] || ns[0], ultimo: ms[ms.length - 1] || ns[ns.length - 1], ativo: !!x.meses[ult] };
  });
}

function telaAtivos(el, re) {
  const meses = mesesB3(), f = F.i, [de, ate] = periodo(meses, f), noPer = meses.filter((m) => m >= de && m <= ate);
  const q = semAcento(f.q);
  let xs = ativosDoPeriodo(noPer).filter((x) => (f.tipoAtivo === "todos" || x.tipo === f.tipoAtivo) && (f.vendidos || x.ativo) && (!q || semAcento(`${x.k} ${x.nome}`).includes(q)));
  xs = xs.sort((a, b) => b.atual - a.atual || String(b.ultimo).localeCompare(String(a.ultimo)));
  const tot = xs.reduce((s, x) => s + x.atual, 0), prov = xs.reduce((s, x) => s + x.prov, 0);
  el.innerHTML = `
    ${filtroPeriodo(meses, f, de, ate)}
    ${chips("tipoAtivo", TIPOS.map(([k, r]) => ({ k, rot: r })), f.tipoAtivo)}
    ${busca("q-ativo", f.q, "Ticker ou nome (ex.: VIVA3, LCA, Sicoob)")}
    <div class="filtro-linha">${segCard("vendidos", [["sim", "Com os que saíram"], ["nao", "Só os de hoje"]], f.vendidos ? "sim" : "nao")}</div>
    <div class="card">${metricas([
      { v: brl(tot), rot: `Valor em ${mesCurto(ate)}`, d: `${xs.filter((x) => x.ativo).length} ativos` },
      { v: brl(prov), rot: "Proventos no período", d: esc(rotPeriodo(de, ate)) },
    ])}</div>
    <div class="lista" style="margin-top:12px">${xs.map((x) => `<button class="cel" data-k="${esc(x.k)}"><div class="principal"><div class="t">${esc(x.k)}${x.nome && x.tipo !== "rf" ? ` <span style="color:var(--label-2)">· ${esc(curto(x.nome))}</span>` : x.tipo === "rf" ? ` <span style="color:var(--label-2)">· ${esc(curto(x.nome))}</span>` : ""}</div>
      <div class="d">${esc(ROT_TIPO[x.tipo] || x.tipo)}${x.ativo ? ` · desde ${esc(mesCurto(x.primeiro))}` : ` · saiu depois de ${esc(mesCurto(x.ultimo))}`}${x.neg.length ? ` · ${x.neg.length} ${x.neg.length > 1 ? "negociações" : "negociação"}` : ""}</div></div>
      <div class="direita num">${x.ativo ? brl(x.atual) : "<span style='color:var(--label-3)'>vendido</span>"}${x.prov ? `<div class="d">+${brl(x.prov)} prov.</div>` : ""}</div></button>`).join("") || `<div class="cel"><div class="principal"><div class="d">Nenhum ativo com esses filtros.</div></div></div>`}</div>
    <p class="rodape-secao">Posição de fim de mês da B3 (custódia + ações emprestadas). Renda fixa pela base que a B3 informa (MTM quando há; senão curva).</p>`;
  ligarPeriodo(el, f, re);
  ligar(el, "tipoAtivo", (k) => { f.tipoAtivo = k; salvar(); re(); });
  ligar(el, "vendidos", (k) => { f.vendidos = k === "sim"; salvar(); re(); });
  ligarBusca(el, "q-ativo", f, re);
  $$(".lista [data-k]", el).forEach((b) => b.addEventListener("click", () => sheetAtivo(xs.find((x) => x.k === b.dataset.k), noPer)));
}
const curto = (s) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > 30 ? t.slice(0, 28) + "…" : t; };

function sheetAtivo(x, noPer) {
  const ms = noPer.filter((m) => m >= x.primeiro);
  const provs = ms.flatMap((m) => (estado.b3[m].prov || []).filter((p) => p.t === x.k).map((p) => ({ ...p, mes: m })));
  const ult = x.meses[x.ultimo] || {};
  abrirSheet(`${x.k}`, `
    <p class="large-sub" style="margin:0 4px 12px">${esc(x.nome || "")}${x.indexador ? ` · ${esc(x.indexador)}` : ""}${x.venc ? ` · vence ${esc(dataBr(x.venc))}` : ""}</p>
    <div class="card">${metricas([
      { v: x.ativo ? brl(x.atual) : "vendido", rot: x.ativo ? "Valor hoje" : `Última posição em ${mesCurto(x.ultimo)}` },
      { v: ult.q != null ? new Intl.NumberFormat("pt-BR").format(ult.q) : "n/d", rot: "Quantidade", d: ult.alugado ? `${ult.alugado} emprestadas` : "" },
      { v: brl(x.prov), rot: "Proventos no período" },
      { v: mesCurto(x.primeiro), rot: "Na carteira desde", d: "dentro do período escolhido" },
    ])}
      <div class="grafico" id="g-ativo"></div><div class="leitura" id="l-ativo"></div></div>
    ${x.neg.length ? `<div class="rotulo-grupo">Negociações</div><div class="lista">${x.neg.map((n) => `<div class="cel"><div class="principal"><div class="t">${n.compra ? `Compra de ${n.compra}` : ""}${n.compra && n.venda ? " · " : ""}${n.venda ? `Venda de ${n.venda}` : ""}</div><div class="d">${esc(dataBr(n.de))}${n.ate && n.ate !== n.de ? ` a ${esc(dataBr(n.ate))}` : ""}</div></div><div class="direita num">${n.compra ? brl(n.compra * (n.pmCompra || 0)) : brl(n.venda * (n.pmVenda || 0))}<div class="d">a ${brlC(n.compra ? n.pmCompra : n.pmVenda)}</div></div></div>`).join("")}</div>` : ""}
    ${provs.length ? `<div class="rotulo-grupo">Proventos</div><div class="lista">${provs.slice(-24).reverse().map((p) => `<div class="cel"><div class="principal"><div class="t">${esc(p.tipo)}</div><div class="d">${esc(dataBr(p.data))}</div></div><div class="direita num">${brlC(p.valor)}</div></div>`).join("")}</div>` : ""}`,
  (sh) => {
    const pts = ms.map((m) => ({ m, v: x.meses[m]?.v || 0, q: x.meses[m]?.q || 0 }));
    barras($("#g-ativo", sh), pts.map((p) => ({ rotulo: mesCurto(p.m), partes: [{ v: p.v, cor: x.tipo === "rf" ? COR.rf : mercadoDe({ t: x.k, classe: x.tipo }) === "brasil" ? COR.brasil : COR.exterior }] })), {
      fmtEixo: kEixo, altura: 160, aria: `Valor de ${x.k} por mês`,
      aoSelecionar: (i) => { const p = pts[i]; $("#l-ativo", sh).innerHTML = `<div class="quando">${esc(mesLongo(p.m))}</div><div class="linhas num"><span><b>${brl(p.v)}</b></span>${p.q ? `<span>${new Intl.NumberFormat("pt-BR").format(p.q)} un.</span><span>a ${brlC(p.v / p.q)}</span>` : "<span>fora da carteira</span>"}</div>`; },
    });
  });
}

// ---------- Movimentos ----------
function telaMovimentos(el, re) {
  const meses = mesesB3(), f = F.i, [de, ate] = periodo(meses, f), noPer = meses.filter((m) => m >= de && m <= ate);
  const q = semAcento(f.q);
  const negs = noPer.flatMap((m) => (estado.b3[m].neg || []).map((n) => ({ ...n, mes: m }))).filter((n) => !q || semAcento(n.t).includes(q));
  const provs = noPer.flatMap((m) => (estado.b3[m].prov || []).map((p) => ({ ...p, mes: m }))).filter((p) => !q || semAcento(p.t).includes(q));
  const semNeg = noPer.filter((m) => !estado.b3[m].temNegociacoes);
  const compras = negs.reduce((s, n) => s + n.compra * (n.pmCompra || 0), 0), vendas = negs.reduce((s, n) => s + n.venda * (n.pmVenda || 0), 0);
  const provTot = provs.reduce((s, p) => s + p.valor, 0);
  const porMes = (xs) => noPer.slice().reverse().map((m) => [m, xs.filter((x) => x.mes === m)]).filter(([, xs]) => xs.length);
  el.innerHTML = `
    ${filtroPeriodo(meses, f, de, ate)}
    ${busca("q-mov", f.q, "Ticker (ex.: VIVA3)")}
    <div class="filtro-linha">${segCard("mov", [["neg", "Compras e vendas"], ["prov", "Proventos"]], f.mov)}</div>
    <div class="card">${f.mov === "neg" ? metricas([
      { v: brl(compras), rot: "Compras", d: `${negs.filter((n) => n.compra).length} operações` },
      { v: brl(vendas), rot: "Vendas", d: `${negs.filter((n) => n.venda).length} operações` },
    ]) : metricas([
      { v: brl(provTot), rot: "Proventos e juros", d: esc(rotPeriodo(de, ate)) },
      { v: brl(provTot / (noPer.length || 1)), rot: "Por mês, em média" },
    ])}
    ${f.mov === "prov" ? `<div class="grafico" id="g-prov"></div><div class="leitura" id="l-prov"></div>` : ""}</div>
    ${f.mov === "neg"
      ? porMes(negs).map(([m, xs]) => {
          const vAcoes = xs.filter((n) => n.venda && classe(n.t).tipo === "acao").reduce((s, n) => s + n.venda * (n.pmVenda || 0), 0);
          return `<div class="rotulo-grupo">${esc(mesLongo(m))}${vAcoes ? ` · vendas de ações ${brl(vAcoes)} de ${brl(20000)} isentos` : ""}</div>
          <div class="lista">${xs.map((n) => `<div class="cel"><div class="principal"><div class="t">${esc(n.t)} · ${n.compra ? `compra de ${n.compra}` : ""}${n.compra && n.venda ? ", " : ""}${n.venda ? `venda de ${n.venda}` : ""}</div><div class="d">${esc(dataBr(n.de))}</div></div><div class="direita num ${n.venda ? "" : ""}">${brl(n.compra * (n.pmCompra || 0) || n.venda * (n.pmVenda || 0))}<div class="d">a ${brlC(n.compra ? n.pmCompra : n.pmVenda)}</div></div></div>`).join("")}</div>`;
        }).join("") || `<div class="estado-face"><b>Nenhuma compra ou venda</b>no período e filtro escolhidos.</div>`
      : `<section class="secao"><div class="secao-cab"><h2>Quem mais pagou</h2></div><div class="card">${ranking(Object.entries(provs.reduce((o, p) => ((o[p.t] = (o[p.t] || 0) + p.valor), o), {})).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, v]) => ({ rot: t, v, txt: brl(v) })))}</div></section>`}
    ${semNeg.length && f.mov === "neg" ? `<p class="rodape-secao">${semNeg.length} ${semNeg.length === 1 ? "mês veio" : "meses vieram"} sem a aba Negociações da B3 (${esc(semNeg.slice(0, 4).map(mesCurto).join(", "))}${semNeg.length > 4 ? "…" : ""}): nesses meses, compras e vendas não aparecem aqui.</p>` : ""}`;
  ligarPeriodo(el, f, re);
  ligarBusca(el, "q-mov", f, re);
  ligar(el, "mov", (k) => { f.mov = k; salvar(); re(); });
  if (f.mov === "prov") {
    const pts = noPer.map((m) => ({ m, v: provs.filter((p) => p.mes === m).reduce((s, p) => s + p.valor, 0) }));
    barras($("#g-prov", el), pts.map((p) => ({ rotulo: mesCurto(p.m), partes: [{ v: p.v, cor: "var(--serie-3)" }] })), {
      fmtEixo: (v) => (v >= 1000 ? kEixo(v) : Math.round(v)), altura: 160, aria: "Proventos por mês",
      aoSelecionar: (i) => { $("#l-prov", el).innerHTML = `<div class="quando">${esc(mesLongo(pts[i].m))}</div><div class="linhas num"><span><b>${brlC(pts[i].v)}</b></span></div>`; },
    });
  }
}
export { hojeAm };
