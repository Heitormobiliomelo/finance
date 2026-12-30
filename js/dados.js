// Dados: a nuvem como fonte da verdade. Para cada entrada (fatura do Nubank, relatório da B3, ...):
// o que já está no Drive, o que falta, onde baixar e um botão para enviar. Depois, as checagens
// que dá para fazer só com a nuvem (soma da fatura vs relatório, pagamento vs fatura anterior)
// e as conexões diretas possíveis. Regra: pedir upload só do estritamente necessário.
import { $, $$, esc, brl, brlD, mesCurto, mesLongo, somaMeses, difMeses, dataCurta, dataDia, ICONE, CFG, DEMO, estado, abrirSheet,
  emit, mesDoArquivo, identificarArquivo, enviarArquivo, resumirFatura, atualizarNuvem, edicaoEsperada } from "./core.js";
import { anel, ligarIr, callout, chips, ligar } from "./ui.js";
import { lerXlsx } from "./xlsx.js";
import { resumirB3 } from "./b3.js";

const sel = { reconc: false };
const hoje = () => new Date();
const amMes = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** Último mês que já deveria estar disponível para a fonte, dado o dia de hoje. */
// Só cobra depois do prazo ("ate"); entre a abertura ("dia") e o prazo, o mês novo é "chegando".
export function esperadoFonte(f, d = hoje()) {
  if (!f.disponivel) return null;
  const am = amMes(d), passou = d.getDate() > (f.disponivel.ate ?? f.disponivel.dia);
  return f.disponivel.regra === "mesmo mês" ? (passou ? am : somaMeses(am, -1)) : somaMeses(am, passou ? -1 : -2);
}
/** Janela do próximo mês da fonte: abre no "dia" e vence no "ate". */
function proximaData(f, d = hoje()) {
  const esp = esperadoFonte(f, d); if (!esp) return null;
  const prox = somaMeses(esp, 1), [a, m] = prox.split("-").map(Number), mi = f.disponivel.regra === "mesmo mês" ? m - 1 : m;
  return { mes: prox, dt: new Date(a, mi, f.disponivel.dia), ate: new Date(a, mi, f.disponivel.ate ?? f.disponivel.dia) };
}
/** "entre 15 e 18 de dez" */
export function janelaTxt(p) {
  const mes = p.ate.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
  return p.dt.getDate() === p.ate.getDate() ? `em ${p.dt.getDate()} de ${mes}` : `entre ${p.dt.getDate()} e ${p.ate.getDate()} de ${mes}`;
}

/** Situação de uma fonte a partir do inventário. */
export function situacao(f, inv = estado.inventario || []) {
  const re = new RegExp(f.padrao, "i");
  const arqs = inv.filter((x) => f.pastas.some((p) => x.parents?.includes(p)) && re.test(x.name));
  const porMes = {};
  // Sem mês no nome (notas de negociação): agrupa pelo mês em que o arquivo entrou na nuvem.
  arqs.forEach((x) => { const m = f.semMes ? String(x.createdTime || x.modifiedTime || "").slice(0, 7) : mesDoArquivo(f, x.name); if (m) (porMes[m] ||= []).push(x); });
  const meses = Object.keys(porMes).sort();
  const esp = esperadoFonte(f);
  const lacunas = [];
  if (meses.length && f.obrigatoria) for (let m = meses[0]; m <= (esp || meses[meses.length - 1]); m = somaMeses(m, 1)) if (!porMes[m]) lacunas.push(m);
  // Cópia repetida = mesmo conteúdo provável: mesmo mês (fontes mensais) ou mesmo nome base (" (1)", "-1", maiúsculas).
  const base = (n) => n.toLowerCase().replace(/\s*\(\d+\)(?=\.\w+$)/, "").replace(/-\d+(?=\.\w+$)/, "");
  const grupos = {};
  arqs.forEach((x) => { const k = f.semMes ? base(x.name) : mesDoArquivo(f, x.name); if (k) (grupos[k] ||= []).push(x); });
  const duplicados = Object.entries(grupos).filter(([, xs]) => xs.length > 1).map(([k, xs]) => ({ chave: k, n: xs.length, nomes: xs.map((x) => x.name) }));
  const ultimo = meses[meses.length - 1] || null;
  const atraso = esp && ultimo ? Math.max(0, difMeses(ultimo, esp)) : esp ? null : 0;
  return { arqs, porMes, meses, esp, lacunas, duplicados, ultimo, atraso, proxima: proximaData(f) };
}

