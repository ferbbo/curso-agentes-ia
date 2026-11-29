#!/usr/bin/env bash
# Genera el sitio y lo publica en la rama gh-pages, que es la que sirve GitHub Pages.
# Uso: pnpm publicar
set -euo pipefail
cd "$(dirname "$0")/.."

pnpm build

tmp="$(mktemp -d)"
trap 'git worktree remove --force "$tmp" 2>/dev/null || true' EXIT

if git fetch --quiet origin gh-pages 2>/dev/null; then
  git worktree add --quiet -B gh-pages "$tmp" origin/gh-pages
else
  git worktree add --quiet --detach "$tmp"
  git -C "$tmp" checkout --quiet --orphan gh-pages
  git -C "$tmp" rm -rq --cached . 2>/dev/null || true
fi

find "$tmp" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R docs/. "$tmp"/

git -C "$tmp" add -A
if git -C "$tmp" diff --cached --quiet; then
  echo "El sitio publicado ya está al día."
else
  git -C "$tmp" commit --quiet -m "Publica el sitio ($(git rev-parse --short HEAD))"
  git -C "$tmp" push origin gh-pages
  echo "Publicado. GitHub Pages tarda uno o dos minutos en actualizar."
fi
