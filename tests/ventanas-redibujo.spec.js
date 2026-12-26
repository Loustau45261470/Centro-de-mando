// Cuotas y Cursada abiertas se enteran solas de lo que llega del otro equipo (por _applyRemoteState), sin cerrarse, sin mover el scroll
// y sin perder lo escrito. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

const llega = (page, cambio) => page.evaluate((f) => {
  clearTimeout(_fbSaveTid); window._fbSave = () => {};   // un guardado en espera contra la nube de prueba (sin lo del otro equipo) lo desharía
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o); _applyRemoteState(JSON.stringify(o), Date.now());
}, String(cambio));
const scroll = (page, ov) => page.evaluate((i) => document.querySelector(`#${i} .cm-ov-body`).scrollTop, ov);
const bajar = (page, ov) => page.evaluate((i) => { const b = document.querySelector(`#${i} .cm-ov-body`); b.scrollTop = 60; return b.scrollTop; }, ov);

// ── Cuotas ──
async function cuotas(page) {
  await page.click('.nav-btn[data-tab="finanzas"]');
  await expect(page.locator('#tab-finanzas')).toHaveClass(/active/);
  await page.setViewportSize({ width: page.viewportSize().width, height: 500 });
  await page.evaluate(() => {
    window.getActiveDate = () => '2026-11-28'; window.saveState = () => {};
    S.accounts = [{ id: 'banco', name: 'Banco', type: 'bank', balance: 5000000, currency: 'ARS', icon: '🏦' }];
    S.cards = [{ id: 'visa', name: 'Visa', limit: 5000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'banco' }];
    S.transactions = []; S.cardPayments = []; S.cardDues = []; S.moves = [];
    S.cardCharges = ['Heladera', 'Notebook', 'Silla', 'Mesa'].map((name, i) => ({ id: 'q' + i, cardId: 'visa', date: '2026-11-0' + (i + 1), amount: 1200000, mode: 'nowInst', installments: 12, name, category: '' }));
    renderFinanzasTab();
  });
  await page.locator('#ccCuotasOpen').click();
  await expect(page.locator('#ov-cuotas')).toHaveClass(/show/);
}

test('Cuotas abierta: el pago y la compra nueva del otro equipo se ven solos, sin mover el scroll ni animar el total', async ({ cmPage: page }) => {
  await cuotas(page);
  const ck = page.locator('#ov-cuotas .cq-row[data-charge-id="q0"] .cq-ck');
  await expect(page.locator('#cq-total')).toHaveText('$4.800.000');
  await ck.focus();
  const top = await bajar(page, 'ov-cuotas');
  expect(top).toBeGreaterThan(0);
  // Se anota cada texto por el que pasa el total: sin conteo, solo el final.
  await page.evaluate(() => {
    window.__tot = [];
    new MutationObserver(() => { const t = document.getElementById('cq-total'); if (t && window.__tot.at(-1) !== t.textContent) window.__tot.push(t.textContent); })
      .observe(document.getElementById('cq-host'), { childList: true, subtree: true, characterData: true });
  });
  await llega(page, (s) => { s.cardPayments.push({ id: 'auto:visa:2026-12-10', key: 'auto:visa:2026-12-10', cardId: 'visa', date: '2026-12-10', amount: 400000, accountId: 'banco', kind: 'auto', via: 'cuotas' }); });
  await expect(ck).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#cq-total')).toHaveText('$4.400.000');
  expect(await page.evaluate(() => window.__tot)).toEqual(['$4.400.000']);
  await expect(page.locator('#ov-cuotas')).toHaveClass(/show/);
  expect(await scroll(page, 'ov-cuotas')).toBe(top);
  await expect(ck).toBeFocused();
  await llega(page, (s) => { s.cardCharges.push({ id: 'q9', cardId: 'visa', date: '2026-11-09', amount: 600000, mode: 'nowInst', installments: 6, name: 'Cama', category: '' }); });
  await expect(page.locator('#ov-cuotas .cq-row')).toHaveCount(5);
});

test('Cuotas cerrada: un cambio remoto no la abre', async ({ cmPage: page }) => {
  await cuotas(page);
  await page.locator('#ov-cuotas .cm-ov-close').click();
  await llega(page, (s) => { s.cardCharges.pop(); });
  await expect(page.locator('#ov-cuotas')).not.toHaveClass(/show/);
});

// ── Cursada ──
async function cursada(page) {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 12, 0));
  await page.setViewportSize({ width: page.viewportSize().width, height: 500 });
  await page.evaluate(() => {
    window.saveState = () => {};
    S.cursada = Array.from({ length: 12 }, (_, i) => ({ id: 'c' + i, tipo: 'clase', materia: 'Materia ' + i, titulo: 'Clase ' + i, fecha: '2026-12-' + (21 + (i % 9)), hora: '10:00', repeat: 'weekly', done: false, doneEl: null, hechas: 0 }));
    Cursada.open();   // desde otra pestaña, como al tocar la clase en el planner
  });
  await expect(page.locator('#ov-cursada')).toHaveClass(/show/);
}
const fila = (page, id) => page.locator(`#ov-cursada .curs-row:has(#curs-chk-${id})`);

test('Cursada abierta: lo marcado en el otro equipo se ve solo, sin perder el alta a medio escribir ni el scroll', async ({ cmPage: page }) => {
  await cursada(page);
  await page.fill('#curs-titulo', 'Consigna a medias');
  await page.check('#curs-repeat');
  await page.locator('#curs-titulo').evaluate((e) => e.blur());
  const top = await bajar(page, 'ov-cursada');
  expect(top).toBeGreaterThan(0);
  await llega(page, (s) => { Object.assign(s.cursada[0], { fecha: '2026-12-28', hechas: 1 }); });
  await expect(fila(page, 'c0')).toContainText('28/12');
  await expect(page.locator('#curs-titulo')).toHaveValue('Consigna a medias');
  await expect(page.locator('#curs-repeat')).toBeChecked();
  expect(await scroll(page, 'ov-cursada')).toBe(top);
  await expect(page.locator('#ov-cursada')).toHaveClass(/show/);
});

