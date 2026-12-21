import { $, criar, limitar, avisar, manterTelaAcesa } from './util.js';
import { ajustes, listarTomadas, salvarTomadas, lerVideo, apagarTomada } from './banco.js';
import { formatarTempo } from './roteiro.js';
import { baixarArquivo } from './gravar.js';

const MINIMO = 0.3; // menor corte, em segundos
const emMB = (bytes) => `${(bytes / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
const segundos = (s) => `${s.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;

export function iniciarTomadas() {
  let lista = [];

  async function mostrar() {
    try {
      lista = await listarTomadas();
    } catch (e) {
      console.error(e);
      return avisar('Não consegui ler as tomadas salvas neste aparelho.');
    }
    const total = lista.reduce((s, t) => s + t.fim - t.inicio, 0);
    $('resumo-tomadas').textContent = lista.length ? `Vídeo final: ${formatarTempo(total)}` : '';
    $('exportar').parentElement.hidden = !lista.length;
    $('lista-tomadas').replaceChildren(...(lista.length ? lista.map(cartao)
      : [criar('li', { className: 'vazio', textContent: 'Nenhuma tomada ainda. Toque em Gravar para fazer a primeira.' })]));
  }

  function cartao(t, i) {
    const cortada = t.fim - t.inicio < t.duracao - 0.05;
    const abrir = criar('button', { className: 'abrir' },
      criar('img', { src: t.miniatura, alt: '' }),
      criar('div', {},
        criar('strong', { textContent: `${i + 1}. ${t.nome}` }),
        criar('p', { className: 'fraco', textContent: cortada ? `${segundos(t.fim - t.inicio)} de ${segundos(t.duracao)}` : segundos(t.duracao) }),
        criar('p', { className: 'fraco', textContent: `${t.mime === 'video/mp4' ? 'MP4' : 'WebM'} · ${emMB(t.tamanho)}` }),
        criar('p', { className: 'na-tela', textContent: 'Ver e cortar' })));
    abrir.onclick = () => editar(t);
    const acao = (texto, rotulo, fazer, props = {}) => {
      const b = criar('button', { textContent: texto, ...props });
      b.setAttribute('aria-label', `${rotulo}: ${t.nome}`);
      b.onclick = fazer;
      return b;
    };
    return criar('li', { className: 'tomada' }, abrir, criar('div', { className: 'acoes' },
      acao('▲ Subir', 'Subir', () => trocar(i, i - 1), { disabled: i === 0 }),
      acao('▼ Descer', 'Descer', () => trocar(i, i + 1), { disabled: i === lista.length - 1 }),
      acao('Apagar', 'Apagar', async () => {
        if (!confirm(`Apagar a tomada "${t.nome}"? Não dá para desfazer.`)) return;
        await apagarTomada(t.id);
        mostrar();
      }, { className: 'apagar' })));
  }

  async function trocar(i, j) {
    const [a, b] = [lista[i], lista[j]];
    [a.ordem, b.ordem] = [b.ordem, a.ordem];
    await salvarTomadas(a, b);
    await mostrar();
  }

  // --- Corte ---

  const video = $('editor-video');
  let emEdicao = null;
  let vendoCorte = false;

  async function editar(t) {
    const arquivo = await lerVideo(t.id);
    if (!arquivo) return avisar('O arquivo desta tomada não está mais no aparelho.');
    emEdicao = t;
    $('editor-nome').textContent = t.nome;
    for (const campo of ['inicio', 'fim']) $(`corte-${campo}`).max = t.duracao;
    video.src = URL.createObjectURL(arquivo);
    video.currentTime = t.inicio;
    mostrarCorte();
    $('editor').showModal();
  }

  function mostrarCorte() {
    for (const campo of ['inicio', 'fim']) {
      $(`corte-${campo}`).value = emEdicao[campo];
      $(`v-${campo}`).textContent = segundos(emEdicao[campo]);
    }
    $('editor-tocar').textContent = video.paused ? `▶ Ver corte (${segundos(emEdicao.fim - emEdicao.inicio)})` : '❚❚ Pausar';
  }

  function cortar(campo, valor) {
    const t = emEdicao;
    video.pause();
    vendoCorte = false;
    const minimo = Math.min(MINIMO, t.duracao);
    if (campo === 'inicio') t.inicio = limitar(valor, 0, t.fim - minimo);
    else t.fim = limitar(valor, t.inicio + minimo, t.duracao);
    video.currentTime = campo === 'fim' ? Math.max(t.inicio, t.fim - 0.03) : t.inicio;
    mostrarCorte();
  }

  for (const campo of ['inicio', 'fim']) {
    const barra = $(`corte-${campo}`);
    barra.addEventListener('input', () => {
      // O passo da barra pode não alcançar o fim exato do vídeo.
      const v = Number(barra.value);
      cortar(campo, campo === 'fim' && emEdicao.duracao - v < 0.05 ? emEdicao.duracao : v);
    });
  }
  for (const b of document.querySelectorAll('[data-corte]')) {
    b.onclick = () => cortar(b.dataset.corte, emEdicao[b.dataset.corte] + Number(b.dataset.passo));
  }

  $('editor-tocar').onclick = () => {
    if (!video.paused) return video.pause();
    if (!vendoCorte || video.currentTime >= emEdicao.fim - 0.05) video.currentTime = emEdicao.inicio;
    vendoCorte = true;
    video.play().catch(() => avisar('Não consegui tocar esta tomada.'));
  };
  const vigiar = () => {
    if (video.paused || !emEdicao) return;
    if (video.currentTime >= emEdicao.fim) video.pause();
    else requestAnimationFrame(vigiar);
  };
  video.onplay = () => { mostrarCorte(); vigiar(); };
  video.onpause = () => { if (emEdicao) mostrarCorte(); };
  $('editor-pronto').onclick = () => $('editor').close();
  // Vale também para o botão Voltar do Android, que fecha o diálogo.
  $('editor').addEventListener('close', async () => {
    const t = emEdicao;
    emEdicao = null;
    vendoCorte = false;
    video.pause();
    URL.revokeObjectURL(video.src);
    video.removeAttribute('src');
    video.load();
    await salvarTomadas(t);
    mostrar();
  });

  // --- Exportação ---

  let cancelamento = null;
  let final = null;

  $('exportar').onclick = async () => {
    if (!lista.length || cancelamento) return;
    const controle = new AbortController();
    cancelamento = controle;
    $('exportacao-titulo').textContent = 'Juntando as tomadas…';
    $('progresso').value = 0;
    $('exportando').hidden = false;
    $('exportado').hidden = true;
    $('exportacao').showModal();
    const soltarTela = manterTelaAcesa();
    try {
      const { exportar } = await import('./exportar.js');
      const resultado = await exportar(lista.map((t) => ({ ...t, lerVideo: () => lerVideo(t.id) })), {
        qualidade: ajustes.qualidade,
        progresso: (p) => { $('progresso').value = p; },
        sinal: controle.signal,
      });
      if (!controle.signal.aborted) mostrarFinal(resultado);
    } catch (e) {
      if (!controle.signal.aborted) {
        console.error(e);
        $('exportacao').close();
        avisar(`Não consegui exportar: ${e.message || e.name}${ajustes.qualidade === 1080 ? ' Tente com a qualidade em 720p, nos ajustes da gravação.' : ''}`, 10000);
      }
    } finally {
      soltarTela();
      cancelamento = null;
    }
  };

  function mostrarFinal({ blob, tipo, width, height, duracao }) {
    const agora = new Date();
    const dois = (n) => String(n).padStart(2, '0');
    const nome = `reel-${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}-${dois(agora.getHours())}h${dois(agora.getMinutes())}.${tipo}`;
    final = new File([blob], nome, { type: blob.type });
    $('exportacao-titulo').textContent = 'Vídeo pronto';
    $('video-final').src = URL.createObjectURL(final);
    $('info-final').textContent = `${tipo === 'mp4' ? 'MP4' : 'WebM'} · ${width}x${height} · ${formatarTempo(duracao)} · ${emMB(final.size)}${tipo === 'mp4' ? '' : '. Este aparelho não gera MP4; pode ser preciso converter antes de enviar à Meta.'}`;
    $('compartilhar').hidden = !navigator.canShare?.({ files: [final] });
    $('baixar').classList.toggle('principal', $('compartilhar').hidden);
    $('exportando').hidden = true;
    $('exportado').hidden = false;
  }

  $('compartilhar').onclick = async () => {
    try {
      await navigator.share({ files: [final] });
    } catch (e) {
      if (e.name === 'AbortError') return;
      console.warn(e);
      avisar('O Chrome não aceitou compartilhar este arquivo. Toque em Baixar e envie pela galeria.', 7000);
    }
  };
  $('baixar').onclick = () => {
    baixarArquivo(final, final.name);
    avisar('Vídeo enviado para Downloads.');
  };
  $('cancelar-exportacao').onclick = () => $('exportacao').close();
  $('fechar-exportacao').onclick = () => $('exportacao').close();
  $('exportacao').addEventListener('close', () => {
    cancelamento?.abort();
    const v = $('video-final');
    if (v.src) URL.revokeObjectURL(v.src);
    v.removeAttribute('src');
    v.load();
    final = null;
  });

  addEventListener('tomada-salva', () => { if (!$('tela-tomadas').hidden) mostrar(); });
  return { mostrar };
}
