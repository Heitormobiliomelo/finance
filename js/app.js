// Bootstrap: navegação por abas (com hash, para o botão voltar do Android), navigation bar
// que colapsa o large title ao rolar, ajustes, atualização e service worker.
import { $, $$, esc, ICONE, DEMO, FACES, estado, temDados, atualizarTudo, totalPendencias, on, sair, abrirSheet, dataCurta, mesCurto, CFG } from "./core.js";
import { renderResumo } from "./resumo.js";
import { renderCartao } from "./cartao.js";
import { renderInvest } from "./investimentos.js";
import { renderDecisoes } from "./decisoes.js";
import { renderDados, confirmarEnvio, situacao } from "./dados.js";

const ABAS = {
  resumo: { titulo: "Agora", icone: ICONE.resumo, render: (el) => renderResumo(el, (a, s) => ir(a, { sub: s })) },
  cartao: { titulo: "Cartão", icone: ICONE.cartao, face: "cartao", render: renderCartao },
  investimentos: { titulo: "Investimentos", icone: ICONE.invest, face: "investimentos", render: renderInvest },
  decisoes: { titulo: "Decisões", icone: ICONE.decisao, render: renderDecisoes },
  dados: { titulo: "Dados", icone: ICONE.nuvem, render: renderDados },
};
const NOME_FACE = { cartao: "Cartão", investimentos: "Investimentos" };
let aba = "resumo";
let subAba = null;   // segmento dentro da aba: #cartao/plano

// ---------- Estrutura ----------
document.body.innerHTML = `
  <header class="navbar" id="navbar">
    <div class="titulo-inline" id="titulo-inline"></div>
    <div class="acoes">
      <button class="btn-nav" id="btn-atualizar" aria-label="Atualizar">${ICONE.atualizar}</button>
      <button class="btn-nav" id="btn-ajustes" aria-label="Ajustes e conta">${ICONE.ajustes}</button>
    </div>
  </header>
  <main id="tela" class="tela"></main>
  <nav class="tabbar" id="tabbar" role="tablist" aria-label="Seções" hidden>
    ${Object.entries(ABAS).map(([k, a]) => `<button role="tab" data-aba="${k}" aria-selected="false">${a.icone}<span>${a.titulo}</span>${k === "decisoes" ? '<i class="badge" id="badge" hidden></i>' : k === "dados" ? '<i class="badge" id="badge-dados" hidden></i>' : ""}</button>`).join("")}
  </nav>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>`;

const tela = $("#tela");

const lerHash = () => { const [a, s] = location.hash.slice(1).split("/"); return [ABAS[a] ? a : "resumo", s || null]; };
const hashDe = (a, s) => `#${a}${s ? "/" + s : ""}`;

function ir(nome, { historico = true, sub = null } = {}) {
  if (!ABAS[nome]) nome = "resumo";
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
  if (!temDados()) return onboarding();
  $("#tabbar").hidden = false;
  $("#navbar").hidden = false;
  $$("#tabbar button").forEach((b) => b.setAttribute("aria-selected", b.dataset.aba === aba));
  $("#titulo-inline").textContent = ABAS[aba].titulo;
  const a = ABAS[aba];
  tela.classList.remove("tela"); void tela.offsetWidth; tela.classList.add("tela");
  if (a.face && !estado.faces[a.face].edicao) {
    tela.innerHTML = `<h1 class="large-title">${a.titulo}</h1><div class="estado-face"><b>Sem edição carregada</b>${esc(estado.faces[a.face].erro || "Toque em atualizar para buscar no Drive.")}</div>`;
  } else a.render(tela, subAba, irSub);
  badge();
}

function badge() {
  const n = totalPendencias(), b = $("#badge");
  b.hidden = !n; b.textContent = n;
  // Dados: entradas obrigatórias que já deveriam estar na nuvem e não estão.
  const d = estado.inventario ? CFG.fontes.filter((f) => f.obrigatoria && situacao(f).atraso > 0).length : 0, bd = $("#badge-dados");
  bd.hidden = !d; bd.textContent = d;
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
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("visivel"), 2600);
}
on("status", ({ txt, erro }) => toast(txt, erro));
on("registro", badge);
on("ir", ({ aba: a, sub }) => ir(a, { sub }));   // botões de ação de qualquer tela

async function atualizar() {
  const btn = $("#btn-atualizar");
  btn.classList.add("girando");
  try {
    const res = await atualizarTudo();
    // Mesma causa nas duas faces (login cancelado, sem rede): uma mensagem só, sem repetir.
    const erros = res.map((r, i) => (r.status === "rejected" ? [NOME_FACE[FACES[i]], r.reason?.message || "erro"] : null)).filter(Boolean);
    const falhas = new Set(erros.map((x) => x[1])).size === 1 && erros.length > 1 ? [erros[0][1]] : erros.map(([f, m]) => `${f}: ${m}`);
    if (!temDados()) {
      const el = $("#erro-login"); if (el) { el.textContent = falhas.join(" · "); el.hidden = false; }
      return;
    }
    render();
    if (falhas.length) toast(falhas.join(" · "), true);
    else toast(DEMO ? "Demonstração · dados locais" : "Atualizado");
  } finally { btn.classList.remove("girando"); }
}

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
$("#btn-atualizar").addEventListener("click", atualizar);
$("#btn-ajustes").addEventListener("click", ajustes);
window.addEventListener("popstate", () => { const [a, s] = lerHash(); ir(a, { historico: false, sub: s }); });
window.addEventListener("scroll", () => $("#navbar").classList.toggle("rolou", scrollY > 36), { passive: true });
let rT = null;
window.addEventListener("resize", () => { clearTimeout(rT); rT = setTimeout(() => { if (aba !== "decisoes") render(); }, 200); });

// ---------- Início ----------
[aba, subAba] = lerHash();
history.replaceState(null, "", `${location.search}${hashDe(aba, subAba)}`);
render();
if (DEMO) atualizar();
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
    recarregou = true; location.reload();
  });
  navigator.serviceWorker.register("sw.js").then((r) => r.update()).catch(() => { });
}
