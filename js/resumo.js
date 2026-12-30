// Agora: o painel que responde em 5 segundos "o que faço agora, por quê e o que vem depois".
// Estrutura da skill guia-visual-apple (tile escuro + brief 2x2 + anel) com a densidade do benchmark
// "Placar do Time": cards com seletor interno, alertas com "Ver", faixa da semana.
// v0.4 (menos carga): título do tile é a própria ação; dois indicadores acionáveis; alertas top 3;
// sobe e desce saiu daqui (foi para as faces).
import { $, esc, brl, brlD, brlK, brlMil, pct, pp, cls, clsGasto, n1, mesCurto, mesLongo, somaMeses, ICONE, estado, atraso, CFG, edicaoEsperada, FACES, edicaoDe } from "./core.js";
import { sparkline, barras, kEixo } from "./charts.js";
import { bullet } from "./viz.js";
import { chips, segCard, ligar, anel, brief, semana, alerta } from "./ui.js";
import { faixa } from "./investimentos.js";
import { projecaoPlano, metaDe, proximoMes, horizonte, compromissos, mesAlvo } from "./cartao.js";
import { situacao, estadoPluggy, confirmarEnvio, blocoNubank, ligarNubank } from "./dados.js";
import { ultimoReport } from "./report.js";
import { proximaTarefa } from "./tarefas.js";
import { ritmo, cardRitmo } from "./ritmo.js";

// Seleções dentro da página (não mudam de tela).
const sel = { cartao: "mes", invest: "mes", alertas: "todos", alertasTodos: false, integ: "valor" };

export function renderResumo(el, ir) {
  const hoje = new Date();
  const data = hoje.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const c = estado.faces.cartao, i = estado.faces.investimentos;
  const ms = marcos(hoje);

  el.innerHTML = `
    <h1 class="large-title">Agora</h1>
    <p class="large-sub">${esc(data.charAt(0).toUpperCase() + data.slice(1))}</p>

    ${(() => { const r = ritmo(); return r ? `${cardRitmo(r)}<div style="height:12px"></div>` : ""; })()}
    ${painelAgora(c, i, ms)}

    <div class="card" style="margin-top:12px">
      ${semana(hoje, ms)}
      <div class="lista" style="margin-top:8px;background:transparent">${ms.slice(0, 2).map((m) => `<div class="cel" style="padding-left:4px;padding-right:4px"><div class="principal"><div class="t">${esc(m.t)}</div><div class="d">${esc(m.d)}</div></div><div class="direita num" style="color:var(--label-2)">${esc(m.quando)}</div></div>`).join("")}</div>
    </div>

    <section class="secao"><div class="secao-cab"><h2>Visão geral</h2></div>
      ${cardCartao(c)}
      ${cardInvest(i)}
      <div class="bento">${miniCards(c, i)}</div>
    </section>

    ${secaoAlertas(c, i)}
    ${secaoIntegrada(c, i)}`;

  el.querySelectorAll("[data-ir]").forEach((b) => b.addEventListener("click", (ev) => { ev.stopPropagation(); ir(b.dataset.ir, b.dataset.sub || null); }));
  const re = () => renderResumo(el, ir);
  ligar(el, "sel-cartao", (k) => { sel.cartao = k; re(); });
  ligar(el, "sel-invest", (k) => { sel.invest = k; re(); });
  ligar(el, "sel-alertas", (k) => { sel.alertas = k; sel.alertasTodos = false; re(); });
  ligar(el, "sel-integ", (k) => { sel.integ = k; re(); });
  $("#alertas-mais", el)?.addEventListener("click", () => { sel.alertasTodos = !sel.alertasTodos; re(); });
  $("#agora-arquivo", el)?.addEventListener("change", (ev) => { const f = ev.target.files?.[0]; if (f) confirmarEnvio(f, null); ev.target.value = ""; });
  ligarNubank(el);
  desenharIntegrada(el, c, i);
}

