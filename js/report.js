// Leitor de report: o mesmo report que chegava por e-mail (HTML do Cowork no Drive), quebrado em seções
// navegáveis e vestido com o estilo do app. O conteúdo é o do Cowork, sem reescrita; o app só limpa
// (sem script, sem estilo próprio do arquivo, sem eventos) e traduz cores para os tokens do tema.
import { $, $$, esc, CFG, DEMO, estado, ler, gravar, mesLongo, mesCurto, abrirSheet, baixarArquivo } from "./core.js";
import { enriquecerSecao } from "./reportviz.js";

// ---------- Lista de reports na nuvem ----------
/** Um report por mês: entre cópias do mesmo mês, o criado por último (vale nas duas convenções do Cowork:
 *  arquivar o antigo com sufixo, ou gravar o novo com sufixo). "superado" nunca entra. */
export function reportsDe(face) {
  const rc = CFG.reports?.[face]; if (!rc) return [];
  const re = new RegExp(rc.padrao, "i");
  const fontes = DEMO ? (estado.reportsDemo?.[face] || []) : (estado.inventario || []).filter((f) => rc.pastas.some((p) => f.parents?.includes(p)));
  const porMes = {};
  for (const f of fontes) {
    const m = f.name.match(re); if (!m || /superad/i.test(f.name)) continue;
    const mes = m[1], k = String(f.createdTime || f.modifiedTime || "");
    if (!porMes[mes] || k > porMes[mes].k) porMes[mes] = { ...f, mes, k };
  }
  return Object.values(porMes).sort((a, b) => b.mes.localeCompare(a.mes));
}

export async function carregarListaDemo() {
  if (!DEMO || estado.reportsDemo) return;
  try {
    const nomes = await (await fetch(CFG.demo.reports + "index.json", { cache: "no-store" })).json();
    estado.reportsDemo = {};
    for (const face of Object.keys(CFG.reports)) estado.reportsDemo[face] = nomes.map((n, i) => ({ id: n, name: n, createdTime: String(i).padStart(3, "0"), modifiedTime: "demo" }));
  } catch { estado.reportsDemo = {}; }
}

const cacheHtml = new Map();
async function baixarHtml(r) {
  const k = `${r.id}@${r.modifiedTime}`;
  if (cacheHtml.has(k)) return cacheHtml.get(k);
  const salvo = ler("report:" + r.id);
  let txt = salvo?.k === k ? salvo.html : null;
  if (!txt) {
    txt = DEMO ? await (await fetch(CFG.demo.reports + encodeURIComponent(r.name))).text() : await baixarArquivo(r.id);
    gravar("report:" + r.id, { k, html: txt });   // leitura offline do último report aberto
  }
  cacheHtml.set(k, txt);
  return txt;
}

// ---------- Limpeza e tradução de estilo ----------
const REMOVER = "script,style,link,meta,title,iframe,object,embed,form,input,button,select,textarea,noscript,base";

/** Cor CSS -> papel do tema (bom, ruim, warn, tint, roxo, sec, ink, fundo). */
function papelDaCor(v) {
  v = String(v || "").trim().toLowerCase();
  const vars = { "--good": "bom", "--crit": "ruim", "--warn": "warn", "--amb": "warn", "--mut": "sec", "--ink2": "sec", "--ink": "ink", "--s1": "tint", "--s2": "laranja", "--s3": "bom", "--s4": "warn", "--s7": "roxo" };
  const mv = v.match(/var\((--[\w-]+)/); if (mv) return vars[mv[1]] || null;
  let r, g, b;
  let m = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})\b/);
  if (m) { let h = m[1]; if (h.length === 3) h = [...h].map((c) => c + c).join(""); [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
  else if ((m = v.match(/rgba?\(([^)]+)\)/))) [r, g, b] = m[1].split(",").map((x) => parseFloat(x));
  else if (v === "white") [r, g, b] = [255, 255, 255];
  else if (v === "black") [r, g, b] = [0, 0, 0];
  else if (v === "red") return "ruim"; else if (v === "green") return "bom";
  else return null;
  [r, g, b] = [r / 255, g / 255, b / 255];
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (s < 0.18 || d < 0.08) return l < 0.3 ? "ink" : l > 0.88 ? "fundo" : "sec";
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 18 || h >= 335) return "ruim";
  if (h < 32) return "laranja";
  if (h < 62) return "warn";
  if (h < 175) return "bom";
  if (h < 255) return "tint";
  return "roxo";
}
const COR_TOKEN = { bom: "var(--bom)", ruim: "var(--ruim)", warn: "var(--alerta)", tint: "var(--tint)", roxo: "var(--purple)", laranja: "var(--orange)", sec: "var(--label-3)", ink: "var(--label)", fundo: "var(--fill-3)" };

