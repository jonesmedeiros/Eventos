// Rede primeiro, cópia local quando não há internet.
const CACHE = 'teleprompter-v1';
const ARQUIVOS = [
  './', 'estilo.css', 'manifest.webmanifest', 'icones/icone-192.png',
  'js/app.js', 'js/roteiro.js', 'js/banco.js', 'js/gravar.js', 'js/tomadas.js', 'js/exportar.js', 'js/util.js',
  'lib/mediabunny.min.js', 'lib/mediabunny-aac-encoder.min.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // O cache é compartilhado pelo domínio: só remove versões antigas deste app.
  e.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('teleprompter-') && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const resposta = await fetch(e.request);
      if (resposta.status === 200) e.waitUntil(cache.put(e.request, resposta.clone()));
      return resposta;
    } catch (erro) {
      const salva = await cache.match(e.request, { ignoreSearch: true });
      if (salva) return salva;
      throw erro;
    }
  })());
});
