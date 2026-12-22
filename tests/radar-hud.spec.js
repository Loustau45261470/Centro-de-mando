// Radar v3 · V0 · base HUD compartida (radar-hud.js + radar-a.css).
// Página de prueba servida por Playwright (page.route) que carga SOLO esos dos archivos del repo: nada de la app, nada de red.
// Cubre: helpers de formato, aislamiento del CSS (todo bajo #rda, clases rda-, keyframes rda-), piezas HUD (dial LED, medidor,
// línea que se dibuja), interacciones (pestañas, desplegable, «i», tooltip, regla de medición, descargas, aviso),
// 390 px sin desborde y movimiento reducido (todo quieto).
'use strict';
const { test, expect } = require('@playwright/test');

test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'una sola vez: fija su propio viewport'); });

const PAGINA = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/radar-a.css">
<style>:root{--sans:'Geist',sans-serif;--mono:var(--sans)}body{margin:0;background:#020508;color:#EDF4FF;font-family:var(--sans)}.wrap{max-width:1240px;margin:0 auto;padding:20px 10px}</style>
</head><body><div class="wrap">
<div class="rda-pn" id="fuera" style="--a:#f00">fuera de #rda: sin estilos del Radar</div>
<div id="rda"><div class="rda-apw"><div class="rda-halo"></div><div class="rda-ap" id="ap" style="--c2:var(--lux)">
  <div class="rda-hd"><b>Base HUD</b><span class="rda-live">EN VIVO</span></div>
  <div id="tabs"></div>
  <div class="rda-g rda-mt" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr))">
    <div class="rda-pn" style="--a:var(--ok)" id="dial"></div>
    <div class="rda-pn" style="--a:var(--cy-hi)" id="medidores"></div>
    <div class="rda-pn" style="--a:var(--lux);grid-column:1/-1" id="linea"></div>
  </div></div></div></div>
