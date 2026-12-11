// Gráficos do report (v0.9). O texto do Cowork segue intacto; o app só troca a forma do gráfico quando ela não
// funciona no celular e acrescenta, no topo de cada seção, o gráfico que a seção precisava e não tinha.
// Três camadas, nesta ordem (docs/DATAVIZ_BENCHMARK.md):
//  1. Contrato: <figure data-viz="TIPO" data-json='{...}'> vira o componente nativo (o SVG de dentro é o reserva
//     do e-mail/PDF). Tipos: cascata, halteres, divergente, bullet, concentracao, barras, linhas.
//  2. Adaptador: a cascata horizontal do Cowork (rótulo · barra · valor, 900 px) vira a cascata em linhas (caso 2).
//  3. Blocos nativos "Em gráfico", montados com os dados do próprio app, só quando a edição é do mês do report.
// O original nunca some: fica num "Ver gráfico original do report" logo abaixo.
import { $, esc, brl, brlK, brlD, pct, pctAbs, pp, n1, mesCurto, estado } from "./core.js";
import { barras, linhas, kEixo } from "./charts.js";
import { bullet, halteres, divergente, cascata, concentracao, submerso } from "./viz.js";
import { metaDe, partesMeta, rotGap, compromissos, agendaParcelas } from "./cartao.js";
import { textoReal } from "./privacidade.js";
import { exposicao, premissas } from "./investimentos.js";

const SVG = "http://www.w3.org/2000/svg";
const FMT = {
  brl: (v) => (Math.abs(v) >= 10000 ? brlK(v) : brl(v)), brlK, pct: (v) => pct(v, 1), pctAbs: (v) => pctAbs(v, 1), pp, num: (v) => n1(v),
};
const fmtDe = (u) => FMT[u] || FMT.num;
const numero = (x) => (typeof x === "number" && isFinite(x) ? x : x == null || x === "" ? null : isFinite(+x) ? +x : null);

/** Ponto de entrada: chamado pelo leitor depois de pôr o HTML da seção na tela. */
export function enriquecerSecao(el, face, secao, mesReport) {
  try { figurasContrato(el); } catch (e) { console.warn("figure[data-viz]", e); }
  try { adaptarCascatas(el); } catch (e) { console.warn("adaptador de cascata", e); }
  try { blocosNativos(el, face, secao, mesReport); } catch (e) { console.warn("blocos nativos", e); }
}

// ---------------------------------------------------------------------
// Moldura comum: título, frase-leitura, corpo, fonte; e o original recolhido.
// ---------------------------------------------------------------------
function bloco({ titulo, sub, fonte, html = "" }) {
  const d = document.createElement("section");
  d.className = "vz-bloco";
  d.innerHTML = `<div class="vz-eyebrow">Em gráfico</div>${titulo ? `<h4>${esc(titulo)}</h4>` : ""}${sub ? `<p class="vz-sub-t">${sub}</p>` : ""}<div class="vz-corpo">${html}</div>${fonte ? `<p class="vz-fonte">${esc(fonte)}</p>` : ""}`;
  return d;
}
function recolherOriginal(alvo, rotulo = "Ver gráfico original do report") {
  const det = document.createElement("details");
  det.className = "vz-orig";
  det.innerHTML = `<summary>${esc(rotulo)}</summary>`;
  alvo.replaceWith(det); det.appendChild(alvo);
  return det;
}

