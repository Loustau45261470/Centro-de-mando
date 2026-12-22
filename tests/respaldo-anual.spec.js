// Exportar respaldo (speed-dial.js) con el archivo por año: si falta cargar un año archivado, no baja un respaldo incompleto.
'use strict';
const { test, expect } = require('./support/fixtures');

test('con un año archivado sin cargar, exportar avisa y no descarga nada; con todo cargado descarga el estado completo', async ({ cmPage, consoleErrors }) => {
  const bajadas = [];
  cmPage.on('download', (d) => bajadas.push(d.suggestedFilename()));

  await cmPage.evaluate(() => { window.__completoReal = CMAnual.completo; CMAnual.completo = () => false; window._anualFaltan = () => ['2025']; _sdExportBackup(); });
  await expect(cmPage.locator('#toast .ts').filter({ hasText: 'Faltan cargar los datos de 2025: el respaldo saldría incompleto' }).first()).toBeVisible();
  await cmPage.waitForTimeout(800);
  expect(bajadas).toEqual([]);

  const [d] = await Promise.all([cmPage.waitForEvent('download'), cmPage.evaluate(() => { CMAnual.completo = window.__completoReal; _sdExportBackup(); })]);
  expect(d.suggestedFilename()).toMatch(/^lifedash-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const txt = require('fs').readFileSync(await d.path(), 'utf8');
  expect(JSON.parse(txt).transactions.length).toBe(await cmPage.evaluate(() => S.transactions.length));
  expect(consoleErrors).toEqual([]);
});
