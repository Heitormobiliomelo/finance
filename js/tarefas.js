// Tarefas: tudo o que ainda depende de você, com prazo e se é preciso agir HOJE.
// Cada tarefa responde o quê, por quê, como, quando e onde; o status sai dos dados (inventário do Drive,
// _sync_pluggy.json, reports lidos, registro do report), nunca de uma marcação manual.
// Grupos: Agora (precisa de você hoje) · Próximas (com data) · Automáticas (só se falhar) · Quando quiser.
import { $, $$, esc, brlK, brlMil, mesCurto, mesLongo, somaMeses, dataCurta, dataDia, estado, CFG, atraso, edicaoEsperada, abrirSheet, emit, edicaoDe } from "./core.js";
import { situacao, estadoPluggy, janelaTxt, confirmarEnvio, religar } from "./dados.js";
import { ultimoReport } from "./report.js";
import { ACAO, conferirExecucao } from "./execucao.js";
import { metaDe, mesAlvo } from "./cartao.js";

const DIA = 864e5;
const base = (d = new Date()) => new Date(d.toDateString());
const diasAte = (dt, hoje = base()) => Math.round((base(dt) - hoje) / DIA);
const dataTxt = (dt) => dt.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "");
const emDias = (n) => (n <= 0 ? "hoje" : n === 1 ? "amanhã" : `em ${n} dias`);
const fonte = (id) => CFG.fontes.find((f) => f.id === id);