// ---------- Painel "Agora" (tile escuro) ----------
// v0.7: nada para confirmar. A prioridade é, nesta ordem: uma entrada que só você pode trazer (o .xlsx da B3,
// porque a B3 não tem API para pessoa física) ou o Open Finance parado; depois, um report novo para ler.
function prioridade(c, i, ms) {
  if (estado.inventario) {
    for (const f of CFG.fontes.filter((x) => x.obrigatoria)) {
      const s = situacao(f);
      const automatica = f.id === "nubank" && estadoPluggy().status === "ativa";
      if (s.atraso > 0 && !automatica) return { tipo: "entrada", f, s };
    }
  }
  const ep = estadoPluggy();
  if (ep.status === "parada" || ep.status === "erro") return { tipo: "pluggy", ep };
  for (const f of ["investimentos", "cartao"]) { const r = ultimoReport(f); if (r && !r.lido) return { tipo: "report", face: f, r }; }
  return null;
}

function painelAgora(c, i, ms) {
  const p = prioridade(c, i, ms);
  const m0 = ms[0];
  const proximo = m0 ? `${esc(m0.t)}, ${esc(m0.quando)}.` : "Sem marcos próximos.";
  if (p?.tipo === "entrada") {
    const mes = mesLongo(somaMeses(p.s.ultimo || p.s.esp, 1));
    return `<div class="tile-escuro">
      <div class="agora-cab"><div><div class="eyebrow">Única coisa que depende de você · ${esc(p.f.origem)}</div><h2>Enviar ${esc(p.f.nome.toLowerCase())} de ${esc(mes)}</h2></div></div>
      ${brief({ fazer: p.f.id === "nubank" ? "Um dos dois botões abaixo: importar o CSV da fatura fechada ou, no computador, religar a autorização do Google." : esc(p.f.passos.slice(0, 2).join(" ")), porque: p.f.id === "b3_mensal" ? "A B3 não oferece API para pessoa física: este arquivo é a única entrada manual do mês." : "Sem esse arquivo o report do mês não sai.", objetivo: `Report de ${esc(mes)} montado sozinho a partir do arquivo.`, proximo: p.f.id === "nubank" ? `Religada a autorização, as próximas faturas chegam sozinhas depois do dia ${CFG.ciclo.cartao.fechamento}.` : p.f.id === "b3_mensal" ? "No computador, basta deixar em Downloads: a sincronização diária sobe ao Drive. Ou envie por aqui." : "Pode salvar o arquivo em qualquer pasta do Drive: o app acha pelo nome e organiza." })}
      ${p.f.id === "nubank" ? blocoNubank(true) : `<div class="acoes-tile"><label class="btn-acao" for="agora-arquivo">Enviar arquivo</label><input id="agora-arquivo" type="file" accept="${esc(p.f.tipos.join(","))}" hidden>
        ${p.f.link ? `<a class="btn-texto claro" href="${esc(p.f.link.url)}" target="_blank" rel="noopener">${esc(p.f.link.rotulo)}</a>` : ""}</div>`}
    </div>`;
  }
  if (p?.tipo === "pluggy") {
    return `<div class="tile-escuro">
      <div class="agora-cab"><div><div class="eyebrow">Open Finance</div><h2>${p.ep.status === "erro" ? "Conexão com erro" : `Sincronização parada há ${Math.round(p.ep.dias)} dias`}</h2></div></div>
      ${p.ep.status === "erro"
        // v0.9.10: conexão de banco com erro se resolve no Meu Pluggy; religar o Google não adianta.
        ? brief({ fazer: `Abra o <b>Meu Pluggy</b> (meu.pluggy.ai) e reconecte ${esc(p.ep.conexao.map((e) => e.item).join(", "))} (login no próprio banco).`, porque: `A sincronização rodou, mas o banco recusou: ${esc(p.ep.conexao.map((e) => e.erro).join("; "))}.`, objetivo: "Fatura e saldos voltando a entrar todo dia às 7h30, sem upload.", proximo })
        : brief({ fazer: "Ligue o computador na tomada: a sincronização roda sozinha ao entrar no Windows. Se não voltar, toque nele em <b>Religar autorização do Google</b>.", porque: "O mais comum é o computador ter ficado desligado, dormindo ou na bateria; mais raro, a autorização do Google caiu.", objetivo: "Fatura e saldos voltando a entrar todo dia às 7h30, sem upload.", proximo })}
      ${blocoNubank(true)}
    </div>`;
  }
  if (p?.tipo === "report") {
    const nome = p.face === "cartao" ? "cartão" : "investimentos";
    return `<div class="tile-escuro">
      <div class="agora-cab"><div><div class="eyebrow">Report novo · ${esc(nome)} · ${esc(mesLongo(p.r.mes))}</div><h2>${esc(p.r.titulo || `O report de ${nome} de ${mesCurto(p.r.mes)} chegou`)}</h2></div></div>
      <p class="tile-texto">O mesmo report do e-mail, por seções. Nada a confirmar: a execução é conferida na B3.</p>
      <button class="btn-acao" data-ir="${p.face}">Ler o report</button>
    </div>`;
  }
  const ult = ["investimentos", "cartao"].map((f) => ({ f, r: ultimoReport(f) })).filter((x) => x.r);
  const pt = proximaTarefa();
  return `<div class="tile-escuro">
    <div class="agora-cab"><div><div class="eyebrow">Em dia</div><h2>Nada depende de você agora</h2></div>${anel(1, { tam: 52, rotulo: "Entradas em dia", texto: "✓" })}</div>
    ${ult.length ? `<div class="tile-lista">${ult.map((x) => `<button class="tile-linha" data-ir="${x.f}"><span>${x.f === "cartao" ? "Cartão" : "Investimentos"} · ${esc(mesCurto(x.r.mes))}</span><b>${esc(x.r.titulo || "Abrir o report")}</b></button>`).join("")}</div>` : ""}
    <p class="tile-texto">${pt ? `Próxima tarefa: <b>${esc(pt.t)}</b>, ${esc(pt.chip)}.` : `Próximo: ${proximo}`}</p>
    <button class="btn-texto claro" data-ir="tarefas">Ver todas as tarefas ›</button>
  </div>`;
}

