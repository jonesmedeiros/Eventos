# Teleprompter Reels

App web para Chrome no Android que mostra o roteiro rolando sobre a câmera enquanto se gravam Reels para **@jonesrobert_unico**, com ajuste de velocidade e edição simples, e entrega o vídeo pronto para enviar ao Muse da Meta (Mushi).

## Especificação

### Fluxo

1. **Roteiro**: colar texto ou carregar `.md`. Cada linha `Fala:` vira uma cena (o nome vem de `**Cena N ...**`; `Texto na tela:` aparece como lembrete). Sem `Fala:`, cada parágrafo vira uma cena.
2. **Gravar**: câmera frontal ou traseira em tela cheia, texto rolando por cima, contagem de 3 s, gravação com áudio. Grava o roteiro inteiro ou uma cena por tomada.
3. **Editar**: lista de tomadas com prévia, corte de início e fim, mudar ordem, apagar.
4. **Exportar**: juntar as tomadas cortadas num vídeo e baixar ou compartilhar (Web Share API).

### Requisitos

- Vídeo vertical 9:16 (1080x1920 ou 720x1280) com áudio; o texto do teleprompter não entra no vídeo.
- Velocidade ajustável antes e durante; tocar no texto pausa e retoma; arrastar avança ou volta.
- Tamanho da fonte, espelhar texto, linha de leitura perto da câmera.
- Roteiro e tomadas salvos no aparelho (localStorage e IndexedDB).
- Interface em português, botões grandes, uso com uma mão.
- MP4 quando o MediaRecorder suportar; senão WebM, avisando o formato.

### Fora do escopo

Texto na tela, música e legenda (ficam com o Mushi).

## Formato do roteiro

```markdown
**Cena 1 (0-3s): Gancho**
Texto na tela: 3 erros que travam sua obra
Fala: "Você está perdendo dinheiro na sua obra e nem percebeu."

**Cena 2 (3-10s): Problema**
Visual: apontar para a planilha
Fala: "O primeiro erro é não anotar o que gasta."
```

- `**Fala:**`, `- Fala:` e `Fala (tom calmo):` também funcionam. Aspas e marcações do Markdown são removidas.
- Se a fala continuar na linha seguinte, sem linha em branco no meio, ela entra na mesma cena.
- Outros rótulos (`Visual:`, `Ação:`...) são ignorados.

## Testar no celular

A câmera só funciona em endereço **HTTPS** (ou `localhost`). Abrir o `index.html` direto do aparelho não serve.

**GitHub Pages:** no repositório, em *Settings > Pages*, escolha *Deploy from a branch*, a branch com este código e a pasta `/ (root)`. Depois de um ou dois minutos o app abre em `https://jonesmedeiros.github.io/Eventos/teleprompter/`.

**Cabo USB, sem publicar:** com a depuração USB ativada no Android, rode `python3 -m http.server 8000` dentro de `teleprompter/`, abra `chrome://inspect/#devices` no Chrome do computador, configure *Port forwarding* `8000 → localhost:8000` e abra `http://localhost:8000` no celular.

Opcional: no menu do Chrome, *Adicionar à tela inicial* instala o app, que passa a abrir sem internet.

### Roteiro de teste

1. Cole o exemplo acima em **Roteiro** e confira se aparecem 2 cenas.
2. Toque em **Gravar** e permita câmera e microfone.
3. Antes de gravar, toque no texto: ele rola (ensaio). Toque de novo para pausar; arraste para voltar.
4. Grave uma tomada de cada cena, mudando a velocidade durante a gravação.
5. Em **Tomadas**, corte o início e o fim de uma, troque a ordem e apague outra.
6. Toque em **Juntar e exportar**, veja a prévia e compartilhe.
7. Confira no vídeo: vertical, sem o texto do teleprompter, som sincronizado com a boca.
8. Feche o Chrome e abra de novo: roteiro e tomadas devem continuar lá.

## Como funciona

HTML, CSS e JavaScript puros, sem etapa de build e sem servidor: nada sai do aparelho.

| Arquivo | Papel |
|---|---|
| `js/roteiro.js` | Transforma o texto em cenas |
| `js/gravar.js` | Câmera, rolagem do texto e MediaRecorder |
| `js/tomadas.js` | Lista, corte, ordem e tela de exportação |
| `js/exportar.js` | Junta as tomadas com WebCodecs |
| `js/banco.js` | Tomadas no IndexedDB, roteiro e ajustes no localStorage |
| `lib/` | [Mediabunny](https://mediabunny.dev) 1.66.8 (MPL-2.0) e seu codificador AAC (FFmpeg, LGPL), incluídos para funcionar offline |

- **O texto não entra no vídeo** porque se grava o sinal da câmera, não a tela.
- **O quadro mostrado é o que será gravado.** Celulares costumam ser mais compridos que 9:16; a sobra embaixo fica para os botões.
- **Câmera frontal:** a prévia é espelhada, como num espelho; o vídeo gravado não é.
- **Formato:** cada tomada usa MP4 se o MediaRecorder suportar, senão WebM. O arquivo final é MP4 (H.264 + AAC) sempre que o aparelho codificar H.264, mesmo com tomadas em WebM; senão sai em WebM, com aviso.
- **Tamanho:** o Chrome limita o compartilhamento de arquivos (cerca de 50 MB). A taxa de bits se ajusta para caber quando possível; em vídeos longos, use **Baixar** e envie pela galeria.

## Testes

```bash
node --test testes/roteiro.test.mjs   # leitura do roteiro
node testes/navegador.mjs             # fluxo completo no Chromium com câmera falsa (requer Playwright)
```
