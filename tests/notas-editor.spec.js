// Editor visible de notas (notas-editor.js): variante B de la maqueta. Teclado y mouse reales; textos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const path = require('path');

const HOJA = '#notas-overlay .ne-hoja';
const MARCA = '— Versión del otro equipo —';
const DEMO = `# Contratos: elementos esenciales
Sin estos tres **no hay contrato**: *consentimiento*, __objeto__ y causa; la ley la {ambar:exige}.
!idea Preguntarse siempre {celeste:quién consiente}.
## Cuadro comparativo
| Contrato | Forma | Se perfecciona |
| Donación | Escritura pública | Con la aceptación |
| Mutuo | Libre | Con la entrega |
>> Consentimiento
  Oferta dirigida a persona determinada.
  >> Vicios del consentimiento
    Error, dolo y violencia.
::: columnas
### A favor
- Agiliza el tráfico
+++
### En contra
- {rojo:Riesgo} en bienes registrables
:::
!alerta {lectura:«El contrato es ley para las partes»}.
---
### Para repasar
[x] Leer el capítulo
[ ] Hacer el cuadro de vicios`;

const valor = (page, id = 'nt-f-texto') => page.evaluate((id) => document.getElementById(id).value, id);
const vale = (page, v, id) => expect.poll(() => valor(page, id)).toBe(v);
async function nueva(page) {
  await page.evaluate(() => { notasOpen(); notasOpenCat('ideas'); notasNew('ideas'); });
  await page.locator(HOJA).click();
}
async function editar(page, texto, mas) {
  await page.evaluate(([t, mas]) => {
    S.notas = [{ id: 'i1', categoria: 'ideas', titulo: 'Idea', tag: '', fecha: '2026-12-01', texto: t, ...mas }];
    notasOpen(); notasOpenCat('ideas'); notasEdit('i1');
  }, [texto, mas || {}]);
}
const guardar = (page) => page.locator('#notas-overlay .nt-form-acts .nt-add').click();
const guardado = (page) => page.evaluate(() => S.notas[0].texto);
const tipear = (page, t) => page.keyboard.type(t);
const tecla = (page, ...ks) => ks.reduce((p, k) => p.then(() => page.keyboard.press(k)), Promise.resolve());
async function elegir(page, n) { for (let i = 0; i < n; i++) await page.keyboard.press('Shift+ArrowLeft'); }
async function menu(page, nombre) {
  await tipear(page, '/' + nombre);
  await expect(page.locator('.ne-slash.on .ne-it').first()).toBeVisible();
  await page.keyboard.press('Enter');
}

test('abrir y guardar sin tocar deja el texto byte a byte igual', async ({ cmPage: page, consoleErrors }) => {
  const t = DEMO + '\n\n* otra viñeta  \n  - sangrada\n3. tres\n> cita\n>sin espacio';
  await editar(page, t);
  await expect(page.locator(HOJA)).toBeVisible();
  await expect(page.locator('#nt-f-texto')).toBeHidden();
  await page.locator(HOJA).click();
  await tecla(page, 'ArrowDown', 'ArrowRight', 'Home', 'End', 'Shift+ArrowRight');
  expect(await valor(page)).toBe(t);
  await guardar(page);
  expect(await guardado(page)).toBe(t);
  expect(consoleErrors).toEqual([]);
});

test('páginas de estudio: se monta, escribe y guarda', async ({ cmPage: page }) => {
  await page.evaluate(() => {
    S.estudioMaterias = [{ id: 'm1', nombre: 'Materia de ejemplo', anio: '2026' }];
    S.estudioPaginas = [{ id: 'g1', materiaId: 'm1', titulo: 'Clase 1', fecha: '2026-12-01', texto: 'uno' }];
    notasOpen(); estudioOpenHome(); estudioOpenMateria('m1'); estudioEditPage('g1');
  });
  await page.locator(HOJA + ' p').click();
  await tecla(page, 'End', 'Enter');
  await tipear(page, 'dos');
  await vale(page, 'uno\ndos', 'es-f-texto');
  await page.locator('#notas-overlay .nt-form-acts .nt-add').click();
  expect(await page.evaluate(() => S.estudioPaginas[0].texto)).toBe('uno\ndos');
});

