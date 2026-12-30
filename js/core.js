// Núcleo: formatação, armazenamento local, login Google, Drive e registro de decisões.
// Sem dependências e sem backend: os dados vão do Drive direto para o aparelho.
import { adaptarEstado } from "./adaptador.js";
import { categorizar, usarTaxonomia } from "./taxonomia.js";

export const CFG = window.FINANCAS_CONFIG;
export const DEMO = new URLSearchParams(location.search).has("demo");
export const FACES = ["cartao", "investimentos"];

// ---------- DOM ----------
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- Formatação (pt-BR) ----------
const nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const ND = "n/d";
export const sinal = (v) => (v > 0 ? "+" : v < 0 ? "−" : "");
/** R$ sem centavos: padrão do app (finance-driven, leitura rápida). */
export const brl = (v) => (v == null ? ND : (v < 0 ? "−" : "") + "R$ " + nf0.format(Math.abs(v)));
export const brlC = (v) => (v == null ? ND : (v < 0 ? "−" : "") + "R$ " + nf2.format(Math.abs(v)));
// Abaixo de R$ 1 mil, "R$ 0,2 mil" lê pior que "R$ 200": vira reais inteiros.
export const brlK = (v) => (v == null ? ND : (v < 0 ? "−" : "") + "R$ " + (Math.abs(v) < 950 ? nf0.format(Math.round(Math.abs(v))) : nf1.format(Math.abs(v) / 1000).replace(/,0$/, "") + " mil"));
/** Valor de meta em mil sem arredondar a casa que importa: 10000 → "R$ 10 mil", 9750 → "R$ 9,75 mil". */
export const brlMil = (v) => (v == null ? ND : v % 1000 === 0 || Math.abs(v) < 950 ? brlK(v) : `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mil`);
export const brlD = (v) => (v == null ? ND : sinal(v) + "R$ " + nf0.format(Math.abs(v)));
export const pct = (v, casas = 2) => (v == null ? ND : sinal(v) + (casas === 1 ? nf1 : casas === 0 ? nf0 : nf2).format(Math.abs(v)) + "%");
export const pctAbs = (v, casas = 0) => (v == null ? ND : (casas === 1 ? nf1 : casas === 2 ? nf2 : nf0).format(v) + "%");
export const pp = (v) => (v == null ? ND : sinal(v) + nf2.format(Math.abs(v)) + " p.p.");
export const n1 = (v) => nf1.format(v);
/** Classe de cor para retorno: subir é bom. */
export const cls = (v) => (v == null || v === 0 ? "" : v > 0 ? "pos" : "neg");
/** Classe de cor para gasto: subir é ruim. */
export const clsGasto = (v) => (v == null || v === 0 ? "" : v > 0 ? "neg" : "pos");

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const mesCurto = (am) => { const [a, m] = am.split("-"); return `${MESES[+m - 1]}/${a.slice(2)}`; };
export const mesLongo = (am) => { const [a, m] = am.split("-"); return `${MESES_LONGOS[+m - 1]} de ${a}`; };
export const mesNome = (am) => MESES[+am.split("-")[1] - 1];
export const somaMeses = (am, n) => { const [a, m] = am.split("-").map(Number); const t = a * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
export const difMeses = (a, b) => { const [y1, m1] = a.split("-").map(Number), [y2, m2] = b.split("-").map(Number); return (y2 - y1) * 12 + (m2 - m1); };
export const hojeAm = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
/** Data de calendário ("2027-11-28" ou "2027-11-28T00:00:00Z") sem deslocar o dia pelo fuso: 28/11/2027. */
export const dataDia = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
export const dataCurta = (iso) => iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

// ---------- Ícones (traço único, estilo SF Symbols) ----------
export const ICONE = {
  cartao: '<svg viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h3"/></svg>',
  invest: '<svg viewBox="0 0 24 24"><path d="M4 17l5-5 4 3 7-8"/><path d="M15 7h5v5"/></svg>',
  resumo: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>',
  decisao: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.2l2.4 2.4 4.8-5"/></svg>',
  nuvem: '<svg viewBox="0 0 24 24"><path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.1 4.75 4.75 0 0 0 7 18.5z"/><path d="M12 15.5v-5M9.8 12.6 12 10.4l2.2 2.2"/></svg>',
  atualizar: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/></svg>',
  ajustes: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="8" cy="12" r=".6" fill="currentColor"/><circle cx="12" cy="12" r=".6" fill="currentColor"/><circle cx="16" cy="12" r=".6" fill="currentColor"/></svg>',
  explorar: '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 20 20"/><path d="M7.5 12.5v-2M10.5 12.5v-4M13.5 12.5v-3"/></svg>',
  estrategia: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8" fill="currentColor"/></svg>',
  tarefas: '<svg viewBox="0 0 24 24"><path d="M10 6.5h10M10 12h10M10 17.5h10"/><path d="M3.8 6.6l1.3 1.3 2.3-2.5M3.8 12.1l1.3 1.3 2.3-2.5M3.8 17.6l1.3 1.3 2.3-2.5"/></svg>',
  olho: '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  olhoFechado: '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5c2 0 3.7.7 5.1 1.7M21.5 12S18 18.5 12 18.5c-2 0-3.7-.7-5.1-1.7"/><path d="M9.9 14.1a3 3 0 0 1 4.2-4.2M3.5 20.5l17-17"/></svg>',
  lua: '<svg viewBox="0 0 24 24"><path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1z"/></svg>',
  sol: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.8"/><path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5L7 7M17 17l1.5 1.5M5.5 18.5L7 17M17 7l1.5-1.5"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg>',
  fechar: '<svg viewBox="0 0 12 12"><path d="M1 1l10 10M11 1L1 11"/></svg>',
};

// ---------- Armazenamento local ----------
const PREFIXO = "fin:";
export const ler = (k) => { try { const v = localStorage.getItem(PREFIXO + k); return v ? JSON.parse(v) : null; } catch { return null; } };
export const gravar = (k, v) => { try { localStorage.setItem(PREFIXO + k, JSON.stringify(v)); } catch { /* cota cheia ou modo privado */ } };
export function limparTudo() {
  try { Object.keys(localStorage).filter((k) => k.startsWith(PREFIXO)).forEach((k) => localStorage.removeItem(k)); } catch { }
}

// ---------- Estado ----------
// faces[f] = { edicao (do report do Cowork), app (montada pelo app dos dados brutos, v0.10), serie, erro, sync }; registro[f] = { "AAAA-MM": { id: {valor, nota, em} } }
export const estado = {
  faces: Object.fromEntries(FACES.map((f) => [f, { edicao: ler(`${f}:edicao`), app: ler(`${f}:app`), serie: ler(`${f}:serie`), erro: null, sync: ler(`${f}:sync`) }])),
  registro: Object.fromEntries(FACES.map((f) => [f, ler(`${f}:registro`) || {}])),
  inventario: ler("inventario"),            // arquivos das pastas de entrada e de relatórios (aba Dados)
  historicoCartao: ler("historicoCartao"),  // AAAA-MM -> resumo de cada fatura lida da nuvem
  pluggy: ler("pluggy"),                    // _sync_pluggy.json: última sincronização do Open Finance
  config: { metas: ler("config:metas"), premissas: ler("config:premissas"), cripto: ler("config:cripto") },   // metas_cartao.json, premissas.json, cripto_carteira.json
  token: null, tokenExp: 0,
};
export const temDados = () => FACES.some((f) => edicaoDe(f));
/** v0.10: edição em uso para os NÚMEROS de uma face. A do app (montada da fatura ou do Excel da B3, sem esperar o
 *  report) quando é de um mês mais novo que a do report; senão a do report. Decisões e registro continuam na do report. */
export function edicaoDe(f) {
  const st = estado.faces[f];
  return st.app && (!st.edicao || st.app.edicao > st.edicao.edicao) ? st.app : st.edicao;
}

// Eventos simples entre módulos
const ouvintes = {};
export const on = (ev, fn) => (ouvintes[ev] ||= []).push(fn);
export const emit = (ev, d) => (ouvintes[ev] || []).forEach((fn) => fn(d));

// ---------- Google Identity Services (token model) ----------
function carregarGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((ok, falha) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = ok; s.onerror = () => falha(new Error("Sem conexão com o Google."));
    document.head.appendChild(s);
  });
}
let pedindoToken = null;
export const SESSAO_VENCIDA = "Sessão do Google vencida. Toque em Atualizar.";
export const temToken = () => !!estado.token && Date.now() < estado.tokenExp - 60000;
function obterToken() {
  if (temToken()) return Promise.resolve(estado.token);
  // A janela do Google só abre com um toque seu. Fora de um toque (telas carregando dados sozinhas),
  // avisa em vez de tentar: tentativas bloqueadas viravam erro em série.
  if (!pedindoToken && navigator.userActivation && !navigator.userActivation.isActive) {
    return Promise.reject(Object.assign(new Error(SESSAO_VENCIDA), { sessao: true }));
  }
  // Janela recusada ou bloqueada agora há pouco: não reabre para cada arquivo (antes: uma tentativa por mês da B3).
  if (!pedindoToken && ultimaFalha && Date.now() - ultimaFalha.em < 15000) return Promise.reject(ultimaFalha.erro);
  return (pedindoToken ||= pedirToken()
    .then((t) => { ultimaFalha = null; return t; })
    .catch((e) => { const erro = Object.assign(e, { sessao: true }); ultimaFalha = { em: Date.now(), erro }; throw erro; })
    .finally(() => { pedindoToken = null; }));
}
let ultimaFalha = null;
// O Google explica em inglês por que o acesso não saiu; na tela vai o motivo em português e o próximo passo.
const SEM_ACESSO = {
  access_denied: "Falta a permissão do Google Drive. Toque em Atualizar e aceite o acesso.",
  popup_closed: "Login cancelado. Toque em Atualizar para tentar de novo.",
  popup_failed_to_open: "O navegador bloqueou a janela do Google. Toque em Atualizar.",
};
const semAcesso = (motivo) => new Error(SEM_ACESSO[motivo] || `O Google não liberou o acesso (${motivo || "sem motivo"}). Toque em Atualizar.`);
async function pedirToken() {
  if (!CFG.GOOGLE_CLIENT_ID || CFG.GOOGLE_CLIENT_ID.startsWith("COLE_AQUI")) throw new Error("Client ID do Google não configurado em config.js.");
  await carregarGis();
  return new Promise((ok, falha) => {
    const cliente = google.accounts.oauth2.initTokenClient({
      client_id: CFG.GOOGLE_CLIENT_ID, scope: CFG.SCOPES,
      callback: (r) => {
        if (r.error) return falha(semAcesso(r.error));
        estado.token = r.access_token; estado.tokenExp = Date.now() + (r.expires_in || 3600) * 1000; ok(estado.token);
      },
      error_callback: (e) => falha(semAcesso(e?.type)),
    });
    cliente.requestAccessToken({ prompt: ler("logado") ? "" : "consent" });
  });
}
export function sair() {
  if (estado.token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(estado.token, () => { });
  estado.token = null;
  limparTudo();
  location.reload();
}

// ---------- Drive ----------
async function drive(url, opts = {}) {
  const token = await obterToken();
  const r = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) } });
  const erro = (msg) => Object.assign(new Error(msg), { status: r.status });
  if (r.status === 401) { estado.token = null; throw Object.assign(erro(SESSAO_VENCIDA), { sessao: true }); }
  if (r.status === 403) throw erro("Sem permissão no Drive. Saia e entre de novo para conceder o acesso.");
  if (!r.ok) throw erro(`Drive respondeu ${r.status}.`);
  return r;
}
const CAMPOS = "nextPageToken,files(id,name,modifiedTime,createdTime,size,mimeType,parents)";
/** Lista com paginação (pastas com histórico longo passam de 100 arquivos). */
async function listar(q, orderBy = "name desc") {
  const out = []; let pageToken = "";
  do {
    const p = new URLSearchParams({ q, orderBy, pageSize: "200", fields: CAMPOS, spaces: "drive" });
    if (pageToken) p.set("pageToken", pageToken);
    const j = await (await drive(`https://www.googleapis.com/drive/v3/files?${p}`)).json();
    out.push(...(j.files || [])); pageToken = j.nextPageToken || "";
  } while (pageToken);
  return out;
}
const baixar = async (id) => (await drive(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`)).text();
/** Conteúdo de um arquivo do Drive, como texto ou ArrayBuffer (xlsx). */
export const baixarArquivo = async (id, binario = false) => { const r = await drive(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`); return binario ? r.arrayBuffer() : r.text(); };
const naPasta = (pasta) => `'${pasta}' in parents and trashed = false`;
const emPastas = (ids) => `(${ids.map((i) => `'${i}' in parents`).join(" or ")}) and trashed = false`;
const configurada = (fc) => fc?.pasta && !fc.pasta.startsWith("COLE_AQUI");

