// T23: la racha de TAREAS del día (S.streak) se quitó de toda la app. El dato guardado queda (no se borra ni se toca en sync),
// pero ya no se calcula ni se muestra: ni píldora, ni logros streak_7/streak_30, ni buff «Metas diarias», ni texto de JARVIS.
// Las rachas de HÁBITOS y de los fondos de Finanzas son otra cosa y siguen.
'use strict';
const { test, expect } = require('./support/fixtures');

const irA = async (page, tab) => {
  await page.click(`.nav-btn[data-tab="${tab}"]`);
  await expect(page.locator(`#tab-${tab}`)).toHaveClass(/active/);
};

test.describe('Racha de tareas del día quitada (T23)', () => {
  test('Vida: no existe la píldora «⚡ N días» ni queda un contenedor vacío en la card de tareas; completar el día no toca S.streak', async ({ cmPage: page, consoleErrors }) => {
    await page.evaluate(() => { S.streak = { count: 4, lastDate: '2000-01-01' }; S.goals[getActiveDate()] = [{ id: 'rt1', text: 'Una tarea', done: true }]; saveState(); renderGoals(); });
    await irA(page, 'vida');
    await expect(page.locator('#streakPill')).toHaveCount(0);
    await expect(page.locator('.streak-pill')).toHaveCount(0);
    expect(await page.locator('#metas-hoy-card').textContent()).not.toMatch(/⚡|\d+ días?\b/);   // la card vive en Planificación (oculta): se lee el DOM, no lo visible
    // «Lista de tareas del día» sigue con su título y su botón
    await expect(page.locator('#metas-hoy-card .card-title')).toContainText('Lista de tareas del día');
    await expect(page.locator('#metas-hoy-card .card-title-acc button')).toHaveCount(1);
    // el día completo ya no sube la racha: el dato guardado queda tal cual
    expect(await page.evaluate(() => S.streak)).toEqual({ count: 4, lastDate: '2000-01-01' });
    expect(await page.evaluate(() => typeof updateStreak)).toBe('undefined');
    expect(consoleErrors).toEqual([]);
  });

  test('Inicio: no hay stat «Racha · días» en JARVIS y el resto de los stats siguen', async ({ cmPage: page, consoleErrors }) => {
    await page.evaluate(() => { S.streak = { count: 9, lastDate: getActiveDate() }; renderJarvisCore(); });
    await irA(page, 'jarvis');
    await expect(page.locator('#tab-jarvis .jstat[data-k="streak"]')).toHaveCount(0);
    await expect(page.locator('#tab-jarvis .jstat')).toHaveCount(5);
    expect(await page.locator('#tab-jarvis .jarvis-sides').innerText()).not.toMatch(/Racha/);
    expect(consoleErrors).toEqual([]);
  });

  test('Modo juego: con S.streak alto no aparece el buff «Metas diarias» (los buffs de hábitos siguen en su lugar)', async ({ cmPage: page, consoleErrors }) => {
    await page.evaluate(async () => { await openGameMode(); });
    const r = await page.evaluate(() => {
      S.streak = { count: 40, lastDate: getActiveDate() };
      gmCheckBuffs();
      return { tipos: GM.buffs_activos.map(b => b.tipo), html: gmRenderBuffs() };
    });
    expect(r.tipos).not.toContain('racha_metas');
    expect(r.html).not.toMatch(/Metas diarias/);
    expect(consoleErrors).toEqual([]);
  });

  test('un estado viejo con streak_7 / streak_30 ya ganados abre Logros sin errores y sin restar a los demás logros', async ({ cmPage: page, consoleErrors }) => {
    const antes = await page.evaluate(() => ACHIEVEMENTS.map(a => a.id));
    expect(antes).not.toContain('streak_7');
    expect(antes).not.toContain('streak_30');
    const r = await page.evaluate(() => {
      S.achievementLog = {
        streak_7: { n: 2, lastDate: '2026-10-01', hwm: 14 },
        streak_30: { n: 1, lastDate: '2026-11-01', hwm: 30 },
        sleep_14: { n: 3, lastDate: '2026-11-10', hwm: 42 },
      };
      S.streak = { count: 30, lastDate: getActiveDate() };
      openAchievements();
      const panel = document.getElementById('ach-overlay');
      const sleep = _achN('sleep_14');
      return { abierto: panel.classList.contains('open'), texto: panel.innerText, sleep, log: Object.keys(S.achievementLog), n: _achCheck().length };
    });
    expect(r.abierto).toBe(true);
    expect(r.texto).not.toMatch(/Disciplinado|Imparable|tareas del día \d+ días seguidos/);
    expect(r.sleep).toBe(3);                       // el otro logro conserva sus ganadas
    expect(r.log).toContain('streak_7');           // la entrada vieja queda en el estado, solo se ignora
    for (const sec of ['vida', 'finanzas', 'salud', 'conocimiento', 'ia']) {
      await page.evaluate((s) => { _achSection = s; renderAchievementsPanel(); }, sec);
    }
    expect(consoleErrors).toEqual([]);
  });

  test('JARVIS: el contexto del cerebro no menciona la racha de metas aunque S.streak tenga una', async ({ cmPage: page, consoleErrors }) => {
    const ctx = await page.evaluate(() => { S.streak = { count: 12, lastDate: getActiveDate() }; return JARVIS_BRAIN.snapshot(); });
    expect(ctx.length).toBeGreaterThan(100);
    expect(ctx).not.toMatch(/RACHA DE METAS|12 días/i);
    expect(consoleErrors).toEqual([]);
  });
});
