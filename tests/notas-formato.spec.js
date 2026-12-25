// Editor de notas, parte 1: marcas de formato nuevas en rnRender + convertidor texto <-> HTML editable (notas-formato.js).
// Todos los textos son de ejemplo inventados. Azar con semilla fija.
'use strict';
const { test, expect } = require('./support/fixtures');
const { execSync } = require('child_process');
const path = require('path');

const BASE = 'eb0db06';   // último commit antes de las marcas nuevas
let VIEJO = null;
try { VIEJO = execSync(`git show ${BASE}:rich-notes.js`, { cwd: path.join(__dirname, '..'), encoding: 'utf8' }); } catch (e) { /* clon sin historia */ }

const render = (page, t) => page.evaluate((t) => { const d = document.createElement('div'); d.innerHTML = rnRender(t, { interactive: false }); return d.firstElementChild.innerHTML; }, t);
const seguro = (page, t) => page.evaluate((t) => nfSeguro(t), t);

const DEMO = `# Contratos: elementos esenciales
Sin estos tres **no hay contrato**: *consentimiento*, __objeto__ y causa. La forma solo importa cuando la ley la {ambar:exige}.
!idea Truco para el final: preguntarse siempre {celeste:quién consiente, sobre qué y para qué}.
## Cuadro comparativo
| Contrato | Forma | Se perfecciona |
| Compraventa de inmueble | Escritura pública | Con el consentimiento |
| Donación | Escritura pública | Con la aceptación |
| Mutuo | Libre | Con la entrega |
>> Consentimiento
  Oferta: dirigida a persona determinada, con intención de obligarse.
  Aceptación: tiene que coincidir con la oferta; si la modifica, es una oferta nueva.
  >> Vicios del consentimiento
    Error, dolo y violencia.
>> Objeto
  Tiene que ser posible, lícito, determinado o determinable.
::: columnas
### A favor de la forma libre
- Agiliza el tráfico
- Menos costo
+++
### En contra
- Prueba más difícil
- {rojo:Riesgo} en bienes registrables
:::
!alerta {lectura:«El contrato es ley para las partes»}, pero no para terceros.
---
### Para repasar
[x] Leer el capítulo de formación del consentimiento
[ ] Hacer el cuadro de vicios
[ ] Resolver los casos del práctico 4`;

test('cada marca nueva se dibuja', async ({ cmPage: page, consoleErrors }) => {
  expect(await render(page, '__a__')).toBe('<p class="rn-p"><u>a</u></p>');
  for (const c of ['celeste', 'verde', 'ambar', 'rojo', 'violeta', 'gris', 'azul']) expect(await render(page, `{${c}:x}`)).toBe(`<p class="rn-p"><span class="rn-c rn-c-${c}">x</span></p>`);
  expect(await render(page, '{lectura:x} {cita:y}')).toBe('<p class="rn-p"><span class="rn-f rn-f-lectura">x</span> <span class="rn-f rn-f-cita">y</span></p>');
  expect(await render(page, '{lectura:{ambar:x}}')).toBe('<p class="rn-p"><span class="rn-f rn-f-lectura"><span class="rn-c rn-c-ambar">x</span></span></p>');
  for (const t of ['nota', 'idea', 'alerta', 'dato']) {
    const h = await render(page, `!${t} hola`);
    expect(h).toContain(`rn-callout rn-callout-${t}`); expect(h).toContain('<div class="rn-co-b">hola</div>');
  }
  expect(await render(page, '| a | b |\n|  |  |\n| - | 2 |')).toBe('<div class="rn-tw"><table class="rn-table"><tbody><tr><th>a</th><th>b</th></tr><tr><td></td><td></td></tr><tr><td>-</td><td>2</td></tr></tbody></table></div>');
  expect(await render(page, '| a |\n|---|\n| 1 |')).not.toContain('---');
  expect(await render(page, '::: columnas\n- x\n+++\ny\n:::')).toBe('<div class="rn-cols"><div class="rn-col"><ul class="rn-list rn-bullet-list"><li class="rn-bullet-item">x</li></ul></div><div class="rn-col"><p class="rn-p">y</p></div></div>');
  const demo = await render(page, DEMO);
  for (const x of ['rn-table', 'rn-cols', 'rn-callout-idea', 'rn-callout-alerta', 'rn-c-ambar', 'rn-f-lectura', '<u>objeto</u>']) expect(demo).toContain(x);
  expect(demo.match(/class="rn-toggle"/g).length).toBe(3);
  for (const x of ['__', '{', '!idea', '| ', ':::', '+++', '&gt;&gt;']) expect(demo).not.toContain(x);
  expect(consoleErrors).toEqual([]);
});