/**
 * Escolhe a edição: maior AAAA-MM do nome. No mesmo mês, segue a convenção do Cowork: o nome SEM sufixo
 * é a versão vigente e "_rN" é revisão arquivada; sem o nome base, vale o maior N; empate, o modificado por último.
 * (Data de modificação sozinha falha: em nov/26 o "_r3" arquivado foi tocado depois da revisão 4 vigente.)
 */
export function escolherEdicao(arquivos, padrao) {
  const re = new RegExp(padrao);
  // "_revN" (contrato antigo do app) = revisão MAIS NOVA que o nome base; "_rN" (Cowork) = revisão ARQUIVADA.
  const rev = (m) => {
    if (!m[3]) return m[1] === "app" ? 1 : Infinity;
    const n = +m[3].replace(/\D/g, "");
    return m[3].startsWith("_rev") ? n : n - 1e6;   // arquivadas ficam abaixo da vigente; entre elas, maior N é a mais nova
  };
  return arquivos.map((f) => ({ f, m: f.name.match(re) })).filter((x) => x.m)
    .sort((a, b) => b.m[2].localeCompare(a.m[2]) || rev(b.m) - rev(a.m) || String(b.f.modifiedTime).localeCompare(String(a.f.modifiedTime)))[0]?.f || null;
}
/** Entre as edições do mesmo mês já lidas ([{f, json}]): maior "revisao" interna; empate, a preferida pelo nome; depois a modificada por último. */
export function escolherPorRevisao(lidos, prefId) {
  const ordemNome = (f) => (f.id === prefId ? 0 : 1);
  return lidos.filter(Boolean).sort((a, b) => (+b.json.revisao || 0) - (+a.json.revisao || 0) || ordemNome(a.f) - ordemNome(b.f)
    || String(b.f.modifiedTime).localeCompare(String(a.f.modifiedTime)))[0] || null;
}
const prepararEdicao = (json) => (json.schema === 2 ? adaptarEstado(json) : json);

