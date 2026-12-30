// v0.11: fatura em curso, no dia a dia. Responde três perguntas: quanto já foi, quanto falta para a meta e quanto dá
// para gastar por dia até fechar. Fonte: a fatura aberta do Open Finance (o banco manda uma vez por dia, com a compra
// aparecendo de um a dois dias depois). Por isso a conta por dia começa no dia seguinte à última compra conhecida,
// e não hoje: senão os dias ainda sem dado pareceriam dias sem gasto.
import { $, $$, esc, brl, mesCurto, estado, somaMeses, CFG, cicloMes, edicaoDe } from "./core.js";
import { linhas, kEixo } from "./charts.js";
import { metaDe, comprometido } from "./cartao.js";
import { categorizar } from "./taxonomia.js";
import { ranking, callout, acaoLinha, ligarIr } from "./ui.js";

const DIA = 864e5;
const p2 = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const num = (s) => { const [a, m, d] = s.split("-").map(Number); return Math.round(Date.UTC(a, m - 1, d) / DIA); };   // dia corrido, imune a horário de verão
const deNum = (n) => new Date(n * DIA).toISOString().slice(0, 10);
const dm = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const semanaDe = (s) => new Date(num(s) * DIA).toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" }).replace(".", "");
const parcela = (t) => +(String(t).match(/parcela\s+(\d+)\s*\/\s*\d+/i)?.[1] || 0);
const ehPagamento = (t) => /pagamento recebido|pagamento de fatura/i.test(String(t));
const ehNovo = ([, t]) => !ehPagamento(t) && parcela(t) <= 1;   // parcela 2 em diante já estava contratada
const dias = (n) => `${n} ${n === 1 ? "dia" : "dias"}`;
const mediana = (xs) => { const o = xs.slice().sort((a, b) => a - b), k = o.length >> 1; return o.length % 2 ? o[k] : (o[k - 1] + o[k]) / 2; };

/** Tudo o que a tela mostra, em uma conta só. null se não houver dado do ciclo de hoje. */
export function ritmo(hoje = new Date()) {
  const e = edicaoDe("cartao"), p = estado.pluggy; if (!e?.meta || !p) return null;
  const mes = cicloMes(hoje), fecha = CFG.ciclo.cartao.fechamento;
  const ab = (p.aberta || []).find((x) => x?.mes === mes && Array.isArray(x.linhas)); if (!ab) return null;
  const ini = num(`${somaMeses(mes, -1)}-${p2(fecha)}`), fim = num(`${mes}-${p2(fecha - 1)}`), N = fim - ini + 1;
  const novas = ab.linhas.filter(ehNovo).map(([d, t, v]) => ({ d, t, v: +v || 0 }));
  const banco = p.banco_em || (p.itens || []).find((i) => /nubank/i.test(i.banco || ""))?.atualizado || p.em;
  const ultima = novas.reduce((m, x) => (x.d > m ? x.d : m), "");
  // Até quando os gastos são conhecidos: a véspera da atualização do banco ou a última compra que chegou, o que for maior.
  const ate = Math.min(num(iso(hoje)), fim, Math.max(ini - 1, num(iso(new Date(banco))) - 1, ultima ? num(ultima) : 0));
  const passados = ate - ini + 1, restantes = fim - ate;
  const porDia = Array(N).fill(0), compras = Array.from({ length: N }, () => []);
  for (const x of novas) { const i = Math.max(0, Math.min(N - 1, num(x.d) - ini)); porDia[i] += x.v; compras[i].push(x); }
  const cp = comprometido(e, mes), meta = metaDe(e, mes);
  const gasto = novas.reduce((s, x) => s + x.v, 0), parcelas = cp.parcelas, total = gasto + parcelas, falta = meta - total;
  const cabe = Math.max(0, meta - parcelas), cotaDia = cabe / N;   // gasto novo que cabe na meta, por dia do ciclo
  const media = passados > 0 ? gasto / passados : 0;
  // Como costuma ser o fim do ciclo: o gasto novo dos mesmos últimos dias nas seis faturas fechadas mais recentes.
  const h = estado.historicoCartao || {};
  const finais = Object.keys(h).filter((m) => m < mes && h[m]?.l?.length).sort().slice(-6).map((m) => {
    const corte = num(`${m}-${p2(fecha - 1)}`) - restantes;
    return h[m].l.filter((x) => ehNovo(x) && x[0] && num(x[0].slice(0, 10)) > corte).reduce((s, x) => s + x[2], 0);
  });
  const proj = finais.length >= 3 && restantes > 0 ? { v: total + mediana(finais), de: total + Math.min(...finais), ate: total + Math.max(...finais), n: finais.length } : null;
  return { e, mes, meta, total, gasto, parcelas, falta, cotaDia, media, N, ini, fim, ate, passados, restantes, porDia, compras, proj, banco,
    podeDia: restantes > 0 ? falta / restantes : null,
    diasGastos: cotaDia > 0 ? gasto / cotaDia : null,                             // "gastou o que a meta dava para N dias"
    acaba: falta > 0 && media > 0 ? ate + Math.floor(falta / media) + 1 : null,   // dia em que a meta acaba, na média de até aqui
    atrasado: num(iso(hoje)) - ate };
}

