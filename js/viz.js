// Visualizações com mensagem (docs/DATAVIZ_BENCHMARK.md). Cada peça troca "mostrar os dados" por "mostrar o ponto":
// a meta e o gap rotulado (bullet), a diferença (halteres, divergente), a jornada (cascata), a concentração,
// o padrão (mapa de calor com totais, múltiplos pequenos, sazonalidade), a posição na distribuição e a queda.
// Regras: rótulo direto e escrito (no celular não há hover), cinza para o contexto e cor só no que importa,
// nenhuma categoria só pela cor (forma, hachura ou texto junto), tudo em tokens do tema (claro e escuro).
import { esc } from "./core.js";

const pctW = (v, max) => Math.max(0, Math.min(100, (v / (max || 1)) * 100));
const f1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/**
 * Bullet: valor contra a meta, com o gap pintado e escrito (caso 22). maiorMelhor=false: gasto (excesso em vermelho);
 * maiorMelhor=true: retorno (falta em vermelho hachurado, sobra em verde).
 */
export function bullet({ valor, meta, fmt, rotuloMeta = "meta", maiorMelhor = false, compacto = false }) {
  if (valor == null || meta == null) return "";
  const max = Math.max(valor, meta) * 1.06;
  const dentro = Math.min(valor, meta), gap = valor - meta;
  const ruim = maiorMelhor ? gap < 0 : gap > 0;
  const txtGap = gap === 0 ? "na meta" : `${fmt(Math.abs(gap))} ${gap > 0 ? "acima" : "abaixo"}`;
  return `<div class="vz-bullet${compacto ? " compacto" : ""}" role="img" aria-label="${esc(`${fmt(valor)}, ${rotuloMeta} ${fmt(meta)}, ${txtGap}`)}">
    <div class="vz-bl-trilho">
      <i class="vz-bl-base" style="width:${pctW(dentro, max)}%"></i>
      ${gap > 0 ? `<i class="vz-bl-gap ${ruim ? "ruim" : "bom"}" style="left:${pctW(meta, max)}%;width:${pctW(gap, max)}%"></i>` : ""}
      ${gap < 0 ? `<i class="vz-bl-falta ${ruim ? "ruim" : "bom"}" style="left:${pctW(valor, max)}%;width:${pctW(-gap, max)}%"></i>` : ""}
      <b class="vz-bl-meta" style="left:${pctW(meta, max)}%"></b>
    </div>
    ${compacto ? "" : `<div class="vz-bl-rot"><span>${esc(rotuloMeta)} ${esc(fmt(meta))}</span><span class="${ruim ? "neg" : "pos"}">${esc(txtGap)}</span></div>`}
  </div>`;
}

/**
 * Halteres (casos 1 e 27): por linha, o valor de referência (anel cinza) e o atual (ponto cheio), ligados; a diferença
 * vai escrita à direita. linhas: [{ rot, sub?, a, b, estado?, banda?: [lo, hi], k? }]. maiorMelhor decide a cor do ponto
 * atual; estado ("bom" | "ruim" | "neutro") manda quando a direção não basta (alocação: longe do alvo é ruim dos dois
 * lados). banda pinta a faixa aceitável em volta da referência (caso 31). k torna a linha tocável (data-k).
 */
