// S1 (21/12): mientras las pantallas no lean lo archivado, nadie puede mover un año al archivo — ni desde el cartel de espacio
// ni desde la consola. El aviso de espacio sigue apareciendo, sin oferta de «Archivar <año>».
const { test, expect } = require('./support/fixtures');

test('archivar está cerrado: no mueve nada y avisa', async ({ cmPage, consoleErrors }) => {
  const r = await cmPage.evaluate(async () => {
    const tx = (id, date) => ({ id, date, name: 'mov ' + id, type: 'expense', amount: 5, currency: 'ARS', accountId: 'acc-main' });
    S.transactions = [tx('t-2025-a', '2025-03-01'), tx('t-2026-a', '2026-11-01')];
    const res = await CMArchivo.archivar(2025, { sinConfirmar: true });
    const res2 = await archivarAno(2025);
    return { res, res2, ids: S.transactions.map(t => t.id) };
  });
  expect(r.res).toEqual({ ok: false, motivo: 'cerrado' });
  expect(r.res2).toEqual({ ok: false, motivo: 'cerrado' });
  expect(r.ids).toEqual(['t-2025-a', 't-2026-a']);
  await expect(cmPage.locator('#toast .ts').filter({ hasText: 'no se movió nada' }).first()).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test('el cartel de espacio avisa pero no ofrece archivar', async ({ cmPage, consoleErrors }) => {
  await cmPage.evaluate(() => {
    const tx = (id, date) => ({ id, date, name: 'mov ' + id, type: 'expense', amount: 5, currency: 'ARS', accountId: 'acc-main' });
    S.transactions = [tx('t-2025-a', '2025-03-01'), tx('t-2026-a', '2026-11-01')];
    CMArchivo.alertaCritica();
  });
  const b = cmPage.locator('#archivo-banner.abierto');
  await expect(b).toBeVisible();
  await expect(b).toContainText('No se puede guardar en la nube');
  await expect(b).toContainText('siguen guardados');
  await expect(b.locator('button')).toHaveCount(1);
  await expect(b).not.toContainText('Archivar');
  await b.locator('.ab-x').click();
  await expect(b).toBeHidden();
  expect(consoleErrors).toEqual([]);
});
