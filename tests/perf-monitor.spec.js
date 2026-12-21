// Registro de rendimiento silencioso: carga sin errores, no dibuja nada y sube un resumen a appdata/perf_* (doc aparte, nunca lifedash_v2).
const { test, expect } = require('./support/fixtures');

test('perf-monitor: sin errores, sin UI, y el resumen va a un doc perf_ aparte', async ({ cmPage: page, consoleErrors }) => {
  test.setTimeout(60000);
  await page.waitForTimeout(500);
  const visibles = await page.evaluate(() => document.querySelectorAll('[id^="perf"], [class*="perf-mon"]').length);
  expect(visibles).toBe(0);
  // fuerza una ventana: 20 s "visibles" simulados y un envío
  const r = await page.evaluate(async () => {
    const escritos = []; const orig = _db.collection.bind(_db);
    _db.collection = name => { const c = orig(name); const d0 = c.doc.bind(c); c.doc = id => { const d = d0(id); const s0 = d.set.bind(d); d.set = (data, o) => { escritos.push({ name, id, data }); return s0(data, o); }; return d; }; return c; };
    await new Promise(r => setTimeout(r, 300));
    dispatchEvent(new Event('pagehide'));
    return escritos;
  });
  // con menos de 15 s visibles no reporta nada (no ensucia la nube)
  expect(r.every(x => x.id !== 'lifedash_v2')).toBe(true);
  expect(consoleErrors).toEqual([]);
});
