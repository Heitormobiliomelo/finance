// Bootstrap: navegação por abas (com hash, para o botão voltar do Android), navigation bar
// que colapsa o large title ao rolar, ajustes, atualização e service worker.
import { privado, definirPrivado, aoMudarPrivado } from "./privacidade.js";   // primeiro: mascara desde a 1ª pintura
import { $, $$, esc, ICONE, DEMO, FACES, estado, temDados, atualizarTudo, on, sair, abrirSheet, dataCurta, mesCurto, CFG, temToken } from "./core.js";
import { ultimoReport, carregarListaDemo } from "./report.js";
import { renderResumo } from "./resumo.js";
import { renderCartao, secaoFaturasFuturas } from "./cartao.js";
import { secaoCripto } from "./cripto.js";
import { renderInvest } from "./investimentos.js";
import { renderDados, confirmarEnvio, situacao } from "./dados.js";
import { renderReport } from "./report.js";
import { renderExplorar } from "./explorar.js";
import { renderEstrategia } from "./estrategia.js";
import { derivarEdicoes, appNaFrente } from "./edicaoapp.js";
import { renderMesApp } from "./mesapp.js";
import { secaoExecucao } from "./execucao.js";
import { secaoAssinaturas } from "./assinaturas.js";
import { renderTarefas, pendentesAgora } from "./tarefas.js";

// v0.7: os reports (os mesmos do e-mail) moram nas abas Cartão e Investimentos, por seções; Explorar tem as
// duas visões livres com filtros; Estratégia é o único lugar onde se decide algo. Execução vem da B3, sem confirmação.
const ABAS = {
  resumo: { titulo: "Agora", icone: ICONE.resumo, render: (el) => renderResumo(el, (a, s) => ir(a, { sub: s })) },
  cartao: { titulo: "Cartão", icone: ICONE.cartao, render: (el, sub, irSub) => face(el, "cartao", "Cartão", sub, irSub, [secaoFaturasFuturas, secaoAssinaturas], renderCartao) },
  investimentos: { titulo: "Investimentos", icone: ICONE.invest, render: (el, sub, irSub) => face(el, "investimentos", "Investimentos", sub, irSub, [secaoExecucao, secaoCripto], renderInvest) },
  explorar: { titulo: "Explorar", icone: ICONE.explorar, render: renderExplorar },
  estrategia: { titulo: "Estratégia", icone: ICONE.estrategia, render: renderEstrategia },
  tarefas: { titulo: "Tarefas", icone: ICONE.tarefas, render: renderTarefas, fora: true },
  dados: { titulo: "Dados", icone: ICONE.nuvem, render: renderDados, fora: true },
};
// v0.10: mês que o report ainda não cobre abre na edição montada pelo app; o report anterior fica a um toque.
const verReport = { cartao: false, investimentos: false };
function face(el, f, titulo, sub, irSub, extra, nativa) {
  if (appNaFrente(f) && !verReport[f]) {
    return renderMesApp(el, f, { titulo, sub, irSub, verReport: () => { verReport[f] = true; irSub(null); } });
  }
  const app = appNaFrente(f) ? estado.faces[f].app : null;
  const topo = app ? { html: `<button class="btn-texto" id="ver-app">${mesCurto(app.edicao)} já está no app ›</button>`, ligar: (x) => x.querySelector("#ver-app")?.addEventListener("click", () => { verReport[f] = false; irSub(null); }) } : null;
  return renderReport(el, f, { titulo, sub, irSub, extra, topo,
    semReport: (x) => (estado.faces[f].edicao ? nativa(x, sub, irSub) : semFace(x, f, titulo)) });
}
const semFace = (el, f, t) => { el.innerHTML = `<h1 class="large-title">${t}</h1><div class="estado-face"><b>Sem report nem edição</b>${esc(estado.faces[f].erro || "Toque em atualizar para buscar no Drive.")}</div>`; };
/** Rotas antigas (e botões das telas antigas) caem no lugar novo de cada coisa. */
const ALIAS = {
  "cartao/orcamento": ["estrategia", "cartao"], "explorar/c-orcamento": ["estrategia", "cartao"], "cartao/tendencia": ["estrategia", "cartao"],
  "cartao/parcelas": ["explorar", "c-parcelas"], "cartao/simular": ["explorar", "c-simular"], "cartao/plano": ["explorar", "c-simular"], "cartao/mes": ["cartao", null],
  "investimentos/premissas": ["estrategia", null], "investimentos/visao": ["explorar", "i-visao"], "investimentos/mes": ["explorar", "i-visao"],
  "investimentos/evolucao": ["explorar", "i-historico"], "investimentos/acoes": ["explorar", "i-acoes"], "investimentos/carteira": ["explorar", "i-acoes"],
  "investimentos/rf": ["explorar", "i-rf"], "investimentos/alocacao": ["explorar", "i-rf"], "investimentos/global": ["explorar", "i-global"],
};
function rota(a, s) {
  if (a === "decisoes") return ["investimentos", null];
  const x = ALIAS[`${a}/${s}`]; if (x) return x;
  return [ABAS[a] ? a : "resumo", s];
}
const NOME_FACE = { cartao: "Cartão", investimentos: "Investimentos" };
let aba = "resumo";
let subAba = null;   // segmento dentro da aba: #cartao/plano