export function halteres(linhas, { fmt, fmtDif, rotA = "antes", rotB = "agora", maiorMelhor = false, min = null, max = null, sufixo = "" } = {}) {
  const vals = linhas.flatMap((l) => [l.a, l.b, ...(l.banda || [])]).filter((v) => v != null);
  if (!vals.length) return "";
  let lo = min ?? Math.min(0, ...vals), hi = max ?? Math.max(...vals);
  if (hi === lo) hi = lo + 1;
  const x = (v) => ((v - lo) / (hi - lo)) * 100;
  const dif = fmtDif || ((d) => (d > 0 ? "+" : d < 0 ? "−" : "") + fmt(Math.abs(d)));
  return `<div class="vz-halt">
    <div class="vz-leg"><span><i class="vz-ponto anel"></i>${esc(rotA)}</span><span><i class="vz-ponto"></i>${esc(rotB)}</span></div>
    ${linhas.map((l) => {
      const d = l.b - l.a, melhor = maiorMelhor ? d > 0 : d < 0, cor = l.estado || (Math.abs(d) < 1e-9 ? "neutro" : melhor ? "bom" : "ruim");
      const xa = x(l.a), xb = x(l.b), tag = l.k != null || l.ir ? "button" : "div";
      return `<${tag} class="vz-halt-l"${l.k != null ? ` data-k="${esc(l.k)}"` : ""}${l.ir ? ` data-ir="${esc(l.ir)}" data-sub="${esc(l.irSub || "")}"` : ""}>
        <div class="vz-halt-cab"><span class="vz-halt-rot">${esc(l.rot)}${l.sub ? `<small>${esc(l.sub)}</small>` : ""}</span>
          <span class="vz-halt-v"><b>${esc(fmt(l.b))}${sufixo}</b><em class="${({ bom: "pos", ruim: "neg", alerta: "vz-alerta" })[cor] || ""}">${esc(dif(d))}</em></span></div>
        <div class="vz-halt-trilho" aria-hidden="true">
          ${l.banda ? `<u style="left:${x(l.banda[0])}%;width:${x(l.banda[1]) - x(l.banda[0])}%"></u>` : ""}
          <s style="left:${Math.min(xa, xb)}%;width:${Math.abs(xb - xa)}%" class="${cor}"></s>
          <i class="vz-ponto anel" style="left:${xa}%"></i><i class="vz-ponto ${cor}" style="left:${xb}%"></i>
        </div></${tag}>`;
    }).join("")}
  </div>`;
}

/**
 * Barras divergentes em torno de uma referência (caso 3): positivo à direita, negativo à esquerda, valor escrito
 * na ponta. linhas: [{ rot, sub?, v }]. zero: a referência (0 p.p., 100% do CDI). maiorMelhor: cor do lado positivo.
 */
export function divergente(linhas, { fmt, zero = 0, rotuloZero = "", maiorMelhor = true, ordenar = true } = {}) {
  const ls = ordenar ? linhas.slice().sort((p, q) => q.v - p.v) : linhas;
  if (!ls.length) return "";
  const amp = Math.max(...ls.map((l) => Math.abs(l.v - zero)), 1e-9);
  const temNeg = ls.some((l) => l.v < zero), temPos = ls.some((l) => l.v > zero);
  const meio = temNeg && temPos ? 50 : temNeg ? 100 : 0;          // eixo no meio só se houver os dois lados
  const esc0 = temNeg && temPos ? 50 : 100;
  return `<div class="vz-div">
    ${rotuloZero ? `<div class="vz-div-zero" style="left:calc(var(--vz-rot) + (100% - var(--vz-rot)) * ${meio / 100})"><span>${esc(rotuloZero)}</span></div>` : ""}
    ${ls.map((l) => {
      const d = l.v - zero, w = (Math.abs(d) / amp) * esc0, bom = maiorMelhor ? d >= 0 : d <= 0;
      const left = d >= 0 ? meio : meio - w;
      return `<div class="vz-div-l"><span class="vz-div-rot">${esc(l.rot)}${l.sub ? `<small>${esc(l.sub)}</small>` : ""}</span>
        <span class="vz-div-trilho"><b style="left:${meio}%"></b><i class="${bom ? "bom" : "ruim"}" style="left:${left}%;width:${Math.max(w, 0.6)}%"></i>
        <em class="${bom ? "pos" : "neg"} ${d >= 0 ? "dir" : "esq"}" style="${d >= 0 ? `left:calc(${left + w}% + 4px)` : `right:calc(${100 - left}% + 4px)`}">${esc(fmt(l.v))}</em></span></div>`;
    }).join("")}
  </div>`;
}