test('formato con teclado: Ctrl+B, Ctrl+I, Ctrl+U', async ({ cmPage: page }) => {
  await nueva(page);
  await tipear(page, 'uno dos tres');
  await elegir(page, 4); await tecla(page, 'Control+b');
  await vale(page, 'uno dos **tres**');
  await tecla(page, 'Home'); await elegir(page, 0);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await tecla(page, 'Control+i');
  await vale(page, '*uno* dos **tres**');
  await tecla(page, 'Home', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await tecla(page, 'Control+u');
  await vale(page, '*uno* __dos__ **tres**');
});

test('barra al seleccionar, con mouse: negrita, color, letra y estilo', async ({ cmPage: page }) => {
  await nueva(page);
  await tipear(page, 'palabra suelta');
  await elegir(page, 6);
  const bub = page.locator('.ne-bub.on');
  await expect(bub).toBeVisible();
  await bub.locator('[data-ne-cmd="bold"]').click();
  await vale(page, 'palabra **suelta**');
  await expect(bub.locator('[data-ne-cmd="bold"]')).toHaveAttribute('aria-pressed', 'true');
  await bub.locator('[data-ne-pop="color"]').click();
  await page.locator('.ne-pop.on [data-ne-col="ambar"]').click();
  await expect.poll(() => valor(page)).toMatch(/^palabra (\{ambar:\*\*suelta\*\*\}|\*\*\{ambar:suelta\}\*\*)$/);
  await bub.locator('[data-ne-pop="color"]').click();
  await page.locator('.ne-pop.on [data-ne-col=""]').click();
  await vale(page, 'palabra **suelta**');
  await bub.locator('[data-ne-pop="letra"]').click();
  await page.locator('.ne-pop.on [data-ne-font="lectura"]').click();
  await expect.poll(() => valor(page)).toMatch(/^palabra (\{lectura:\*\*suelta\*\*\}|\*\*\{lectura:suelta\}\*\*)$/);
  await bub.locator('[data-ne-pop="estilo"]').click();
  await page.locator('.ne-pop.on [data-ne-blk="h2"]').click();
  await expect.poll(() => valor(page)).toMatch(/^## palabra /);
});

test('Safari (iPhone) avisa con beforeinput antes de cumplir execCommand: el formato propio no se frena', async ({ cmPage: page }) => {
  await page.evaluate(() => {   // Chrome no lo hace: se imita
    const real = document.execCommand.bind(document), tipo = { bold: 'formatBold', italic: 'formatItalic', underline: 'formatUnderline', foreColor: 'formatFontColor', fontName: 'formatFontName' };
    document.execCommand = (c, ...r) => !tipo[c] || document.querySelector('.ne-hoja').dispatchEvent(new InputEvent('beforeinput', { inputType: tipo[c], bubbles: true, cancelable: true })) ? real(c, ...r) : true;
  });
  await nueva(page);
  await tipear(page, 'palabra suelta');
  await elegir(page, 6);
  const bub = page.locator('.ne-bub.on');
  await bub.locator('[data-ne-cmd="bold"]').click();
  await vale(page, 'palabra **suelta**');
  await bub.locator('[data-ne-pop="color"]').click();
  await page.locator('.ne-pop.on [data-ne-col="ambar"]').click();
  await expect.poll(() => valor(page)).toContain('{ambar:');
});

test('tras insertar un título o una cita no quedan textos vacíos sueltos (Safari escribía afuera)', async ({ cmPage: page }) => {
  await nueva(page);
  for (const [nombre, caja, texto] of [['tit', 'h1', '# T'], ['cita', 'blockquote > div', '> T']]) {
    await page.evaluate(() => { const h = document.querySelector('.ne-hoja'); h.innerHTML = '<p><br></p>'; h.focus(); getSelection().collapse(h.firstChild, 0); });
    await menu(page, nombre);
    expect(await page.evaluate((c) => { const x = document.querySelector('.ne-hoja ' + c); return [x.contains(getSelection().anchorNode), [...x.childNodes].filter((n) => n.nodeType === 3 && !n.nodeValue).length]; }, caja)).toEqual([true, 0]);
    await tipear(page, 'T');
    await vale(page, texto);
  }
});

test('el color se ve también adentro de una negrita', async ({ cmPage: page }) => {
  await editar(page, 'x {ambar:**uno**} y **a {ambar:dos} b**');
  expect(await page.evaluate(() => [...document.querySelectorAll('.ne-hoja font')].map((f) => getComputedStyle(f.firstElementChild || f).color))).toEqual(['rgb(251, 191, 36)', 'rgb(251, 191, 36)']);
});

test.describe('toque', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('con el dedo: los botones de la barra y el «+» andan y no se pierde la selección', async ({ cmPage: page }) => {
    await nueva(page);
    await tipear(page, 'palabra suelta');
    await elegir(page, 6);
    const bub = page.locator('.ne-bub.on'), elegido = () => page.evaluate(() => getSelection().toString());
    expect(await page.evaluate(() => { const e = new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, cancelable: true }); document.querySelector('.ne-bub [data-ne-cmd="bold"]').dispatchEvent(e); return e.defaultPrevented; })).toBe(false);
    await bub.locator('[data-ne-cmd="bold"]').tap();
    await vale(page, 'palabra **suelta**');
    await expect(bub.locator('[data-ne-cmd="bold"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await elegido()).toBe('suelta');
    await bub.locator('[data-ne-pop="color"]').tap();
    await page.locator('.ne-pop.on [data-ne-col="ambar"]').tap();
    await expect.poll(() => valor(page)).toContain('{ambar:');
    expect(await elegido()).toBe('suelta');
    await tecla(page, 'ArrowRight');
    await page.locator('.ne-fab.on').tap();
    await page.locator('.ne-slash.on .ne-it').first().tap();
    await expect(page.locator('.ne-slash.on')).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement === document.querySelector('.ne-hoja'))).toBe(true);
  });
});

