// v0.10: o app não espera o report do Cowork. Assim que a fatura do Nubank (CSV) ou o relatório consolidado da B3
// (Excel) do mês chega ao Drive, o app monta a edição daquele mês sozinho, com as mesmas contas do report
// (fatura, à vista, parcelas novas e antigas, médias, categorias; patrimônio, posições e renda fixa da B3).
// O que é análise (título editorial, alavancas, consenso, efetividade, TWR contra índices, decisões) continua
// sendo do report: quando ele sai para o mesmo mês, passa a valer o dele. Nada aqui é estimado: campo que só o
// report calcula fica null e a seção some.
import { estado, gravar, somaMeses, mesCurto, brlMil, FACES } from "./core.js";
import { NATUREZA_DE } from "./taxonomia.js";
import { historicoB3 } from "./b3.js";
import { regimeDe, fgcDe } from "./adaptador.js";

const r0 = (v) => Math.round(+v || 0);
const media = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const semAcento = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const hojeIso = () => new Date().toISOString().slice(0, 10);
const baseNome = (t) => String(t || "").replace(/\s*-?\s*parcela\s+\d+\s*\/\s*\d+\s*$/i, "").trim();

/** Edição do cartão do mês da fatura fechada mais nova do histórico, se ela for mais nova que a do report. */
export function edicaoCartaoApp(rep, h) {
  const meses = Object.keys(h || {}).filter((m) => h[m]?.l?.length).sort();
  const ult = meses[meses.length - 1];
  if (!rep?.meta || !ult || ult <= rep.edicao) return null;
  const x = h[ult], ant = h[somaMeses(ult, -1)];
  const janela12 = meses.filter((m) => m > somaMeses(ult, -12) && m <= ult);
  const ano = meses.filter((m) => m.slice(0, 4) === ult.slice(0, 4) && m <= ult);

  // Categorias por mês, das linhas já classificadas pela taxonomia (a mesma do report). Pagamento não entra no CSV resumido.
  const catsDe = (m) => {
    const o = {};
    for (const [, , v, c] of h[m].l) { const k = c || "Diversos"; o[k] = (o[k] || 0) + (+v || 0); }
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r0(v)]).filter(([, v]) => v));
  };
  const categorias_mes = { ...(rep.categorias_mes || {}) };
  for (const m of meses) categorias_mes[m] = catsDe(m);
  const media12 = (nome) => r0(media(janela12.map((m) => categorias_mes[m]?.[nome] || 0)));
  const tetos = Object.fromEntries((rep.categorias || []).map((c) => [c.nome, c.teto ?? null]));
  const atualCats = categorias_mes[ult];
  const nomes = [...new Set([...Object.keys(atualCats), ...janela12.flatMap((m) => Object.keys(categorias_mes[m] || {}))])];
  const categorias = nomes.map((nome) => ({ nome, natureza: NATUREZA_DE[nome] || "Diversos", valor: atualCats[nome] || 0, media_12m: media12(nome), teto: tetos[nome] ?? null }))
    .filter((c) => c.valor || c.media_12m).sort((a, b) => b.valor - a.valor || b.media_12m - a.media_12m);

  const porNat = {};
  for (const c of categorias) {
    const n = (porNat[c.natureza] ||= { id: semAcento(c.natureza).replace(/[^a-z]/g, ""), rotulo: c.natureza, valor: 0, media_12m: 0 });
    n.valor += c.valor; n.media_12m += c.media_12m;
  }
  const ordemNat = (rep.natureza || []).map((n) => n.rotulo);
  const natureza = Object.values(porNat).sort((a, b) => (ordemNat.indexOf(a.rotulo) + 1 || 99) - (ordemNat.indexOf(b.rotulo) + 1 || 99));

  // Série: os meses fechados do histórico; os do report que o histórico não tem (mais antigos) ficam como estão.
  const doHist = new Set(meses);
  const serie = [
    ...(rep.serie || []).filter((s) => s.status === "fechado" && !doHist.has(s.mes)),
    ...meses.map((m) => ({ mes: m, status: "fechado", fatura: r0(h[m].total), avista: r0(h[m].avista), parcelas_contratadas: r0(h[m].antigas), parcelas_novas: r0(h[m].novas) })),
  ].sort((a, b) => a.mes.localeCompare(b.mes));
  const fech = serie.map((s) => s.fatura);

  // Parcelas ainda por vir: as linhas "Parcela k/N" (k < N) da fatura, ancoradas no mês da última.
  const recorrentes = x.l.map(([, t, v, c]) => ({ t, v: +v || 0, c, m: String(t || "").match(/parcela\s+(\d+)\s*\/\s*(\d+)/i) }))
    .filter((p) => p.m && p.v > 0 && +p.m[1] < +p.m[2])
    .map((p) => ({ estabelecimento: baseNome(p.t), valor: Math.round(p.v * 100) / 100, total: +p.m[2], fim: somaMeses(ult, +p.m[2] - +p.m[1]), categoria: p.c || "" }));

  const div = {};
  for (const [, t, v, c] of x.l) if ((c || "Diversos") === "Diversos" && +v > 0) div[baseNome(t)] = (div[baseNome(t)] || 0) + +v;
  const diversos_top = Object.entries(div).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([estabelecimento, valor]) => ({ estabelecimento, valor: r0(valor) }));

  const atual = r0(x.total), meta = rep.meta.valor, gap = atual - meta, med12 = r0(media(janela12.map((m) => h[m].total)));
  return {
    schema: 1, origem: "app", face: "cartao", edicao: ult, revisao: 1, gerado_em: hojeIso(), data_base: x.ate || null, base_report: rep.edicao,
    fonte: `app: ${x.arquivo || "fatura"} lida do Drive`,
    titulo: `Fatura de ${mesCurto(ult)}: ${brlMil(atual)}, ${brlMil(Math.abs(gap))} ${gap > 0 ? "acima" : "abaixo"} da meta de ${brlMil(meta)}`,
    subtitulo: `Média de ${ult.slice(0, 4)} em ${brlMil(r0(media(ano.map((m) => h[m].total))))}; últimos 12 meses em ${brlMil(med12)}.`,
    meta: rep.meta,
    fatura: {
      atual, anterior: ant ? r0(ant.total) : null, media_ano: r0(media(ano.map((m) => h[m].total))), media_12m: med12,
      minimo_hist: fech.length ? Math.min(...fech) : null, maximo_hist: fech.length ? Math.max(...fech) : null,
      avista: r0(x.avista), parcelas_contratadas: r0(x.antigas), parcelas_novas: r0(x.novas), consumo_novo: r0(x.avista + x.novas),
      rigidez_pct: atual ? Math.round((x.antigas / x.total) * 100) : null, n_txn: x.n,
    },
    aberta: null, natureza, categorias, categorias_mes, serie, parcelas_futuras: [], recorrentes,
    alavancas: [], diversos_top, registro: [], links: {},
    qualidade: `Montada pelo app a partir de ${meses.length} faturas fechadas no Drive, sem esperar o report. Mesmas contas do report: pagamentos fora, parcela 1/N é compra nova, as demais já vinham contratadas.`,
    ressalva: `Alavancas e classificação de Diversos chegam com o report do Cowork de ${mesCurto(ult)}; até lá, valem as do report de ${mesCurto(rep.edicao)}.`,
  };
}