// ---------- Estrutura ----------
document.body.innerHTML = `
  <header class="navbar" id="navbar">
    <div class="fonte" role="group" aria-label="Tamanho do texto">
      <button class="btn-fonte" id="fonte-menor" aria-label="Diminuir texto">A</button>
      <button class="btn-fonte maior" id="fonte-maior" aria-label="Aumentar texto">A</button>
      <button class="btn-fonte btn-tema" id="btn-tema"></button>
      <button class="btn-fonte btn-tema" id="btn-privado" aria-pressed="false"></button>
    </div>
    <div class="titulo-inline" id="titulo-inline"></div>
    <div class="acoes">
      <button class="btn-nav" id="btn-tarefas" aria-label="Tarefas">${ICONE.tarefas}<i class="badge" id="badge-tarefas" hidden></i></button>
      <button class="btn-nav" id="btn-dados" aria-label="Dados e entradas">${ICONE.nuvem}</button>
      <button class="btn-nav" id="btn-atualizar" aria-label="Atualizar">${ICONE.atualizar}</button>
      <button class="btn-nav" id="btn-ajustes" aria-label="Ajustes e conta">${ICONE.ajustes}</button>
    </div>
  </header>
  <main id="tela" class="tela"></main>
  <nav class="tabbar" id="tabbar" role="tablist" aria-label="Seções" hidden>
    ${Object.entries(ABAS).filter(([, a]) => !a.fora).map(([k, a]) => `<button role="tab" data-aba="${k}" aria-selected="false">${a.icone}<span>${a.titulo}</span>${k === "cartao" || k === "investimentos" ? `<i class="ponto" id="novo-${k}" hidden></i>` : ""}</button>`).join("")}
  </nav>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>`;

const tela = $("#tela");

const lerHash = () => { const [a, s] = location.hash.slice(1).split("/"); return rota(a, s || null); };
const hashDe = (a, s) => `#${a}${s ? "/" + s : ""}`;

function ir(nome, { historico = true, sub = null } = {}) {
  [nome, sub] = rota(nome, sub);
  aba = nome; subAba = sub;
  if (historico && location.hash !== hashDe(aba, subAba)) history.pushState(null, "", hashDe(aba, subAba));
  render();
  window.scrollTo({ top: 0 });
}
/** Troca de segmento: substitui o histórico (voltar sai da aba, como no iOS). */
function irSub(s) {
  subAba = s;
  history.replaceState(null, "", hashDe(aba, subAba));
  render();
}