test('formatos que la sintaxis no puede guardar juntos: se avisa y no se aplica', async ({ cmPage: page }) => {
  await editar(page, '**uno dos tres**');
  await page.locator(HOJA + ' p').click();
  await tecla(page, 'Home', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await tecla(page, 'Control+i');
  await expect(page.locator('#notas-overlay .ne-aviso')).toBeVisible();
  expect(await valor(page)).toBe('**uno dos tres**');
});

test('marcas escritas a mano en otro renglón no bloquean el formato; los renglones vacíos no se pierden', async ({ cmPage: page }) => {
  await nueva(page);
  await tipear(page, 'cuenta 2*3*4'); await tecla(page, 'Enter'); await tipear(page, 'hola');
  await elegir(page, 4); await tecla(page, 'Control+b');
  await vale(page, 'cuenta 2*3*4\n**hola**');
  await page.locator('#notas-overlay .nt-x').click();
  await editar(page, '\n\n\nx');   // el navegador descarta el primer salto de un textarea
  await page.locator(HOJA + ' p').nth(2).click(); await tecla(page, 'End', 'Backspace');
  await vale(page, '\n\n');
});

const BLOQUES = [
  ['Título 1', ['T'], '# T'], ['Título 2', ['T'], '## T'], ['Título 3', ['T'], '### T'],
  ['Lista numerada', ['a', 'Enter', 'b'], '1. a\n2. b'],
  ['Lista', ['a', 'Enter', 'b', 'Enter', 'Enter', 'fin'], '- a\n- b\nfin'],
  ['Tareas', ['t', 'Enter', 'u', 'Enter', 'Enter', 'fin'], '[ ] t\n[ ] u\nfin'],
  ['Tabla', ['A', 'Tab', 'B', 'Tab', 'C', 'Tab', '1'], '| A | B | C |\n| 1 |  |  |\n|  |  |  |'],
  ['Cuadro destacado', ['ojo', 'Enter', 'sigue'], '!nota ojo\nsigue'],
  ['Esquema plegable', ['T', 'Enter', 'cuerpo', 'Enter', 'Enter', 'fuera'], '>> T\n  cuerpo\nfuera'],
  ['Dos columnas', ['izq', 'Enter', 'Enter', 'abajo'], '::: columnas\nizq\n+++\n:::\nabajo'],
  ['Cita', ['c', 'Enter', 'd', 'Enter', 'Enter', 'fin'], '> c\n> d\nfin'],
  ['Separador', ['x'], '---\nx'],
];
test('menú «/»: inserta cada bloque y Enter, Tab y salir con renglón vacío andan', async ({ cmPage: page, consoleErrors }) => {
  test.setTimeout(90000);
  for (const [nombre, pasos, esperado] of BLOQUES) {
    await nueva(page);
    await menu(page, nombre);
    for (const p of pasos) if (p === 'Enter' || p === 'Tab') await page.keyboard.press(p); else await tipear(page, p);
    await vale(page, esperado);
    expect(await page.evaluate((t) => nfSeguro(t), esperado), esperado).toBe(true);
    await page.locator('#notas-overlay .nt-x').click();
  }
  expect(consoleErrors).toEqual([]);
});

test('menú: flechas, filtro, Escape cierra solo el menú', async ({ cmPage: page }) => {
  await nueva(page);
  await tipear(page, '/');
  const m = page.locator('.ne-slash.on');
  await expect(m.locator('.ne-it')).toHaveCount(12);
  await tecla(page, 'ArrowDown');
  await expect(m.locator('.ne-it').nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.ne-voz')).toHaveText('Título 2, 2 de 12');
  await tipear(page, 'tab');
  await expect(m.locator('.ne-it').first()).toContainText('Tabla');
  await tecla(page, 'Escape');
  await expect(m).toHaveCount(0);
  await expect(page.locator(HOJA)).toBeVisible();
  await tipear(page, ' 1/2');
  await expect(m).toHaveCount(0);
  await vale(page, '/tab 1/2');
});

test('dentro de un plegable no se ofrecen listas, casillas ni títulos', async ({ cmPage: page }) => {
  await editar(page, '>> T\n  cuerpo');
  await page.locator(HOJA + ' .esq-b p').click();
  await tecla(page, 'End');
  await tipear(page, ' /');
  await expect(page.locator('.ne-slash.on .ne-it')).toHaveCount(4);
  await expect(page.locator('.ne-slash.on')).not.toContainText(/Título|Lista|Tareas|Cita|Separador/);
  await tecla(page, 'Escape', 'Backspace', 'Backspace');
  await elegir(page, 3);
  await expect(page.locator('.ne-bub.on')).toBeVisible();
  await expect(page.locator('.ne-bub [data-ne-pop="estilo"]')).toBeHidden();
});

test('Retroceso: listas, título, cuadro y celdas', async ({ cmPage: page }) => {
  await editar(page, '- uno\n- dos\n# tres\n!nota cuatro\n| a | b |');
  await page.locator(HOJA + ' li').nth(1).click(); await tecla(page, 'Home', 'Backspace');
  await vale(page, '- uno\ndos\n# tres\n!nota cuatro\n| a | b |');
  await tecla(page, 'Backspace');
  await vale(page, '- unodos\n# tres\n!nota cuatro\n| a | b |');
  await page.locator(HOJA + ' h1').click(); await tecla(page, 'Home', 'Backspace');
  await vale(page, '- unodos\ntres\n!nota cuatro\n| a | b |');
  await page.locator(HOJA + ' .co-b').click(); await tecla(page, 'Home', 'Backspace');
  await vale(page, '- unodos\ntres\ncuatro\n| a | b |');
  await page.locator(HOJA + ' th').nth(1).click(); await tecla(page, 'Home', 'Backspace');
  await vale(page, '- unodos\ntres\ncuatro\n| a | b |');
});

test('casilla, tono del cuadro y plegable con mouse y teclado; tabla: filas y columnas', async ({ cmPage: page }) => {
  await editar(page, '[] uno\n!nota dos\n| a | b |\n| 1 | 2 |');
  const li = page.locator(HOJA + ' li');
  const caja = await li.boundingBox();
  await li.click({ position: { x: caja.width - 10, y: caja.height / 2 } });
  await vale(page, '[x] uno\n!nota dos\n| a | b |\n| 1 | 2 |');
  await li.click({ position: { x: 5, y: caja.height / 2 } }); await tecla(page, 'Control+Enter');
  await vale(page, '[] uno\n!nota dos\n| a | b |\n| 1 | 2 |');
  await page.locator(HOJA + ' .co-ic').click();
  await vale(page, '[] uno\n!idea dos\n| a | b |\n| 1 | 2 |');
  await page.locator(HOJA + ' .co-ic').press('Enter');
  await vale(page, '[] uno\n!alerta dos\n| a | b |\n| 1 | 2 |');
  await page.locator(HOJA + ' td').first().click();
  const tt = page.locator('.ne-ttools.on');
  await tt.locator('[data-ne-tabla="col"]').click();
  await vale(page, '[] uno\n!alerta dos\n| a | Nueva | b |\n| 1 |  | 2 |');
  await page.locator(HOJA + ' td').first().click();
  await tt.locator('[data-ne-tabla="fila"]').click();
  await tt.locator('[data-ne-tabla="-col"]').click();
  await vale(page, '[] uno\n!alerta dos\n| Nueva | b |\n|  | 2 |\n|  |  |');
});

test('pegar desde Word o una web: solo queda el texto, nunca HTML ajeno', async ({ cmPage: page }) => {
  await nueva(page);
  await page.locator(HOJA).evaluate((h) => {
    const d = new DataTransfer();
    d.setData('text/html', '<style>p{color:red}</style><script>window.__x=1</script><p style="color:red" onclick="window.__x=1"><img src=x onerror="window.__x=1">Uno</p>');
    d.setData('text/plain', 'Uno\u00a0<script>window.__x=1</script>\r\n- dos\r\ntres');
    h.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  });
  await vale(page, 'Uno <script>window.__x=1</script>\n- dos\ntres');
  expect(await page.evaluate(() => ({ x: window.__x || 0, ajenos: document.querySelectorAll('.ne-hoja :is(script, style, img, [style], [onclick])').length }))).toEqual({ x: 0, ajenos: 0 });
});

test('deshacer y rehacer (Ctrl+Z / Ctrl+Y), también bloques y formato', async ({ cmPage: page }) => {
  await editar(page, 'base');
  await page.locator(HOJA + ' p').click(); await tecla(page, 'End', 'Enter');
  await menu(page, 'Tabla');
  await expect.poll(() => valor(page)).toContain('| Columna 1 |');
  for (let i = 0; i < 6; i++) await page.keyboard.press('Control+z');
  await vale(page, 'base');
  await tecla(page, 'Control+y');
  await expect.poll(() => valor(page)).not.toBe('base');
});

test('nota que el editor no puede conservar: cuadro simple y una línea que lo dice', async ({ cmPage: page }) => {
  await editar(page, '|a|b|\n1. x\n1. y');
  await expect(page.locator('#nt-f-texto')).toBeVisible();
  await expect(page.locator(HOJA)).toBeHidden();
  await expect(page.locator('#notas-overlay .ne-aviso')).toContainText('texto simple');
  await page.locator('#notas-overlay .ne-modo').click();
  await expect(page.locator('#nt-f-texto')).toBeVisible();
  await guardar(page);
  expect(await guardado(page)).toBe('|a|b|\n1. x\n1. y');
});

test('pasar a texto simple y volver sin perder lo escrito', async ({ cmPage: page }) => {
  await nueva(page);
  await tipear(page, 'hola');
  const b = page.locator('#notas-overlay .ne-modo');
  await b.click();
  await expect(page.locator('#nt-f-texto')).toBeVisible();
  await expect(page.locator('#nt-f-texto')).toHaveValue('hola');
  await page.locator('#nt-f-texto').fill('hola\n**chau**');
  await b.click();
  await expect(page.locator(HOJA + ' strong')).toHaveText('chau');
  expect(await valor(page)).toBe('hola\n**chau**');
});

test('guardar y reabrir: queda lo que se escribió', async ({ cmPage: page }) => {
  await nueva(page);
  await menu(page, 'Título 2'); await tipear(page, 'Plan'); await tecla(page, 'Enter');
  await tipear(page, 'con '); await tecla(page, 'Control+b'); await tipear(page, 'fuerza');
  await guardar(page);
  expect(await page.evaluate(() => S.notas.at(-1).texto)).toBe('## Plan\ncon **fuerza**');
  await page.evaluate(() => notasEdit(S.notas.at(-1).id));
  await expect(page.locator(HOJA + ' h2')).toHaveText('Plan');
  expect(await valor(page)).toBe('## Plan\ncon **fuerza**');
});

test('cambio del otro equipo con el editor abierto: al guardar quedan las dos versiones', async ({ cmPage: page }) => {
  await editar(page, 'original');
  await page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 20000 });
  await page.evaluate(async () => {
    const x = JSON.parse(JSON.stringify(S)); x.notas[0].texto = 'DE ALLA';
    const raw = JSON.stringify(x), at = Date.now();
    await _DOC().set({ state: raw, _wid: 'otro-equipo', _savedAt: at, _dev: 'PC' });
    _applyRemoteState(raw, at);
  });
  await page.locator(HOJA + ' p').click(); await tecla(page, 'End'); await tipear(page, ' y aca');
  await guardar(page);
  expect(await guardado(page)).toBe(`original y aca\n\n${MARCA}\nDE ALLA`);
});

