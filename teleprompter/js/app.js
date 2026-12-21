import { $, criar, avisar } from './util.js';
import { ajustes, salvarAjustes, lerTexto, salvarTexto } from './banco.js';
import { lerRoteiro, contarPalavras, formatarTempo } from './roteiro.js';
import { iniciarGravacao } from './gravar.js';
import { iniciarTomadas } from './tomadas.js';

let cenas = [];
const gravacao = iniciarGravacao({ irPara });
const tomadas = iniciarTomadas();

// --- Roteiro ---

function atualizarRoteiro() {
  const texto = $('texto-roteiro').value;
  try { salvarTexto(texto); } catch { avisar('Não deu para salvar o roteiro: a memória do navegador está cheia.'); }
  cenas = lerRoteiro(texto);
  if (ajustes.cena >= cenas.length) ajustes.cena = 0;
  mostrarCenas();
}

function mostrarCenas() {
  const duracao = (c) => (contarPalavras(c.fala) / ajustes.velocidade) * 60;
  $('resumo-roteiro').textContent = cenas.length
    ? `${cenas.length} ${cenas.length === 1 ? 'cena' : 'cenas'} · cerca de ${formatarTempo(cenas.reduce((s, c) => s + duracao(c), 0))}`
    : '';
  $('lista-cenas').replaceChildren(...(cenas.length ? cenas.map((c, i) => {
    const botao = criar('button', { className: 'cena' },
      criar('strong', {}, c.nome, criar('span', { textContent: formatarTempo(duracao(c)) })),
      criar('p', { textContent: c.fala }),
      ...c.lembretes.map((l) => criar('p', { className: 'na-tela', textContent: `Na tela: ${l}` })));
    botao.onclick = () => {
      Object.assign(ajustes, { cena: i, inteiro: false });
      salvarAjustes();
      irPara('gravar');
    };
    return criar('li', {}, botao);
  }) : [criar('li', { className: 'vazio', textContent: 'As cenas aparecem aqui. Toque numa delas para gravar.' })]));
}

let espera;
$('texto-roteiro').addEventListener('input', () => {
  clearTimeout(espera);
  espera = setTimeout(atualizarRoteiro, 250);
});
$('arquivo-roteiro').addEventListener('change', async (e) => {
  const arquivo = e.target.files[0];
  e.target.value = '';
  if (!arquivo) return;
  if ($('texto-roteiro').value.trim() && !confirm('Trocar o roteiro atual pelo arquivo?')) return;
  $('texto-roteiro').value = await arquivo.text();
  ajustes.cena = 0;
  atualizarRoteiro();
  avisar(cenas.length ? `${arquivo.name}: ${cenas.length} ${cenas.length === 1 ? 'cena' : 'cenas'}` : 'Nenhuma fala encontrada no arquivo.');
});
$('limpar-roteiro').addEventListener('click', () => {
  if (!$('texto-roteiro').value || !confirm('Apagar o roteiro? As tomadas continuam salvas.')) return;
  $('texto-roteiro').value = '';
  atualizarRoteiro();
});

// --- Navegação: usa o endereço para o botão Voltar do Android funcionar ---

function irPara(tela) {
  // Precisa acontecer dentro do toque; se o navegador negar, segue sem tela cheia.
  if (tela === 'gravar') document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  location.hash = tela;
}

function mostrarTela() {
  const nome = ['gravar', 'tomadas'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'roteiro';
  // O texto pode ter mudado há menos de 250 ms.
  clearTimeout(espera);
  if ($('texto-roteiro').value !== lerTexto()) atualizarRoteiro();
  for (const t of ['roteiro', 'gravar', 'tomadas']) $(`tela-${t}`).hidden = t !== nome;
  for (const a of $('navegacao').children) a.toggleAttribute('aria-current', a.hash === `#${nome}`);
  if (nome === 'gravar') {
    if ($('aviso').matches(':popover-open')) $('aviso').hidePopover();
    gravacao.abrir(cenas);
  }
  else {
    gravacao.fechar();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    scrollTo(0, 0);
  }
  if (nome === 'tomadas') tomadas.mostrar();
  if (nome === 'roteiro') mostrarCenas();
}

document.querySelector('.ir-gravar').addEventListener('click', (e) => { e.preventDefault(); irPara('gravar'); });
addEventListener('hashchange', mostrarTela);

$('texto-roteiro').value = lerTexto();
cenas = lerRoteiro(lerTexto());
if (ajustes.cena >= cenas.length) ajustes.cena = 0;
mostrarTela();

if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(console.warn);
