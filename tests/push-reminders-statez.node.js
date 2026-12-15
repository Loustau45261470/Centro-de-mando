'use strict';
// Test Node puro: push-reminders.js entiende `stateZ` (base64 de gzip del JSON UTF-8, fmt 2) igual que `state`.
// Usa el mismo doble de web-push/firebase-admin que tests/push-reminders.spec.js (sin red ni Firestore real).
// Correr: node tests/push-reminders-statez.node.js
const assert = require('assert');
const zlib = require('zlib');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const MOCK = path.join(__dirname, 'support', 'mock-push-node.js');

function correr(doc) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-pushz-'));
  const fDoc = path.join(dir, 'doc.json'), fOut = path.join(dir, 'out.json');
  fs.writeFileSync(fDoc, JSON.stringify(doc));
  const r = spawnSync(process.execPath, ['-r', MOCK, path.join(ROOT, 'push-reminders.js')], {
    cwd: ROOT, encoding: 'utf8',
    env: Object.assign({}, process.env, { FIREBASE_SERVICE_ACCOUNT: '{}', MOCK_DOC: fDoc, MOCK_OUT: fOut, MOCK_SEND: 'ok' }),
  });
  const res = fs.existsSync(fOut) ? JSON.parse(fs.readFileSync(fOut, 'utf8')) : { doc: null, sends: [] };
  fs.rmSync(dir, { recursive: true, force: true });
  return { code: r.status, doc: res.doc, sends: res.sends, out: r.stdout + r.stderr };
}

// Un recordatorio que venció hace 2 minutos (hora de Argentina, UTC-3), con acentos y emoji en el título.
const dt = new Date(Date.now() - 3 * 3600000 - 2 * 60000).toISOString().slice(0, 16);
const estado = { foco: { config: { horas: [] } }, reminders: { vida: [{ id: 'r1', title: 'Ñandú — llamar al contador 🌳', datetime: dt, priority: 'high' }] } };
const base = { pushSubscription: { endpoint: 'https://push.invalido/x', keys: { p256dh: 'a', auth: 'b' } }, vapidKeys: { pubKey: 'pub', sigKey: 'sig' }, notifiedReminders: {} };

const viejo = correr(Object.assign({ state: JSON.stringify(estado) }, base));
assert.strictEqual(viejo.code, 0, viejo.out);
assert.strictEqual(viejo.sends.length, 1, 'con state debe avisar el recordatorio vencido');

const z = zlib.gzipSync(Buffer.from(JSON.stringify(estado), 'utf8')).toString('base64');
const nuevo = correr(Object.assign({ stateZ: z, fmt: 2 }, base));
assert.strictEqual(nuevo.code, 0, nuevo.out);
assert.deepStrictEqual(nuevo.sends, viejo.sends, 'con stateZ debe avisar exactamente lo mismo que con state');
assert.strictEqual(nuevo.doc.stateZ, z, 'el campo stateZ no se toca');
assert.ok(!('state' in nuevo.doc), 'no se inventa un campo state');

// state Y stateZ a la vez (una pestaña vieja escribió texto sin borrar el stateZ): rige el texto, igual que _docStateRaw en app.js.
// El stateZ acá es un estado viejo SIN el recordatorio: si el cron lo usara, no avisaría nada.
const zViejo = zlib.gzipSync(Buffer.from(JSON.stringify({ foco: { config: { horas: [] } }, reminders: { vida: [] } }), 'utf8')).toString('base64');
const ambos = correr(Object.assign({ state: JSON.stringify(estado), stateZ: zViejo, fmt: 2 }, base));
assert.strictEqual(ambos.code, 0, ambos.out);
assert.deepStrictEqual(ambos.sends, viejo.sends, 'con state y stateZ debe usar state (el más nuevo)');

// stateZ ilegible: no revienta ni avisa nada (igual que un state ilegible)
const roto = correr(Object.assign({ stateZ: 'esto-no-es-gzip' }, base));
assert.strictEqual(roto.sends.length, 0);

console.log('push-reminders-statez.node.js OK');
