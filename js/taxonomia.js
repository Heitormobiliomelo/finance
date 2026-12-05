// Taxonomia do cartão: as regras moram no SEU Drive (taxonomia_cartao.json, gerado por
// tools/gerar_taxonomia_js.py a partir de categorize() do pipeline). Aqui fica só o intérprete, sem
// nenhum estabelecimento: o código é público, a lista de onde você compra não.
// Regra = [condição, categoria]; a primeira que casa decide, na mesma ordem do pipeline.
// Condição: ["inc", "x"] | ["any", ["x", "y"]] | ["sw", "x"] | ["ew", "x"] | ["or", [...]] | ["and", [...]]

export const NATUREZA_DE = {
  "Delivery": "Compressível", "Refeições fora": "Compressível", "Compras online": "Compressível", "Vestuário": "Compressível",
  "Lazer": "Compressível", "Casa": "Compressível", "Educação": "Prioritário", "Saúde": "Prioritário", "Supermercado": "Essencial",
  "Transporte": "Essencial", "Automotivo": "Essencial", "Assinaturas": "Essencial", "Viagens": "Essencial",
  "Diversos": "Diversos", "Encargos/Taxas": "Diversos",
};

let regras = null, padrao = "Diversos";

/** Troca as regras em uso. Devolve false (e mantém as atuais) se o arquivo não tiver o formato esperado. */
export function usarTaxonomia(dados) {
  if (!dados || !Array.isArray(dados.regras)) return false;
  regras = dados.regras; padrao = dados.padrao || "Diversos";
  if (dados.natureza) Object.assign(NATUREZA_DE, dados.natureza);
  return true;
}
export const temTaxonomia = () => !!regras;

function casa(c, t) {
  switch (c[0]) {
    case "inc": return t.includes(c[1]);
    case "any": return c[1].some((k) => t.includes(k));
    case "sw": return t.startsWith(c[1]);
    case "ew": return t.endsWith(c[1]);
    case "or": return c[1].some((x) => casa(x, t));
    case "and": return c[1].every((x) => casa(x, t));
    default: return false;
  }
}

export function categorizar(titulo) {
  const t = String(titulo || "").toLowerCase();
  if (!regras) return /pagamento recebido|pagamento de fatura/.test(t) ? "Pagamento" : "Diversos";
  for (const [c, cat] of regras) if (casa(c, t)) return cat;
  return padrao;
}
