// Junta as tomadas cortadas num só vídeo 9:16, quadro a quadro, com WebCodecs (via Mediabunny).
import {
  ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource,
  Input, Mp4OutputFormat, Output, Quality, WebMOutputFormat, canEncodeAudio, canEncodeVideo,
} from '../lib/mediabunny.min.js';

const TAXA = 48000;
const AUDIO_BPS = 160e3;
const ALVO_BYTES = 46e6; // o Chrome recusa compartilhar arquivos perto de 50 MB

export class Cancelado extends Error {}

function bitsDeVideo(qualidade, segundos) {
  const [min, max] = qualidade === 1080 ? [4e6, 9e6] : [2.5e6, 5e6];
  return Math.round(Math.min(max, Math.max(min, (ALVO_BYTES * 8) / segundos - AUDIO_BPS)));
}

async function escolherFormato(qualidade, segundos) {
  for (const lado of qualidade === 1080 ? [1080, 720] : [720]) {
    const tamanho = { width: lado, height: (lado * 16) / 9 };
    const quality = new Quality({ bitrate: bitsDeVideo(lado, segundos) });
    if (await canEncodeVideo('avc', { ...tamanho, quality })) {
      if (!(await canEncodeAudio('aac', { numberOfChannels: 1, sampleRate: TAXA, quality: new Quality({ bitrate: AUDIO_BPS }) }))) {
        const { registerAacEncoder } = await import('../lib/mediabunny-aac-encoder.min.js');
        registerAacEncoder();
      }
      return { tipo: 'mp4', video: 'avc', audio: 'aac', ...tamanho, quality };
    }
  }
  const tamanho = { width: qualidade, height: (qualidade * 16) / 9 };
  const quality = new Quality({ bitrate: bitsDeVideo(qualidade, segundos) });
  for (const video of ['vp9', 'vp8']) {
    if (await canEncodeVideo(video, { ...tamanho, quality })) return { tipo: 'webm', video, audio: 'opus', ...tamanho, quality };
  }
  throw new Error('Este navegador não consegue gerar o vídeo. Atualize o Chrome.');
}

// Som do trecho [inicio, fim) em mono, com exatamente `amostras` amostras.
async function lerSom(trilha, inicio, fim, amostras) {
  const saida = new AudioBuffer({ length: amostras, numberOfChannels: 1, sampleRate: TAXA });
  if (!trilha) return saida;
  let dados;
  let taxa;
  let cursor = null;
  for await (const { buffer, timestamp } of new AudioBufferSink(trilha).buffers(inicio, fim)) {
    if (!dados) {
      taxa = buffer.sampleRate;
      dados = new Float32Array(Math.ceil((fim - inicio) * taxa));
    }
    // Os tempos do WebM são arredondados em 1 ms. Encostar cada bloco no anterior evita
    // estalos; só há salto quando falta som de verdade.
    const previsto = Math.round((timestamp - inicio) * taxa);
    if (cursor === null || Math.abs(previsto - cursor) > taxa * 0.04) cursor = previsto;
    const canais = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
    for (let i = Math.max(0, -cursor); i < buffer.length && cursor + i < dados.length; i++) {
      let soma = 0;
      for (const canal of canais) soma += canal[i];
      dados[cursor + i] = soma / canais.length;
    }
    cursor += buffer.length;
  }
  if (!dados) return saida;
  // 5 ms de entrada e saída, para o corte não estalar
  const rampa = Math.min(Math.round(taxa * 0.005), dados.length >> 1);
  for (let i = 0; i < rampa; i++) {
    dados[i] *= i / rampa;
    dados[dados.length - 1 - i] *= i / rampa;
  }
  if (taxa === TAXA) {
    saida.copyToChannel(dados.subarray(0, amostras), 0);
    return saida;
  }
  const ctx = new OfflineAudioContext(1, amostras, TAXA);
  const origem = new AudioBuffer({ length: dados.length, numberOfChannels: 1, sampleRate: taxa });
  origem.copyToChannel(dados, 0);
  const no = ctx.createBufferSource();
  no.buffer = origem;
  no.connect(ctx.destination);
  no.start();
  return ctx.startRendering();
}