export function renderDados(el) {
  const inv = estado.inventario;
  const fontes = CFG.fontes.map((f) => ({ f, s: situacao(f) }));
  const obrig = fontes.filter((x) => x.f.obrigatoria);
  const emDia = obrig.filter((x) => x.s.atraso === 0 && !x.s.lacunas.length).length;
  const pendente = obrig.filter((x) => x.s.atraso > 0 || x.s.lacunas.length).map((x) => x.f);
  const prox = obrig.map((x) => ({ f: x.f, p: x.s.proxima })).filter((x) => x.p).sort((a, b) => a.p.dt - b.p.dt)[0];

  el.innerHTML = `
    <h1 class="large-title">Dados</h1>
    <p class="large-sub">${inv ? `${inv.length} arquivos na nuvem` : "Inventário ainda não carregado"}${DEMO ? " · demonstração" : ""}</p>

    <div class="tile-escuro">
      <div class="agora-cab">
        <div><div class="eyebrow">Entradas obrigatórias</div>
          <h2>${pendente.length ? `Falta ${esc(pendente[0].nome.toLowerCase())}` : "Tudo na nuvem"}</h2></div>
        ${anel(obrig.length ? emDia / obrig.length : 1, { tam: 52, rotulo: "Fontes em dia", texto: `${emDia}/${obrig.length}` })}
      </div>
      <div class="brief">
        <div class="br"><span>Agora</span><p>${pendente.length ? `Baixar e enviar ${esc(pendente.map((f) => `${f.nome.toLowerCase()} (${f.origem})`).join(" e "))}.` : "Nada a enviar. O app lê o histórico direto do Drive."}</p></div>
        <div class="br prox"><span>Próxima entrada</span><p>${prox ? `${esc(prox.f.nome)} de ${mesCurto(prox.p.mes)} (${esc(prox.f.origem)}), ${janelaTxt(prox.p)}.` : "Sem calendário configurado."}</p></div>
      </div>
      <label class="btn-acao" style="display:grid;place-items:center;cursor:pointer">Enviar arquivo<input type="file" id="arquivo" accept=".csv,.xlsx,.pdf,text/csv" hidden></label>
    </div>
    <p class="rodape-secao">No celular, também dá para abrir o arquivo (no e-mail ou em Downloads) e tocar em Compartilhar › Finanças. No computador, o relatório da B3 baixado em Downloads sobe sozinho na sincronização diária.</p>

    <section class="secao">
      <div class="secao-cab"><h2>Fatura do Nubank</h2><span class="acessorio">um dos dois</span></div>
      <div class="card">${blocoNubank()}</div>
    </section>

    <section class="secao">
      <div class="secao-cab"><h2>Entradas</h2><span class="acessorio">o que você sobe</span></div>
      ${fontes.map(({ f, s }) => cardFonte(f, s)).join("")}
    </section>

    ${secaoRelatorios(fontes)}
    ${secaoChecagens()}
    ${secaoConexoes()}

    <div class="rodape"><p>Tudo fica no seu Google Drive: entradas nas pastas de cada fonte, relatórios em "relatorios". O app só lê e grava lá; não há servidor no meio.</p>
      ${estado.erroInventario ? `<p class="warn">Inventário: ${esc(estado.erroInventario)}</p>` : ""}</div>`;

  $("#arquivo", el)?.addEventListener("change", (ev) => { const file = ev.target.files?.[0]; ev.target.value = ""; if (file) confirmarEnvio(file, el); });
  ligarNubank(el, el);
  $$("[data-como]", el).forEach((b) => b.addEventListener("click", () => sheetComo(CFG.fontes.find((f) => f.id === b.dataset.como), el)));
  $$("[data-conexao]", el).forEach((b) => b.addEventListener("click", () => sheetConexao(CFG.conexoes.find((c) => c.id === b.dataset.conexao))));
  $("#reconc-mais", el)?.addEventListener("click", () => { sel.reconc = !sel.reconc; renderDados(el); });
  ligarIr(el);
}