// ---------- Cards por face, com seletor interno ----------
function cardCartao(st) {
  const e = edicaoDe("cartao");
  if (!e) return cardVazio("cartao", "Cartão", st.erro);
  const f = e.fatura, meta = metaDe(e, e.edicao);
  const fech = (e.serie || []).filter((s) => s.status === "fechado").slice(-12);
  const valor = sel.cartao === "mes" ? f.atual : f.media_12m;
  const gap = valor - meta;
  const acima = fech.filter((s) => s.fatura > metaDe(e, s.mes)).length;
  const varAnt = sel.cartao === "mes" && f.anterior ? f.atual / f.anterior - 1 : null;
  return `<div class="card" style="margin-top:0">
    <div class="card-cab"><h3><span class="icone-face cartao">${ICONE.cartao}</span>Cartão</h3>${segCard("sel-cartao", [["mes", mesCurto(e.edicao)], ["12m", "12m"]], sel.cartao)}</div>
    <button class="mini" data-ir="${sel.cartao === "mes" ? "cartao" : "estrategia"}" data-sub="${sel.cartao === "mes" ? "" : "cartao"}" aria-label="Abrir Cartão">
      <div class="tile-corpo" style="margin-top:0">
        <div><div class="rotulo">${sel.cartao === "mes" ? "Fatura fechada" : "Média de 12 meses"}</div>
          <div class="valor num" style="font:600 calc(28px * var(--esc))/calc(34px * var(--esc)) var(--font-rounded)">${brl(valor)}</div>
          <div class="linha num"><span class="${clsGasto(gap)}">${brlD(gap)}</span> vs meta de ${brlMil(meta)}${sel.cartao === "12m" ? ` · ${acima} de ${fech.length} acima` : ""}</div>
          ${varAnt != null ? `<div class="linha num"><span class="${clsGasto(varAnt)}">${varAnt > 0 ? "▲" : "▼"} ${Math.round(Math.abs(varAnt) * 100)}%</span> vs ${mesCurto(somaMeses(e.edicao, -1))}</div>` : ""}</div>
        ${sparkline(fech.map((s) => s.fatura), { ref: meta, cor: "var(--face-cartao)" })}
      </div>
      ${bullet({ valor, meta, fmt: brlK, rotuloMeta: "meta", compacto: true })}
    </button>
    ${aviso("cartao")}
  </div>`;
}

