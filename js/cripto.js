// Cripto (v0.9.7): Bitcoin e Ethereum em reais, medidos contra a carteira real (serie_mensal do report) e lidos
// como estratégia possível de diversificação. Cotações de APIs públicas (Binance; CoinGecko de reserva): o app só
// pede o preço, nada do usuário vai junto. Guardadas no aparelho por 6 horas.
// A conta de risco é a da BlackRock ("Sizing bitcoin in portfolios", dez/24): o peso se escolhe pela fatia do
// risco total que o ativo passa a responder, não pelo retorno esperado.
import { $, $$, esc, brl, brlC, brlK, pct, pctAbs, cls, mesCurto, mesLongo, estado, ler, gravar, dataCurta, salvarConfig, abrirSheet, edicaoDe } from "./core.js";
import { linhas } from "./charts.js";
import { callout } from "./ui.js";
import { premissas, exposicao } from "./investimentos.js";

const ATIVOS = [
  { k: "btc", nome: "Bitcoin", sigla: "BTC", par: "BTCBRL", cg: "bitcoin", cor: "var(--serie-1)" },
  { k: "eth", nome: "Ethereum", sigla: "ETH", par: "ETHBRL", cg: "ethereum", cor: "var(--serie-2)" },
];
// ETFs e BDRs de cripto na B3: se aparecerem na carteira, viram a posição atual.
const TICKERS_CRIPTO = /^(HASH11|QBTC11|BITH11|BITI11|QETH11|ETHE11|ETHA11|BTCI11|NASD11|DEFI11|WEB311|META11|QDFI11|SOLH11|IBIT39|FBTC39|BITO39)$/;
const VALIDADE = 6 * 3600e3;
const ym = (ms) => new Date(ms).toISOString().slice(0, 7);