function fatia(som, de, ate) {
  const b = new AudioBuffer({ length: ate - de, numberOfChannels: 1, sampleRate: TAXA });
  b.copyToChannel(som.getChannelData(0).subarray(de, ate), 0);
  return b;
}

/** tomadas: [{ nome, inicio, fim, lerVideo() }] → { blob, tipo, width, height, duracao } */
export async function exportar(tomadas, { qualidade, progresso, sinal }) {
  const duracao = tomadas.reduce((s, t) => s + t.fim - t.inicio, 0);
  const formato = await escolherFormato(qualidade, duracao);
  const { width, height } = formato;
  const tela = new OffscreenCanvas(width, height);
  const pincel = tela.getContext('2d', { alpha: false });

  const destino = new BufferTarget();
  const saida = new Output({
    format: formato.tipo === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target: destino,
  });
  const video = new CanvasSource(tela, { codec: formato.video, quality: formato.quality, keyFrameInterval: 2 });
  const audio = new AudioBufferSource({ codec: formato.audio, quality: new Quality({ bitrate: AUDIO_BPS }) });
  const conferir = () => { if (sinal.aborted) throw new Cancelado(); };

  try {
    saida.addVideoTrack(video);
    saida.addAudioTrack(audio);
    await saida.start();

    let base = 0; // onde a tomada atual começa no vídeo final
    for (const t of tomadas) {
      conferir();
      const entrada = new Input({ source: new BlobSource(await t.lerVideo()), formats: ALL_FORMATS });
      try {
        const trilhaVideo = await entrada.getPrimaryVideoTrack();
        const trilhaAudio = await entrada.getPrimaryAudioTrack();
        if (!trilhaVideo || !(await trilhaVideo.canDecode())) throw new Error(`Não consegui ler a tomada "${t.nome}".`);

        const total = t.fim - t.inicio;
        const amostras = Math.round((base + total) * TAXA) - Math.round(base * TAXA);
        const som = await lerSom(trilhaAudio, t.inicio, t.fim, amostras);
        let somEnviado = 0;
        const enviarSom = async (ate) => {
          while (somEnviado < Math.min(ate, amostras)) {
            const fim = Math.min(somEnviado + TAXA, amostras);
            await audio.add(fatia(som, somEnviado, fim));
            somEnviado = fim;
          }
        };

        // Cada quadro só é enviado quando o próximo chega, para saber quanto tempo ele fica.
        let anterior = null;
        const enviarQuadro = async (ate) => {
          if (anterior !== null && ate > anterior) await video.add(base + anterior, ate - anterior);
        };
        const quadros = new CanvasSink(trilhaVideo, { width, height, fit: 'cover', poolSize: 2 }).canvases(t.inicio, t.fim);
        for await (const { canvas, timestamp } of quadros) {
          conferir();
          const tempo = anterior === null ? 0 : timestamp - t.inicio;
          if (anterior !== null && tempo - anterior < 0.001) continue;
          await enviarQuadro(tempo);
          pincel.drawImage(canvas, 0, 0);
          anterior = tempo;
          await enviarSom(tempo * TAXA);
          progresso((base + tempo) / duracao);
        }
        if (anterior === null) throw new Error(`A tomada "${t.nome}" não tem imagem no trecho escolhido.`);
        await enviarQuadro(total);
        await enviarSom(amostras);
        base += total;
      } finally {
        entrada.dispose();
      }
    }
    conferir();
    await saida.finalize();
  } catch (e) {
    if (saida.state !== 'finalized') await saida.cancel().catch(() => {});
    throw e;
  }
  progresso(1);
  return { blob: new Blob([destino.buffer], { type: `video/${formato.tipo}` }), tipo: formato.tipo, width, height, duracao };
}