function cardInvest(st) {
  const e = edicaoDe("investimentos");
  if (!e) return cardVazio("investimentos", "Investimentos", st.erro);
  const p = e.patrimonio || {};
  const cons = (e.cards || []).find((x) => x.id === "consolidado");
  let acc = 1;
  const twr = [0, ...(st.serie || []).slice(-12).filter((r) => r.r_consolidado != null).map((r) => ((acc *= 1 + r.r_consolidado) - 1) * 100)];
  const varP = p.atual != null && p.anterior != null ? p.atual - p.anterior : null;
  const ultS = (st.serie || []).find((r) => r.mes === e.edicao);
  const cdiMes = ultS?.cdi != null ? ultS.cdi * 100 : null;
  const gap = cons && cons.carteira_pct != null && cons.benchmark_pct != null ? cons.carteira_pct - cons.benchmark_pct : null;
  const corpo = sel.invest === "mes"
    ? `<div class="rotulo">Patrimônio B3</div><div class="valor num" style="font:600 calc(28px * var(--esc))/calc(34px * var(--esc)) var(--font-rounded)">${brl(p.atual)}</div>
       <div class="linha num">${varP != null ? `<span class="${cls(varP)}">${brlD(varP)}</span> · ` : ""}${p.twr_mes_pct != null ? `TWR <span class="${cls(p.twr_mes_pct)}">${pct(p.twr_mes_pct)}</span>` : "rendimento e TWR com o report"}${cdiMes != null ? ` · CDI ${pct(cdiMes)}` : ""}</div>
       ${cdiMes != null && p.twr_mes_pct != null ? `<div class="linha num"><span class="${cls(p.twr_mes_pct - cdiMes)}">${pp(p.twr_mes_pct - cdiMes)}</span> vs CDI no mês</div>` : ""}`
    : `<div class="rotulo">Consolidado vs ${esc(cons?.benchmark_nome || "CDI")} · ${esc(cons?.janela || "12m")}</div><div class="valor num" style="font:600 calc(28px * var(--esc))/calc(34px * var(--esc)) var(--font-rounded)">${pct(cons?.carteira_pct, 1)}</div>
       <div class="linha num"><span class="${cls(gap)}">${pp(gap)}</span> vs ${pct(cons?.benchmark_pct, 1)}</div>`;
  return `<div class="card">
    <div class="card-cab"><h3><span class="icone-face invest">${ICONE.invest}</span>Investimentos</h3>${segCard("sel-invest", [["mes", mesCurto(e.edicao)], ["12m", "12m"]], sel.invest)}</div>
    <button class="mini" data-ir="${sel.invest === "mes" ? "investimentos" : "explorar"}" data-sub="${sel.invest === "mes" ? "" : "i-historico"}" aria-label="Abrir Investimentos">
      <div class="tile-corpo" style="margin-top:0"><div>${corpo}</div>${sparkline(twr, { ref: 0, cor: "var(--face-invest)" })}</div>
    </button>
    ${aviso("investimentos")}
  </div>`;
}

