// Explorar · Cartão · Padrões (v0.9): o que a série inteira diz que um mês isolado não diz.
// Cada bloco responde uma pergunta, na ordem em que ela aparece (docs/DATAVIZ_BENCHMARK.md):
//  1. Este mês foi alto? -> posição na distribuição de todas as faturas (caso 17).
//  2. O que mudou? -> halteres média 12m × mês por categoria, ordenados pela diferença (casos 1 e 27).
//  3. Onde o gasto mora no ano? -> mapa de calor categoria × mês com totais na margem (caso 13).
//  4. Cada categoria está subindo? -> múltiplos pequenos com a média como referência (casos 6 e 40).
//  5. Há sazonalidade? -> anos sobrepostos no mesmo eixo jan-dez, rótulo na ponta (casos 5 e 37).
import { $, esc, brl, brlK, mesCurto, mesLongo } from "./core.js";
import { linhas, kEixo } from "./charts.js";
import { halteres, mapaCalor, multiplos, distribuicao } from "./viz.js";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const fK = (v) => (Math.abs(v) < 1000 ? brl(v) : brlK(v));
const CORES_ANO = ["var(--serie-1)", "var(--label-2)", "var(--label-3)"];

export function telaPadroes(el, e) {
  const fech = (e.serie || []).filter((s) => s.status === "fechado");
  if (fech.length < 4) { el.innerHTML = `<div class="estado-face"><b>Pouco histórico</b>Os padrões aparecem a partir de 4 faturas fechadas.</div>`; return; }
  const ult = fech[fech.length - 1], ult12 = fech.slice(-12);
  const cm = e.categorias_mes || {};
  const v = (cat, m) => cm[m]?.[cat] || 0;
  const cats12 = {};
  ult12.forEach((s) => Object.entries(cm[s.mes] || {}).forEach(([c, x]) => { if (c !== "Pagamento") cats12[c] = (cats12[c] || 0) + x; }));
  const topCats = Object.entries(cats12).sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const tot12 = Object.values(cats12).reduce((a, b) => a + b, 0) || 1;

  // 2. Halteres: só o que mudou de verdade (> R$ 100 contra a média), maiores diferenças primeiro.
  const mud = (e.categorias || []).filter((c) => Math.abs(c.valor - c.media_12m) >= 100)
    .sort((a, b) => Math.abs(b.valor - b.media_12m) - Math.abs(a.valor - a.media_12m)).slice(0, 8);
  const subiu = mud.filter((c) => c.valor > c.media_12m).reduce((s, c) => s + c.valor - c.media_12m, 0);
  const caiu = mud.filter((c) => c.valor < c.media_12m).reduce((s, c) => s + c.media_12m - c.valor, 0);

  // 5. Sazonalidade: um traço por ano (até 3), o ano corrente em cor, os anteriores em cinza.
  const anos = [...new Set(fech.map((s) => s.mes.slice(0, 4)))].slice(-3).reverse();
  const porAno = anos.map((a, k) => ({ nome: a, cor: CORES_ANO[k], fina: k > 0, pts: MESES.map((_, i) => fech.find((s) => s.mes === `${a}-${String(i + 1).padStart(2, "0")}`)?.fatura ?? null) }));
  const mediaAno = (sr) => { const xs = sr.pts.filter((x) => x != null); return xs.reduce((a, b) => a + b, 0) / (xs.length || 1); };
  // Comparação justa: mesmos meses nos dois anos.
  let compAno = "";
  if (porAno.length > 1) {
    const [a, b] = porAno, iguais = a.pts.map((x, i) => (x != null && b.pts[i] != null ? i : -1)).filter((i) => i >= 0);
    if (iguais.length >= 3) {
      const sa = iguais.reduce((s, i) => s + a.pts[i], 0), sb = iguais.reduce((s, i) => s + b.pts[i], 0);
      compAno = `Nos mesmos ${iguais.length} meses (${MESES[iguais[0]]} a ${MESES[iguais.at(-1)]}), ${a.nome} gastou <b class="${sa > sb ? "neg" : "pos"}">${sa > sb ? "+" : "−"}${Math.round(Math.abs(sa / sb - 1) * 100)}%</b> que ${b.nome} (${brlK(sa / iguais.length)} contra ${brlK(sb / iguais.length)} por mês).`;
    }
  }

  const top5 = topCats.slice(0, 5).reduce((s, c) => s + cats12[c], 0);
  el.innerHTML = `
    <div class="card heroi">
      <div class="rotulo">Fatura de ${mesLongo(ult.mes)} no seu histórico</div>
      <div class="valor num">${brl(ult.fatura)}</div>
      ${distribuicao(fech.map((s) => s.fatura), ult.fatura, { fmt: brlK, rotAtual: mesCurto(ult.mes), unidade: "meses" })}
    </div>

    ${mud.length ? `<section class="secao">
      <div class="secao-cab"><h2>O que mudou em ${mesCurto(ult.mes)}</h2><span class="acessorio">vs média 12m</span></div>
      <div class="card">
        ${halteres(mud.map((c) => ({ rot: c.nome, sub: c.teto ? `teto ${brlK(c.teto)}` : c.natureza && c.natureza !== c.nome ? c.natureza : "", a: c.media_12m, b: c.valor })), { fmt: fK, rotA: "média 12m", rotB: mesCurto(ult.mes), maiorMelhor: false })}
      </div>
      <p class="rodape-secao num">Subiram ${brl(subiu)} e caíram ${brl(caiu)} contra a média: saldo <b class="${subiu > caiu ? "neg" : "pos"}">${subiu > caiu ? "+" : "−"}${brl(Math.abs(subiu - caiu))}</b>. Só categorias que mudaram mais de R$ 100.</p>
    </section>` : ""}

    <section class="secao">
      <div class="secao-cab"><h2>Mapa dos 12 meses</h2><span class="acessorio">${mesCurto(ult12[0].mes)} a ${mesCurto(ult.mes)}</span></div>
      <div class="card">
        ${mapaCalor(topCats.slice(0, 9), ult12.map((s) => ({ k: s.mes, rot: MESES[+s.mes.slice(5) - 1] })), v, { fmt: brlK, rotMaiorCol: "pico" })}
      </div>
      <p class="rodape-secao num">Quanto mais forte o azul, maior o gasto. Em cima, o total de cada mês; à direita, o de cada categoria. As 5 maiores somam ${Math.round((top5 / tot12) * 100)}% do gasto dos 12 meses.</p>
    </section>

    <section class="secao">
      <div class="secao-cab"><h2>Tendência por categoria</h2><span class="acessorio">12 meses</span></div>
      <div class="card">
        ${multiplos(topCats.slice(0, 6).map((c) => ({ nome: c, pts: ult12.map((s) => v(c, s.mes)) })), { fmt: fK, rotRef: "média 12m" })}
      </div>
      <p class="rodape-secao">Cada quadro destaca uma categoria; as outras ficam em cinza ao fundo, na mesma escala. O tracejado é a média; o número de baixo compara o último mês com ela.</p>
    </section>

    ${porAno.length ? `<section class="secao">
      <div class="secao-cab"><h2>Ano contra ano</h2><span class="acessorio">fatura fechada</span></div>
      <div class="card"><div class="grafico" id="g-saz"></div><div class="leitura" id="l-saz"></div></div>
      <p class="rodape-secao num">${compAno || `Média de ${porAno[0].nome}: ${brlK(mediaAno(porAno[0]))}/mês.`} Mesmo eixo de janeiro a dezembro: o que se repete no mesmo mês é sazonal; o que só aparece num ano é pontual.</p>
    </section>` : ""}

    <p class="rodape-secao">Faturas fechadas de ${mesCurto(fech[0].mes)} a ${mesCurto(ult.mes)} (${fech.length}). Categorias pela taxonomia do report.</p>`;

  if (porAno.length) {
    const leg = $("#l-saz", el);
    linhas($("#g-saz", el), MESES, porAno, {
      altura: 200, fmtEixo: kEixo, rotulosFim: true, fmtFim: brlK, aria: "Fatura por mês, um traço por ano",
      selecionado: Math.max(0, porAno[0].pts.findLastIndex((x) => x != null)),
      aoSelecionar: (i) => {
        leg.innerHTML = `<div class="quando">${esc(MESES[i])}</div><div class="linhas num">${porAno.map((a) => `<span>${a.nome} <b>${a.pts[i] != null ? brl(a.pts[i]) : "—"}</b></span>`).join("")}</div>`;
      },
    });
  }
}