/**
 * Cascata (caso 2), desenhada para o celular: uma linha por passo (nome e valor escritos) com a barra flutuando
 * no trilho comum. passos: [{ rot, v, total?, cls? }]. Totais começam do zero; deltas flutuam a partir do acumulado.
 * cls ("bom" | "ruim" | "neutro" | "total") manda na cor quando o sinal não diz se o passo é bom ou ruim.
 */
export function cascata(passos, { fmt, fmtDelta, maiorMelhor = false } = {}) {
  let acc = 0; const pts = [];
  for (const p of passos) {
    if (p.total) { pts.push({ ...p, de: 0, ate: p.v }); acc = p.v; }
    else { pts.push({ ...p, de: acc, ate: acc + p.v }); acc += p.v; }
  }
  const hi = Math.max(...pts.flatMap((p) => [p.de, p.ate]), 1);
  let lo = Math.min(0, ...pts.flatMap((p) => [p.de, p.ate]));
  // Passos pequenos perto do total (ponte de patrimônio): corta o eixo para a variação aparecer, e avisa.
  const minNZ = Math.min(...pts.flatMap((p) => (p.total ? [p.v] : [p.de, p.ate])));
  const corte = lo === 0 && minNZ > 0 && (hi - minNZ) < hi * 0.25 ? Math.max(0, minNZ - (hi - minNZ) * 0.8) : 0;
  lo = corte || lo;
  const x = (v) => Math.max(0, ((v - lo) / (hi - lo)) * 100);
  const fd = fmtDelta || ((v) => (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v)));
  return `<div class="vz-casc">${pts.map((p, i) => {
    const a = Math.min(x(p.de), x(p.ate)), w = Math.abs(x(p.ate) - x(p.de));
    const cls = p.cls || (p.total ? "total" : p.v === 0 ? "zero" : (maiorMelhor ? p.v > 0 : p.v < 0) ? "bom" : "ruim");
    return `<div class="vz-casc-l ${p.total ? "e-total" : ""}">
      <div class="vz-casc-cab"><span>${esc(p.rot)}</span><b class="${cls === "bom" ? "pos" : cls === "ruim" ? "neg" : ""}">${esc(p.total ? fmt(p.v) : fd(p.v))}</b></div>
      <div class="vz-casc-trilho"><i class="${cls}" style="left:${a}%;width:${Math.max(w, 0.8)}%"></i>${i < pts.length - 1 ? `<s style="left:${x(pts[i].ate)}%"></s>` : ""}</div>
    </div>`;
  }).join("")}${corte ? `<p class="vz-nota">Eixo cortado em ${esc(fmt(corte))} para os passos aparecerem; os totais não começam do zero.</p>` : ""}</div>`;
}

/**
 * Concentração (caso 34): barras ordenadas e um colchete sobre os k maiores com a fatia do total escrita.
 * itens: [{ rot, sub?, v }].
 */
export function concentracao(itens, { k = 5, fmt, total = null, rotulo = (k, p) => `${k} maiores = ${p}% do total`, max = 12 } = {}) {
  const ord = itens.slice().sort((a, b) => b.v - a.v);
  const tot = total ?? ord.reduce((s, i) => s + i.v, 0);
  const top = ord.slice(0, k), resto = ord.slice(k, max);
  const pTop = Math.round((top.reduce((s, i) => s + i.v, 0) / (tot || 1)) * 100);
  const mx = ord[0]?.v || 1;
  const linha = (i, cls) => `<div class="vz-conc-l ${cls}"><span class="vz-conc-rot">${esc(i.rot)}${i.sub ? `<small>${esc(i.sub)}</small>` : ""}</span>
    <span class="vz-conc-trilho"><i style="width:${pctW(i.v, mx)}%"></i></span><b>${esc(fmt(i.v))}</b></div>`;
  return `<div class="vz-conc">
    <div class="vz-conc-grupo"><div class="vz-conc-chave"><span>${esc(rotulo(top.length, pTop))}</span></div>${top.map((i) => linha(i, "top")).join("")}</div>
    ${resto.map((i) => linha(i, "")).join("")}
    ${ord.length > max ? `<p class="vz-nota">+${ord.length - max} itens menores fora da lista</p>` : ""}
  </div>`;
}

