#!/usr/bin/env bash
# ════════════════════════════════════════════════════════════════════════════════
# Radar v2 — commit + push de lo que dejó una corrida de comunicados-descarga / comunicados-extraer, sin perder trabajo por una carrera.
#
#   bash tools/radar-job/subir-cambios.sh "<mensaje>"        (los archivos ya están en el índice: git add …)
#
# Camino normal: commit, fetch, rebase sobre origin y push. Si el rebase se frena por un conflicto (típico: add/add en kpis-<T>.json cuando
# otro proceso creó el mismo archivo en paralelo), NO se reintenta lo mismo: se vuelve a partir de origin y se le suman los cambios de esta
# corrida con tools/radar-job/fusionar-datos.js (kpis por trimestre, estado.json por unión); el resto de lo que tocó la corrida (las fuentes
# descargadas, que son archivos nuevos) se restaura tal cual. Hasta 5 intentos; si no se puede subir, falla en rojo.
# ════════════════════════════════════════════════════════════════════════════════
set -u
msg="${1:?falta el mensaje del commit}"
ref="${GITHUB_REF_NAME:-main}"

if git diff --cached --quiet; then echo "Sin cambios."; exit 0; fi
git commit -q -m "$msg"

for i in 1 2 3 4 5; do
  if ! git fetch -q origin "$ref"; then echo "fetch falló ($i/5)"; sleep 5; continue; fi
  if git rebase "origin/$ref" >/dev/null 2>&1; then
    git push -q origin "HEAD:$ref" && exit 0
    echo "push rechazado ($i/5)"; sleep 5; continue
  fi
  git rebase --abort 2>/dev/null || true
  echo "::warning title=subir-cambios::conflicto al rebasar sobre origin/$ref: se fusionan los cambios de esta corrida (intento $i/5)"
  mio=$(git rev-parse HEAD); base=$(git rev-parse HEAD~1)
  mapfile -t archivos < <(git diff --name-only "$base" "$mio")
  git reset -q --hard "origin/$ref"
  node tools/radar-job/fusionar-datos.js --base "$base" --mio "$mio" --datos . || { echo "::error::falló la fusión"; exit 1; }
  for f in "${archivos[@]}"; do
    case "$f" in kpis-*.json|comunicados/estado.json) ;; *) git checkout "$mio" -- "$f" 2>/dev/null || git rm -q --cached --ignore-unmatch -- "$f" ;; esac
  done
  git add -A -- "${archivos[@]}"
  if git diff --cached --quiet; then echo "Nada que sumar tras la fusión."; exit 0; fi
  git commit -q -m "$msg"
  git push -q origin "HEAD:$ref" && exit 0
  echo "push rechazado tras fusionar ($i/5)"; sleep 5
done
echo "::error::No se pudo hacer push"; exit 1