function miniCards(c, i) {
  // Só indicadores que levam a uma ação: quanto dezembro fecha com o plano atual e quanto as parcelas liberam.
  const out = [];
  const ec = edicaoDe("cartao");
  if (ec && !ritmo()) {   // com a fatura em curso no topo, "livre" e "projetado" já estão lá
    const pr = projecaoPlano(ec), gap = pr.total - pr.meta;
    out.push(mini("cartao", "simular", `${mesLongo(pr.mes).split(" ")[0].replace(/^./, (x) => x.toUpperCase())} projetado`, brl(pr.total), `${gap > 0 ? brl(gap) + " acima" : brl(-gap) + " abaixo"} da meta de ${brlMil(pr.meta)}${pr.ajustado ? " · seu plano" : " · na média"}`, gap > 0 ? "neg" : "pos"));
    const fut = compromissos(ec);
    const hz = horizonte(ec), jan = fut.filter((p) => p.mes > ec.edicao && p.mes <= hz);
    const pico = jan.reduce((a, p) => (!a || p.parcelas > a.parcelas ? p : a), null), fim = fut.find((p) => p.mes === hz);
    const alvo = mesAlvo(ec), proxFat = fut.find((p) => p.mes >= alvo);
    if (proxFat) out.push(mini("cartao", "parcelas", `Livre em ${mesCurto(proxFat.mes)}`, brl(Math.max(0, metaDe(ec, proxFat.mes) - proxFat.valor)), `para gasto novo; ${brl(proxFat.valor)} ${proxFat.lancado ? "já gastos ou contratados" : "já contratados"}`, "pos"));
    else if (pico && fim) out.push(mini("cartao", "parcelas", `Libera até ${mesCurto(hz)}`, brl(pico.parcelas - fim.parcelas), "por mês, se não virar consumo"));
  }
  return out.join("");
}
const mini = (ir, sub, rot, v, linha, c = "") => `<button class="card mini" data-ir="${ir}" data-sub="${sub}">
  <div class="rotulo">${esc(rot)}</div><div class="valor num ${c}">${v}</div><div class="linha">${esc(linha)}</div></button>`;

function cardVazio(face, nome, erro) {
  return `<div class="card"><div class="card-cab"><h3><span class="icone-face ${face === "cartao" ? "cartao" : "invest"}">${face === "cartao" ? ICONE.cartao : ICONE.invest}</span>${nome}</h3></div>
    <div class="linha" style="font:var(--t-subhead);color:var(--label-2)">${erro ? esc(erro) : "Sem edição carregada. Toque em atualizar."}</div></div>`;
}

/** Aviso de dados defasados no card da face (substitui o alerta "info" da lista). */
function aviso(face) {
  const a = atraso(face), e = estado.faces[face].edicao;
  if (!a || !e) return "";
  return `<div style="margin-top:10px"><span class="chip warn">Dados até ${mesCurto(e.edicao)} · ${a} ${a === 1 ? "mês" : "meses"} de atraso</span></div>`;
}