test('las otras letras se cargan solo si una nota las usa', async ({ cmPage: page }) => {
  const n = () => page.locator('link[href*="Newsreader"]').count();
  await render(page, 'texto {ambar:x}');
  expect(await n()).toBe(0);
  await render(page, '{cita:x}'); await render(page, '{lectura:x}');
  expect(await n()).toBe(1);
});

test('marca incompleta o desconocida: texto literal, sin perder caracteres', async ({ cmPage: page }) => {
  const literales = ['__a', 'a__', '______ y ______', '{ambar:x', '{fucsia:x}', '{constructor:x}', '{ambar:}', '!nota', '!otro hola', '|x|', '| a | b', '::: columnas', 'a `__init__ {ambar:x}` b', '{ambar:**x}**', '__a **b__ c**'];
  const visto = await page.evaluate((ls) => ls.map((t) => {
    const d = document.createElement('div'); d.innerHTML = rnRender(t, { interactive: false });
    return { t, texto: d.textContent, nuevas: d.querySelectorAll('u,.rn-c,.rn-f,table,.rn-callout,.rn-cols').length };
  }), literales);
  for (const v of visto) {
    expect(v.nuevas, v.t).toBe(0);
    if (!/[*`]/.test(v.t)) expect(v.texto, v.t).toBe(v.t);
  }
  // columnas sin cierre, sin separador o con dos: todo a la vista
  for (const t of ['::: columnas\na\n+++\nb', '::: columnas\na\n:::', '::: columnas\na\n+++\nb\n+++\nc\n:::']) {
    const h = await render(page, t);
    expect(h).not.toContain('rn-cols');
    expect(h).toContain(':::');
  }
});

test('las notas de sintaxis vieja se dibujan exactamente igual que antes', async ({ cmPage: page }) => {
  test.skip(!VIEJO, 'no hay historia de git');
  const r = await page.evaluate((src) => {
    const viejo = new Function(src + '\nreturn rnRender;')();
    let s = 7; const azar = (n) => { s = (s * 48271) % 2147483647; return s % n; };
    const de = (a) => a[azar(a.length)];
    const pal = ['hola', 'ley', 'a*b', '**fuerte**', '*suave*', '`cod`', '`__x__`', '<b>', '"comillas"', '&', '{x}', 'a: b', '______', 'x_y', '!', 'a|b', '5 > 3', ':::', 'snake_case', '1.5', '(a)'];
    const frase = () => Array.from({ length: 1 + azar(5) }, () => de(pal)).join(' ');
    const linea = () => de(['', '# ', '## ', '### ', '#### ', '- ', '* ', '1. ', '12. ', '[] ', '[ ] ', '[x] ', '[X] ', '> ', '>> ', '  ', '  - ', '\t', '    ', '---']) + (azar(8) ? frase() : '');
    let distintas = 0, ejemplo = null;
    for (let i = 0; i < 600; i++) {
      const t = Array.from({ length: 1 + azar(12) }, linea).join('\n');
      // Se compara lo dibujado, sin el número de registro de las casillas.
      const limpio = (h) => h.replace(/data-rn-id="rn\d+"/, '');
      const o = { texto: t, onSave: () => {} };
      if (limpio(viejo(t, o)) !== limpio(rnRender(t, o))) { distintas++; ejemplo = ejemplo || t; }
    }
    return { distintas, ejemplo };
  }, VIEJO);
  expect(r).toEqual({ distintas: 0, ejemplo: null });
});

test('ida y vuelta al azar (2000 notas): si nfSeguro dice true, el texto vuelve idéntico', async ({ cmPage: page }) => {
  test.setTimeout(60000);
  const r = await page.evaluate(() => {
    let s = 11; const azar = (n) => { s = (s * 48271) % 2147483647; return s % n; };
    const de = (a) => a[azar(a.length)];
    const trozos = ['a', 'b', ' ', '  ', '*', '**', '_', '__', '`', '{', '}', ':', 'ambar:', 'lectura:', 'cita:', 'fucsia:', '|', ' | ', '!nota ', '!idea', '>', '>> ', '#', '# ', '- ', '1. ', '[] ', '[x] ', '---', ':::', '::: columnas', '+++', '<', '&amp;', '"', '\t', '\u00a0', '\r', '\u0000'];
    const linea = () => (azar(3) ? '' : de(['  ', '    ', '| ', '>> ', '- ', '[ ] ', '> '])) + Array.from({ length: azar(7) }, () => de(trozos)).join('');
    const vivo = document.createElement('div'); vivo.contentEditable = 'true'; document.body.appendChild(vivo);
    const PERMITIDOS = /^(P|BR|H1|H2|H3|UL|OL|LI|BLOCKQUOTE|HR|DIV|SPAN|BUTTON|SVG|PATH|CIRCLE|TABLE|TBODY|TR|TH|TD|B|STRONG|I|EM|U|FONT|CODE)$/;
    let seguras = 0; const malas = [], ajenos = [];
    for (let i = 0; i < 2000; i++) {
      const t = Array.from({ length: 1 + azar(8) }, linea).join('\n');
      const ok = nfSeguro(t);
      vivo.innerHTML = nfAHtml(t);
      vivo.querySelectorAll('*').forEach((e) => { if (!PERMITIDOS.test(e.tagName.toUpperCase()) || [...e.attributes].some((a) => /^on/i.test(a.name))) ajenos.push(e.outerHTML); });
      if (ok) { seguras++; if (nfATexto(vivo) !== t) malas.push(t); }
    }
    vivo.remove();
    return { seguras, malas: malas.slice(0, 3), ajenos: ajenos.slice(0, 3) };
  });
  console.log(`basura al azar: ${r.seguras}/2000 seguras`);
  expect(r.malas).toEqual([]);
  expect(r.ajenos).toEqual([]);
  expect(r.seguras).toBeGreaterThan(200);
});

test('notas comunes: casi todas son seguras; lo que no se puede conservar, no', async ({ cmPage: page }) => {
  test.setTimeout(60000);
  const r = await page.evaluate(() => {
    let s = 5; const azar = (n) => { s = (s * 48271) % 2147483647; return s % n; };
    const de = (a) => a[azar(a.length)];
    const pal = ['el', 'contrato', 'exige', 'forma', '**clave**', '*ojo*', '__objeto__', '{ambar:plazo}', '{lectura:«cita»}', '`art. 5`', '(ver)', '10%', '$ 1.200', '"así"', 'a < b'];
    const fr = () => Array.from({ length: 1 + azar(6) }, () => de(pal)).join(' ') + (azar(10) ? '' : ' ');
    const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    const bloque = () => de([
      () => [de(['# ', '## ', '### ']) + fr()],
      () => [fr()], () => [fr(), fr()], () => [''],
      () => rep(1 + azar(3), () => '- ' + fr()),
      () => ['* ' + fr(), '* ' + fr()],
      () => ['- ' + fr(), '  - ' + fr()],
      () => rep(1 + azar(3), (i) => (i + 1) + '. ' + fr()),
      () => rep(1 + azar(3), () => de(['[] ', '[ ] ', '[x] ']) + fr()),
      () => ['> ' + fr(), '>' + fr()],
      () => ['>> ' + fr(), '  ' + fr(), '  ' + fr()],
      () => ['>> ' + fr()],
      () => ['>> ' + fr(), '  ' + fr(), '  >> ' + fr(), '    ' + fr()],
      () => ['---'],
      () => ['!' + de(['nota', 'idea', 'alerta', 'dato']) + ' ' + fr()],
      () => ['| a | ' + de(pal) + ' |', '| 1 |  |'],
      () => ['::: columnas', '### ' + fr(), '- ' + fr(), '+++', fr(), ':::'],
      () => ['::: columnas', '+++', ':::'],
    ])();
    // Lo único que no se conserva: numeración que no sigue («1. a» y abajo otro «1.»), que la vista renumera.
    const salta = (t) => t.split('\n').some((l, i, a) => i && /^\d+\. /.test(l) && /^\d+\. /.test(a[i - 1]) && parseInt(l, 10) !== parseInt(a[i - 1], 10) + 1);
    let seguras = 0; const fallan = [];
    for (let i = 0; i < 2000; i++) {
      const t = rep(1 + azar(8), bloque).flat().join('\n');
      if (nfSeguro(t)) seguras++; else if (!salta(t)) fallan.push(t);
    }
    return { seguras, fallan: fallan.slice(0, 3) };
  });
  console.log(`notas comunes: ${r.seguras}/2000 seguras`, r.fallan.length ? JSON.stringify(r.fallan) : '');
  expect(r.fallan).toEqual([]);
  expect(r.seguras).toBeGreaterThanOrEqual(1950);
  for (const t of [DEMO, '', 'a\n', '\n\na', '[] a\n[x] b', '3. tres\n4. cuatro', '----', '>> t\n\tx', '#  dos espacios  \n  ## sangrado']) expect(await seguro(page, t), JSON.stringify(t)).toBe(true);
  for (const t of ['a\r\nb', 'a\u00a0b', '|a|b|', '| a |\n|---|\n| 1 |', '1. a\n1. b', '>>sin espacio', '::: columnas\n+++ \n:::']) expect(await seguro(page, t), JSON.stringify(t)).toBe(false);
  expect(await seguro(page, null)).toBe(false);
});

test('lo que se cambia en el HTML editable vuelve como marcas, sin perder texto', async ({ cmPage: page }) => {
  const t = (html) => page.evaluate((h) => { const d = document.createElement('div'); d.innerHTML = h; return nfATexto(d); }, html);
  expect(await t('<p>a<br>b</p><p><br></p>suelto <b>fuerte</b><div>otra</div>')).toBe('a\nb\n\nsuelto **fuerte**\notra');
  expect(await t('<ul><li>a<ul><li>b</li></ul></li></ul>')).toBe('- a\n  - b');
  expect(await t('<p><font color="#fbbf24" face="Newsreader">x</font> <span style="color: rgb(125, 211, 252)">y</span></p>')).toBe('{lectura:{ambar:x}} {celeste:y}');
  expect(await t('<div class="tw"><table><tbody><tr><th>a|b</th><th><div>c</div><div>d</div></th></tr></tbody></table></div>')).toBe('| a∣b | c d |');
  expect(await t('<blockquote>uno<br>dos</blockquote><ul class="todo"><li data-done data-p="[] ">x</li></ul>')).toBe('> uno\n> dos\n[x] x');
});

test('inyección: el texto de la nota nunca se vuelve HTML', async ({ cmPage: page }) => {
  const malo = `<img src=x onerror=window.__x=1> " onmouseover="window.__x=1" '`;
  const textos = [`__${malo}__`, `{ambar:${malo}}`, `{lectura:${malo}}`, `{${malo}:x}`, `!idea ${malo}`, `| ${malo} | ${malo} |`, `::: columnas\n${malo}\n+++\n${malo}\n:::`,
    `>> ${malo}\n  ${malo}\n  !nota ${malo}\n  >> ${malo}\n    ${malo}`, `# ${malo}`, `- ${malo}`, `[] ${malo}`, `> ${malo}`, `\`${malo}\``, `!nota" ${malo}`];
  const r = await page.evaluate(async (ts) => {
    const d = document.createElement('div'); document.body.appendChild(d);
    const malos = [];
    for (const t of ts) for (const h of [rnRender(t, { interactive: false }), nfAHtml(t)]) {
      d.innerHTML = h;
      d.querySelectorAll('*').forEach((e) => { if (e.tagName === 'IMG' || [...e.attributes].some((a) => /^on/i.test(a.name))) malos.push(e.outerHTML); });
    }
    await new Promise((ok) => setTimeout(ok, 200));
    d.remove();
    return { malos, x: window.__x || 0, vuelta: ts.filter((t) => !nfSeguro(t)) };
  }, textos);
  expect(r).toEqual({ malos: [], x: 0, vuelta: [] });
});

test('casillas en una nota con tabla y columnas: se tilda la línea correcta', async ({ cmPage: page }) => {
  const texto = '| a | b |\n| 1 | 2 |\n[] antes\n::: columnas\n[] izquierda\n+++\n| c |\n[] derecha\n:::\n[] después';
  await page.evaluate((t) => { S.notasSalud = [{ id: 'n1', categoria: 'lesiones', titulo: 'Nota', tag: '', fecha: '2026-12-01', texto: t }]; saludNotasOpen(); saludNotasOpenCat('lesiones'); }, texto);
  const casilla = page.locator('#ov-salud-notas .rn-todo-check');
  await casilla.nth(2).click();
  await casilla.nth(1).click();
  expect(await page.evaluate(() => S.notasSalud[0].texto)).toBe(texto.replace('[] derecha', '[x] derecha').replace('[] izquierda', '[x] izquierda'));
  // la casilla sigue al final de la fila, a la derecha del texto
  const fila = page.locator('#ov-salud-notas .rn-todo-item').first();
  const [t, c] = [await fila.locator('.rn-todo-text').boundingBox(), await fila.locator('.rn-todo-check').boundingBox()];
  expect(c.x).toBeGreaterThan(t.x + t.width - 1);
  expect(c.width).toBeLessThanOrEqual(18);
});

test('las vistas previas no muestran las marcas nuevas', async ({ cmPage: page }) => {
  const texto = '!idea La ley {ambar:exige} __forma__\n::: columnas\n| a | b |\n+++\nc\n:::';
  const limpio = 'La ley exige forma\na · b\nc';
  expect(await page.evaluate((t) => rnPlano(t), texto)).toBe(limpio);
  const viejo = '# T\n**a** `__x__` {fucsia:y} |x| ______\n[] b';
  expect(await page.evaluate((t) => rnPlano(t), viejo)).toBe(viejo);
  await page.evaluate((t) => {
    S.notasSalud = [{ id: 'n1', categoria: 'lesiones', titulo: 'S', fecha: '2026-12-01', texto: t }];
    S.notas = [{ id: 'i1', categoria: 'ideas', titulo: 'I', fecha: '2026-12-01', texto: t }];
    S.estudioMaterias = [{ id: 'm1', nombre: 'Materia', anio: '2026' }];
    S.estudioPaginas = [{ id: 'g1', materiaId: 'm1', titulo: 'C', fecha: '2026-12-01', texto: t }];
  }, texto);
  const snip = async (abrir, donde) => { await page.evaluate(abrir); await expect(page.locator(`${donde} .nt-prev-snip`).first()).toHaveText(limpio); };
  await snip(() => saludNotasOpen(), '#ov-salud-notas');
  await snip(() => notasOpen(), '#notas-overlay');
  await snip(() => estudioOpenHome(), '#notas-overlay');
});

test('390 px: la tabla ancha se desliza en su marco y la página no se ensancha', async ({ cmPage: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate((t) => {
    S.notasSalud = [{ id: 'n1', categoria: 'lesiones', titulo: 'Nota', fecha: '2026-12-01', texto: t }];
    saludNotasOpen(); saludNotasOpenCat('lesiones');
  }, DEMO + '\n| uno | dos | tres | cuatro | cinco | seis |\n| 1 | 2 | 3 | 4 | 5 | 6 |');
  const marco = page.locator('#ov-salud-notas .rn-tw').last();
  await expect(marco).toBeVisible();
  const r = await page.evaluate(() => {
    const m = [...document.querySelectorAll('#ov-salud-notas .rn-tw')].pop(), c = document.querySelector('#ov-salud-notas .rn-content');
    const fuera = [...c.querySelectorAll('.rn-tw, .rn-cols, .rn-callout, .rn-toggle')].filter((e) => e.getBoundingClientRect().right > c.getBoundingClientRect().right + 1).length;
    return { marco: m.scrollWidth > m.clientWidth, derecha: c.getBoundingClientRect().right, pagina: document.documentElement.scrollWidth, fuera, cols: getComputedStyle(c.querySelector('.rn-cols')).gridTemplateColumns.split(' ').length };
  });
  expect(r.marco).toBe(true);
  expect(r.derecha).toBeLessThanOrEqual(390);
  expect(r.pagina).toBeLessThanOrEqual(390);
  expect(r.fuera).toBe(0);
  expect(r.cols).toBe(1);
});

// Capturas para mirar a ojo: NF_SHOTS=<carpeta> [NF_MAQUETA=<ruta del html aprobado>].
test('capturas de la nota de demostración', async ({ cmPage: page }) => {
  const dir = process.env.NF_SHOTS;
  test.skip(!dir, 'sin NF_SHOTS');
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const ancho of [1280, 390]) {
    await page.setViewportSize({ width: ancho, height: 2400 });
    await page.evaluate((t) => {
      S.notasSalud = [{ id: 'n1', categoria: 'lesiones', titulo: 'Contratos', fecha: '2026-12-01', texto: t }];
      saludNotasOpen(); saludNotasOpenCat('lesiones');
      document.querySelectorAll('#ov-salud-notas details').forEach((d) => { d.open = true; });
    }, DEMO);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1200);
    await page.locator('#ov-salud-notas .nt-note').first().screenshot({ path: path.join(dir, `app-${ancho}.png`) });
  }
  if (!process.env.NF_MAQUETA) return;
  await page.setViewportSize({ width: 1400, height: 2400 });
  await page.goto('file:///' + process.env.NF_MAQUETA.replace(/\\/g, '/'));
  await page.getByRole('button', { name: /^B\b|burbuja/i }).first().click();
  for (const ancho of [1280, 390]) {
    await page.getByRole('button', { name: String(ancho) }).first().click();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(900);
    await page.locator('#frame').screenshot({ path: path.join(dir, `maqueta-${ancho}.png`) });
  }
});
