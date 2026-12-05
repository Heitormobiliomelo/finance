// Estratégia: o único lugar onde você decide algo. Premissas de investimento (alocação-alvo, bandas,
// aporte, retornos) e a meta do cartão. O resto do app só lê: reports, explorar e execução vêm dos dados.
import { $, $$, estado } from "./core.js";
import { telaPremissas } from "./investimentos.js";
import { telaOrcamento } from "./cartao.js";

export function renderEstrategia(el, sub, irSub) {
  const lado = sub === "cartao" ? "cartao" : "investimentos";
  el.innerHTML = `<h1 class="large-title">Estratégia</h1>
    <p class="large-sub">O que só você define. Fica salvo no Drive e o Cowork usa no próximo report.</p>
    <div class="seg" role="tablist" aria-label="Estratégia">
      <button role="tab" data-lado="investimentos" aria-selected="${lado === "investimentos"}">Investimentos</button>
      <button role="tab" data-lado="cartao" aria-selected="${lado === "cartao"}">Meta do cartão</button>
    </div>
    <div id="est-corpo"></div>`;
  $$("[data-lado]", el).forEach((b) => b.addEventListener("click", () => irSub(b.dataset.lado === "cartao" ? "cartao" : null)));
  const corpo = $("#est-corpo", el);
  const e = estado.faces[lado].edicao;
  if (!e) { corpo.innerHTML = `<div class="estado-face"><b>Sem edição carregada</b>Toque em atualizar para buscar no Drive.</div>`; return; }
  (lado === "cartao" ? telaOrcamento : telaPremissas)(corpo, e);
}