function render() {
  clearTimeout(esperaTela);
  if (!temDados()) return onboarding();
  $("#tabbar").hidden = false;
  $("#navbar").hidden = false;
  $$("#tabbar button").forEach((b) => b.setAttribute("aria-selected", b.dataset.aba === aba));
  $("#titulo-inline").textContent = ABAS[aba].titulo;
  const a = ABAS[aba];
  $("#btn-dados").classList.toggle("ativo", aba === "dados");
  $("#btn-tarefas").classList.toggle("ativo", aba === "tarefas");
  a.render(tela, subAba, irSub);
  badge();
  // Entrada da tela pela Web Animations: reiniciar a animação de CSS exigia ler offsetWidth, o que forçava o
  // layout da tela antiga inteira a cada troca (até ~200 ms num report longo).
  if (!semMovimento.matches) tela.animate?.([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" });
}
const semMovimento = matchMedia("(prefers-reduced-motion: reduce)");

// ---------- Tabelas largas (v0.9.6) ----------
// "rola": a tabela é mais larga que o bloco (esmaece a borda direita); "fim": já chegou ao fim; "rolou": saiu do
// início (sombra na 1ª coluna fixa). Recalcula quando a tela muda (MutationObserver, uma vez por quadro), quando
// a janela muda de tamanho e a cada rolagem lateral.
const TABS = ".tabela, .rtab";
function marcarTabela(w) {
  const rola = w.scrollWidth > w.clientWidth + 1;
  w.classList.toggle("rola", rola);
  w.classList.toggle("fim", !rola || w.scrollLeft + w.clientWidth >= w.scrollWidth - 2);
  w.classList.toggle("rolou", rola && w.scrollLeft > 2);
}
let quadroTabs = 0;
const marcarTabelas = () => { if (quadroTabs) return; quadroTabs = requestAnimationFrame(() => { quadroTabs = 0; document.querySelectorAll(TABS).forEach(marcarTabela); }); };
new MutationObserver(marcarTabelas).observe(document.body, { childList: true, subtree: true });
addEventListener("resize", marcarTabelas);
document.addEventListener("scroll", (ev) => { const w = ev.target; if (w instanceof Element && w.matches(TABS)) marcarTabela(w); }, { capture: true, passive: true });

function badge() {
  // Ponto azul: report novo ainda não aberto.
  for (const f of FACES) { const r = ultimoReport(f), p = $(`#novo-${f}`); if (p) p.hidden = !(r && !r.lido); }
  // Tarefas: o que precisa de você hoje (entrada atrasada, sincronização parada, consentimento vencendo).
  const d = pendentesAgora(), bd = $("#badge-tarefas");
  bd.hidden = !d; bd.textContent = d;
  $("#btn-tarefas").setAttribute("aria-label", d ? `Tarefas: ${d} para fazer agora` : "Tarefas");
}

function onboarding() {
  $("#tabbar").hidden = true;
  tela.innerHTML = `<section class="vazio">
    <div class="marca">${ICONE.invest}</div>
    <h1>Seus relatórios, no bolso</h1>
    <p>Cartão e investimentos num app só. Os dados vão do seu Google Drive direto para este aparelho, sem servidor no meio.</p>
    <button class="btn-primario" id="btn-entrar">Entrar com Google</button><br>
    ${/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? `<a class="btn-texto" href="?demo=1">Ver com dados de demonstração</a>` : ""}
    <p class="aviso" id="erro-login" hidden></p>
  </section>`;
  $("#btn-entrar").addEventListener("click", atualizar);
}

// ---------- Atualização ----------
let toastT = null;
function toast(txt, erro = false) {
  const t = $("#toast");
  t.textContent = txt; t.classList.toggle("erro", erro); t.classList.add("visivel");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("visivel"), erro ? 4200 : 2600);   // erro diz o próximo passo: mais tempo para ler
}
on("status", ({ txt, erro }) => toast(txt, erro));

// ---------- Tamanho do texto ----------
// Toda a tipografia do app é px × --esc (tokens e CSS); barra, tab bar e eixos dos gráficos ficam fixos.
// Fica no aparelho fora do prefixo dos dados: sair da conta não desfaz a preferência de leitura.
const ESCALAS = [0.72, 0.78, 0.85, 0.92, 1, 1.1, 1.2, 1.3];   // v0.9.6: dois passos menores para celular e tablet
const CHAVE_FONTE = "financas.fonte";
let nivelFonte = (() => { try { const i = ESCALAS.indexOf(+localStorage.getItem(CHAVE_FONTE)); return i < 0 ? ESCALAS.indexOf(1) : i; } catch { return ESCALAS.indexOf(1); } })();
function aplicarFonte(avisar = false) {
  const e = ESCALAS[nivelFonte];
  document.documentElement.style.setProperty("--esc", e);
  $("#fonte-menor").disabled = nivelFonte === 0;
  $("#fonte-maior").disabled = nivelFonte === ESCALAS.length - 1;
  try { localStorage.setItem(CHAVE_FONTE, e); } catch { /* modo privado */ }
  if (avisar) toast(`Texto ${Math.round(e * 100)}%${e === 1 ? " (padrão)" : ""}`);
  marcarTabelas();   // a largura das tabelas muda com o texto
}
const mudarFonte = (d) => { const n = Math.max(0, Math.min(ESCALAS.length - 1, nivelFonte + d)); if (n === nivelFonte) return; nivelFonte = n; aplicarFonte(true); };
$("#fonte-menor").addEventListener("click", () => mudarFonte(-1));
$("#fonte-maior").addEventListener("click", () => mudarFonte(+1));
aplicarFonte();

// ---------- Tema claro/escuro ----------
// Sem escolha, segue o sistema. O botão mostra o tema para o qual vai (lua no claro, sol no escuro).
// Escolher o mesmo tema do sistema apaga a escolha: o app volta a acompanhar o aparelho.
const CHAVE_TEMA = "financas.tema";
const mqEscuro = matchMedia("(prefers-color-scheme: dark)");
const temaAtual = () => document.documentElement.dataset.tema || (mqEscuro.matches ? "escuro" : "claro");
function pintarTema() {
  const t = temaAtual(), b = $("#btn-tema"), escolhido = !!document.documentElement.dataset.tema;
  b.innerHTML = t === "escuro" ? ICONE.sol : ICONE.lua;
  b.setAttribute("aria-label", t === "escuro" ? "Usar tema claro" : "Usar tema escuro");
  const cor = t === "escuro" ? "#000000" : "#F2F2F7";
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", escolhido ? cor : m.media.includes("dark") ? "#000000" : "#F2F2F7"));
}
$("#btn-tema").addEventListener("click", () => {
  const novo = temaAtual() === "escuro" ? "claro" : "escuro";
  const sistema = mqEscuro.matches ? "escuro" : "claro";
  try {
    if (novo === sistema) { delete document.documentElement.dataset.tema; localStorage.removeItem(CHAVE_TEMA); }
    else { document.documentElement.dataset.tema = novo; localStorage.setItem(CHAVE_TEMA, novo); }
  } catch { document.documentElement.dataset.tema = novo; }
  pintarTema();
  toast(`Tema ${novo}${novo === sistema ? " (igual ao do aparelho)" : ""}`);
});
mqEscuro.addEventListener("change", pintarTema);
pintarTema();

// ---------- Modo privado (v0.9.9): olho esconde valores para usar em público ----------
function pintarPrivado() {
  const b = $("#btn-privado"), v = privado();
  b.innerHTML = v ? ICONE.olhoFechado : ICONE.olho;
  b.setAttribute("aria-pressed", String(v));
  b.setAttribute("aria-label", v ? "Mostrar valores" : "Esconder valores");
  b.title = v ? "Mostrar valores" : "Esconder valores";
}
$("#btn-privado").addEventListener("click", () => {
  definirPrivado(!privado());
  toast(privado() ? "Valores escondidos" : "Valores visíveis");
});
aoMudarPrivado(pintarPrivado);
pintarPrivado();
on("registro", badge);
on("ir", ({ aba: a, sub }) => ir(a, { sub }));   // botões de ação de qualquer tela

let atualizando = false, tentouEm = 0, esperaTela = null;
// Digitando ou com texto selecionado, a tela nova espera terminar: redesenhar fecharia o teclado e apagaria a seleção.
const copiando = () => getSelection()?.type === "Range";
function redesenhar() {
  if (copiando() || document.activeElement?.matches?.("input,select,textarea")) esperaTela = setTimeout(redesenhar, 1500);
  else render();
}
async function atualizar() {
  if (atualizando) return;
  atualizando = true; tentouEm = Date.now();
  const btn = $("#btn-atualizar");
  btn.classList.add("girando");
  try {
    const res = await atualizarTudo();
    const antes = Object.fromEntries(FACES.map((f) => [f, estado.faces[f].app?.edicao || null]));
    const novos = await derivarEdicoes();   // v0.10: fatura ou B3 nova vira o mês do app na hora, sem esperar o report
    const msgApp = FACES.filter((f) => novos[f] && novos[f] !== antes[f]).map((f) => `${NOME_FACE[f]} de ${mesCurto(novos[f])} montado pelo app`);
    // Mesma causa nas duas faces (login cancelado, sem rede): uma mensagem só, sem repetir.
    const erros = res.map((r, i) => (r.status === "rejected" ? [NOME_FACE[FACES[i]], r.reason?.message || "erro"] : null)).filter(Boolean);
    const falhas = new Set(erros.map((x) => x[1])).size === 1 && erros.length > 1 ? [erros[0][1]] : erros.map(([f, m]) => `${f}: ${m}`);
    if (!temDados()) {
      const el = $("#erro-login"); if (el) { el.textContent = falhas.join(" · "); el.hidden = false; }
      return;
    }
    redesenhar();
    if (falhas.length) toast(falhas.join(" · "), true);
    else toast(DEMO ? "Demonstração · dados locais" : ["Atualizado", ...msgApp].join(" · "));
  } finally { btn.classList.remove("girando"); atualizando = false; }
}

// ---------- Atualização automática ----------
// Dados com mais de 6 h são buscados sozinhos: ao voltar para o app (se o acesso ao Google ainda vale) ou no
// primeiro toque livre (o Google só abre a janela de acesso com um toque seu; com o acesso já dado, ela fecha sozinha).
// v0.10.2: abrir link, escolher arquivo, digitar e copiar precisam do toque inteiro, e a janela do Google tomava a vez
// deles. Bloco que abre e gráfico também ficam de fora: a tela redesenhada desfazia o que o toque acabou de fazer.
// A busca espera o próximo toque livre, no máximo uma vez a cada 10 minutos. O botão Atualizar não espera.
const PRECISA_DO_TOQUE = "a[href], input, select, textarea, label, summary, .grafico, [data-religar], [data-tarefa-religar], .sheet, .veu, .navbar .fonte, #btn-ajustes, #btn-atualizar";
const HORAS_VELHO = 6;
function dadosVelhos() {
  const s = FACES.map((f) => estado.faces[f].sync).filter(Boolean).sort()[0];
  return !s || Date.now() - new Date(s).getTime() > HORAS_VELHO * 36e5;
}
document.addEventListener("click", (ev) => {
  if (DEMO || !temDados() || !dadosVelhos() || !navigator.onLine || Date.now() - tentouEm < 6e5) return;
  if (ev.target.closest?.(PRECISA_DO_TOQUE) || copiando()) return;
  atualizar();
}, { capture: true });
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  navigator.serviceWorker?.getRegistration?.().then((r) => r?.update()).catch(() => { });   // versão nova do app
  if (!DEMO && temDados() && temToken() && dadosVelhos()) atualizar();
});