test('la página de estudio se borra en el otro equipo mientras se escribe en el editor: vuelve con su materia', async ({ cmPage: page }) => {
  await page.evaluate(() => {
    S.estudioMaterias = [{ id: 'm1', nombre: 'Materia de ejemplo', anio: '2026' }];
    S.estudioPaginas = [{ id: 'g1', materiaId: 'm1', titulo: 'Clase 1', fecha: '2026-12-01', texto: 'viejo' }];
    notasOpen(); estudioOpenHome(); estudioOpenMateria('m1'); estudioEditPage('g1');
  });
  await page.waitForFunction(() => !_fbSaveTid && !_fbSaveInProgress, null, { timeout: 20000 });
  await page.evaluate(async () => {
    const x = JSON.parse(JSON.stringify(S)); x.estudioPaginas = []; x.estudioMaterias = [];
    const raw = JSON.stringify(x), at = Date.now();
    await _DOC().set({ state: raw, _wid: 'otro-equipo', _savedAt: at, _dev: 'PC' });
    _applyRemoteState(raw, at);
  });
  await page.locator(HOJA + ' p').click(); await tecla(page, 'Control+a'); await tipear(page, 'sigo escribiendo');
  await page.locator('#notas-overlay .nt-form-acts .nt-add').click();
  expect(await page.evaluate(() => S.estudioPaginas)).toEqual([{ id: 'g1', materiaId: 'm1', titulo: 'Clase 1', fecha: '2026-12-01', texto: 'sigo escribiendo' }]);
  expect(await page.evaluate(() => S.estudioMaterias)).toEqual([{ id: 'm1', nombre: 'Materia de ejemplo', anio: '2026' }]);
});

test('nada de lo escrito se pierde aunque se borre y escriba a lo bruto', async ({ cmPage: page, consoleErrors }) => {
  test.setTimeout(90000);
  await editar(page, DEMO);
  await page.locator(HOJA + ' p').first().click();
  let s = 3; const azar = (n) => { s = (s * 48271) % 2147483647; return s % n; };
  const ops = ['x', 'yz ', 'Enter', 'Backspace', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'End', 'Home', 'Shift+ArrowDown', 'Shift+ArrowRight', 'Tab', 'Control+b', 'Control+z'];
  for (let i = 0; i < 260; i++) {
    if (i % 65 === 30) await page.locator(`${HOJA} :is(td, li, .co-b, .esq-tt, .col p)`).nth(azar(8)).click();
    const o = ops[azar(ops.length)];
    if (o === 'x' || o === 'yz ') await page.keyboard.type(o); else if (o !== 'Tab') await page.keyboard.press(o);
    if (i % 20 === 19) {
      const perdido = await page.evaluate(() => {
        const h = document.querySelector('.ne-hoja').cloneNode(true);
        h.querySelectorAll('.co-ic, .esq-t').forEach((e) => e.remove());
        const limpio = (t) => t.replace(/[|∣\s]/g, ''), v = limpio(document.getElementById('nt-f-texto').value);
        let j = 0;
        for (const c of limpio(h.textContent)) { j = v.indexOf(c, j) + 1; if (!j) return { dom: limpio(h.textContent), v }; }
        return null;
      });
      expect(perdido, 'paso ' + i).toBeNull();
    }
  }
  expect(consoleErrors).toEqual([]);
});

