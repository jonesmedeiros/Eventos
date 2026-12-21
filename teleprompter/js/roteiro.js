// Transforma o texto do roteiro em cenas: [{ nome, fala, lembretes: [] }]

const CENA = /^\s*(?:[-*+]\s+)?(?:#{1,6}\s*)?(\*\*|__)?\s*(cena\s+\d+.*)$/i;
const ROTULO = /^\s*(?:[-*+>]\s+)?(\*\*|__)?\s*([\p{L}][\p{L} ]{0,30}?)\s*(\([^)]*\))?\s*(?:\*\*|__)?\s*:\s*(.*)$/u;
const SEPARADOR = /^\s*([-*_])(\s*\1){2,}\s*$/;
const TITULO = /^\s*#{1,6}\s/;

function limpar(texto) {
  return texto
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/(\*\*|__|\*|`|~~)/g, '')
    .replace(/(^|\s)_([^_]+)_(?=\W|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

function semAspas(texto) {
  const m = texto.match(/^["“”«'‘](.*)["“”»'’]$/s);
  return m && !/["“”«»]/.test(m[1]) ? m[1].trim() : texto;
}

function lerRotulo(linha) {
  const m = linha.match(ROTULO);
  if (!m) return null;
  // Um rótulo é curto e começa com maiúscula ou está em negrito; "olha só: ..." é fala.
  const nome = m[2].trim();
  const conhecido = /^(fala|texto na tela)$/i.test(nome);
  if (!conhecido && !m[1] && (nome.split(/\s+/).length > 3 || !/^\p{Lu}/u.test(nome))) return null;
  return { nome: nome.toLowerCase(), valor: m[4] };
}

function lerCena(linha) {
  const m = linha.match(CENA);
  if (!m) return null;
  // Sem negrito nem título, "Cena 1 ..." só conta se for uma linha de cabeçalho curta.
  if (!m[1] && !TITULO.test(linha) && linha.trim().length > 60) return null;
  // "**Cena 1** Fala: ..." na mesma linha
  const [, cabeca, resto] = m[2].match(/^(.*?)((?:\*\*|__)?\s*\b(?:fala|texto na tela)\b\s*(?:\*\*|__)?\s*:.*)$/i) || [null, m[2], ''];
  return { nome: limpar(cabeca).replace(/[\s:–—-]+$/, ''), resto: resto.replace(/^(\*\*|__)?\s*/, '') };
}

export function lerRoteiro(texto) {
  const linhas = texto
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/^---\n(?:[\w-]+:.*\n|\s+.*\n)+---(?:\n|$)/, '')
    .split('\n');
  const temFala = linhas.some((l) => lerRotulo(l)?.nome === 'fala' || lerRotulo(lerCena(l)?.resto || '')?.nome === 'fala');
  const cenas = temFala ? porFala(linhas) : porParagrafo(linhas);
  return numerar(cenas);
}

function porFala(linhas) {
  const cenas = [];
  let nome = '';
  let pendentes = []; // "Texto na tela" que veio antes da fala
  let atual = null;
  let aberto = null; // rótulo que ainda aceita linhas de continuação

  const processar = (linha) => {
    const r = lerRotulo(linha);
    if (r) {
      aberto = null;
      if (r.nome === 'fala') {
        atual = { nome, fala: limpar(r.valor), lembretes: pendentes };
        pendentes = [];
        cenas.push(atual);
        aberto = 'fala';
      } else if (r.nome === 'texto na tela') {
        const valor = semAspas(limpar(r.valor));
        const destino = atual ? atual.lembretes : pendentes;
        if (valor) destino.push(valor);
        else aberto = destino;
      }
      return;
    }
    const conteudo = limpar(linha.replace(/^\s*(?:[-*+]\s+|>\s?)/, ''));
    if (aberto === 'fala') atual.fala = `${atual.fala} ${conteudo}`.trim();
    else if (aberto) aberto.push(semAspas(conteudo));
  };

  for (const linha of linhas) {
    const cena = lerCena(linha);
    if (cena) {
      nome = cena.nome;
      atual = null;
      aberto = null;
      pendentes = [];
      if (cena.resto) processar(cena.resto);
    } else if (SEPARADOR.test(linha) || TITULO.test(linha)) {
      aberto = null;
    } else if (!linha.trim()) {
      // Linha em branco fecha a fala, exceto "Fala:" cujo texto ainda não chegou.
      if (aberto === 'fala' && atual.fala) aberto = null;
      else if (Array.isArray(aberto) && aberto.length) aberto = null;
    } else {
      processar(linha);
    }
  }
  return cenas;
}

function porParagrafo(linhas) {
  const cenas = [];
  let nome = '';
  let paragrafo = [];
  const fechar = () => {
    if (paragrafo.length) {
      cenas.push({ nome, fala: paragrafo.join(' '), lembretes: [] });
      nome = '';
    }
    paragrafo = [];
  };
  for (const linha of linhas) {
    const cena = lerCena(linha);
    if (cena || !linha.trim() || SEPARADOR.test(linha) || TITULO.test(linha)) {
      fechar();
      if (cena) nome = cena.nome;
      continue;
    }
    const conteudo = limpar(linha.replace(/^\s*(?:[-*+]\s+|>\s?)/, ''));
    if (conteudo) paragrafo.push(conteudo);
  }
  fechar();
  return cenas;
}

function numerar(cenas) {
  const validas = cenas
    .map((c) => ({ ...c, fala: semAspas(c.fala) }))
    .filter((c) => c.fala);
  const vistos = new Map();
  return validas.map((c, i) => {
    let nome = c.nome || `Cena ${i + 1}`;
    const n = (vistos.get(nome) || 0) + 1;
    vistos.set(nome, n);
    if (n > 1) nome += ` (${n})`;
    return { ...c, nome };
  });
}

export const contarPalavras = (texto) => (texto.match(/[\p{L}\p{N}]+(?:[-'’.,][\p{L}\p{N}]+)*/gu) || []).length;

export function formatarTempo(segundos) {
  const s = Math.max(0, Math.round(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
