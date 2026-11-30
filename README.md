# Chess Kingdom — Animated Edition 0.8.4 — Kingdom AI Edition

## Base preservada
Evolução da versão 0.7.1 Responsive & Optimized. Mantém tabuleiro, peças WebP, cenas cinematográficas animadas, efeitos, música procedural, galerias, salvamento local e interface responsiva.

## Novas modalidades
- Jogador vs Jogador: duas pessoas no mesmo dispositivo.
- Jogador vs Máquina: Stockfish joga automaticamente pelo reino adversário.
- Bot vs Bot: dois lados controlados pela IA, com partida automática.
- Escolha do reino da Luz (brancas) ou Reino Sombrio (pretas).
- Cinco níveis: Muito fácil, Fácil, Médio, Difícil e Mestre.
- Desfazer em Jogador vs Máquina remove o último lance da IA e o lance humano anterior, devolvendo a vez ao jogador.

## Motor de xadrez
- Stockfish.js 19.0.1, build lite single-threaded WebAssembly.
- Executado em Web Worker; não bloqueia a interface.
- Carregamento sob demanda ao selecionar um modo com IA.
- A build single-threaded não exige SharedArrayBuffer nem cabeçalhos de cross-origin isolation.
- O worker loader está em `engine/stockfish-worker.js (corrigido na 0.8.1)`. Os binários do motor são obtidos do CDN jsDelivr na primeira utilização (aprox. 1,8 MB).
- A dificuldade usa os parâmetros UCI Skill Level e tempo de busca por lance. Os nomes dos níveis são perfis de dificuldade aproximados, não ratings Elo certificados.

## Requisitos
- Navegador moderno com Web Workers e WebAssembly.
- Conexão com a internet para chess.js (como na versão anterior) e para baixar o Stockfish 19 Lite na primeira partida contra IA.
- Não requer Node.js nem instalação de pacotes Python.

## Executar no Debian/Linux
```bash
cd chess_kingdom_animated_v08
python3 -m http.server 8000
```
Abra `http://127.0.0.1:8000`.

## Licenças
Stockfish.js é distribuído sob GNU GPL v3. Projeto e código-fonte: https://github.com/nmrugg/stockfish.js
chess.js é distribuído sob BSD-2-Clause.

## Correção 0.8.1
Corrigido o endereço do worker Stockfish: a primeira tentativa usa o caminho de pacote sem `/bin/`, com fallback para unpkg e para a estrutura `/bin/`. O arquivo WASM correspondente é resolvido relativamente à mesma base do JS.

## Correção 0.8.2 — motor local
O motor não é mais importado por um wrapper remoto. Agora o navegador inicia `engine/stockfish-19-lite-single.js` como Web Worker same-origin, e o arquivo WASM correspondente fica no mesmo diretório. Isso evita resolução de URL remota/`file:///` pelo loader WASM.

### Preparar o motor (uma vez)
Na pasta extraída:
```bash
chmod +x preparar_stockfish.sh
./preparar_stockfish.sh
```
O script baixa os dois arquivos oficiais do pacote Stockfish.js 19.0.1 para `engine/`. Depois, inicie o servidor HTTP normalmente. Não use `file://`.

## Correção 0.8.3 — download do motor
O script `preparar_stockfish.sh` agora tenta obter os dois arquivos oficiais diretamente da release GitHub `v19.0.1`. Se a hospedagem de assets do GitHub falhar, usa o tarball oficial `stockfish-19.0.1.tgz` do npm registry e extrai os arquivos de `package/bin/`. O script valida tamanhos antes de instalar e não depende do jsDelivr.

## Correção 0.8.4 — estado da busca UCI
Corrigido o estado `engineSearchActive`: agora é ativado imediatamente antes do comando `go` e limpo em cancelamentos/erros. Antes, `bestmove` era ignorado pelo handler mesmo quando o motor podia ter calculado uma jogada.

Adicionado `engine-test.html`, diagnóstico isolado do Stockfish. Com os arquivos em `engine/` e o servidor ativo, abra `http://127.0.0.1:8000/engine-test.html`. O teste deve mostrar `bestmove ...` após `uci`, `isready` e `go depth 8`.