// ---------- Cartões de fonte ----------
function faixaMeses(f, s) {
  // Últimos 12 meses até o esperado: cheio = na nuvem, vazio = falta, contorno = próximo.
  const fim = s.esp || s.ultimo || amMes(hoje());
  const ms = Array.from({ length: 12 }, (_, i) => somaMeses(fim, i - 11));
  return `<div class="faixa-meses" role="img" aria-label="Últimos 12 meses na nuvem">
    ${ms.map((m) => `<span class="fm ${s.porMes[m] ? "ok" : f.obrigatoria ? "falta" : ""}" title="${mesCurto(m)}${s.porMes[m] ? " na nuvem" : " ausente"}"><i></i><b>${mesCurto(m).slice(0, 1).toUpperCase()}</b></span>`).join("")}
  </div>`;
}
function cardFonte(f, s) {
  const st = !s.meses.length ? ["Nada na nuvem", f.obrigatoria ? "neg" : ""]
    : s.atraso > 0 ? [`Falta ${mesCurto(somaMeses(s.ultimo, 1))}${s.atraso > 1 ? ` + ${s.atraso - 1}` : ""}`, "warn"]
    : s.lacunas.length ? [`${s.lacunas.length} ${s.lacunas.length === 1 ? "lacuna" : "lacunas"}`, "warn"]
    : f.obrigatoria ? ["Em dia", "pos"] : ["Opcional", ""];
  const pasta = f.pastas[0];
  return `<div class="card fonte">
    <div class="card-cab"><h3>${esc(f.nome)} <span class="chip">${esc(f.origem)}</span></h3><span class="chip ${st[1]}">${esc(st[0])}</span></div>
    <div class="fonte-linha num">${!s.meses.length ? "Nenhum arquivo reconhecido nas pastas" : f.semMes ? `${s.arqs.length} ${s.arqs.length === 1 ? "arquivo" : "arquivos"} · último enviado em ${mesCurto(s.ultimo)}` : f.obrigatoria ? `${s.meses.length} ${s.meses.length === 1 ? "mês" : "meses"} na nuvem · ${mesCurto(s.meses[0])} a ${mesCurto(s.ultimo)}` : `${s.meses.length} ${s.meses.length === 1 ? "mês" : "meses"} na nuvem · último ${mesCurto(s.ultimo)}`}${s.duplicados.length ? ` · <span class="warn">${s.duplicados.length} ${s.duplicados.length === 1 ? "mês com cópia repetida" : "meses com cópias repetidas"}</span>` : ""}</div>
    ${f.obrigatoria && f.disponivel && s.meses.length ? faixaMeses(f, s) : ""}
    ${s.lacunas.length ? `<div class="fonte-linha warn">Lacunas: ${s.lacunas.slice(0, 6).map(mesCurto).join(", ")}${s.lacunas.length > 6 ? "…" : ""}</div>` : ""}
    ${s.duplicados.length ? `<div class="fonte-linha" style="color:var(--label-2)">${esc(s.duplicados.slice(0, 2).map((d) => new Set(d.nomes).size === 1 ? `${d.nomes[0]} está em ${d.n} pastas` : `${d.nomes.join(" e ")}`).join("; "))}. O app usa o mais recente; a cópia pode ser apagada no Drive.</div>` : ""}
    <div class="fonte-acoes">
      <button class="btn-ver" data-como="${f.id}">Como baixar</button>
      <a class="btn-ver" href="https://drive.google.com/drive/folders/${pasta}" target="_blank" rel="noopener">Abrir pasta</a>
      ${s.proxima ? `<span class="fonte-prox">${mesCurto(s.proxima.mes)}: ${janelaTxt(s.proxima)}</span>` : ""}
    </div>
  </div>`;
}

function sheetComo(f, el) {
  const fechar = abrirSheet(`${f.nome} · ${f.origem}`, `
    <div class="card"><ol class="passos-lista">${f.passos.map((p) => `<li>${esc(p)}</li>`).join("")}</ol>
      <p class="rodape-secao" style="margin:12px 0 0">Nome do arquivo: ${esc(f.nomeModelo)}. Pasta: a de ${esc(f.origem)} no Drive.</p></div>
    ${f.direta ? callout("Conexão direta.", esc(f.direta), f.id === "nubank" ? "tint" : "warn") : ""}
    <div style="display:grid;gap:10px;margin-top:16px">
      <a class="btn-primario" style="display:grid;place-items:center;max-width:none" href="${esc(f.link.url)}" target="_blank" rel="noopener">${esc(f.link.rotulo)}</a>
      <label class="btn-secundario">Já baixei: enviar<input type="file" id="arquivo-sheet" accept="${esc(f.tipos.join(","))}" hidden></label>
    </div>`);
  $("#arquivo-sheet")?.addEventListener("change", (ev) => { const file = ev.target.files?.[0]; if (file) { fechar(); setTimeout(() => confirmarEnvio(file, el), 320); } });
}

// ---------- Envio com validação ----------

