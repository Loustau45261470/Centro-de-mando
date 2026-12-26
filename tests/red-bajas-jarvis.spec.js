// Capturas y memoria de JARVIS en la red de bajas: lo que desaparece sin borrarlo se repone; lo olvidado o deshecho por voz no vuelve.
'use strict';
const R = require('../red-bajas.js');
const { test, expect } = require('./support/fixtures');

test('lo que desaparece sin borrarlo vuelve al guardar; «olvidate» no vuelve', async ({ cmPage: p, consoleErrors }) => {
  const guardar = () => p.evaluate(async () => { saveState(); clearTimeout(_fbSaveTid); await _fbDoSave(); });
  const nube = () => p.evaluate(async () => { const s = JSON.parse(await _docStateRaw((await _DOC().get()).data())); return [s.jarvisMemory, s.capturas].map((l) => (l || []).map((x) => x.id)); });
  await p.evaluate(() => {
    S.jarvisMemory = ['uno', 'dos', 'tres'].map((t) => ({ id: 'm-' + t, text: 'Recuerdo ' + t, fecha: '2026-12-01' }));
    S.capturas = ['uno', 'dos'].map((t) => ({ id: 'c-' + t, text: 'Idea ' + t, fecha: '2026-12-01' }));
  });
  await guardar();
  const todo = [['m-uno', 'm-dos', 'm-tres'], ['c-uno', 'c-dos']];
  expect(await nube()).toEqual(todo);
  await p.evaluate(async () => {   // se pierden sin que nadie los borre
    S.jarvisMemory = S.jarvisMemory.filter((x) => x.id !== 'm-uno'); S.capturas = S.capturas.filter((x) => x.id !== 'c-uno');
    _bajasRetomar();   // como un reemplazo que no hizo el usuario
    await _fbDoSave();
  });
  expect(await nube()).toEqual(todo);
  expect(await p.evaluate(() => [S.jarvisMemory.length, S.capturas.length])).toEqual([3, 2]);
  expect(await p.evaluate(() => JARVIS_BRAIN.execute('forget', { search: 'Recuerdo dos' }).ok)).toBe(true);
  await guardar(); await guardar();
  expect(await nube()).toEqual([['m-uno', 'm-tres'], ['c-uno', 'c-dos']]);
  expect(consoleErrors).toEqual([]);
});

test('tienen nombre propio y no cuentan como plata', () => {
  for (const [k, n] of [['capturas|x', '1 idea capturada con JARVIS'], ['jarvisMemory|x', '1 recuerdo de JARVIS']]) {
    expect(R.resumen([k])).toBe(n);
    expect(R.esPrincipal(k)).toBe(false);
  }
});
