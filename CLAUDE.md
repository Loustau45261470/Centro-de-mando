# Centro de Mando — Instrucciones del proyecto

## Vara estética (REGLA DURA — acordada 2026-12-09)
Problema recurrente: primera maqueta excelente y después propuestas o implementaciones de nivel mucho menor (recoloreos apagados, piezas planas, implementación más pobre que la maqueta). Esta regla lo impide. Aplica a TODA propuesta, maqueta, iteración e implementación con superficie visible.

1. **La vara es la MEJOR pieza ya aprobada, no la pieza que se está tocando.** Hoy: la dona holográfica de Cartera (`holo-anillos.js`, `dona-holograma.js`), Mis tenencias (`tenencias-graficos.js`), el trazo de Patrimonio (`patrimonio-trazo.js`). Todo ticket de diseño o implementación visual cita al menos una de esas piezas como referencia y la abre antes de diseñar.
2. **Nada plano.** Cada bloque visible lleva: esquinas/borde HUD con luz, halo o glow, y al menos un movimiento propio (count-up, trazo que se dibuja, partículas, barrido, latido, shimmer), apagado con `prefers-reduced-motion`. Un bloque de datos nunca es solo números en cajas: lleva su micro-visual (anillo, sparkline, barras LED, medidor). Si una pieza se puede describir como «cajas con texto» o «cintas planas», no pasa.
2b. **Tipografía seria (2026-12-15, decisión de Tobías).** Lo que hacía ver «infantil / de juego» era SOLO la tipografía. Se conserva todo lo demás (glow, esquinas HUD, LED, animaciones).
   - Letra: solo la de la app (Geist, `--mono: var(--sans)`), con los números en `tabular-nums`. Nada de JetBrains Mono ni de otra monoespaciada.
   - Etiquetas: sin MAYÚSCULAS con letter-spacing ancho. Van en minúscula normal, o en versalitas chicas con letter-spacing de .04em como máximo.
   - Una prueba «seria» que además sacó LED, HUD y luz quedó «mucho peor» (rechazada): no recortar efectos en nombre de lo serio.
3. **Iterar nunca baja el nivel.** Cambio de paleta, recorte de alcance o ajuste pedido: la versión nueva se compara lado a lado contra la versión aprobada anterior y debe tener igual o más luz, profundidad y movimiento. Quitar un color o una pieza se compensa, nunca se resta vida.
4. **Gate del LEAD antes de mostrar nada a Tobías:** mirar las capturas (1280 y 390) lado a lado con la vara del punto 1 y la versión aprobada anterior, y pasar este checklist: ¿glow/halos? ¿esquinas HUD? ¿motion en cada bloque? ¿micro-visual en cada dato? ¿se ve igual o más tecnológica que la vara? Un solo «no» → se devuelve al diseñador y no se muestra. Mostrar al menos una captura a mitad de animación.
5. **Seat de diseño = opus** con la skill `design-master`. Nunca maquetas de un agente sonnet sin dirección de diseño.
6. **Implementación = fidelidad.** El ticket de implementación incluye la ruta de la maqueta aprobada; el worker entrega capturas lado a lado maqueta vs app; el `verificador` compara FIDELIDAD (luz, motion, jerarquía) además de comportamiento y da FAIL si la app se ve más pobre que la maqueta.
7. **Ante la duda, dos variantes de la pieza dudosa** dentro de la misma maqueta (conmutador) para que Tobías elija, en vez de una sola apuesta.

## Estructura de archivos (ya NO es un solo archivo; no volver a unirlos)
- `index.html` solo markup · `styles.css` todo el CSS general · `app.js` núcleo (estado `S`, `loadState`/`saveState`, sync, utils de UI, modales, boot).
- Secciones: `rutinas.js`, `habitos.js`, `abogacia.js`, `workspace.js`, `finanzas.js`, `recordatorios.js`, `objetivos.js` y otros. Se cargan justo después de `app.js` y ANTES de `gamemode.js`/`jarvis-*.js`: **no cambiar ese orden** (scripts clásicos, scope global compartido; `_initApp()` corre post-login).
- `deadlines.js` es la fuente ÚNICA de todo lo que tiene fecha y de sus avisos; es puro (sin DOM ni `S`): lo usan el navegador y el cron `push-reminders.js`. Entidad nueva con fecha → se registra acá, no duplicar la lógica en la sección.
- `jarvis-*.js` módulos de JARVIS. `sw.js` service worker (lista `SHELL`). `cf-worker/` Worker aparte para el push de Pomodoro/descanso, con deploy propio (`cf-worker/README.md`).

