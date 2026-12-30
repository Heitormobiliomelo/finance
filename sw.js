// Service worker: app shell em cache para abrir offline e destino do "Compartilhar" do Android.
// Dados financeiros NUNCA ficam aqui de forma permanente: chamadas ao Google vão direto para a rede.
// A única exceção é o arquivo compartilhado, guardado por instantes até o app abrir e enviá-lo ao Drive.
const VERSAO = "financas-v0.11.0+55960e22c1";
const SHELL = [
  "./", "./index.html", "./config.js", "./js/tema.js", "./js/assinaturas.js", "./manifest.webmanifest",
  "./css/tokens.css", "./css/app.css", "./css/kit.css", "./css/report.css", "./css/viz.css",
  "./js/app.js", "./js/core.js", "./js/charts.js", "./js/viz.js", "./js/resumo.js", "./js/cartao.js", "./js/investimentos.js",
  "./js/ui.js", "./js/dados.js", "./js/adaptador.js", "./js/taxonomia.js", "./js/xlsx.js", "./js/b3.js",
  "./js/report.js", "./js/explorar.js", "./js/execucao.js", "./js/estrategia.js", "./js/tarefas.js", "./js/padroes.js", "./js/reportviz.js", "./js/cripto.js", "./js/privacidade.js", "./js/edicaoapp.js", "./js/mesapp.js", "./js/ritmo.js",
  "./icons/icon-192.png", "./icons/icon-512.png", "./privacidade.html",
];

self.addEventListener("install", (e) => {
  // cache: "reload" ignora o cache HTTP do navegador (o GitHub Pages manda max-age=600): sem isso a versão nova
  // podia nascer com arquivos da versão anterior.
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO && k !== "compartilhado").map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // Web Share Target: guarda o arquivo e abre a aba Dados, que valida e envia ao Drive.
  if (e.request.method === "POST" && url.pathname.endsWith("/compartilhar")) {
    e.respondWith((async () => {
      const form = await e.request.formData();
      const file = form.get("arquivo");
      if (file && typeof file !== "string") {
        const cache = await caches.open("compartilhado");
        await cache.put("arquivo", new Response(file, { headers: { "content-type": file.type || "application/octet-stream", "x-nome": encodeURIComponent(file.name) } }));
      }
      return Response.redirect("./#dados/compartilhado", 303);
    })());
    return;
  }
  if (e.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.includes("/dev-data/")) return;
  // Stale-while-revalidate para o shell.
  e.respondWith(caches.open(VERSAO).then(async (cache) => {
    const cached = await cache.match(e.request, { ignoreSearch: true });
    // Revalida sem o cache HTTP do navegador, para a próxima abertura já ter o arquivo publicado.
    const rede = fetch(e.request.url, { cache: "no-cache" }).then((r) => { if (r.ok) cache.put(e.request, r.clone()); return r; }).catch(() => cached);
    return cached || rede;
  }));
});
