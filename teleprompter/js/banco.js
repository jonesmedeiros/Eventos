// Roteiro e ajustes no localStorage; tomadas no IndexedDB.
// Os vídeos ficam separados dos dados para que mudar corte ou ordem não regrave o arquivo.

const PADRAO = {
  velocidade: 140, // palavras por minuto
  fonte: 32,
  linha: 14, // % da altura do quadro
  espelhar: false,
  qualidade: 1080,
  camera: 'user',
  inteiro: false,
  cena: 0,
};

function lerJson(chave) {
  try { return JSON.parse(localStorage.getItem(chave)) || {}; } catch { return {}; }
}

export const ajustes = { ...PADRAO, ...lerJson('teleprompter.ajustes') };
export const salvarAjustes = () => localStorage.setItem('teleprompter.ajustes', JSON.stringify(ajustes));
export const lerTexto = () => localStorage.getItem('teleprompter.roteiro') || '';
export const salvarTexto = (t) => localStorage.setItem('teleprompter.roteiro', t);

let conexao;
function abrir() {
  conexao ??= new Promise((ok, falha) => {
    const p = indexedDB.open('teleprompter', 1);
    p.onupgradeneeded = () => {
      p.result.createObjectStore('tomadas', { keyPath: 'id' });
      p.result.createObjectStore('videos');
    };
    p.onsuccess = () => ok(p.result);
    p.onerror = () => { conexao = null; falha(p.error); };
  });
  return conexao;
}

async function transacao(modo, fazer) {
  const db = await abrir();
  return new Promise((ok, falha) => {
    const tx = db.transaction(['tomadas', 'videos'], modo);
    const pedido = fazer(tx.objectStore('tomadas'), tx.objectStore('videos'));
    tx.oncomplete = () => ok(pedido?.result);
    tx.onabort = () => falha(tx.error);
  });
}

export async function listarTomadas() {
  const lista = await transacao('readonly', (t) => t.getAll());
  return lista.sort((a, b) => a.ordem - b.ordem);
}

export async function novaTomada(dados, video) {
  navigator.storage?.persist?.().catch(() => {});
  const criada = Date.now();
  const tomada = { id: crypto.randomUUID(), ordem: criada, criada, ...dados };
  await transacao('readwrite', (t, v) => { t.add(tomada); v.add(video, tomada.id); });
  return tomada;
}

export const salvarTomadas = (...tomadas) => transacao('readwrite', (t) => { tomadas.forEach((x) => t.put(x)); });
export const lerVideo = (id) => transacao('readonly', (_, v) => v.get(id));
export const apagarTomada = (id) => transacao('readwrite', (t, v) => { t.delete(id); v.delete(id); });