/** Edição de investimentos do mês do relatório consolidado da B3 mais novo, se ele for mais novo que o report. */
export function edicaoInvestApp(rep, meses) {
  const ms = Object.keys(meses || {}).filter((m) => !meses[m].erro && meses[m].tot).sort();
  const ult = ms[ms.length - 1];
  if (!rep || !ult || ult <= rep.edicao) return null;
  const b = meses[ult], a = meses[somaMeses(ult, -1)];
  const total = (m) => (m ? m.tot.rv + m.tot.rf : null);
  const atual = total(b), anterior = a && !a.erro ? total(a) : null;
  const rec = Object.fromEntries((rep.acoes || []).map((x) => [x.papel, x.acao]));
  const acoes = b.rv.filter((x) => x.valor > 0).sort((p, q) => q.valor - p.valor).map((x) => ({
    papel: x.t, valor: x.valor, pct_patr: atual ? (x.valor / atual) * 100 : null, qtd: x.qtd, nova: null, custo: null, r1m_pct: null,
    contr12m_pp: null, bc: null, div: null, acao: rec[x.t] || "MANTER",
    posicao: `${x.qtd} ${x.qtd === 1 ? "unidade" : "unidades"}${x.alugado ? `, ${x.alugado} alugadas` : ""}`,
  }));
  const renda_fixa = b.rf.filter((r) => r.valor > 0).sort((p, q) => q.valor - p.valor).map((r) => {
    const ativo = [r.tipo, r.emissor].filter(Boolean).join(" ");
    return { ativo, regime: regimeDe(r.tipo), indexador: r.indexador, valor: r.valor, pct_patr: atual ? (r.valor / atual) * 100 : null, desde: null,
      retorno_pct: null, equiv_bruto_pct: null, pct_cdi: null, fgc: fgcDe(r.tipo), liquidez: r.venc ? `vence ${r.venc.split("-").reverse().join("/")}` : null,
      base: ({ MTM: "a mercado", CURVA: "na curva" })[r.base] || null };
  });
  const varP = anterior != null ? atual - anterior : null;
  const [y, m] = ult.split("-").map(Number), fimMes = new Date(y, m, 0).getDate();
  return {
    schema: 1, origem: "app", edicao: ult, revisao: 1, gerado_em: hojeIso(), data_base: `${ult}-${String(fimMes).padStart(2, "0")}`, base_report: rep.edicao,
    titulo: `Patrimônio na B3 em ${mesCurto(ult)}: ${brlMil(Math.round(atual))}${varP != null ? `, ${brlMil(Math.round(Math.abs(varP)))} ${varP >= 0 ? "a mais" : "a menos"} que em ${mesCurto(somaMeses(ult, -1))}` : ""}`,
    subtitulo: null, links: {},
    // Variação = rendimento + aporte/resgate: sem o extrato de fluxos, o app não separa os dois (o report separa).
    patrimonio: { atual, anterior, variacao_brl: varP, rendimento_brl: null, fluxo_brl: null, twr_mes_pct: null },
    correcoes: [], cards: [], panorama: [], efetividade: null, acoes, acoes_nota: null, decisoes: [],
    renda_fixa, renda_fixa_nota: null, alocacao_rf: [], fluxo_estrangeiro: null,
    plano: rep.plano || [], decisoes_recentes: [], pendencias_dados: [], proxima_edicao: null,
    registro: [], registro_nota: null,
    composicao: { rv: b.tot.rv, rf: b.tot.rf, pct_rv: atual ? (b.tot.rv / atual) * 100 : null, pct_rf: atual ? (b.tot.rf / atual) * 100 : null, pico: null },
    alocacao: null, estat12m: null, sleeves: null, consenso: rep.consenso || null, negociacoes: [], gatilhos: rep.gatilhos || [],
    prefixado: rep.prefixado || null, prejuizo_rv: null, aluguel: null, eventos: [], tese: rep.tese || null, tese_info: rep.tese_info || null,
    fora_b3: rep.fora_b3 ? { ...rep.fora_b3, nota: `Do report de ${mesCurto(rep.edicao)}. ${rep.fora_b3.nota || ""}`.trim() } : null,
    cripto: rep.cripto || null,
    qualidade: `Montada pelo app a partir do relatório consolidado da B3 de ${mesCurto(ult)} (${b.arquivo || "Excel"}), sem esperar o report.`,
    ressalva: `Rendimento, TWR, comparação com Ibovespa e CDI, consenso das casas e decisões chegam com o report do Cowork de ${mesCurto(ult)}; até lá, o consenso e o plano mostrados são os do report de ${mesCurto(rep.edicao)}.`,
  };
}

/** Recalcula as edições do app depois de cada atualização. Falha numa face não afeta a outra nem o report. */
export async function derivarEdicoes() {
  const out = {};
  for (const f of FACES) {
    const st = estado.faces[f];
    try {
      let app = null;
      if (f === "cartao") app = edicaoCartaoApp(st.edicao, estado.historicoCartao);
      else app = edicaoInvestApp(st.edicao, estado.b3 || (await historicoB3()));
      st.app = app; st.erroApp = null; gravar(`${f}:app`, app); out[f] = app?.edicao || null;
    } catch (e) { st.erroApp = e.message; out[f] = null; }
  }
  return out;
}

/** A face está mostrando um mês que o report ainda não cobre? */
export const appNaFrente = (f) => { const st = estado.faces[f]; return !!(st.app && (!st.edicao || st.app.edicao > st.edicao.edicao)); };
