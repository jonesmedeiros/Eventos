import test from 'node:test';
import assert from 'node:assert/strict';
import { lerRoteiro, contarPalavras, formatarTempo } from '../js/roteiro.js';

test('uma cena por Fala, com nome e lembrete antes ou depois', () => {
  const cenas = lerRoteiro(`# Reel da obra

**Cena 1 (0-3s): Gancho**
Texto na tela: "3 erros"
Fala: "Você perde dinheiro."

---
**Cena 2 — Problema**
- **Visual:** apontar para a planilha
- **Fala:** O *primeiro* erro é este.
- **Texto na tela:** Erro 1
`);
  assert.deepEqual(cenas, [
    { nome: 'Cena 1 (0-3s): Gancho', fala: 'Você perde dinheiro.', lembretes: ['3 erros'] },
    { nome: 'Cena 2 — Problema', fala: 'O primeiro erro é este.', lembretes: ['Erro 1'] },
  ]);
});

test('continuação, rótulo com tom, texto na linha de baixo e dois-pontos na fala', () => {
  const cenas = lerRoteiro(`**Cena 1**
Fala (calmo): Primeira linha
olha só: segunda linha
Visual: ignorar

Fala:

"Texto embaixo"

nota solta`);
  assert.deepEqual(cenas.map((c) => [c.nome, c.fala]), [
    ['Cena 1', 'Primeira linha olha só: segunda linha'],
    ['Cena 1 (2)', 'Texto embaixo'],
  ]);
});

test('Fala sem cabeçalho recebe número; cabeçalho e fala na mesma linha', () => {
  assert.equal(lerRoteiro('Fala: oi')[0].nome, 'Cena 1');
  assert.deepEqual(lerRoteiro('**Cena 3 Final** Fala: tchau'), [{ nome: 'Cena 3 Final', fala: 'tchau', lembretes: [] }]);
  assert.deepEqual(lerRoteiro('### Cena 4: CTA\r\n**Fala**: me segue\r\n'), [{ nome: 'Cena 4: CTA', fala: 'me segue', lembretes: [] }]);
});

test('sem Fala, cada parágrafo é uma cena', () => {
  const cenas = lerRoteiro('---\ntitulo: x\n---\n# Título\n\nPrimeiro\nparágrafo.\n\n\nSegundo: com dois-pontos.\n');
  assert.deepEqual(cenas.map((c) => c.fala), ['Primeiro parágrafo.', 'Segundo: com dois-pontos.']);
  assert.deepEqual(lerRoteiro('  \n\n'), []);
});

test('aspas internas são mantidas', () => {
  assert.equal(lerRoteiro('Fala: "Oi" e "tchau"')[0].fala, '"Oi" e "tchau"');
});

test('utilitários', () => {
  assert.equal(contarPalavras('Você gasta R$ 1.500 no pé-direito.'), 6);
  assert.equal(formatarTempo(75.4), '1:15');
});