// ---------- Fatura do Nubank: um dos dois ----------
// A fatura chega sozinha pelo Open Finance (tarefa diária no computador). Quando não chega, basta UM dos dois:
// importar o CSV exportado do Nubank, ou religar a autorização do Google no computador (o botão abre
// financas://renovar, instalado por tools\configurar_pluggy.ps1 -Renovar, que autoriza e já sincroniza).
const ehCelular = () => matchMedia("(pointer: coarse)").matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
export function blocoNubank(escuro = false) {
  const ep = estadoPluggy();
  const situ = ep.status === "ativa" ? `Hoje o Open Finance está ativo (sincronizou ${dataCurta(ep.p.em)}): a fatura chega sozinha depois do dia ${CFG.ciclo.cartao.fechamento}.`
    : ep.status === "parada" ? `O Open Finance está parado há ${Math.round(ep.dias)} dias.`
    : ep.status === "erro" ? "O Open Finance teve erro na última sincronização."
    : ep.status === "conferir" ? "O Open Finance está conectado, mas a última fatura não fechou com o total do Nubank: o sync tenta de novo amanhã; se não fechar, exporte o CSV." : "O Open Finance ainda não sincronizou.";
  const b1 = escuro ? "btn-acao" : "btn-primario", b2 = escuro ? "btn-acao" : "btn-secundario";
  return `<div class="nubank-duo${escuro ? " escuro" : ""}">
    <p class="nd-lembrete"><b>Para a fatura do Nubank chegar, basta um dos dois.</b> ${situ}</p>
    <label class="${b1} nd-btn">Importar extrato do Nubank<input type="file" data-nubank-csv accept=".csv,text/csv" hidden></label>
    <button class="${b2} nd-btn" data-religar>Religar autorização do Google</button>
    <p class="nd-legenda">Importar: o CSV da fatura fechada (Nubank › Cartão › fatura › Exportar). Religar: no computador, quando a sincronização parar (raro: a autorização do Google cai se for revogada ou ficar 6 meses sem uso); religada, a fatura volta a chegar sozinha.</p>
  </div>`;
}
export function ligarNubank(el, alvo = null) {
  $$("[data-nubank-csv]", el).forEach((i) => i.addEventListener("change", (ev) => { const f = ev.target.files?.[0]; ev.target.value = ""; if (f) confirmarEnvio(f, alvo); }));
  $$("[data-religar]", el).forEach((b) => b.addEventListener("click", religar));
}
export function religar() {
  if (ehCelular()) {
    return abrirSheet("Religar autorização do Google", `
      <div class="card"><p style="margin:0;font:var(--t-subhead)">Quem busca a fatura todo dia é o seu computador, então a autorização é religada lá. Abra o app no computador e toque em <b>Religar autorização do Google</b>.</p></div>
      ${callout("Sem o computador à mão?", "Importe o extrato do Nubank por aqui: dá no mesmo para o report do mês.", "tint")}`);
  }
  location.href = "financas://renovar";
  abrirSheet("Religar autorização do Google", `
    <div class="card"><p style="margin:0;font:var(--t-subhead)">Se o navegador perguntar, permita abrir o renovador. Na aba do Google que abrir, escolha sua conta e autorize o Drive. Ao terminar, ele já sincroniza: em um minuto toque em Atualizar.</p></div>
    ${callout("Nada abriu?", "Este computador ainda não tem o renovador. Rode uma vez no PowerShell, na pasta do app: tools\\configurar_pluggy.ps1 -Renovar. Ele religa agora e instala este botão para as próximas vezes.", "warn")}`);
}

