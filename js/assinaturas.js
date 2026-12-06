// Assinaturas ativas (v0.9.2): cobranças recorrentes da fatura, com custo, tempo de casa, reajuste e,
// para clubes (iFood Clube, Meli+, Uber One, Prime...), o uso medido no próprio cartão.
// Seção nativa do report do cartão: sai sozinha das faturas lidas do Drive, sem depender do Cowork.
// Leitura de data viz (docs/DATAVIZ_BENCHMARK.md): ranking por custo, total na manchete com o recorte dito
// ("por mês", "por ano", "% da meta"), selo só onde há evidência (uso medido, reajuste, cobrança dupla).
import { esc, brl, brlC, brlK, brlMil, mesCurto, mesLongo, somaMeses, estado } from "./core.js";
import { metaDe } from "./cartao.js";

const PARC = /parcela\s+\d+\s*\/\s*\d+/i;
const IOF = /^iof de (?:volta de )?"?(.+?)"?$/i;
const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

// Catálogo: nome, tipo e, nos clubes, como achar o uso na fatura (o que o clube dá desconto/frete).
const CATALOGO = [
  { re: /spotify/, nome: "Spotify", tipo: "Streaming" },
  { re: /netflix/, nome: "Netflix", tipo: "Streaming" },
  { re: /hbo|\bmax\.com|\bhbomax/, nome: "HBO Max", tipo: "Streaming" },
  { re: /prime canais|primevideo|prime video/, nome: "Prime Video Canais", tipo: "Streaming" },
  { re: /disney/, nome: "Disney+", tipo: "Streaming" },
  { re: /globoplay|globo\.com/, nome: "Globoplay", tipo: "Streaming" },
  { re: /youtube|google \*youtube/, nome: "YouTube Premium", tipo: "Streaming" },
  { re: /deezer/, nome: "Deezer", tipo: "Streaming" },
  { re: /paramount/, nome: "Paramount+", tipo: "Streaming" },
  { re: /apple\.com|apple music|itunes/, nome: "Apple", tipo: "Streaming" },
  { re: /crunchyroll|telecine|mubi|starz/, tipo: "Streaming" },
  { re: /ifood club|ifd\*ifood club/, nome: "iFood Clube", tipo: "Clubes e fidelidade", uso: { re: /^ifd\*|^ifood/, fora: /club/, rot: "pedidos no iFood" } },
  { re: /melimais|meli\+|meli mais/, nome: "Meli+", tipo: "Clubes e fidelidade", uso: { re: /mercadoliv|mercado livre/, fora: /melimais/, rot: "compras no Mercado Livre" } },
  { re: /uber.{0,12}\bone\b/, nome: "Uber One", tipo: "Clubes e fidelidade", uso: { re: /uber|ubr\*/, fora: /\bone\b/, rot: "corridas e pedidos Uber" } },
  { re: /amazon ?prime(?! canais)|amazonprime|prime amazon/, nome: "Amazon Prime", tipo: "Clubes e fidelidade", uso: { re: /amazon|amzn/, fora: /prime/, rot: "compras na Amazon" } },
  { re: /rappi ?(pro|prime)/, nome: "Rappi Pro", tipo: "Clubes e fidelidade", uso: { re: /rappi/, fora: /pro|prime/, rot: "pedidos no Rappi" } },
  { re: /smiles|clube azul|tudoazul|latam ?pass|livelo|esfera/, tipo: "Clubes e fidelidade" },
  { re: /anthropic|claude/, nome: "Claude", tipo: "Software e IA" },
  { re: /openai|chatgpt/, nome: "ChatGPT", tipo: "Software e IA" },
  { re: /google one|google storage|google \*google one/, nome: "Google One", tipo: "Software e IA" },
  { re: /microsoft|office 365|xbox/, nome: "Microsoft", tipo: "Software e IA" },
  { re: /notion|adobe|dropbox|canva|linkedin|duolingo/, tipo: "Software e IA" },
  { re: /\bwsj\b|d j\*|wall street/, nome: "Wall Street Journal", tipo: "Notícias" },
  { re: /folha|estadao|nytimes|new york times|economist|valor econ|bloomberg|substack|ft\.com|financial times/, tipo: "Notícias" },
  { re: /wellhub|gympass/, nome: "Wellhub", tipo: "Saúde e academia" },
  { re: /smart ?fit|totalpass|bodytech/, tipo: "Saúde e academia" },
  { re: /nucel/, nome: "Plano NuCel", tipo: "Planos e seguros" },
  { re: /seguro|\bhdi\b|porto seg|tokio marine|mapfre|allianz/, tipo: "Planos e seguros" },
];
const ORDEM_TIPO = ["Streaming", "Clubes e fidelidade", "Software e IA", "Notícias", "Saúde e academia", "Planos e seguros", "Outras recorrentes"];