/** Carrega a edição mais recente de uma face e a série, se houver. */
async function carregarFaceDrive(face) {
  const fc = CFG.faces[face];
  if (!configurada(fc)) throw new Error("Pasta do Drive não configurada para esta face (config.js).");
  const arquivos = await listar(naPasta(fc.pasta), "modifiedTime desc");
  const pref = escolherEdicao(arquivos, fc.padrao);
  if (!pref) throw new Error("Nenhuma edição (JSON) na pasta de relatórios.");
  // O nome sozinho não basta: o Cowork já usou "_rN" tanto para arquivada (out/26) quanto para a mais nova (nov/26).
  // Entre os arquivos do mês mais recente, vale o maior campo "revisao" de dentro do JSON; empate, a regra do nome.
  const re = new RegExp(fc.padrao), mes = pref.name.match(re)[2];
  const candidatos = arquivos.filter((f) => f.name.match(re)?.[2] === mes);
  const lidos = await Promise.all(candidatos.map(async (f) => { try { return { f, json: JSON.parse(await baixar(f.id)) }; } catch { return null; } }));
  const ed = escolherPorRevisao(lidos, pref.id);
  if (!ed) throw new Error("Não consegui ler a edição mais recente.");
  const serieArq = fc.serie ? arquivos.find((f) => f.name === fc.serie) : null;   // já em modifiedTime desc
  const txtSerie = serieArq ? await baixar(serieArq.id) : null;
  return { edicao: prepararEdicao(ed.json), serie: txtSerie ? parseCsv(txtSerie) : null, arquivo: ed.f.name };
}
async function carregarFaceDemo(face) {
  const d = CFG.demo[face];
  const [e, s] = await Promise.all([fetch(d.edicao), d.serie ? fetch(d.serie) : null]);
  if (!e.ok) throw new Error("Arquivo de demonstração ausente.");
  return { edicao: prepararEdicao(await e.json()), serie: s ? parseCsv(await s.text()) : null, arquivo: d.edicao.split("/").pop() };
}

