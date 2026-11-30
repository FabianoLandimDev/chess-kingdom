#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "$0")"
mkdir -p engine
JS="stockfish-19-lite-single.js"
WASM="stockfish-19-lite-single.wasm"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

download_pair_from_github() {
  local base="https://github.com/nmrugg/stockfish.js/releases/download/v19.0.1"
  echo "Tentando os arquivos oficiais da release no GitHub..."
  curl -fL --retry 2 --connect-timeout 20 "$base/$JS" -o "$TMP/$JS"
  curl -fL --retry 2 --connect-timeout 20 "$base/$WASM" -o "$TMP/$WASM"
}

download_pair_from_npm() {
  local tarball="https://registry.npmjs.org/stockfish/-/stockfish-19.0.1.tgz"
  echo "GitHub indisponível; tentando o pacote oficial no npm registry..."
  curl -fL --retry 2 --connect-timeout 20 "$tarball" -o "$TMP/stockfish.tgz"
  tar -xzf "$TMP/stockfish.tgz" -C "$TMP"
  cp "$TMP/package/bin/$JS" "$TMP/$JS"
  cp "$TMP/package/bin/$WASM" "$TMP/$WASM"
}

if ! download_pair_from_github; then
  rm -f "$TMP/$JS" "$TMP/$WASM"
  if ! download_pair_from_npm; then
    echo
    echo "ERRO: não foi possível obter Stockfish nem pelo GitHub nem pelo npm."
    echo "Verifique conexão, proxy/firewall e tente novamente."
    exit 1
  fi
fi

# Validate files before installing them.
if [[ ! -s "$TMP/$JS" || ! -s "$TMP/$WASM" ]]; then
  echo "ERRO: download incompleto; arquivos vazios." >&2
  exit 1
fi
if [[ "$(wc -c < "$TMP/$JS")" -lt 10000 || "$(wc -c < "$TMP/$WASM")" -lt 500000 ]]; then
  echo "ERRO: tamanho inesperado nos arquivos do motor; instalação cancelada." >&2
  exit 1
fi

install -m 0644 "$TMP/$JS" "engine/$JS"
install -m 0644 "$TMP/$WASM" "engine/$WASM"

echo
echo "Stockfish instalado e validado:"
ls -lh "engine/$JS" "engine/$WASM"
file "engine/$JS" "engine/$WASM"
echo
echo "Agora inicie o servidor HTTP e recarregue o Chess Kingdom."