export async function confirmarEnvio(file, el) {
  const id = await identificarArquivo(file);
  const inv = estado.inventario || [];
  const s = id.fonte ? situacao(id.fonte, inv) : null;
  const jaExiste = s && id.mes && s.porMes[id.mes];
  let resumo = id.resumo;
  let ilegivel = null;
  if (!resumo && id.fonte?.id === "nubank") { try { resumo = resumirFatura(await file.text()); } catch (e) { ilegivel = e.message; } }
  let b3 = null;
  if (id.fonte?.id === "b3_mensal") {
    try { b3 = resumirB3(await lerXlsx(await file.arrayBuffer())); if (!b3.rv.length && !b3.rf.length) ilegivel = "sem posições de ações nem de renda fixa"; }
    catch (e) { ilegivel = e.message || "arquivo corrompido"; }
  }
  const avisos = [];
  if (ilegivel) avisos.push(["neg", id.fonte?.id === "b3_mensal"
    ? `Não consegui ler este relatório (${esc(ilegivel)}). Baixe de novo na Área do Investidor da B3: Relatórios › Mensal › Excel.`
    : `Não consegui ler este CSV (${esc(ilegivel)}). Exporte de novo pelo Nubank: Cartão › fatura fechada › Exportar fatura › CSV.`]);
  if (!id.fonte) avisos.push(["neg", "Não reconheci este arquivo. Use o CSV da fatura do Nubank ou o Excel da B3 com o nome original."]);
  const existente = jaExiste ? jaExiste.slice().sort((a, b) => String(b.modifiedTime).localeCompare(String(a.modifiedTime)))[0] : null;
  if (existente) avisos.push(["warn", `${mesCurto(id.mes)} já está na nuvem (${esc(existente.name)}). Enviar substitui o conteúdo desse arquivo; o Drive guarda a versão anterior.`]);
  if (id.renomeado && !existente) avisos.push(["tint", `Vou salvar como ${esc(id.nome)} para manter o padrão da pasta.`]);
  if (resumo && resumo.n === 0) avisos.push(["neg", "O CSV não tem lançamentos."]);
  // Fatura aberta: o CSV de um mês cuja fatura ainda não fechou (ou com lançamento do dia do fechamento em diante)
  // entraria incompleto no histórico como se fosse fechado. v0.9.5: confere também contra a fatura do Open Finance.
  const fech = CFG.ciclo.cartao.fechamento;
  let futura = false;   // v0.10.1: fatura que ainda não fechou não sobe (o app a ignoraria no histórico)
  if (resumo && id.mes) {
    const [ya, ma] = id.mes.split("-").map(Number);
    if (new Date() < new Date(ya, ma - 1, fech)) { futura = true; avisos.push(["neg", `A fatura de ${mesCurto(id.mes)} só fecha no dia ${fech}: este CSV é uma prévia (só as parcelas e compras lançadas até agora) e não entra como fatura fechada. As parcelas futuras o app já calcula sozinho.`]); }
    else if (resumo.ate && resumo.ate >= `${id.mes}-${String(fech).padStart(2, "0")}`) avisos.push(["warn", `Há lançamentos do dia ${fech} em diante: pode ser a fatura do mês seguinte. Prefira a fatura fechada.`]);
    const pf = (estado.pluggy?.faturas || []).find((x) => x.mes === id.mes)?.total_fatura;
    if (pf != null) avisos.push(Math.abs(pf - resumo.total) <= 1 ? ["tint", `Confere com a fatura de ${mesCurto(id.mes)} do Nubank pelo Open Finance (${brl(pf)}).`]
      : ["warn", `O total deste CSV (${brl(resumo.total)}) difere da fatura de ${mesCurto(id.mes)} do Nubank pelo Open Finance (${brl(pf)}). Confira se exportou a fatura certa.`]);
  }
  const bloqueia = !id.fonte || !!ilegivel || (resumo && resumo.n === 0) || futura;

  const fechar = abrirSheet("Enviar para a nuvem", `
    <div class="card">
      <div class="cel" style="padding:0 0 10px"><div class="principal"><div class="t">${esc(id.fonte ? `${id.fonte.nome} · ${id.fonte.origem}` : "Arquivo não reconhecido")}</div><div class="d">${esc(file.name)} · ${Math.round(file.size / 1024)} KB</div></div><div class="direita num">${id.mes ? mesCurto(id.mes) : ""}</div></div>
      ${resumo ? `<div class="metricas" style="margin-top:4px">
        <div class="met"><div class="met-v num">${brl(resumo.total)}</div><div class="met-rot">Total da fatura</div><div class="met-d">sem o pagamento recebido</div></div>
        <div class="met"><div class="met-v num">${resumo.n}</div><div class="met-rot">Lançamentos</div><div class="met-d">${resumo.de ? `${resumo.de.split("-").reverse().join("/")} a ${resumo.ate.split("-").reverse().join("/")}` : ""}</div></div>
        <div class="met"><div class="met-v num">${brl(resumo.antigas)}</div><div class="met-rot">Parcelas antigas</div></div>
        <div class="met"><div class="met-v num">${brl(-resumo.pagamento)}</div><div class="met-rot">Pagamento recebido</div><div class="met-d">da fatura anterior</div></div>
      </div>` : ""}
      ${b3 && !ilegivel ? `<div class="metricas" style="margin-top:4px">
        <div class="met"><div class="met-v num">${brl(b3.tot.rv)}</div><div class="met-rot">Ações, ETFs e fundos</div><div class="met-d">${b3.rv.length} ativos</div></div>
        <div class="met"><div class="met-v num">${brl(b3.tot.rf)}</div><div class="met-rot">Renda fixa</div><div class="met-d">${b3.rf.length} títulos</div></div>
        <div class="met"><div class="met-v num">${b3.neg.length}</div><div class="met-rot">Negociações</div><div class="met-d">${b3.temNegociacoes ? "na aba Negociações" : "sem aba de negociações"}</div></div>
        <div class="met"><div class="met-v num">${brl(b3.tot.proventos)}</div><div class="met-rot">Proventos</div></div>
      </div>` : ""}
    </div>
    ${avisos.map(([t, txt]) => `<div class="callout ${t === "neg" ? "warn" : t}">${txt}</div>`).join("")}
    <button class="btn-primario" id="enviar-ok" style="margin-top:16px;max-width:none" ${bloqueia ? "disabled" : ""}>${DEMO ? "Simular envio (demonstração)" : existente ? `Substituir ${esc(existente.name)}` : `Enviar como ${esc(id.nome)}`}</button>`);

  $("#enviar-ok")?.addEventListener("click", async (ev) => {
    const b = ev.currentTarget; b.disabled = true; b.textContent = "Enviando…";
    try {
      const r = await enviarArquivo(id.fonte, file, id.nome, existente && !String(existente.id).startsWith("demo") ? existente.id : null);
      fechar();
      emit("status", { txt: r.demo ? "Demonstração: nada foi enviado" : `${r.name || id.nome} salvo no Drive` });
      if (!r.demo) { await atualizarNuvem(); }
      if (el) renderDados(el);
    } catch (e) { b.disabled = false; b.textContent = "Tentar de novo"; emit("status", { txt: e.message, erro: true }); }
  });
}