## Regla obligatoria: push automático
Después de CADA cambio en el código, sin excepción y sin que el usuario lo pida:
1. `git add <archivos modificados>`
2. `git commit -m "descripción breve del cambio"`
3. `git push origin main`

Dispara el deploy en GitHub Pages. No preguntar ni esperar confirmación.
- Si tocaste un `.js` o `.css`: **bumpear `const CACHE` en `sw.js`** (cache-first) y commitearlo.
- **Y bumpear el `?v=` de ese archivo en `index.html`** (`grep -n '?v=' index.html` antes de commitear): sin eso ningún navegador vuelve a bajarlo (pasó el 2026-08-12: HTML nuevo + CSS viejo).

**Verificación obligatoria post-push:** el push exitoso NO significa sitio actualizado.
1. `gh run list --limit 3` → run "pages build and deployment".
2. Esperar (`gh run view <id> --json status,conclusion`) y confirmar `conclusion: success`.
3. Si falla, `gh run rerun <id>` y volver a verificar antes de avisar.
Nunca dar el cambio por "desplegado" solo porque el `git push` no dio error.

## Repositorio, hosting, stack y datos
https://github.com/Loustau45261470/Centro-de-mando.git · rama `main` (público) · GitHub Pages: https://loustau45261470.github.io/Centro-de-mando/
HTML/CSS/JS puro sin bundler; Firestore, Chart.js, SortableJS. Los datos del usuario viven en Firestore (`appdata/lifedash_v2`), no en el repo ni en Pages.

## Lectura de archivos grandes y prueba
`app.js` y `styles.css`: nunca enteros; `Grep` y después `Read` con `offset`+`limit`. Testear el comportamiento antes de dar una tarea por terminada.

## Velocidad: verificación proporcional (acordado 2026-12-02)
Regla general en el CLAUDE.md global («Verificación proporcional»). En este proyecto:
- **Pruebas básicas:** `npm run test:humo` (smoke, navigation, persistence, regressions, responsive, sync-arranque-sin-cambios). Siempre, en todo cambio.
- **Regresión del área:** solo los specs del área tocada (ej. `finanzas*`, `habit*`, `motion*`), solo en escritorio: `npm run test:area -- finanzas habit` (filtra por nombre de archivo; los specs que miden 390 px fijan su propio viewport). La suite completa (`npm test`), una vez antes de cada publicación grande.
- **Sin verificador aparte:** CSS, diseño, textos, reacomodos visuales → los hago inline con su test + pruebas básicas + captura a 390 y 1280.
- **Con verificador (20 min máx.):** plata (finanzas.js, tarjetas-motor.js, cuotas.js, reparto-gastos.js), datos/sync (app.js núcleo, `_fbSave`, `loadState`), cálculos, deadlines.js, recordatorios/push.
- **Workers:** tope de 45 min; un ticket chico por mejora.
- **Una sola tanda de Playwright a la vez** (cada agente con su puerto, pero no en simultáneo).
- **Pruebas de animación/tiempos:** deben esperar el valor/estado final (`expect.poll`, `toHaveText` con espera), nunca medir en un instante fijo con `waitForTimeout`.

## Regla crítica: bugs de sync/datos — DIAGNÓSTICO PRIMERO

El sistema de sync (Firestore ↔ localStorage ↔ múltiples dispositivos) es complejo. Ante cualquier problema de sincronización o pérdida de datos:

1. **No tocar `_fbSave`, `_applyRemoteState`, `loadState` ni ninguna lógica de sync sin primero agregar visibilidad** (panel de diagnóstico en UI, toasts con info de estado, etc.) y confirmar qué path está tomando el código.
2. **Un cambio a la vez.** Commitear y esperar confirmación del usuario de que el comportamiento cambió antes de hacer el siguiente cambio de lógica.
3. **No encadenar fixes.** Si el primer fix no resolvió el problema, volver al paso 1 (más diagnóstico), no proponer otro fix distinto.
4. **No reemplazar sistemas enteros** (ej: "cambio todo el sistema de sync") sin entender qué parte puntual falla. Siempre fix quirúrgico.

