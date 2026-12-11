// Modo privado (v0.9.9): o botão de olho troca na tela inteira os valores em dinheiro (R$, US$), os números
// grandes (1.234) e as quantidades de cripto por "•••", para usar o app em público. Vale para telas, reports
// do Cowork, gráficos (texto do SVG) e dicas que aparecem depois. Percentuais e datas continuam visíveis.
// Como funciona: troca o texto dos nós de texto e guarda o original num WeakMap; um MutationObserver mascara
// o que for desenhado depois. Desligar devolve o original de cada nó que ainda está na tela. Nada muda nos
// dados nem nos campos de digitação. A escolha fica no aparelho (como o tema), fora do prefixo dos dados.
const CHAVE = "financas.privado";
export const MASCARA = "•••";
const orig = new WeakMap();   // Text -> { texto, mascara }
let ligado = false, obs = null;
const ouvintes = [];

const RES = [
  // R$ com milhar, centavos ou "mil", com sinal na frente ou não, e US$ (o sinal some junto: ganho ou perda também revela)
  [/(?:[+−-]\s?)?(R\$|US\$|U\$)\s?[+−-]?\s?\d[\d.]*(?:,\d+)?(?:\s?(?:mil|mi|bi|k)\b)?/g, (_, moeda) => `${moeda} ${MASCARA}`],
  // eixo dos gráficos em milhares: 6k · 1,5k
  [/(?<![\d,.])\d+(?:,\d)?k\b/g, MASCARA],
  // 0,0055 BTC · 0,1 ETH
  [/\d[\d.]*(?:,\d+)?(?=\s?(?:BTC|ETH)\b)/g, MASCARA],
  // 1.234 · 98.765 · 1.234,56 (número com milhar, fora de percentual)
  [/(?<![\d,.])\d{1,3}(?:\.\d{3})+(?:,\d+)?(?![\d.,])(?!\s?%)/g, MASCARA],
];
export function mascarar(s) {
  let r = s;
  for (const [re, sub] of RES) r = r.replace(re, sub);
  return r;
}
const pular = (no) => !!no.parentElement?.closest("script, style, textarea, title, [data-sem-mascara]");
// Célula marcada como dinheiro (data-din): qualquer número nela some, mesmo pequeno (183) e sem R$.
const din = (no) => !!no.parentElement?.closest("[data-din]");

function tratar(no) {
  if (pular(no)) return;
  const reg = orig.get(no);
  if (reg && reg.mascara === no.data) return;   // já mascarado e o app não mexeu depois
  const base = no.data, m = din(no) ? base.replace(/\d[\d.,]*/g, MASCARA) : mascarar(base);
  if (m === base) { orig.delete(no); return; }
  orig.set(no, { texto: base, mascara: m });
  no.data = m;   // gera um registro characterData que cai no "return" acima
}
function varrer(raiz) {
  if (raiz.nodeType === 3) return tratar(raiz);
  if (raiz.nodeType !== 1 && raiz.nodeType !== 9 && raiz.nodeType !== 11) return;
  marcarTabelas(raiz);
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) tratar(n);
}
// Tabela com coluna de dinheiro (cabeçalho "R$", "Valor (R$)", "Total"...): as células dela levam data-din, porque
// ali o valor vem sem o símbolo e pequeno ("350"). Coluna de % fica de fora.
const CAB_DIN = /R\$|^\s*(valor|total|custo|gasto|saldo|m[eé]dia|meta|teto)\b/i;
function marcarTabelas(raiz) {
  const tabs = raiz.nodeType === 1 && raiz.matches("table") ? [raiz] : [...(raiz.querySelectorAll?.("table") || [])];
  for (const t of tabs) {
    const cab = t.querySelector("thead tr") || t.querySelector("tr");
    if (!cab) continue;
    const cols = [];
    let i = 0;
    for (const c of cab.children) { const txt = c.textContent || ""; if (CAB_DIN.test(txt) && !/%/.test(txt)) cols.push(i); i += c.colSpan || 1; }
    if (!cols.length) continue;
    for (const tr of t.querySelectorAll("tr")) {
      if (tr === cab) continue;
      let k = 0;
      for (const c of tr.children) { if (cols.includes(k) && c.tagName === "TD") c.setAttribute("data-din", ""); k += c.colSpan || 1; }
    }
  }
}
function restaurar() {
  const w = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const reg = orig.get(n);
    if (reg && reg.mascara === n.data) n.data = reg.texto;
    orig.delete(n);
  }
}

/** Texto como o app escreveu, mesmo com o modo privado ligado (para código que lê números da tela). */
export function textoReal(el) {
  if (el.nodeType === 3) { const r = orig.get(el); return r && r.mascara === el.data ? r.texto : el.data; }
  let s = "";
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) s += textoReal(n);
  return s;
}

export const privado = () => ligado;
export function aoMudarPrivado(fn) { ouvintes.push(fn); }
export function definirPrivado(v) {
  v = !!v;
  if (v === ligado) return;
  ligado = v;
  try { v ? localStorage.setItem(CHAVE, "1") : localStorage.removeItem(CHAVE); } catch { /* sem armazenamento: vale só nesta sessão */ }
  document.documentElement.toggleAttribute("data-privado", v);
  if (v) {
    obs = new MutationObserver((rs) => {
      for (const r of rs) {
        if (r.type === "characterData") tratar(r.target);
        else r.addedNodes.forEach(varrer);
      }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    varrer(document.documentElement);
  } else {
    obs?.disconnect(); obs = null;
    restaurar();
  }
  ouvintes.forEach((fn) => fn(v));
}

// Antes da primeira pintura: o app se desenha depois dos imports, já sob o observador.
let salvo = false;
try { salvo = localStorage.getItem(CHAVE) === "1"; } catch { /* idem */ }
if (salvo) definirPrivado(true);