/** Lista de tarefas, já ordenada. nivel: crit | warn (precisam de você) · tint (novo) · pos | "" (nada a fazer). */
export function tarefas(hoje = new Date()) {
  const out = [];
  const ep = estadoPluggy();
  const temInv = !!estado.inventario;

  // 1. Relatório da B3: a única entrada manual recorrente.
  const fb3 = fonte("b3_mensal");
  if (fb3 && temInv) {
    const s = situacao(fb3), p = s.proxima;
    const t = { id: "b3", t: "Relatório consolidado da B3", grupo: "proximas", nivel: "", ordem: p ? p.dt : null,
      ficha: {
        oque: "Baixar o Excel do relatório consolidado do mês que fechou.",
        porque: "É a única fonte de posições, renda fixa, proventos e negociações: alimenta o report do dia 5, o Explorar e a conferência da Execução. A B3 não dá API a pessoa física e o login pede código, então não dá para automatizar.",
        como: fb3.passos,
        quando: `Dias ${fb3.disponivel.dia} a ${fb3.disponivel.ate} do mês seguinte; o report de investimentos sai no dia ${CFG.ciclo.investimentos.report}.`,
        onde: "Área do Investidor B3 (site ou app). No PC, deixe em Downloads; no celular, Compartilhar › Finanças.",
      },
      acoes: [{ tipo: "link", rotulo: fb3.link.rotulo, url: fb3.link.url }, { tipo: "arquivo", rotulo: "Enviar arquivo", accept: fb3.tipos.join(",") }] };
    if (s.atraso > 0) {
      const falta = somaMeses(s.ultimo, 1);
      Object.assign(t, { grupo: "agora", nivel: "crit", chip: "Atrasada", linha: `Falta ${mesLongo(falta)}: o prazo era o dia ${fb3.disponivel.ate}. Sem ele, o report do mês fica parado.` });
    } else if (p && s.porMes[p.mes]) {
      const prox = { mes: somaMeses(p.mes, 1), dt: new Date(p.dt.getFullYear(), p.dt.getMonth() + 1, p.dt.getDate()), ate: new Date(p.ate.getFullYear(), p.ate.getMonth() + 1, p.ate.getDate()) };
      Object.assign(t, { ordem: prox.dt, nivel: "pos", chip: dataTxt(prox.dt), linha: `${mesCurto(p.mes)} já na nuvem · ${mesCurto(prox.mes)} ${janelaTxt(prox)}` });
    } else if (p && base(hoje) >= base(p.dt)) {
      const n = diasAte(p.ate, base(hoje));
      Object.assign(t, { grupo: "agora", nivel: "warn", chip: n <= 0 ? "Vence hoje" : `Até dia ${p.ate.getDate()}`, linha: `${mesLongo(p.mes)} já saiu na B3. Prazo: ${dataTxt(p.ate)} (${emDias(n)}).` });
    } else if (p) {
      const n = diasAte(p.dt, base(hoje));
      Object.assign(t, { nivel: n <= 3 ? "tint" : "", chip: n <= 3 ? emDias(n) : dataTxt(p.dt), linha: `${mesCurto(p.mes)} ${janelaTxt(p)} · último na nuvem: ${mesCurto(s.ultimo)}` });
    }
    out.push(t);
  }

  // 2. Fatura do Nubank: automática com o Open Finance; manual só como plano B.
  const fnu = fonte("nubank");
  if (fnu && temInv) {
    const s = situacao(fnu), p = s.proxima, auto = ep.status === "ativa";
    const t = { id: "nubank", t: "Fatura do Nubank", grupo: auto ? "auto" : "proximas", nivel: auto ? "pos" : "", ordem: p ? p.dt : null,
      ficha: {
        oque: "A fatura fechada do cartão (CSV) no Drive.",
        porque: `Base do report do cartão (dia ${CFG.ciclo.cartao.report}) e do julgamento da meta do mês.`,
        como: ["Com o Open Finance ativo: nada. A tarefa diária do PC grava o CSV no Drive depois do fechamento.",
          "Plano B: app do Nubank › Cartão › fatura fechada › Exportar fatura (CSV) › Compartilhar › Finanças, ou Importar aqui."],
        quando: `Fecha no dia ${fnu.disponivel.dia}; precisa estar no Drive até o dia ${fnu.disponivel.ate}.`,
        onde: "Automático no PC (tarefa \"Financas - Open Finance\"). Manual: app do Nubank.",
      },
      acoes: [{ tipo: "nubank", rotulo: "Importar extrato do Nubank" }] };
    if (s.atraso > 0) {
      Object.assign(t, { grupo: "agora", nivel: "crit", chip: "Atrasada", linha: `A fatura de ${mesLongo(somaMeses(s.ultimo, 1))} não chegou (prazo: dia ${fnu.disponivel.ate}). Importe o CSV ou religue a autorização no PC.` });
      t.acoes.push({ tipo: "religar", rotulo: "Religar autorização do Google" });
    } else if (auto) Object.assign(t, { chip: "Automática", linha: p ? `Chega sozinha · ${mesCurto(p.mes)} ${janelaTxt(p)}` : "Chega sozinha pelo Open Finance" });
    else Object.assign(t, { nivel: "warn", chip: p ? dataTxt(p.ate) : "Manual", linha: `Sem o Open Finance, importe o CSV${p ? ` de ${mesCurto(p.mes)} ${janelaTxt(p)}` : ""}.` });
    out.push(t);
  }

  // 3. Sincronização no PC (Open Finance + Downloads + autorização do Google).
  if (ep.status !== "possivel") {
    const parada = ep.status === "parada";
    out.push({ id: "sync", t: "Sincronização no computador", grupo: parada ? "agora" : "auto", nivel: parada ? "warn" : "pos",
      chip: parada ? `Parada há ${Math.round(ep.dias)} dias` : "Ativa",
      linha: parada ? "Ligue o PC na tomada. Se continuar parada, toque em Religar autorização do Google nele." : ep.nuvem ? `Cartão pela nuvem, ${dataCurta(ep.p.nuvem_em)}; saldos e Downloads pelo PC, ${dataCurta(ep.p.em)}` : `Sincronizou ${dataCurta(ep.p.em)}`,
      ficha: {
        oque: "Manter rodando a tarefa diária do PC: busca fatura, saldos e posições no Open Finance e sobe ao Drive o que você deixou em Downloads.",
        porque: "Sem ela, a fatura do Nubank e o relatório da B3 deixado em Downloads não chegam ao Drive.",
        como: ["No dia a dia: nada; basta o PC ser ligado de vez em quando.", "Se parar: ligue o PC (a tarefa também roda ao entrar no Windows).", "Se seguir parada: no PC, Religar autorização do Google. Ela só cai se for revogada, se a senha mudar ou após 6 meses sem uso."],
        quando: "Todo dia às 07:30 e ao entrar no Windows. O app avisa depois de 2 dias sem sincronizar.",
        onde: "No computador: botão Religar (abre o renovador) ou tools\\configurar_pluggy.ps1 -Renovar.",
      },
      acoes: [{ tipo: "religar", rotulo: "Religar autorização do Google" }] });
  }

  // 4. Consentimento e conexões do Open Finance.
  if (ep.p) {
    const erro = ep.conexao.length, dv = ep.diasVence;
    const t = { id: "consent", t: "Consentimento do Open Finance", grupo: "proximas", nivel: "", ordem: ep.vence ? new Date(ep.vence) : null,
      ficha: {
        oque: `Renovar no Meu Pluggy o consentimento dos ${(ep.p.itens || []).length} bancos conectados.`,
        porque: "O consentimento vale 12 meses; vencido, fatura, saldos e posições param de chegar.",
        como: ["Meu Pluggy › Conexões › renovar cada banco (login no próprio banco).", "Se a renovação criar uma conexão nova, rode tools\\configurar_pluggy.ps1 para trocar o Item ID."],
        quando: ep.vence ? `Até ${dataDia(ep.vence)}; o app avisa 30 dias antes.` : "Uma vez por ano.",
        onde: "Meu Pluggy (navegador).",
      },
      acoes: [{ tipo: "link", rotulo: "Abrir o Meu Pluggy", url: "https://meu.pluggy.ai" }] };
    if (erro) Object.assign(t, { grupo: "agora", nivel: "warn", chip: "Com erro", linha: `Reconecte ${ep.conexao.map((e) => e.item).join(", ")} no Meu Pluggy; as outras conexões seguiram.` });
    else if (dv != null && dv < 30) Object.assign(t, { grupo: "agora", nivel: dv < 7 ? "crit" : "warn", chip: `Vence ${emDias(Math.max(0, Math.round(dv)))}`, linha: `Renove antes de ${dataDia(ep.vence)} para a fatura não parar.` });
    else Object.assign(t, { nivel: "", chip: ep.vence ? mesCurto(String(ep.vence).slice(0, 7)) : "Anual", linha: ep.vence ? `Válido até ${dataDia(ep.vence)} (${Math.round(dv)} dias)` : "Renovação anual" });
    out.push(t);
  }

  // 5. Reports: ler o que chegou; se o Cowork atrasar, conferir a tarefa dele.
  const reps = ["investimentos", "cartao"].map((f) => ({ f, r: ultimoReport(f), a: atraso(f), nome: f === "cartao" ? "cartão" : "investimentos" }));
  const novos = reps.filter((x) => x.r && !x.r.lido), atrasados = reps.filter((x) => x.a > 0);
  const proxRep = reps.map((x) => { const d = CFG.ciclo[x.f].report, dt = new Date(hoje.getFullYear(), hoje.getMonth(), d); if (base(dt) <= base(hoje)) dt.setMonth(dt.getMonth() + 1); return { ...x, dt }; }).sort((a, b) => a.dt - b.dt);
  out.push({ id: "reports", t: "Ler os reports", grupo: atrasados.length || novos.length ? "agora" : "proximas", ordem: proxRep[0].dt,
    nivel: atrasados.length ? "warn" : novos.length ? "tint" : "",
    chip: atrasados.length ? "Cowork atrasado" : novos.length ? (novos.length > 1 ? `${novos.length} novos` : "Novo") : dataTxt(proxRep[0].dt),
    linha: atrasados.length ? `O report de ${atrasados.map((x) => `${x.nome} de ${mesCurto(edicaoEsperada(x.f))}`).join(" e ")} não saiu. Confira a tarefa agendada no Cowork.`
      : novos.length ? `${novos.map((x) => `${x.nome[0].toUpperCase() + x.nome.slice(1)} de ${mesCurto(x.r.mes)}`).join(" e ")} chegou e ainda não foi aberto.`
      : `Próximos: ${proxRep.map((x) => `${x.nome} em ${dataTxt(x.dt)}`).join(" · ")}`,
    ficha: {
      oque: "Ler os reports do mês, por seções, aqui no app (os mesmos do e-mail).",
      porque: "É onde estão o insight do mês, as recomendações e a efetividade do que foi feito.",
      como: ["Abra a aba Cartão ou Investimentos: capa, depois seção a seção.", "Se um report não sair no dia, abra o Cowork e rode a tarefa agendada do report."],
      quando: `Investimentos no dia ${CFG.ciclo.investimentos.report}; cartão no dia ${CFG.ciclo.cartao.report}.`,
      onde: "Abas Cartão e Investimentos.",
    },
    acoes: (novos.length ? novos : reps).map((x) => ({ tipo: "ir", rotulo: `Abrir ${x.nome}`, ir: x.f })) });

  // 6. Ordens do report de investimentos: execução é sua, conferência é do app.
  const ei = estado.faces.investimentos.edicao;
  if (ei) {
    const ordens = (ei.registro || []).filter((it) => ACAO[it.ordem]);
    const xs = estado.b3 && Object.keys(estado.b3).length ? conferirExecucao(ei, estado.b3) : null;
    const feitas = xs ? xs.filter((x) => x.feito).length : null, aguardando = xs && !xs[0]?.depois?.length;
    out.push({ id: "ordens", t: "Ordens do report de investimentos", grupo: "livre", nivel: feitas && feitas === ordens.length ? "pos" : "",
      chip: !ordens.length ? "Nenhuma" : !xs || aguardando ? `${ordens.length} ${ordens.length === 1 ? "ordem" : "ordens"}` : `${feitas} de ${ordens.length} feitas`,
      linha: ordens.length ? `${ordens.length} ${ordens.length === 1 ? "recomendada" : "recomendadas"} em ${mesCurto(ei.edicao)}. Execute se concordar; o app confere sozinho na B3 do mês seguinte.` : `O report de ${mesCurto(ei.edicao)} não pediu compra nem venda.`,
      ficha: {
        oque: "Executar na corretora, total ou parcialmente, as compras e vendas recomendadas.",
        porque: "A recomendação só vira resultado se for executada; o report seguinte mede a efetividade, inclusive do que não foi feito.",
        como: ["Leia a seção de ações do report.", "Execute na XP, respeitando o teto de R$ 20 mil de vendas de ações por mês (ETF não tem isenção).", "Cripto direta (Nubank Cripto) não passa pela B3: registre a compra em Explorar › Investimentos › Cripto.", "Não precisa confirmar nada: a seção Execução lê a aba Negociações da B3."],
        quando: `Depois do report do dia ${CFG.ciclo.investimentos.report}, quando quiser.`,
        onde: "Corretora (XP). Conferência: Investimentos › Execução.",
      },
      acoes: [{ tipo: "ir", rotulo: "Ver a Execução", ir: "investimentos", sub: "execucao" }] });
  }

  // 7. Estratégia: a única decisão do app, quando você quiser.
  const prem = estado.config?.premissas, ec = edicaoDe("cartao");
  out.push({ id: "estrategia", t: "Estratégia", grupo: "livre", nivel: "", chip: "Quando quiser",
    linha: [prem?.atualizado_em ? `Premissas de ${new Date(prem.atualizado_em).toLocaleDateString("pt-BR")}` : "Premissas no padrão", ec ? `meta do cartão ${brlMil(metaDe(ec, mesAlvo(ec)))}/mês` : null].filter(Boolean).join(" · "),
    ficha: {
      oque: "Mudar a alocação-alvo, as bandas, o aporte ou a meta do cartão.",
      porque: "É a única decisão que o app pede; o Cowork usa no report seguinte e diz quando uma recomendação contraria uma premissa.",
      como: ["Aba Estratégia › Investimentos ou Meta do cartão.", "Salva no aparelho na hora e no Drive em seguida."],
      quando: "Quando mudar de ideia. Não há prazo.",
      onde: "Aba Estratégia.",
    },
    acoes: [{ tipo: "ir", rotulo: "Abrir a Estratégia", ir: "estrategia" }] });

  out.forEach((t) => { if (t.linha) t.linha = t.linha[0].toUpperCase() + t.linha.slice(1); });
  const G = { agora: 0, proximas: 1, auto: 2, livre: 3 }, N = { crit: 0, warn: 1, tint: 2 };
  return out.sort((a, b) => G[a.grupo] - G[b.grupo] || (N[a.nivel] ?? 3) - (N[b.nivel] ?? 3) || (a.ordem || Infinity) - (b.ordem || Infinity));
}

