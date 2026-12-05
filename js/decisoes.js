// Decisões: tudo que os reports pedem de volta, das duas faces, num lugar só.
// Cada resposta é declaração sua e volta para o Drive; o report seguinte reconcilia
// (cartão: aplica a classificação; investimentos: confere contra a aba Negociações da B3).
// v0.3: anel, chips com contagem, linha do tempo (benchmark "Placar do Time").
// v0.4: menu nativo quando há muitas opções, nota recolhida, racional repetido some, link direto para um item.
import { $, $$, esc, mesCurto, dataCurta, estado, responder, pendencias, FACES, ICONE } from "./core.js";
import { chips, ligar, anel, timeline } from "./ui.js";

const NOME = { cartao: "Cartão", investimentos: "Investimentos" };
const CHIP = { VENDER: "neg", COMPRAR: "pos", CLASSIFICAR: "warn", DECIDIR: "tint", MONITORAR: "warn", SUBIR: "warn", INFORMAR: "", RESPONDER: "", MANTER: "" };
const MAX_BOTOES = 5;   // acima disso, menu nativo (Android abre o seletor do sistema)
let filtro = "pendentes";

/** sub: "cartao" | "investimentos" | "pendentes" | "todas" | "<face>:<id>" (abre direto no item). */
export function renderDecisoes(el, sub) {
  let alvo = null;
  if (sub && sub.includes(":")) { alvo = sub; filtro = "pendentes"; }
  else if (sub && ["cartao", "investimentos", "pendentes", "todas"].includes(sub)) filtro = sub;

  const blocos = FACES.map((f) => ({ f, e: estado.faces[f].edicao })).filter((b) => b.e?.registro?.length);
  const ativos = (e) => e.registro.filter((i) => !i.acompanhar);
  const total = blocos.reduce((s, b) => s + ativos(b.e).length, 0);
  const pend = blocos.reduce((s, b) => s + pendencias(b.f), 0);
  const respondido = (f, e, i) => !!(estado.registro[f][e.edicao] || {})[i.id]?.valor;
  const visivel = (f, e, i) => filtro === "todas" || filtro === f || (filtro === "pendentes" && (!respondido(f, e, i) || `${f}:${i.id}` === alvo));

  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px">
      <div><h1 class="large-title">Decisões</h1>
      <p class="large-sub" id="dec-total">${total ? (pend ? `${pend} de ${total} sem resposta` : "Tudo respondido") : "Nada pendente"}</p></div>
      <div id="dec-anel" style="margin-bottom:16px">${anel(total ? (total - pend) / total : 1, { tam: 56, rotulo: "Decisões respondidas", texto: `${total - pend}/${total}` })}</div>
    </div>
    ${total ? chips("sel-dec", [
      { k: "pendentes", rot: "Pendentes", n: pend },
      { k: "todas", rot: "Todas", n: total },
      ...blocos.map(({ f, e }) => ({ k: f, rot: NOME[f], n: ativos(e).length })),
    ], filtro) : ""}
    ${blocos.map(({ f, e }) => {
      const reg = estado.registro[f][e.edicao] || {};
      const itens = ativos(e).filter((i) => visivel(f, e, i));
      const acomp = filtro === "pendentes" ? [] : e.registro.filter((i) => i.acompanhar);
      if (!itens.length && !acomp.length) return "";
      let racAnterior = null;
      return `<section class="secao" style="margin-top:12px">
        <div class="secao-cab"><h2>${NOME[f]}</h2><span class="acessorio" id="dec-${f}">${mesCurto(e.edicao)} · ${pendencias(f)} pendentes</span></div>
        ${itens.map((i) => {
          const r = reg[i.id] || {};
          const base = `data-f="${f}" data-ed="${e.edicao}" data-id="${esc(i.id)}"`;
          let ctrl;
          if (i.tipo === "opcoes" && i.opcoes.length > MAX_BOTOES) {
            ctrl = `<div class="menu"><select id="s-${f}-${esc(i.id)}" ${base} data-campo="valor" aria-label="Categoria de ${esc(i.item)}">
                <option value="">Escolher…</option>${i.opcoes.map((o) => `<option ${r.valor === o ? "selected" : ""}>${esc(o)}</option>`).join("")}
              </select></div>`;
          } else if (i.tipo === "opcoes") {
            ctrl = `<div class="opcoes" role="group" aria-label="${esc(i.item)}">${i.opcoes.map((o) => `<button ${base} data-v="${esc(o)}" class="${r.valor === o ? "sel" : ""}" aria-pressed="${r.valor === o}">${esc(o)}</button>`).join("")}</div>`;
          } else {
            ctrl = `<label class="campo" for="v-${esc(i.id)}">${esc(i.rotulo_campo || "Resposta")}</label><input id="v-${esc(i.id)}" ${base} data-campo="valor" value="${esc(r.valor || "")}" autocomplete="off" inputmode="${/R\$|valor/i.test(i.rotulo_campo || "") ? "decimal" : "text"}">`;
          }
          const mostraRac = i.racional && i.racional !== racAnterior; racAnterior = i.racional;
          return `<div class="reg ${r.valor ? "feito" : ""}" id="reg-${f}-${esc(i.id)}">
            <div class="cab"><span class="chip ${CHIP[i.ordem] ?? ""}">${esc(i.ordem)}</span><b>${esc(i.item)}</b><span class="ref num">${esc(i.referencia)}</span></div>
            ${mostraRac ? `<div class="rac">${esc(i.racional)}</div>` : `<div style="height:10px"></div>`}
            ${ctrl}
            <details class="nota" ${r.nota ? "open" : ""}><summary>${r.nota ? "Nota" : "Adicionar nota"}</summary>
              <textarea id="n-${f}-${esc(i.id)}" ${base} data-campo="nota" aria-label="Nota" placeholder="${f === "investimentos" ? "Ex.: vendi 100 a R$ 17,30 em 09/09" : "Ex.: é a mensalidade do curso"}">${esc(r.nota || "")}</textarea></details>
            <div class="quando">${r.em ? "Atualizado em " + dataCurta(r.em) : ""}</div>
          </div>`;
        }).join("")}
        ${acomp.length ? `<div class="rotulo-grupo">Acompanhando · sem resposta agora</div>
          <div class="lista">${acomp.map((i) => `<details class="cel"><summary>
            <div class="principal"><div class="t">${esc(i.item)} <span class="chip warn">${esc((i.ordem || "").toLowerCase())}</span></div>
              <div class="d num">${esc([i.situacao, i.referencia].filter(Boolean).join(" · "))}</div></div>${ICONE.chev}</summary>
            <div class="mais">${esc(i.racional || "O report reavalia quando o evento acontecer.")}</div></details>`).join("")}</div>` : ""}
        ${e.registro_nota ? `<p class="rodape-secao">${esc(e.registro_nota)}</p>` : ""}
      </section>`;
    }).join("") || `<div class="estado-face"><b>${total ? (filtro === "pendentes" ? "Tudo respondido" : "Nada neste filtro") : "Sem decisões nesta edição"}</b>${total ? "As respostas estão no histórico abaixo." : "Quando um report pedir uma resposta sua, ela aparece aqui."}</div>`}
    ${historico(blocos)}`;

  const marcar = (f, id) => {
    const r = estado.registro[f][estado.faces[f].edicao.edicao]?.[id];
    const card = document.getElementById(`reg-${f}-${id}`);
    card.classList.toggle("feito", !!r?.valor);
    card.querySelector(".quando").textContent = r?.em ? "Atualizado em " + dataCurta(r.em) : "";
    const p = blocos.reduce((s, b) => s + pendencias(b.f), 0);
    const ef = document.getElementById(`dec-${f}`); if (ef) ef.textContent = `${mesCurto(estado.faces[f].edicao.edicao)} · ${pendencias(f)} pendentes`;
    document.getElementById("dec-total").textContent = p ? `${p} de ${total} sem resposta` : "Tudo respondido";
    document.getElementById("dec-anel").innerHTML = anel(total ? (total - p) / total : 1, { tam: 56, rotulo: "Decisões respondidas", texto: `${total - p}/${total}` });
    const n = $('[data-grupo="sel-dec"] [data-k="pendentes"] .n', el); if (n) n.textContent = p;
  };
  ligar(el, "sel-dec", (k) => { filtro = k; renderDecisoes(el); });
  $$(".opcoes button", el).forEach((b) => b.addEventListener("click", () => {
    const { f, ed, id, v } = b.dataset;
    const novo = estado.registro[f][ed]?.[id]?.valor === v ? "" : v;
    b.parentElement.querySelectorAll("button").forEach((x) => { const s = x === b && !!novo; x.classList.toggle("sel", s); x.setAttribute("aria-pressed", s); });
    responder(f, ed, id, "valor", novo); marcar(f, id);
  }));
  $$("select[data-id]", el).forEach((s) => s.addEventListener("change", () => {
    const { f, ed, id } = s.dataset;
    responder(f, ed, id, "valor", s.value); marcar(f, id);
  }));
  $$("input[data-id], textarea[data-id]", el).forEach((x) => x.addEventListener("input", () => {
    const { f, ed, id, campo } = x.dataset;
    responder(f, ed, id, campo, x.value.trim()); marcar(f, id);
  }));

  if (alvo) {
    const card = document.getElementById(`reg-${alvo.replace(":", "-")}`);
    if (card) requestAnimationFrame(() => { card.scrollIntoView({ block: "center", inline: "nearest" }); card.classList.add("destaque"); });
  }
}

/** Linha do tempo das respostas desta edição, mais recente primeiro. */
function historico(blocos) {
  const itens = [];
  for (const { f, e } of blocos) {
    const reg = estado.registro[f][e.edicao] || {};
    for (const i of e.registro) {
      const r = reg[i.id];
      if (r?.valor && r.em) itens.push({ em: r.em, t: `${i.item}: ${r.valor}`, d: `${NOME[f]} · ${i.ordem.toLowerCase()}${r.nota ? " · " + r.nota : ""}` });
    }
  }
  if (!itens.length) return "";
  itens.sort((a, b) => b.em.localeCompare(a.em));
  return `<section class="secao">
    <div class="secao-cab"><h2>Histórico</h2><span class="acessorio">${itens.length} ${itens.length === 1 ? "resposta" : "respostas"}</span></div>
    <div class="card">${timeline(itens.slice(0, 12).map((i) => ({ quando: dataCurta(i.em), t: i.t, d: i.d })))}</div>
    <p class="rodape-secao">Respostas vão para o Drive e entram na reconciliação do próximo report.</p>
  </section>`;
}