const bonito = (t) => t.replace(/^(ebn|ec|mp|dl|pg|pag|ifd|google|apple) ?\*\s*/i, "").replace(/\s+/g, " ").trim().toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase())
  .replace(/\b(Hdi|Tim|Bb|Xp|Btg|Nyt|Ft|Wsj|Oab|Ipva)\b/g, (w) => w.toUpperCase());   // siglas: "Hdi" -> "HDI"
const somaMes = (am, k) => { const [a, m] = am.split("-").map(Number), t = a * 12 + m - 1 + k; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
const mediana = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

/** Detecta as assinaturas a partir de { AAAA-MM: { l: [[dia, texto, valor, categoria]] } }. */
export function detectarAssinaturas(h, ref) {
  const meses = Object.keys(h || {}).filter((m) => h[m]?.l).sort();
  if (!meses.length) return null;
  if (!ref || !h[ref]?.l) ref = meses[meses.length - 1];
  const ant = somaMes(ref, -1);
  const grupos = new Map();   // chave -> { nome, tipo, uso, base: {mes: [valores]}, iof: {mes: soma}, cats }
  const chave = (texto) => { const t = norm(texto), cat = CATALOGO.find((c) => c.re.test(t)); return cat?.nome || (cat ? bonito(texto) : t); };
  const pegar = (texto) => {
    const t = norm(texto), cat = CATALOGO.find((c) => c.re.test(t)), k = chave(texto);
    if (!grupos.has(k)) grupos.set(k, { nome: cat?.nome || bonito(texto), tipo: cat?.tipo || null, uso: cat?.uso || null, base: {}, iof: {}, cats: new Set(), catalogo: !!cat });
    return grupos.get(k);
  };
  const iofs = [];   // IOF de compra em dólar (e o estorno dele) soma no custo da assinatura que o gerou
  for (const m of meses) {
    if (m > ref) continue;
    for (const [, texto, v, c] of h[m].l) {
      if (PARC.test(texto)) continue;
      const iof = norm(texto).match(IOF);
      if (iof) { iofs.push([m, iof[1], v]); continue; }
      const g = pegar(texto);
      (g.base[m] ||= []).push(v); g.cats.add(c);
    }
  }
  for (const [m, alvo, v] of iofs) { const g = grupos.get(chave(alvo)); if (g) g.iof[m] = (g.iof[m] || 0) + v; }

  const janela = [0, 1, 2, 3, 4, 5].map((k) => somaMes(ref, -k));
  const ativas = [], paradas = [];
  for (const g of grupos.values()) {
    const ms = Object.keys(g.base).sort();
    const totMes = (m) => (g.base[m] || []).reduce((a, b) => a + b, 0);
    const naJanela = janela.filter((m) => g.base[m]);
    const vals = naJanela.map(totMes);
    const med = mediana(vals), dp = Math.sqrt(vals.reduce((s, x) => s + (x - med) ** 2, 0) / (vals.length || 1));
    const porMes = naJanela.reduce((s, m) => s + g.base[m].length, 0) / (naJanela.length || 1);
    const estavel = vals.length >= 3 && med >= 5 && dp / med <= 0.15 && porMes <= 1.5;
    const ehAssin = g.catalogo || g.cats.has("Assinaturas") ? ms.some((m) => totMes(m) > 0) : estavel;
    if (!ehAssin || !ms.length) continue;
    const ultimo = ms[ms.length - 1];
    if (!g.tipo) g.tipo = "Outras recorrentes";
    if (ultimo !== ref && ultimo !== ant) {
      if (ultimo >= somaMes(ref, -11) && ms.length >= 2) paradas.push({ nome: g.nome, ultimo });
      continue;
    }
    // Custo mensal: o que a última fatura com cobrança levou (com IOF de compra internacional).
    const mc = ultimo, custo = totMes(mc) + (g.iof[mc] || 0);
    if (custo <= 0) continue;
    // Desde quando: volta enquanto houver cobrança (tolera um mês sem, por data de corte da fatura).
    let desde = mc;
    for (let k = 1; k < 60; k++) { const m = somaMes(mc, -k); if (g.base[m]) desde = m; else if (!g.base[somaMes(m, -1)]) break; }
    // Reajuste: preço unitário de hoje contra o de até 12 meses atrás, dentro da mesma sequência.
    const unit = (m) => mediana(g.base[m]);
    const comp = ms.filter((m) => m >= desde && m >= somaMes(mc, -12))[0];
    const reaj = comp && comp !== mc && unit(comp) > 0 && Math.abs(unit(mc) / unit(comp) - 1) > 0.03 ? { de: unit(comp), para: unit(mc), desde: comp } : null;
    const duplas = (g.base[mc] || []).filter((v) => v > 0).length > 1;
    // Uso medido: média dos últimos 3 meses de lançamentos do serviço que o clube cobre.
    let uso = null;
    if (g.uso) {
      const tres = [0, 1, 2].map((k) => somaMes(ref, -k)).filter((m) => h[m]?.l);
      const xs = tres.flatMap((m) => h[m].l.filter(([, t, v]) => v > 0 && !PARC.test(t) && g.uso.re.test(norm(t)) && !g.uso.fora.test(norm(t)) && !IOF.test(norm(t))));
      const n = xs.length / (tres.length || 1), gasto = xs.reduce((s, x) => s + x[2], 0) / (tres.length || 1);
      uso = { n, gasto, rot: g.uso.rot, nivel: n >= 4 ? "usa" : n > 0 ? "pouco" : "nada" };
    }
    ativas.push({ inicioHist: desde === meses[0], nome: g.nome, tipo: g.tipo, custo, iof: g.iof[mc] || 0, mes: mc, desde, reaj, duplas, uso, cobrancas: (g.base[mc] || []).length });
  }
  ativas.sort((a, b) => ORDEM_TIPO.indexOf(a.tipo) - ORDEM_TIPO.indexOf(b.tipo) || b.custo - a.custo);
  paradas.sort((a, b) => (a.ultimo < b.ultimo ? 1 : -1));
  return { ref, ativas, paradas, total: ativas.reduce((s, a) => s + a.custo, 0) };
}

function selo(a) {
  if (a.duplas) return `<span class="chip neg">${a.cobrancas} cobranças</span>`;
  if (a.uso?.nivel === "nada") return `<span class="chip neg">Sem uso</span>`;
  if (a.uso?.nivel === "pouco") return `<span class="chip warn">Pouco uso</span>`;
  if (a.uso?.nivel === "usa") return `<span class="chip pos">Usa</span>`;
  if (a.reaj && a.reaj.para > a.reaj.de) return `<span class="chip warn">Reajustou</span>`;
  return "";
}
function detalhe(a) {
  const p = [a.inicioHist ? `desde ${mesCurto(a.desde)} ou antes` : `desde ${mesCurto(a.desde)}`];
  if (a.uso) p.push(a.uso.n > 0 ? `${a.uso.n.toFixed(a.uso.n < 10 ? 1 : 0).replace(".", ",").replace(",0", "")} ${a.uso.rot}/mês (${brl(a.uso.gasto)})` : `0 ${a.uso.rot} em 3 meses`);
  if (a.reaj) p.push(`${a.reaj.para > a.reaj.de ? "subiu" : "caiu"} de ${brlC(a.reaj.de)} para ${brlC(a.reaj.para)} desde ${mesCurto(a.reaj.desde)}`);
  if (a.iof > 0) p.push(`inclui ${brlC(a.iof)} de IOF`);
  if (a.mesRef && a.mes !== a.mesRef) p.push(`última cobrança em ${mesCurto(a.mes)}`);
  return p.join(" · ");
}

/** Seção nativa acrescentada ao report do cartão. */
export const secaoAssinaturas = {
  num: null, curto: "Assinaturas", titulo: "Assinaturas ativas",
  render(el) {
    const e = estado.faces.cartao.edicao;
    const r = detectarAssinaturas(estado.historicoCartao, e?.edicao);
    if (!r || !r.ativas.length) { el.innerHTML = `<div class="estado-face"><b>Nenhuma assinatura encontrada</b>As assinaturas saem das faturas lidas do Drive. Toque em atualizar para buscar.</div>`; return; }
    const meta = e?.meta ? metaDe(e, somaMeses(e.edicao, 1)) : null;
    const tipos = ORDEM_TIPO.filter((t) => r.ativas.some((a) => a.tipo === t));
    const rever = r.ativas.filter((a) => a.duplas || a.uso?.nivel === "nada" || a.uso?.nivel === "pouco");
    const max = Math.max(...r.ativas.map((a) => a.custo));
    const somaRever = rever.reduce((s, a) => s + a.custo, 0);
    el.innerHTML = `
      <div class="card heroi">
        <div class="rotulo">Assinaturas na fatura de ${esc(mesLongo(r.ref))}</div>
        <div class="valor num">${brlC(r.total)}<span class="insight-per"> por mês</span></div>
        <div class="delta num" style="color:var(--label-2)">${brlK(r.total * 12)} por ano · ${r.ativas.length} ativas${meta ? ` · ${Math.round((r.total / meta) * 100)}% da meta de ${brlMil(meta)}` : ""}</div>
      </div>
      ${rever.length ? `<div class="callout warn"><b>Para rever: ${esc(rever.map((a) => `${a.nome} (${a.duplas ? `${a.cobrancas} cobranças em ${mesCurto(a.mes)}` : a.uso.nivel === "nada" ? "sem uso" : "pouco uso"})`).join(", "))}.</b> ${rever.length === 1 ? "Custa" : "Somam"} ${brlC(somaRever)}/mês, ${brlK(somaRever * 12)} por ano.</div>` : ""}
      ${tipos.map((t) => { const xs = r.ativas.filter((a) => a.tipo === t); return `
        <div class="rotulo-grupo assin-grupo"><span>${esc(t)}</span><span class="num">${brlC(xs.reduce((s, a) => s + a.custo, 0))}/mês</span></div>
        <div class="lista">${xs.map((a) => `<div class="cel assin"><div class="principal">
            <div class="t">${esc(a.nome)}</div>
            <div class="d">${esc(detalhe({ ...a, mesRef: r.ref }))}</div>
            <span class="assin-barra" aria-hidden="true"><i style="width:${Math.max(2, (a.custo / max) * 100)}%"></i></span></div>
          <div class="direita"><b class="num">${brlC(a.custo)}</b>${selo(a)}</div></div>`).join("")}</div>`; }).join("")}
      ${r.paradas.length ? `<p class="rodape-secao">Pararam de cobrar nos últimos 12 meses: ${esc(r.paradas.map((p) => `${p.nome} (última em ${mesCurto(p.ultimo)})`).join(", "))}.</p>` : ""}
      <p class="rodape-secao">Detectadas nas faturas: serviços conhecidos, a categoria Assinaturas e cobranças de valor estável (±15%) em 3 dos últimos 6 meses. Custo = última cobrança, com IOF quando é em dólar. O uso dos clubes é a média de lançamentos do serviço nos últimos 3 meses (4 ou mais por mês = usa). Streaming e software não deixam rastro de uso na fatura: a decisão é sua.</p>`;
  },
};