// ---------------------------------------------------------------------
// 1. Contrato figure[data-viz]
// ---------------------------------------------------------------------
function figurasContrato(el) {
  el.querySelectorAll("figure[data-viz]").forEach((fig) => {
    let d; try { d = JSON.parse(fig.getAttribute("data-json") || "{}"); } catch { return; }
    const tipo = fig.getAttribute("data-viz"), f = fmtDe(d.unidade);
    const b = bloco({ titulo: d.titulo, sub: d.leitura ? esc(d.leitura) : "", fonte: d.fonte });
    const corpo = $(".vz-corpo", b);
    if (tipo === "cascata") corpo.innerHTML = cascata((d.passos || []).map((p) => ({ rot: String(p.rot ?? ""), v: numero(p.v) ?? 0, total: !!p.total, cls: p.cls })), { fmt: f, maiorMelhor: !!d.maiorMelhor });
    else if (tipo === "halteres") corpo.innerHTML = halteres((d.linhas || []).filter((l) => numero(l.a) != null && numero(l.b) != null).map((l) => ({ rot: String(l.rot ?? ""), sub: l.sub ? String(l.sub) : "", a: +l.a, b: +l.b })), { fmt: f, fmtDif: d.unidade === "pct" || d.unidade === "pp" ? pp : undefined, rotA: d.rotA || "antes", rotB: d.rotB || "agora", maiorMelhor: !!d.maiorMelhor });
    else if (tipo === "divergente") corpo.innerHTML = divergente((d.linhas || []).filter((l) => numero(l.v) != null).map((l) => ({ rot: String(l.rot ?? ""), sub: l.sub ? String(l.sub) : "", v: +l.v })), { fmt: f, zero: numero(d.zero) ?? 0, rotuloZero: d.rotuloZero || "", maiorMelhor: d.maiorMelhor !== false });
    else if (tipo === "bullet") corpo.innerHTML = bullet({ valor: numero(d.valor), meta: numero(d.meta), fmt: f, rotuloMeta: d.rotuloMeta || "meta", maiorMelhor: !!d.maiorMelhor });
    else if (tipo === "concentracao") corpo.innerHTML = concentracao((d.itens || []).filter((i) => numero(i.v) != null).map((i) => ({ rot: String(i.rot ?? ""), sub: i.sub ? String(i.sub) : "", v: +i.v })), { k: numero(d.k) ?? 5, fmt: f });
    else if (tipo === "barras" || tipo === "linhas") {
      const g = document.createElement("div"); g.className = "grafico"; corpo.appendChild(g);
      fig.replaceWith(b); recolherFigura(b, fig);
      const rot = (d.rotulos || []).map(String), ss = (d.series || []).filter((s) => Array.isArray(s.valores));
      if (!rot.length || !ss.length) { b.remove(); return; }
      if (tipo === "barras") {
        const cores = ["var(--serie-1)", "var(--serie-neutra)", "var(--serie-2)", "var(--serie-3)"];
        barras(g, rot.map((r, i) => ({ rotulo: r, estilo: "cheia", partes: ss.map((s, k) => ({ v: numero(s.valores[i]) ?? 0, cor: cores[k % 4], padrao: s.hachura ? "hachura" : undefined })) })), {
          fmtEixo: d.unidade?.startsWith("brl") ? kEixo : undefined, altura: 190, meta: numero(d.meta) ?? undefined, metaRotulo: d.metaRotulo || "meta",
          marcarRotulos: rot.length > 8 ? [0, Math.floor(rot.length / 2), rot.length - 1] : rot.map((_, i) => i),
          rotuloSel: (i) => f(ss.reduce((a, s) => a + (numero(s.valores[i]) ?? 0), 0)),
        });
        if (ss.length > 1) b.querySelector(".vz-corpo").insertAdjacentHTML("beforeend", `<div class="legenda">${ss.map((s, k) => `<span><i style="background:${cores[k % 4]}"></i>${esc(s.nome || "")}</span>`).join("")}</div>`);
      } else {
        const cores = ["var(--serie-1)", "var(--label-2)", "var(--label-3)", "var(--serie-2)"];
        linhas(g, rot, ss.map((s, k) => ({ nome: esc(s.nome || ""), cor: cores[k % 4], bench: !!s.bench, fina: k > 1, pts: s.valores.map(numero) })), {
          altura: 200, rotulosFim: true, fmtFim: f, fmtEixo: d.unidade?.startsWith("brl") ? kEixo : (v) => Math.round(v) + "%",
          faixa: Array.isArray(d.faixa) && d.faixa.length === 2 ? { de: +d.faixa[0], ate: +d.faixa[1] } : null,
        });
      }
      return;
    }
    else return;
    fig.replaceWith(b); recolherFigura(b, fig);
  });
}
function recolherFigura(b, fig) {
  if (!fig.querySelector("svg,img,table")) return;
  const det = document.createElement("details"); det.className = "vz-orig";
  det.innerHTML = `<summary>Ver gráfico original do report</summary>`; det.appendChild(fig); b.after(det);
}

