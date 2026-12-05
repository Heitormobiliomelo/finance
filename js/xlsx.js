// Leitor mínimo de .xlsx no navegador, sem biblioteca: zip (diretório central + inflate nativo via
// DecompressionStream) e as três peças XML que importam (workbook, sharedStrings, planilhas).
// Lê todas as <row> da planilha: os arquivos da B3 trazem <dimension ref="A1"> errado, e leitores que
// confiam nesse campo enxergam uma linha só.

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/** Índice do zip: nome -> {metodo, tam, local}. */
function indice(b) {
  let fim = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { fim = i; break; }
  if (fim < 0) throw new Error("Arquivo não é um .xlsx válido.");
  const n = u16(b, fim + 10); let p = u32(b, fim + 16);
  const out = {}, dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (u32(b, p) !== 0x02014b50) break;
    const metodo = u16(b, p + 10), tam = u32(b, p + 20), lNome = u16(b, p + 28), lExtra = u16(b, p + 30), lCom = u16(b, p + 32), local = u32(b, p + 42);
    out[dec.decode(b.subarray(p + 46, p + 46 + lNome))] = { metodo, tam, local };
    p += 46 + lNome + lExtra + lCom;
  }
  return out;
}

async function extrair(b, ent) {
  const ini = ent.local + 30 + u16(b, ent.local + 26) + u16(b, ent.local + 28);
  const dados = b.subarray(ini, ini + ent.tam);
  if (ent.metodo === 0) return new TextDecoder().decode(dados);
  if (ent.metodo !== 8) throw new Error("Compressão não suportada no .xlsx.");
  const s = new Blob([dados]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(s).text();
}

const xml = (t) => new DOMParser().parseFromString(t, "application/xml");
const tags = (n, nome) => [...n.getElementsByTagNameNS("*", nome)];
const colDe = (ref) => { let c = 0; for (const ch of ref.replace(/\d+$/, "")) c = c * 26 + (ch.charCodeAt(0) - 64); return c - 1; };

/** { "Nome da aba": [[célula, ...], ...] } com números como Number e o resto como texto. */
export async function lerXlsx(buffer) {
  const b = new Uint8Array(buffer);
  const idx = indice(b);
  const ler = (n) => (idx[n] ? extrair(b, idx[n]) : Promise.resolve(null));
  const [wbTxt, relTxt, ssTxt] = await Promise.all([ler("xl/workbook.xml"), ler("xl/_rels/workbook.xml.rels"), ler("xl/sharedStrings.xml")]);
  if (!wbTxt) throw new Error("Arquivo sem planilhas.");
  const ss = ssTxt ? tags(xml(ssTxt), "si").map((si) => tags(si, "t").map((t) => t.textContent).join("")) : [];
  const alvo = {};
  if (relTxt) tags(xml(relTxt), "Relationship").forEach((r) => { alvo[r.getAttribute("Id")] = r.getAttribute("Target"); });
  const abas = tags(xml(wbTxt), "sheet").map((s, i) => {
    const rid = s.getAttribute("r:id") || s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    let t = alvo[rid] || `worksheets/sheet${i + 1}.xml`;
    t = t.replace(/^\/?xl\//, "").replace(/^\//, "");
    return { nome: s.getAttribute("name"), caminho: "xl/" + t };
  });
  const out = {};
  await Promise.all(abas.map(async (a) => {
    const txt = await ler(a.caminho); if (!txt) return;
    const linhas = [];
    for (const row of tags(xml(txt), "row")) {
      const l = [];
      for (const c of tags(row, "c")) {
        const ref = c.getAttribute("r"), tipo = c.getAttribute("t");
        const v = tags(c, "v")[0]?.textContent;
        let val = null;
        if (tipo === "s") val = ss[+v] ?? "";
        else if (tipo === "inlineStr") val = tags(c, "t").map((t) => t.textContent).join("");
        else if (tipo === "str" || tipo === "e") val = v ?? "";
        else if (tipo === "b") val = v === "1";
        else if (v != null && v !== "") val = Number(v);
        l[ref ? colDe(ref) : l.length] = val;
      }
      if (l.some((x) => x != null && x !== "")) linhas.push(Array.from(l, (x) => (x === undefined ? null : x)));
    }
    out[a.nome] = linhas;
  }));
  return out;
}
