// Nombres que escribe el usuario (cuenta, objetivo trimestral) con código dentro: se muestran como texto, nunca se ejecutan.
// Mismo patrón que «las tarjetas de rutinas muestran como texto…» de tanda7-b.spec.js.
'use strict';
const { test, expect } = require('./support/fixtures');

const XSS = '<img src=x onerror="window.__xss=1">Caja';
const TRIM = 't4-2026';

async function sembrar(page) {
  await page.evaluate(({ XSS, TRIM }) => {
    window.getActiveDate = () => '2026-11-10';
    S.accounts = [{ id: 'a-xss', name: XSS, type: 'bank', balance: 100, currency: 'USD', icon: '🏦' }];
    const qo = S.quarterlyObjectives;
    if (!qo.periods.find(p => p.id === TRIM)) qo.periods.push({ id: TRIM, label: 'T4 2026', flat: false, note: null, objectives: [] });
    qo.activePeriod = TRIM;
    const per = qo.periods.find(p => p.id === TRIM);
    per.objectives = [
      { id: 9001, text: XSS, done: false, category: 'Vida', link: null },
      { id: 9002, text: 'Juntar plata', done: false, category: 'Vida', link: { type: 'finance', metric: 'cuenta', accountId: 'a-xss', target: 1000 } },
    ];
    S.monthlyGoals = {};
  }, { XSS, TRIM });
}

test.describe('nombres con código se muestran como texto', () => {
  test('cuentas: la lista y los selectores de Finanzas muestran el nombre literal', async ({ cmPage: page, consoleErrors }) => {
    let alerta = false; page.on('dialog', d => { alerta = true; d.dismiss(); });
    await sembrar(page);
    await page.click('.nav-btn[data-tab="finanzas"]');
    await page.evaluate(() => { renderAccounts(); });
    await expect(page.locator('#accountList .account-name')).toHaveText(XSS);
    await expect(page.locator('#accountList img')).toHaveCount(0);
    // Selects: mover plata (origen y destino) y el de fondos
    await page.evaluate(() => { openMoveMoney(); populateAccountSelects(); });
    for (const id of ['moveFrom', 'moveTo', 'fundAccount']) {
      await expect(page.locator(`#${id} option[value="a-xss"]`)).toContainText(XSS);
      await expect(page.locator(`#${id} img`)).toHaveCount(0);
    }
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    expect(alerta).toBe(false);
    expect(consoleErrors).toEqual([]);
  });

  test('objetivos: el texto del objetivo, su avance con cuenta y el selector de cuenta salen como texto', async ({ cmPage: page, consoleErrors }) => {
    let alerta = false; page.on('dialog', d => { alerta = true; d.dismiss(); });
    await sembrar(page);
    await page.click('.nav-btn[data-tab="vida"]');
    await page.evaluate(() => { renderQuarterlyObjectives(); });
    const lista = page.locator('#tab-vida');
    await expect(lista.locator('.qobj-item-text', { hasText: 'onerror' })).toHaveText(XSS);
    await expect(lista.locator('.qobj-link-label', { hasText: 'onerror' })).toContainText(XSS);
    await expect(lista.locator('.qobj-item img')).toHaveCount(0);
    // Selector de cuentas del vínculo financiero (se arma como HTML y se inyecta en el modal)
    const sel = await page.evaluate(() => {
      const d = document.createElement('div'); d.innerHTML = qobjFinanceSubFieldsHTML('x', 'cuenta', null);
      return { imgs: d.querySelectorAll('img').length, opt: d.querySelector('option').textContent };
    });
    expect(sel.imgs).toBe(0);
    expect(sel.opt).toContain(XSS);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    expect(alerta).toBe(false);
    expect(consoleErrors).toEqual([]);
  });
});