// ---------- Ajustes ----------
function ajustes() {
  const linhas = FACES.map((f) => {
    const st = estado.faces[f];
    return `<div class="cel"><div class="principal"><div class="t">${NOME_FACE[f]}</div>
      <div class="d">${st.edicao ? `Edição ${mesCurto(st.edicao.edicao)}${st.edicao.revisao > 1 ? " rev" + st.edicao.revisao : ""} · ${st.sync ? "sincronizado " + dataCurta(st.sync) : "guardado no aparelho"}` : "Sem edição"}</div>
      ${st.erro ? `<div class="d warn">${esc(st.erro)}</div>` : ""}</div></div>`;
  }).join("");
  const fechar = abrirSheet("Ajustes", `
    <div class="lista">${linhas}</div>
    <p class="rodape-secao">Cada face lê a própria pasta do Drive. Uma face com erro não bloqueia a outra.</p>
    <div class="lista" style="margin-top:24px">
      ${DEMO ? `<a class="cel" href="./"><div class="principal"><div class="t" style="color:var(--tint)">Sair da demonstração</div></div></a>`
             : `<button class="cel" id="aj-sair"><div class="principal"><div class="t" style="color:var(--ruim)">Sair e apagar dados do aparelho</div></div></button>`}
    </div>
    <p class="rodape-secao">Escopo: Google Drive (ler o histórico e gravar as entradas e os registros nas suas pastas). O token fica só na memória. Versão ${esc(CFG.VERSAO)}.</p>`);
  $("#aj-sair")?.addEventListener("click", () => { if (confirm("Sair, revogar o acesso e apagar os dados guardados neste aparelho?")) { fechar(); sair(); } });
}

