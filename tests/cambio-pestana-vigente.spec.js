// T25b: los gráficos de patrimonio no se redibujan si nada cambió (renderFinanzasTab + renderAccounts + initNWCharts lo pedían 3 veces
// por visita), y si cambia un dato sí se ven los valores nuevos. Datos inventados, solo en memoria.
'use strict';
const { test, expect } = require('./support/fixtures');

test('Finanzas: pedir el mismo gráfico de patrimonio dos veces no lo redibuja; un saldo nuevo sí', async ({ cmPage: page }) => {
  await page.evaluate(() => {
    S.accounts = [
      { id: 'a1', name: 'Banco', type: 'bank', balance: 4200, currency: 'USD', icon: '🏦' },
      { id: 'a2', name: 'Efectivo', type: 'cash', balance: 650, currency: 'USD', icon: '💵' },
    ];
    S.nwHistory = [{ date: '2026-12-01', value: 4000 }, { date: '2026-12-10', value: 4500 }, { date: '2026-12-20', value: 4850 }];
  });
  await page.locator('.nav-btn[data-tab="finanzas"]').click();
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() => !!nwPieInst && !!nwLineInst)).toBe(true);
  // espías: cuántas veces se vuelve a dibujar la dona y la línea
  const cuenta = () => page.evaluate(() => { updateNWCharts(); updateNWCharts(); return { dona: window.__setDataN || 0, linea: window.__lineUpN || 0 }; });
  await page.evaluate(() => {
    window.__setDataN = 0; window.__lineUpN = 0;
    const sd = nwPieInst.setData; nwPieInst.setData = function () { window.__setDataN++; return sd.apply(this, arguments); };
    const up = nwLineInst.update; nwLineInst.update = function () { window.__lineUpN++; return up.apply(this, arguments); };
  });
  // sin cambios: ni dona ni línea
  const a = await cuenta();
  expect(a.dona).toBe(0); expect(a.linea).toBe(0);
  // cambia un saldo: se redibuja UNA vez y el número nuevo se ve
  await page.evaluate(() => { S.accounts[0].balance = 5200; });
  const b = await cuenta();
  expect(b.dona).toBe(1); expect(b.linea).toBe(1);
  await expect.poll(() => page.evaluate(() => nwPieInst && document.getElementById('nwPieChart').getAttribute('aria-label'))).toContain('5.200');
  // cambia el historial: la línea se redibuja con el dato nuevo
  await page.evaluate(() => { S.nwHistory.push({ date: '2026-12-21', value: 5900 }); });
  const c = await cuenta();
  expect(c.linea).toBe(2);
  expect(await page.evaluate(() => nwLineInst.data.datasets[0].data.slice(-1)[0])).toBe(5900);
});