/** Tarefas que precisam de você hoje (badge da navbar). */
export const pendentesAgora = () => (estado.inventario || estado.pluggy ? tarefas().filter((t) => t.grupo === "agora" && (t.nivel === "crit" || t.nivel === "warn")).length : 0);

/** A próxima coisa a fazer (para o Agora): a primeira pendente ou a próxima com data. */
export function proximaTarefa() {
  const ts = tarefas();
  // Ler os reports já aparece no tile do Agora: a "próxima" é a próxima ação sua com prazo.
  return ts.find((t) => t.grupo === "agora") || ts.filter((t) => t.grupo === "proximas" && t.ordem && t.id !== "reports").sort((a, b) => a.ordem - b.ordem)[0] || null;
}

const CHIP = { crit: "neg", warn: "warn", tint: "tint", pos: "pos", "": "" };
const ICON = { crit: "!", warn: "!", tint: "•", pos: "✓", "": "" };
const GRUPOS = [
  ["agora", "Para fazer agora", "precisa de você"],
  ["proximas", "Próximas", "com data"],
  ["auto", "Automáticas", "só se falharem"],
  ["livre", "Quando quiser", "sem prazo"],
];

function ficha(f) {
  const como = Array.isArray(f.como) ? `<ol class="passos-lista">${f.como.map((p) => `<li>${esc(p)}</li>`).join("")}</ol>` : `<p>${esc(f.como)}</p>`;
  return `<dl class="ficha">
    <div><dt>O quê</dt><dd>${esc(f.oque)}</dd></div>
    <div><dt>Por quê</dt><dd>${esc(f.porque)}</dd></div>
    <div><dt>Como</dt><dd>${como}</dd></div>
    <div><dt>Quando</dt><dd>${esc(f.quando)}</dd></div>
    <div><dt>Onde</dt><dd>${esc(f.onde)}</dd></div>
  </dl>`;
}
function botoes(t, primeiro = true) {
  return `<div class="tarefa-acoes">${t.acoes.map((a, k) => {
    const c = k === 0 && primeiro ? "btn-primario" : "btn-secundario";
    if (a.tipo === "link") return `<a class="${c}" href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.rotulo)}</a>`;
    if (a.tipo === "arquivo" || a.tipo === "nubank") return `<label class="${c}">${esc(a.rotulo)}<input type="file" data-tarefa-arq accept="${esc(a.accept || ".csv,text/csv")}" hidden></label>`;
    if (a.tipo === "religar") return `<button class="${c}" data-tarefa-religar>${esc(a.rotulo)}</button>`;
    return `<button class="${c}" data-tarefa-ir="${esc(a.ir)}" data-sub="${esc(a.sub || "")}">${esc(a.rotulo)}</button>`;
  }).join("")}</div>`;
}
function ligarAcoes(raiz, antes = () => { }) {
  $$("[data-tarefa-arq]", raiz).forEach((i) => i.addEventListener("change", (ev) => { const f = ev.target.files?.[0]; ev.target.value = ""; if (f) { antes(); confirmarEnvio(f, null); } }));
  $$("[data-tarefa-religar]", raiz).forEach((b) => b.addEventListener("click", () => { antes(); religar(); }));
  $$("[data-tarefa-ir]", raiz).forEach((b) => b.addEventListener("click", () => { antes(); emit("ir", { aba: b.dataset.tarefaIr, sub: b.dataset.sub || null }); }));
}

