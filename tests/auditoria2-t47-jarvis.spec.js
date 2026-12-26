// T47: nada de lo que guardó el usuario en JARVIS (memorias, ideas capturadas) se borra solo; a la IA van las más nuevas. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

// T.remoto(cambio): S queda como después de combinar con el otro equipo, con _mergeStates de verdad (S se reemplaza entero).
const preparar = (page) => page.evaluate(() => {
  localStorage.removeItem('jarvis_audit_v1');
  window.saveState = () => {};
  const clon = (o) => JSON.parse(JSON.stringify(o));
  window.T = { remoto: (cambio) => { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); } };
  const lista = (p, n) => Array.from({ length: n }, (_, i) => ({ id: p + i, text: p + '-texto-' + i + '.', fecha: '2026-12-01' }));
  S.jarvisMemory = lista('mem', 40);
  S.capturas = lista('cap', 100);
  T.remoto((s) => {
    s.jarvisMemory.push({ id: 'memOtro', text: 'memoria del celular', fecha: '2026-12-20' });
    s.capturas.push({ id: 'capOtro', text: 'idea del celular', fecha: '2026-12-20' });
  });
});
const voz = (page, accion, datos) => page.evaluate(([a, d]) => JARVIS_BRAIN.execute(a, d), [accion, datos || {}]);
const ids = (page, clave) => page.evaluate((c) => S[c].map((x) => x.id), clave);

test('T47 guardar una memoria o una idea no borra las más viejas', async ({ cmPage }) => {
  await preparar(cmPage);
  await voz(cmPage, 'remember', { text: 'memoria nueva' });
  await voz(cmPage, 'capture', { text: 'idea nueva' });
  const mem = await ids(cmPage, 'jarvisMemory'), cap = await ids(cmPage, 'capturas');
  expect([mem.length, mem.includes('mem0'), mem.includes('memOtro')]).toEqual([42, true, true]);
  expect([cap.length, cap.includes('cap0'), cap.includes('capOtro')]).toEqual([102, true, true]);
});

test('T47 «undo» de un olvido con más de 40 memorias: vuelve y no se lleva ninguna', async ({ cmPage }) => {
  await preparar(cmPage);
  await voz(cmPage, 'forget', { search: 'mem-texto-7.' });
  await voz(cmPage, 'undo_last');
  const mem = await ids(cmPage, 'jarvisMemory');
  expect([mem.length, mem.includes('mem0'), mem.includes('mem7')]).toEqual([41, true, true]);
});

test('T47 a la IA van solo las 40 memorias y 100 ideas más nuevas; en el estado quedan todas', async ({ cmPage }) => {
  await preparar(cmPage);
  await voz(cmPage, 'remember', { text: 'memoria nueva' });
  await voz(cmPage, 'capture', { text: 'idea nueva' });
  const r = await cmPage.evaluate(() => {
    const bloque = JARVIS_BRAIN.snapshot().split('MEMORIA DE JARVIS:\n')[1].split('\n\n')[0].split('\n').filter((l) => l.startsWith('  - ['));
    const mem = JARVIS_BRAIN.query({ area: 'memory' }).items, cap = JARVIS_BRAIN.query({ area: 'capturas' }).items;
    return { bloque: bloque.length, primera: bloque[0], ultima: bloque[bloque.length - 1], mem: mem.length, memUlt: mem[mem.length - 1].text,
      cap: cap.length, capUlt: cap[cap.length - 1].text, total: [S.jarvisMemory.length, S.capturas.length] };
  });
  expect(r).toEqual({ bloque: 40, primera: '  - [2026-12-01] mem-texto-2.', ultima: expect.stringContaining('memoria nueva'), mem: 40, memUlt: 'memoria nueva',
    cap: 100, capUlt: 'idea nueva', total: [42, 102] });
});