async function json(url) {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
/** { btc: { mensal: [{mes, c, h}], diario: [{t, c}], usd }, eth: …, fonte, em } */
async function baixar() {
  const out = { em: new Date().toISOString() };
  try {
    for (const a of ATIVOS) {
      const [m, d] = await Promise.all([
        json(`https://api.binance.com/api/v3/klines?symbol=${a.par}&interval=1M&limit=96`),
        json(`https://api.binance.com/api/v3/klines?symbol=${a.par}&interval=1d&limit=400`),
      ]);
      out[a.k] = { mensal: m.map((x) => ({ mes: ym(x[0]), c: +x[4], h: +x[2] })), diario: d.map((x) => ({ t: x[0], c: +x[4] })) };
    }
    out.fonte = "Binance (pares em reais)";
  } catch {
    // Reserva: CoinGecko público dá 365 dias; o mês é o último preço de cada mês.
    for (const a of ATIVOS) {
      const r = await json(`https://api.coingecko.com/api/v3/coins/${a.cg}/market_chart?vs_currency=brl&days=365&interval=daily`);
      const diario = r.prices.map(([t, c]) => ({ t, c }));
      const porMes = new Map(); for (const p of diario) { const k = ym(p.t), x = porMes.get(k); porMes.set(k, { mes: k, c: p.c, h: Math.max(x?.h || 0, p.c) }); }
      out[a.k] = { mensal: [...porMes.values()], diario };
    }
    out.fonte = "CoinGecko (365 dias)";
  }
  try { const u = await json("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd"); out.btc.usd = u.bitcoin?.usd ?? null; out.eth.usd = u.ethereum?.usd ?? null; } catch { /* só o real */ }
  return out;
}
let emCurso = null;
export async function dadosCripto(forcar = false) {
  const c = ler("cripto:cotacoes");
  if (!forcar && c && Date.now() - new Date(c.em).getTime() < VALIDADE) return c;
  emCurso ||= baixar().then((d) => { gravar("cripto:cotacoes", d); return d; }).finally(() => { emCurso = null; });
  try { return await emCurso; } catch (e) { if (c) return { ...c, velho: true }; throw e; }
}

// ---------- Posição fora da B3 (v0.9.8) ----------
// Cripto comprada direto (Nubank Cripto) não aparece no relatório da B3 nem no Open Finance: você registra cada
// compra e venda aqui e o app grava cripto_carteira.json no Drive, que o Cowork lê. Custo médio: a venda tira
// do custo a fração vendida. A isenção de IR vale enquanto as vendas do mês, somadas, ficam em até R$ 35 mil.
export const ISENCAO_MES = 35000;
const SIGLA = { btc: "BTC", eth: "ETH" };
export function posicaoCripto() {
  const movs = (estado.config.cripto?.movimentos || []).slice().sort((a, b) => a.data.localeCompare(b.data) || String(a.id).localeCompare(String(b.id)));
  const pos = { BTC: { qtd: 0, custo: 0, realizado: 0 }, ETH: { qtd: 0, custo: 0, realizado: 0 } }, vendasMes = {};
  for (const m of movs) {
    const p = pos[m.ativo]; if (!p) continue;
    if (m.tipo === "compra") { p.qtd += m.qtd; p.custo += m.valor_brl; continue; }
    const frac = p.qtd > 0 ? Math.min(1, m.qtd / p.qtd) : 0, sai = p.custo * frac;
    p.realizado += m.valor_brl - sai; p.custo -= sai; p.qtd = Math.max(0, p.qtd - m.qtd);
    vendasMes[m.data.slice(0, 7)] = (vendasMes[m.data.slice(0, 7)] || 0) + m.valor_brl;
  }
  for (const k of Object.keys(pos)) if (pos[k].qtd < 1e-9) { pos[k].qtd = 0; pos[k].custo = 0; }
  return { movs, pos, vendasMes };
}
const num = (t) => { const v = parseFloat(String(t || "").trim().replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return Number.isFinite(v) ? v : NaN; };
const qtdFmt = (q) => q.toLocaleString("pt-BR", { maximumFractionDigits: 8 });
const hojeIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

function registrar(agora, aoSalvar) {
  const st = { tipo: "compra", ativo: "BTC" };
  const fechar = abrirSheet("Registrar cripto", `<div class="form-cripto">
      <span class="campo">Operação</span><div class="opcoes" data-g="tipo"><button data-v="compra" class="sel">Compra</button><button data-v="venda">Venda</button></div>
      <span class="campo">Ativo</span><div class="opcoes" data-g="ativo"><button data-v="BTC" class="sel">Bitcoin</button><button data-v="ETH">Ethereum</button></div>
      <label class="campo" for="cr-data">Data</label><input id="cr-data" type="date" value="${hojeIso()}" max="${hojeIso()}">
      <label class="campo" for="cr-qtd">Quantidade (como no extrato, ex.: 0,00412)</label><input id="cr-qtd" inputmode="decimal" autocomplete="off" placeholder="0,00000000">
      <label class="campo" for="cr-val">Valor total em R$, com a taxa</label><input id="cr-val" inputmode="decimal" autocomplete="off" placeholder="0,00">
      <label class="campo" for="cr-onde">Onde</label><input id="cr-onde" value="Nubank" autocomplete="off">
      <p class="cr-aviso" id="cr-aviso" aria-live="polite"></p>
      <button class="btn-primario" id="cr-salvar">Salvar</button>
      <p class="rodape-secao">Fica no seu Drive (cripto_carteira.json), junto das premissas. Troca entre criptos: registre uma venda e uma compra (conta no limite de R$ 35 mil).</p>
    </div>`, (sh) => {
    $$(".opcoes", sh).forEach((g) => g.addEventListener("click", (ev) => { const b = ev.target.closest("button"); if (!b) return; st[g.dataset.g] = b.dataset.v; $$("button", g).forEach((x) => x.classList.toggle("sel", x === b)); conferir(); }));
    const aviso = $("#cr-aviso", sh);
    const ler_ = () => ({ data: $("#cr-data", sh).value, qtd: num($("#cr-qtd", sh).value), valor: num($("#cr-val", sh).value), onde: $("#cr-onde", sh).value.trim() || "Nubank" });
    // Preço implícito contra a cotação de agora: pega quantidade digitada na unidade errada antes de gravar.
    const conferir = () => {
      const f = ler_(), cot = agora[st.ativo.toLowerCase()]?.preco;
      if (!(f.qtd > 0) || !(f.valor > 0)) { aviso.textContent = ""; return; }
      const imp = f.valor / f.qtd, dif = cot ? imp / cot - 1 : 0;
      aviso.className = "cr-aviso" + (Math.abs(dif) > 0.25 ? " warn" : "");
      aviso.textContent = `Preço implícito ${brl(imp)} por ${st.ativo}` + (cot ? `; cotação de hoje ${brl(cot)}${Math.abs(dif) > 0.25 ? ". Diferença grande: confira a quantidade." : "."}` : ".");
    };
    ["cr-qtd", "cr-val"].forEach((id) => $("#" + id, sh).addEventListener("input", conferir));
    $("#cr-salvar", sh).addEventListener("click", () => {
      const f = ler_();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.data) || f.data > hojeIso()) { aviso.className = "cr-aviso warn"; aviso.textContent = "Data inválida."; return; }
      if (!(f.qtd > 0) || !(f.valor > 0)) { aviso.className = "cr-aviso warn"; aviso.textContent = "Preencha quantidade e valor."; return; }
      if (st.tipo === "venda") { const p = posicaoCripto().pos[st.ativo]; if (f.qtd > p.qtd + 1e-9) { aviso.className = "cr-aviso warn"; aviso.textContent = `Venda maior que a posição registrada (${qtdFmt(p.qtd)} ${st.ativo}).`; return; } }
      const movimentos = [...(estado.config.cripto?.movimentos || []), { id: Date.now().toString(36), data: f.data, tipo: st.tipo, ativo: st.ativo, qtd: +f.qtd.toFixed(8), valor_brl: +f.valor.toFixed(2), local: f.onde }];
      salvarConfig("cripto", { movimentos }, "Registro salvo");
      fechar(); aoSalvar();
    });
  });
}