/** Uma frase que conclui. Sempre em dias e reais. */
export function frase(r) {
  if (r.falta < 0) return `A meta de ${mesCurto(r.mes)} já passou em ${brl(-r.falta)}${r.restantes ? `, e faltam ${dias(r.restantes)} para fechar` : ""}`;
  if (!r.restantes) return `${mesCurto(r.mes)} fecha dentro da meta, com ${brl(r.falta)} de sobra`;
  const pode = `até ${brl(r.podeDia)} por dia fecham ${mesCurto(r.mes)} na meta`;
  if (r.diasGastos == null || r.passados < 3) return pode[0].toUpperCase() + pode.slice(1);
  const g = Math.round(r.diasGastos), dif = g - r.passados;
  if (dif >= 1) return `Em ${dias(r.passados)} você gastou o que a meta dava para ${g}. Agora, ${pode}`;
  if (dif <= -1) return `Você está ${dias(-dif)} abaixo do ritmo da meta: ${pode}`;
  return `No ritmo da meta: ${pode}`;
}
const estadoDe = (r) => (r.falta < 0 ? "neg" : r.diasGastos != null && r.passados >= 3 && r.diasGastos - r.passados >= 1 ? "alerta" : "pos");

/** Barra até a meta: parcelas (hachura), gasto novo e o vazio que falta; a marca é onde a meta esperava você. */
function barra(r) {
  const max = Math.max(r.total, r.meta) || 1, w = (v) => `${Math.max(0, Math.min(100, (v / max) * 100)).toFixed(2)}%`;
  const esperado = r.parcelas + r.cotaDia * r.passados, exc = Math.max(0, r.total - r.meta);
  return `<div class="rt-barra" role="img" aria-label="${esc(`${brl(r.total)} de ${brl(r.meta)}`)}">
    <div class="rt-trilho"><i class="rt-parc" style="width:${w(r.parcelas)}"></i><i class="rt-novo" style="width:${w(r.total - r.parcelas - exc)}"></i>${exc ? `<i class="rt-exc" style="width:${w(exc)}"></i>` : ""}</div>
    ${r.restantes ? `<b class="rt-hoje" style="left:${w(esperado)}"></b>` : ""}
  </div>
  <div class="rt-leg"><span><i class="rt-parc"></i>Parcelas ${brl(r.parcelas)}</span><span><i class="rt-novo"></i>Gasto novo ${brl(r.gasto)}</span>${r.restantes ? `<span><i class="rt-hoje"></i>Ritmo da meta ${brl(esperado)}</span>` : ""}</div>`;
}
const celulas = (r) => `<div class="rt-cel num">
  <div><span>${r.falta < 0 ? "Passou da meta" : "Falta para a meta"}</span><b class="${r.falta < 0 ? "neg" : ""}">${brl(Math.abs(r.falta))}</b></div>
  <div><span>Pode por dia</span><b>${r.restantes ? brl(Math.max(0, r.podeDia)) : "n/d"}</b></div>
  <div><span>Média até aqui</span><b>${brl(r.media)}</b></div></div>`;
function fonte(r) {
  const b = new Date(r.banco), quando = isNaN(b) ? "" : ` · banco atualizou ${dm(iso(b))} às ${p2(b.getHours())}h${p2(b.getMinutes())}`;
  return `${r.atrasado > 3 ? `<span class="chip warn">Parado há ${dias(r.atrasado)}</span> ` : ""}Compras até ${dm(deNum(r.ate))}${quando}`;
}

