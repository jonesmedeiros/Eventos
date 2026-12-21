// Fluxo completo no navegador com câmera e microfone falsos.
// CHROME=/caminho/do/chrome testa com outro navegador (por exemplo, um com H.264).
// SAIDA=/pasta guarda o vídeo exportado e capturas de tela.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const raiz = fileURLToPath(new URL('..', import.meta.url));
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const servidor = createServer(async (req, res) => {
  const caminho = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  try {
    const dados = await readFile(join(raiz, caminho === '/' ? 'index.html' : caminho));
    res.writeHead(200, { 'content-type': tipos[extname(caminho)] || (caminho === '/' ? 'text/html' : 'application/octet-stream') }).end(dados);
  } catch { res.writeHead(404).end(); }
});
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));

const { SAIDA, CHROME } = process.env;
const navegador = await chromium.launch({
  executablePath: CHROME || undefined,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
try {
  const contexto = await navegador.newContext({ viewport: { width: 412, height: 800 }, hasTouch: true, isMobile: true, acceptDownloads: true, locale: 'pt-BR' });
  const p = await contexto.newPage();
  const erros = [];
  p.on('pageerror', (e) => erros.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const foto = (n) => SAIDA && p.screenshot({ path: join(SAIDA, `${n}.png`) });
  const deslocamento = () => p.$eval('#trilho', (e) => new DOMMatrix(getComputedStyle(e).transform).f);

  await p.goto(`http://127.0.0.1:${servidor.address().port}/`);
  await p.setInputFiles('#arquivo-roteiro', {
    name: 'reel.md', mimeType: 'text/markdown',
    buffer: Buffer.from(`**Cena 1 (0-3s): Gancho**
Texto na tela: 3 erros que travam sua obra
Fala: "Você está perdendo dinheiro na sua obra e nem percebeu. O primeiro erro é não anotar o que gasta, porque no fim do mês ninguém lembra para onde foi o dinheiro."

**Cena 2: Chamada**
Fala: "Me segue para a parte dois."`),
  });
  await p.waitForFunction(() => document.querySelectorAll('.cena').length === 2);
  await foto('1-roteiro');

  // Ensaio: tocar rola e pausa, arrastar volta
  await p.click('.cena >> nth=0');
  await p.waitForSelector('#gravar:enabled');
  const y0 = await deslocamento();
  await p.click('#janela-texto');
  await p.waitForTimeout(1200);
  await p.click('#janela-texto');
  const y1 = await deslocamento();
  assert.ok(y1 < y0 - 10, 'o toque deveria rolar o texto');
  await p.waitForTimeout(400);
  assert.equal(await deslocamento(), y1, 'o segundo toque deveria pausar');
  await p.mouse.move(200, 200); await p.mouse.down(); await p.mouse.move(200, 215); await p.mouse.move(200, 600); await p.mouse.up();
  assert.equal(await deslocamento(), y0, 'arrastar para baixo deveria voltar ao começo');
  await foto('2-gravar');
  await p.click('#abrir-ajustes');
  await foto('3-ajustes');
  await p.click('#a-espelhar');
  assert.ok(await p.$eval('#trilho', (e) => new DOMMatrix(getComputedStyle(e).transform).a === -1));
  await p.click('#a-espelhar');
  await p.click('#fechar-ajustes');

  // Duas tomadas, mudando a velocidade durante a primeira
  await p.click('#gravar');
  await p.waitForSelector('.gravando', { timeout: 6000 });
  await p.click('#mais-rapido');
  assert.match(await p.textContent('#velocidade-atual'), /^150/);
  await p.waitForTimeout(3000);
  await foto('4-gravando');
  await p.click('#gravar');
  await p.waitForSelector('#pos-tomada:not([hidden])');
  await foto('5-tomada-salva');
  await p.click('#pos-proxima');
  assert.match(await p.textContent('#modo-titulo'), /Cena 2/);
  await p.click('#gravar');
  await p.waitForSelector('.gravando', { timeout: 6000 });
  await p.waitForTimeout(2000);
  // Sair com o Voltar durante a gravação não pode perder a tomada
  await p.goBack();
  await p.waitForSelector('#tela-roteiro:not([hidden])');
  await p.click('#navegacao a >> nth=2');
  await p.waitForFunction(() => document.querySelectorAll('.tomada').length === 2);

  // Tudo continua lá ao reabrir
  await p.reload();
  await p.waitForFunction(() => document.querySelectorAll('.tomada').length === 2);
  assert.match(await p.inputValue('#texto-roteiro'), /Cena 1/);

  // Corte, ordem
  await p.click('.tomada .abrir >> nth=0');
  await p.waitForSelector('#editor[open]');
  await p.$eval('#corte-inicio', (e) => { e.value = 1; e.dispatchEvent(new Event('input')); });
  await p.click('[data-corte=inicio][data-passo="0.1"]');
  assert.match(await p.textContent('#v-inicio'), /^1,1/);
  await p.click('#editor-tocar');
  await p.waitForTimeout(600);
  const noCorte = await p.$eval('#editor-video', (v) => ({ t: v.currentTime, pausado: v.paused }));
  assert.ok(noCorte.t > 1.1 && !noCorte.pausado, JSON.stringify(noCorte));
  await foto('6-corte');
  await p.click('#editor-pronto');
  await p.click('.tomada >> nth=1 >> text=Subir');
  await p.waitForFunction(() => /Cena 2/.test(document.querySelector('.tomada strong').textContent));
  await foto('7-tomadas');

  // Exportação
  const esperado = await p.evaluate(async () => {
    const { listarTomadas } = await import('./js/banco.js');
    return (await listarTomadas()).reduce((s, t) => s + t.fim - t.inicio, 0);
  });
  await p.click('#exportar');
  await p.waitForSelector('#exportado:not([hidden])', { timeout: 180000 });
  const final = await p.$eval('#video-final', (v) => new Promise((ok) => {
    const ler = () => ok({ l: v.videoWidth, a: v.videoHeight, d: v.duration });
    if (v.readyState) ler(); else v.onloadedmetadata = ler;
  }));
  assert.deepEqual([final.l, final.a], [1080, 1920]);
  assert.ok(Math.abs(final.d - esperado) < 0.1, `duração ${final.d}, esperado ${esperado}`);
  await foto('8-exportado');
  const [baixado] = await Promise.all([p.waitForEvent('download'), p.click('#baixar')]);
  if (SAIDA) await baixado.saveAs(join(SAIDA, baixado.suggestedFilename()));
  console.log('Exportado:', await p.textContent('#info-final'));
  await p.click('#fechar-exportacao');

  // Apagar e abrir sem internet
  await p.click('.tomada >> nth=0 >> text=Apagar');
  await p.waitForFunction(() => document.querySelectorAll('.tomada').length === 1);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  await contexto.setOffline(true);
  await p.reload();
  await p.waitForFunction(() => document.querySelectorAll('.tomada').length === 1);
  assert.deepEqual(erros, []);
  console.log('Fluxo completo: ok');
} finally {
  await navegador.close();
  servidor.close();
}