// ---------- Alertas (com filtro por face e botão "Ver") ----------
const PESO = { crit: 0, warn: 1, info: 2 };
function alertas(c, i) {
  const out = [];
  const ec = edicaoDe("cartao"), ei = i.edicao;   // números do cartão: a edição mais nova; efetividade e cards: só o report
  if (ec) {
    (ec.categorias || []).filter((k) => k.teto && k.media_12m > k.teto).sort((a, b) => b.media_12m / b.teto - a.media_12m / a.teto).slice(0, 3)
      .forEach((k) => out.push({ face: "cartao", nivel: k.media_12m > 2 * k.teto ? "crit" : "warn", t: `${esc(k.nome)} ${n1(k.media_12m / k.teto)}x o teto`, d: `média 12m ${brl(k.media_12m)} · teto ${brl(k.teto)} · excesso ${brl(k.media_12m - k.teto)}/mês`, ir: "cartao", sub: "simular" }));
    const div = (ec.natureza || []).find((n) => n.id === "diversos");
    if (div && div.valor / ec.fatura.atual > 0.05) out.push({ face: "cartao", nivel: "warn", t: `Diversos em ${Math.round((div.valor / ec.fatura.atual) * 100)}% da fatura`, d: "teto de 5% · veja os lançamentos sem categoria", ir: "explorar", sub: "c-gastos" });
  }
  if (ei) {
    (ei.efetividade?.itens || []).filter((k) => /NÃO|NAO/.test(k.status)).forEach((k) => out.push({ face: "investimentos", nivel: "crit", t: `${esc(k.papel)} não executado`, d: esc(k.recomendado), ir: "investimentos", sub: "acoes" }));
    (ei.cards || []).filter((k) => k.carteira_pct != null && k.benchmark_pct != null && k.carteira_pct < k.benchmark_pct)
      .forEach((k) => out.push({ face: "investimentos", nivel: "warn", t: `${esc(k.rotulo)} ${pp(k.carteira_pct - k.benchmark_pct)}`, d: `vs ${esc(k.benchmark_nome)} · ${esc(k.janela)}`, ir: "investimentos", sub: "visao" }));
    (ei.alocacao_rf || []).forEach((a) => {
      const f = faixa(a.alvo); if (!f || f.min == null) return;
      if (a.pct_rf > f.max || a.pct_rf < f.min) out.push({ face: "investimentos", nivel: "warn", t: `${esc(a.indexador)} ${a.pct_rf > f.max ? "acima" : "abaixo"} do alvo`, d: `${n1(a.pct_rf)}% da RF · alvo ${esc(a.alvo)}`, ir: "investimentos", sub: "rf" });
    });
  }
  // Entradas na nuvem: falta de arquivo obrigatório ou relatório atrás da última entrada.
  if (estado.inventario) {
    CFG.fontes.filter((f) => f.obrigatoria).forEach((f) => {
      const s = situacao(f), face = f.face;
      if (s.atraso > 0) out.push({ face, nivel: "crit", t: `Falta ${esc(f.nome.toLowerCase())} de ${mesCurto(somaMeses(s.ultimo, 1))}`, d: `${esc(f.origem)} · prazo já passou; toque para ver onde baixar`, ir: "dados" });
      // v0.10: o app lê o arquivo novo sozinho; só avisa se ainda não leu (o report do Cowork não é mais pré-requisito).
      const ed = edicaoDe(face)?.edicao;
      if (s.ultimo && ed && s.ultimo > ed) out.push({ face, nivel: "warn", t: `${mesCurto(s.ultimo)} na nuvem, app em ${mesCurto(ed)}`, d: `toque em atualizar: o app lê o arquivo novo sozinho, sem esperar o report${estado.faces[face].erroApp ? ` · ${esc(estado.faces[face].erroApp)}` : ""}`, ir: "dados" });
    });
  }
  // Open Finance: erro, parada ou consentimento perto de vencer.
  const ep = estadoPluggy();
  if (ep.status === "erro") out.push({ face: "cartao", nivel: "warn", t: "Open Finance com erro", d: esc(ep.conexao.map((e) => e.item).join(", ")) + " · as outras conexões seguiram", ir: "dados" });
  if (ep.dados?.length) out.push({ face: "cartao", nivel: "warn", t: "Fatura não conferiu com o Open Finance", d: "conexão boa, não precisa reconectar · o sync tenta de novo amanhã; se persistir, exporte o CSV", ir: "dados" });
  if (ep.status === "parada") out.push({ face: "cartao", nivel: "warn", t: `Open Finance parado há ${Math.round(ep.dias)} dias`, d: "PC desligado ou autorização do Google caída: ligue o PC ou toque em Religar autorização do Google nele", ir: "dados" });
  if (ep.diasVence != null && ep.diasVence < 30) out.push({ face: "cartao", nivel: ep.diasVence < 7 ? "crit" : "warn", t: `Consentimento do Open Finance vence em ${Math.max(0, Math.round(ep.diasVence))} dias`, d: "renove no Meu Pluggy", ir: "dados" });
  return out.sort((a, b) => PESO[a.nivel] - PESO[b.nivel]);
}
function secaoAlertas(c, i) {
  const todos = alertas(c, i);
  if (!todos.length) return "";
  const n = (f) => todos.filter((a) => a.face === f).length;
  const lista = todos.filter((a) => sel.alertas === "todos" || a.face === sel.alertas);
  const vis = sel.alertasTodos ? lista : lista.slice(0, 3);
  return `<section class="secao">
    <div class="secao-cab"><h2>Alertas</h2><span class="acessorio">mais graves primeiro</span></div>
    ${chips("sel-alertas", [{ k: "todos", rot: "Todos", n: todos.length }, { k: "cartao", rot: "Cartão", n: n("cartao") }, { k: "investimentos", rot: "Investimentos", n: n("investimentos") }], sel.alertas)}
    <div class="lista">${vis.map(alerta).join("") || `<div class="cel"><div class="principal"><div class="t">Nada aqui</div></div></div>`}
      ${lista.length > 3 ? `<button class="mais-btn" id="alertas-mais">${sel.alertasTodos ? "Mostrar menos" : `Mostrar todos (${lista.length})`}</button>` : ""}</div>
  </section>`;
}

