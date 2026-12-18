// Adaptador: estado_AAAA-MM.json (schema 2, arquivo canônico que o Cowork grava todo mês)
// → modelo de investimentos do app (schema 1). Assim o app lê direto o que já existe na nuvem,
// sem depender de um segundo arquivo. Regra do contrato: o que não vem no estado fica null (n/d),
// nada é estimado para preencher.

// Reais: sem centavos a partir de R$ 100 (padrão do app); abaixo disso, duas casas.
const brlTxt = (v) => (v === 0 ? "R$ 0" : typeof v === "number" ? (v < 0 ? "−" : "") + "R$ " + Math.abs(v).toLocaleString("pt-BR", Math.abs(v) >= 100 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v ?? "");
const num = (v, casas = 2) => Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: casas });
const pctTxt = (v) => (typeof v === "number" ? (v > 0 ? "+" : v < 0 ? "−" : "") + num(v) + "%" : "n/d");
const MAPA_ORDEM = { ABRIR: "COMPRAR", CONFIRMAR: "RESPONDER" };
// Item sem texto (o Cowork às vezes grava só o id, ex.: "tecx11-vender"): título legível a partir do id.
const SIGLAS = new Set(["cra", "cri", "cdb", "lca", "lci", "jsl", "pl", "b3", "xlsx", "mcmv", "ldo", "ir", "rf", "rv", "etf", "bdr", "fgc", "cdi", "ipca", "xp", "jcp", "ted", "pix", "usd"]);
function itemDeId(id) {
  const ws = String(id || "").split("-").filter(Boolean).map((w) => (/^[a-z]{4}\d{1,2}$/.test(w) || SIGLAS.has(w) ? w.toUpperCase() : w));
  // O verbo no fim do id ("tecx11-vender") já está na ordem: tira para não repetir ("Vender TECX11").
  if (ws.length > 1 && /^(vender|comprar|abrir|monitorar|manter|decidir|responder|informar)$/.test(ws[ws.length - 1])) ws.pop();
  const t = ws.join(" ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
// O Cowork às vezes grava texto sem acento ("nao", "credito", "marcacao"). Só palavras de grafia inequívoca;
// números, tickers e nomes próprios ficam como estão.
const ACENTO = { nao: "não", mes: "mês", ate: "até", credito: "crédito", creditos: "créditos", calculo: "cálculo", petroleo: "petróleo",
  tambem: "também", ja: "já", proximo: "próximo", proxima: "próxima", periodo: "período", historico: "histórico", estrategia: "estratégia",
  minimo: "mínimo", maximo: "máximo", liquido: "líquido", liquida: "líquida", unico: "único", acoes: "ações", acao: "ação", indice: "índice",
  divergencia: "divergência", emissao: "emissão", decisao: "decisão", decisoes: "decisões", sao: "são", entao: "então",
  exposicao: "exposição", posicao: "posição", alocacao: "alocação", mae: "mãe",
  saida: "saída", saidas: "saídas", tributavel: "tributável", rentavel: "rentável", disponivel: "disponível", referencia: "referência",
  dolar: "dólar", cambio: "câmbio", balanco: "balanço", premio: "prêmio", deficit: "déficit", analise: "análise", grafico: "gráfico" };
const caixa = (orig, novo) => (orig === orig.toUpperCase() && orig.length > 1 ? novo.toUpperCase() : orig[0] === orig[0].toUpperCase() ? novo[0].toUpperCase() + novo.slice(1) : novo);
export function acentuar(t) {
  if (typeof t !== "string") return t;
  return t.replace(/[A-Za-z]+/g, (w) => {
    const l = w.toLowerCase();
    if (ACENTO[l]) return caixa(w, ACENTO[l]);
    if (/^[a-z]{3,}coes$/.test(l)) return caixa(w, l.replace(/coes$/, "ções"));   // excecoes, operacoes
    if (/^[a-z]{3,}cao$/.test(l)) return caixa(w, l.replace(/cao$/, "ção"));       // marcacao, tributacao
    if (/^[a-z]{3,}[sx]oes$/.test(l)) return caixa(w, l.replace(/oes$/, "ões"));   // emissoes, conexoes
    return w;
  });
}
/** AGUARDANDO_<pessoa> = espera a sua resposta; AGUARDANDO_4T26 = espera um evento (tem dígito); EM_TRAMITACAO etc. em texto. */
export const statusTxt = (s) => /^AGUARDANDO_/.test(s || "") ? (/\d/.test(s) ? `aguardando ${s.replace(/^AGUARDANDO_/, "").replace(/_/g, " ").replace(/^(\d)T(\d\d)$/i, "$1T$2")}` : "aguardando você")
  : s === "EM_TESTE" ? "em teste" : acentuar(String(s || "").replace(/_/g, " ").toLowerCase()).replace(/^(\d)t(\d\d)/, "$1T$2");
const chaveCom =(o, prefixo) => { const k = Object.keys(o || {}).find((x) => x.startsWith(prefixo) && typeof o[x] === "number"); return k ? o[k] : undefined; };
// FGC e IR pelo tipo do título (nome começa pelo instrumento). Debênture: isenção depende de ser incentivada → null.
export const fgcDe = (a) => (/^(CDB|LCA|LCI|LC|RDB|LCD)\b/i.test(a) ? true : /^(CRI|CRA|DEB|Deb[eê]nture)\b/i.test(a) ? false : null);
export const regimeDe = (a) => (/^(LCA|LCI|CRI|CRA)\b/i.test(a) ? "isento" : /^(CDB|RDB|LC)\b/i.test(a) ? "tributado" : null);

const pctN = (v) => (typeof v === "number" ? num(v, 2).replace(/,0+$/, "").replace(/(,\d*?)0+$/, "$1") + "%" : "n/d");
const eTese = (r) => { const id = String(r.id || "").toLowerCase(); return /gatilho|abandono/.test(id) || (/tese/.test(id) && !/[a-z]{4}\d{1,2}/.test(id)); };
function contexto(r, s) {
  const id = String(r.id || "").toLowerCase(), t = s.tese || {}, fx = s.fluxos || {}, al = s.alocacao || {};
  const papel = (String(r.item || "") + " " + id.toUpperCase()).match(/\b[A-Z]{4}\d{1,2}\b/)?.[0];
  if (eTese(r) && typeof t === "object" && (t.pontuacao != null || t.GATILHO_LITERAL_ACESO)) {
    const g = t.GATILHO_LITERAL_ACESO || t.gatilho || "";
    return [t.pontuacao != null ? `Tese em ${t.pontuacao} pontos (antes ${t.anterior ?? "n/d"}), faixa ${t.faixa || "n/d"}.` : "", g, t.proximo_evento ? `Próximo evento: ${t.proximo_evento}` : ""].filter(Boolean).join(" ");
  }
  if (/capital/.test(id) && fx.capital_novo_origem) return `Capital novo de ${brlTxt(fx.capital_novo_clear)} na corretora: ${fx.capital_novo_origem}.`;
  if (/juros/.test(id) && fx.juros_rf_recebidos_xp != null) return `Juros de renda fixa recebidos: ${brlTxt(fx.juros_rf_recebidos_xp)}; reinvestidos na B3: ${brlTxt(fx.reinvestido_xp_na_b3 ?? 0)}. Para onde foi a diferença?`;
  if (/fora-da-b3|fora_da_b3/.test(id) && s.fora_da_b3) return `Fora da B3 identificado pelo Open Finance: ${brlTxt(s.fora_da_b3.total)}. ${s.fora_da_b3.nota || ""}`.trim();
  if (/internacional|exterior/.test(id) && al.intl_pct != null) return `Exterior em ${pctN(al.intl_com_roxo_pct ?? al.intl_pct)} do patrimônio${al.intl_sem_roxo_pct != null ? ` (${pctN(al.intl_sem_roxo_pct)} sem o BDR do Nubank, que é risco Brasil)` : ""}${al.china_pct != null ? `; China ${pctN(al.china_pct)} contra teto de ${pctN(al.china_teto_pct ?? 3)}` : ""}.`;
  if (/prefixado/.test(id) && al.alvo_prefixado_brl) return `Prefixado hoje ${brlTxt(al.prefixado_brl ?? 0)}; alvo do plano ${brlTxt(al.alvo_prefixado_brl)}.`;
  if (/vender/.test(id) && papel && s.prejuizo_compensavel_rv_brl?.[`se_vender_${papel}`] != null) return `Vender ${papel} realiza ${brlTxt(s.prejuizo_compensavel_rv_brl[`se_vender_${papel}`])} de prejuízo, que compensa ganho futuro em renda variável.`;
  return "";
}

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
  // Chaves com data no nome ("plano_aprovado_0410", "decisoes_0411"): pega a de qualquer edição.
  const lista = (prefixo) => { const k = Object.keys(s).find((x) => x.startsWith(prefixo) && Array.isArray(s[x])); return k ? s[k] : []; };
  const plano = lista("plano_aprovado");
  const aloc = s.alocacao || {};

  return {
    schema: 1, origem: "estado", edicao: s.edicao, revisao: s.revisao || 1, gerado_em: s.revisado_em || s.gerado_em, data_base: s.data_base,
    titulo: acentuar(s.titulo), subtitulo: null,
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
      posicao: [a.qtd != null ? `${a.qtd} ${a.qtd === 1 ? "unidade" : "unidades"}` : "", a.nova && (a.custo ?? a.compra) != null ? `compra nova em ${a.nova} a ${brlTxt(a.custo ?? a.compra)}` : "", a.contr_out != null ? `contribuição no mês ${pctTxt(a.contr_out).replace("%", " p.p.")}` : ""].filter(Boolean).join(" · "),
    })),
    acoes_nota: s.consenso?.fonte ? acentuar(`Consenso: ${s.consenso.fonte}${s.consenso.advfn ? `; ADVFN ${s.consenso.advfn}` : ""}.`) : null,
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
        racional: plano.find((x) => /prefixado/i.test(x)) || "" },
    ] : [],
    fluxo_estrangeiro: (() => {
      const f = s.fluxo_estrangeiro?.[s.edicao]; if (!f) return null;
      return { mes: s.edicao, valor_bi: f.valor_bi ?? null, ibov_mes_pct: f.ibov_pct ?? null, carteira_acoes_mes_pct: (pan.find((l) => l.janela === "1m") || {}).acoes ?? null, leitura: acentuar(f.intramês || f.fonte || s.fluxo_estrangeiro?.nota || "") };
    })(),
    // Extras do schema 2 que o app mostra: plano em vigor, decisões tomadas, pendências de dados, próxima edição.
    plano,
    decisoes_recentes: lista("decisoes_"),
    pendencias_dados: s.pendencias_estruturais || [],
    proxima_edicao: s.proxima_edicao || null,
    registro: (s.registro || []).filter((r) => r.ordem !== "REGISTRADA").map((r) => {
      const papel = (String(r.item || "").match(/[A-Z]{4}\d{1,2}/) || [null])[0];
      const doPlano = papel && plano.find((x) => x.includes(papel));
      return {
        id: r.id, ordem: MAPA_ORDEM[r.ordem] || r.ordem,
        item: acentuar(String(r.item || itemDeId(r.id))).replace(/^([A-Z]{4}\d{1,2}) (\d+)$/, (_, t, q) => `${t} (${q} ${+q === 1 ? "unidade" : "unidades"})`),
        // alvo_brl, quando existe, é a referência certa (houve edição em que a "referencia" do prefixado repetia a de outro item).
        referencia: r.alvo_brl != null ? `alvo ${brlTxt(r.alvo_brl)}` : r.referencia != null ? brlTxt(r.referencia) : "",
        // O texto do próprio Cowork vem primeiro; o contexto montado do estado só entra quando ele não escreveu nada.
        racional: acentuar(r.criterio || r.racional || [r.nota, r.fonte_recursos, r.regua_taxa ? `Régua: ${r.regua_taxa}` : ""].filter(Boolean).join(". ")
          || contexto(r, s) || (doPlano ? `Plano aprovado: ${doPlano}.` : "")),
        tipo: r.opcoes?.length ? "opcoes" : "texto", opcoes: r.opcoes?.map((o) => acentuar(String(o))), rotulo_campo: "Resposta",
        // Monitorar não pede resposta agora: espera um evento (balanço, votação). Fica visível, mas fora das pendências.
        acompanhar: r.ordem === "MONITORAR", status: r.status || "", situacao: r.status ? statusTxt(r.status) : "",
      };
    }),
    registro_nota: "Respostas voltam para registro_app.json; o próximo report confere contra a aba Negociações da B3.",
    // v0.6: o que as abas Ações, Renda fixa, Global e Premissas usam. Tudo opcional: ausente = seção some.
    composicao: { rv: p.rv ?? null, rf: p.rf ?? null, pct_rv: p.pct_rv ?? null, pct_rf: p.pct_rf ?? null, pico: p.pico_serie || null },
    alocacao: s.alocacao || null,
    estat12m: s.estatisticas_12m || null,
    sleeves: (() => { const k = Object.keys(s).find((x) => x.startsWith("sleeves_")); return k ? s[k] : null; })(),
    consenso: s.consenso?.placar ? {
      fonte: acentuar(s.consenso.fonte || ""), advfn: acentuar(s.consenso.advfn || ""),
      placar: Object.entries(s.consenso.placar).map(([papel, v]) => ({ papel, votos: Array.isArray(v) ? v[0] : v, antes: Array.isArray(v) ? v[1] ?? null : null })),
      secundaria: (() => { const k = Object.keys(s.consenso).find((x) => x.startsWith("exame") || x.startsWith("secund")); return k ? { nome: k.startsWith("exame") ? `Exame ${k.split("_")[1]?.replace(/(\d{2})(\d{2})/, "$1/$2") || ""}`.trim() : k, placar: s.consenso[k] } : null; })(),
    } : null,
    negociacoes: (() => { const k = Object.keys(s).find((x) => x.startsWith("negociacoes_")); return k ? s[k] : []; })(),
    gatilhos: (s.registro || []).filter((r) => r.ordem === "MONITORAR" || (r.ordem === "DECIDIR" && r.criterio)).map((r) => ({
      id: r.id, papeis: String(r.item || itemDeId(r.id)).match(/\b[A-Z]{4}\d{1,2}\b/g) || [], rotulo: r.item || itemDeId(r.id),
      texto: acentuar(r.criterio || r.nota || contexto(r, s) || r.item || itemDeId(r.id)), status: r.status || "" })),
    prefixado: (() => { const r = (s.registro || []).find((x) => /prefixado/i.test(String(x.item)) && (x.regua_taxa || x.alvo_brl)); return r ? { titulo: r.item, alvo_brl: r.alvo_brl ?? null, regua: r.regua_taxa || "", taxa_ref: r.taxa_ref || "", vetados: r.titulos_vetados || "", recursos: r.fonte_recursos || "" } : null; })(),
    prejuizo_rv: s.prejuizo_compensavel_rv_brl || null,
    aluguel: s.aluguel || null,
    eventos: s.eventos_pos_fechamento || [],
    tese: typeof s.links?.tese === "string" ? s.links.tese : typeof s.tese === "string" && /^https?:/.test(s.tese) ? s.tese : null,
    // Tese em teste (ex.: juros × MCMV): pontuação, faixa, gatilho e próximo evento. A decisão ligada a ela fica no registro.
    tese_info: s.tese && typeof s.tese === "object" && (s.tese.pontuacao != null || s.tese.GATILHO_LITERAL_ACESO) ? {
      nome: acentuar(itemDeId(String(s.tese.nome || s.tese.arquivo || "tese").replace(/\.json.*$/, "").replace(/^tese_/, "").replace(/_/g, "-"))),
      pontuacao: s.tese.pontuacao ?? null, anterior: s.tese.anterior ?? null, faixa: s.tese.faixa || "",
      gatilho: acentuar(s.tese.GATILHO_LITERAL_ACESO || s.tese.gatilho || ""), aceso: !!s.tese.GATILHO_LITERAL_ACESO,
      proximo: acentuar(s.tese.proximo_evento || ""),
      decisao: ((s.registro || []).find((r) => eTese(r) && r.ordem !== "MONITORAR") || {}).id || null,
    } : null,
    // Fora da B3 (CDBs de banco, saldos): o patrimônio do report é só B3; isto mostra o resto, sem somar em cima.
    fora_b3: s.fora_da_b3?.total != null ? { total: s.fora_da_b3.total, nota: acentuar(s.fora_da_b3.nota || "") } : null,
    qualidade: acentuar(s.qualidade || null),
    ressalva: s.proxima_edicao ? acentuar(`Próxima edição: ${s.proxima_edicao}`) : null,
  };
}
