'use strict';
// Mis tenencias está repartida en subpestañas: abre la que tiene lo que la prueba necesita ver o tocar.
const subpestana = (page, k) => page.locator(`#cov-pane-tenencias .cm-subs [data-sub="${k}"]`).click();
module.exports = { subpestana };
