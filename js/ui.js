// Kit de componentes v0.3: um componente por função, repetido igual em todas as abas.
// Benchmark de densidade e seleção na página: "Placar do Time" (vídeo, 28/11/2026).
// Disciplina visual: skill guia-visual-apple (pesos 400/500/600, raios 8/12/18/24, sem sombra/gradiente em card).
import { esc, ICONE, emit } from "./core.js";

/** Liga todo [data-ir] do trecho à navegação global (app.js escuta o evento "ir"). */
export function ligarIr(el) {
  el.querySelectorAll("[data-ir]").forEach((b) => b.addEventListener("click", (ev) => {
    ev.stopPropagation();
    emit("ir", { aba: b.dataset.ir, sub: b.dataset.sub || null });
  }));
}

/** Chips de filtro com contagem, em linha rolável. opcoes: [{k, rot, n}] */
export const chips = (grupo, opcoes, ativo) => `<div class="chips" role="tablist" data-grupo="${grupo}">
  ${opcoes.map((o) => `<button role="tab" data-k="${esc(o.k)}" aria-selected="${o.k === ativo}">${esc(o.rot)}${o.n != null ? `<span class="n">${o.n}</span>` : ""}</button>`).join("")}
</div>`;

/** Segmented compacto para o cabeçalho de um card (troca a visão dentro do card). */
export const segCard = (grupo, opcoes, ativo) => `<div class="seg compacto" role="tablist" data-grupo="${grupo}">
  ${opcoes.map(([k, r]) => `<button role="tab" data-k="${esc(k)}" aria-selected="${k === ativo}">${esc(r)}</button>`).join("")}
</div>`;

/** Liga os botões de um grupo (chips ou segCard) a um callback(k). */
export function ligar(el, grupo, fn) {
  el.querySelectorAll(`[data-grupo="${grupo}"] button`).forEach((b) => b.addEventListener("click", () => fn(b.dataset.k)));
}

/** Anel de progresso (0..1). */
export function anel(frac, { tam = 44, traco = 5, cor = "var(--tint)", rotulo = "", texto = null } = {}) {
  const r = (tam - traco) / 2, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac || 0));
  const txt = texto ?? Math.round(f * 100) + "%";
  return `<svg class="anel" width="${tam}" height="${tam}" viewBox="0 0 ${tam} ${tam}" role="img" aria-label="${esc(rotulo ? `${rotulo}: ${txt}` : txt)}">
    <circle cx="${tam / 2}" cy="${tam / 2}" r="${r}" style="fill:none;stroke:var(--fill);stroke-width:${traco}"/>
    <circle cx="${tam / 2}" cy="${tam / 2}" r="${r}" style="fill:none;stroke:${cor};stroke-width:${traco};stroke-linecap:round;stroke-dasharray:${c};stroke-dashoffset:${c * (1 - f)};transform:rotate(-90deg);transform-origin:center;transition:stroke-dashoffset 600ms var(--ease)"/>
    <text x="50%" y="50%" dy=".35em" text-anchor="middle" class="anel-txt">${esc(txt)}</text>
  </svg>`;
}

/**
 * Ranking em barras horizontais com marca de referência (meta, teto, 100%).
 * itens: [{ rot, v, ref, txt, sub, estado: "acima"|"dentro"|"" , k }]
 */
export function ranking(itens, { max, refRot = "" } = {}) {
  const m = max || Math.max(...itens.map((i) => Math.max(i.v || 0, i.ref || 0)), 1) * 1.08;
  return `<div class="ranking">${itens.map((i) => `
    <${i.k ? `button data-k="${esc(i.k)}"` : "div"} class="rk">
      <div class="rk-rot"><span>${esc(i.rot)}</span>${i.sub ? `<small>${esc(i.sub)}</small>` : ""}</div>
      <div class="rk-trilho"><i class="${i.estado || ""}" style="width:${Math.max(0, (i.v / m) * 100)}%"></i>${i.ref != null ? `<b style="left:${(i.ref / m) * 100}%" title="${esc(refRot)}"></b>` : ""}</div>
      <div class="rk-v num ${i.estado === "acima" ? "neg" : i.estado === "dentro" ? "pos" : ""}">${i.txt}</div>
    </${i.k ? "button" : "div"}>`).join("")}</div>`;
}