test('390 px: sin desborde, botones de 40 px, barra abajo y botón «+»', async ({ cmPage: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await editar(page, DEMO);
  await page.locator(HOJA + ' p').first().click();
  const fab = page.locator('.ne-fab.on');
  await expect(fab).toBeVisible();
  await elegir(page, 0); await tecla(page, 'End'); await elegir(page, 4);
  const bub = page.locator('.ne-bub.on');
  await expect(bub).toBeVisible();
  const chicos = () => page.evaluate(() => [...document.querySelectorAll('.ne-capa .on button, .ne-capa button.on, .ne button, .ne-hoja .co-ic')]
    .map((b) => [b.className, b.getBoundingClientRect()]).filter(([, r]) => r.width && (r.width < 39.5 || r.height < 39.5)).map(([c, r]) => `${c} ${r.width}x${r.height}`));
  await expect.poll(chicos).toEqual([]);
  await expect.poll(async () => Math.round(844 - (await bub.boundingBox()).y - (await bub.boundingBox()).height)).toBeLessThanOrEqual(12);
  const b = await bub.boundingBox();
  expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(390);
  await tecla(page, 'ArrowRight');
  await fab.click();
  const m = page.locator('.ne-slash.on');
  await expect(m).toBeVisible();
  await expect.poll(chicos).toEqual([]);
  const r = await page.evaluate(() => ({ pagina: document.documentElement.scrollWidth, hoja: document.querySelector('.ne-hoja').getBoundingClientRect().right }));
  expect(r.pagina).toBeLessThanOrEqual(390); expect(r.hoja).toBeLessThanOrEqual(390);
});

test('al cerrar el formulario no quedan barras sueltas; sin movimiento si se pide menos', async ({ cmPage: page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await nueva(page);
  expect(await page.evaluate(() => [...document.querySelectorAll('.ne, .ne *, .ne-capa *')].filter((e) => getComputedStyle(e).animationName !== 'none').length)).toBe(0);
  await expect(page.locator(HOJA)).toHaveAttribute('role', 'textbox');
  await expect(page.locator(HOJA)).toHaveAttribute('aria-label', /.+/);
  await page.locator('#notas-overlay .nt-x').click();
  await expect(page.locator('.ne-capa')).toHaveCount(0);
});

test('la búsqueda compara sin las marcas; importar de un libro tampoco las trae', async ({ cmPage: page }) => {
  await page.evaluate(() => {
    S.notas = [{ id: 'i1', categoria: 'ideas', titulo: 'I', fecha: '2026-12-01', texto: 'la ley la {ambar:exige} ya' }];
    notasOpen(); notasOpenCat('ideas'); _ntOnSearch('la exige ya');
  });
  await expect(page.locator('#notas-overlay .nt-list .nt-note')).toHaveCount(1);
  await page.evaluate(() => {
    S.estudioMaterias = [{ id: 'm1', nombre: 'M', anio: '2026' }];
    S.estudioPaginas = [{ id: 'g1', materiaId: 'm1', titulo: 'C', fecha: '2026-12-01', texto: '__muy__ **bien**' }];
    estudioOpenHome(); estudioOpenMateria('m1'); estudioOnSearch('muy **bien');
  });
  await expect(page.locator('#notas-overlay .nt-list .nt-note')).toHaveCount(1);
  expect(await page.evaluate(() => prPrincipioDeLibro({ titulo: 'L' }, 'nota', { titulo: '', texto: '!idea La {ambar:forma} __importa__' }).enunciado)).toBe('La forma importa');
});

// ── copiar, cortar y pegar dentro del editor ──
const cerrarNota = (page) => page.locator('#notas-overlay .nt-x').click();

test('copiar todo y pegar en otra nota conserva el formato', async ({ cmPage: page, consoleErrors }) => {
  await editar(page, DEMO);
  await page.locator(HOJA + ' p').first().click();
  await tecla(page, 'Control+a', 'Control+c');
  await cerrarNota(page);
  await nueva(page);
  await tecla(page, 'Control+v');
  await vale(page, DEMO);
  expect(consoleErrors).toEqual([]);
});

test('cortar todo y volver a pegar no pierde nada', async ({ cmPage: page }) => {
  await editar(page, DEMO);
  await page.locator(HOJA + ' p').first().click();
  await tecla(page, 'Control+a', 'Control+x');
  await vale(page, '');
  await tecla(page, 'Control+v');
  await vale(page, DEMO);
});

test('pegar un pedazo: negrita y color viajan; un título o un renglón de lista enteros siguen siéndolo', async ({ cmPage: page }) => {
  await editar(page, '## Tema\nuno **dos {rojo:tres}** cuatro\n- a\n- b\nfin');
  const p = page.locator(HOJA + ' p');
  await p.first().click(); await tecla(page, 'Home');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowRight');   // «dos tres»
  await tecla(page, 'Control+c');
  await p.last().click(); await tecla(page, 'End'); await tipear(page, ' ');
  await tecla(page, 'Control+v');
  await vale(page, '## Tema\nuno **dos {rojo:tres}** cuatro\n- a\n- b\nfin **dos {rojo:tres}**');
  await page.locator(HOJA + ' h2').click(); await tecla(page, 'Home', 'Shift+End', 'Control+x');
  await p.last().click(); await tecla(page, 'End', 'Control+v');
  await expect.poll(() => valor(page)).toMatch(/fin \*\*dos \{rojo:tres\}\*\*\n## Tema$/);
  await page.locator(HOJA + ' li').first().click(); await tecla(page, 'Home', 'Shift+End', 'Control+c');
  await page.locator(HOJA + ' li').last().click(); await tecla(page, 'End', 'Control+v');
  await expect.poll(() => valor(page)).toContain('- a\n- b\n- a\n');
});

test('pegar en medio de un renglón de lista o de un plegable no rompe nada', async ({ cmPage: page }) => {
  await editar(page, '!dato clave\n| a | b |\n\n- antes después\n>> Plegable\n  cuerpo');
  await page.locator(HOJA + ' .co-b').click(); await tecla(page, 'Home', 'Shift+End', 'Control+c');
  await page.locator(HOJA + ' li').click(); await tecla(page, 'Home');
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await tecla(page, 'Control+v');
  await vale(page, '!dato clave\n| a | b |\n\n- antes \n!dato clave\n- después\n>> Plegable\n  cuerpo');
  await page.locator(HOJA + ' .esq-b p').click(); await tecla(page, 'End', 'Control+v');
  await vale(page, '!dato clave\n| a | b |\n\n- antes \n!dato clave\n- después\n>> Plegable\n  cuerpo\n  !dato clave');
});

test('copiar deja texto legible afuera; un tipo propio ajeno nunca mete HTML', async ({ cmPage: page }) => {
  await editar(page, '# Título\ncon {ambar:color} y **fuerza**');
  await page.locator(HOJA + ' p').click(); await tecla(page, 'Control+a');
  const datos = await page.locator(HOJA).evaluate((h) => {
    const d = new DataTransfer();
    h.dispatchEvent(new ClipboardEvent('copy', { clipboardData: d, bubbles: true, cancelable: true }));
    return { plano: d.getData('text/plain'), propio: d.getData('text/x-cdm-nota') };
  });
  expect(datos.plano).toContain('con color y fuerza');
  expect(datos.plano).not.toMatch(/[{}*#]/);
  expect(JSON.parse(datos.propio).t).toBe('# Título\ncon {ambar:color} y **fuerza**');
  await cerrarNota(page);
  await nueva(page);
  await page.locator(HOJA).evaluate((h) => {
    const d = new DataTransfer();
    d.setData('text/x-cdm-nota', JSON.stringify({ t: '<img src=x onerror="window.__x=1">\n|a|b|', b: true }));
    d.setData('text/plain', 'plano');
    h.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  });
  await expect.poll(() => valor(page)).not.toBe('');
  expect(await page.evaluate(() => ({ x: window.__x || 0, ajenos: document.querySelectorAll('.ne-hoja img').length }))).toEqual({ x: 0, ajenos: 0 });
});

test('en el editor no está «Vista previa»; en texto simple sí', async ({ cmPage: page }) => {
  await nueva(page);
  const vista = page.locator('#notas-overlay .nt-preview-btn');
  await expect(vista).toBeHidden();
  await page.locator('#notas-overlay .ne-modo').click();
  await expect(vista).toBeVisible();
  await vista.click();
  await expect(page.locator('#nt-f-preview')).toBeVisible();
  await page.locator('#notas-overlay .ne-modo').click();
  await expect(vista).toBeHidden();
  await expect(page.locator('#nt-f-preview')).toBeHidden();
});

test('menú de insertar: una sola opción marcada, con teclado y con mouse', async ({ cmPage: page }) => {
  await nueva(page);
  await tipear(page, '/');
  const marcadas = () => page.locator('.ne-slash .ne-it').evaluateAll((l) => l.map((e, i) => getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)' ? -1 : i).filter((i) => i >= 0));
  await page.locator('.ne-slash .ne-it').nth(2).hover();
  await expect.poll(marcadas).toEqual([2]);
  await tecla(page, 'ArrowDown');
  await expect.poll(marcadas).toEqual([3]);
});

test('un plegable anidado sin contenido no deja «>>» a la vista', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const d = document.createElement('div');
    d.innerHTML = rnRender('>> a\n  >> vacío');
    return { texto: d.textContent, plegables: d.querySelectorAll('details').length, editor: nfSeguro('>> a\n  >> vacío') && nfAHtml('>> a\n  >> vacío').split('class="esq"').length - 1 };
  });
  expect(r.texto).not.toContain('>>');
  expect(r.plegables).toBe(2);
  expect(r.editor).toBe(2);
});

test('filas de tabla: cortar saca filas enteras y pegar las devuelve a la tabla', async ({ cmPage: page }) => {
  const t = '| h1 | h2 |\n| aaa | bbb |\n| ccc | ddd |\nfin';
  await editar(page, t);
  await page.locator(HOJA).click();
  await page.evaluate(() => {
    const td = document.querySelectorAll('.ne-hoja td'), r = document.createRange();
    r.setStart(td[1].firstChild, 1); r.setEnd(td[2].firstChild, 1);
    getSelection().removeAllRanges(); getSelection().addRange(r);
  });
  await tecla(page, 'Control+x');
  await vale(page, '| h1 | h2 |\nfin');
  await tecla(page, 'Control+v');
  await vale(page, t);
});

test('cortar y volver a pegar parte de un subrayado: queda uno solo y con su formato', async ({ cmPage: page }) => {
  const t = 'el __objeto__ y **la causa** fin';
  await editar(page, t);
  await page.locator(HOJA + ' p').click(); await tecla(page, 'Home');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 9; i++) await page.keyboard.press('Shift+ArrowRight');   // «jeto y la»
  await tecla(page, 'Control+x');
  await vale(page, 'el __ob__** causa** fin');
  await tecla(page, 'Control+v');
  await vale(page, t);
});

// ── verificación ciega: cortes entre bloques ──
// Selecciona desde el principio (o final) de un texto hasta el final (o principio) de otro.
const marcarTramo = (page, desde, hasta, alFinal = true) => page.evaluate(([d, h, fin]) => {
  const w = document.createTreeWalker(document.querySelector('.ne-hoja'), NodeFilter.SHOW_TEXT), t = [];
  for (let n; (n = w.nextNode());) t.push(n);
  const a = t.find((n) => n.nodeValue.includes(d)), b = t.find((n) => n.nodeValue.includes(h)), r = document.createRange();
  r.setStart(a, a.nodeValue.indexOf(d)); r.setEnd(b, b.nodeValue.indexOf(h) + (fin ? h.length : 0));
  document.querySelector('.ne-hoja').focus(); getSelection().removeAllRanges(); getSelection().addRange(r);
}, [desde, hasta, alFinal]);

test('Enter sobre un tramo que se lleva el cuerpo de un plegable: sin error y se guarda lo que se ve', async ({ cmPage: page, consoleErrors }) => {
  await editar(page, '>> Titulo\n  adentro\nfinal largo');
  await marcarTramo(page, 'Titulo', 'final');
  await tecla(page, 'Enter');
  await expect.poll(() => valor(page)).toContain('largo');
  await expect.poll(() => valor(page)).not.toContain('adentro');
  expect(await page.evaluate(() => nfATexto(document.querySelector('.ne-hoja')) === document.getElementById('nt-f-texto').value)).toBe(true);
  const visto = await valor(page);
  await guardar(page);
  expect(await guardado(page)).toBe(visto.trim());   // el formulario recorta los bordes
  expect(consoleErrors).toEqual([]);
});

test('si una operación rompe la conversión se vuelve atrás y se avisa; Guardar nunca guarda otra cosa', async ({ cmPage: page }) => {
  await editar(page, 'uno');
  await page.locator(HOJA + ' p').click(); await tecla(page, 'End');
  await page.evaluate(() => { const bueno = window.nfATexto; window.nfATexto = (n) => { window.nfATexto = bueno; throw new Error('rota a propósito'); }; });
  await tecla(page, 'Enter');
  await expect(page.locator('#notas-overlay .ne-aviso')).toBeVisible();
  await expect(page.locator(HOJA + ' p')).toHaveCount(1);
  await page.locator(HOJA).evaluate((h) => { h.querySelector('p').append(' colado'); });   // cambio que no pasó por el editor
  await guardar(page);
  await expect(page.locator('#notas-overlay .ne-aviso')).toBeVisible();
  await expect(page.locator(HOJA)).toHaveText('uno');
  await guardar(page);
  expect(await guardado(page)).toBe('uno');
});

test('cortar un renglón entero con su salto: no se pega con el de abajo ni le saca la casilla', async ({ cmPage: page }) => {
  for (const [t, queda] of [['uno dos\ntres', 'tres'], ['uno dos\n[x] tres', '[x] tres']]) {
    await editar(page, t);
    await page.locator(HOJA + ' p').first().click(); await tecla(page, 'Home', 'Shift+ArrowDown', 'Control+x');
    await vale(page, queda);
    await tecla(page, 'Control+v');
    await vale(page, t);
    await page.locator('#notas-overlay .nt-x').click();
  }
  await editar(page, 'uno dos\ntres');
  await page.locator(HOJA + ' p').first().click(); await tecla(page, 'Home', 'Shift+ArrowDown', 'Control+x');
  await tecla(page, 'End', 'Control+v');
  await vale(page, 'tres\nuno dos');
});

test('cortar de adentro de un plegable a una tarea y pegar en el mismo lugar devuelve la nota igual; en otro plegable no deja marcas crudas', async ({ cmPage: page }) => {
  const t = '>> Titulo\n  adentro\n# Seccion\n[x] hecha\nfin';
  await editar(page, t);
  await marcarTramo(page, 'adentro', 'hecha');
  await tecla(page, 'Control+x', 'Control+v');
  await vale(page, t);
  await page.locator('#notas-overlay .nt-x').click();
  await editar(page, '# Seccion\n[x] hecha\n>> Titulo\n  adentro');
  await marcarTramo(page, 'Seccion', 'hecha');
  await tecla(page, 'Control+c');
  await page.locator(HOJA + ' .esq-b p').click(); await tecla(page, 'End', 'Control+v');
  await expect.poll(() => valor(page)).toContain('  adentro');
  expect(await page.evaluate(() => [...document.querySelectorAll('.ne-hoja .esq-b p')].map((p) => p.textContent))).not.toContainEqual(expect.stringMatching(/^(#|\[)/));
  expect((await valor(page)).match(/^# Seccion$/gm)).toHaveLength(2);
});

test('390 px: el selector de color (y el de estilo y letra) no tapa «Guardar»', async ({ cmPage: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await editar(page, 'Uno dos tres\n' + Array.from({ length: 6 }, (_, i) => 'renglón ' + i).join('\n'));
  await page.locator(HOJA + ' p').first().click(); await tecla(page, 'Home'); await tecla(page, 'Shift+End');
  const boton = page.locator('#notas-overlay .nt-form-acts .nt-add');
  for (const cual of ['color', 'estilo', 'letra']) {
    await boton.evaluate((b) => b.scrollIntoView({ block: 'end' }));
    await page.locator('.ne-bub [data-ne-pop="' + cual + '"]').click();
    await expect(page.locator('.ne-pop.on')).toBeVisible();
    await expect.poll(() => boton.evaluate((b) => {
      const r = b.getBoundingClientRect();
      return [...document.querySelectorAll('.ne-pop.on, .ne-bub.on')].filter((e) => { const q = e.getBoundingClientRect(); return q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; }).map((e) => e.className);
    }), cual).toEqual([]);
    await page.locator('.ne-bub [data-ne-pop="' + cual + '"]').click();
  }
});

// Cortes al azar (semilla fija): cortar y pegar en el mismo lugar no puede perder ni una letra.
test('cortar y pegar en cualquier tramo no pierde letras ni rompe la nota', async ({ cmPage: page, consoleErrors }) => {
  test.setTimeout(120000);
  await editar(page, DEMO);
  const fallas = [];
  let semilla = 7;
  const azar = (n) => (semilla = (semilla * 48271) % 2147483647) % n;
  for (let k = 0; k < 40; k++) {
    const p = [azar(100000), azar(100000), azar(3)];
    const antes = await page.evaluate(([t, [u, v, corto]]) => {
      document.querySelector('#notas-overlay .ne-modo').click();
      document.getElementById('nt-f-texto').value = t;
      document.querySelector('#notas-overlay .ne-modo').click();
      const h = document.querySelector('#notas-overlay .ne-hoja'), w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT), nodos = [];
      for (let n; (n = w.nextNode());) if (!n.parentElement.closest('[contenteditable="false"]')) nodos.push(n);
      const total = nodos.reduce((a, n) => a + n.length, 0);
      const en = (i) => { for (const n of nodos) { if (i <= n.length) return [n, i]; i -= n.length; } };
      let a = u % total, b = corto ? Math.min(total, a + 1 + v % 40) : v % total;
      if (a > b) [a, b] = [b, a];
      const r = document.createRange(); r.setStart(...en(a)); r.setEnd(...en(b));
      h.focus(); getSelection().removeAllRanges(); getSelection().addRange(r);
      return { letras: h.textContent, tramo: r.toString() };
    }, [DEMO, p]);
    if (!antes.tramo) continue;
    await tecla(page, 'Control+x', 'Control+v');
    const despues = await page.evaluate(() => ({ letras: document.querySelector('#notas-overlay .ne-hoja').textContent, texto: document.getElementById('nt-f-texto').value, seguro: nfSeguro(document.getElementById('nt-f-texto').value) }));
    const cuenta = {};
    for (const c of despues.letras.replace(/[\s|∣]/g, '')) cuenta[c] = (cuenta[c] || 0) + 1;
    const faltan = [...antes.letras.replace(/[\s|∣]/g, '')].filter((c) => !(cuenta[c]-- > 0)).join('');
    if (faltan || !despues.seguro) fallas.push({ k, tramo: antes.tramo, faltan, seguro: despues.seguro, texto: despues.texto });
  }
  expect(fallas.slice(0, 3)).toEqual([]);
  expect(fallas.length).toBe(0);
  expect(consoleErrors).toEqual([]);
});

// Operaciones al azar sobre tramos que cruzan bloques. Semilla fija; SEM=1,2,3,4,5 corre más tandas.
for (const sem of (process.env.SEM || '1').split(',').map(Number)) {
  test('al azar, tanda ' + sem + ': operar sobre un tramo que cruza bloques nunca pierde ni cambia lo de afuera', async ({ cmPage: page, consoleErrors }) => {
    test.setTimeout(150000);
    let semilla = 1000 + sem;
    const azar = (n) => (semilla = (semilla * 48271) % 2147483647) % n;
    const de = (l) => l[azar(l.length)];
    const frase = () => Array.from({ length: 1 + azar(3) }, () => de(['uno', 'dos', 'tres', 'la ley', '**fuerte**', '*suave*', '__bajo__', '{rojo:color}', '{lectura:serif}', 'x y'])).join(' ');
    const bloques = [
      () => [frase()], () => [de(['# ', '## ', '### ']) + frase()], () => ['- ' + frase(), '- ' + frase()], () => ['1. ' + frase(), '2. ' + frase()],
      () => ['[x] ' + frase(), '[ ] ' + frase()], () => ['> ' + frase()], () => ['---'], () => ['| ' + frase() + ' | b |', '| c | ' + frase() + ' |'],
      () => ['!' + de(['nota', 'idea', 'alerta', 'dato']) + ' ' + frase()], () => ['>> ' + frase(), '  ' + frase()], () => ['>> ' + frase(), '  ' + frase(), '  >> ' + frase(), '    ' + frase()],
      () => ['::: columnas', '- ' + frase(), '+++', '## ' + frase(), ':::'], () => [''],
    ];
    const ops = ['enter', 'borrar', 'letra', 'cortapega', 'deshacer'];
    await nueva(page);
    const fallas = [];
    let hechas = 0;
    const cuantas = Number(process.env.SEC || 60);
    while (hechas < cuantas) {
      const nota = Array.from({ length: 3 + azar(5) }, () => de(bloques)()).flat().join('\n').trim();
      const p = [azar(1000000), azar(1000000), azar(10), azar(10), azar(3)];
      const antes = await page.evaluate(([t, [u, v, bu, bv, corto]]) => {
        if (!nfSeguro(t)) return null;
        document.querySelector('#notas-overlay .ne-modo').click();
        document.getElementById('nt-f-texto').value = t;
        document.querySelector('#notas-overlay .ne-modo').click();
        const h = document.querySelector('#notas-overlay .ne-hoja'), w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT), nodos = [];
        for (let n; (n = w.nextNode());) if (!n.parentElement.closest('[contenteditable="false"]')) nodos.push(n);
        if (nodos.length < 2) return null;
        let a = u % nodos.length, b = corto ? Math.min(nodos.length - 1, a + 1 + v % 3) : v % nodos.length;
        if (a > b) [a, b] = [b, a];
        const pos = (n, borde, x) => borde < 4 ? 0 : borde < 7 ? n.length : x % (n.length + 1);
        const r = document.createRange(); r.setStart(nodos[a], pos(nodos[a], bu, u >> 3)); r.setEnd(nodos[b], pos(nodos[b], bv, v >> 3));
        const unidad = (n) => n.parentElement.closest('li, td, th, .co-b, .esq-tt, blockquote > div, h1, h2, h3, p');
        if (r.collapsed || unidad(r.startContainer) === unidad(r.endContainer)) return null;
        h.focus(); getSelection().removeAllRanges(); getSelection().addRange(r);
        return { todo: h.textContent, tramo: r.toString() };
      }, [nota, p]);
      const op = de(ops), previa = de(['Enter', 'Backspace', 'q', 'corte']), tecla2 = de(['Backspace', 'Delete']);
      if (!antes) continue;
      hechas++;
      const errores = consoleErrors.length;
      const hacer = async (o) => {
        if (o === 'enter' || o === 'Enter') await tecla(page, 'Enter');
        else if (o === 'borrar' || o === 'Backspace') await tecla(page, tecla2);
        else if (o === 'letra' || o === 'q') await tipear(page, 'q');
        else await tecla(page, 'Control+x', 'Control+v');
      };
      if (op === 'deshacer') { await hacer(previa); await tecla(page, ...(previa === 'corte' ? ['Control+z', 'Control+z'] : ['Control+z'])); } else await hacer(op);
      const d = await page.evaluate(() => {
        const h = document.querySelector('#notas-overlay .ne-hoja'), ta = document.getElementById('nt-f-texto'), c = document.createElement('div');
        c.innerHTML = nfAHtml(ta.value);
        const aviso = !document.querySelector('#notas-overlay .ne-aviso').hidden;
        return { letras: h.textContent, texto: ta.value, visto: _neVista(h), guardado: _neVista(c), igual: nfATexto(h) === ta.value, aviso };
      });
      const cuenta = {};
      for (const c of d.letras.replace(/[\s|∣]/g, '')) cuenta[c] = (cuenta[c] || 0) + 1;
      const afuera = {};
      for (const c of antes.todo.replace(/[\s|∣]/g, '')) afuera[c] = (afuera[c] || 0) + 1;
      for (const c of antes.tramo.replace(/[\s|∣]/g, '')) afuera[c]--;
      const faltan = Object.keys(afuera).filter((c) => afuera[c] > (cuenta[c] || 0)).join('');
      const vuelve = op === 'cortapega' || op === 'deshacer';
      const mal = consoleErrors.length > errores ? 'consola' : d.aviso ? 'se volvió atrás' : !d.igual || d.visto !== d.guardado ? 'se guarda otra cosa' : faltan ? 'faltan letras' : vuelve && d.texto !== nota ? 'no vuelve al original' : '';
      if (mal) fallas.push({ mal, op: op === 'deshacer' ? 'deshacer ' + previa : op, nota, tramo: antes.tramo, queda: d.texto, visto: mal === 'se guarda otra cosa' ? d.visto : undefined, guardado: mal === 'se guarda otra cosa' ? d.guardado : undefined, consola: consoleErrors.slice(errores, errores + 1) });
    }
    const porClase = [...new Map(fallas.map((x) => [x.mal + x.op, x])).values()];
    expect({ total: fallas.length, ejemplos: porClase.slice(0, 4) }).toEqual({ total: 0, ejemplos: [] });
  });
}

// NE_SHOTS=<carpeta> [NE_MAQUETA=<html aprobado>]: capturas para comparar a ojo.
test('capturas del editor', async ({ cmPage: page }) => {
  const dir = process.env.NE_SHOTS;
  test.skip(!dir, 'sin NE_SHOTS');
  test.setTimeout(120000);
  const foto = (n) => page.screenshot({ path: path.join(dir, n + '.png') });
  for (const ancho of [1280, 390]) {
    await page.setViewportSize({ width: ancho, height: ancho > 600 ? 900 : 844 });
    await editar(page, DEMO);
    await page.evaluate(() => document.fonts.ready);
    await page.locator(HOJA + ' p').first().scrollIntoViewIfNeeded();
    await page.locator(HOJA + ' p').first().click();
    await tecla(page, 'End'); await elegir(page, 7);
    await page.waitForTimeout(500);
    await foto(`app-${ancho}-barra`);
    await tecla(page, 'ArrowRight', 'Enter'); await tipear(page, '/');
    await page.waitForTimeout(70);
    await foto(`app-${ancho}-animacion`);
    await page.waitForTimeout(500);
    await foto(`app-${ancho}-menu`);
    await page.locator('#notas-overlay .nt-x').click();
  }
  if (!process.env.NE_MAQUETA) return;
  for (const ancho of [1280, 390]) {
    await page.setViewportSize({ width: ancho, height: ancho > 600 ? 900 : 844 });
    await page.goto('file:///' + process.env.NE_MAQUETA.replace(/\\/g, '/'));
    await page.locator('[data-var="b"]').click();
    await page.evaluate(() => document.fonts.ready);
    const p = page.locator('#ed p').first();
    await p.scrollIntoViewIfNeeded(); await p.click(); await tecla(page, 'End'); await elegir(page, 7);
    await page.waitForTimeout(500);
    await foto(`maqueta-${ancho}-barra`);
    await tecla(page, 'ArrowRight', 'Enter'); await tipear(page, '/');
    await page.waitForTimeout(500);
    await foto(`maqueta-${ancho}-menu`);
  }
});