// ---------- Cartão × carteira ----------
function cruzar(c, i) {
  if (!c.edicao || !i.serie?.length) return null;
  const fat = Object.fromEntries((edicaoDe("cartao").serie || []).filter((s) => s.status === "fechado").map((s) => [s.mes, s.fatura]));
  const rows = i.serie.filter((r) => fat[r.mes] != null && r.rendimento_brl != null).slice(-12);
  if (rows.length < 3) return null;
  const meses = rows.map((r) => ({ mes: r.mes, fatura: fat[r.mes], rend: r.rendimento_brl, fluxo: r.fluxo_brl }));
  const soma = (k) => meses.reduce((s, m) => s + (m[k] || 0), 0);
  return { meses, fatMed: soma("fatura") / meses.length, rendMed: soma("rend") / meses.length, cobertura: soma("rend") / soma("fatura"), fluxo: soma("fluxo") };
}

function secaoIntegrada(c, i) {
  const x = cruzar(c, i);
  if (!x) return "";
  return `<section class="secao">
    <div class="secao-cab"><h2>Cartão × carteira</h2>${segCard("sel-integ", [["valor", "R$"], ["pct", "%"]], sel.integ)}</div>
    <div class="card">
      <div class="eyebrow">Quanto o rendimento cobre</div>
      <div class="insight num" style="margin-bottom:0">${Math.round(x.cobertura * 100)}% da fatura <span class="insight-per">em ${x.meses.length} meses</span></div>
      <div class="ponte num" style="margin-top:12px;padding-top:12px">
        <div><span>Fatura média</span><b>${brlK(x.fatMed)}</b></div>
        <div><span>Rendimento médio</span><b>${brlK(x.rendMed)}</b></div>
        <div><span>${x.fluxo < 0 ? "Saídas da B3" : "Aportes na B3"} em ${x.meses.length}m</span><b class="${x.fluxo < 0 ? "neg" : ""}">${brlK(Math.abs(x.fluxo))}</b></div>
      </div>
      <div class="grafico" id="g-integ"></div>
      <div class="leitura" id="l-integ"></div>
      <div class="legenda">${sel.integ === "valor"
        ? `<span><i style="background:var(--serie-3)"></i>Parte paga pelo rendimento</span><span><i style="background:var(--serie-neutra)"></i>Resto da fatura</span>`
        : `<span><i style="background:var(--serie-3)"></i>Rendimento ÷ fatura, por mês</span>`}</div>
    </div>
    <p class="rodape-secao">Rendimento = resultado de mercado da carteira B3, sem aportes. Fluxo da B3 = aportes menos resgates no período; resgates viram reserva ou consumo, e o app não atribui ao cartão.</p>
  </section>`;
}

