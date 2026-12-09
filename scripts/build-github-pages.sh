#!/usr/bin/env bash

set -Eeuo pipefail
umask 077

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

cd "$REPO"

if [ "${NEXT_PUBLIC_DEPLOY_TARGET:-}" != "github-pages" ]; then

  echo "ERRO: exportacao exclusiva para GitHub Pages."

  exit 1

fi

test -d "$REPO/node_modules"

test -d "$REPO/src/app/api"

test -f "$REPO/src/proxy.ts"

DESTINO="${EXCELENCIA_PAGES_OUTPUT_DIR:-$REPO/out}"

DESTINO="$(realpath -m "$DESTINO")"

test ! -e "$DESTINO"

test -d "$(dirname "$DESTINO")"

TEMP="$(mktemp -d \
  "${TMPDIR:-/tmp}/excelencia-pages-XXXXXX")"

limpar() {

  STATUS=$?

  trap - EXIT

  if [ -n "${TEMP:-}" ] &&
     [ -d "$TEMP" ] &&
     [[ "$(basename "$TEMP")" == excelencia-pages-* ]]
  then

    rm -rf -- "$TEMP"

  fi

  exit "$STATUS"

}

trap limpar EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "Preparando exportacao isolada."

mkdir "$TEMP/app"

git ls-files \
  --cached \
  --others \
  --exclude-standard \
  -z |
  sort -zu |
  tar \
    --null \
    --exclude='.env*' \
    --exclude='*/.env*' \
    --exclude='.git' \
    --exclude='.next' \
    --exclude='node_modules' \
    --exclude='out' \
    --exclude='segredos' \
    --exclude='secrets' \
    --exclude='src/app/api' \
    --exclude='src/proxy.ts' \
    -T - \
    -cf - |
  tar -xf - -C "$TEMP/app"

ln -s "$REPO/node_modules" \
  "$TEMP/app/node_modules"

test ! -e "$TEMP/app/src/app/api"

test ! -e "$TEMP/app/src/proxy.ts"

(
  cd "$TEMP/app"

  env -i \
    HOME="$HOME" \
    PATH="$PATH" \
    LANG=C.UTF-8 \
    CI=true \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_DEPLOY_TARGET=github-pages \
    NEXT_PUBLIC_BASE_PATH=/excelencia-5-estrelas-2027 \
    ./node_modules/.bin/next build --webpack
)

echo "Validando resultado da exportacao."

test -s "$TEMP/app/out/index.html"

test -s "$TEMP/app/out/rh0034/index.html"

test -s "$TEMP/app/out/ranking/index.html"

test -s "$TEMP/app/out/importacoes/index.html"

test -s "$TEMP/app/out/usuarios/index.html"

test -s "$TEMP/app/out/visao-geral/index.html"

test ! -e "$TEMP/app/out/api"

if find "$TEMP/app/out" \
  -type f \
  -name '.env*' \
  -print -quit | grep -q .
then

  echo "ERRO: arquivo de ambiente na exportacao."

  exit 1

fi

test ! -e "$DESTINO"

mv "$TEMP/app/out" "$DESTINO"

test -d "$REPO/src/app/api"

test -f "$REPO/src/proxy.ts"

echo "EXPORTACAO DEMONSTRATIVA APROVADA"

echo "Destino: $DESTINO"

echo "Componentes Node preservados."

echo "Nenhuma rota API exportada."
