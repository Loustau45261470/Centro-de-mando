// Portadas de Libros: dos estilos (Holograma y Clásico) con botón que recuerda la elección, símbolo y color automáticos por
// título o categoría, cambio a mano dentro del libro, títulos largos que no se salen y celular sin desborde. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const LIB = '#ov-libros';

const libro = (id, titulo, x) => Object.assign({ id, titulo, autor: 'Autora de Ejemplo', estado: 'leido', ini: '', fin: '', pt: 0, cat: '', creado: 1, notas: [], frases: [], aplicar: [] }, x);
const LIBROS = [
  libro('a', 'Aprender a invertir', { creado: 9, pt: 4, cat: 'Finanzas', frases: [1, 2, 3].map(n => ({ id: 'f' + n, texto: 'Frase ' + n })), aplicar: [{ id: 'p1', texto: 'x' }, { id: 'p2', texto: 'y', ok: 1 }] }),
  libro('b', 'Un caso difícil', { creado: 8, estado: 'leyendo', cat: 'Derecho' }),
  libro('c', 'Cuentos sueltos', { creado: 7, estado: 'por_leer', autor: '' }),
  libro('d', 'Tratado larguísimo sobre la responsabilidad extracontractual, la interdisciplinariedad y otras cuestiones conexas hoy', { creado: 6, estado: 'leyendo', autor: 'Nombre Compuesto De Una Persona Con Muchísimos Apellidos Ilustres Y Títulos' }),
  libro('e', 'Título <b>raro</b> & "comillas"', { creado: 5, cat: 'Biografía', sim: 'no-existe', col: 'constructor' }),
];
async function abrir(p, items = LIBROS) {
  await p.click('.nav-btn[data-tab="conocimiento"]');
  await p.evaluate(items => { S.libros = { items }; saveState(); Libros.open(); }, items);
  await expect(p.locator(LIB)).toHaveClass(/show/);
}
const tarjeta = (p, id) => p.locator(`${LIB} .lb-card[data-id="${id}"]`);
const guardado = (p, id) => p.evaluate(id => JSON.parse(JSON.stringify(S.libros.items.find(l => l.id === id))), id);

test('arranca en Holograma, el botón pasa a Clásico y la elección queda al reabrir', async ({ cmPage: p, consoleErrors }) => {
  await abrir(p);
  await expect(p.locator(`${LIB} .lb-card .lb-holo`)).toHaveCount(5);
  await p.getByRole('button', { name: 'Clásico' }).click();
  await expect(p.locator(`${LIB} .lb-card .lb-cla`)).toHaveCount(5);
  await expect(p.getByRole('button', { name: 'Clásico' })).toHaveAttribute('aria-pressed', 'true');
  await p.evaluate(() => Libros.open());
  await expect(p.locator(`${LIB} .lb-card .lb-cla`)).toHaveCount(5);
  await expect(p.getByRole('button', { name: 'Holograma' })).toHaveAttribute('aria-pressed', 'false');
  expect(await p.evaluate(() => JSON.stringify(S.libros).includes('holo'))).toBe(false);   // la elección no va a los datos
  expect(consoleErrors).toEqual([]);
});

test('la tarjeta muestra estado, puntaje, categoría y cuentas; símbolo y color salen solos', async ({ cmPage: p }) => {
  await abrir(p);
  const a = tarjeta(p, 'a');
  await expect(a.locator('.lb-estado')).toHaveText('Leído');
  await expect(a.locator('.lb-stars')).toHaveAttribute('aria-label', '4 de 5');
  await expect(a.locator('.lb-led i')).toHaveCount(3);
  await expect(a.locator('.lb-card-sum')).toHaveText('Finanzas · 3 frases · 1 por aplicar');
  const auto = await p.evaluate(() => ['a', 'b', 'c', 'e'].map(id => _lbTapa(S.libros.items.find(l => l.id === id))));
  expect(auto.map(x => x.sim)).toEqual(['dinero', 'balanza', 'libro', 'persona']);   // lo desconocido se trata como automático
  expect(auto[0].col).toBe('verde'); expect(auto[3].col).toBe('rosa');
  await expect(tarjeta(p, 'e').locator('.lb-card-ttl')).toHaveText('Título <b>raro</b> & "comillas"');
});

test('dentro del libro se cambian símbolo y color, quedan guardados y «Auto» los vuelve atrás', async ({ cmPage: p, consoleErrors }) => {
  await abrir(p);
  await tarjeta(p, 'b').click();
  await p.locator('#lb-autor').fill('Sin confirmar');
  await p.getByRole('button', { name: 'Cambiar portada' }).click();
  await p.getByRole('button', { name: 'Fénix' }).click();
  await p.getByRole('button', { name: 'Celeste' }).click();
  expect(await guardado(p, 'b')).toMatchObject({ sim: 'fenix', col: 'celeste', autor: 'Sin confirmar' });
  await expect(p.getByRole('button', { name: 'Fénix' })).toHaveAttribute('aria-pressed', 'true');
  expect(await p.locator('#lb-portada .lb-cv').evaluate(e => e.style.getPropertyValue('--c'))).toBe('#5CC8FF');
  await p.locator('.lb-op-sim[data-v=""]').click();
  await p.locator('.lb-op-col[data-v=""]').click();
  const g = await guardado(p, 'b');
  expect('sim' in g || 'col' in g).toBe(false);
  // El título y el estado se ven en la portada apenas se cambian.
  await p.locator('#lb-titulo').fill('Otro nombre'); await p.locator('#lb-titulo').blur();
  await expect(p.locator('#lb-portada .lb-card-ttl')).toHaveText('Otro nombre');
  await p.selectOption('#lb-estado', 'leido');
  await expect(p.locator('#lb-portada .lb-b')).toHaveClass(/lb-e-leido/);
  expect(consoleErrors).toEqual([]);
});

test('títulos largos entran en la tapa en los dos estilos y nada desborda', async ({ cmPage: p }) => {
  await abrir(p);
  for (const est of ['Holograma', 'Clásico']) {
    await p.getByRole('button', { name: est }).click();
    await p.evaluate(() => document.fonts.ready);
    const r = await p.evaluate(() => [...document.querySelectorAll('#ov-libros .lb-card')].map(c => {
      const q = s => c.querySelector(s), W = q('.lb-cv').clientWidth, t = q('.lb-card-ttl'), m = q('.lb-mo');
      return { id: c.dataset.id, ancho: t.scrollWidth - t.clientWidth, pisa: (t.offsetTop + t.offsetHeight - parseFloat(getComputedStyle(m).top)) / W };
    }));
    r.forEach(x => { expect(x.ancho, est + ' ' + x.id).toBeLessThanOrEqual(1); expect(x.pisa, est + ' ' + x.id).toBeLessThan(0.04); });
    const b = await p.evaluate(() => { const e = document.querySelector('#ov-libros .cm-ov-body'); return e.scrollWidth - e.clientWidth; });
    expect(b).toBeLessThanOrEqual(0);
  }
});

test('con «reducir movimiento» las portadas quedan quietas', async ({ cmPage: p }) => {
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await abrir(p);
  const n = await p.evaluate(() => [...document.querySelectorAll('#ov-libros .lb-card, #ov-libros .lb-card *')].filter(e => getComputedStyle(e).animationName !== 'none').length);
  expect(n).toBe(0);
});