### Arquitectura de sync actual (no cambiar sin entender esto)
- `loadState()`: lee del servidor. Si falla, o si solo hay caché de Firestore, usa la copia local y la sesión queda sin confirmar (`_lastSyncedSavedAt = null`). Si hay cambios pendientes (`_pendingCloudSave`) los combina con la nube. El ancestro (último estado sincronizado) va siempre junto con la copia local.
- `saveState()`: guarda local + `_fbSave()` (espera 2 s) → `_fbDoSave()`.
- `_fbDoSave()`: **nunca escribe directo.** Primero relee la nube (al cerrar la app, de la caché). Sin lectura fresca no escribe: queda pendiente. Si la nube difiere del ancestro, merge de 3 vías; sin sesión confirmada, merge con el ancestro local o rescate. Escribe solo por transacción condicionada al `_savedAt` leído; si cambió, recalcula (hasta 3 veces). Sin cambios propios no reescribe.
- `forzarGuardado()` y restaurar saltean los controles de tamaño y merge, pero igual exigen lectura fresca y transacción.
- `_fbSaveInProgress`: bloquea `onSnapshot` y `_syncOnFocus` con un write en vuelo. **No eliminar.**
- `onSnapshot`: no aplica con guardado esperando o en vuelo, ni ecos propios, ni versiones viejas; con pendientes, guarda (y combina).
- **Ancestro:** la copia local (`lifedash_v2`) y su ancestro (`_lastSyncedStateStr`) se guardan siempre juntos; `_syncMeta` = `{w, sa}` dice de qué versión es. El ancestro en memoria nunca comparte objetos con `S`. Lo que falta en una copia vieja NO es un borrado.
- **Caché:** lo que llega con `fromCache` nunca reemplaza una versión conocida; se confirma con el servidor (`_syncOnFocus`, `_reconfirmar`). Un aviso en vivo del servidor se aplica directo aunque el reloj del otro equipo atrase.
- **Red de bajas (`red-bajas.js`):** si desaparece algo de plata o cursada sin estar en `_bajasManuales` (30 días), se repone y avisa. No cubre hábitos, notas ni tareas. Todo borrado real guarda en el mismo paso (`saveState()`). No quitar esta red, `bloqueado-achique` ni `_estadoCargado`.
- **Pruebas de sync:** en un worktree no hay `node_modules`: `PORT=4194 node ../../../node_modules/@playwright/test/cli.js test …`. En GitHub: ramas `sync-**` corren el buscador al azar (`sync-azar.yml`, también cada noche 04:20); suite completa con `gh workflow run tests.yml --ref <rama>`. Buscador: `SEM=1,2,3` (semillas), `CIERRE=1`, `MIENTE=0`, `TRAZA=1` (muestra cada paso).
- Respaldos: `snap_<timestamp>` tras cada guardado (los 30 más nuevos + uno por hora de las últimas 72 h; `listarSnaps()`/`restaurarSnap()`) y uno diario `bak_<fecha>` (~14 días). Diagnóstico: `diagSave()`, `diagLoad()`, `diagEvents()`.

## Registro witness de fixes (`fixes.json`)
Registro anti-regresión de bugs resueltos (adaptado del plugin witness de ruflo, sin criptografía). Cada entrada: `{id, fecha, desc, file, marker}` — `marker` es una substring distintiva que debe seguir presente en `file` mientras el fix siga vivo.
- **Al resolver un bug no trivial** (especialmente de sync/datos): agregar su entrada a `fixes.json` en el mismo commit del fix.
- **Antes de diagnosticar un bug "que ya habíamos arreglado"** y en cada verificación post-cambio: `grep` de cada `marker` en su `file`. Marker ausente = el fix probablemente se revirtió — esa es la primera hipótesis a investigar, no un bug nuevo.
- `fixes.json` no es parte del shell de la PWA (no agregarlo a `sw.js`).

## Segundo cerebro (vault Obsidian, fuera de cualquier repo)
`C:\Users\Tobias\Desktop\Claude\Vault\`. Al trabajar con notas: leer primero su `_CLAUDE.md`, `context/perfil.md` y `context/objetivos.md`.
Anotar una idea en `inbox/` → sub-agente `general-purpose` `haiku`; "ordená el inbox" → sub-agente `sonnet`. El modelo principal nunca hace esas dos tareas inline.