function blocoPosicao(agora, base, teto) {
  const { movs, pos, vendasMes } = posicaoCripto();
  const mes = hojeIso().slice(0, 7), vendido = vendasMes[mes] || 0;
  const linhas_ = Object.entries(pos).filter(([, p]) => p.qtd > 0).map(([k, p]) => ({ k, ...p, valor: p.qtd * (agora[k.toLowerCase()]?.preco || 0) }));
  const valor = linhas_.reduce((s, x) => s + x.valor, 0), custo = linhas_.reduce((s, x) => s + x.custo, 0);
  const peso = base > 0 ? (valor / (base + valor)) * 100 : null;
  const alvo = teto > 0 && base > 0 ? (teto / 100) * (base + valor) : null;
  return { valor, peso, html: `
    <section class="secao">
      <div class="secao-cab"><h2>Sua posição fora da B3</h2><span class="acessorio">${movs.length ? `${movs.length} ${movs.length === 1 ? "registro" : "registros"}` : "registrada por você"}</span></div>
      ${linhas_.length ? `<div class="lista">${linhas_.map((x) => `<div class="cel"><div class="principal"><div class="t">${x.k === "BTC" ? "Bitcoin" : "Ethereum"}</div>
          <div class="d num">${qtdFmt(x.qtd)} ${x.k} · custo ${brl(x.custo)}${x.realizado ? ` · ganho realizado ${brl(x.realizado)}` : ""}</div></div>
          <div class="direita num">${brl(x.valor)}<div class="d ${cls(x.valor - x.custo)}">${pct(((x.valor / x.custo) - 1) * 100, 1)}</div></div></div>`).join("")}
        <div class="cel"><div class="principal"><div class="t">Total</div><div class="d num">${peso == null ? "" : `${pctAbs(peso, 1)} do patrimônio`}${alvo != null ? `<br>teto ${pctAbs(teto, 1)} = <span class="nw">${brl(alvo)}</span>, ${alvo > valor ? `faltam <span class="nw">${brl(alvo - valor)}</span>` : `acima <span class="nw">${brl(valor - alvo)}</span>`}` : ""}</div></div><div class="direita num"><b>${brl(valor)}</b><div class="d ${cls(valor - custo)}">${brlC(valor - custo)}</div></div></div>
      </div>` : `<div class="callout tint"><b>Nenhuma compra registrada.</b> Cripto comprada direto (Nubank Cripto) não aparece na B3 nem no Open Finance. Registre cada compra e venda: o app mede o peso contra o teto${teto > 0 ? ` de ${pctAbs(teto, 1)}${alvo ? ` (${brl(alvo)})` : ""}` : ""}, o custo para o IR e o limite de isenção, e o Cowork confere a execução.</div>`}
      <button class="btn-secundario" id="cr-novo" style="margin-top:12px;width:100%">Registrar compra ou venda</button>
      ${movs.length ? `<details class="recolhe"><summary><span>Registros</span><svg class="chev" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg></summary><div class="lista" style="margin-top:8px">${movs.slice().reverse().map((m) => `<div class="cel"><div class="principal"><div class="t">${m.tipo === "compra" ? "Compra" : "Venda"} de ${qtdFmt(m.qtd)} ${esc(m.ativo)}</div><div class="d num">${m.data.slice(8, 10)}/${m.data.slice(5, 7)}/${m.data.slice(2, 4)} · ${esc(m.local || "")} · ${brl(m.valor_brl / m.qtd)} por ${esc(m.ativo)}</div></div><div class="direita num">${brlC(m.valor_brl)}<div><button class="link-btn" data-apagar="${esc(m.id)}">Apagar</button></div></div></div>`).join("")}</div></details>` : ""}
      <p class="rodape-secao num">Vendas de cripto em ${mesCurto(mes)}: ${brl(vendido)} de ${brl(ISENCAO_MES)} isentos${vendido > ISENCAO_MES ? ". Passou do limite: o ganho do mês inteiro paga 15% (DARF até o último dia útil do mês seguinte)." : vendido > ISENCAO_MES * 0.8 ? ". Perto do limite: a próxima venda pode tirar a isenção do mês todo." : "."}${linhas_.length ? ` No IR, Bens e Direitos, grupo 08 (01 bitcoin, 02 ethereum), pelo custo: ${linhas_.map((x) => `${x.k} ${brl(x.custo)}`).join(", ")}; obrigatório a partir de R$ 5 mil de custo por ativo.` : ""}</p>
    </section>` };
}