export function renderTarefas(el) {
  const ts = tarefas();
  const agora = ts.filter((t) => t.grupo === "agora"), precisa = agora.filter((t) => t.nivel === "crit" || t.nivel === "warn");
  const prox = ts.filter((t) => t.grupo === "proximas" && t.ordem && t.id !== "reports").sort((a, b) => a.ordem - b.ordem)[0];
  const semDados = !estado.inventario && !estado.pluggy;
  el.innerHTML = `
    <h1 class="large-title">Tarefas</h1>
    <p class="large-sub">${semDados ? "Toque em atualizar para ler o Drive" : precisa.length ? `${precisa.length} ${precisa.length === 1 ? "precisa" : "precisam"} de você agora` : `Nada a fazer agora${prox ? ` · próxima: ${esc(prox.t)}, ${esc(prox.chip)}` : ""}`}</p>
    ${GRUPOS.map(([g, titulo, acc]) => {
      const xs = ts.filter((t) => t.grupo === g);
      if (!xs.length) return "";
      if (g === "agora") return `<section class="secao"><div class="secao-cab"><h2>${titulo}</h2><span class="acessorio">${acc}</span></div>
        ${xs.map((t) => `<div class="card tarefa-card" data-tarefa="${t.id}">
          <div class="card-cab"><h3>${esc(t.t)}</h3><span class="chip ${CHIP[t.nivel]}">${esc(t.chip)}</span></div>
          <p class="tarefa-linha">${esc(t.linha)}</p>
          ${botoes(t)}
          <button class="btn-texto tarefa-mais" data-detalhe="${t.id}">O quê, por quê e como</button>
        </div>`).join("")}</section>`;
      return `<section class="secao"><div class="secao-cab"><h2>${titulo}</h2><span class="acessorio">${acc}</span></div>
        <div class="lista">${xs.map((t) => `<button class="cel com-icone" data-detalhe="${t.id}">
          <span class="ok-ic ${t.nivel === "pos" ? "pos" : t.nivel ? "warn" : "neutro"}">${ICON[t.nivel] || "·"}</span>
          <div class="principal"><div class="t">${esc(t.t)}</div><div class="d">${esc(t.linha)}</div></div>
          <div class="direita"><span class="chip ${CHIP[t.nivel]}">${esc(t.chip)}</span></div></button>`).join("")}</div></section>`;
    }).join("")}
    <p class="rodape-secao">O status vem dos próprios dados: o que está no Drive, a última sincronização do PC, os reports abertos e o registro do report. Nada aqui precisa ser marcado à mão.</p>`;
  ligarAcoes(el);
  $$("[data-detalhe]", el).forEach((b) => b.addEventListener("click", () => {
    const t = ts.find((x) => x.id === b.dataset.detalhe); if (!t) return;
    let fechar = () => { };
    fechar = abrirSheet(t.t, `<div class="card"><div class="card-cab" style="margin-bottom:6px"><span class="tarefa-linha" style="margin:0">${esc(t.linha)}</span><span class="chip ${CHIP[t.nivel]}">${esc(t.chip)}</span></div>${ficha(t.ficha)}</div>${botoes(t)}`,
      (sh) => ligarAcoes(sh, () => fechar()));
  }));
}