function desenharIntegrada(el, c, i) {
  const x = cruzar(c, i), g = $("#g-integ", el);
  if (!x || !g) return;
  const ler = (k) => {
    const m = x.meses[k];
    $("#l-integ", el).innerHTML = `<div class="quando">${mesLongo(m.mes)}</div><div class="linhas num"><span>Fatura <b>${brl(m.fatura)}</b></span><span>Rendimento <b class="${cls(m.rend)}">${brlD(m.rend)}</b></span><span style="color:var(--label-2)">cobre ${m.fatura ? Math.round((m.rend / m.fatura) * 100) : 0}%</span></div>`;
  };
  if (sel.integ === "valor") {
    const pago = (m) => Math.max(0, Math.min(m.rend, m.fatura));
    barras(g, x.meses.map((m) => ({ rotulo: mesCurto(m.mes), estilo: "cheia", partes: [{ v: pago(m), cor: "var(--serie-3)" }, { v: m.fatura - pago(m), cor: "var(--serie-neutra)" }] })), {
      fmtEixo: kEixo, altura: 180, aria: "Fatura do cartão por mês, com a parte paga pelo rendimento da carteira", aoSelecionar: ler,
      rotuloSel: (k) => { const m = x.meses[k]; return m.rend > 0 ? `rendimento cobre ${Math.round((pago(m) / m.fatura) * 100)}%` : "mês sem rendimento"; },
      classeRotulo: (k) => (x.meses[k].rend > 0 ? "pos" : "neg"),
    });
  } else {
    barras(g, x.meses.map((m) => ({ rotulo: mesCurto(m.mes), estilo: "cheia", partes: [{ v: (m.rend / m.fatura) * 100, cor: "var(--serie-3)" }] })), {
      meta: x.cobertura * 100, metaRotulo: "média", fmtEixo: (v) => Math.round(v) + "%", altura: 170, aria: "Cobertura da fatura pelo rendimento, por mês", aoSelecionar: ler,
    });
  }
}

/** Ciclo operacional dos dois reports (config.ciclo), ordenado pela data. */
function marcos(hoje) {
  const C = CFG.ciclo, itens = [];
  const base = new Date(hoje.toDateString());
  const prox = (dia) => { const d = new Date(hoje.getFullYear(), hoje.getMonth(), dia); if (d < base) d.setMonth(d.getMonth() + 1); return d; };
  const fmt = (d) => { const dd = Math.round((d - base) / 864e5); return dd === 0 ? "hoje" : dd === 1 ? "amanhã" : d.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", ""); };
  // Marco já cumprido (o relatório do mês já existe, a entrada já está na nuvem) passa para o mês seguinte.
  const add = (dia, t, d, face, report = false, feito = null) => {
    let dt = prox(dia);
    if (feito && feito(dt)) { dt = new Date(dt); dt.setMonth(dt.getMonth() + 1); }
    const q = fmt(dt);
    itens.push({ dt, t, d: typeof d === "function" ? d(dt) : d, quando: q, frase: q === "hoje" || q === "amanhã" ? q : `em ${q}`, face, report });
  };
  const temEdicao = (face) => (dt) => (estado.faces[face].edicao?.edicao || "") >= edicaoEsperada(face, dt);
  const amDe = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
  const naNuvem = (id, desloc) => (dt) => { const f = CFG.fontes.find((x) => x.id === id); return !!(f && estado.inventario && situacao(f).porMes[somaMeses(amDe(dt), desloc)]); };
  add(C.cartao.fechamento, "Fatura do cartão fecha", estadoPluggy().status === "ativa" ? "Chega sozinha pelo Open Finance" : "Exportar o CSV da fatura fechada", "cartao", false, naNuvem("nubank", 0));
  add(C.cartao.report, "Report do cartão", (dt) => `Fatura de ${mesCurto(edicaoEsperada("cartao", dt))}`, "cartao", true, temEdicao("cartao"));
  add(C.investimentos.lembrete, "Lembrete de investimentos", "Baixar o relatório consolidado da B3", "investimentos", false, naNuvem("b3_mensal", -1));
  add(C.investimentos.report, "Report de investimentos", (dt) => `Fechamento de ${mesCurto(edicaoEsperada("investimentos", dt))}`, "investimentos", true, temEdicao("investimentos"));
  return itens.sort((a, b) => a.dt - b.dt);
}