// ---------- Inventário das entradas (aba Dados) ----------
/** Lista, uma vez, todas as pastas das fontes e das faces. Fica em cache no aparelho. */
async function carregarInventario() {
  if (DEMO) return (await (await fetch(CFG.demo.inventario)).json()).files;
  const ids = [...new Set([...CFG.fontes.flatMap((f) => f.pastas), ...Object.values(CFG.faces).map((f) => f.pasta), ...Object.values(CFG.reports || {}).flatMap((r) => r.pastas)])];
  const inv = await listar(emPastas(ids), "modifiedTime desc");
  try { await organizarEntradas(inv); } catch { /* sem rede ou sem permissão: tenta de novo na próxima atualização */ }
  return inv;
}

/** Entrada salva em qualquer lugar do Drive (ex.: o .xlsx da B3 baixado direto em "Meu Drive") é achada
 *  pelo nome e movida para a pasta da fonte, onde o app e o Cowork leem. Só arquivos dos últimos 120 dias,
 *  para nunca varrer arquivo antigo guardado de propósito em outro lugar. Mover é reversível. */
async function organizarEntradas(inv) {
  const desde = new Date(Date.now() - 120 * 864e5).toISOString();
  const movidos = [];
  for (const f of CFG.fontes.filter((x) => x.buscaNome)) {
    const re = new RegExp(f.padrao, "i");
    const achados = await listar(`name contains '${f.buscaNome}' and trashed = false and modifiedTime > '${desde}' and mimeType != 'application/vnd.google-apps.folder'`, "modifiedTime desc");
    for (const a of achados) {
      if (!re.test(a.name) || f.pastas.some((p) => a.parents?.includes(p))) continue;
      const q = new URLSearchParams({ addParents: f.pastas[0], removeParents: (a.parents || []).join(","), fields: "id,name,modifiedTime,createdTime,size,mimeType,parents" });
      const novo = await (await drive(`https://www.googleapis.com/drive/v3/files/${a.id}?${q}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{}" })).json();
      inv.unshift(novo); movidos.push(a.name);
    }
  }
  if (movidos.length) emit("status", { txt: `${movidos.length === 1 ? movidos[0] + " foi movido" : movidos.length + " arquivos foram movidos"} para a pasta certa no Drive` });
}

// ---------- Histórico do cartão a partir dos CSVs na nuvem ----------
/** Valor no formato do Nubank: "1.401,95", "- 3,98" (BR) ou "5600.00" (US). Mesma regra do pipeline. */
export function valorNubank(s) {
  let t = String(s ?? "").replace(/\s/g, "");
  const neg = t.startsWith("-"); if (neg) t = t.slice(1);
  const c = t.includes(","), p = t.includes(".");
  if (c && p) t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if (c) t = t.replace(",", ".");
  else if (p) { const [i, f] = [t.slice(0, t.lastIndexOf(".")), t.slice(t.lastIndexOf(".") + 1)]; if (f.length === 3 && /^\d+$/.test(i)) t = i + f; }
  const v = Number(t);
  return Number.isFinite(v) ? (neg ? -v : v) : 0;
}
/** Linhas CSV com aspas ("IOF de ""X""", "1.401,95"). */
function linhasCsv(txt) {
  const out = [];
  for (const l of txt.replace(/^﻿/, "").split(/\r?\n/)) {
    if (!l.trim()) continue;
    const cel = []; let cur = "", q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ",") { cel.push(cur); cur = ""; } else cur += ch;
    }
    cel.push(cur); out.push(cel);
  }
  return out;
}
/** Resumo de uma fatura: total (sem pagamentos), à vista, parcelas novas e antigas, nº de lançamentos. */
export function resumirFatura(txt) {
  const [cab, ...ls] = linhasCsv(txt);
  const ix = (k) => cab.findIndex((c) => c.trim().toLowerCase() === k);
  const iT = ix("title"), iA = ix("amount"), iD = ix("date");
  if (iT < 0 || iA < 0) throw new Error("CSV sem as colunas title e amount.");
  // l = lançamentos [data, título, valor, categoria] para o Explorar (taxonomia do pipeline, mesma do report).
  const r = { total: 0, avista: 0, novas: 0, antigas: 0, n: 0, pagamento: 0, de: null, ate: null, maiores: [], l: [] };
  const todos = [];
  for (const c of ls) {
    const t = (c[iT] || "").trim(); if (!t) continue;
    const v = valorNubank(c[iA]);
    if (/pagamento recebido|pagamento de fatura/i.test(t)) { r.pagamento += v; continue; }
    r.total += v; r.n++;
    const m = t.match(/parcela\s+(\d+)\s*\/\s*(\d+)/i);
    if (m) r[+m[1] === 1 ? "novas" : "antigas"] += v; else r.avista += v;
    if (v > 0) todos.push({ t, v: Math.round(v * 100) / 100, parcela: m ? `${m[1]}/${m[2]}` : null });
    r.l.push([c[iD] || "", t, Math.round(v * 100) / 100, categorizar(t)]);
    const d = c[iD]; if (d) { if (!r.de || d < r.de) r.de = d; if (!r.ate || d > r.ate) r.ate = d; }
  }
  r.maiores = todos.sort((a, b) => b.v - a.v).slice(0, 6);   // explicam o mês na aba Orçamento
  return r;
}
/** Regras de categoria (taxonomia_cartao.json, privado, no Drive). Devolve a versão em uso, que entra na
 *  chave do cache das faturas: regra nova recategoriza tudo sozinho. Sem arquivo, vale a última guardada. */
async function carregarTaxonomia(inv) {
  const salvo = ler("taxonomia");
  let k = salvo?.k || "sem", dados = salvo?.dados || null;
  if (DEMO) {
    try { dados = await (await fetch(CFG.demo.taxonomia)).json(); k = "demo"; } catch { /* demonstração sem regras */ }
  } else {
    const f = inv.filter((x) => x.name === "taxonomia_cartao.json").sort((a, b) => String(b.modifiedTime).localeCompare(String(a.modifiedTime)))[0];
    const kf = f && `${f.id}@${f.modifiedTime}`;
    if (f && kf !== salvo?.k) {
      try { dados = JSON.parse(await baixar(f.id)); k = kf; gravar("taxonomia", { k, dados }); } catch { /* fica a guardada */ }
    }
  }
  return usarTaxonomia(dados) ? k : "sem";
}

/** Fatura do mês ym já fechou e o arquivo foi criado depois do fechamento? O Nubank também exporta faturas futuras
 *  (só as parcelas lançadas até ali); em 12/12/2026 três delas (jan a mar/27) foram parar na pasta das fechadas e o
 *  app passou a mostrar mar/27 como o mês do cartão. v0.10.1. */
export function faturaFechada(ym, f, hoje = new Date()) {
  const dia = String(CFG.ciclo?.cartao?.fechamento ?? 13).padStart(2, "0"), fecha = `${ym}-${dia}`;
  const hj = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
  if (hj < fecha) return false;
  const criado = String(f?.createdTime || f?.modifiedTime || "").slice(0, 10);
  return !criado || criado >= fecha;
}
/** Baixa (com cache por id + data de modificação) e resume todas as faturas da nuvem. */
async function carregarHistoricoCartao(inv) {
  const fonte = CFG.fontes.find((f) => f.id === "nubank"); const re = new RegExp(fonte.padrao, "i");
  // Um arquivo por mês: se houver duas versões do mesmo mês, vale a modificada por último.
  const porMes = {};
  inv.filter((f) => fonte.pastas.some((p) => f.parents?.includes(p)) && re.test(f.name)).forEach((f) => {
    const [, a, m] = f.name.match(re), ym = `${a}-${m}`;
    if (!faturaFechada(ym, f)) return;   // prévia de fatura futura: não é fatura fechada (v0.10.1)
    if (!porMes[ym] || String(f.modifiedTime) > String(porMes[ym].modifiedTime)) porMes[ym] = f;
  });
  const arqs = Object.values(porMes);
  const tx = await carregarTaxonomia(inv);
  const cache = ler("cartao:historico3") || {};
  const out = {};
  await Promise.all(arqs.map(async (f) => {
    const [, a, m] = f.name.match(re); const ym = `${a}-${m}`;
    const chave = `${f.id}@${f.modifiedTime}@${tx}`;
    if (!cache[chave]) {
      const txt = DEMO ? await (await fetch(CFG.demo.csvCartao + f.name)).text() : await baixar(f.id);
      cache[chave] = resumirFatura(txt);
    }
    out[ym] = { ...cache[chave], arquivo: f.name, id: f.id };
  }));
  // poda chaves que não existem mais
  const vivas = new Set(arqs.map((f) => `${f.id}@${f.modifiedTime}@${tx}`));
  Object.keys(cache).forEach((k) => { if (!vivas.has(k)) delete cache[k]; });
  gravar("cartao:historico3", cache);
  try { localStorage.removeItem("fin:cartao:historico2"); } catch { /* chave antiga */ }
  return out;
}

/** Fatura em que cai uma compra feita hoje: do dia do fechamento em diante, a do mês seguinte. */
export function cicloMes(hoje = new Date()) {
  const am = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
  return hoje.getDate() >= CFG.ciclo.cartao.fechamento ? somaMeses(am, 1) : am;
}
/** v0.11: junta a coleta da nuvem (_cartao_aberta.json, Apps Script, de hora em hora) com a do computador
 *  (_sync_pluggy.json, diária). Para a fatura aberta vale a mais recente; saldos e posições só vêm do computador. */
export function fundirColetas(pc, nuvem) {
  if (!nuvem?.em || !Array.isArray(nuvem.aberta)) return pc;
  const nova = !pc?.em || Date.parse(nuvem.em) > Date.parse(pc.em), nub = (e) => /nubank/i.test(e.item || "") && e.tipo !== "dados";
  const base = { ...(pc || {}), em: pc?.em || nuvem.em, pc_em: pc?.em || null, nuvem_em: nuvem.em };
  if (!nova) return base;
  return { ...base, aberta: nuvem.aberta, banco_em: nuvem.banco_em || null, erros: [...(pc?.erros || []).filter((e) => !nub(e)), ...(nuvem.erros || [])] };
}

/** Fatura do Nubank ainda sem CSV no histórico (aberta, ou fechada à espera do CSV), do _sync_pluggy.json, no formato
 *  do histórico ([data, título, valor, categoria], sem o pagamento). A mais recente; null se não houver. v0.9.5. */
export function faturaAberta() {
  const h = estado.historicoCartao || {};
  // v0.11: a do ciclo de hoje. Uma compra já prevista para a fatura seguinte cria um segundo mês aberto, com uma
  // linha só; pegar "a mais nova" mostrava esse mês no lugar do corrente.
  const c = (estado.pluggy?.aberta || []).filter((x) => x?.mes && Array.isArray(x.linhas) && !h[x.mes]?.l?.length).sort((x, y) => x.mes.localeCompare(y.mes));
  const mes = cicloMes(), a = c.find((x) => x.mes === mes) || c.find((x) => !x.fechada) || c.at(-1);
  if (!a) return null;
  const l = a.linhas.filter(([, t]) => !/pagamento recebido|pagamento de fatura/i.test(String(t))).map(([d, t, v]) => [d, t, Math.round((+v || 0) * 100) / 100, categorizar(t)]);
  return { mes: a.mes, l, fechada: !!a.fechada, em: estado.pluggy?.em || null };
}

/** Atualiza inventário e histórico. Falhas aqui não afetam as faces. */
export async function atualizarNuvem() {
  const inv = await carregarInventario();
  estado.inventario = inv; gravar("inventario", inv);
  estado.b3 = null;   // relê na próxima tela que precisar (meses já lidos vêm do cache do aparelho)
  try { estado.historicoCartao = await carregarHistoricoCartao(inv); gravar("historicoCartao", estado.historicoCartao); }
  catch (e) { estado.erroHistorico = e.message; }
  try {
    const f = inv.find((x) => x.name === "_sync_pluggy.json");
    const txt = DEMO ? (f ? await (await fetch(CFG.demo.pluggy)).text() : null) : f ? await baixar(f.id) : null;
    const fn = DEMO ? null : inv.find((x) => x.name === "_cartao_aberta.json");
    let nuvem = null; if (fn) try { nuvem = JSON.parse(await baixar(fn.id)); } catch { /* sem a nuvem, vale a do computador */ }
    estado.pluggy = fundirColetas(txt ? { ...JSON.parse(txt), _modificado: f.modifiedTime } : null, nuvem); gravar("pluggy", estado.pluggy);
  } catch { /* sem sincronização: a conexão aparece como possível */ }
  return inv;
}

// ---------- Envio de arquivos de entrada ----------
const MESES_NOME = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** AAAA-MM a partir do nome do arquivo, segundo a fonte. */
export function mesDoArquivo(fonte, nome) {
  const m = nome.match(new RegExp(fonte.padrao, "i")); if (!m) return null;
  if (fonte.mesPorNome) { const i = MESES_NOME.indexOf(m[2].toLowerCase().replace("ç", "c")); return i < 0 ? null : `${m[1]}-${String(i + 1).padStart(2, "0")}`; }
  const ym = `${m[1]}-${m[2]}`;
  return fonte.mesAnteriorAte && m[3] && +m[3] <= fonte.mesAnteriorAte ? somaMeses(ym, -1) : ym;
}
/** Reconhece a fonte pelo nome; para CSV do Nubank sem o nome padrão, pelo conteúdo. */
export async function identificarArquivo(file) {
  for (const f of CFG.fontes) if (new RegExp(f.padrao, "i").test(file.name)) return { fonte: f, nome: file.name, mes: mesDoArquivo(f, file.name) };
  if (/\.csv$/i.test(file.name)) {
    const txt = await file.text();
    const cab = linhasCsv(txt)[0]?.map((c) => c.trim().toLowerCase()) || [];
    if (["date", "title", "amount"].every((k) => cab.includes(k))) {
      const r = resumirFatura(txt);
      // A fatura do mês M fecha dia 13 de M: o último lançamento cai antes do fechamento (o nome mantém o padrão -15).
      const ym = r.ate ? r.ate.slice(0, 7) : null;
      return { fonte: CFG.fontes.find((f) => f.id === "nubank"), nome: ym ? `Nubank_${ym}-15.csv` : file.name, mes: ym, resumo: r, renomeado: true };
    }
  }
  return { fonte: null, nome: file.name, mes: null };
}
/** Sobe o arquivo para a primeira pasta da fonte; com substituirId, troca o conteúdo do arquivo existente
 *  (o Drive guarda a versão anterior no histórico de revisões, então é reversível). Em demonstração, não envia nada. */
export async function enviarArquivo(fonte, file, nome, substituirId = null) {
  if (DEMO) return { id: "demo", name: nome, demo: true };
  if (substituirId) {
    const r = await drive(`https://www.googleapis.com/upload/drive/v3/files/${substituirId}?uploadType=media&fields=id,name,modifiedTime,parents`, { method: "PATCH", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
    return r.json();
  }
  const meta = { name: nome, parents: [fonte.pastas[0]] };
  const fd = new FormData();
  fd.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
  fd.append("file", file);
  const r = await drive("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,parents", { method: "POST", body: fd });
  return r.json();
}
export function parseCsv(txt) {
  const [cab, ...linhas] = txt.trim().split(/\r?\n/);
  const cols = cab.split(",");
  return linhas.map((l) => {
    const v = l.split(","), o = {};
    cols.forEach((c, i) => { o[c] = c === "mes" ? v[i] : v[i] === "" || v[i] == null ? null : Number(v[i]); });
    return o;
  });
}

/** Atualiza todas as faces de forma independente: uma face com erro não derruba a outra. */
export async function atualizarTudo() {
  ultimaFalha = null;   // toque em Atualizar = nova tentativa de acesso, mesmo logo depois de uma recusa
  const res = await Promise.allSettled(FACES.map((f) => (DEMO ? carregarFaceDemo(f) : carregarFaceDrive(f))));
  const agora = new Date().toISOString();
  res.forEach((r, i) => {
    const f = FACES[i], st = estado.faces[f];
    if (r.status === "fulfilled") {
      st.edicao = r.value.edicao; if (r.value.serie) st.serie = r.value.serie;
      st.erro = null; st.sync = agora; st.arquivo = r.value.arquivo;
      gravar(`${f}:edicao`, st.edicao); gravar(`${f}:serie`, st.serie); gravar(`${f}:sync`, agora);
    } else st.erro = r.reason?.message || String(r.reason);
  });
  // Inventário e histórico em nuvem: em paralelo com o registro; falha aqui não afeta as faces.
  const extras = [atualizarNuvem().catch((e) => { estado.erroInventario = e.message; })];
  if (!DEMO && res.some((r) => r.status === "fulfilled")) {
    gravar("logado", agora);
    extras.push(...FACES.map((f) => sincronizarRegistro(f)), ...Object.keys(CONFIGS).map((k) => sincronizarConfig(k)));
  }
  await Promise.allSettled(extras);
  return res;
}

async function arquivoDoApp(chave, pasta, nome) {
  let id = ler(chave);
  if (id) {
    try { const m = await (await drive(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,trashed`)).json(); if (m.trashed) id = null; }
    catch (e) { if (e.status === 404) id = null; else throw e; }
  }
  if (!id) { const [f] = await listar(`${naPasta(pasta)} and name = '${nome}'`, "modifiedTime desc"); id = f?.id || null; }
  gravar(chave, id);
  return id;
}

// ---------- Registro de decisões (um arquivo por face, criado pelo app: escopo drive.file) ----------
export function mesclar(local, remoto) {
  const out = {}; let mudouLocal = false, mudouRemoto = false;
  for (const ed of new Set([...Object.keys(local), ...Object.keys(remoto)])) {
    const a = local[ed] || {}, b = remoto[ed] || {}; out[ed] = {};
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = a[id], y = b[id];
      if (!y || (x && x.em > y.em)) { out[ed][id] = x; if (!y || x.em !== y.em) mudouRemoto = true; }
      else { out[ed][id] = y; if (!x || x.em !== y.em) mudouLocal = true; }
    }
  }
  return { mesclado: out, mudouLocal, mudouRemoto };
}
async function sincronizarRegistro(face) {
  const fc = CFG.faces[face];
  if (DEMO || !configurada(fc) || !fc.registro) return;
  const id = await arquivoDoApp(`${face}:registroId`, fc.pasta, fc.registro);
  let remoto = {};
  if (id) { try { remoto = JSON.parse(await baixar(id)).edicoes || {}; } catch { remoto = {}; } }
  const { mesclado, mudouRemoto } = mesclar(estado.registro[face], remoto);
  estado.registro[face] = mesclado; gravar(`${face}:registro`, mesclado);
  if (!mudouRemoto && id) return;
  const corpo = JSON.stringify({ schema: 1, face, atualizado_em: new Date().toISOString(), edicoes: mesclado }, null, 1);
  if (id) {
    await drive(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: corpo });
  } else {
    const fd = new FormData();
    fd.append("metadata", new Blob([JSON.stringify({ name: fc.registro, parents: [fc.pasta], mimeType: "application/json" })], { type: "application/json" }));
    fd.append("file", new Blob([corpo], { type: "application/json" }));
    const r = await drive("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", { method: "POST", body: fd });
    gravar(`${face}:registroId`, (await r.json()).id);
  }
}
const timers = {};
/** Grava uma resposta: no aparelho na hora, no Drive em seguida (debounce). */
export function responder(face, edicao, id, campo, valor) {
  const reg = (estado.registro[face][edicao] ||= {});
  reg[id] = { ...(reg[id] || {}), [campo]: valor, em: new Date().toISOString() };
  gravar(`${face}:registro`, estado.registro[face]);
  emit("registro");
  if (DEMO) return emit("status", { txt: "Salvo neste aparelho (demo)" });
  if (!estado.token || Date.now() > estado.tokenExp - 60000) return emit("status", { txt: "Salvo no aparelho · sincroniza ao atualizar" });
  clearTimeout(timers[face]);
  emit("status", { txt: "Salvando no Drive…" });
  timers[face] = setTimeout(async () => {
    try { await sincronizarRegistro(face); emit("status", { txt: "Salvo no Drive" }); }
    catch (e) { emit("status", { txt: "Salvo no aparelho · " + e.message, erro: true }); }
  }, 900);
}
// ---------- Configurações suas na nuvem (metas do cartão, premissas de alocação) ----------
// JSON pequeno criado pelo app na pasta de relatórios da face. O Cowork lê para basear as recomendações.
// Conflito entre aparelhos: vence o "atualizado_em" mais recente (o arquivo inteiro).
export const CONFIGS = {
  metas: { arquivo: "metas_cartao.json", face: "cartao" },
  premissas: { arquivo: "premissas.json", face: "investimentos" },
  cripto: { arquivo: "cripto_carteira.json", face: "investimentos" },   // v0.9.8: compras e vendas de cripto fora da B3
};
async function sincronizarConfig(chave) {
  const c = CONFIGS[chave], fc = CFG.faces[c.face];
  if (DEMO || !configurada(fc)) return;
  const id = await arquivoDoApp(`config:${chave}:id`, fc.pasta, c.arquivo);
  let remoto = null;
  if (id) { try { remoto = JSON.parse(await baixar(id)); } catch { remoto = null; } }
  const local = estado.config[chave];
  if (remoto && (!local || String(remoto.atualizado_em) > String(local.atualizado_em))) {
    estado.config[chave] = remoto; gravar(`config:${chave}`, remoto); emit("config", chave); return;
  }
  if (!local || (remoto && remoto.atualizado_em === local.atualizado_em)) return;
  const corpo = JSON.stringify(local, null, 1);
  if (id) {
    await drive(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: corpo });
  } else {
    const fd = new FormData();
    fd.append("metadata", new Blob([JSON.stringify({ name: c.arquivo, parents: [fc.pasta], mimeType: "application/json" })], { type: "application/json" }));
    fd.append("file", new Blob([corpo], { type: "application/json" }));
    const r = await drive("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", { method: "POST", body: fd });
    gravar(`config:${chave}:id`, (await r.json()).id);
  }
}
/** Salva no aparelho na hora e no Drive em seguida (debounce). */
export function salvarConfig(chave, dados, msg = "Salvo") {
  const v = { ...dados, schema: 1, atualizado_em: new Date().toISOString() };
  estado.config[chave] = v; gravar(`config:${chave}`, v); emit("config", chave);
  if (DEMO) return emit("status", { txt: `${msg} neste aparelho (demo)` });
  if (!estado.token || Date.now() > estado.tokenExp - 60000) return emit("status", { txt: `${msg} no aparelho · sincroniza ao atualizar` });
  clearTimeout(timers["config:" + chave]);
  timers["config:" + chave] = setTimeout(async () => {
    try { await sincronizarConfig(chave); emit("status", { txt: `${msg} no Drive` }); }
    catch (e) { emit("status", { txt: `${msg} no aparelho · ${e.message}`, erro: true }); }
  }, 900);
}

export function pendencias(face) {
  const e = estado.faces[face].edicao; if (!e) return 0;
  const r = estado.registro[face][e.edicao] || {};
  return (e.registro || []).filter((i) => !i.acompanhar && !r[i.id]?.valor).length;
}
export const totalPendencias = () => FACES.reduce((s, f) => s + pendencias(f), 0);

// ---------- Frescor: quantas edições faltam em relação ao ciclo ----------
/** Cartão: fatura do mês M fecha dia `fechamento` e o report sai dia `report`. Investimentos: report do mês M-1 sai dia `report`. */
export function edicaoEsperada(face, hoje = new Date()) {
  const c = CFG.ciclo[face];
  const am = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
  const passou = hoje.getDate() >= c.report;
  return face === "cartao" ? (passou ? am : somaMeses(am, -1)) : somaMeses(am, passou ? -1 : -2);
}
export function atraso(face) {
  const e = edicaoDe(face); if (!e) return null;   // dado novo do app conta: o atraso é dos números, não do report
  return Math.max(0, difMeses(e.edicao, edicaoEsperada(face)));
}

// ---------- Sheet (detalhe modal no padrão iOS) ----------
// Cada sheet aberta empilha uma entrada no histórico: o "voltar" do Android (e do navegador) fecha a
// sheet em vez de trocar a tela por baixo dela. Fechar pelo X/véu/arrasto desfaz essa entrada; enquanto
// esse "voltar" interno não chega, gravações no histórico (ir para outra aba de dentro da sheet) esperam
// na fila, para não caírem na entrada que está sendo removida. Este listener nasce antes do de app.js
// (módulo importado primeiro) e, quando é dele, o evento não chega à navegação.
const pilhaSheets = [];
let popInterno = 0, filaHist = [], tPop = null;
const _push = history.pushState.bind(history), _rep = history.replaceState.bind(history);
const soltarFila = () => { popInterno = 0; clearTimeout(tPop); filaHist.splice(0).forEach(([f, a]) => f(...a)); };
history.pushState = (...a) => (popInterno ? filaHist.push([_push, a]) : _push(...a));
history.replaceState = (...a) => (popInterno ? filaHist.push([_rep, a]) : _rep(...a));
window.addEventListener("popstate", (ev) => {
  if (popInterno) { ev.stopImmediatePropagation(); if (--popInterno === 0) soltarFila(); return; }
  if (pilhaSheets.length) { ev.stopImmediatePropagation(); pilhaSheets.at(-1)(true); }
});
export function abrirSheet(titulo, html, aoAbrir) {
  const veu = document.createElement("div"); veu.className = "veu";
  const sh = document.createElement("section"); sh.className = "sheet"; sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.setAttribute("aria-label", titulo);
  sh.innerHTML = `<div class="pega"></div><div class="sheet-cab"><h2>${esc(titulo)}</h2><button class="fechar" aria-label="Fechar">${ICONE.fechar}</button></div>${html}`;
  document.body.append(veu, sh);
  let aberta = true;
  const origem = document.activeElement;
  sh.tabIndex = -1;
  const fechar = (peloVoltar = false) => {
    if (!aberta) return; aberta = false;
    if (origem?.isConnected) origem.focus({ preventScroll: true });
    pilhaSheets.splice(pilhaSheets.indexOf(fechar), 1);
    veu.classList.remove("aberto"); sh.classList.remove("aberto"); setTimeout(() => { veu.remove(); sh.remove(); }, 300); document.removeEventListener("keydown", esc_);
    if (peloVoltar !== true) { popInterno++; clearTimeout(tPop); tPop = setTimeout(soltarFila, 800); history.back(); }
  };
  pilhaSheets.push(fechar);
  history.pushState({ sheet: pilhaSheets.length }, "");   // pela fila: sheet aberta logo após fechar outra
  const esc_ = (ev) => { if (ev.key === "Escape") fechar(); };
  veu.addEventListener("click", () => fechar()); $(".fechar", sh).addEventListener("click", () => fechar());
  document.addEventListener("keydown", esc_);
  // arrastar para baixo fecha
  let y0 = null;
  sh.addEventListener("touchstart", (ev) => { if (sh.scrollTop <= 0) y0 = ev.touches[0].clientY; }, { passive: true });
  sh.addEventListener("touchend", (ev) => { if (y0 != null && ev.changedTouches[0].clientY - y0 > 90) fechar(); y0 = null; });
  requestAnimationFrame(() => { veu.classList.add("aberto"); sh.classList.add("aberto"); aoAbrir?.(sh); if (!sh.contains(document.activeElement)) sh.focus({ preventScroll: true }); });
  return fechar;
}