/** Cartão do Agora: a primeira coisa da tela. */
export function cardRitmo(r) {
  return `<button class="card mini rt-card" data-ir="explorar" data-sub="c-curso" aria-label="Abrir a fatura em curso">
    <div class="rt-cab"><span class="rotulo">Fatura em curso · ${mesCurto(r.mes)}</span><span class="rotulo">${r.restantes ? `fecha em ${dias(r.fim + 1 - (r.ate + r.atrasado))}` : "fechando"}</span></div>
    <div class="rt-total num"><b>${brl(r.total)}</b><span>de ${brl(r.meta)}</span></div>
    ${barra(r)}
    <p class="rt-frase ${estadoDe(r)}">${esc(frase(r))}.</p>
    ${celulas(r)}
    <p class="rt-fonte">${fonte(r)}</p>
  </button>`;
}

let verDias = 7;
/** Explorar › Cartão › Em curso. */
export function telaCurso(el) {
  const r = ritmo();
  if (!r) { el.innerHTML = `<div class="estado-face"><b>Sem compras da fatura de ${mesCurto(cicloMes())} ainda</b>O banco manda as compras uma vez por dia, um a dois dias depois. Toque em atualizar.</div>`; return; }
  const cats = {};
  for (const x of r.compras.flat()) { const c = categorizar(x.t); (cats[c] ||= { v: 0, n: 0 }).v += x.v; cats[c].n++; }
  const teto = Object.fromEntries((r.e.categorias || []).filter((c) => c.teto).map((c) => [c.nome, c.teto]));
  const lista = Object.entries(cats).filter(([, c]) => c.v > 0).sort((a, b) => b[1].v - a[1].v);
  const passou = lista.filter(([k, c]) => teto[k] && c.v > teto[k]);
  const idx = Array.from({ length: Math.max(0, r.passados) }, (_, i) => r.passados - 1 - i);
  const maxDia = Math.max(...r.porDia, r.cotaDia, 1);
  const semGasto = r.porDia.slice(0, Math.max(0, r.passados)).filter((v) => v <= 0).length, acimaCota = r.porDia.slice(0, Math.max(0, r.passados)).filter((v) => v > r.cotaDia).length;
  const datado = r.gasto + (estado.pluggy.aberta.find((x) => x.mes === r.mes).linhas.filter(([, t]) => !ehPagamento(t) && parcela(t) > 1).reduce((s, x) => s + (+x[2] || 0), 0));

  el.innerHTML = `
    <div class="eyebrow">Fatura em curso · ${mesCurto(r.mes)}</div>
    <h2 class="insight">${esc(frase(r))}</h2>
    <div class="card heroi">
      <div class="rotulo">Já comprometido, de ${brl(r.meta)}</div>
      <div class="valor num">${brl(r.total)}</div>
      ${barra(r)}
      ${celulas(r)}
      <p class="rt-fonte">${fonte(r)}</p>
    </div>
    <p class="rodape-secao num">Soma o gasto novo com todas as parcelas que caem nesta fatura. No app do Nubank aparece perto de ${brl(datado)}, porque ${brl(Math.max(0, r.total - datado))} em parcelas ainda vão entrar. "Pode por dia" vale de ${dm(deNum(Math.min(r.ate + 1, r.fim)))} a ${dm(deNum(r.fim))}.</p>
    <div class="card" style="margin-top:12px">${acaoLinha({ titulo: `Meta de ${mesCurto(r.mes)}: ${brl(r.meta)}`, texto: "Mudar a meta refaz a conta por dia.", botao: "Ajustar", ir: "estrategia", sub: "cartao" })}</div>

    <section class="secao">
      <div class="secao-cab"><h2>${r.falta < 0 ? "A linha já cruzou a meta" : r.acaba != null && r.acaba <= r.fim ? `Na média de até aqui, a meta acaba em ${dm(deNum(r.acaba))}` : "Na média de até aqui, fecha dentro da meta"}</h2></div>
      <div class="card"><div class="grafico" id="g-ritmo"></div><div class="leitura" id="l-ritmo"></div></div>
      ${r.proj ? `<p class="rodape-secao num">Projeção: se os últimos ${dias(r.restantes)} forem como nas suas ${r.proj.n} faturas anteriores, fecha perto de ${brl(r.proj.v)} (de ${brl(r.proj.de)} a ${brl(r.proj.ate)}).</p>` : ""}
    </section>

    ${lista.length ? `<section class="secao">
      <div class="secao-cab"><h2>${passou.length ? `${esc(passou[0][0])}${passou.length > 1 ? ` e mais ${passou.length - 1}` : ""} já ${passou.length > 1 ? "passaram" : "passou"} do teto do mês` : `${esc(lista[0][0])} puxa o gasto`}</h2></div>
      <div class="card">${ranking(lista.slice(0, 8).map(([k, c]) => ({ rot: k, sub: `${c.n} ${c.n === 1 ? "compra" : "compras"}${teto[k] ? ` · teto ${brl(teto[k])}` : ""}`, v: c.v, ref: teto[k] ?? null, txt: brl(c.v), estado: teto[k] ? (c.v > teto[k] ? "acima" : "dentro") : "" })), { refRot: "teto" })}</div>
      <p class="rodape-secao">Só gasto novo desta fatura, sem as parcelas antigas. A marca é o teto da categoria no mês.</p>
    </section>` : ""}

    ${idx.length ? `<section class="secao">
      <div class="secao-cab"><h2>${acimaCota} de ${dias(r.passados)} acima de ${brl(r.cotaDia)}</h2><span class="acessorio">cota diária da meta</span></div>
      <div class="lista rt-dias">${idx.slice(0, verDias).map((i) => {
        const d = deNum(r.ini + i), cs = r.compras[i].slice().sort((a, b) => b.v - a.v), v = r.porDia[i];
        const linha = `<span class="rt-d"><b>${dm(d)}</b><small>${semanaDe(d)}</small></span><span class="rt-dtr"><i class="${v > r.cotaDia ? "acima" : ""}" style="width:${Math.max(0, (v / maxDia) * 100).toFixed(1)}%"></i><b style="left:${((r.cotaDia / maxDia) * 100).toFixed(1)}%"></b></span><span class="rt-dv num">${cs.length ? brl(v) : "sem gasto"}</span>`;
        return cs.length ? `<details><summary>${linha}</summary>${cs.map((c) => `<div class="rt-compra"><span>${esc(c.t)}<small>${esc(categorizar(c.t))}</small></span><b class="num">${brl(c.v)}</b></div>`).join("")}</details>` : `<div class="rt-vazio">${linha}</div>`;
      }).join("")}</div>
      ${idx.length > 7 ? `<button class="btn-texto" id="rt-mais">${verDias > 7 ? "Mostrar só os últimos 7" : `Ver os ${idx.length} dias`}</button>` : ""}
      <p class="rodape-secao">Toque num dia para ver as compras. ${semGasto ? `${dias(semGasto)} sem gasto novo. ` : ""}Compra feita antes do dia ${CFG.ciclo.cartao.fechamento} que o Nubank jogou para esta fatura conta no primeiro dia.</p>
    </section>` : ""}`;

  ligarIr(el);
  $("#rt-mais", el)?.addEventListener("click", () => { verDias = verDias > 7 ? 7 : 99; telaCurso(el); });
  // Acumulado: você, o ritmo da meta e, tracejada, a projeção até o fechamento.
  let s = r.parcelas; const voce = [s, ...r.porDia.map((v, i) => (i < r.passados ? (s += v) : null))];
  const rot = Array.from({ length: r.N + 1 }, (_, i) => (i === 0 ? dm(deNum(r.ini)) : dm(deNum(r.ini + i - 1))));
  const series = [{ nome: "você", cor: "var(--face-cartao)", pts: voce }, { nome: "meta", cor: "var(--serie-neutra)", bench: true, pts: rot.map((_, i) => r.parcelas + r.cotaDia * i) }];
  if (r.proj) series.push({ nome: "projeção", cor: "var(--label-3)", pts: rot.map((_, i) => (i === Math.max(0, r.passados) ? r.total : i === r.N ? r.proj.v : null)) });
  linhas($("#g-ritmo", el), rot, series, { fmtEixo: kEixo, fmtFim: kEixo, rotulosFim: true, altura: 220, selecionado: Math.max(0, r.passados), aria: "Gasto acumulado na fatura em curso contra o ritmo da meta",
    aoSelecionar: (i) => {
      const v = voce[i], m = r.parcelas + r.cotaDia * i;
      $("#l-ritmo", el).innerHTML = `<div class="quando">${i === 0 ? "No início do ciclo" : `Até ${rot[i]}`}</div><div class="linhas num">${v != null ? `<span><b>${brl(v)}</b></span><span class="${v > m ? "neg" : "pos"}">${brl(Math.abs(v - m))} ${v > m ? "acima" : "abaixo"} do ritmo</span>` : `<span>ritmo da meta <b>${brl(m)}</b></span>`}</div>`;
    } });
}
