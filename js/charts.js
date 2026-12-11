// Gráficos em SVG puro, no espírito do Swift Charts: marcas finas, grade recessiva,
// um eixo só, leitura por toque (crosshair / barra selecionada) e legenda sempre presente
// quando há 2+ séries. Cores vêm de tokens CSS; texto nunca usa a cor da série.

const NS = "http://www.w3.org/2000/svg";

function passoBonito(bruto) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(bruto, 1e-6))));
  const f = bruto / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}
const largura = (cont) => Math.max(280, Math.round(cont.clientWidth || 340));

/**
 * Barras (empilhadas ou simples) com linha de meta opcional.
 * itens: [{ rotulo, partes: [{ v, cor, padrao? }], estilo: "cheia" | "aberta" | "projecao" }]
 * opts: { meta, metaRotulo, fmtEixo, aoSelecionar(i), selecionado, marcarRotulos: idx[] }
 */
export function barras(cont, itens, opts = {}) {
  const W = largura(cont), H = opts.altura || 200;
  const m = { t: 14, r: 4, b: 22, l: 40 };
  const tot = itens.map((it) => it.partes.reduce((s, p) => s + Math.max(0, p.v || 0), 0));
  const lv = opts.linha?.valores || [];
  let hi = Math.max(...tot, ...lv, opts.meta || 0, ...(opts.metasItens || []).filter((v) => v != null), 1);
  // Barras negativas: só para série simples (uma parte), desenhadas para baixo a partir do zero.
  const negs = itens.map((it) => (it.partes.length === 1 ? Math.min(0, it.partes[0].v || 0) : 0));
  const loL = Math.min(0, ...lv, ...negs);
  const passo = passoBonito((hi - loL) / 4); hi = Math.ceil((hi * (opts.rotuloSel ? 1.14 : 1.04)) / passo) * passo;
  const lo = loL < 0 ? Math.floor(loL / passo) * passo : 0;
  const n = itens.length, bw = (W - m.l - m.r) / n, gap = Math.min(4, bw * 0.28);
  const y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
  const x = (i) => m.l + i * bw;
  const fmt = opts.fmtEixo || ((v) => v);
  // Hachura (caso 28): a parte comprometida se distingue por textura, não só por tom.
  const pats = new Map(), uid = "h" + Math.random().toString(36).slice(2, 7);
  const hid = (cor) => { if (!pats.has(cor)) pats.set(cor, `${uid}${pats.size}`); return pats.get(cor); };

  let s = "";
  for (let v = lo; v <= hi + 1e-9; v += passo) {
    s += `<line class="grade ${Math.abs(v) < 1e-9 ? "zero" : ""}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`;
    s += `<text class="eixo" x="${m.l - 6}" y="${y(v) + 3.5}" text-anchor="end">${fmt(v)}</text>`;
  }
  itens.forEach((it, i) => {
    let base = 0;
    const r = Math.min(4, (bw - gap) / 2);
    if (negs[i] < 0) {
      const y0 = y(0), y1 = y(negs[i]), bx = x(i) + gap / 2, w = bw - gap, rr = Math.min(r, (y1 - y0) / 2);
      s += `<path data-i="${i}" class="b" style="fill:${it.partes[0].cor}" d="M${bx},${y0} V${y1 - rr} q0,${rr} ${rr},${rr} H${bx + w - rr} q${rr},0 ${rr},-${rr} V${y0} Z"/>`;
      return;
    }
    it.partes.forEach((p, k) => {
      const v = Math.max(0, p.v || 0); if (!v) return;
      const y0 = y(base), y1 = y(base + v), topo = k === it.partes.length - 1 || it.partes.slice(k + 1).every((q) => !q.v);
      const h = Math.max(0, y0 - y1 - (base > 0 ? 2 : 0)); // 2px de respiro entre segmentos
      const bx = x(i) + gap / 2, w = bw - gap;
      const estilo = it.estilo === "projecao" ? `fill:none;stroke:${p.cor};stroke-width:1.2;stroke-dasharray:2 2`
        : p.padrao === "hachura" ? `fill:url(#${hid(p.cor)});stroke:${p.cor};stroke-width:.8` : `fill:${p.cor}`;
      const op = it.estilo === "aberta" ? ' opacity=".55"' : "";
      s += topo && r > 0.5
        ? `<path data-i="${i}" class="b" style="${estilo}"${op} d="M${bx},${y1 + h} V${y1 + r} q0,-${r} ${r},-${r} H${bx + w - r} q${r},0 ${r},${r} V${y1 + h} Z"/>`
        : `<rect data-i="${i}" class="b" style="${estilo}"${op} x="${bx}" y="${y1}" width="${w}" height="${h}"/>`;
      base += v;
    });
  });
  if (lv.length) {   // série sobreposta na mesma escala (mesma unidade): linha + pontos com anel da superfície
    const c = opts.linha.cor || "var(--serie-3)";
    s += `<polyline class="serie" style="stroke:${c}" points="${lv.map((v, i) => `${(x(i) + bw / 2).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>`;
    s += lv.map((v, i) => `<circle cx="${x(i) + bw / 2}" cy="${y(v)}" r="3.5" style="fill:${c};stroke:var(--bg-2);stroke-width:2"/>`).join("");
  }
  if (opts.metasItens?.length) {
    // Meta que muda mês a mês: degraus tracejados, um patamar por barra.
    const pts = [];
    opts.metasItens.forEach((v, i) => { if (v != null) pts.push(`${x(i).toFixed(1)},${y(v).toFixed(1)}`, `${(x(i) + bw).toFixed(1)},${y(v).toFixed(1)}`); });
    s += `<polyline class="meta-linha" style="fill:none" points="${pts.join(" ")}"/>`;
    const ult = opts.metasItens.length - 1;
    s += `<text class="meta-rot" x="${W - m.r}" y="${y(opts.metasItens[ult]) - 5}" text-anchor="end">${opts.metaRotulo || "meta"}</text>`;
  } else if (opts.meta) {
    s += `<line class="meta-linha" x1="${m.l}" x2="${W - m.r}" y1="${y(opts.meta)}" y2="${y(opts.meta)}"/>`;
    s += `<text class="meta-rot" x="${W - m.r}" y="${y(opts.meta) - 5}" text-anchor="end">${opts.metaRotulo || "meta"}</text>`;
  }
  const marcas = opts.marcarRotulos || [0, Math.floor((n - 1) / 2), n - 1];
  [...new Set(marcas)].forEach((i) => {
    s += `<text class="eixo" x="${x(i) + bw / 2}" y="${H - 6}" text-anchor="middle">${itens[i].rotulo}</text>`;
  });
  // Valor escrito sobre a barra escolhida (caso 25: no celular não há hover; o número fica à vista).
  if (opts.rotuloSel) s += `<text class="rot-sel" id="rot-sel" text-anchor="middle"></text>`;
  s += `<rect id="alvo" x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>`;
  const defs = pats.size ? `<defs>${[...pats].map(([cor, id]) => `<pattern id="${id}" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)"><rect width="5" height="5" style="fill:${cor};opacity:.18"/><rect width="2" height="5" style="fill:${cor}"/></pattern>`).join("")}</defs>` : "";

  cont.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${opts.aria || "Gráfico de barras"}">${defs}${s}</svg>`;
  const svg = cont.firstChild;
  const topo = (i) => y(Math.max(tot[i], ...(opts.rotuloAcimaDe ? [opts.rotuloAcimaDe(i) ?? 0] : [])));
  const sel = (i) => {
    svg.querySelectorAll(".b").forEach((b) => b.classList.toggle("esmaecida", +b.dataset.i !== i));
    const r = svg.querySelector("#rot-sel");
    if (r) {
      const t = opts.rotuloSel(i) || "";
      const cx = x(i) + bw / 2, meia = t.length * 3.4;
      const [ax, anc] = cx - meia < m.l ? [m.l, "start"] : cx + meia > W - m.r ? [W - m.r, "end"] : [cx, "middle"];
      r.textContent = t; r.setAttribute("x", ax); r.setAttribute("text-anchor", anc); r.setAttribute("y", Math.max(10, topo(i) - 6));
      r.setAttribute("class", "rot-sel " + (opts.classeRotulo?.(i) || ""));
    }
    opts.aoSelecionar?.(i);
  };
  const mover = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    sel(Math.max(0, Math.min(n - 1, Math.floor((px - m.l) / bw))));
  };
  const alvo = svg.querySelector("#alvo");
  alvo.addEventListener("pointerdown", mover);
  alvo.addEventListener("pointermove", (ev) => { if (ev.pointerType === "mouse" || ev.buttons) mover(ev); });
  sel(opts.selecionado ?? n - 1);
  return sel;   // v0.9.7: quem chama pode mudar a seleção (setas)
}

/**
 * Linhas de retorno acumulado com crosshair. series: [{ nome, cor, pts: [num], bench }], rotulos: [str] (n+1)
 */
export function linhas(cont, rotulos, series, opts = {}) {
  const W = largura(cont), H = opts.altura || 220;
  // Rótulo direto na ponta (caso 5 do benchmark): reserva a margem direita e dispensa a legenda.
  const fimRot = opts.rotulosFim ? series.filter((sr) => !sr.semRotulo) : [];
  const m = { t: 10, r: fimRot.length ? 74 : 6, b: 22, l: 38 };
  const n = rotulos.length - 1;
  const vals = series.flatMap((s) => s.pts).filter((v) => v != null);
  let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const passo = passoBonito((hi - lo) / 4 || 1);
  lo = Math.floor(lo / passo) * passo; hi = Math.ceil(hi / passo) * passo;
  const x = (i) => m.l + (i / n) * (W - m.l - m.r);
  const y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
  const fmt = opts.fmtEixo || ((v) => Math.round(v) + "%");
  const fmtFim = opts.fmtFim || fmt;

  let s = "";
  // Faixas de contexto com o motivo escrito (caso 30): [{ de, ate, rot }] em índices do eixo.
  (opts.faixasX || []).forEach((f) => {
    const a = x(Math.max(0, f.de - 0.5)), b = x(Math.min(n, f.ate + 0.5));
    s += `<rect class="faixa-x" x="${a.toFixed(1)}" y="${m.t}" width="${Math.max(2, b - a).toFixed(1)}" height="${H - m.t - m.b}"/>`;
    if (f.rot) s += `<text class="faixa-x-rot" x="${((a + b) / 2).toFixed(1)}" y="${m.t + 11}" text-anchor="middle">${f.rot}</text>`;
  });
  for (let v = lo; v <= hi + 1e-9; v += passo) {
    s += `<line class="grade ${Math.abs(v) < 1e-9 ? "zero" : ""}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`;
    s += `<text class="eixo" x="${m.l - 6}" y="${y(v) + 3.5}" text-anchor="end">${fmt(v)}</text>`;
  }
  [0, Math.round(n / 2), n].forEach((i) => {
    s += `<text class="eixo" x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === n ? "end" : "middle"}">${opts.fmtX ? opts.fmtX(rotulos[i]) : rotulos[i]}</text>`;
  });
  // Área entre duas séries na cor de quem lidera (casos 33 e 36): verde quando a principal está na frente.
  if (opts.faixa) {
    const A = series[opts.faixa.de]?.pts, B = series[opts.faixa.ate]?.pts;
    if (A && B) for (let i = 0; i < n; i++) {
      const a0 = A[i], a1 = A[i + 1], b0 = B[i], b1 = B[i + 1];
      if ([a0, a1, b0, b1].some((v) => v == null)) continue;
      const d0 = a0 - b0, d1 = a1 - b1;
      const quad = (xi, xf, pa0, pa1, pb0, pb1, d) => `<polygon class="faixa ${d >= 0 ? "bom" : "ruim"}" points="${xi.toFixed(1)},${y(pa0).toFixed(1)} ${xf.toFixed(1)},${y(pa1).toFixed(1)} ${xf.toFixed(1)},${y(pb1).toFixed(1)} ${xi.toFixed(1)},${y(pb0).toFixed(1)}"/>`;
      if (d0 * d1 < 0) {   // cruzaram no meio do segmento: divide no ponto de encontro
        const t = d0 / (d0 - d1), xm = x(i) + t * (x(i + 1) - x(i)), vm = a0 + t * (a1 - a0);
        s += quad(x(i), xm, a0, vm, b0, vm, d0) + quad(xm, x(i + 1), vm, a1, vm, b1, d1);
      } else s += quad(x(i), x(i + 1), a0, a1, b0, b1, d0 + d1);
    }
  }
  // Séries; buraco no dado vira tracejado apagado, nunca linha cheia que finge continuidade (caso 15).
  const trechos = (pts) => {
    const cheios = []; let cur = [];
    pts.forEach((v, i) => { if (v == null) { if (cur.length) cheios.push(cur); cur = []; } else cur.push([i, v]); });
    if (cur.length) cheios.push(cur);
    const pontes = [];
    for (let k = 1; k < cheios.length; k++) { const a = cheios[k - 1].at(-1), b = cheios[k][0]; pontes.push([a, b]); }
    return { cheios, pontes };
  };
  series.slice().reverse().forEach((sr) => {
    const { cheios, pontes } = trechos(sr.pts);
    cheios.forEach((c) => { s += `<polyline class="serie ${sr.bench ? "bench" : ""}${sr.fina ? " fina" : ""}" style="stroke:${sr.cor}" points="${c.map(([i, v]) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>`; });
    pontes.forEach(([a, b]) => { s += `<line class="serie lacuna" style="stroke:${sr.cor}" x1="${x(a[0])}" y1="${y(a[1])}" x2="${x(b[0])}" y2="${y(b[1])}"/>`; });
  });
  // Rótulos na ponta, empurrados para não se sobreporem.
  if (fimRot.length) {
    const it = fimRot.map((sr) => { const k = sr.pts.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0).at(-1); return { sr, k, v: sr.pts[k], yy: y(sr.pts[k]) }; })
      .filter((o) => o.k != null).sort((a, b) => a.yy - b.yy);
    for (let k = 1; k < it.length; k++) if (it[k].yy - it[k - 1].yy < 24) it[k].yy = it[k - 1].yy + 24;
    const exc = it.length ? it.at(-1).yy - (H - m.b) : 0; if (exc > 0) it.forEach((o) => (o.yy -= exc));
    it.forEach((o) => {
      // Série que termina antes do fim do eixo: guia pontilhada até o rótulo, para o nome não ficar solto.
      if (o.k < n) s += `<line class="guia-fim" x1="${x(o.k) + 5}" y1="${y(o.v)}" x2="${W - m.r + 4}" y2="${o.yy - 4}"/>`;
      s += `<circle cx="${x(o.k)}" cy="${y(o.v)}" r="3" style="fill:${o.sr.cor}"/>`;
      s += `<text class="rot-fim" x="${W - m.r + 8}" y="${o.yy - 1}"><tspan class="rot-fim-v">${fmtFim(o.v)}</tspan><tspan x="${W - m.r + 8}" dy="11" class="rot-fim-n">${o.sr.nome}</tspan></text>`;
    });
  }
  s += `<line class="cursor" id="cursor" y1="${m.t}" y2="${H - m.b}"/>`;
  s += `<g id="pts">${series.map((sr) => `<circle r="4" style="fill:${sr.cor};stroke:var(--bg-2);stroke-width:2"/>`).join("")}</g>`;
  s += `<rect id="alvo" x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>`;
  cont.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${opts.aria || "Gráfico de linhas"}">${s}</svg>`;

  const svg = cont.firstChild;
  const mostrar = (i) => {
    const cx = x(i);
    const c = svg.querySelector("#cursor"); c.setAttribute("x1", cx); c.setAttribute("x2", cx);
    svg.querySelectorAll("#pts circle").forEach((el, j) => { const v = series[j].pts[i]; el.style.display = v == null ? "none" : ""; if (v != null) { el.setAttribute("cx", cx); el.setAttribute("cy", y(v)); } });
    opts.aoSelecionar?.(i);
  };
  const mover = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    mostrar(Math.max(0, Math.min(n, Math.round(((px - m.l) / (W - m.l - m.r)) * n))));
  };
  const alvo = svg.querySelector("#alvo");
  alvo.addEventListener("pointerdown", mover);
  alvo.addEventListener("pointermove", (ev) => { if (ev.pointerType === "mouse" || ev.buttons) mover(ev); });
  mostrar(opts.selecionado ?? n);
}