/**
 * Mapa de calor com totais na margem (caso 13): linhas × colunas, uma cor só (intensidade = valor), totais da linha
 * à direita e da coluna em cima, o maior de cada margem destacado e nomeado.
 * linhas: [nome], colunas: [{ k, rot }], v(linha, colK) -> número.
 */
export function mapaCalor(linhas, colunas, v, { fmt, fmtCel = null, rotMaiorCol = "maior mês", rotMaiorLin = "maior" } = {}) {
  const tl = linhas.map((l) => colunas.reduce((s, c) => s + (v(l, c.k) || 0), 0));
  const tc = colunas.map((c) => linhas.reduce((s, l) => s + (v(l, c.k) || 0), 0));
  const mxCel = Math.max(...linhas.flatMap((l) => colunas.map((c) => v(l, c.k) || 0)), 1);
  const mxL = Math.max(...tl, 1), mxC = Math.max(...tc, 1);
  const iL = tl.indexOf(mxL), iC = tc.indexOf(mxC);
  const n = colunas.length;
  return `<div class="vz-calor" style="--n:${n}">
    <div class="vz-calor-topo"><span></span>${tc.map((t, j) => `<span class="${j === iC ? "max" : ""}" title="${esc(colunas[j].rot)}: ${esc(fmt(t))}"><i style="height:${pctW(t, mxC)}%"></i></span>`).join("")}<span class="vz-calor-nota">${esc(rotMaiorCol)}<br><b>${esc(colunas[iC].rot)}</b></span></div>
    ${linhas.map((l, i) => `<div class="vz-calor-l">
      <span class="vz-calor-rot">${esc(l)}</span>
      ${colunas.map((c) => { const x = v(l, c.k) || 0; return `<span class="vz-cel" style="--a:${(0.06 + 0.94 * (x / mxCel)).toFixed(3)}" title="${esc(l)} · ${esc(c.rot)}: ${esc(fmt(x))}">${fmtCel && x / mxCel > 0.62 ? `<em>${esc(fmtCel(x))}</em>` : ""}</span>`; }).join("")}
      <span class="vz-calor-tot ${i === iL ? "max" : ""}"><i style="width:${pctW(tl[i], mxL)}%"></i><b>${esc(fmt(tl[i]))}</b></span>
    </div>`).join("")}
    <div class="vz-calor-l eixo"><span></span>${colunas.map((c, j) => `<span class="${j === iC ? "max" : ""}">${esc(j % 2 === (n - 1) % 2 ? c.rot : "")}</span>`).join("")}<span></span></div>
  </div>`;
}

/**
 * Múltiplos pequenos (casos 6 e 40): um painel por série, as demais em cinza claro como contexto, a série do painel
 * em cor, com o último valor e a referência (média) escritos. series: [{ nome, pts: [num|null] }].
 */
export function multiplos(series, { fmt, ref = null, rotRef = "média 12m", rotuloX = null } = {}) {
  const todos = series.flatMap((s) => s.pts).filter((v) => v != null);
  const hi = Math.max(...todos, 1);
  const W = 150, H = 64;
  const caminho = (pts) => {
    const n = pts.length - 1; let d = "", fora = true;
    pts.forEach((v, i) => { if (v == null) { fora = true; return; } const x = (i / Math.max(n, 1)) * W, y = H - 4 - (v / hi) * (H - 10); d += `${fora ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`; fora = false; });
    return d;
  };
  return `<div class="vz-mult">${series.map((s) => {
    const vals = s.pts.filter((v) => v != null), ult = s.pts[s.pts.length - 1];
    const r = ref ? ref(s) : vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
    const d = ult != null && r ? ult / r - 1 : null;
    const y = (v) => H - 4 - (v / hi) * (H - 10);
    return `<figure class="vz-mult-p">
      <figcaption><span>${esc(s.nome)}</span><b>${ult != null ? esc(fmt(ult)) : "—"}</b></figcaption>
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        ${series.filter((o) => o !== s).map((o) => `<path class="ctx" d="${caminho(o.pts)}"/>`).join("")}
        ${r ? `<line class="ref" x1="0" x2="${W}" y1="${y(r)}" y2="${y(r)}"/>` : ""}
        <path class="foco" d="${caminho(s.pts)}"/>
      </svg>
      <div class="vz-mult-r">${d == null ? "" : `<em class="${d > 0.05 ? "neg" : d < -0.05 ? "pos" : ""}">${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.round(Math.abs(d) * 100)}%</em> vs ${esc(rotRef)}`}</div>
    </figure>`;
  }).join("")}${rotuloX ? `<p class="vz-nota" style="grid-column:1/-1">${esc(rotuloX)}</p>` : ""}</div>`;
}