// ---------- Estatística ----------
const media = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const dp = (xs) => { const m = media(xs); return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)); };
const corr = (a, b) => { const ma = media(a), mb = media(b); let n = 0, da = 0, db = 0; for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; } return n / Math.sqrt(da * db); };
const acum = (rs) => rs.reduce((p, r) => p * (1 + r), 1) - 1;
const anual = (rs) => (Math.pow(1 + acum(rs), 12 / rs.length) - 1);
const piorQueda = (rs) => { let v = 1, topo = 1, pior = 0; for (const r of rs) { v *= 1 + r; topo = Math.max(topo, v); pior = Math.min(pior, v / topo - 1); } return pior; };
/** Retornos mensais por mês (AAAA-MM) a partir dos fechamentos; o mês corrente (incompleto) fica de fora. */
function retornos(mensal) {
  const hoje = ym(Date.now()), o = {};
  for (let i = 1; i < mensal.length; i++) if (mensal[i].mes < hoje && mensal[i - 1].c > 0) o[mensal[i].mes] = mensal[i].c / mensal[i - 1].c - 1;
  return o;
}
/** Fatia do risco (variância) e volatilidade da carteira com peso w no ativo c (rebalanceado). */
function orcamento(w, sc, sp, rho) {
  const v = w * w * sc * sc + (1 - w) ** 2 * sp * sp + 2 * w * (1 - w) * rho * sc * sp;
  return { fatia: (w * sc * (w * sc + (1 - w) * rho * sp)) / v, vol: Math.sqrt(v) };
}

function medir(d) {
  const serie = (estado.faces.investimentos.serie || []).filter((r) => r.r_consolidado != null);
  const r = Object.fromEntries(ATIVOS.map((a) => [a.k, retornos(d[a.k]?.mensal || [])]));
  const comuns = serie.filter((s) => ATIVOS.every((a) => r[a.k][s.mes] != null)).slice(-36);
  const col = (k) => comuns.map((s) => (k === "cart" ? s.r_consolidado : k === "ibov" ? s.ibov : r[k][s.mes]));
  const n = comuns.length, j = {};
  for (const k of ["btc", "eth", "cart", "ibov"]) {
    const xs = col(k);
    if (n < 12 || xs.some((x) => x == null)) { j[k] = null; continue; }
    j[k] = { r12: acum(xs.slice(-12)), anual: anual(xs), vol: dp(xs) * Math.sqrt(12), queda: piorQueda(xs), cCart: k === "cart" ? 1 : corr(xs, col("cart")), cIbov: k === "ibov" ? 1 : corr(xs, col("ibov")), xs };
  }
  const agora = {};
  for (const a of ATIVOS) {
    const x = d[a.k]; if (!x?.diario?.length) continue;
    const dia = x.diario, ult = dia[dia.length - 1].c;
    const mm200 = dia.length >= 200 ? media(dia.slice(-200).map((p) => p.c)) : null;
    const lr = dia.slice(-366).map((p, i, xs) => (i ? Math.log(p.c / xs[i - 1].c) : null)).filter((v) => v != null);
    const topo = Math.max(...x.mensal.map((m) => m.h), ...dia.map((p) => p.c));
    const mTopo = x.mensal.find((m) => m.h === topo)?.mes || null;
    const ini = dia.find((p) => ym(p.t) === ym(Date.now())) || null;
    agora[a.k] = { preco: ult, usd: x.usd ?? null, mm200, acimaMM: mm200 ? ult / mm200 - 1 : null, topo, mTopo, doTopo: ult / topo - 1,
      vol30: dp(lr.slice(-30)) * Math.sqrt(365), vol1a: dp(lr) * Math.sqrt(365), noMes: ini ? ult / dia[Math.max(0, dia.indexOf(ini) - 1)].c - 1 : null };
  }
  // Contrafactual: w no ativo, rebalanceado todo mês, tirado proporcionalmente do resto da carteira.
  const contra = (k, w) => { if (!j[k] || !j.cart) return null; const rs = j.cart.xs.map((rc, i) => (1 - w) * rc + w * j[k].xs[i]); return { anual: anual(rs), queda: piorQueda(rs), vol: dp(rs) * Math.sqrt(12) }; };
  const ed = estado.faces.investimentos.edicao, teto = ed ? (premissas(ed).limites.cripto_max ?? 0) / 100 : 0;
  const lista = [["btc", 0.01], ["btc", 0.02], ["btc", 0.04], ["eth", 0.02]];
  if (teto > 0 && !lista.some(([k, w]) => k === "btc" && Math.abs(w - teto) < 1e-6)) lista.push(["btc", teto]);
  const pesos = lista.sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] === "btc" ? -1 : 1)).filter(([k]) => j[k] && j.cart)
    .map(([k, w]) => ({ k, w, teto: k === "btc" && Math.abs(w - teto) < 1e-6, ...orcamento(w, j[k].vol, j.cart.vol, j[k].cCart), hist: contra(k, w) }));
  const pos = (edicaoDe("investimentos")?.acoes || []).filter((x) => TICKERS_CRIPTO.test(String(x.papel || "").toUpperCase()));
  return { j, n, meses: comuns.map((s) => s.mes), de: comuns[0]?.mes, ate: comuns[n - 1]?.mes, agora, pesos, pos };
}