// ---------- Eventos ----------
$$("#tabbar button").forEach((b) => b.addEventListener("click", () => ir(b.dataset.aba)));
// Filtro escolhido fora da tela (ex.: "24 meses" no fim da fileira) rola para a vista sempre que uma fileira de chips nasce.
const centrarChips = () => $$(".chips:not([data-c])").forEach((c) => {
  c.dataset.c = "1";
  const s = c.querySelector('[aria-selected="true"]');
  if (s && s.offsetLeft + s.offsetWidth > c.clientWidth) c.scrollLeft = s.offsetLeft - 16;
});
new MutationObserver(() => requestAnimationFrame(centrarChips)).observe(document.body, { childList: true, subtree: true });
$("#btn-atualizar").addEventListener("click", atualizar);
$("#btn-dados").addEventListener("click", () => ir("dados"));
$("#btn-tarefas").addEventListener("click", () => ir("tarefas"));
$("#btn-ajustes").addEventListener("click", ajustes);
// Voltar devolve a rolagem de onde a pessoa estava (como no iOS); ir para frente começa no topo.
// A tela pode desenhar depois (report busca no Drive): tenta por até ~1,5 s até a página ter altura.
const rolagem = new Map();
window.addEventListener("popstate", () => {
  const [a, s] = lerHash(); ir(a, { historico: false, sub: s });
  const y = rolagem.get(location.hash) || 0; let n = 0;
  const voltar = () => { if (document.documentElement.scrollHeight - innerHeight >= y - 4 || n++ > 30) window.scrollTo({ top: y }); else setTimeout(voltar, 50); };
  if (y) requestAnimationFrame(voltar);
});
window.addEventListener("scroll", () => { $("#navbar").classList.toggle("rolou", scrollY > 36); rolagem.set(location.hash, scrollY); }, { passive: true });
let rT = null;
// Redesenha os gráficos na largura nova, mas nunca com o teclado aberto (no Android, o teclado também dispara resize).
let larg = innerWidth;
window.addEventListener("resize", () => { clearTimeout(rT); rT = setTimeout(() => { if (Math.abs(innerWidth - larg) < 40 || document.activeElement?.matches?.("input,select,textarea")) return; larg = innerWidth; render(); }, 200); });