// ---------- Relatórios gerados a partir das entradas ----------
function secaoRelatorios(fontes) {
  const linhas = [];
  const c = estado.faces.cartao, i = estado.faces.investimentos;
  const nub = fontes.find((x) => x.f.id === "nubank")?.s, b3 = fontes.find((x) => x.f.id === "b3_mensal")?.s;
  if (c.edicao) {
    const ok = !nub?.ultimo || c.edicao.edicao >= nub.ultimo;
    linhas.push({ t: "Cartão", d: `${c.arquivo || "relatório"} · fatura de ${mesCurto(c.edicao.edicao)}`, s: ok ? ["Em dia", "pos"] : [`Falta ${mesCurto(nub.ultimo)}`, "warn"],
      nota: ok ? "" : `A fatura de ${mesCurto(nub.ultimo)} já está na nuvem; o report do dia ${CFG.ciclo.cartao.report} gera o relatório.` });
  }
  if (i.edicao) {
    const ok = !b3?.ultimo || i.edicao.edicao >= b3.ultimo;
    const serieAte = i.serie?.length ? i.serie[i.serie.length - 1].mes : null;
    linhas.push({ t: "Investimentos", d: `${i.arquivo || "relatório"} · fechamento de ${mesCurto(i.edicao.edicao)}${serieAte ? ` · série até ${mesCurto(serieAte)}` : ""}`, s: ok ? ["Em dia", "pos"] : [`Falta ${mesCurto(b3.ultimo)}`, "warn"],
      nota: ok ? (serieAte && serieAte < i.edicao.edicao ? "A série mensal ainda não inclui o mês da edição." : "") : `O Excel da B3 de ${mesCurto(b3.ultimo)} já está na nuvem; falta o report do dia ${CFG.ciclo.investimentos.report}.` });
  }
  if (!linhas.length) return "";
  return `<section class="secao">
    <div class="secao-cab"><h2>Relatórios</h2><span class="acessorio">gerados no Cowork</span></div>
    <div class="lista">${linhas.map((l) => `<div class="cel"><div class="principal"><div class="t">${esc(l.t)}</div><div class="d">${esc(l.d)}</div>${l.nota ? `<div class="d warn">${esc(l.nota)}</div>` : ""}</div><div class="direita"><span class="chip ${l.s[1]}">${esc(l.s[0])}</span></div></div>`).join("")}</div>
  </section>`;
}

// ---------- Checagens feitas só com a nuvem ----------
function secaoChecagens() {
  const h = estado.historicoCartao, c = estado.faces.cartao.edicao, inv = estado.faces.investimentos.edicao;
  const itens = [];
  if (h && c) {
    const rel = Object.fromEntries((c.serie || []).filter((s) => s.status === "fechado").map((s) => [s.mes, s.fatura]));
    const meses = Object.keys(h).sort();
    const comp = meses.filter((m) => rel[m] != null).map((m) => ({ m, csv: h[m].total, rel: rel[m], dif: h[m].total - rel[m] }));
    const divergem = comp.filter((x) => Math.abs(x.dif) >= 1);
    itens.push({ ok: !divergem.length, t: `Soma das faturas = relatório`, d: `${comp.length - divergem.length} de ${comp.length} meses batem (diferença abaixo de R$ 1)`, tabela: comp });
    // Pagamento recebido na fatura M deve ser a fatura M-1 (quitação integral).
    const pag = meses.slice(1).map((m) => ({ m, pago: -h[m].pagamento, anterior: h[somaMeses(m, -1)]?.total })).filter((x) => x.anterior != null && x.pago);
    const quit = pag.filter((x) => Math.abs(x.pago - x.anterior) < 1), dif = pag.filter((x) => Math.abs(x.pago - x.anterior) >= 1);
    itens.push({ ok: quit.length === pag.length, t: "Pagamento = fatura anterior", d: `${quit.length} de ${pag.length} meses quitados integralmente${dif.length ? `; diferença em ${dif.map((x) => `${mesCurto(x.m)} (pago ${brl(x.pago)} vs ${brl(x.anterior)})`).join(", ")}` : ""}` });
  } else if (estado.erroHistorico) itens.push({ ok: false, t: "Histórico do cartão", d: estado.erroHistorico });
  if (inv?.pendencias_dados?.length) itens.push({ ok: false, t: `${inv.pendencias_dados.length} pendências de dados no report de investimentos`, d: inv.pendencias_dados[0] + (inv.pendencias_dados.length > 1 ? ` (e mais ${inv.pendencias_dados.length - 1})` : ""), lista: inv.pendencias_dados });
  if (!itens.length) return "";
  const tab = itens.find((x) => x.tabela)?.tabela || [];
  return `<section class="secao">
    <div class="secao-cab"><h2>Checagens</h2><span class="acessorio">só com a nuvem</span></div>
    <div class="lista">${itens.map((x) => `<div class="cel com-icone"><span class="ok-ic ${x.ok ? "pos" : "warn"}">${x.ok ? "✓" : "!"}</span><div class="principal"><div class="t">${esc(x.t)}</div><div class="d">${esc(x.d)}</div></div></div>`).join("")}
      ${tab.length ? `<button class="mais-btn" id="reconc-mais">${sel.reconc ? "Ocultar meses" : "Ver mês a mês"}</button>` : ""}</div>
    ${sel.reconc && tab.length ? `<div class="tabela" style="margin-top:8px"><table><thead><tr><th>Mês</th><th>CSV</th><th>Relatório</th><th>Dif.</th></tr></thead><tbody>
      ${tab.slice().reverse().map((x) => `<tr><td>${mesCurto(x.m)}</td><td>${brl(x.csv)}</td><td>${brl(x.rel)}</td><td class="${Math.abs(x.dif) >= 1 ? "neg" : "pos"}">${Math.abs(x.dif) < 1 ? "ok" : brlD(x.dif)}</td></tr>`).join("")}
    </tbody></table></div>` : ""}
  </section>`;
}