test('Cursada en edición: la fila a medio escribir queda, el resto se actualiza y al guardar no se pisa lo de allá', async ({ cmPage: page }) => {
  await cursada(page);
  await fila(page, 'c1').locator('button', { hasText: '✎' }).click();
  await page.fill('#curs-e-titulo', 'Título de acá');
  await page.locator('#curs-e-titulo').evaluate((e) => e.blur());
  await llega(page, (s) => { s.cursada[1].hora = '18:30'; Object.assign(s.cursada[2], { fecha: '2026-12-30', hechas: 1 }); });
  await expect(fila(page, 'c2')).toContainText('30/12');
  await expect(page.locator('#curs-e-titulo')).toHaveValue('Título de acá');
  await page.locator('#ov-cursada button', { hasText: 'Guardar' }).click();
  expect(await page.evaluate(() => [S.cursada[1].titulo, S.cursada[1].hora])).toEqual(['Título de acá', '18:30']);
});

test('Cursada en edición y el ítem se borra allá: lo escrito no desaparece y guardar avisa', async ({ cmPage: page }) => {
  await cursada(page);
  await page.evaluate(() => { window.__t = []; window.showToast = (m) => window.__t.push(String(m)); });
  await fila(page, 'c1').locator('button', { hasText: '✎' }).click();
  await page.fill('#curs-e-titulo', 'Título de acá');
  await page.locator('#curs-e-titulo').evaluate((e) => e.blur());
  await llega(page, (s) => { s.cursada.splice(1, 1); });
  await expect(page.locator('#ov-cursada')).toContainText('Pendientes (11)');
  await expect(page.locator('#curs-e-titulo')).toHaveValue('Título de acá');
  await page.locator('#ov-cursada button', { hasText: 'Guardar' }).click();
  await expect.poll(() => page.evaluate(() => window.__t)).toContain('Este ítem se borró en el otro equipo');
  await page.locator('#ov-cursada button', { hasText: 'Cancelar' }).click();
  await expect(page.locator('#curs-e-titulo')).toHaveCount(0);
});

test('Cursada en edición y se toca la casilla vieja de otra fila: no se pierde lo escrito', async ({ cmPage: page }) => {
  await cursada(page);
  await fila(page, 'c1').locator('button', { hasText: '✎' }).click();
  await page.fill('#curs-e-titulo', 'Título de acá');
  await page.evaluate(() => { window._redibujarRemoto = () => {}; });
  await llega(page, (s) => { Object.assign(s.cursada[2], { fecha: '2026-12-30', hechas: 1 }); });
  await fila(page, 'c2').locator('.curs-row-chk').click();
  await expect(fila(page, 'c2')).toContainText('30/12');
  await expect(page.locator('#curs-e-titulo')).toHaveValue('Título de acá');
});

// El redibujo en espera corre al salir del campo, justo entre apretar y soltar el botón: «Guardar» tiene que andar igual.
test('Cursada en edición con el cursor en el campo: llega un cambio y «Guardar» responde al primer clic', async ({ cmPage: page }) => {
  await cursada(page);
  await fila(page, 'c1').locator('button', { hasText: '✎' }).click();
  await page.fill('#curs-e-titulo', 'Título de acá');
  await llega(page, (s) => { Object.assign(s.cursada[2], { fecha: '2026-12-30', hechas: 1 }); });
  await page.locator('#ov-cursada button', { hasText: 'Guardar' }).click({ delay: 150 });
  await expect.poll(() => page.evaluate(() => S.cursada[1].titulo)).toBe('Título de acá');
  await expect(fila(page, 'c2')).toContainText('30/12');
});

// El cambio del otro equipo no siempre llega como aviso: también entra al combinar un guardado propio (_fbDoSave).
test('Cuotas abierta: el pago del otro equipo también se ve si entra al combinar un guardado de acá', async ({ cmPage: page }) => {
  await page.evaluate(() => { window.__guardar = saveState; });
  await cuotas(page);
  const ck = page.locator('#ov-cuotas .cq-row[data-charge-id="q0"] .cq-ck');
  await expect(ck).toHaveAttribute('aria-checked', 'false');
  const rama = await page.evaluate(async () => {
    __guardar(); clearTimeout(_fbSaveTid); await _fbDoSave();
    const otro = JSON.parse(JSON.stringify(_lastSyncedState));
    otro.cardPayments.push({ id: 'auto:visa:2026-12-10', key: 'auto:visa:2026-12-10', cardId: 'visa', date: '2026-12-10', amount: 400000, accountId: 'banco', kind: 'auto', via: 'cuotas' });
    await _DOC().set({ stateZ: await _comprimirEstado(JSON.stringify(otro)), fmt: 2, _wid: 'otro-equipo', _savedAt: Date.now() + 1, _dev: 'PC de prueba' }, { merge: true });
    (S.sleepLog || (S.sleepLog = {}))['2026-11-20'] = { hours: 8, quality: 4 };
    __guardar(); clearTimeout(_fbSaveTid); await _fbDoSave();
    return [JSON.parse(localStorage.getItem('_saveDiag'))[0].branch, S.cardPayments.length];
  });
  expect(rama).toEqual(['merge3way', 1]);
  await expect(ck).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#cq-total')).toHaveText('$4.400.000');
});