// ---------- Tela ----------
const FONTES = [
  ["BlackRock Investment Institute, \"Sizing bitcoin in portfolios\" (dez/2024)", "https://www.blackrock.com/institutions/en-us/insights/thought-leadership/portfolio-design/sizing-bitcoin-in-portfolios", "Numa carteira 60/40, 1% em bitcoin responde por ~2% do risco, 2% por ~5% e 4% por ~14% (uma big tech média, ~4%). Conclui que 1% a 2% é razoável para quem aceita o ativo; acima disso o risco cresce desproporcionalmente."],
  ["Morgan Stanley, Global Investment Committee (out/2025)", "https://www.theblock.co/post/373562/morgan-stanley-sets-4-crypto-cap-opportunistic-portfolios-aligning-blackrock-grayscale", "Teto por perfil: 0% em preservação de patrimônio e renda, 2% em crescimento equilibrado, 3% em crescimento de mercado, 4% em crescimento oportunista. Rebalancear sempre; 6% quase dobrou a volatilidade de uma carteira de crescimento nas simulações."],
  ["Fidelity, \"How bitcoin may impact your portfolio\"", "https://institutional.fidelity.com/advisors/insights/topics/investing-ideas/how-bitcoin-may-impact-your-portfolio", "Correlação do bitcoin com ações de 0,53 em 3 anos (até mar/24), contra 0,26 com títulos: tende a seguir a direção da bolsa, com mais amplitude. A diversificação existe, mas é menor do que nos primeiros anos."],
  ["Liu e Tsyvinski, Review of Financial Studies 34(6), 2021", "https://www.nber.org/papers/w24877", "Cripto não tem exposição aos fatores comuns de ações, macro, moedas e commodities; o que explica o retorno é momento (série temporal) e atenção do investidor. Custo de mineração e \"preço sobre dividendo\" não previram nada."],
  ["Vanguard (dez/2025)", "https://investor.vanguard.com/investor-resources-education/article/the-future-of-cryptocurrency", "O contraponto: passou a permitir ETFs de cripto de terceiros, mas não cria produto próprio e trata o bitcoin como colecionável especulativo, sem fluxo de caixa. Útil para lembrar que o retorno esperado não tem âncora fundamental."],
];
const VEICULOS = [
  ["ETF na B3", "HASH11 (cesta: ~70% BTC, 20% ETH), QBTC11, BITH11 (BTC), ETHE11, QETH11 (ETH)", "15% sobre o ganho, sem a isenção de R$ 20 mil das ações; 20% em day trade. Entra no informe da B3 e no app. Taxa de 0,3% a 0,75% ao ano."],
  ["BDR", "IBIT39 (ETF da BlackRock)", "15% sobre o ganho, sem isenção. Exposição ao dólar além do bitcoin; liquidez menor que a do ETF local."],
  ["Direto, exchange brasileira", "BTC e ETH comprados em corretora nacional", "Vendas de até R$ 35 mil no mês isentas; acima, 15% a 22,5% sobre o ganho. A MP 1.303, que acabaria com a isenção, caducou em 08/10/2025. Custódia é sua ou da corretora: risco operacional."],
  ["Direto, exchange estrangeira", "Binance, Coinbase etc.", "Sem a isenção de R$ 35 mil (Lei 14.754/23); declaração à Receita (DeCripto) acima do limite mensal. O mais trabalhoso para o IR."],
];

const f1 = (v) => pct(v * 100, 1), fAbs = (v) => pctAbs(v * 100, 0), fAbs1 = (v) => pctAbs(v * 100, 1), fc = (v) => (v == null ? "n/d" : v.toFixed(2).replace(".", ","));