// ---------- Conexões diretas ----------
/** Estado do Open Finance pelo _sync_pluggy.json: ativa, com erro, parada (sem rodar há 2 dias) ou só possível. */
export function estadoPluggy(p = estado.pluggy) {
  if (!p?.em) return { status: "possivel" };
  // v0.11: "parada" só quando nem a nuvem nem o computador coletaram; o computador sozinho parado não trava a fatura.
  const idade = (x) => (x ? (Date.now() - new Date(x).getTime()) / 864e5 : Infinity);
  const dias = Math.min(idade(p.em), idade(p.nuvem_em)), diasPc = idade("pc_em" in p ? p.pc_em : p.em);
  const vence = (p.itens || []).map((i) => i.consentimento_ate).filter(Boolean).sort()[0] || null;
  const diasVence = vence ? (new Date(vence).getTime() - Date.now()) / 864e5 : null;
  // v0.9.10: erro de dados (fatura que não fecha com o Open Finance) não é conexão caída: não manda reconectar.
  // tipo "dados" vem do sync; relatórios antigos sem tipo: a mensagem de fatura começa com "fatura AAAA-MM".
  const ehDados = (e) => e.tipo === "dados" || /^fatura \d{4}-\d{2}/.test(e.erro || "");
  const conexao = (p.erros || []).filter((e) => !ehDados(e)), dados = (p.erros || []).filter(ehDados);
  const status = conexao.length ? "erro" : dias > 2 ? "parada" : dados.length ? "conferir" : "ativa";
  return { status, dias, diasPc, nuvem: !!p.nuvem_em, vence, diasVence, p, conexao, dados, avisos: p.avisos || [] };
}
function secaoConexoes() {
  const rot = { possivel: ["Possível", "tint"], ativa: ["Ativa", "pos"], erro: ["Com erro", "neg"], conferir: ["Conferir fatura", "warn"], parada: ["Parada", "warn"], indisponivel: ["Indisponível", ""] };
  const ep = estadoPluggy();
  const st = (c) => (c.id === "pluggy" ? ep.status : c.status);
  const sub = (c) => c.id === "pluggy" && ep.p ? `${(ep.p.itens || []).length} conexões · sincronizado ${dataCurta(ep.p.em)}` : c.cobre;
  return `<section class="secao">
    <div class="secao-cab"><h2>Conexões diretas</h2><span class="acessorio">menos upload</span></div>
    <div class="lista">${CFG.conexoes.map((c) => `<button class="cel" data-conexao="${c.id}"><div class="principal"><div class="t">${esc(c.nome)}</div><div class="d">${esc(sub(c))}</div></div>
      <div class="direita"><span class="chip ${rot[st(c)][1]}">${rot[st(c)][0]}</span>${ICONE.chev}</div></button>`).join("")}</div>
    <p class="rodape-secao">${ep.diasVence != null && ep.diasVence < 30 ? `Consentimento vence em ${Math.max(0, Math.round(ep.diasVence))} dias: renove no Meu Pluggy. ` : ""}Só o Open Finance traz dados sem upload; a B3 segue pelo Excel mensal.</p>
  </section>`;
}
const STATUS_ITEM = { UPDATED: "atualizado", UPDATING: "atualizando", LOGIN_ERROR: "erro de login", OUTDATED: "desatualizado", WAITING_USER_INPUT: "aguardando você" };
const SUBTIPO = { CHECKING_ACCOUNT: "conta corrente", SAVINGS_ACCOUNT: "poupança" };
function sheetConexao(c) {
  if (c.id !== "pluggy") return abrirSheet(c.nome, `<div class="card"><p style="margin:0;font:var(--t-subhead)">${esc(c.resumo)}</p></div>`);
  const ep = estadoPluggy(), p = ep.p;
  const passos = `<div class="card"><p style="margin:0 0 8px;font:var(--t-subhead)">${esc(c.resumo)}</p>
    <ol class="passos-lista">
      <li>Painel da Pluggy (dashboard.pluggy.ai) › Applications: copie Client ID e Client Secret da sua aplicação.</li>
      <li>Na aplicação, "Ir para Demo" › conectar pelo conector MeuPluggy uma vez por banco (Nubank, Itaú, Clear, Mercado Pago, XP) › menu ⋮ › "Copiar Item ID".</li>
      <li>No computador, na pasta do app: <code>tools/configurar_pluggy.ps1</code>. Ele pede as chaves (ficam só nas variáveis do Windows) e testa numa pasta local.</li>
      <li>Conferido o teste, rode de novo com <code>-Agendar</code>: sincroniza com o Drive todo dia às 07:30.</li>
    </ol></div>`;
  if (!p) return abrirSheet(c.nome, passos + callout("O que muda.", "A fatura do Nubank chega sozinha na pasta de faturas; saldos e posições dos outros bancos vão para a pasta de investimentos. O Excel da B3 continua.", "tint"));
  const lin = (t, d, v, cls = "") => `<div class="cel"><div class="principal"><div class="t">${t}</div>${d ? `<div class="d">${d}</div>` : ""}</div><div class="direita num ${cls}">${v}</div></div>`;
  const saldo = (p.contas || []).reduce((s, x) => s + (x.saldo || 0), 0);
  abrirSheet(c.nome, `
    <div class="card"><div class="ponte num" style="border:0;margin:0;padding:0">
      <div><span>${p.nuvem_em ? "Computador" : "Última sincronização"}</span><b>${dataCurta(p.em)}</b></div>
      ${p.nuvem_em ? `<div><span>Nuvem</span><b>${dataCurta(p.nuvem_em)}</b></div>` : ""}
      <div><span>Conexões</span><b>${(p.itens || []).length}${ep.conexao.length ? ` · ${ep.conexao.length} com erro` : " · todas ok"}</b></div>
      <div><span>Consentimento</span><b>${ep.vence ? dataDia(ep.vence) : "n/d"}</b></div>
    </div></div>
    ${ep.conexao.length ? callout("Conexão com erro.", ep.conexao.map((e) => `${esc(e.item)}: ${esc(e.erro)}`).join("; ") + ". As outras seguiram normalmente; reconecte no Meu Pluggy se persistir.", "warn") : ""}
    ${ep.dados.length ? callout("Fatura não conferiu; a conexão está boa.", ep.dados.map((e) => `${esc(e.item)}: ${esc(e.erro)}`).join("; ") + ". Não precisa reconectar: o sync tenta de novo todo dia e, se não fechar, exporte o CSV dessa fatura no app do Nubank.", "warn") : ""}
    ${ep.avisos.length ? callout("Ajuste automático.", ep.avisos.map((e) => `${esc(e.item)}: ${esc(e.aviso)}`).join("; ") + ".", "tint") : ""}
    ${ep.status === "parada" ? callout("Sem sincronizar há " + Math.round(ep.dias) + " dias.", "O mais comum é o PC ter ficado desligado ou a autorização do Google ter caído: no computador, toque em Religar autorização do Google (seção Fatura do Nubank). Se não for isso, confira a tarefa 'Financas - Open Finance' no Agendador do Windows.", "warn") : ""}
    <div class="rotulo-grupo">Bancos</div>
    <div class="lista">${(p.itens || []).map((i) => lin(esc(i.banco), `${i.contas} ${i.contas === 1 ? "conta" : "contas"}${i.status ? ` · ${esc(STATUS_ITEM[i.status] || String(i.status).toLowerCase())}` : ""}`, i.consentimento_ate ? `até ${new Date(i.consentimento_ate).toLocaleDateString("pt-BR")}` : "")).join("")}</div>
    ${(p.faturas || []).length ? `<div class="rotulo-grupo">Faturas do Nubank gravadas</div>
      <div class="lista">${p.faturas.slice(-6).reverse().map((f) => lin(mesCurto(f.mes), `${f.lancamentos} lançamentos · ${esc(f.acao)}`, brl(f.total))).join("")}</div>` : ""}
    ${(p.outros_cartoes || []).length ? `<div class="rotulo-grupo">Outros cartões (fora do orçamento)</div>
      <div class="lista">${p.outros_cartoes.slice(-6).reverse().map((f) => lin(`${esc(f.banco)} · ${mesCurto(f.mes)}`, `${f.lancamentos} ${f.lancamentos === 1 ? "lançamento" : "lançamentos"}`, brl(f.total))).join("")}</div>` : ""}
    ${(p.contas || []).length ? `<div class="rotulo-grupo">Saldos em conta · ${brl(saldo)}</div>
      <div class="lista">${p.contas.map((x) => lin(esc(x.banco), esc(x.nome || SUBTIPO[x.subtipo] || x.subtipo || ""), x.saldo == null ? "n/d" : brl(x.saldo))).join("")}</div>` : ""}
    ${p.investimentos ? `<div class="rotulo-grupo">Investimentos no Open Finance · ${brl(p.investimentos.total)}</div>
      <div class="lista">${Object.entries(p.investimentos.por_banco || {}).map(([b, v]) => lin(esc(b), "", brl(v))).join("")}</div>` : ""}
    <details class="recolhe"><summary><span>Como configurar de novo</span>${ICONE.chev}</summary>${passos}</details>
    <p class="rodape-secao">Ações e ETFs de corretoras (Clear, XP) são os mesmos do relatório da B3: não somam ao patrimônio. CDBs de banco (Nubank, Mercado Pago) e saldos em conta ficam fora da B3.${Object.keys(p.posicoes_repetidas || {}).length ? ` Posições repetidas entre conexões contadas uma vez (${Object.keys(p.posicoes_repetidas).map(esc).join(", ")}).` : ""} O app só lê _sync_pluggy.json; chaves e tokens ficam no seu computador.</p>`);
}
