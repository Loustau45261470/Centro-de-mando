'use strict';
const { test, expect } = require('./support/fixtures');

// T6: el equipo con el Modo juego ya cargado pisaba appdata/playerstate entero y borraba lo marcado en el otro.
// "Otro equipo" = cambios hechos directo sobre el documento de la nube del mock, sin pasar por GM.

const sinPendiente = p => expect.poll(() => p.evaluate(() => localStorage.getItem('_gmPending')), { timeout: 10000 }).toBeNull();

async function abrir(p) {
  await p.evaluate(() => openGameMode());
  await sinPendiente(p);   // el primer guardado (el de abrir) ya subió
}
const hoy = p => p.evaluate(() => getActiveDate());
const nube = p => p.evaluate(async () => JSON.parse((await _GM_DOC().get()).data().state));
const otroEquipoMarca = (p, marcas) => p.evaluate(async m => {
  const st = JSON.parse((await _GM_DOC().get()).data().state), d = getActiveDate();
  st.espiritu_vinculos_log[d] = Object.assign({}, st.espiritu_vinculos_log[d], m);
  await _GM_DOC().set({ state: JSON.stringify(st), _savedAt: Date.now() }, { merge: true });
}, marcas);
const marcar = (p, key) => p.evaluate(k => gmToggleEV(k), key);
const casilla = (p, key) => p.locator(`#tab-game input[onchange*="'${key}'"]`);

test.describe('Modo juego entre dos equipos', () => {
  test('lo marcado en el otro equipo no se borra al guardar, se ve en pantalla y suma XP una sola vez', async ({ cmPage: p }) => {
    await abrir(p);
    const d = await hoy(p);
    await otroEquipoMarca(p, { novia_gesto: true, reflexion: true });
    await marcar(p, 'mision');
    await sinPendiente(p);

    const n = await nube(p);
    expect(n.espiritu_vinculos_log[d]).toEqual({ mision: true, novia_gesto: true, reflexion: true });
    expect(n.skills.fe.xp).toBe(20);            // mision 5 + reflexion 15
    expect(n.skills.buen_novio.xp).toBe(10);
    expect(n.cats.espiritu.xp).toBe(20);
    expect(n.cats.vinculos.xp).toBe(10);
    await expect(casilla(p, 'novia_gesto')).toBeChecked();
    await expect(casilla(p, 'reflexion')).toBeChecked();
    await expect(casilla(p, 'mision')).toBeChecked();

    await marcar(p, 'lectura');                 // segundo guardado: nada se duplica
    await sinPendiente(p);
    expect((await nube(p)).cats.espiritu.xp).toBe(25);
  });

  test('una marca quitada no revive: ni la quitada acá ni la quitada en el otro equipo', async ({ cmPage: p }) => {
    await abrir(p);
    const d = await hoy(p);
    await marcar(p, 'mision');
    await marcar(p, 'lectura');
    await sinPendiente(p);

    await otroEquipoMarca(p, { lectura: false });   // quitada allá; acá sigue cargada como marcada
    await marcar(p, 'mision');                      // quitada acá
    await sinPendiente(p);

    const n = await nube(p);
    expect(n.espiritu_vinculos_log[d]).toEqual({ mision: false, lectura: false });
    expect(n.cats.espiritu.xp).toBe(0);             // no queda el máximo viejo
    await expect(casilla(p, 'lectura')).not.toBeChecked();
    await expect(casilla(p, 'mision')).not.toBeChecked();
  });

  for (const reabrir of [false, true]) {
    test('la nube guardó pero acá llegó un error: lo que se cambia después manda' + (reabrir ? ' (también al reabrir)' : ''), async ({ cmPage: p }) => {
      await abrir(p);
      const d = await hoy(p);
      const conError = async key => {   // se escribe de verdad, pero la confirmación se pierde
        await p.evaluate(() => { const tx = _db.runTransaction.bind(_db); window.__cortes = 0;
          _db.runTransaction = fn => { _db.runTransaction = tx; return tx(fn).then(() => { window.__cortes = 1; throw new Error('unavailable'); }); }; });
        await marcar(p, key);
        await p.waitForFunction(() => window.__cortes === 1, null, { timeout: 10000 });
      };
      await otroEquipoMarca(p, { reflexion: true });
      await conError('mision');                      // marcada: llegó a la nube
      expect((await nube(p)).espiritu_vinculos_log[d].mision).toBe(true);
      await marcar(p, 'mision');                    // y se quita antes del reintento
      if (reabrir) { await p.evaluate(async () => { clearTimeout(_gmSaveTid); GM = null; await gmLoad(); gmRunEngine(); gmSave(); }); }
      await sinPendiente(p);
      expect((await nube(p)).espiritu_vinculos_log[d]).toMatchObject({ mision: false, reflexion: true });
      await conError('mision');                      // al revés: marcada y confirmada a medias, quitada y vuelta a poner
      await marcar(p, 'mision');
      await marcar(p, 'mision');
      await sinPendiente(p);
      expect((await nube(p)).espiritu_vinculos_log[d]).toMatchObject({ mision: true, reflexion: true });
      expect(await p.evaluate(() => GM.espiritu_vinculos_log[getActiveDate()].mision)).toBe(true);
    });
  }

  test('sin señal: queda pendiente y visible, se reintenta, y la quitada no revive al recargar el modo juego', async ({ cmPage: p, consoleErrors }) => {
    await abrir(p);
    const d = await hoy(p);
    await marcar(p, 'mision');
    await sinPendiente(p);

    await p.evaluate(() => { window.__tx = _db.runTransaction; _db.runTransaction = () => Promise.reject(new Error('unavailable')); });
    await marcar(p, 'mision');                      // quitada sin señal
    await expect.poll(() => consoleErrors.filter(t => t.includes('[modo juego]')).length, { timeout: 10000 }).toBe(1);
    expect(await p.evaluate(() => [localStorage.getItem('_gmPending'), JSON.parse(localStorage.getItem('gamemode_v1')).espiritu_vinculos_log[getActiveDate()].mision]))
      .toEqual(['1', false]);

    await otroEquipoMarca(p, { novia_gesto: true });   // la nube todavía tiene la versión vieja de "mision"
    // Se cierra y se vuelve a abrir el modo juego sin haber subido nada.
    await p.evaluate(async () => { _db.runTransaction = window.__tx; GM = null; await gmLoad(); });
    expect(await p.evaluate(() => GM.espiritu_vinculos_log[getActiveDate()])).toEqual({ mision: false, novia_gesto: true });
    await p.evaluate(() => window.dispatchEvent(new Event('online')));
    await sinPendiente(p);
    expect((await nube(p)).espiritu_vinculos_log[d]).toEqual({ mision: false, novia_gesto: true });
    consoleErrors.length = 0;
  });

  test('lo que se toca mientras el guardado está en vuelo no se pierde', async ({ cmPage: p }) => {
    await abrir(p);
    const d = await hoy(p);
    await p.evaluate(() => {
      const tx = _db.runTransaction.bind(_db);
      let soltar; const freno = new Promise(r => { soltar = r; });
      window.__soltar = soltar;
      _db.runTransaction = fn => tx(fn).then(async v => { window.__escrito = true; await freno; return v; });
    });
    await marcar(p, 'mision');
    await p.waitForFunction(() => window.__escrito);
    await marcar(p, 'mision');                      // se arrepiente antes de que confirme
    await marcar(p, 'padres_gesto');
    await p.evaluate(() => window.__soltar());
    await sinPendiente(p);
    expect((await nube(p)).espiritu_vinculos_log[d]).toEqual({ mision: false, padres_gesto: true });
  });
});