export async function telaCripto(el, opts = {}) {
  el.innerHTML = `<div class="estado-face"><b>Buscando cotações…</b>Bitcoin e Ethereum em reais.</div>`;
  let d;
  try { d = await dadosCripto(); }
  catch { el.innerHTML = `<div class="estado-face"><b>Cotações indisponíveis</b>Sem conexão com as fontes públicas (Binance e CoinGecko). Tente de novo com internet.</div>`; return; }
  if (!el.isConnected) return;
  const m = medir(d), { j, agora } = m;
  const b = agora.btc, e = agora.eth;
  const p2 = m.pesos.find((p) => p.k === "btc" && p.w === 0.02);
  const ed = estado.faces.investimentos.edicao, teto = ed ? premissas(ed).limites.cripto_max ?? 0 : null;
  // Base sem cripto: o patrimônio do report, menos a cripto que o Cowork já tenha somado nele.
  const patrBase = ed ? exposicao(ed).tot - (+ed.cripto?.valor_brl || 0) : null;
  const pf = blocoPosicao(agora, patrBase, teto || 0);
  const pesoAtual = m.pos.reduce((s, x) => s + (+x.pct_patr || 0), 0) + (pf.peso || 0);
  const cw = ed?.cripto || null;   // leitura do Cowork, quando vier no JSON
  const titulo = b ? `Bitcoin ${b.doTopo < -0.2 ? `a ${fAbs(-b.doTopo)} abaixo do topo` : "perto do topo"}, ${b.acimaMM == null ? "" : b.acimaMM < 0 ? "abaixo da média de 200 dias" : "acima da média de 200 dias"}` : "Bitcoin e Ethereum";
  const sinal = (x) => (x == null ? "" : x >= 0 ? "pos" : "neg");

  el.innerHTML = `
    <div class="card heroi">
      <div class="rotulo">${esc(titulo)}</div>
      <div class="cripto-par">${ATIVOS.map((a) => { const x = agora[a.k]; return x ? `<div><span class="cripto-nome"><i style="background:${a.cor}"></i>${a.nome}</span>
        <b class="num">${brlK(x.preco)}</b>${x.usd ? `<span class="d num">US$ ${Math.round(x.usd).toLocaleString("pt-BR")}</span>` : ""}
        <span class="d num"><span class="${sinal(x.noMes)}">${x.noMes == null ? "" : f1(x.noMes) + " no mês"}</span>${j[a.k] ? ` · <span class="${sinal(j[a.k].r12)}">${f1(j[a.k].r12)} em 12m</span>` : ""}</span>
        <span class="d num">${fAbs(-x.doTopo)} abaixo do topo (${mesCurto(x.mTopo)})</span></div>` : ""; }).join("")}</div>
      <div class="delta" style="color:var(--label-2);margin-top:8px">${pesoAtual ? `Você tem ${pctAbs(pesoAtual, 1)} do patrimônio em cripto (${esc([...m.pos.map((x) => x.papel), ...(pf.valor ? ["fora da B3"] : [])].join(", "))}).` : "Hoje a carteira não tem cripto."} ${teto == null ? "" : teto > 0 ? `Seu teto em Estratégia: ${pctAbs(teto, 1)} do patrimônio.` : "Teto em Estratégia: 0%, só acompanhar."} Fonte: ${esc(d.fonte)}${d.velho ? " (última cotação guardada)" : ""}, ${esc(dataCurta(d.em))}.</div>
    </div>

    ${pf.html}

    ${cw?.leitura ? callout(`Leitura do report de ${mesCurto(estado.faces.investimentos.edicao.edicao)}.`, esc(cw.leitura), "tint") : ""}

    ${m.n >= 12 ? `<section class="secao">
      <div class="secao-cab"><h2>Contra a sua carteira</h2><span class="acessorio">${mesCurto(m.de)} a ${mesCurto(m.ate)} · ${m.n} meses</span></div>
      <div class="card">
        <div class="grafico" id="g-cripto"></div>
        <div class="leitura" id="l-cripto"></div>
      </div>
      <div class="tabela" style="margin-top:8px"><table>
        <thead><tr><th>Ativo</th><th>12m</th><th>Ao ano</th><th>Vol. anual</th><th>Pior queda</th><th>Corr. carteira</th><th>Corr. Ibov</th></tr></thead>
        <tbody>${[["btc", "Bitcoin"], ["eth", "Ethereum"], ["cart", "Sua carteira"], ["ibov", "Ibovespa"]].filter(([k]) => j[k]).map(([k, r]) => `<tr><td>${r}</td>
          <td class="${cls(j[k].r12)}">${f1(j[k].r12)}</td><td class="${cls(j[k].anual)}">${f1(j[k].anual)}</td><td>${fAbs(j[k].vol)}</td><td class="neg">${f1(j[k].queda)}</td>
          <td>${k === "cart" ? "—" : fc(j[k].cCart)}</td><td>${k === "ibov" ? "—" : fc(j[k].cIbov)}</td></tr>`).join("")}</tbody>
      </table></div>
      <p class="rodape-secao num">Retornos mensais em reais, mês fechado; carteira = TWR consolidado do report. Volatilidade e correlação com ${m.n} meses: com janela curta, a correlação oscila muito (a da Fidelity foi de 0,14 a 0,53 conforme o período). Em reais entra o câmbio: quando a bolsa daqui cai, o real costuma cair junto e o bitcoin em reais sobe, o que puxa a correlação com o Ibovespa para baixo.</p>
    </section>

    <section class="secao">
      <div class="secao-cab"><h2>Quanto risco cada peso traria</h2><span class="acessorio">régua da BlackRock</span></div>
      <div class="tabela"><table>
        <thead><tr><th>Peso</th><th>Parte do risco</th><th>Vol. carteira</th><th>Ao ano, ${m.n}m</th><th>Pior queda</th></tr></thead>
        <tbody><tr class="ref"><td>Sem cripto</td><td>—</td><td>${fAbs1(j.cart.vol)}</td><td class="${cls(j.cart.anual)}">${f1(j.cart.anual)}</td><td class="neg">${f1(j.cart.queda)}</td></tr>
        ${m.pesos.map((p) => `<tr class="${p.teto ? "teto" : ""}"><td>${pctAbs(p.w * 100, p.w * 100 % 1 ? 1 : 0)} em ${p.k === "btc" ? "bitcoin" : "ethereum"}${p.teto ? " · seu teto" : ""}</td><td><b>${fAbs1(p.fatia)}</b></td><td>${fAbs1(p.vol)}</td><td class="${cls(p.hist.anual)}">${f1(p.hist.anual)}</td><td class="neg">${f1(p.hist.queda)}</td></tr>`).join("")}</tbody>
      </table></div>
      <p class="rodape-secao num">"Parte do risco" é a fatia da variância da carteira que o ativo passaria a responder, com a volatilidade e a correlação medidas acima. As duas últimas colunas são o contrafactual: o peso rebalanceado todo mês, tirado proporcionalmente do resto da carteira, nos mesmos ${m.n} meses.${p2 ? ` Com 2% em bitcoin, ${fAbs1(p2.fatia)} do risco da sua carteira viria dele (na 60/40 da BlackRock, ~5%)${p2.fatia < 0.05 ? `: menos, porque a correlação medida em reais é ${j.btc.cCart < 0.2 ? "baixa" : "moderada"} (${fc(j.btc.cCart)})` : `: mais, porque a sua carteira é mais calma que uma 60/40`}. Teste de estresse: se a correlação subisse a 0,5 (a da Fidelity com ações), a fatia iria a ${fAbs1(orcamento(0.02, j.btc.vol, j.cart.vol, 0.5).fatia)}; em crise, correlações sobem.` : ""}</p>
    </section>` : `<div class="callout warn"><b>Série curta.</b> Para medir correlação e risco contra a carteira são precisos 12 meses em comum; a fonte de reserva só tem 365 dias.</div>`}

    <section class="secao">
      <div class="secao-cab"><h2>Sinais de hoje</h2><span class="acessorio">o que a evidência usa</span></div>
      <div class="lista">${ATIVOS.filter((a) => agora[a.k]).map((a) => { const x = agora[a.k]; return `
        <div class="cel"><div class="principal"><div class="t">${a.nome} · momento</div><div class="d">Preço ${x.acimaMM == null ? "sem 200 dias de série" : `${fAbs(Math.abs(x.acimaMM))} ${x.acimaMM >= 0 ? "acima" : "abaixo"} da média de 200 dias`}. Momento é o fator com evidência mais firme em cripto (Liu e Tsyvinski).</div></div><div class="direita"><span class="chip ${x.acimaMM == null ? "" : x.acimaMM >= 0 ? "pos" : "neg"}">${x.acimaMM == null ? "n/d" : x.acimaMM >= 0 ? "positivo" : "negativo"}</span></div></div>
        <div class="cel"><div class="principal"><div class="t">${a.nome} · volatilidade</div><div class="d">${fAbs(x.vol30)} ao ano nos últimos 30 dias, contra ${fAbs(x.vol1a)} em 12 meses${j.cart ? `; a sua carteira, ${fAbs(j.cart.vol)}` : ""}.</div></div><div class="direita"><span class="chip ${x.vol30 > x.vol1a * 1.2 ? "neg" : ""}">${x.vol30 > x.vol1a * 1.2 ? "estressada" : "normal"}</span></div></div>`; }).join("")}
      </div>
      <p class="rodape-secao">Sinal descreve o regime, não manda comprar nem vender. Notícia que mexeu no preço entra pelo repositório de notícias no report do mês (ex.: em 04/12, o alerta das big techs sobre criptografia pós-quântica derrubou o bitcoin 14% no dia, segundo a Daily Brew).</p>
    </section>

    <section class="secao">
      <div class="secao-cab"><h2>Como entraria</h2><span class="acessorio">veículo e imposto</span></div>
      <div class="lista">${VEICULOS.map(([t, ex, ir]) => `<div class="cel"><div class="principal"><div class="t">${t}</div><div class="d">${esc(ex)}</div><div class="d" style="margin-top:4px;color:var(--label)">${esc(ir)}</div></div></div>`).join("")}</div>
      <p class="rodape-secao">Sem aporte em ações pela sua regra: cripto entraria com dinheiro novo ou saindo da renda fixa, e não usa o teto de R$ 20 mil de vendas isentas. Regras de IR conferidas em dez/2026; confirme com a Receita ou um contador antes de operar.</p>
    </section>

    <section class="secao">
      <div class="secao-cab"><h2>Referências</h2><span class="acessorio">o que as casas dizem</span></div>
      <div class="lista">${FONTES.map(([t, u, r]) => `<a class="cel" href="${u}" target="_blank" rel="noopener noreferrer"><div class="principal"><div class="t">${esc(t)}</div><div class="d">${esc(r)}</div></div></a>`).join("")}</div>
      <p class="rodape-secao">Análise para apoiar a sua decisão, não recomendação de investimento: o app não é consultor registrado. O peso é decisão sua, no "Teto de cripto" da aba Estratégia (0 = só acompanhar); o report do Cowork respeita esse teto. ${opts.noReport ? "A mesma visão está no Explorar, em Investimentos › Cripto." : "Também aparece como seção do report de investimentos."}</p>
    </section>`;

  $("#cr-novo", el)?.addEventListener("click", () => registrar(agora, () => telaCripto(el, opts)));
  $$("[data-apagar]", el).forEach((b) => b.addEventListener("click", () => {
    const fechar = abrirSheet("Apagar registro", `<p class="rpt-p">Apagar este registro de cripto? O custo e o peso são recalculados; o arquivo no Drive é atualizado.</p><button class="btn-primario perigo" id="cr-apagar-ok">Apagar</button>`, (sh) => {
      $("#cr-apagar-ok", sh).addEventListener("click", () => {
        salvarConfig("cripto", { movimentos: (estado.config.cripto?.movimentos || []).filter((x) => x.id !== b.dataset.apagar) }, "Registro apagado");
        fechar(); telaCripto(el, opts);
      });
    });
  }));
  if (m.n < 12) return;
  const base = (() => { const [a, mm] = m.de.split("-").map(Number); return mm === 1 ? `${a - 1}-12` : `${a}-${String(mm - 1).padStart(2, "0")}`; })();
  const pts = (xs) => { let v = 1; return [0, ...xs.map((r) => ((v *= 1 + r) - 1) * 100)]; };
  const ser = [
    { nome: "Bitcoin", cor: ATIVOS[0].cor, pts: pts(j.btc.xs) },
    ...(j.eth ? [{ nome: "Ethereum", cor: ATIVOS[1].cor, pts: pts(j.eth.xs), fina: true }] : []),
    { nome: "Carteira", cor: "var(--label)", pts: pts(j.cart.xs) },
  ];
  const rot = [base, ...m.meses];
  linhas($("#g-cripto", el), rot, ser, {
    fmtX: mesCurto, altura: 220, rotulosFim: true, fmtFim: (v) => pct(v, 0), aria: "Retorno acumulado de bitcoin, ethereum e da carteira, em reais",
    aoSelecionar: (i) => { $("#l-cripto", el).innerHTML = `<div class="quando">${i === 0 ? `Base: fim de ${mesLongo(base)}` : `${mesCurto(m.de)} a ${mesCurto(rot[i])}`}</div><div class="linhas num">${ser.map((s) => `<span>${s.nome} <b class="${cls(s.pts[i])}">${pct(s.pts[i], 0)}</b></span>`).join("")}</div>`; },
  });
}

/** Seção nativa acrescentada ao report de investimentos. */
export const secaoCripto = { num: null, curto: "Cripto", titulo: "Bitcoin e Ethereum na carteira", render: (el) => telaCripto(el, { noReport: true }) };