</div>
<script src="/radar-hud.js"></script>
<script>
window.llamadas = [];
addEventListener('load', function () {
  const H = window.RadarHUD, $ = (s, r) => (r || document).querySelector(s);
  $('#tabs').innerHTML = '<div class="rda-row">' + H.sw([['a', 'Resumen'], ['b', 'Números'], ['c', 'Valuación']], 'a') +
    H.ddHTML([['Resultados', [['pe', 'P/E TTM', 'Precio sobre ganancia']]], ['Flujo de caja', [['pf', 'P/FCF', 'Precio sobre caja libre', 'Sin caja libre en bancos']]]], 'pe', { pre: 'Múltiplo · ' }) + '</div>';
  H.swInit($('#tabs .rda-sw'), k => window.llamadas.push('sw:' + k));
  H.ddInit($('#tabs'), k => window.llamadas.push('dd:' + k));
  $('#dial').innerHTML = '<div class="rda-pt"><span>Inversores</span>' + H.info('Dato <b>inventado</b>.') + '</div>' + H.holoDial(92, .68, '#3BA4FF', '<b>68%</b><small>EN MANOS</small>', { n: 36 }) + H.srcl('prueba');
  const peq = t => '<small>' + t + '</small>';
  $('#medidores').innerHTML = '<div class="rda-pt"><span>Medidores</span></div><div class="rda-s3" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">' +
    '<div>' + peq('Percentil') + '<b class="rda-up">72</b></div><div>' + peq('Trimestres') + '<b>14</b></div><div>' + peq('Caída') + '<b class="rda-dn">−18,5%</b></div></div>';
  let v = 100, a = 7; const r = () => { a = (a * 16807) % 2147483647; return a / 2147483647; }, pts = [];
  for (let i = 0; i < 90; i++) { v *= 1 + (r() - .46) * .035; pts.push({ v, i }); }
  $('#linea').innerHTML = '<div id="chart" style="min-height:240px"></div>';
  H.lineChart($('#chart'), { pts, h: 240, scan: true, fy: x => H.nf(x, 0), fx: p => 'D' + p.i, tip: (p, i) => '<b>' + H.nf(p.v, 2) + '</b><small>cierre ' + (i + 1) + '</small>', aria: 'Línea de prueba' });
  H.fxBind($('#ap'));
  window.__listo = true;
});
</script></body></html>`;

async function abrir(page, ancho) {
  await page.route('**/radar-hud-prueba.html', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGINA }));
  if (ancho) await page.setViewportSize({ width: ancho, height: 844 });
  await page.goto('/radar-hud-prueba.html');
  await page.waitForFunction(() => window.__listo === true);
}

test('RadarHUD expone todos los helpers y el formato es es-AR', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const H = window.RadarHUD;
    const fns = ['nf', 'U', 'P', 'Pn', 'X', 'fd', 'fds', 'clamp', 'f2', 'uid', 'esc', 'sw', 'swInit', 'ddHTML', 'ddInit', 'info', 'srcl', 'glowF', 'sector', 'ledArc', 'holoDial', 'countUp', 'microMeters', 'fxBind', 'dlSVG', 'dlCSV', 'toast', 'lineChart', 'multiLine'];
    return {
      faltan: fns.filter(k => typeof H[k] !== 'function'), pend: typeof H.PEND,
      nf: H.nf(1234.5), U: H.U(1234.5), Ppos: H.P(3.21), Pneg: H.P(-3.21), Pcero: H.P(0), Pn: H.Pn(12.34), X: H.X(27.14), fds: H.fds(new Date(2026, 11, 9)),
      esc: H.esc('<a href="x">&</a>'), srcl1: H.srcl('mercado'), srcl2: H.srcl('mercado', 'corte 8 dic'),
    };
  });
  expect(r.faltan).toEqual([]);
  expect(r.pend).toBe('string');
  expect(r.nf).toBe('1.234,50'); expect(r.U).toBe('US$ 1.234,50');
  expect(r.Ppos).toBe('+3,2%'); expect(r.Pneg).toBe('−3,2%'); expect(r.Pcero).toBe('0,0%');
  expect(r.Pn).toBe('12,3%'); expect(r.X).toBe('27,1x'); expect(r.fds).toBe('9 dic');
  expect(r.esc).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  expect(r.srcl1).not.toContain('<span>corte'); expect(r.srcl1.match(/<span>/g)).toHaveLength(1);   // sin fecha inventada por defecto
  expect(r.srcl2).toContain('corte 8 dic');
});

test('aislamiento: todo el CSS cuelga de #rda, las clases y los keyframes llevan rda-, y las variables no tocan :root', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(async () => {
    const hoja = [...document.styleSheets].find(s => s.href && s.href.endsWith('/radar-a.css'));
    const malas = [], keyframes = [], vistas = { reglas: 0 };
    const visitar = rs => [...rs].forEach(x => {
      if (x.type === CSSRule.KEYFRAMES_RULE) { keyframes.push(x.name); return; }
      if (x.cssRules && x.type !== CSSRule.STYLE_RULE) { visitar(x.cssRules); return; }
      if (x.type !== CSSRule.STYLE_RULE) return;
      vistas.reglas++;
      x.selectorText.split(',').map(t => t.trim()).forEach(t => {
        // ÚNICA excepción (V11): el panel de Cartera (.plov-pane) es ANCESTRO de #rda y forma su propio nivel de apilamiento por la animación de entrada;
        // la vista ampliada de Números solo queda sobre las pestañas de Cartera si ese panel sube de nivel, y un selector que empiece en #rda no puede estilizar a un ancestro.
        if (t === '.plov-pane.rda-mdl-up') return;
        if (!/^#rda([\s.:>[]|$)/.test(t) || /(^|[^\w-])\.(?!rda-)[a-zA-Z_]/.test(t) || /:root|\bbody\b|\bhtml\b/.test(t)) malas.push(t);
      });
    });
    visitar(hoja.cssRules);
    const cs = n => getComputedStyle(document.querySelector(n));
    const raiz = getComputedStyle(document.documentElement);
    const fuera = cs('#fuera'), dentro = cs('#dial');
    return {
      malas, keyframes, reglas: vistas.reglas,
      luxRaiz: raiz.getPropertyValue('--lux'), luxRda: cs('#rda').getPropertyValue('--lux').trim(), okRda: cs('#rda').getPropertyValue('--ok').trim(),
      monoRaiz: raiz.getPropertyValue('--mono'), monoRda: cs('#rda').getPropertyValue('--mono'),
      bordeFuera: fuera.borderTopWidth, bordeDentro: dentro.borderTopWidth,
    };
  });
  expect(r.reglas).toBeGreaterThan(200);
  expect(r.malas).toEqual([]);
  expect(r.keyframes.length).toBeGreaterThan(15);
  expect(r.keyframes.filter(n => !n.startsWith('rda-'))).toEqual([]);
  expect(r.luxRaiz).toBe('');
  expect(r.luxRda).toBe('#22D3EE'); expect(r.okRda).toBe('#10E07C');
  expect(r.monoRda).toContain('Geist'); expect(r.monoRda).not.toContain('JetBrains');   // tipografía seria (22/12): el Radar usa la Geist de la app
  expect(r.bordeFuera).toBe('0px'); expect(r.bordeDentro).toBe('1px');
});

test('panel HUD: dial de bloques LED, medidores bajo cada dato y línea con su trazo', async ({ page }) => {
  await abrir(page);
  // dial: 36 bloques, 68 % encendidos (round(.68*36) = 24), 2 anillos que giran, centro
  const dial = await page.evaluate(() => ({
    leds: document.querySelectorAll('#dial .rda-led').length, apagados: document.querySelectorAll('#dial .rda-led.rda-off').length,
    anillos: document.querySelectorAll('#dial svg.rda-spin').length, centro: document.querySelector('#dial .rda-dial-c').textContent.trim(),
    lado: document.querySelector('#dial .rda-dial').getBoundingClientRect().width,
  }));
  expect(dial.leds).toBe(36); expect(dial.apagados).toBe(12); expect(dial.anillos).toBe(2); expect(dial.lado).toBe(92);
  await expect(page.locator('#dial .rda-dial-c b')).toHaveText('68%');
  // medidores: uno por dato, con exactamente un bloque «pico» que late y proporcional al valor
  const mm = await page.evaluate(() => [...document.querySelectorAll('#medidores .rda-mm')].map(m => ({ n: m.children.length, on: m.querySelectorAll('.rda-on').length, pk: m.querySelectorAll('.rda-pk').length })));
  expect(mm).toHaveLength(3);
  mm.forEach(m => { expect(m.n).toBe(20); expect(m.pk).toBe(1); });
  expect(mm[0].on).toBe(Math.round(72 / 100 * 20) - 1);     // percentil
  expect(mm[1].on).toBe(Math.round(14 / 40 * 20) - 1);      // trimestres
  // marco: esquinas HUD (pseudo-elementos con borde) y halo
  const marco = await page.evaluate(() => {
    const ap = document.querySelector('#ap'), pn = document.querySelector('#dial');
    const b = getComputedStyle(ap, '::before'), a = getComputedStyle(ap, '::after'), pb = getComputedStyle(pn, '::before'), halo = getComputedStyle(document.querySelector('.rda-halo'));
    return { apB: b.width + b.borderTopWidth, apA: a.width + a.borderBottomWidth, pnB: pb.width + pb.borderTopWidth, halo: halo.boxShadow !== 'none', edges: pn.querySelectorAll(':scope>i.rda-edge').length };
  });
  expect(marco.apB).toBe('14px2px'); expect(marco.apA).toBe('14px2px'); expect(marco.pnB).toBe('10px2px'); expect(marco.halo).toBe(true);
  expect(marco.edges).toBe(2);
  // línea: se dibuja (stroke-dashoffset baja de 1 a 0), con pulso de luz, punto final, banda de «hit» y eje con números
  const path = page.locator('#chart path.rda-draw');
  await expect(path).toHaveCount(1);
  await expect.poll(async () => path.evaluate(p => getComputedStyle(p).strokeDashoffset), { timeout: 5000 }).toBe('0px');
  await expect(page.locator('#chart path.rda-pulse-run')).toHaveCount(1);
  await expect(page.locator('#chart.rda-ch.rda-scan')).toHaveCount(1);
  expect(await page.locator('#chart svg text').count()).toBeGreaterThan(6);
  const fam = await page.locator('#chart svg text').first().evaluate(t => getComputedStyle(t).fontFamily);
  expect(fam).toContain('Geist'); expect(fam).not.toContain('JetBrains');   // tipografía seria (22/12): Geist, como el resto del Centro
});

test('la línea se dibuja en el tiempo y el tooltip sigue al puntero', async ({ page }) => {
  await abrir(page);
  const inicio = await page.locator('#chart path.rda-draw').evaluate(p => ({ nombre: getComputedStyle(p).animationName, dur: getComputedStyle(p).animationDuration }));
  expect(inicio.nombre).toBe('rda-draw'); expect(inicio.dur).toBe('1.3s');
  await page.waitForTimeout(300);                           // a mitad del trazo: ni oculta ni completa
  const medio = await page.locator('#chart path.rda-draw').evaluate(p => parseFloat(getComputedStyle(p).strokeDashoffset));
  expect(medio).toBeGreaterThan(0); expect(medio).toBeLessThan(1);
  const caja = await page.locator('#chart svg').boundingBox();
  await page.mouse.move(caja.x + caja.width * 0.4, caja.y + caja.height / 2);
  await expect(page.locator('#chart .rda-tip')).toBeVisible();
  await expect(page.locator('#chart .rda-tip')).toContainText('cierre');
  await expect(page.locator('#chart .rda-hov')).toBeVisible();
  await page.mouse.move(caja.x - 40, caja.y - 40);
  await expect(page.locator('#chart .rda-tip')).toBeHidden();
});

test('contador: arranca en 0 y llega al valor exacto', async ({ page }) => {
  await abrir(page);
  const ini = await page.evaluate(() => {
    const d = document.createElement('div'); d.id = 'cu'; d.innerHTML = '<div class="rda-dial-c"><b>1.234,5 y 68%</b></div>'; document.querySelector('#rda').appendChild(d);
    window.RadarHUD.countUp(d); return d.querySelector('b').textContent;
  });
  expect(ini).toBe('0,0 y 0%');
  await expect.poll(() => page.locator('#cu b').textContent(), { timeout: 4000 }).toBe('1.234,5 y 68%');
});

test('pestañas, desplegable agrupado y «i»: abren, eligen, cierran y respetan lo apagado', async ({ page }) => {
  await abrir(page);
  // pestañas con píldora
  await expect(page.locator('#tabs .rda-sw')).toHaveCSS('--n', '3');
  await page.locator('#tabs .rda-sw button[data-k="c"]').click();
  await expect(page.locator('#tabs .rda-sw button.rda-on')).toHaveText('Valuación');
  await expect(page.locator('#tabs .rda-sw')).toHaveCSS('--x', '2');
  expect(await page.evaluate(() => window.llamadas)).toContain('sw:c');
  // desplegable: abre, muestra grupos, la opción apagada trae su motivo y no dispara
  await page.locator('#tabs .rda-ddb').click();
  await expect(page.locator('#tabs .rda-dd.rda-open .rda-ddm')).toBeVisible();
  await expect(page.locator('#tabs .rda-ddm h6')).toHaveText(['Resultados', 'Flujo de caja']);
  const apagada = page.locator('#tabs .rda-ddm button[data-k="pf"]');
  await expect(apagada).toBeDisabled(); await expect(apagada).toContainText('Sin caja libre en bancos');
  await apagada.click({ force: true });
  expect((await page.evaluate(() => window.llamadas)).filter(x => x === 'dd:pf')).toHaveLength(0);
  await page.locator('#tabs .rda-ddm button[data-k="pe"]').click();
  expect(await page.evaluate(() => window.llamadas)).toContain('dd:pe');
  await expect(page.locator('#tabs .rda-dd.rda-open')).toHaveCount(0);
  await page.locator('#tabs .rda-ddb').click();
  await page.locator('#ap .rda-hd b').click();               // clic afuera cierra
  await expect(page.locator('#tabs .rda-dd.rda-open')).toHaveCount(0);
  // «i»: abre el texto, y un clic afuera lo cierra
  await page.locator('#dial .rda-info').click();
  await expect(page.locator('#dial .rda-info .rda-pop')).toBeVisible();
  await expect(page.locator('#dial .rda-info .rda-pop')).toContainText('inventado');
  await page.locator('#medidores').click();
  await expect(page.locator('#dial .rda-info .rda-pop')).toBeHidden();
});

test('regla de medición de multiLine, aviso y descargas', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(() => {
    const H = window.RadarHUD, host = document.createElement('div'); host.id = 'ml'; host.style.cssText = 'width:700px'; document.querySelector('#rda').appendChild(host);
    const dates = Array.from({ length: 60 }, (_, i) => new Date(2026, 0, 1 + i)), v = dates.map((_, i) => 100 + i * .5 + (i % 7));
    window.mediciones = [];
    H.multiLine(host, { series: [{ v, c: '#5EA8FF' }, { v: v.map(x => x * 0.97), c: '#F5A623' }], dates, fy: x => H.nf(x, 0), tip: i => 'punto ' + i, h: 220, onMeas: p => window.mediciones.push(p), meas: [10, 20] });
    return { paths: host.querySelectorAll('path.rda-draw').length, msrVisible: host.querySelector('.rda-msr').style.display !== 'none' };
  });
  expect(r.paths).toBe(2);
  expect(r.msrVisible).toBe(true);                           // meas restituye el tramo medido
  const caja = await page.locator('#ml svg').boundingBox();
  await page.mouse.move(caja.x + caja.width * .2, caja.y + 100); await page.mouse.down();
  await page.mouse.move(caja.x + caja.width * .6, caja.y + 100); await page.mouse.up();
  const med = await page.evaluate(() => window.mediciones);
  expect(med.length).toBe(1); expect(med[0][1] - med[0][0]).toBeGreaterThan(10);
  await page.mouse.click(caja.x + caja.width * .5, caja.y + 100);                       // un clic sin arrastre borra la medición
  expect((await page.evaluate(() => window.mediciones)).pop()).toBeNull();
  // aviso
  await page.evaluate(() => window.RadarHUD.toast('Listo, guardado'));
  await expect(page.locator('#rda-toast')).toHaveText('Listo, guardado');
  await expect(page.locator('#rda-toast')).toBeVisible();
  // descargas
  const [d1] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.RadarHUD.dlSVG(document.querySelector('#chart svg'), 'precio-prueba'))]);
  expect(d1.suggestedFilename()).toBe('precio-prueba.svg');
  const [d2] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.RadarHUD.dlCSV([['Partida', 'Valor'], ['Ingresos', 1234.5]], 'estados-prueba'))]);
  expect(d2.suggestedFilename()).toBe('estados-prueba.csv');
});

test('390 px: nada se desborda y el dial, los medidores y la línea caben', async ({ page }) => {
  await abrir(page, 390);
  const r = await page.evaluate(() => {
    const raiz = document.querySelector('#rda'), ap = document.querySelector('#ap').getBoundingClientRect();
    const fuera = [...raiz.querySelectorAll('.rda-pn,.rda-dial,#chart svg,.rda-sw,.rda-mm')].filter(e => { const b = e.getBoundingClientRect(); return b.right > innerWidth + 1 || b.left < -1; }).map(e => e.className.baseVal || e.className);
    return { sx: document.documentElement.scrollWidth, ancho: innerWidth, fuera, apAncho: ap.width, chartAncho: document.querySelector('#chart svg').getBoundingClientRect().width };
  });
  expect(r.sx).toBeLessThanOrEqual(r.ancho);
  expect(r.fuera).toEqual([]);
  expect(r.chartAncho).toBeGreaterThan(250);
  await expect(page.locator('#chart path.rda-draw')).toHaveCount(1);
});

test.describe('movimiento reducido: todo quieto', () => {
  test.use({ reducedMotion: 'reduce' });

  test('sin animaciones CSS, sin pulso ni contadores, el trazo ya está dibujado', async ({ page }) => {
    await abrir(page);
    expect(await page.evaluate(() => window.RadarHUD.RM)).toBe(true);
    const r = await page.evaluate(() => {
      const raiz = document.querySelector('#rda');
      const nombre = (sel, ps) => getComputedStyle(document.querySelector(sel), ps || null).animationName;
      return {
        corriendo: document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.target && raiz.contains(a.effect.target)).length,
        spin: nombre('#dial svg.rda-spin'), marcoB: nombre('#ap', '::before'), halo: nombre('.rda-halo'), draw: nombre('#chart path.rda-draw'), led: nombre('#dial .rda-led'),
        offset: getComputedStyle(document.querySelector('#chart path.rda-draw')).strokeDashoffset,
        pulso: document.querySelectorAll('#chart .rda-pulse-run, #chart animateMotion').length,
        centro: document.querySelector('#dial .rda-dial-c b').textContent,
        borde: getComputedStyle(document.querySelector('#dial i.rda-edge')).display, barrido: getComputedStyle(document.querySelector('#dial'), '::after').display,
        scan: getComputedStyle(document.querySelector('#chart'), '::before').display,
      };
    });
    expect(r.corriendo).toBe(0);
    expect([r.spin, r.marcoB, r.halo, r.draw, r.led]).toEqual(['none', 'none', 'none', 'none', 'none']);
    expect(r.offset).toBe('0px');
    expect(r.pulso).toBe(0);
    expect(r.centro).toBe('68%');                              // el contador no corre: ya está en su valor
    expect(r.borde).toBe('none'); expect(r.barrido).toBe('none'); expect(r.scan).toBe('none');
    // y sigue igual un rato después: nada cambia entre dos muestras
    const a = await page.locator('#dial').screenshot();
    await page.waitForTimeout(900);
    const b = await page.locator('#dial').screenshot();
    expect(Buffer.compare(a, b)).toBe(0);
  });
});

test('control: con movimiento hay animaciones corriendo dentro de #rda', async ({ page }) => {
  await abrir(page);
  const n = await page.evaluate(() => { const raiz = document.querySelector('#rda'); return document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.target && raiz.contains(a.effect.target)).length; });
  expect(n).toBeGreaterThan(10);
});
