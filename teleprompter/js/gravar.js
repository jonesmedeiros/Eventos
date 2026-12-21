import { $, criar, limitar, avisar, manterTelaAcesa } from './util.js';
import { ajustes, salvarAjustes, novaTomada, apagarTomada } from './banco.js';
import { contarPalavras, formatarTempo } from './roteiro.js';

const FORMATOS = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E028,mp4a.40.2',
  'video/webm;codecs=h264,opus',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function iniciarGravacao({ irPara }) {
  let cenas = [];
  let aberta = false;
  let estado = 'parado'; // parado | contando | gravando | salvando
  let fluxo = null;
  let pedidoCamera = 0;
  let gravador = null;
  let inicio = 0;
  let relogio;
  let ultima = null; // última tomada salva, para "Apagar e refazer"

  // --- Rolagem do texto ---

  const trilho = $('trilho');
  let posicao = 0; // px já lidos
  let maximo = 0;
  let pxPorSegundo = 0;
  let rolando = false;
  let arrastando = false;
  let quadroAnterior = 0;

  const cenaAtual = () => cenas[ajustes.cena];
  const cenasNaTela = () => (ajustes.inteiro ? cenas : cenas.slice(ajustes.cena, ajustes.cena + 1));

  function montarTexto() {
    trilho.replaceChildren(...cenasNaTela().map((c) => criar('p', { textContent: c.fala })));
    posicao = 0;
    rolando = false;
    medir();
    mostrarCena();
  }

  function medir() {
    const proporcao = maximo ? posicao / maximo : 0;
    trilho.style.fontSize = `${ajustes.fonte}px`;
    trilho.classList.toggle('espelhado', ajustes.espelhar);
    $('quadro').style.setProperty('--leitura', `${ajustes.linha}%`);
    const falas = [...trilho.children];
    const altura = falas.reduce((s, p) => s + p.offsetHeight, 0);
    const palavras = contarPalavras(cenasNaTela().map((c) => c.fala).join(' '));
    // Palavras por minuto viram pixels pela altura real do texto: mudar a letra não muda o ritmo.
    pxPorSegundo = palavras ? (ajustes.velocidade / 60) * (altura / palavras) : 0;
    maximo = Math.max(0, trilho.offsetHeight - ajustes.fonte * 1.3);
    posicao = limitar(proporcao * maximo, 0, maximo);
    desenhar();
    $('velocidade-atual').textContent = `${ajustes.velocidade} palavras/min`;
  }

  function desenhar() {
    const y = $('quadro').clientHeight * (ajustes.linha / 100) - ajustes.fonte * 0.65 - posicao;
    trilho.style.transform = `translate3d(0, ${y}px, 0)${ajustes.espelhar ? ' scaleX(-1)' : ''}`;
    $('aviso-pausa').hidden = rolando || arrastando || !cenas.length || estado === 'contando' || !$('erro-camera').hidden;
    if (ajustes.inteiro) mostrarLembrete();
  }

  function rolar(agora) {
    if (!aberta) return;
    const dt = Math.min(0.1, (agora - quadroAnterior) / 1000);
    quadroAnterior = agora;
    if (rolando && !arrastando) {
      posicao = Math.min(maximo, posicao + pxPorSegundo * dt);
      if (posicao >= maximo) rolando = false;
      desenhar();
    }
    requestAnimationFrame(rolar);
  }

  function alternarRolagem() {
    if (estado === 'contando' || !cenas.length) return;
    if (!rolando && posicao >= maximo) {
      if (estado === 'gravando') return;
      posicao = 0;
    }
    rolando = !rolando;
    desenhar();
  }

  const quadro = $('quadro');
  let toque = null;
  quadro.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.target.closest('button') || estado === 'contando') return;
    if (!$('ajustes').hidden) { $('ajustes').hidden = true; return; }
    toque = { id: e.pointerId, y: e.clientY, posicao };
    quadro.setPointerCapture(e.pointerId);
  });
  quadro.addEventListener('pointermove', (e) => {
    if (toque?.id !== e.pointerId) return;
    const dy = e.clientY - toque.y;
    if (!arrastando && Math.abs(dy) < 10) return;
    arrastando = true;
    posicao = limitar(toque.posicao - dy, 0, maximo);
    desenhar();
  });
  const soltar = (e) => {
    if (toque?.id !== e.pointerId) return;
    const foiToque = !arrastando && e.type === 'pointerup';
    toque = null;
    arrastando = false;
    if (foiToque) alternarRolagem();
    else desenhar();
  };
  quadro.addEventListener('pointerup', soltar);
  quadro.addEventListener('pointercancel', soltar);
  new ResizeObserver(() => { if (aberta) medir(); }).observe(quadro);

  // --- Cena e modo ---

  function indiceEmLeitura() {
    if (!ajustes.inteiro) return ajustes.cena;
    const falas = [...trilho.children];
    const i = falas.findLastIndex((p) => p.offsetTop <= posicao + ajustes.fonte * 0.65);
    return Math.max(0, i);
  }

  function mostrarLembrete() {
    const textos = cenas[indiceEmLeitura()]?.lembretes || [];
    const texto = textos.length ? `Na tela: ${textos.join(' · ')}` : '';
    if ($('lembrete').textContent !== texto) $('lembrete').textContent = texto;
    $('lembrete').hidden = !texto;
  }

  function mostrarCena() {
    const vazio = !cenas.length;
    $('modo-titulo').textContent = vazio ? 'Sem roteiro' : ajustes.inteiro ? 'Roteiro inteiro' : cenaAtual().nome;
    $('modo-detalhe').textContent = vazio ? 'Grava só a câmera'
      : ajustes.inteiro ? 'Toque para gravar por cena'
        : `${ajustes.cena + 1} de ${cenas.length} · toque para o roteiro inteiro`;
    $('modo').disabled = vazio;
    $('cena-anterior').disabled = vazio || ajustes.inteiro || ajustes.cena === 0;
    $('cena-proxima').disabled = vazio || ajustes.inteiro || ajustes.cena >= cenas.length - 1;
    mostrarLembrete();
  }

  function mudarCena(passo) {
    if (estado !== 'parado') return;
    ajustes.cena = limitar(ajustes.cena + passo, 0, Math.max(0, cenas.length - 1));
    salvarAjustes();
    montarTexto();
  }
  $('cena-anterior').onclick = () => mudarCena(-1);
  $('cena-proxima').onclick = () => mudarCena(1);
  $('modo').onclick = () => {
    if (estado !== 'parado') return;
    ajustes.inteiro = !ajustes.inteiro;
    salvarAjustes();
    montarTexto();
  };

  // --- Ajustes ---

  function mudarVelocidade(valor) {
    ajustes.velocidade = limitar(valor, 60, 280);
    salvarAjustes();
    medir();
    mostrarAjustes();
  }
  $('mais-lento').onclick = () => mudarVelocidade(ajustes.velocidade - 10);
  $('mais-rapido').onclick = () => mudarVelocidade(ajustes.velocidade + 10);

  function mostrarAjustes() {
    for (const nome of ['velocidade', 'fonte', 'linha']) $(`a-${nome}`).value = ajustes[nome];
    $('v-velocidade').textContent = `${ajustes.velocidade} palavras/min`;
    $('v-fonte').textContent = ajustes.fonte;
    $('v-linha').textContent = `${ajustes.linha}% do topo`;
    $('a-espelhar').setAttribute('aria-pressed', ajustes.espelhar);
    $('trocar-camera').textContent = ajustes.camera === 'user' ? 'Usar câmera traseira' : 'Usar câmera frontal';
    $('a-qualidade').textContent = `Qualidade: ${ajustes.qualidade}p`;
  }
  for (const nome of ['velocidade', 'fonte', 'linha']) {
    $(`a-${nome}`).addEventListener('input', (e) => {
      ajustes[nome] = Number(e.target.value);
      salvarAjustes();
      medir();
      mostrarAjustes();
    });
  }
  const mudarAjuste = (campo, valor, depois) => {
    ajustes[campo] = valor;
    salvarAjustes();
    mostrarAjustes();
    depois();
  };
  $('a-espelhar').onclick = () => mudarAjuste('espelhar', !ajustes.espelhar, medir);
  $('trocar-camera').onclick = () => mudarAjuste('camera', ajustes.camera === 'user' ? 'environment' : 'user', ligarCamera);
  $('a-qualidade').onclick = () => mudarAjuste('qualidade', ajustes.qualidade === 1080 ? 720 : 1080, ligarCamera);
  $('abrir-ajustes').onclick = () => { if (estado === 'parado') $('ajustes').hidden = false; };
  $('fechar-ajustes').onclick = () => { $('ajustes').hidden = true; };
  $('sair-gravar').onclick = () => { if (estado === 'parado') irPara('roteiro'); };

  // --- Câmera ---

  const pararFluxo = (f) => f?.getTracks().forEach((t) => { t.onended = null; t.stop(); });

  async function pedirCamera(largura, altura) {
    return navigator.mediaDevices.getUserMedia({
      video: { facingMode: ajustes.camera, width: { ideal: largura }, height: { ideal: altura }, frameRate: { ideal: 30, max: 30 } },
      audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
    });
  }

  async function medirVideo(f) {
    const v = $('camera');
    v.srcObject = f;
    await v.play().catch(() => {});
    return { l: v.videoWidth, a: v.videoHeight };
  }

  async function ligarCamera() {
    const pedido = ++pedidoCamera;
    const valido = () => aberta && pedido === pedidoCamera;
    desligarCamera(false);
    $('erro-camera').hidden = true;
    $('gravar').disabled = true;
    $('camera').classList.toggle('frontal', ajustes.camera === 'user');
    let novo;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'SecurityError');
      const menor = ajustes.qualidade;
      const maior = (menor * 16) / 9;
      // Com o celular em pé, o Chrome gira a imagem: pedir 1920x1080 costuma dar 1080x1920.
      novo = await pedirCamera(maior, menor);
      if (!valido()) return pararFluxo(novo);
      const { l, a } = await medirVideo(novo);
      if (!valido()) return pararFluxo(novo);
      if (l > a && matchMedia('(orientation: portrait)').matches) {
        // Veio deitado: tenta de pé, para não perder resolução no corte 9:16.
        pararFluxo(novo);
        novo = await pedirCamera(menor, maior);
        if (!valido()) return pararFluxo(novo);
        await medirVideo(novo);
        if (!valido()) return pararFluxo(novo);
      }
      fluxo = novo;
      for (const t of fluxo.getTracks()) {
        t.onended = () => {
          pararGravacao();
          erroCamera('A câmera ou o microfone foi interrompido.');
        };
      }
      $('gravar').disabled = estado === 'salvando';
      desenhar();
    } catch (e) {
      pararFluxo(novo);
      if (valido()) erroCamera(mensagemCamera(e));
    }
  }

  function mensagemCamera(e) {
    console.warn(e);
    switch (e.name) {
      case 'NotAllowedError': return 'Permita o uso da câmera e do microfone: toque no ícone ao lado do endereço, em Permissões, e tente de novo.';
      case 'NotFoundError': return 'Não encontrei câmera ou microfone neste aparelho.';
      case 'NotReadableError': return 'A câmera ou o microfone está em uso por outro app. Feche-o e tente de novo.';
      case 'SecurityError': return 'A câmera só funciona em endereço HTTPS.';
      default: return `Não consegui abrir a câmera (${e.name || e}).`;
    }
  }

  function erroCamera(texto) {
    $('erro-camera').firstElementChild.textContent = texto;
    $('erro-camera').hidden = false;
    $('gravar').disabled = true;
    desenhar();
  }
  $('erro-camera').querySelector('button').onclick = ligarCamera;

  function desligarCamera(invalidar = true) {
    if (invalidar) pedidoCamera++;
    pararFluxo(fluxo);
    fluxo = null;
    $('camera').srcObject = null;
  }

  // --- Gravação ---

  function mudarEstado(novo) {
    estado = novo;
    $('tela-gravar').classList.toggle('contando', novo === 'contando');
    $('tela-gravar').classList.toggle('gravando', novo === 'gravando');
    $('contagem').hidden = novo !== 'contando';
    $('cronometro').hidden = novo !== 'gravando';
    $('modo').disabled = novo !== 'parado' || !cenas.length;
    $('gravar').setAttribute('aria-label', novo === 'gravando' ? 'Parar' : novo === 'contando' ? 'Cancelar' : 'Gravar');
    $('gravar').disabled = novo === 'salvando' || !fluxo;
    desenhar();
  }

  $('gravar').onclick = () => {
    if (estado === 'parado') contar(3);
    else if (estado === 'contando') cancelarContagem();
    else if (estado === 'gravando') pararGravacao();
  };

  function contar(n) {
    if (n === 3) {
      $('ajustes').hidden = true;
      $('pos-tomada').hidden = true;
      montarTexto();
      mudarEstado('contando');
    }
    if (n === 0) return comecarGravacao();
    $('contagem').textContent = n;
    relogio = setTimeout(contar, 1000, n - 1);
  }

  function cancelarContagem() {
    clearTimeout(relogio);
    mudarEstado('parado');
  }

  function capturarMiniatura() {
    const v = $('camera');
    const c = criar('canvas', { width: 180, height: 320 });
    const escala = Math.max(c.width / v.videoWidth, c.height / v.videoHeight);
    const [l, a] = [v.videoWidth * escala, v.videoHeight * escala];
    c.getContext('2d').drawImage(v, (c.width - l) / 2, (c.height - a) / 2, l, a);
    return c.toDataURL('image/jpeg', 0.7);
  }

  function comecarGravacao() {
    if (!fluxo?.active) {
      mudarEstado('parado');
      return erroCamera('A câmera foi interrompida.');
    }
    const partes = [];
    const nome = !cenas.length ? 'Tomada livre' : ajustes.inteiro ? 'Roteiro inteiro' : cenaAtual().nome;
    let miniatura = '';
    try {
      miniatura = capturarMiniatura();
      gravador = new MediaRecorder(fluxo, {
        mimeType: FORMATOS.find((f) => MediaRecorder.isTypeSupported(f)),
        videoBitsPerSecond: ajustes.qualidade === 1080 ? 12e6 : 7e6,
        audioBitsPerSecond: 128e3,
      });
      gravador.start(1000);
    } catch (e) {
      console.error(e);
      mudarEstado('parado');
      return avisar('Este navegador não conseguiu iniciar a gravação.');
    }
    const soltarTela = manterTelaAcesa();
    const g = gravador;
    inicio = performance.now();
    g.ondataavailable = (e) => { if (e.data.size) partes.push(e.data); };
    g.onerror = (e) => {
      console.error(e.error);
      avisar('A gravação foi interrompida. Vou salvar o que já foi gravado.');
      pararGravacao();
    };
    g.onstop = async () => {
      clearInterval(relogio);
      soltarTela();
      const duracao = (performance.now() - inicio) / 1000;
      rolando = false;
      mudarEstado('salvando');
      const mime = (g.mimeType || 'video/webm').split(';')[0];
      await guardar(new Blob(partes, { type: mime }), { nome, duracao, miniatura, mime });
      mudarEstado('parado');
    };
    rolando = cenas.length > 0;
    mudarEstado('gravando');
    const marcar = () => { $('cronometro').textContent = formatarTempo(Math.floor((performance.now() - inicio) / 1000)); };
    marcar();
    relogio = setInterval(marcar, 250);
  }

  function pararGravacao() {
    if (estado === 'contando') cancelarContagem();
    else if (gravador?.state === 'recording') gravador.stop();
  }

  async function guardar(video, dados) {
    if (!video.size) return avisar('Nada foi gravado. Tente de novo.');
    dados.duracao = await descobrirDuracao(video, dados.duracao);
    dados.tamanho = video.size;
    Object.assign(dados, { inicio: 0, fim: dados.duracao });
    try {
      ultima = await novaTomada(dados, video);
    } catch (e) {
      console.error(e);
      // Sem espaço no aparelho: entrega o arquivo para não perder a tomada.
      baixarArquivo(video, `tomada.${dados.mime === 'video/mp4' ? 'mp4' : 'webm'}`);
      return avisar('Sem espaço para salvar no app. Baixei a tomada; apague outras e tente de novo.', 9000);
    }
    dispatchEvent(new Event('tomada-salva'));
    if (!aberta) return avisar('Tomada salva.');
    const temProxima = cenas.length && !ajustes.inteiro && ajustes.cena < cenas.length - 1;
    $('pos-titulo').textContent = 'Tomada salva';
    $('pos-detalhe').textContent = `${dados.nome} · ${formatarTempo(dados.duracao)} · ${dados.mime === 'video/mp4' ? 'MP4' : 'WebM (este aparelho não grava em MP4)'}`;
    $('pos-proxima').hidden = !temProxima;
    $('pos-tomada').hidden = false;
  }

  $('pos-fechar').onclick = () => { $('pos-tomada').hidden = true; montarTexto(); };
  $('pos-proxima').onclick = () => { $('pos-tomada').hidden = true; mudarCena(1); };
  $('pos-tomadas').onclick = () => irPara('tomadas');
  $('pos-refazer').onclick = async () => {
    if (estado !== 'parado' || !ultima) return;
    const { id } = ultima;
    ultima = null;
    await apagarTomada(id);
    if (aberta && fluxo) contar(3);
  };

  document.addEventListener('visibilitychange', () => {
    if (!aberta) return;
    if (document.hidden) {
      pararGravacao();
      rolando = false;
      desligarCamera();
    } else if (!fluxo) ligarCamera();
  });

  return {
    abrir(novas) {
      cenas = novas;
      if (aberta) return;
      aberta = true;
      $('ajustes').hidden = true;
      $('pos-tomada').hidden = true;
      mostrarAjustes();
      montarTexto();
      if (estado !== 'salvando') mudarEstado('parado');
      ligarCamera();
      quadroAnterior = performance.now();
      requestAnimationFrame(rolar);
      // Só funciona em tela cheia no Android; nos demais casos é ignorado.
      const travar = () => screen.orientation?.lock?.('portrait').catch(() => {});
      travar();
      document.addEventListener('fullscreenchange', travar, { once: true });
    },
    fechar() {
      if (!aberta) return;
      aberta = false;
      pararGravacao();
      desligarCamera();
    },
  };
}

// O WebM do MediaRecorder não traz a duração: avançar até o fim obriga o navegador a calculá-la.
function descobrirDuracao(video, estimada) {
  return new Promise((ok) => {
    const v = criar('video', { preload: 'metadata', muted: true, src: URL.createObjectURL(video) });
    const fim = (d) => {
      clearTimeout(limite);
      URL.revokeObjectURL(v.src);
      v.removeAttribute('src');
      ok(Number.isFinite(d) && d > 0 ? d : estimada);
    };
    const limite = setTimeout(fim, 5000);
    v.onerror = () => fim();
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration)) return fim(v.duration);
      v.ondurationchange = () => { if (Number.isFinite(v.duration)) fim(v.duration); };
      v.currentTime = 1e7;
    };
  });
}

export function baixarArquivo(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = criar('a', { href: url, download: nome });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