function estilos(st) {
  const o = {};
  String(st || "").split(";").forEach((p) => { const i = p.indexOf(":"); if (i > 0) o[p.slice(0, i).trim().toLowerCase()] = p.slice(i + 1).trim(); });
  return o;
}

/** Limpa um elemento (recursivo) e traduz estilo inline em classes do app. */
function limpar(raiz) {
  raiz.querySelectorAll(REMOVER).forEach((n) => n.remove());
  // <font color> vira <span style="color"> ANTES da varredura (de dentro para fora): trocado no meio do laço,
  // o span novo ficava fora da lista e mantinha a cor fixa do e-mail (azul escuro ilegível no tema escuro).
  [...raiz.querySelectorAll("font")].reverse().forEach((f) => {
    const sp = f.ownerDocument.createElement("span"), c = f.getAttribute("color");
    sp.innerHTML = f.innerHTML;
    const st = (c ? `color:${c};` : "") + (f.getAttribute("style") || "");
    if (st) sp.setAttribute("style", st);
    f.replaceWith(sp);
  });
  const todos = [raiz, ...raiz.querySelectorAll("*")];
  for (const el of todos) {
    const svg = el.namespaceURI === "http://www.w3.org/2000/svg";
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase();
      if (n.startsWith("on") || n === "srcdoc" || n === "id" || n === "contenteditable") el.removeAttribute(a.name);
      else if ((n === "href" || n === "src" || n === "xlink:href") && !/^(https?:|#)/i.test(a.value.trim())) el.removeAttribute(a.name);
    }
    if (el.tagName === "A") {
      el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener noreferrer");
      // Link cujo texto é a própria URL vira um rótulo curto (no celular a URL inteira quebra o layout).
      const h = el.getAttribute("href") || "";
      if (/^https?:/i.test(el.textContent.trim())) el.textContent = /drive\.google\.com\/drive\/folders/.test(h) ? "Abrir a pasta no Drive" : /docs\.google\.com\/document/.test(h) ? "Abrir o documento" : /docs\.google\.com\/spreadsheets/.test(h) ? "Abrir a planilha" : /drive\.google\.com\/file/.test(h) ? "Abrir o arquivo" : (h.match(/^https?:\/\/([^/]+)/i)?.[1] || "Abrir o link").replace(/^www\./, "");
    }
    if (el.tagName === "IMG" && !/^https:/i.test(el.getAttribute("src") || "")) { el.remove(); continue; }
    if (svg) {
      // SVG fica como veio (cores por variável, remapeadas no CSS); texto branco fixo vira cor do tema.
      const st = el.getAttribute("style"); if (st) el.setAttribute("style", st.replace(/fill:\s*#fff(fff)?\b/gi, "fill:var(--bg)"));
      continue;
    }
    const cl = el.getAttribute("class");
    if (cl) el.setAttribute("class", cl.split(/\s+/).filter(Boolean).map((c) => "r-" + c).join(" "));
    // atributos de layout de e-mail
    ["bgcolor", "color"].forEach((attr) => { const v = el.getAttribute(attr); if (v) { el.removeAttribute(attr); el.setAttribute("style", `${attr === "bgcolor" ? "background" : "color"}:${v};` + (el.getAttribute("style") || "")); } });
    const st = estilos(el.getAttribute("style"));
    el.removeAttribute("style");
    ["width", "height", "cellpadding", "cellspacing", "border"].forEach((a) => { if (el.tagName !== "TD" || a !== "width") el.removeAttribute(a); });
    const keep = [];
    const temTexto = el.textContent.trim().length > 0;
    if (st.color) { const p = papelDaCor(st.color); if (p && p !== "ink" && p !== "fundo") el.classList.add("rc-" + p); }
    const fundo = st.background || st["background-color"];
    const borda = st["border-left"] && st["border-left"].match(/(#[0-9a-f]{3,6}|rgba?\([^)]+\)|var\([^)]+\))/i)?.[1];
    if (fundo || borda) {
      const pf = papelDaCor(fundo), pb = papelDaCor(borda);
      if (!temTexto && pf && pf !== "fundo") keep.push(`background:${COR_TOKEN[pf]}`);     // barra ou marcador de cor
      else if (borda || (pf && pf !== "fundo")) el.classList.add("rcx", "rcx-" + (pb && pb !== "ink" && pb !== "sec" ? pb : pf && pf !== "fundo" && pf !== "ink" ? pf : "neutro"));
      else if (pf === "fundo" && temTexto && (st["border-radius"] || st.padding)) el.classList.add("rcx", "rcx-neutro");
    }
    if (st.width && /%$|px$/.test(st.width) && (!temTexto || el.classList.contains("r-bar"))) keep.push(`width:${st.width}`);
    if (st["font-weight"] && +st["font-weight"] >= 600 && temTexto) el.classList.add("rc-forte");
    if (/uppercase/.test(st["text-transform"] || "")) el.classList.add("rc-eyebrow");
    if (st["text-align"] === "right") el.setAttribute("align", "right");
    if (keep.length) el.setAttribute("style", keep.join(";"));
  }
  // Tabela de uma célula só é caixa de layout de e-mail: vira bloco.
  raiz.querySelectorAll("table").forEach((t) => {
    const cels = t.querySelectorAll(":scope > tbody > tr > td, :scope > tr > td");
    if (t.querySelectorAll(":scope > tbody > tr, :scope > tr").length === 1 && cels.length === 1) {
      const d = t.ownerDocument.createElement("div");
      d.className = [t.className, cels[0].className].filter(Boolean).join(" ") || "rcx rcx-neutro";
      if (!/rcx/.test(d.className)) d.classList.add("rcx", "rcx-neutro");
      d.innerHTML = cels[0].innerHTML; t.replaceWith(d);
    }
  });
  // Tabelas de dados rolam na horizontal dentro do card, nunca a página.
  raiz.querySelectorAll("table").forEach((t) => {
    if (t.parentElement?.classList.contains("rtab") || t.parentElement?.closest("table")) return;
    const w = t.ownerDocument.createElement("div"); w.className = "rtab"; t.replaceWith(w); w.appendChild(t);
  });
  // Coluna de texto longo (média acima de ~28 caracteres em alguma célula) quebra linha com largura mínima; as
  // curtas e os números ficam inteiros. Sem isso a tabela ia a 3.000 px no celular, com frases numa linha só.
  raiz.querySelectorAll(".rtab > table").forEach((t) => {
    const linhas = [...t.rows], maior = [];
    linhas.forEach((r) => { let j = 0; for (const c of r.cells) { if (c.colSpan === 1) maior[j] = Math.max(maior[j] || 0, c.textContent.trim().length); j += c.colSpan; } });
    linhas.forEach((r) => { let j = 0; for (const c of r.cells) { if (c.colSpan === 1 && maior[j] > 28 && c.tagName === "TD") c.classList.add("r-txt"); j += c.colSpan; } });
  });
  // Gráfico largo não encolhe até virar ilegível no celular: abaixo de ~72% da largura original, rola de lado.
  raiz.querySelectorAll("svg").forEach((s) => {
    const vw = +(s.getAttribute("viewBox") || "").split(/[\s,]+/)[2];
    if (vw > 400 && !s.parentElement?.closest("svg")) s.setAttribute("style", `width:100%;height:auto;min-width:${Math.round(vw * 0.72)}px`);
  });
  raiz.querySelectorAll("svg").forEach((s) => { if (!s.parentElement?.classList.contains("rsvg")) { const w = s.ownerDocument.createElement("div"); w.className = "rsvg"; s.replaceWith(w); w.appendChild(s); } });
}

/** Ancestral comum mais profundo de todos os h2. */
function raizDasSecoes(doc) {
  const h2 = [...doc.body.querySelectorAll("h2")];
  if (!h2.length) return { raiz: doc.body, h2 };
  let r = h2[0].parentElement;
  while (r && !h2.every((h) => r.contains(h))) r = r.parentElement;
  return { raiz: r || doc.body, h2 };
}

function tituloSecao(txt) {
  const t = txt.replace(/\s+/g, " ").trim();
  const m = t.match(/^(?:bloco\s+)?(\d+)\s*[·.\-–—:)]?\s*(.*)$/i);
  const num = m ? m[1] : null;
  const resto = (m ? m[2] : t).replace(/^[·.\-–—:\s]+/, "");
  const curto = resto.split(/\s[·:–—]\s|:\s/)[0].trim();
  return { num, titulo: resto, curto: curto.length > 34 ? curto.slice(0, 32).trim() + "…" : curto };
}

/** HTML do Cowork -> { capa, titulo, kicker, sub, secoes: [{num, titulo, curto, html}] } */
export function partirReport(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll(REMOVER).forEach((n) => n.remove());
  const { raiz, h2 } = raizDasSecoes(doc);
  const secoes = []; const capa = doc.createElement("div");
  let atual = null;
  const nova = (h, corpo = []) => {
    const s = { ...tituloSecao(h.textContent), el: doc.createElement("div") };
    corpo.forEach((n) => s.el.appendChild(n)); secoes.push(s); return s;
  };
  if (!h2.length) { capa.append(...[...raiz.childNodes]); }
  else {
    for (const filho of [...raiz.childNodes]) {
      if (filho.nodeType === 1 && filho.tagName === "H2") { atual = nova(filho); continue; }
      if (filho.nodeType === 1 && filho.querySelector?.("h2")) {
        const hs = [...filho.querySelectorAll("h2")];
        if (hs.length === 1) { const h = hs[0]; h.remove(); atual = nova(h, [...filho.childNodes]); continue; }
      }
      if (filho.nodeType === 1 && filho.tagName === "FOOTER") { atual = nova({ textContent: "Fontes e auditoria" }, [...filho.childNodes]); continue; }
      (atual ? atual.el : capa).appendChild(filho);
    }
  }
  // Capa: kicker, título (h1) e o resto do preâmbulo.
  const h1 = capa.querySelector("h1") || doc.querySelector("h1");
  const titulo = h1 ? h1.textContent.replace(/\s+/g, " ").trim() : "";
  const kickerEl = capa.querySelector(".kicker") || [...capa.querySelectorAll("div,p")].find((d) => /uppercase/i.test(d.getAttribute("style") || "") && d.textContent.trim().length < 200);
  const kicker = kickerEl ? kickerEl.textContent.replace(/\s+/g, " ").trim() : "";
  kickerEl?.remove(); h1?.remove();
  limpar(capa);
  secoes.forEach((s) => { limpar(s.el); s.html = s.el.innerHTML; delete s.el; });
  return { titulo, kicker, capa: capa.innerHTML.trim(), secoes: secoes.filter((s) => s.html.replace(/<[^>]+>/g, "").trim() || /<svg/i.test(s.html)) };
}

// ---------- Tela ----------
const lidos = () => ler("reports:lidos") || {};
export const reportLido = (r) => !!r && !!lidos()[r.id];
function marcarLido(r) { const l = lidos(); if (!l[r.id]) { l[r.id] = Date.now(); gravar("reports:lidos", l); } }

const sel = {};   // por face: { mes, secao }

/**
 * Report de uma face. opts.extra: seções nativas do app acrescentadas no fim ({curto, titulo, render(el)}).
 * opts.semReport(el): o que mostrar quando não há report no Drive (as telas do app).
 */
export async function renderReport(el, face, { titulo, sub, irSub, extra = [], semReport, topo = null }) {
  await carregarListaDemo();
  const lista = reportsDe(face);
  const s = (sel[face] ||= { mes: null, secao: 0 });
  s.topo = topo;   // v0.10: atalho para o mês que o app já montou e o report ainda não cobre
  if (sub && /^s\d+$/.test(sub)) s.secao = +sub.slice(1);
  if (sub === "execucao") s.mes = null;   // a Execução é do report mais recente
  if (!lista.length) { semReport(el); return; }
  const r = lista.find((x) => x.mes === s.mes) || lista[0];
  s.mes = r.mes;
  el.innerHTML = `<h1 class="large-title">${esc(titulo)}</h1>${s.topo?.html || ""}
    <div class="rpt-meses">${lista.length > 1 ? `<button class="btn-texto" id="rpt-mes">${esc(mesLongo(r.mes))} <span aria-hidden="true">▾</span></button>` : `<span class="large-sub">${esc(mesLongo(r.mes))}</span>`}</div>
    <div class="estado-face" id="rpt-carregando">Abrindo o report…</div>`;
  s.topo?.ligar?.(el);
  let rep;
  const aqui = () => location.hash.slice(1).split("/")[0] === face;   // o usuário pode ter trocado de aba enquanto baixava
  try { rep = partirReport(await baixarHtml(r)); }
  catch (e) { if (aqui()) $("#rpt-carregando", el).innerHTML = `<b>Não consegui abrir o report</b>${esc(e.message)}`; return; }
  if (!aqui()) return;
  marcarLido(r);
  if (r.id === lista[0].id) document.getElementById("novo-" + face)?.setAttribute("hidden", "");   // ponto azul da tab bar
  const secoes = [...rep.secoes.map((x) => ({ ...x, tipo: "html" })), ...extra.map((x) => ({ ...x, tipo: "app" }))];
  if (sub === "execucao") { s.secao = secoes.findIndex((x) => x.tipo === "app" && x.curto === "Execução") + 1; history.replaceState(null, "", `#${face}${s.secao ? "/s" + s.secao : ""}`); }
  if (s.secao > secoes.length) s.secao = 0;
  desenhar(el, face, r, rep, secoes, lista, irSub, titulo, sub);
}

function desenhar(el, face, r, rep, secoes, lista, irSub, titulo, sub) {
  const s = sel[face], i = s.secao;   // 0 = capa
  const nome = (x) => (x.num ? `${x.num} · ` : "") + x.curto;
  const atual = i === 0 ? null : secoes[i - 1];
  const prox = secoes[i] || null, ant = i > 0 ? (i === 1 ? { curto: "Capa" } : secoes[i - 2]) : null;
  el.innerHTML = `<h1 class="large-title">${esc(titulo)}</h1>${s.topo?.html || ""}
    <div class="rpt-meses">${lista.length > 1 ? `<button class="btn-texto" id="rpt-mes">${esc(mesLongo(r.mes))} <span aria-hidden="true">▾</span></button>` : `<span class="large-sub">${esc(mesLongo(r.mes))}</span>`}</div>
    <nav class="chips rpt-nav" aria-label="Seções do report">
      <button data-s="0" aria-selected="${i === 0}">Capa</button>
      ${secoes.map((x, k) => `<button data-s="${k + 1}" aria-selected="${i === k + 1}">${esc(nome(x))}</button>`).join("")}
    </nav>
    <article class="rpt" id="rpt-corpo">
      ${i === 0 ? `
        ${rep.kicker ? `<div class="rpt-kicker">${esc(rep.kicker)}</div>` : ""}
        <h2 class="rpt-h1">${esc(rep.titulo)}</h2>
        <div class="rpt-capa">${rep.capa}</div>
        <h3 class="rpt-sumario-t">Neste report</h3>
        <div class="lista">${secoes.map((x, k) => `<button class="cel" data-s="${k + 1}"><div class="principal"><div class="t">${esc(x.titulo)}</div>${x.tipo === "app" ? `<div class="d">Do app, atualizado sozinho</div>` : ""}</div><div class="direita num" style="color:var(--label-3)">${x.num ?? ""}<svg class="chev" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg></div></button>`).join("")}</div>`
      : `<h2 class="rpt-h2">${atual.num ? `<span class="rpt-num">${esc(atual.num)}</span>` : ""}${esc(atual.titulo)}</h2>
         <div class="rpt-secao" id="rpt-secao">${atual.tipo === "html" ? atual.html : ""}</div>`}
    </article>
    <div class="rpt-pager">
      ${ant ? `<button class="card mini" data-s="${i - 1}"><div class="rotulo">Anterior</div><div class="t">${esc(ant.curto)}</div></button>` : "<span></span>"}
      ${prox ? `<button class="card mini direita" data-s="${i + 1}"><div class="rotulo">Próxima</div><div class="t">${esc(prox.curto)}</div></button>` : ""}
    </div>`;
  if (atual?.tipo === "app") atual.render($("#rpt-secao", el));
  else if (atual) enriquecerSecao($("#rpt-secao", el), face, atual, r.mes);   // gráficos nativos (v0.9)
  // v0.9.7: a seção do report que fala de parcelas leva direto à visão fatura a fatura do app.
  const kFut = secoes.findIndex((x) => x.tipo === "app" && x.curto === "Faturas futuras");
  if (atual?.tipo === "html" && kFut >= 0 && /parcela/i.test(atual.titulo)) $("#rpt-secao", el).insertAdjacentHTML("beforeend",
    `<button class="cel rpt-link" data-s="${kFut + 1}"><div class="principal"><div class="t">Ver fatura a fatura</div><div class="d">Cada parcela em cada fatura futura, compra a compra, e o calendário</div></div><div class="direita"><svg class="chev" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg></div></button>`);
  $$("[data-s]", el).forEach((b) => b.addEventListener("click", () => {
    s.secao = +b.dataset.s;
    history.replaceState(null, "", `#${face}${s.secao ? "/s" + s.secao : ""}`);   // sem redesenhar a aba inteira
    desenhar(el, face, r, rep, secoes, lista, irSub, titulo, sub);
    const nav = $(".rpt-nav", el), ch = $(`.rpt-nav [data-s="${s.secao}"]`, el);
    if (nav && ch) nav.scrollLeft = ch.offsetLeft - 16;
    window.scrollTo({ top: 0 });
  }));
  const ch = $(`.rpt-nav [aria-selected="true"]`, el); if (ch) $(".rpt-nav", el).scrollLeft = ch.offsetLeft - 16;
  s.topo?.ligar?.(el);
  $("#rpt-mes", el)?.addEventListener("click", () => {
    const fechar = abrirSheet("Reports", `<div class="lista">${lista.map((x) => `<button class="cel" data-mes="${x.mes}"><div class="principal"><div class="t">${esc(mesLongo(x.mes))}</div><div class="d">${esc(x.name)}</div></div>${x.mes === r.mes ? `<div class="direita" style="color:var(--tint)">✓</div>` : ""}</button>`).join("")}</div>
      <p class="rodape-secao">Um report por mês: entre revisões do mesmo mês, vale a gravada por último.</p>`, (sh) => {
      $$("[data-mes]", sh).forEach((b) => b.addEventListener("click", async () => {
        fechar(); s.mes = b.dataset.mes; s.secao = 0; history.replaceState(null, "", `#${face}`);
        renderReport(el, face, { titulo, sub, irSub, extra: secoes.filter((x) => x.tipo === "app"), semReport: () => { }, topo: s.topo });
      }));
    });
  });
}

/** Último report da face (para o Agora): { mes, titulo, lido } sem baixar nada além do que já está em cache. */
const titulos = new Map();
export function ultimoReport(face) {
  const r = reportsDe(face)[0]; if (!r) return null;
  const k = `${r.id}@${r.modifiedTime}`;
  if (!titulos.has(k)) {
    const salvo = ler("report:" + r.id);
    let t = null;
    if (salvo?.k === k && salvo.html) { try { t = partirReport(salvo.html).titulo; } catch { /* sem título */ } }
    if (t) titulos.set(k, t);
  }
  return { ...r, titulo: titulos.get(k) || null, lido: reportLido(r) };
}
export { mesCurto };
