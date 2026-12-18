// v0.10: tela do mês montado pelo app (edicaoapp.js) enquanto o report do Cowork daquele mês não sai. Mesmo lugar
// e mesmos componentes das abas Cartão e Investimentos; um toque leva ao report anterior, que continua inteiro.
import { $, esc, mesCurto, mesLongo, estado, edicaoDe } from "./core.js";
import { chips, ligar, callout } from "./ui.js";
import { telaMes, telaParcelas } from "./cartao.js";
import { secaoAssinaturas } from "./assinaturas.js";
import { telaVisao, telaAcoes, telaRF } from "./investimentos.js";
import { secaoExecucao } from "./execucao.js";
import { secaoCripto } from "./cripto.js";

const SUBS = {
  cartao: [["app-mes", "Mês", (el, e) => telaMes(el, e)], ["app-fut", "Faturas futuras", (el, e) => telaParcelas(el, e, { noReport: true })],
    ["app-ass", "Assinaturas", (el) => secaoAssinaturas.render(el)]],
  investimentos: [["app-visao", "Visão", (el, e) => telaVisao(el, e)], ["app-acoes", "Ações", (el, e) => telaAcoes(el, e)], ["app-rf", "Renda fixa", (el, e) => telaRF(el, e)],
    ["app-exec", "Execução", (el) => secaoExecucao.render(el)], ["app-cripto", "Cripto", (el) => secaoCripto.render(el)]],
};
const ALIAS = { execucao: "app-exec", parcelas: "app-fut" };

/** Desenha a face com a edição do app. verReport() troca para o report anterior. */
export function renderMesApp(el, face, { titulo, sub, irSub, verReport }) {
  const e = edicaoDe(face), rep = estado.faces[face].edicao;
  const subs = SUBS[face], pedido = ALIAS[sub] || sub;
  const [k, , desenhar] = subs.find(([x]) => x === pedido) || subs[0];
  const fonte = face === "cartao" ? "da fatura do Nubank no Drive" : "do relatório consolidado da B3 no Drive";
  el.innerHTML = `<h1 class="large-title">${esc(titulo)}</h1>
    <p class="large-sub">${face === "cartao" ? "Fatura de " : "Fechamento de "}${esc(mesLongo(e.edicao))} · montado pelo app</p>
    ${callout("Sem esperar o report.", `Lido direto ${fonte}. O report do Cowork de ${esc(mesCurto(e.edicao))} entra aqui sozinho quando sair, com a análise.`)}
    ${rep ? `<button class="btn-texto" id="ver-report" style="margin:2px 0 8px">Ver report de ${esc(mesCurto(rep.edicao))} ›</button>` : ""}
    ${chips("mesapp", subs.map(([x, r]) => ({ k: x, rot: r })), k)}
    <div id="mesapp-corpo"></div>`;
  ligar(el, "mesapp", (x) => irSub(x));
  $("#ver-report", el)?.addEventListener("click", verReport);
  desenhar($("#mesapp-corpo", el), e);
}