/** Sparkline (tiles do Resumo): linha única + linha de referência opcional. Retorna string SVG. */
export function sparkline(valores, { ref, cor = "var(--tint)", w = 112, h = 40 } = {}) {
  const v = valores.filter((x) => x != null);
  if (v.length < 2) return "";
  let lo = Math.min(...v, ref ?? Infinity), hi = Math.max(...v, ref ?? -Infinity);
  if (hi === lo) hi = lo + 1;
  const x = (i) => 2 + (i / (v.length - 1)) * (w - 4);
  const y = (val) => 3 + (1 - (val - lo) / (hi - lo)) * (h - 6);
  const pts = v.map((val, i) => `${x(i).toFixed(1)},${y(val).toFixed(1)}`).join(" ");
  const refL = ref != null ? `<line x1="0" x2="${w}" y1="${y(ref)}" y2="${y(ref)}" style="stroke:var(--label-3);stroke-width:1;stroke-dasharray:3 3"/>` : "";
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true">${refL}<polyline points="${pts}" style="fill:none;stroke:${cor};stroke-width:2;stroke-linejoin:round;stroke-linecap:round"/><circle cx="${x(v.length - 1)}" cy="${y(v[v.length - 1])}" r="3" style="fill:${cor}"/></svg>`;
}

export const kEixo = (v) => {
  const a = Math.abs(v), s = v < 0 ? "−" : "";
  if (a < 1000) return s + Math.round(a);
  const k = a / 1000;
  return s + (Number.isInteger(Math.round(k * 10) / 10) ? Math.round(k) : (Math.round(k * 10) / 10).toString().replace(".", ",")) + "k";
};
