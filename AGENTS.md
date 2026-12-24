# Centro de Mando — instrucciones para cualquier IA o persona

Valen para cualquier herramienta (Antigravity, Kimi Code, Claude Code, OpenCode, Cline…). Son suficientes por sí solas.
`CLAUDE.md` tiene detalle extra (sobre todo de diseño); ignorá de ahí lo que dependa de funciones de Claude, y si describe
el sync distinto de lo que dice este archivo o el código, mandan este archivo y el código.

**Respondé siempre en español, corto y sin jerga.** El dueño decide; vos explicás qué vas a tocar y qué riesgo tiene.

## Qué es
App personal (PWA) en HTML/CSS/JS puro, sin bundler ni framework. Datos en Firebase Firestore (colección `appdata`,
documento `lifedash_v2`) con copia en `localStorage`. Gráficos con Chart.js, arrastrar con SortableJS.
Hosting en GitHub Pages: **cada push a `main` publica**. El repositorio es **público**.

## Privacidad (antes de abrir nada)
- No leer ni copiar `.foreman/scratch/`, ni carpetas `scratchpad` o `diag`: pueden tener datos reales.
- Nada de datos personales, montos, correos, claves ni tokens en código, pruebas, commits o documentos. Las pruebas usan datos inventados.
- No pedir ni usar las credenciales del dueño, ni entrar a su base de datos real.

## Archivos (no unirlos)
- `index.html`: solo markup; carga todo por `<link>` / `<script src>`. `styles.css`: CSS global.
- `app.js`: núcleo (estado `S`, `loadState`/`saveState`, sync, utilidades, arranque).
- Secciones en archivos propios (`rutinas.js`, `habitos.js`, `finanzas.js`, `recordatorios.js`, `objetivos.js`, …). Se cargan
  después de `app.js` y antes de `gamemode.js` / `jarvis-*.js`. **No cambiar ese orden.**
- Los scripts son clásicos (no módulos): las funciones top-level son globales y compartidas.
- `deadlines.js`: fuente única de todo lo que tiene fecha y de cuándo avisa. Es puro (sin DOM): también lo usa `push-reminders.js` en Node.
- `anual.js`: archivo por año (los años viejos se guardan en documentos aparte). `archivo.js`: otros archivados.
- `historial-versiones.js`: pantalla «Historial y restaurar». `sync-diagnostico.js`: «Diagnóstico de sincronización».
- `sw.js`: service worker, caché primero.
- `cf-worker/`: Worker de Cloudflare aparte, con su propio despliegue (ver su README). `.github/workflows/`: pruebas, chequeo de caché y avisos.

`app.js` y `styles.css` son enormes: no leerlos enteros. Buscar el símbolo y leer solo esa zona. Editar solo lo necesario.

## Sync y datos (un error acá borra datos reales)

**Regla central: la copia local (`lifedash_v2`) y su ancestro (`_lastSyncedStateStr`) se guardan siempre juntos.
Lo que falta en una copia vieja NO es un borrado.**

El ancestro es «lo último que este equipo sabe que coincidía con la nube». Al combinar, lo que está en el ancestro y no en la
copia local se toma como borrado a propósito. Si el ancestro avanza y la copia local no, se borran datos buenos y reviven viejos.

- El ancestro solo se escribe (`_lsBase`) en el mismo paso en que la copia local quedó guardada. Si `_lsGuardar` falla, no se mueve.
- Sin ancestro confiable solo se suma (rescate); nunca se deduce un borrado.
- Antes de tocar `loadState`, `saveState`, `_fbSave`, `_fbDoSave`, `_applyRemoteState`, `_merge3`/`_mergeStates`, `_fbSaveInProgress`
  o `onSnapshot`: **diagnóstico primero**. Agregar visibilidad (evento con `_syncEv`, toast o panel) y confirmar qué camino toma el código.
- **Un cambio a la vez.** Primero una prueba que falla y reproduce el problema; después el arreglo que la pone en verde.
  Ejemplo: `tests/sync-ancestro-sin-guardar.spec.js` (hace recargas reales). No encadenar arreglos sin validar el anterior.
