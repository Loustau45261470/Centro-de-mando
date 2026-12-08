// Hitos de las metas del año (S.annualGoals[año][].milestones) en deadlines.js: lógica pura, sin navegador.
// Datos inventados. 2026-12-08 es martes. Hora de Argentina (-03:00).
'use strict';
const { test, expect } = require('@playwright/test');
const path = require('path');

const D = require(path.join(__dirname, '..', 'deadlines.js'));
const TZ = '-03:00';
const NOW = Date.parse('2026-12-08T10:00:00' + TZ);
const ms = (fecha, hora) => Date.parse(fecha + 'T' + hora + ':00' + TZ);

const hito = (id, text, date, done) => ({ id, text, date, done: !!done });
const meta = (id, text, area, milestones, extra) => Object.assign({ id, text, area, why: '', link: null, done: false, milestones }, extra || {});
const estado = (annualGoals) => ({ foco: { config: { horas: [] } }, annualGoals });
const hitos = (state, now) => D.collect(state, { now: now || NOW, tz: TZ }).filter((i) => i.kind === 'hito');

test.describe('deadlines.js: hitos de metas anuales', () => {
  test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'chromium-desktop', 'no usa navegador'); });

  test('un hito pendiente es un ítem de día completo con id estable, pestaña del área y acciones', () => {
    const s = estado({ 2026: [meta('a1', 'Aprobar 8 materias', 'conocimiento', [hito('h1', 'Final de Civil III', '2026-12-17')]), meta('a2', 'Ahorrar', 'finanzas', [hito('h2', 'Abrir cuenta', '2027-02-01')])] });
    const it = hitos(s);
    expect(it.map((i) => i.id)).toEqual(['hito_a1_h1', 'hito_a2_h2']);
    const h = it[0];
    expect(h).toMatchObject({ kind: 'hito', kindLabel: 'Hito', icon: '◇', title: 'Final de Civil III', sub: 'Aprobar 8 materias', tab: 'conocimiento', date: '2026-12-17', allDay: true, priority: 'medium' });
    expect(h.doneAction).toBe("toggleAnnualMilestone('a1','h1')");
    expect(h.openAction).toContain("'conocimiento'");
    expect(it[1].tab).toBe('finanzas');
    expect(h.at).toBe(ms('2026-12-17', '23:59'));
  });

  test('prioridad: alta con 3 días o menos (y vencido), media si falta más', () => {
    const mk = (fecha) => hitos(estado({ 2026: [meta('a1', 'M', 'vida', [hito('h1', 'X', fecha)])] }))[0].priority;
    expect(mk('2026-12-11')).toBe('high');     // faltan 3
    expect(mk('2026-12-12')).toBe('medium');   // faltan 4
    expect(mk('2026-12-09')).toBe('high');
    expect(mk('2026-12-08')).toBe('high');     // hoy
    expect(mk('2026-12-05')).toBe('high');     // vencido hace 3 días
  });

  test('avisos: 7 días antes y el mismo día, a las 09:00, con la fecha en la clave', () => {
    const s = estado({ 2026: [meta('a1', 'Aprobar', 'conocimiento', [hito('h1', 'Final de Civil III', '2026-12-17')])] });
    const al = hitos(s)[0].alerts;
    expect(al.map((a) => a.at)).toEqual([ms('2026-12-10', '09:00'), ms('2026-12-17', '09:00')]);
    expect(al.map((a) => a.key)).toEqual(['hito_a1_h1@2026-12-17T23:59_d7', 'hito_a1_h1@2026-12-17T23:59_due']);
    expect(al[0].title).toBe('◇ En 7 días: Final de Civil III');
    expect(al[1].title).toBe('◇ Hoy: Final de Civil III');
    expect(al.every((a) => a.lead)).toBe(true);
    // El cron lo avisa: el 10/12 a las 09:05 sale el aviso de los 7 días y solo ese.
    const due = D.dueAlerts(s, { now: ms('2026-12-10', '09:05'), tz: TZ, seen: {} }).filter((a) => a.key.startsWith('hito_'));
    expect(due.map((a) => a.key)).toEqual(['hito_a1_h1@2026-12-17T23:59_d7']);
  });

  test('no devuelve hitos hechos, de metas hechas, ni sin fecha válida', () => {
    const s = estado({
      2026: [
        meta('a1', 'Viva', 'vida', [hito('h1', 'Hecho', '2026-12-20', true), hito('h2', 'Sin fecha', ''), hito('h3', 'Fecha rota', '20/12/2026'), hito('h4', 'Pendiente', '2026-12-20')]),
        meta('a2', 'Cumplida', 'vida', [hito('h5', 'De meta hecha', '2026-12-20')], { done: true }),
      ],
      2027: [meta('a3', 'Del año que viene', 'salud', [hito('h6', 'Chequeo', '2027-03-01')])],
    });
    expect(hitos(s).map((i) => i.id)).toEqual(['hito_a1_h4', 'hito_a3_h6']);   // cualquier año; los pendientes de metas vivas
    expect(hitos(estado({})).length).toBe(0);
    expect(hitos({}).length).toBe(0);
    expect(hitos(estado({ 2026: 'roto' })).length).toBe(0);
  });

  test('vencido sin hacer: mismo corte que un final vencido (30 días) y no se reenvía fuera de la ventana', () => {
    const s = estado({ 2026: [meta('a1', 'M', 'vida', [hito('h1', 'Viejo', '2026-12-01'), hito('h2', 'Muy viejo', '2026-10-01')])] });
    s.sgc = { finales: [{ id: 'f1', materia: 'Civil', fecha: '2026-12-01' }, { id: 'f2', materia: 'Penal', fecha: '2026-10-01' }] };
    const todos = D.collect(s, { now: NOW, tz: TZ });
    expect(todos.filter((i) => i.kind === 'hito').map((i) => i.id)).toEqual(['hito_a1_h1']);
    expect(todos.filter((i) => i.kind === 'final').map((i) => i.id)).toEqual(['final_f1']);
    expect(D.dueAlerts(s, { now: NOW, tz: TZ, seen: {} }).filter((a) => a.key.startsWith('hito_')).length).toBe(0);
  });

  test('si se reprograma tras avisar, el aviso nuevo no queda tapado por la clave vieja', () => {
    const viejo = estado({ 2026: [meta('a1', 'M', 'vida', [hito('h1', 'X', '2026-12-10')])] });
    const seen = {};
    D.dueAlerts(viejo, { now: ms('2026-12-10', '09:05'), tz: TZ, seen }).forEach((a) => { seen[a.key] = true; });
    expect(Object.keys(seen).some((k) => k.startsWith('hito_a1_h1@2026-12-10'))).toBe(true);
    const nuevo = estado({ 2026: [meta('a1', 'M', 'vida', [hito('h1', 'X', '2026-12-12')])] });
    const due = D.dueAlerts(nuevo, { now: ms('2026-12-12', '09:05'), tz: TZ, seen });
    expect(due.map((a) => a.key)).toContain('hito_a1_h1@2026-12-12T23:59_due');
  });
});