/** Cápsulas verticais (infográfico de composição). itens: [{rot, v, txt, cor, destaque, valor, delta, deltaCls}] */
export function capsulas(itens) {
  const m = Math.max(...itens.map((i) => i.v), 1);
  return `<div class="capsulas">${itens.map((i) => `
    <div class="cap ${i.destaque ? "destaque" : ""}">
      <div class="cap-txt num">${i.txt}</div>
      <div class="cap-trilho"><i style="height:${Math.max(6, (i.v / m) * 100)}%;background:${i.cor}"></i></div>
      <div class="cap-rot">${esc(i.rot)}</div>
      ${i.valor ? `<div class="cap-v num">${i.valor}</div>` : ""}
      ${i.delta ? `<div class="cap-d num ${i.deltaCls || ""}">${i.delta}</div>` : ""}
    </div>`).join("")}</div>`;
}

/** Linha de ação: título, texto curto, impacto em R$ e um botão que leva à tela onde se age. */
export const acaoLinha = (a) => `<div class="acao-linha">
  <div><h3>${esc(a.titulo)}</h3>${a.texto ? `<p>${esc(a.texto)}</p>` : ""}${a.impacto ? `<div class="impacto num">${a.impacto} <span>${esc(a.impactoRot || "")}</span></div>` : ""}</div>
  ${a.botao ? `<button class="btn-acao-sec" data-ir="${esc(a.ir)}" data-sub="${esc(a.sub || "")}">${esc(a.botao)}</button>` : ""}
</div>`;

/** Sobe e desce: chips de variação. itens: [{rot, pct, abs, bom}] (bom = true quando a variação é favorável). */
export const sobeDesce = (itens, fmtAbs) => `<div class="sobe-desce">${itens.map((i) => `
  <div class="sd ${i.bom ? "pos" : "neg"}">
    <div class="sd-rot">${esc(i.rot)}</div>
    <div class="sd-pct num">${i.pct >= 0 ? "↗" : "↘"} ${i.pct >= 0 ? "+" : "−"}${Math.abs(Math.round(i.pct))}%</div>
    <div class="sd-abs num">${fmtAbs(i.abs)}</div>
  </div>`).join("")}</div>`;

/** Grade de métricas (número + rótulo + explicação). itens: [{v, rot, d, cls}] */
export const metricas = (itens) => `<div class="metricas">${itens.map((i) => `
  <div class="met"><div class="met-v num ${i.cls || ""}">${i.v}</div><div class="met-rot">${esc(i.rot)}</div>${i.d ? `<div class="met-d">${i.d}</div>` : ""}</div>`).join("")}</div>`;

/** Brief 2x2 no tile escuro: o que fazer, por quê, objetivo, próximo passo. */
export const brief = (b) => `<div class="brief">
  <div class="br"><span>O que fazer</span><p>${b.fazer}</p></div>
  <div class="br"><span>Por quê</span><p>${b.porque}</p></div>
  <div class="br"><span>Objetivo</span><p>${b.objetivo}</p></div>
  <div class="br prox"><span>Próximo passo</span><p>${b.proximo}</p></div>
</div>`;

/** Callout com borda lateral (o que muda / o que fazer). tipo: tint | warn | bom */
export const callout = (titulo, texto, tipo = "tint") => `<div class="callout ${tipo}"><b>${esc(titulo)}</b> ${texto}</div>`;

/** Faixa da semana (7 dias a partir de hoje) com marcos. marcos: [{dt: Date, t}] */
export function semana(hoje, marcos) {
  const dias = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const base = new Date(hoje.toDateString());
  return `<div class="semana">${Array.from({ length: 7 }, (_, k) => {
    const d = new Date(base); d.setDate(base.getDate() + k);
    const ms = marcos.filter((m) => m.dt.toDateString() === d.toDateString());
    return `<div class="dia ${k === 0 ? "hoje" : ""} ${ms.length ? "tem" : ""}" title="${esc(ms.map((m) => m.t).join(" · "))}">
      <span>${dias[d.getDay()]}</span><b class="num">${d.getDate()}</b><i></i></div>`;
  }).join("")}</div>`;
}

/** Linha do tempo (histórico). itens: [{quando, t, d}] */
export const timeline = (itens) => `<ol class="timeline">${itens.map((i) => `
  <li><b>${esc(i.t)}</b>${i.d ? `<span>${esc(i.d)}</span>` : ""}<time>${esc(i.quando)}</time></li>`).join("")}</ol>`;

/** Linha de alerta com ação "Ver". */
export const alerta = (a) => `<div class="cel alerta">
  <span class="ponto-alerta ${a.nivel || "warn"}"></span>
  <div class="principal"><div class="t">${a.t}</div>${a.d ? `<div class="d">${a.d}</div>` : ""}</div>
  <button class="btn-ver" data-ir="${esc(a.ir)}" data-sub="${esc(a.sub || "")}">Ver</button>
</div>`;

export { ICONE };