// ---------- Início ----------
[aba, subAba] = lerHash();
history.replaceState(null, "", `${location.search}${hashDe(aba, subAba)}`);
render();
if (DEMO) carregarListaDemo().then(atualizar);
receberCompartilhado();

/** Arquivo compartilhado pelo Android (Web Share Target): o service worker guarda e redireciona para #dados/compartilhado. */
async function receberCompartilhado() {
  if (subAba !== "compartilhado" || !("caches" in window)) return;
  try {
    const cache = await caches.open("compartilhado");
    const r = await cache.match("arquivo");
    if (!r) return;
    const nome = decodeURIComponent(r.headers.get("x-nome") || "arquivo");
    const file = new File([await r.blob()], nome, { type: r.headers.get("content-type") || "" });
    await cache.delete("arquivo");
    history.replaceState(null, "", `${location.search}#dados`); subAba = null;
    confirmarEnvio(file, aba === "dados" ? tela : null);
  } catch { toast("Não consegui abrir o arquivo compartilhado.", true); }
}

if ("serviceWorker" in navigator && !DEMO && location.protocol === "https:") {
  // Versão nova publicada: o service worker novo assume e o app recarrega uma vez, já inteiro na versão nova.
  // Na primeira instalação não há controlador anterior, então não recarrega.
  const tinhaControlador = !!navigator.serviceWorker.controller;
  let recarregou = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!tinhaControlador || recarregou) return;
    recarregou = true;
    // Nunca no meio de uma ação: com um sheet aberto (envio de arquivo, detalhe) ou digitando, espera terminar.
    const ocupado = () => document.querySelector(".sheet") || document.activeElement?.matches?.("input,select,textarea");
    const tentar = () => (ocupado() ? setTimeout(tentar, 1500) : location.reload());
    tentar();
  });
  navigator.serviceWorker.register("sw.js").then((r) => r.update()).catch(() => { });
}