/**
 * Posição na distribuição (caso 17): todos os períodos como pontos numa régua, o atual em destaque, mediana marcada
 * e a frase do percentil. maiorPior: para gasto, "maior que X% dos meses" é ruim.
 */
export function distribuicao(valores, atual, { fmt, rotAtual = "este mês", unidade = "meses", maiorPior = true } = {}) {
  const v = valores.filter((x) => x != null).slice().sort((a, b) => a - b);
  if (v.length < 4 || atual == null) return "";
  const lo = v[0], hi = v[v.length - 1] === lo ? lo + 1 : v[v.length - 1];
  const x = (val) => 4 + ((val - lo) / (hi - lo)) * 92;
  const med = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  const abaixo = v.filter((y) => y < atual).length, p = Math.round((abaixo / v.length) * 100);
  const ruim = maiorPior ? p >= 50 : p < 50;
  // empilha pontos próximos para não sobrepor (beeswarm simples)
  const ocup = []; const pts = v.map((val) => { const cx = x(val); let lvl = 0; while (ocup.some((o) => o.l === lvl && Math.abs(o.x - cx) < 2.6)) lvl++; ocup.push({ x: cx, l: lvl }); return { cx, lvl }; });
  return `<div class="vz-dist">
    <p class="vz-dist-frase"><b class="${ruim ? "neg" : "pos"}">${esc(rotAtual[0].toUpperCase() + rotAtual.slice(1))} ${maiorPior ? "maior" : "acima"} que ${p}% dos ${esc(unidade)}</b> (${v.length} no histórico)</p>
    <div class="vz-dist-regua" aria-hidden="true">
      ${pts.map((q) => `<i style="left:${q.cx}%;bottom:${6 + q.lvl * 9}px"></i>`).join("")}
      <b class="med" style="left:${x(med)}%"><span>mediana ${esc(fmt(med))}</span></b>
      <i class="atual ${ruim ? "ruim" : "bom"}" style="left:${x(atual)}%;bottom:6px"></i>
    </div>
    <div class="vz-dist-eixo"><span${x(atual) < 30 ? ' style="visibility:hidden"' : ""}>${esc(fmt(lo))}</span><span class="atual-rot" style="left:${Math.min(Math.max(x(atual), 12), 88)}%">${esc(fmt(atual))}</span><span${x(atual) > 70 ? ' style="visibility:hidden"' : ""}>${esc(fmt(hi))}</span></div>
  </div>`;
}

/**
 * Rebaixamento e recuperação (caso 35): a partir de um índice (base 100), a distância do pico em cada mês, a maior
 * queda rotulada e quantos meses levou para voltar ao pico. rotulos: [str], idx: [num].
 */