// ---------------------------------------------------------------------
// 2. Adaptador da cascata horizontal do Cowork
// ---------------------------------------------------------------------
const valorBR = (t) => {
  const s = String(t || "").trim(), neg = /^[-−–]/.test(s) || /^\(.*\)$/.test(s);
  const m = s.replace(/[^\d,.]/g, "").replace(/\./g, "").replace(",", ".");
  return m === "" || isNaN(+m) ? null : (neg ? -1 : 1) * +m;
};
const papel = (fill) => (/crit|ruim|red|#d7|#ff3b/i.test(fill) ? "ruim" : /good|bom|green|--s3/i.test(fill) ? "bom" : /mut|gray|grey/i.test(fill) ? "zero" : "neutro");

function adaptarCascatas(el) {
  el.querySelectorAll(".rsvg > svg").forEach((svg) => {
    const linhasSvg = []; let cur = null;
    for (const n of svg.children) {
      const tag = n.tagName.toLowerCase(), cl = n.getAttribute("class") || "";
      if (tag === "text" && n.getAttribute("text-anchor") === "end" && /axl/.test(cl)) { cur = { rot: n.textContent.trim() }; linhasSvg.push(cur); }
      else if (tag === "rect" && cur && cur.x == null) { cur.x = +n.getAttribute("x"); cur.w = +n.getAttribute("width"); cur.fill = n.getAttribute("fill") || n.style.fill || ""; }
      else if (tag === "text" && /vall/.test(cl) && cur && cur.txt == null) { cur.txt = n.textContent.trim(); cur.v = valorBR(cur.txt); }
    }
    const ok = linhasSvg.filter((l) => l.rot && l.v != null && l.x != null);
    if (ok.length < 3 || ok.length !== linhasSvg.length) return;
    const ehBrl = ok.some((l) => /R\$/.test(l.txt));
    const f = ehBrl ? FMT.brl : FMT.num;
    const [ini, fim, meio] = [ok[0], ok[ok.length - 1], ok.slice(1, -1)];
    const fecha = Math.abs(ini.v + meio.reduce((s, l) => s + l.v, 0) - fim.v) <= Math.max(1, Math.abs(ini.v) * 0.01);
    const b = bloco({ titulo: "", sub: "" });
    if (fecha) {
      $(".vz-corpo", b).innerHTML = cascata([{ rot: ini.rot, v: ini.v, total: true }, ...meio.map((l) => ({ rot: l.rot, v: l.v, cls: papel(l.fill) })), { rot: fim.rot, v: fim.v, total: true }], { fmt: f });
      const tot = meio.reduce((s, l) => s + l.v, 0);
      $(".vz-sub-t", b)?.remove();
      $(".vz-corpo", b).insertAdjacentHTML("beforebegin", `<p class="vz-sub-t">De ${esc(f(ini.v))} para ${esc(f(fim.v))}: ${esc((tot < 0 ? "−" : "+") + f(Math.abs(tot)))} em ${meio.filter((l) => l.v).length} ${meio.filter((l) => l.v).length === 1 ? "passo" : "passos"}. Cada linha flutua de onde a anterior parou.</p>`);
    } else {
      $(".vz-corpo", b).innerHTML = divergente(ok.map((l) => ({ rot: l.rot, v: l.v })), { fmt: f, ordenar: false });
    }
    b.querySelector(".vz-eyebrow").textContent = "Gráfico para o celular";
    const caixa = svg.parentElement; caixa.before(b); recolherOriginal(caixa);
  });
}

// ---------------------------------------------------------------------
// 3. Blocos nativos por seção
// ---------------------------------------------------------------------
function blocosNativos(el, face, secao, mesReport) {
  const e = estado.faces[face]?.edicao;
  if (!e || e.edicao !== mesReport) return;   // gráfico de outro mês ao lado do texto deste seria errado
  const t = (secao.titulo || "").toLowerCase();
  const inserir = (b, depois) => { el.prepend(b); depois?.(b); };
  if (face === "investimentos") {
    if (/panorama|track record/.test(t)) invPanorama(e, inserir);
    else if (/^a[çc][õo]es|renda vari[aá]vel/.test(t)) invAcoes(e, inserir);
    else if (/renda fixa/.test(t)) invRF(e, inserir);
  } else if (face === "cartao") {
    if (/categoria/.test(t)) cartaoCategorias(e, inserir);
    else if (/trajet[oó]ria/.test(t)) cartaoTrajetoria(e, el, inserir);
    else if (/cauda|parcela/.test(t)) cartaoCauda(e, el, inserir);
    else if (/placar/.test(t)) cartaoPlacar(e, inserir);
  }
}
/** Troca o primeiro SVG largo da seção pelo bloco nativo (o original vai para o recolhido). */
function trocarPrimeiroSvg(el, b) {
  const caixa = [...el.querySelectorAll(".rsvg")].find((x) => !x.closest(".vz-orig")); if (!caixa) return false;
  caixa.before(b); recolherOriginal(caixa); return true;
}

// ----- Investimentos -----
function invPanorama(e, inserir) {
  const cards = (e.cards || []).filter((c) => c.carteira_pct != null && c.benchmark_pct != null);
  const serie = (estado.faces.investimentos.serie || []).filter((r) => r.mes <= e.edicao).slice(-12);
  const blocos = [];
  if (cards.length) {
    const ganha = cards.filter((c) => c.carteira_pct >= c.benchmark_pct).length;
    blocos.push([bloco({
      titulo: "Contra o benchmark, 12 meses", sub: `${ganha} de ${cards.length} ${cards.length === 1 ? "frente bate" : "frentes batem"} o seu benchmark. Anel = benchmark; ponto = carteira; o traço é a diferença.`,
      html: halteres(cards.map((c) => ({ rot: c.rotulo, sub: `${c.benchmark_nome} ${pct(c.benchmark_pct, 1)}`, a: c.benchmark_pct, b: c.carteira_pct })), { fmt: (v) => pct(v, 1), fmtDif: pp, rotA: "benchmark", rotB: "carteira", maiorMelhor: true }),
    })]);
  }
  if (serie.length >= 3 && serie.every((r) => r.r_consolidado != null && r.cdi != null)) {
    const ac = (k) => { let a = 1; return [0, ...serie.map((r) => ((a *= 1 + (r[k] || 0)) - 1) * 100)]; };
    const c = ac("r_consolidado"), d = ac("cdi"), ib = serie.every((r) => r.ibov != null) ? ac("ibov") : null;
    const rot = [antes(serie[0].mes), ...serie.map((r) => r.mes)].map(mesCurto);
    const lid = c.slice(1).filter((v, i) => v >= d[i + 1]).length;
    const b = bloco({ titulo: "Consolidado contra o CDI", sub: `${pp(c.at(-1) - d.at(-1))} em ${serie.length} meses; à frente em ${lid} de ${serie.length}. Verde quando a carteira lidera, vermelho quando fica atrás.`, html: `<div class="grafico"></div>` });
    blocos.push([b, (x) => linhas($(".grafico", x), rot, [{ nome: "Carteira", cor: "var(--serie-1)", pts: c }, { nome: "CDI", cor: "var(--label-2)", bench: true, pts: d }, ...(ib ? [{ nome: "Ibovespa", cor: "var(--label-3)", bench: true, fina: true, pts: ib }] : [])],
      { altura: 200, faixa: { de: 0, ate: 1 }, rotulosFim: true, fmtFim: (v) => pct(v, 1), aria: "Retorno acumulado da carteira contra CDI e Ibovespa" })]);
    if (ib) {
      const sc = submerso(rot, c.map((v) => 100 + v), { ref: ib.map((v) => 100 + v), rotRef: "Ibovespa", rotulo: "Carteira", altura: 130 });
      if (sc) blocos.push([bloco({ titulo: "Quedas: carteira contra Ibovespa", sub: `Pior queda da carteira ${sc.pior ? `−${n1(Math.abs(sc.pior.queda))}%` : "nenhuma"}${sc.piorRef != null ? `; Ibovespa até −${n1(Math.abs(sc.piorRef))}%` : ""}. Distância do pico anterior, mês a mês.`, html: `<div class="vz-sub">${sc.svg}</div>` })]);
    }
  }
  blocos.reverse().forEach(([b, f]) => inserir(b, f));
}
function invAcoes(e, inserir) {
  const x = exposicao(e), P = premissas(e);
  const acs = x.acoes.filter((a) => a.pct_patr != null);
  const contr = acs.filter((a) => a.contr12m_pp != null);
  const blocos = [];
  if (acs.length >= 3) {
    const k = Math.min(5, acs.length - 1), top = acs.slice().sort((a, b) => b.pct_patr - a.pct_patr).slice(0, k).reduce((s, a) => s + a.pct_patr, 0);
    const acima = acs.filter((a) => a.tipo === "acao" && a.pct_patr > P.limites.acao_max);
    blocos.push(bloco({ titulo: "Concentração sobre o patrimônio total", sub: `Peso de cada papel sobre o patrimônio inteiro, não sobre o book de ações. ${acima.length ? `${acima.map((a) => esc(a.papel)).join(", ")} acima do teto de ${n1(P.limites.acao_max)}% por ação.` : `Nenhuma ação acima do teto de ${n1(P.limites.acao_max)}%.`}`,
      html: concentracao(acs.map((a) => ({ rot: a.papel, v: a.pct_patr })), { k, fmt: (v) => pctAbs(v, 1), rotulo: (n) => `${n} maiores = ${pctAbs(top, 1)} do patrimônio`, max: 10 }) }));
  }
  if (contr.length >= 3) {
    const s = contr.reduce((a, b) => a + b.contr12m_pp, 0);
    blocos.push(bloco({ titulo: "Quem fez o retorno de 12 meses", sub: `Soma ${pp(s)}. Contribuição = peso × retorno, em pontos percentuais da carteira de ações.`, html: divergente(contr.map((a) => ({ rot: a.papel, v: a.contr12m_pp })), { fmt: pp, rotuloZero: "0" }) }));
  }
  blocos.reverse().forEach((b) => inserir(b));
}
function invRF(e, inserir) {
  const its = (e.renda_fixa || []).filter((r) => r.pct_cdi != null);
  if (its.length < 2) return;
  const abaixo = its.filter((r) => r.pct_cdi < 100);
  inserir(bloco({ titulo: "Cada título contra 100% do CDI", sub: `${its.length - abaixo.length} de ${its.length} acima do CDI do próprio período${abaixo.length ? `; abaixo: ${abaixo.map((r) => esc(r.ativo)).join(", ")}` : ""}. Isentos pelo bruto equivalente.`,
    html: divergente(its.map((r) => ({ rot: r.ativo, sub: [r.regime === "isento" ? "isento, bruto equiv." : r.regime, brlK(r.valor)].filter(Boolean).join(" · "), v: r.pct_cdi })), { fmt: (v) => pctAbs(v, 0), zero: 100, rotuloZero: "100% do CDI" }) }));
}
const antes = (am) => { const [a, m] = am.split("-").map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`; };

// ----- Cartão -----
function cartaoCategorias(e, inserir) {
  const cm = e.categorias_mes || {}, ant = antes(e.edicao);
  if (!cm[e.edicao] || !cm[ant]) return;
  const cats = [...new Set([...Object.keys(cm[e.edicao]), ...Object.keys(cm[ant])])].filter((c) => c !== "Pagamento")
    .map((c) => ({ c, a: cm[ant][c] || 0, b: cm[e.edicao][c] || 0 })).filter((x) => Math.abs(x.b - x.a) >= 100)
    .sort((p, q) => Math.abs(q.b - q.a) - Math.abs(p.b - p.a)).slice(0, 8);
  if (!cats.length) return;
  const d = cats.reduce((s, x) => s + x.b - x.a, 0);
  inserir(bloco({ titulo: `De ${mesCurto(ant)} para ${mesCurto(e.edicao)}, por categoria`, sub: `As ${cats.length} que mais mudaram somam <b class="${d > 0 ? "neg" : "pos"}">${esc(brlD(d))}</b>. Anel = ${esc(mesCurto(ant))}; ponto = ${esc(mesCurto(e.edicao))}. Valores da fatura nominal do app; o report pode usar a base recorrente.`,
    html: halteres(cats.map((x) => ({ rot: x.c, a: x.a, b: x.b })), { fmt: (v) => (Math.abs(v) < 1000 ? brl(v) : brlK(v)), rotA: mesCurto(ant), rotB: mesCurto(e.edicao), maiorMelhor: false }) }));
}
function cartaoTrajetoria(e, el, inserir) {
  const ano = e.edicao.slice(0, 4);
  const comp = Object.fromEntries(compromissos(e).map((p) => [p.mes, p]));
  const its = (e.serie || []).filter((s) => s.mes.startsWith(ano) && (s.status === "fechado" || s.mes > e.edicao))
    .map((s) => (s.status === "fechado" || !comp[s.mes] ? s : { ...s, parcelas_contratadas: comp[s.mes].parcelas, lancado: comp[s.mes].lancado, fatura: comp[s.mes].valor }));
  if (its.length < 3) return;
  const fech = its.filter((s) => s.status === "fechado"), acima = fech.filter((s) => s.fatura > metaDe(e, s.mes));
  const b = bloco({ titulo: `Fatura contra a meta, ${ano}`, sub: `${acima.length} de ${fech.length} meses acima da meta; vermelho é o que passou. ${its.filter((s) => s.status !== "fechado").length === 1 ? "A barra tracejada à direita é" : "As barras tracejadas à direita são"} só o já contratado${its.some((s) => s.lancado) ? " e o já lançado na fatura aberta" : ""}.`,
    html: `<div class="grafico"></div><div class="legenda"><span><i class="hachura" style="--c:var(--serie-neutra)"></i>Parcelas antigas</span><span><i style="background:var(--serie-1)"></i>Gasto novo</span><span><i style="background:var(--ruim)"></i>Acima da meta</span></div>` });
  const desenhar = (x) => barras($(".grafico", x), its.map((s) => ({ rotulo: mesCurto(s.mes).slice(0, 3), estilo: s.status === "fechado" ? "cheia" : "projecao",
    partes: s.status === "fechado" ? partesMeta(s.parcelas_contratadas || 0, Math.max(0, s.fatura - (s.parcelas_contratadas || 0)), metaDe(e, s.mes)) : [{ v: s.parcelas_contratadas || 0, cor: "var(--serie-neutra)" }, ...(s.lancado ? [{ v: s.lancado, cor: "var(--serie-1)" }] : [])] })), {
    metasItens: its.map((s) => metaDe(e, s.mes)), metaRotulo: "meta", fmtEixo: kEixo, altura: 190, aria: `Fatura de cada mês de ${ano} contra a meta`,
    marcarRotulos: its.map((_, i) => i).filter((i) => i % 2 === 0 || i === its.length - 1), selecionado: Math.max(0, its.findIndex((s) => s.mes === e.edicao)),
    rotuloSel: (i) => (its[i].status === "fechado" ? rotGap(its[i].fatura, metaDe(e, its[i].mes)) : `${brlK(its[i].fatura)} ${its[i].lancado ? "comprometidos" : "contratados"}`),
    classeRotulo: (i) => (its[i].status === "fechado" ? (its[i].fatura > metaDe(e, its[i].mes) ? "neg" : "pos") : ""), rotuloAcimaDe: (i) => metaDe(e, its[i].mes),
  });
  // O original do Cowork traz a base recorrente, que o app não tem: o bloco entra acima e o original fica à vista.
  inserir(b);
  desenhar(b);
}
function cartaoCauda(e, el, inserir) {
  const fut = compromissos(e).slice(0, 12);
  if (!fut.length) return;
  // Trava de consistência: se o gráfico do Cowork existe e os valores dele não batem com os do app, vale o report.
  const orig = [...el.querySelectorAll(".rsvg svg text")].map((t) => valorBR(textoReal(t))).filter((v) => v != null && v > 0);
  const bate = (v) => orig.some((o) => Math.abs(o - v) <= Math.max(2, v * 0.01));
  // Exceção (v0.9.9): compra parcelada cancelada por estorno que o report ainda projeta; aí o app sabe mais.
  if (orig.length && !agendaParcelas(e).canceladas.length && !fut.slice(0, 3).every((p) => bate(p.parcelas))) return;
  const l0 = fut[0].lancado ? ` (${brlK(fut[0].lancado)} já lançados na fatura aberta)` : "";
  const b = bloco({ titulo: "Parcelas já contratadas contra a meta", sub: `Próxima fatura: ${brlK(fut[0].valor)} já comprometidos${l0}, ${brlK(Math.max(0, metaDe(e, fut[0].mes) - fut[0].valor))} livres para gasto novo. Hachurado = contratado; azul = já lançado; verde = livre até a meta.`,
    html: `<div class="grafico"></div>` });
  if (!trocarPrimeiroSvg(el, b)) inserir(b);
  barras($(".grafico", b), fut.map((p) => ({ rotulo: mesCurto(p.mes), estilo: "cheia", partes: [{ v: p.parcelas, cor: "var(--serie-neutra)", padrao: "hachura" }, ...(p.lancado ? [{ v: p.lancado, cor: "var(--serie-1)" }] : []), { v: Math.max(0, metaDe(e, p.mes) - p.valor), cor: "var(--bom-soft)" }] })), {
    metasItens: fut.map((p) => metaDe(e, p.mes)), metaRotulo: "meta", fmtEixo: kEixo, altura: 170, selecionado: 0, aria: "Parcelas contratadas por fatura futura, contra a meta",
    marcarRotulos: fut.length > 6 ? fut.map((_, i) => i).filter((i) => i % 2 === 0) : fut.map((_, i) => i),
    rotuloSel: (i) => `${brlK(fut[i].valor)} ${fut[i].lancado ? "comprometidos" : "contratados"}`,
  });
}
function cartaoPlacar(e, inserir) {
  const f = e.fatura, meta = metaDe(e, e.edicao);
  if (f?.atual == null || meta == null) return;
  inserir(bloco({ titulo: `Fatura de ${mesCurto(e.edicao)} contra a meta`, sub: "", html: bullet({ valor: f.atual, meta, fmt: brl, rotuloMeta: "meta" }) }));
}
