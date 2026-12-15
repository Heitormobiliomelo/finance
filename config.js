// Configuração do app. Nada aqui é segredo: o Client ID OAuth é público por natureza
// e só funciona nas origens autorizadas no Google Cloud Console.
window.FINANCAS_CONFIG = {
  VERSAO: "0.9.10",

  // "ID do cliente" OAuth (tipo Aplicativo da Web). Ver README, passo 2.
  GOOGLE_CLIENT_ID: "151143475731-vs1hrbcnqv7pn73v9tqjc9ken8b7hgoe.apps.googleusercontent.com",

  // Escopo "drive": o app precisa LER todo o histórico e ESCREVER os arquivos de entrada nas
  // pastas que já existem (com drive.file ele só enxergaria o que ele mesmo criou). App pessoal,
  // em produção no Google Cloud desde 05/12/2026 (não verificado: tela de aviso no 1º login); o token fica só na
  // memória e é revogado em Ajustes › Sair.
  SCOPES: "https://www.googleapis.com/auth/drive",

  // Pastas do Drive (IDs). Fonte da verdade: tudo que entra e tudo que sai fica na nuvem.
  pastas: {
    cartaoFaturas: "1pUvnsp9BOLXXhgV_BiRF21GvDI8S7zCB",     // Cartão Nubank - Faturas Fechadas (Cowork)
    cartaoRelatorios: "1ZQexjaV3R_mLLFmU8KreqyKmgvA6rmYC",  // Cartão Nubank — Reports (Cowork) / relatorios
    investRaiz: "1GrJ8t6mvtdTHZU1q4cDfbqyJMXRib4Uu",        // Investimentos - Relatório B3 (Cowork)
    investRelatorios: "13JiHdLih5wUIOX-bASBz5wDvZNph0uEK",  // .../relatorios
  },

  // Faces: de onde vem a edição que o app mostra. O app pega a edição mais recente (AAAA-MM do nome)
  // e, entre revisões do mesmo mês, a modificada por último.
  faces: {
    investimentos: {
      pasta: "13JiHdLih5wUIOX-bASBz5wDvZNph0uEK",
      // estado_AAAA-MM.json é o arquivo canônico que o Cowork já grava (schema 2, lido por adaptador);
      // app_AAAA-MM.json (schema 1) continua aceito.
      padrao: "^(app|estado)_(\\d{4}-\\d{2})(_r(?:ev)?\\d+)?\\.json$",
      serie: "serie_mensal.csv",
      registro: "registro_app.json",
    },
    cartao: {
      pasta: "1ZQexjaV3R_mLLFmU8KreqyKmgvA6rmYC",
      padrao: "^(cartao)_(\\d{4}-\\d{2})(_r(?:ev)?\\d+)?\\.json$",
      serie: null,
      registro: "registro_cartao.json",
    },
  },

  // Reports do Cowork (os mesmos do e-mail), lidos dentro do app por seções. AAAA-MM no grupo 1.
  reports: {
    cartao: { pastas: ["1TJgHicbSQXATfRX7-wA48qu34ZYKDR4s"], padrao: "^Report_Cartao_(\\d{4}-\\d{2})(?:_(?:r|rev|v)\\d+)?\\.html$" },
    investimentos: { pastas: ["13JiHdLih5wUIOX-bASBz5wDvZNph0uEK"], padrao: "^investimentos_(\\d{4}-\\d{2})(?:_(?:r|rev)\\d+)?\\.html$" },
  },

  // Classificação dos ativos de renda variável (aba Global e Premissas). mercado = risco econômico;
  // moeda = exposição cambial; tipo decide imposto na venda (só "acao" tem a isenção de R$ 20 mil/mês).
  // Tabela de referência (pública, não é a carteira): ETFs e BDRs comuns na B3. Fora da lista:
  // final 31 a 35 ou 39 = BDR no exterior; final 11 = ETF (sem isenção, conservador); demais = ação Brasil.
  ativos: {
    // ETFs de ações dos EUA e globais
    IVVB11: { mercado: "EUA", moeda: "USD", tipo: "etf", nome: "S&P 500" },
    SPXI11: { mercado: "EUA", moeda: "USD", tipo: "etf", nome: "S&P 500" },
    SPXU11: { mercado: "EUA", moeda: "USD", tipo: "etf", nome: "S&P 500" },
    NASD11: { mercado: "EUA", moeda: "USD", tipo: "etf", nome: "Nasdaq 100" },
    WRLD11: { mercado: "EUA", moeda: "USD", tipo: "etf", nome: "Global (MSCI World)" },
    ACWI11: { mercado: "EUA", moeda: "USD", tipo: "etf", nome: "Global (MSCI ACWI)" },
    // ETFs de China e Ásia
    XINA11: { mercado: "China", moeda: "USD", tipo: "etf", nome: "China (MSCI)" },
    PKIN11: { mercado: "China", moeda: "USD", tipo: "etf", nome: "China internet" },
    TECX11: { mercado: "China", moeda: "USD", tipo: "etf", nome: "China tecnologia" },
    // ETFs de Brasil (sem a isenção de R$ 20 mil)
    BOVA11: { mercado: "Brasil", moeda: "BRL", tipo: "etf", nome: "Ibovespa" },
    BOVV11: { mercado: "Brasil", moeda: "BRL", tipo: "etf", nome: "Ibovespa" },
    SMAL11: { mercado: "Brasil", moeda: "BRL", tipo: "etf", nome: "Small caps" },
    DIVO11: { mercado: "Brasil", moeda: "BRL", tipo: "etf", nome: "Dividendos" },
    // Units de ações brasileiras (final 11, mas são ação: têm a isenção)
    TAEE11: { mercado: "Brasil", moeda: "BRL", tipo: "acao" }, SANB11: { mercado: "Brasil", moeda: "BRL", tipo: "acao" },
    KLBN11: { mercado: "Brasil", moeda: "BRL", tipo: "acao" }, ALUP11: { mercado: "Brasil", moeda: "BRL", tipo: "acao" },
    BPAC11: { mercado: "Brasil", moeda: "BRL", tipo: "acao" }, ENGI11: { mercado: "Brasil", moeda: "BRL", tipo: "acao" },
    SAPR11: { mercado: "Brasil", moeda: "BRL", tipo: "acao" }, IGTI11: { mercado: "Brasil", moeda: "BRL", tipo: "acao" },
    // BDRs de empresas brasileiras: dólar, mas risco Brasil
    ROXO34: { mercado: "Brasil", moeda: "USD", tipo: "bdr", nome: "Nubank", nota: "BDR em dólar de empresa brasileira: risco Brasil" },
    STOC34: { mercado: "Brasil", moeda: "USD", tipo: "bdr", nome: "StoneCo", nota: "BDR em dólar de empresa brasileira: risco Brasil" },
    PAGS34: { mercado: "Brasil", moeda: "USD", tipo: "bdr", nome: "PagSeguro", nota: "BDR em dólar de empresa brasileira: risco Brasil" },
    XPBR31: { mercado: "Brasil", moeda: "USD", tipo: "bdr", nome: "XP Inc.", nota: "BDR em dólar de empresa brasileira: risco Brasil" },
    INBR32: { mercado: "Brasil", moeda: "USD", tipo: "bdr", nome: "Inter&Co", nota: "BDR em dólar de empresa brasileira: risco Brasil" },
  },

  // Entradas: o que você precisa subir, onde baixar e em que pasta cai. Alimenta a aba Dados.
  // "mes" extrai AAAA-MM do nome; "esperado" diz qual mês já deveria estar na nuvem hoje.
  fontes: [
    {
      id: "nubank", face: "cartao", nome: "Fatura do cartão", origem: "Nubank", obrigatoria: true, buscaNome: "Nubank_",
      pastas: ["1pUvnsp9BOLXXhgV_BiRF21GvDI8S7zCB"],
      padrao: "^Nubank_(\\d{4})-(\\d{2})-\\d{2}\\.csv$", nomeModelo: "Nubank_AAAA-MM-15.csv",
      disponivel: { dia: 14, ate: 18, regra: "mesmo mês" },   // fatura do mês M fecha dia 13 de M (vence 20-23); o report sai dia 19
      tipos: [".csv", "text/csv"],
      passos: [
        "Abra o app do Nubank › Cartão de crédito.",
        "Entre na fatura FECHADA do mês (fecha todo dia 13).",
        "Toque em Exportar fatura e escolha CSV (colunas date, title, amount).",
        "No celular, compartilhe o CSV com o app Finanças, ou toque em Enviar arquivo aqui.",
      ],
      link: { rotulo: "Abrir o Nubank", url: "https://nubank.com.br/" },
      direta: "Com o Open Finance (Meu Pluggy) ativo, a fatura chega sozinha depois do dia 13 e você não precisa enviar nada. O envio manual é só o plano B. Ver Conexões.",
    },
    {
      id: "b3_mensal", face: "investimentos", nome: "Relatório consolidado mensal", origem: "B3", obrigatoria: true, buscaNome: "relatorio-consolidado-mensal",
      pastas: ["1GrJ8t6mvtdTHZU1q4cDfbqyJMXRib4Uu", "13JiHdLih5wUIOX-bASBz5wDvZNph0uEK"],
      padrao: "^relatorio-consolidado-mensal-(\\d{4})-([a-zç]+)( ?\\(\\d+\\)|-\\d+)?\\.xlsx$", mesPorNome: true,
      nomeModelo: "relatorio-consolidado-mensal-AAAA-mes.xlsx (nome que a B3 já usa)",
      disponivel: { dia: 1, ate: 4, regra: "mês seguinte" },  // relatório de M sai entre os dias 1 e 4 de M+1
      tipos: [".xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
      passos: [
        "Entre na Área do Investidor da B3 com CPF e senha.",
        "Menu Relatórios › Mensal (Relatório consolidado mensal).",
        "Escolha o mês que acabou de fechar e baixe em Excel.",
        "No PC, deixe em Downloads (a sincronização diária leva ao Drive) ou toque em Enviar arquivo. Não renomeie: o nome da B3 traz o mês.",
      ],
      link: { rotulo: "Abrir a Área do Investidor", url: "https://www.investidor.b3.com.br/" },
      direta: "A B3 não libera API para pessoa física; só para empresas contratantes. Por isso o arquivo é baixado por você, mas não precisa subir: deixado em Downloads no computador, a tarefa diária leva ao Drive e o app atualiza sozinho.",
    },
    {
      id: "b3_mov", face: "investimentos", nome: "Movimentação do mês", origem: "B3", obrigatoria: false, buscaNome: "movimentacao-",
      pastas: ["1GrJ8t6mvtdTHZU1q4cDfbqyJMXRib4Uu"],
      // O nome traz a data do DOWNLOAD: baixado até o dia 15, o extrato é do mês anterior (ex.: 2026-12-05 = nov/26).
      padrao: "^movimentacao-(\\d{4})-(\\d{2})-(\\d{2}).*\\.xlsx$", mesAnteriorAte: 15, nomeModelo: "movimentacao-AAAA-MM-DD-….xlsx (nome da B3)",
      disponivel: { dia: 1, ate: 4, regra: "mês seguinte" },
      tipos: [".xlsx"],
      passos: [
        "Área do Investidor da B3 › Extratos › Movimentação.",
        "Período: o mês que fechou. Baixe em Excel.",
        "Dispensável: o relatório consolidado já traz as negociações do mês, e é dele que sai a conferência da execução.",
      ],
      link: { rotulo: "Abrir a Área do Investidor", url: "https://www.investidor.b3.com.br/" },
    },
    {
      id: "notas", face: "investimentos", nome: "Notas de negociação", origem: "Corretora (XP)", obrigatoria: false,
      pastas: ["1GrJ8t6mvtdTHZU1q4cDfbqyJMXRib4Uu"],
      padrao: "^nota_negociacao.*\\.pdf$", nomeModelo: "nota_negociacao_NNNN.pdf", semMes: true,
      tipos: [".pdf"],
      passos: [
        "App ou site da XP › Investimentos › Notas de negociação.",
        "Baixe o PDF do pregão em que houve ordem.",
        "Opcional: a B3 já mostra a operação; a nota confirma preço, taxas e IR retido.",
      ],
      link: { rotulo: "Abrir a XP", url: "https://www.xpi.com.br/" },
    },
  ],

  // Conexões diretas pesquisadas em 28/11/2026 (ver docs/CONEXOES.md).
  conexoes: [
    { id: "pluggy", nome: "Open Finance (Meu Pluggy)", cobre: "Nubank, Itaú, Clear, Mercado Pago e XP: fatura, saldos e investimentos", status: "possivel",
      resumo: "Gratuito para uso pessoal, até 5 conexões do mesmo titular (as 5 estão ativas desde 29/11/2026). Um script no seu computador lê a Pluggy e grava no Drive; o app só lê o resultado." },
    { id: "b3api", nome: "API da Área do Investidor (B3)", cobre: "Posição e movimentação na B3", status: "indisponivel",
      resumo: "A B3 só oferece a API a empresas contratantes. Para pessoa física, o caminho é o relatório mensal em Excel." },
    { id: "nubankapi", nome: "API do Nubank", cobre: "Conta e cartão", status: "indisponivel",
      resumo: "Não existe API oficial para pessoa física; as bibliotecas não oficiais pararam em 2023 com a verificação facial." },
  ],

  // Ciclo operacional (dia do mês). Alimenta "Próximos marcos" e os alertas de atraso.
  ciclo: {
    cartao: { fechamento: 13, report: 19 },   // fechamento real do Nubank (Pluggy: billClosingDate dia 13)
    investimentos: { lembrete: 1, report: 5 },
  },

  // Modo demonstração (?demo=1): arquivos locais em dev-data/, nunca versionados.
  demo: {
    taxonomia: "dev-data/taxonomia_cartao.json",
    investimentos: { edicao: "dev-data/nuvem/real/estado_2026-11_r3.json", serie: "dev-data/nuvem/real/serie_mensal_r3.csv" },
    cartao: { edicao: "dev-data/nuvem/saida/cartao_2026-11.json", serie: null },
    inventario: "dev-data/nuvem/inventario.json",
    pluggy: "dev-data/nuvem/_sync_pluggy.json",
    csvCartao: "dev-data/nuvem/cartao/",
    b3: "dev-data/b3/",
    reports: "dev-data/reports/",
  },
};
