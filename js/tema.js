// Tema claro/escuro (v0.9.1). Script clássico no <head>: aplica a escolha salva antes da primeira
// pintura, para o app não piscar no tema errado. Sem escolha salva, o CSS segue o sistema.
// A escolha fica no aparelho fora do prefixo dos dados (como o tamanho do texto).
(function () {
  var t = null;
  try { t = localStorage.getItem("financas.tema"); } catch (e) { /* modo privado */ }
  if (t !== "claro" && t !== "escuro") return;
  document.documentElement.setAttribute("data-tema", t);
  var cor = t === "escuro" ? "#000000" : "#F2F2F7";
  var metas = document.querySelectorAll('meta[name="theme-color"]');
  for (var i = 0; i < metas.length; i++) metas[i].setAttribute("content", cor);
})();