- No reemplazar el sistema de sync ni quitar redes de seguridad (copias, frenos por achique, marcas de pendiente, caja negra).
- No subir `CM_CORTE` ni tocar `firestore.rules` / `storage.rules` sin pedido explícito: un equipo con la app vieja deja de poder guardar.
- Antes de publicar algo de sync: probar una recarga real y pedir una revisión en una sesión nueva. Avisar al dueño para que nadie
  esté editando en sus equipos al publicar.
- Riesgos conocidos: `.foreman/auditoria-sync-2026-12-23.md`, si está. Verificar en el código qué ya se arregló (`git log`).

Copias que hace la app sola: versiones recientes (`snap_*`: las últimas 30 más una por hora de las últimas 72 h) y una diaria (`bak_*`, unos 14 días).

## Bugs
- Entender la causa con evidencia (consola, prueba, registro) antes de arreglar. Nada a ciegas.
- `fixes.json` registra bugs resueltos: cada `marker` debe seguir en su `file`. Si un bug «vuelve», revisar eso primero.
- Al arreglar uno no trivial, agregar su entrada en el mismo commit (`{id, fecha, desc, file, marker}`).

## Diseño
Seguir el estilo que ya existe (tecnológico: brillo, esquinas HUD, animaciones apagables con `prefers-reduced-motion`). No simplificarlo.
Tipografía de la app (Geist), sin monoespaciadas ni MAYÚSCULAS espaciadas. Casillas chicas y a la derecha. No cambiar lo que no se pidió.
Mirar el resultado a 390 px (iPhone) y 1280 px.

## Al cambiar cualquier .js o .css (obligatorio, o no llega a los equipos)
1. Subir el número de `const CACHE = 'cdm-shell-vNNN'` en `sw.js` (GitHub lo controla en `cache-check.yml`).
2. Si ese archivo se pide con `?v=N` en `index.html`, subir su número. Ver: `grep -n "?v=" index.html`.
3. Archivo nuevo: agregarlo a `index.html` y a la lista `SHELL` de `sw.js`.

## Pruebas (Playwright; levanta `tests/server.js` en el puerto 4173)
Primera vez en una carpeta nueva: `npm ci` y `npx playwright install chromium`.
- Siempre: `npm run test:humo`.
- Además, lo del área tocada: `npm run test:area -- finanzas habit` (filtra por nombre de archivo).
- Un archivo: `npx playwright test tests/<archivo>.spec.js`.
- `npm test` es la suite completa: son miles de pruebas y tarda horas. Solo antes de una publicación grande (GitHub la corre repartida).
- Una sola tanda a la vez (en paralelo dan fallas falsas). Si algo falla, no publicar.
- En pruebas de animaciones o tiempos, esperar el estado final (`expect.poll`, `toHaveText`), no `waitForTimeout`.

Si tocaste dinero, datos, sync, cálculos, fechas o avisos: además, abrir una sesión nueva de la IA, darle solo el pedido y el
diff, y pedirle que intente romperlo ejecutándolo.

## Publicar
```
git status
git add <archivos que tocaste>     # nunca git add -A ni git add .
git commit -m "tipo: descripción"  # fix:, feat:, chore:, style:
git fetch && git log origin/main..HEAD --oneline   # que no salga nada ajeno o sin probar
git push origin main
```
Varios cambios seguidos: un commit por cambio y un solo push al final. Nunca `--force` ni `--no-verify`.
Publicar apenas el cambio esté probado. Si el dueño pidió no publicar, respetarlo.

**Un push sin errores no significa publicado.** Mirar `gh run list --limit 5` (o la pestaña Actions):
- «pages build and deployment» debe terminar en `success`; si falla, `gh run rerun <id>` y volver a mirar.
- Revisar también «Tests» y «Cache Version Check».

Para deshacer algo publicado: `git revert <commit>` (subiendo `CACHE` otra vez) y push. Ojo: revertir código no recupera datos.

## Prohibido sin pedido explícito
Frameworks, bundlers o dependencias nuevas; borrar datos o copias; tocar reglas de Firebase; gastar dinero.
