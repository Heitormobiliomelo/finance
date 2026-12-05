// Adaptador: estado_AAAA-MM.json (schema 2, arquivo canônico que o Cowork grava todo mês)
// → modelo de investimentos do app (schema 1). Assim o app lê direto o que já existe na nuvem,
// sem depender de um segundo arquivo. Regra do contrato: o que não vem no estado fica null (n/d),
// nada é estimado para preencher.

// Reais: sem centavos a partir de R$ 100 (padrão do app); abaixo disso, duas casas.
const brlTxt = (v) => (typeof v === "number" ? (v < 0 ? "−" : "") + "R$ " + Math.abs(v).toLocaleString("pt-BR", Math.abs(v) >= 100 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v ?? "");
const num = (v, casas = 2) => Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: casas });
const pctTxt = (v) => (typeof v === "number" ? (v > 0 ? "+" : v < 0 ? "−" : "") + num(v) + "%" : "n/d");
const MAPA_ORDEM = { ABRIR: "COMPRAR", CONFIRMAR: "RESPONDER" };
// Item sem texto (o Cowork às vezes grava só o id, ex.: "tecx11-vender"): título legível a partir do id.
const SIGLAS = new Set(["cra", "cri", "cdb", "lca", "lci", "jsl", "pl", "b3", "xlsx", "mcmv", "ldo", "ir", "rf", "rv", "etf", "bdr", "fgc", "cdi", "ipca"]);
function itemDeId(id) {
  const ws = String(id || "").split("-").filter(Boolean).map((w) => (/^[a-z]{4}\d{1,2}$/.test(w) || SIGLAS.has(w) ? w.toUpperCase() : w));
  // O verbo no fim do id ("tecx11-vender") já está na ordem: tira para não repetir ("Vender TECX11").
  if (ws.length > 1 && /^(vender|comprar|abrir|monitorar|manter|decidir|responder|informar)$/.test(ws[ws.length - 1])) ws.pop();
  const t = ws.join(" ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
const chaveCom =(o, prefixo) => { const k = Object.keys(o || {}).find((x) => x.startsWith(prefixo) && typeof o[x] === "number"); return k ? o[k] : undefined; };
// FGC e IR pelo tipo do título (nome começa pelo instrumento). Debênture: isenção depende de ser incentivada → null.
const fgcDe = (a) => (/^(CDB|LCA|LCI|LC|RDB|LCD)\b/i.test(a) ? true : /^(CRI|CRA|DEB|Deb[eê]nture)\b/i.test(a) ? false : null);
const regimeDe = (a) => (/^(LCA|LCI|CRI|CRA)\b/i.test(a) ? "isento" : /^(CDB|RDB|LC)\b/i.test(a) ? "tributado" : null);

export function adaptarEstado(s) {
  const p = s.patrimonio || {};
  // Panorama em lista ([{janela, acoes, rf_comp...}]) ou em objeto por janela ({"1m": {acoes, rfb, rfc, cons...}}).
  const panLista = Array.isArray(s.panorama) ? s.panorama
    : Object.entries(s.panorama || {}).map(([janela, v]) => ({ janela, ...v, rf_comp: v.rf_comp ?? v.rfc, rf_bruta: v.rf_bruta ?? v.rfb, consolidado: v.consolidado ?? v.cons }));
  const pan = panLista.map((l) => ({ janela: l.janela, acoes: l.acoes, rf: l.rf_comp ?? l.rf_bruta ?? null, consolidado: l.consolidado, ibov: l.ibov, cdi: l.cdi }));
  const p12 = pan.find((l) => l.janela === "12m") || {};
  const card = (id, rotulo, cart, bench, nome, nota) => ({ id, rotulo, benchmark_nome: nome, janela: "12m", carteira_pct: cart ?? null, benchmark_pct: bench ?? null, leitura_brl: null, nota });
  const sl = s[Object.keys(s).find((k) => k.startsWith("sleeves_")) || ""] || {};   // sleeves_out2026, sleeves_nov2026...
  const atual = p.atual ?? chaveCom(p, "b3_") ?? chaveCom(p, "estimado_") ?? null;

  // Recomendação por papel: vem do registro (VENDER/MONITORAR...) do próprio estado.
  const recPorPapel = {};
  (s.registro || []).forEach((r) => {
    const papeis = String(r.item || itemDeId(r.id)).match(/\b[A-Z]{4}\d{1,2}\b/g) || [];
    papeis.forEach((pp) => { if (["VENDER", "COMPRAR", "MONITORAR"].includes(r.ordem)) recPorPapel[pp] = r.ordem; });
  });

  const rfTot = (s.renda_fixa || []).reduce((a, r) => a + (r.valor || 0), 0);
  const aloc = s.alocacao || {};

  return {
    schema: 1, origem: "estado", edicao: s.edicao, revisao: s.revisao || 1, gerado_em: s.revisado_em || s.gerado_em, data_base: s.data_base,
    titulo: s.titulo, subtitulo: null,
    links: { html: s.links?.html_drive || s.links?.artifact || null, docs: s.links?.docs || null },
    // O Cowork às vezes troca os nomes (ex.: nov/26 sem o xlsx: "estimado_30nov", "anterior_31out"): aceita as variantes.
    patrimonio: { atual, anterior: p.anterior ?? chaveCom(p, "anterior_") ?? null,
      rendimento_brl: p.rendimento_twr_brl ?? p.rendimento ?? (p.rendimento_rv_brl != null ? p.rendimento_rv_brl + (p.rendimento_rf_brl_est || 0) : null),
      fluxo_brl: p.fluxo_brl ?? p.fluxo_identificado_brl ?? null, twr_mes_pct: p.twr_mes_pct ?? p.twr_consolidado_pct ?? p.twr_consolidado_pct_est ?? null },
    correcoes: (s.correcoes_aplicadas || []).map((c) => ({ titulo: c.item, texto: `Informado ${brlTxt(c.informado)}; correto ${brlTxt(c.correto)}. ${c.causa || ""}`.trim() })),
    cards: [
      card("rv", "Ações", p12.acoes, p12.ibov, "Ibovespa", sl.internacional ? `No mês, internacional ${pctTxt(sl.internacional.retorno)} contra S&P 500 em reais ${pctTxt(sl.internacional.sp500_brl)}; Brasil ${pctTxt(sl.brasil?.retorno)}.` : ""),
      card("renda_fixa", "Renda fixa", p12.rf, p12.cdi, "CDI", "Retorno comparável (isentos com gross-up)."),
      card("consolidado", "Consolidado", p12.consolidado, p12.cdi, "CDI", ""),
    ],
    panorama: pan,
    efetividade: null,
    acoes: (s.acoes || []).map((a) => ({
      papel: a.papel, valor: a.valor ?? null, pct_patr: a.pct_patr ?? (atual && a.valor != null ? (a.valor / atual) * 100 : null), qtd: a.qtd ?? null,
      nova: a.nova || (a.data ? a.data.slice(8, 10) + "/" + a.data.slice(5, 7) : null), custo: a.custo ?? a.compra ?? null,
      r1m_pct: a.r1m ?? a.r_desde_compra ?? null, contr12m_pp: null, bc: null, div: null,
      acao: recPorPapel[a.papel] || "MANTER",
      posicao: [a.qtd != null ? `${a.qtd} ${a.qtd === 1 ? "unidade" : "unidades"}` : "", a.nova ? `compra nova em ${a.nova} a ${brlTxt(a.custo)}` : "", a.contr_out != null ? `contribuição no mês ${pctTxt(a.contr_out).replace("%", " p.p.")}` : ""].filter(Boolean).join(" · "),
    })),
    acoes_nota: s.consenso?.fonte ? `Consenso: ${s.consenso.fonte}${s.consenso.advfn ? `; ADVFN ${s.consenso.advfn}` : ""}.` : null,
    decisoes: [],
    renda_fixa: (s.renda_fixa || []).map((r) => ({
      ativo: r.ativo, regime: regimeDe(r.ativo), indexador: r.indexador, valor: r.valor, pct_patr: atual ? (r.valor / atual) * 100 : null,
      desde: null, retorno_pct: null, equiv_bruto_pct: null, pct_cdi: null, fgc: fgcDe(r.ativo), liquidez: null, base: ({ MTM: "a mercado", CURVA: "na curva" })[r.base] || null,
    })),
    renda_fixa_nota: s.metodo_cri_mrv?.regra ? `CRI MRV: ${s.metodo_cri_mrv.regra}.` : null,
    alocacao_rf: rfTot ? [
      { indexador: "Pós-fixado (DI)", valor: aloc.rf_pos_pct != null ? (rfTot * aloc.rf_pos_pct) / 100 : null, pct_rf: aloc.rf_pos_pct ?? null, alvo: null, racional: "" },
      { indexador: "Inflação (IPCA+)", valor: aloc.rf_ipca_pct != null ? (rfTot * aloc.rf_ipca_pct) / 100 : null, pct_rf: aloc.rf_ipca_pct ?? null, alvo: null, racional: "" },
      { indexador: "Prefixado", valor: aloc.prefixado_brl ?? 0, pct_rf: aloc.prefixado_brl != null ? (aloc.prefixado_brl / rfTot) * 100 : null,
        alvo: aloc.alvo_prefixado_brl ? `alvo de R$ ${Math.round(aloc.alvo_prefixado_brl).toLocaleString("pt-BR")}` : null, alvo_brl: aloc.alvo_prefixado_brl ?? null,
        racional: (s.plano_aprovado_0410 || []).find((x) => /prefixado/i.test(x)) || "" },
    ] : [],
    fluxo_estrangeiro: (() => {
      const f = s.fluxo_estrangeiro?.[s.edicao]; if (!f) return null;
      return { mes: s.edicao, valor_bi: f.valor_bi ?? null, ibov_mes_pct: f.ibov_pct ?? null, carteira_acoes_mes_pct: (pan.find((l) => l.janela === "1m") || {}).acoes ?? null, leitura: f.intramês || f.fonte || s.fluxo_estrangeiro?.nota || "" };
    })(),
    // Extras do schema 2 que o app mostra: plano em vigor, decisões tomadas, pendências de dados, próxima edição.
    plano: s.plano_aprovado_0410 || [],
    decisoes_recentes: s.decisoes_0411 || [],
    pendencias_dados: s.pendencias_estruturais || [],
    proxima_edicao: s.proxima_edicao || null,
    registro: (s.registro || []).filter((r) => r.ordem !== "REGISTRADA").map((r) => ({
      id: r.id, ordem: MAPA_ORDEM[r.ordem] || r.ordem,
      item: String(r.item || itemDeId(r.id)).replace(/^([A-Z]{4}\d{1,2}) (\d+)$/, (_, t, q) => `${t} (${q} ${+q === 1 ? "unidade" : "unidades"})`),
      // alvo_brl, quando existe, é a referência certa (houve edição em que a "referencia" do prefixado repetia a de outro item).
      referencia: r.alvo_brl != null ? `alvo ${brlTxt(r.alvo_brl)}` : r.referencia != null ? brlTxt(r.referencia) : "",
      racional: r.criterio || r.nota || r.fonte_recursos || (r.regua_taxa ? `Régua: ${r.regua_taxa}` : "")
        || (s.plano_aprovado_0410 || []).find((x) => (String(r.item).match(/[A-Z]{4}\d{1,2}/) || [null])[0] && x.includes(String(r.item).match(/[A-Z]{4}\d{1,2}/)[0])) && `Plano aprovado: ${(s.plano_aprovado_0410 || []).find((x) => x.includes(String(r.item).match(/[A-Z]{4}\d{1,2}/)[0]))}.` || "",
      tipo: r.opcoes?.length ? "opcoes" : "texto", opcoes: r.opcoes?.map((o) => String(o).replace(/\bnao\b/g, "não")), rotulo_campo: "Resposta",
    })),
    registro_nota: "Respostas voltam para registro_app.json; o próximo report confere contra a aba Negociações da B3.",
    // v0.6: o que as abas Ações, Renda fixa, Global e Premissas usam. Tudo opcional: ausente = seção some.
    composicao: { rv: p.rv ?? null, rf: p.rf ?? null, pct_rv: p.pct_rv ?? null, pct_rf: p.pct_rf ?? null, pico: p.pico_serie || null },
    alocacao: s.alocacao || null,
    estat12m: s.estatisticas_12m || null,
    sleeves: (() => { const k = Object.keys(s).find((x) => x.startsWith("sleeves_")); return k ? s[k] : null; })(),
    consenso: s.consenso?.placar ? {
      fonte: s.consenso.fonte || "", advfn: s.consenso.advfn || "",
      placar: Object.entries(s.consenso.placar).map(([papel, v]) => ({ papel, votos: Array.isArray(v) ? v[0] : v, antes: Array.isArray(v) ? v[1] ?? null : null })),
      secundaria: (() => { const k = Object.keys(s.consenso).find((x) => x.startsWith("exame") || x.startsWith("secund")); return k ? { nome: k.startsWith("exame") ? `Exame ${k.split("_")[1]?.replace(/(\d{2})(\d{2})/, "$1/$2") || ""}`.trim() : k, placar: s.consenso[k] } : null; })(),
    } : null,
    negociacoes: (() => { const k = Object.keys(s).find((x) => x.startsWith("negociacoes_")); return k ? s[k] : []; })(),
    gatilhos: (s.registro || []).filter((r) => r.ordem === "MONITORAR" || (r.ordem === "DECIDIR" && r.criterio)).map((r) => ({
      id: r.id, papeis: String(r.item || itemDeId(r.id)).match(/\b[A-Z]{4}\d{1,2}\b/g) || [], rotulo: r.item || itemDeId(r.id),
      texto: r.criterio || r.nota || r.item || itemDeId(r.id), status: r.status || "" })),
    prefixado: (() => { const r = (s.registro || []).find((x) => /prefixado/i.test(String(x.item)) && (x.regua_taxa || x.alvo_brl)); return r ? { titulo: r.item, alvo_brl: r.alvo_brl ?? null, regua: r.regua_taxa || "", taxa_ref: r.taxa_ref || "", vetados: r.titulos_vetados || "", recursos: r.fonte_recursos || "" } : null; })(),
    prejuizo_rv: s.prejuizo_compensavel_rv_brl || null,
    aluguel: s.aluguel || null,
    eventos: s.eventos_pos_fechamento || [],
    tese: s.links?.tese || null,
    qualidade: s.qualidade || null,
    ressalva: s.proxima_edicao ? `Próxima edição: ${s.proxima_edicao}` : null,
  };
}