export function submerso(rotulos, idx, { altura = 150, ref = null, rotRef = "Ibovespa", rotulo = "Carteira" } = {}) {
  if (idx.length < 3) return "";
  const queda = (xs) => { let pk = xs[0]; return xs.map((v) => { pk = Math.max(pk, v); return (v / pk - 1) * 100; }); };
  const dd = queda(idx), ddR = ref && ref.length === idx.length ? queda(ref) : null;
  const W = 340, H = altura, m = { t: 22, b: 18, l: 34, r: 6 };
  const lo = Math.min(...dd, ...(ddR || []), -1), passo = lo > -5 ? 1 : lo > -12 ? 2 : lo > -30 ? 5 : 10;
  const piso = Math.floor(lo / passo) * passo;
  const x = (i) => m.l + (i / (idx.length - 1)) * (W - m.l - m.r), y = (v) => m.t + (v / piso) * (H - m.t - m.b);
  // episódios: do pico ao retorno
  const eps = []; let ini = null, fundo = 0, iFundo = 0;
  dd.forEach((v, i) => {
    if (v < -0.0001) { if (ini == null) { ini = i - 1; fundo = v; iFundo = i; } if (v < fundo) { fundo = v; iFundo = i; } }
    else if (ini != null) { eps.push({ ini, fim: i, fundo, iFundo }); ini = null; }
  });
  if (ini != null) eps.push({ ini, fim: null, fundo, iFundo });
  const pior = eps.slice().sort((a, b) => a.fundo - b.fundo)[0];
  const area = `M${x(0)},${y(0)} ` + dd.map((v, i) => `L${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ") + ` L${x(idx.length - 1)},${y(0)} Z`;
  let grade = ""; for (let v = 0; v >= piso - 1e-9; v -= passo * (piso < -20 ? 2 : 1)) grade += `<line class="grade${v === 0 ? " zero" : ""}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="eixo" x="${m.l - 5}" y="${y(v) + 3.5}" text-anchor="end">${v === 0 ? "pico" : v + "%"}</text>`;
  // Referência (caso 23: comparar com um par): a queda do índice no mesmo eixo, em cinza, com o fundo rotulado.
  let refSvg = "";
  if (ddR) {
    const iR = ddR.indexOf(Math.min(...ddR));
    refSvg = `<polyline class="vz-sub-ref" points="${ddR.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>`
      + (ddR[iR] < -0.5 ? `<text class="vz-sub-rotref" x="${Math.min(Math.max(x(iR), m.l + 50), W - 50)}" y="${Math.min(y(ddR[iR]) + 13, H - m.b - 2)}" text-anchor="middle">${esc(rotRef)} ${f1.format(ddR[iR]).replace("-", "−")}%</text>` : "");
  }
  const rec = pior ? (pior.fim == null ? `ainda ${idx.length - 1 - pior.ini} meses abaixo do pico` : `${pior.fim - pior.ini} meses para voltar ao pico`) : "";
  const anot = pior ? `<line class="vz-sub-guia" x1="${x(pior.iFundo)}" x2="${x(pior.iFundo)}" y1="${y(pior.fundo)}" y2="${y(0)}"/>
    <text class="vz-sub-rot" x="${Math.min(Math.max(x(pior.iFundo), m.l + 50), W - 60)}" y="${Math.max(y(pior.fundo) - 6, m.t - 6)}" text-anchor="middle">${esc(rotulo)} ${f1.format(pior.fundo).replace("-", "−")}% · ${esc(rotulos[pior.iFundo])}</text>` : "";
  return { svg: `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Distância do pico mês a mês">${grade}${refSvg}<path class="vz-sub-area" d="${area}"/>${anot}
    <text class="eixo" x="${m.l}" y="${H - 4}">${esc(rotulos[0])}</text><text class="eixo" x="${W - m.r}" y="${H - 4}" text-anchor="end">${esc(rotulos[rotulos.length - 1])}</text></svg>`,
    pior: pior ? { queda: pior.fundo, mes: rotulos[pior.iFundo], de: rotulos[pior.ini], recuperacao: rec, meses: pior.fim == null ? null : pior.fim - pior.ini } : null,
    atual: dd[dd.length - 1], episodios: eps.length, piorRef: ddR ? Math.min(...ddR) : null };
}

/** Legenda curta com marcadores de forma (nunca só cor). itens: [{ rot, cor, forma: "barra"|"linha"|"tracejado"|"hachura"|"ponto" }] */
export const legenda = (itens) => `<div class="vz-leg">${itens.map((i) => `<span><i class="vz-mk ${i.forma || "barra"}" style="--c:${i.cor}"></i>${esc(i.rot)}</span>`).join("")}</div>`;
