'use strict';
// ════════════════════════════════════════════════════════════════════════
// CURSADA — clases, trabajos prácticos y foros de la cursada de Abogacía.
// Carga en overlay (tipo, materia, título, fecha, hora, recurrencia semanal
// opcional); los pendientes se reflejan en la sección principal como card
// resumen (solo próximos 5 + vencidos, no crece con el tiempo).
// Datos en S.cursada — no toca la lógica de sync.
//
// La materia se ELIGE de las de la carrera (select) y se guarda con `subjectId` (+ `materia` = su nombre). Un ítem viejo con
// texto libre se conserva: si coincide exacto con una materia se enlaza solo; si no, muestra «Elegir materia» (patrón de finales.js).
//
// Recurrencia semanal: NO se generan filas futuras. Al marcar hecho un ítem
// 'weekly' se le corre la fecha a la primera semana que cae hoy o después (contador `hechas`) en vez de
// archivarlo. Los ítems 'none' marcados hechos pasan a historial (done:true),
// igual que finales.js.
// ════════════════════════════════════════════════════════════════════════

const Cursada = (() => {
  const TIPOS = {
    clase: { label: 'Clase', icon: '📘', color: 'var(--c-conocimiento)' },
    tp:    { label: 'TP',    icon: '📝', color: 'var(--warn)' },
    foro:  { label: 'Foro',  icon: '💬', color: 'var(--accent)' },
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hoy = () => (typeof getActiveDate === 'function' ? getActiveDate() : new Date().toISOString().slice(0, 10));
  const diasRest = fecha => Math.round((new Date(fecha + 'T12:00:00') - new Date(hoy() + 'T12:00:00')) / 86400000);
  const fmtF = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '—';
  const notify = m => (typeof showToast === 'function' ? showToast(m) : alert(m));
  const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

  // Materia de la carrera de un ítem: por subjectId o (datos viejos) por nombre exacto; null si no se reconoce.
  const sidDe = it => (window.Finales && Finales.subjectIdDe) ? Finales.subjectIdDe({ materia: it.materia, subjectId: it.subjectId }) : null;
  const nombreDe = it => { const sid = sidDe(it), m = sid && Finales.materiaDe(sid); return m ? m.name : it.materia; };
  const opcionesMateria = sid => (window.Finales && Finales.opcionesMateria) ? Finales.opcionesMateria(sid || '') : '<option value="">Elegí la materia…</option>';
  const avisoMateria = it => sidDe(it) ? '' : `<div class="law-aviso"><span>No está enlazada a una materia de tu carrera.</span> <button class="btn btn-ghost btn-sm" onclick="Cursada.elegirMateria('${it.id}')">Elegir materia</button></div>`;

  let _editId = null;    // id del ítem en edición dentro del overlay
  let _filtTipo = 'todos'; // filtro de tipo en el overlay

  function ensureCursada() {
    if (!Array.isArray(S.cursada)) S.cursada = [];
    return S.cursada;
  }

  const pendientes = () => ensureCursada().filter(it => !it.done).slice().sort((a, b) => a.fecha === b.fecha ? (a.hora || '').localeCompare(b.hora || '') : a.fecha.localeCompare(b.fecha));
  const historial = () => ensureCursada().filter(it => it.done).slice().sort((a, b) => (b.doneEl || '').localeCompare(a.doneEl || ''));

  function etiqueta(it) {
    const d = diasRest(it.fecha);
    if (d < 0) return `<span style="color:var(--danger);font-weight:700">Vencido</span>`;
    if (d === 0) return `<span style="color:var(--warn);font-weight:700">Hoy</span>`;
    const col = d <= 3 ? 'var(--danger)' : d <= 7 ? 'var(--warn)' : 'var(--tt)';
    return `<span style="color:${col};font-weight:700">en ${d} ${d === 1 ? 'día' : 'días'}</span>`;
  }

  function badge(it) {
    const m = TIPOS[it.tipo] || TIPOS.clase;
    return `<span class="curs-badge" style="--cb:${m.color}">${m.icon} ${m.label}</span>`;
  }

  // ══════════ Apartado en la sección principal ══════════
  function filaCard(it, i) {
    const venc = diasRest(it.fecha) < 0;
    return `<div class="curs-item ${venc ? 'venc' : ''}" style="animation-delay:${i * 60}ms">
      ${badge(it)}
      <div class="curs-item-main">
        <div class="curs-item-name">${esc(nombreDe(it))}${it.titulo ? ' · ' + esc(it.titulo) : ''}</div>
        <div class="curs-item-meta">${fmtF(it.fecha)}${it.hora ? ' · ' + esc(it.hora) : ''}</div>
      </div>
      <div class="curs-item-est">${etiqueta(it)}</div>
      <label class="curs-check" title="Marcar hecho" onclick="event.stopPropagation()">
        <input type="checkbox" onclick="Cursada.done('${it.id}','${it.fecha}')" aria-label="Marcar hecho">
      </label>
    </div>`;
  }

  function renderPrincipal() {
    const el = document.getElementById('cursada-wrap-conocimiento'); if (!el) return;
    const list = pendientes();
    const vencidos = list.filter(it => diasRest(it.fecha) < 0);
    const proximos = list.filter(it => diasRest(it.fecha) >= 0).slice(0, 5);
    const rows = vencidos.concat(proximos);
    let body;
    if (rows.length) {
      body = '<div class="curs-list">' + rows.map(filaCard).join('') + '</div>';
    } else {
      body = '<div class="empty-state" style="padding:12px 0">Sin clases, TPs ni foros pendientes. Tocá esta tarjeta para cargarlos.</div>';
    }
    // La tarjeta entera abre la Cursada (mismo patrón que la tarjeta de Crédito en Finanzas); no hay entrada en el abanico. Las casillas no la abren.
    el.innerHTML = `<div class="card cc-card-link" id="cursada-card" role="button" tabindex="0" aria-haspopup="dialog" aria-label="Abrir la cursada"
        onclick="Cursada.open()"
        onkeydown="if((event.key==='Enter'||event.key===' ')&&event.target===this){event.preventDefault();Cursada.open()}"><div class="card-title">📚 Cursada</div>${body}
      <button class="bsum-full" onclick="event.stopPropagation();Cursada.open()">Ver toda la cursada →</button></div>`;
  }

  // ══════════ Overlay ══════════
  function ensureOverlay() {
    if (typeof CMOverlay === 'undefined') return null;
    const { overlay, body } = CMOverlay.build({ id: 'ov-cursada', accent: '#3B82F6' });
    if (!overlay._cuBuilt) {
      body.innerHTML = `<div class="cm-ov-head"><div class="cm-ov-eyebrow">Conocimiento · Cursada</div><div class="cm-ov-title">Cursada</div></div>
        <div class="cm-ov-host">
          <div id="ov-cursada-form"></div>
          <div class="curs-chips" id="ov-cursada-filters"></div>
          <div id="ov-cursada-list"></div>
        </div>`;
      overlay._cuBuilt = true;
    }
    return overlay;
  }

  function open() {
    const ov = ensureOverlay(); if (!ov) return;
    _editId = null;
    renderForm(); renderFiltros(); renderList();
    CMOverlay.open(ov);
  }

  function renderForm() {
    const el = document.getElementById('ov-cursada-form'); if (!el) return;
    const inp = 'background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.12);border-radius:6px;padding:7px 9px;font-size:var(--fs-12-5);color:inherit';
    el.innerHTML = `
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
        <select id="curs-tipo" style="${inp}">${Object.keys(TIPOS).map(k => `<option value="${k}">${TIPOS[k].icon} ${TIPOS[k].label}</option>`).join('')}</select>
        <select id="curs-materia" aria-label="Materia" style="${inp};flex:1;min-width:120px;max-width:100%">${opcionesMateria('')}</select>
        <input id="curs-titulo" placeholder="Título / consigna (opcional)" style="${inp};flex:1;min-width:140px">
        <input id="curs-fecha" type="date" value="${hoy()}" style="${inp}">
        <input id="curs-hora" type="time" style="${inp}">
        <label style="display:flex;align-items:center;gap:5px;font-size:var(--fs-12-5);color:var(--tt);cursor:pointer">
          <input type="checkbox" id="curs-repeat" style="width:14px;height:14px;cursor:pointer"> Se repite todas las semanas
        </label>
        <button class="btn btn-sm" onclick="Cursada.add()">+ Agregar</button>
      </div>`;
  }

  function renderFiltros() {
    const el = document.getElementById('ov-cursada-filters'); if (!el) return;
    const opts = [['todos', 'Todos'], ['clase', 'Clases'], ['tp', 'TPs'], ['foro', 'Foros']];
    el.innerHTML = opts.map(([v, l]) => `<button class="curs-chip ${_filtTipo === v ? 'on' : ''}" aria-pressed="${_filtTipo === v}" onclick="Cursada.setFiltro('${v}')">${l}</button>`).join('');
  }
  function setFiltro(v) { _filtTipo = v; renderFiltros(); renderList(); }

  let _editBase = null;   // lo que mostraba la fila en edición: { orig, base, hecha }
  const formaDe = it => ({ tipo: it.tipo, materia: sidDe(it) || '', titulo: it.titulo || '', fecha: it.fecha, hora: it.hora || '', repeat: it.repeat === 'weekly' ? 'weekly' : 'none' });
  function filaEdit(it) {
    const orig = formaDe(it);
    _editBase = { orig, base: { ...orig, titulo: orig.titulo.trim() }, hecha: !!it.done };
    const inp = 'background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.12);border-radius:6px;padding:6px 8px;font-size:var(--fs-12-5);color:inherit';
    return `<div class="curs-edit" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:8px;border:1px solid var(--c-conocimiento);border-radius:8px;margin-bottom:6px">
      <select id="curs-e-tipo" style="${inp}">${Object.keys(TIPOS).map(k => `<option value="${k}" ${k === it.tipo ? 'selected' : ''}>${TIPOS[k].icon} ${TIPOS[k].label}</option>`).join('')}</select>
      <select id="curs-e-materia" aria-label="Materia" style="${inp};flex:1;min-width:100px;max-width:100%">${opcionesMateria(sidDe(it))}</select>
      <input id="curs-e-titulo" value="${esc(it.titulo || '')}" placeholder="Título / consigna" style="${inp};flex:1;min-width:120px">
      <input id="curs-e-fecha" type="date" value="${it.fecha}" style="${inp}">
      <input id="curs-e-hora" type="time" value="${it.hora || ''}" style="${inp}">
      <label style="display:flex;align-items:center;gap:5px;font-size:var(--fs-12-5);color:var(--tt);cursor:pointer">
        <input type="checkbox" id="curs-e-repeat" ${it.repeat === 'weekly' ? 'checked' : ''} style="width:13px;height:13px;cursor:pointer"> Semanal
      </label>
      <button class="btn btn-sm" onclick="Cursada.saveEdit('${it.id}')">Guardar</button>
      <button class="btn btn-ghost btn-sm" onclick="Cursada.cancelEdit()">Cancelar</button>
    </div>`;
  }

  function filaActiva(it) {
    if (_editId === it.id) return filaEdit(it);
    const rep = it.repeat === 'weekly' ? ` · 🔁 semanal${it.hechas ? ` (${it.hechas})` : ''}` : '';
    const aviso = avisoMateria(it);
    return `<div class="curs-row${aviso ? ' curs-row-sin' : ''}">
      <label for="curs-chk-${it.id}" class="curs-row-main">
        <span class="curs-row-txt">${badge(it)} <b>${esc(nombreDe(it))}</b>${it.titulo ? ` <span class="curs-row-sub">· ${esc(it.titulo)}</span>` : ''} <span class="curs-row-sub">· ${fmtF(it.fecha)}${it.hora ? ' ' + esc(it.hora) : ''}${rep}</span></span>
      </label>
      <span class="curs-row-acts">${etiqueta(it)}
        <button class="btn btn-ghost btn-sm" onclick="Cursada.edit('${it.id}')">✎</button>
        <button class="btn btn-ghost btn-sm curs-row-del" onclick="Cursada.del('${it.id}')">🗑</button></span>
      <input type="checkbox" id="curs-chk-${it.id}" class="curs-row-chk" onclick="Cursada.done('${it.id}','${it.fecha}')" title="Marcar hecho">${aviso}
    </div>`;
  }

  function filaHist(it) {
    if (_editId === it.id) return filaEdit(it);
    return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;font-size:var(--fs-12-5);color:var(--tt);border-bottom:1px solid rgba(255,255,255,.05)">
      <span style="min-width:0;overflow-wrap:anywhere">✅ ${badge(it)} <b>${esc(nombreDe(it))}</b>${it.titulo ? ` · ${esc(it.titulo)}` : ''} · ${fmtF(it.fecha)}</span>
      <span style="white-space:nowrap">
        <button class="btn btn-ghost btn-sm" style="padding:2px 6px" onclick="Cursada.edit('${it.id}')" title="Editar / reactivar">✎</button>
        <button class="btn btn-ghost btn-sm" style="padding:2px 6px" onclick="Cursada.reactivar('${it.id}')" title="Reactivar">↩</button>
        <button class="btn btn-ghost btn-sm" style="padding:2px 6px;opacity:.6" onclick="Cursada.del('${it.id}')">🗑</button></span>
    </div>`;
  }

  function renderList() {
    const el = document.getElementById('ov-cursada-list'); if (!el) return;
    const filt = it => _filtTipo === 'todos' || it.tipo === _filtTipo;
    const act = pendientes().filter(filt), hist = historial().filter(filt);
    el.innerHTML = `
      <div style="font-size:var(--fs-12-5);font-weight:800;letter-spacing:.02em;color:var(--tt);margin-bottom:6px">Pendientes (${act.length})</div>
      ${act.length ? act.map(filaActiva).join('') : '<div class="empty-state" style="padding:8px 0">Sin ítems cargados.</div>'}
      ${hist.length ? `<div style="font-size:var(--fs-12-5);font-weight:800;letter-spacing:.02em;color:var(--tt);margin:14px 0 6px">Historial (${hist.length})</div>${hist.map(filaHist).join('')}` : ''}`;
  }

  function refresh() { renderList(); renderPrincipal(); if (typeof refreshRemindersView === 'function') refreshRemindersView('conocimiento'); }

  // ventana-cursada-se-entera: llegó un cambio del otro equipo con la ventana abierta. El alta de arriba no se toca y la fila en edición se repone tal
  // cual, con lo que mostraba al abrirse (aunque el ítem ya no esté: lo escrito no desaparece y «Guardar» avisa).
  function refrescar() {
    const ov = document.getElementById('ov-cursada'), list = document.getElementById('ov-cursada-list');
    if (!ov || !list || !ov.classList.contains('show')) return;
    // Con la lista apretada (el redibujo en espera corre al salir del campo, justo al tocar «Guardar») rehacerla se comería el clic: se hace al soltar.
    if (list.matches(':active')) { document.addEventListener('pointerup', () => setTimeout(refrescar, 0), { once: true }); return; }
    const body = ov.querySelector('.cm-ov-body'), top = body.scrollTop;
    const fila = _editId ? list.querySelector('.curs-edit') : null, base = _editBase;
    list.querySelectorAll('.curs-row-chk').forEach(c => { c.checked = false; });   // la casilla es una acción, no algo a medio escribir: no se repone tildada
    cmRedibujarSinPerder(list, () => { renderList(); if (fila && !list.querySelector('.curs-edit')) list.prepend(fila); }, '.curs-edit');
    if (fila) _editBase = base;
    body.scrollTop = top;
  }

  // ══════════ CRUD ══════════
  function add() {
    const tipo = document.getElementById('curs-tipo')?.value || 'clase';
    const mat = window.Finales && Finales.materiaDe ? Finales.materiaDe(document.getElementById('curs-materia')?.value || '') : null;
    const titulo = (document.getElementById('curs-titulo')?.value || '').trim();
    const fecha = document.getElementById('curs-fecha')?.value || '';
    const hora = document.getElementById('curs-hora')?.value || '';
    const repeat = document.getElementById('curs-repeat')?.checked ? 'weekly' : 'none';
    if (!mat) { notify('Elegí la materia'); return; }
    if (!fecha) { notify('Elegí la fecha'); return; }
    const materia = mat.name;
    ensureCursada().push({ id: uid(), tipo, materia, subjectId: mat.id, titulo, fecha, hora, repeat, done: false, doneEl: null, hechas: 0, notas: '' });
    saveState();
    document.getElementById('curs-materia').value = '';
    document.getElementById('curs-titulo').value = '';
    notify(`${TIPOS[tipo].icon} Agregado: ` + materia);
    refresh();
  }
  function edit(id) { _editId = id; renderList(); }
  function cancelEdit() { _editId = null; renderList(); }
  function saveEdit(id) {
    const it = ensureCursada().find(x => x.id === id);   // ventana-cursada-solo-lo-cambiado
    if (!it) { notify('Este ítem se borró en el otro equipo'); return; }   // la fila queda como está: lo escrito no se pierde
    const { orig, base, hecha } = _editBase;
    const tipo = document.getElementById('curs-e-tipo')?.value || base.tipo;
    const mat = window.Finales && Finales.materiaDe ? Finales.materiaDe(document.getElementById('curs-e-materia')?.value || '') : null;
    const titulo = (document.getElementById('curs-e-titulo')?.value || '').trim();
    const fecha = document.getElementById('curs-e-fecha')?.value || '';
    const hora = document.getElementById('curs-e-hora')?.value || '';
    const repeat = document.getElementById('curs-e-repeat')?.checked ? 'weekly' : 'none';
    // Un ítem viejo sin materia de la carrera puede guardarse sin elegir (se conserva su texto); uno enlazado no puede quedar vacío.
    if (!mat && (base.materia || !it.materia)) { notify('Elegí la materia'); return; }
    if (!fecha) { notify('Elegí una fecha'); return; }
    const r = _combinarEdicion(orig, formaDe(it), base, { tipo, materia: mat ? mat.id : '', titulo, fecha, hora, repeat });
    const m = r.materia && window.Finales && Finales.materiaDe(r.materia);
    if (m) { it.materia = m.name; it.subjectId = m.id; }
    Object.assign(it, { tipo: r.tipo, titulo: r.titulo, fecha: r.fecha, hora: r.hora, repeat: r.repeat });
    // Editar la fecha reactiva un ítem vencido/hecho de una sola vez (uno que el otro equipo marcó hecho recién no, salvo que acá se cambie la fecha).
    if (it.done && (hecha || fecha !== base.fecha) && diasRest(it.fecha) >= 0) { it.done = false; it.doneEl = null; }
    saveState(); _editId = null;
    notify('✏️ Actualizado');
    refresh();
  }
  // `fecha` = la que muestra la fila tocada. Desde los vencimientos (deadlines.js) llega sin fecha y marca como siempre.
  function done(id, fecha) {
    const it = ensureCursada().find(x => x.id === id);
    // cursada-marca-la-fecha-que-muestra: si esa clase ya no está en esa fecha (la marcó el otro equipo), no se avanza de nuevo.
    if (fecha !== undefined && (!it || it.done || it.fecha !== fecha)) {
      const cual = it && ({ tp: 'Ese TP', foro: 'Ese foro' }[it.tipo] || 'Esa clase');
      notify(it ? `${cual} ya se marcó o cambió de fecha en el otro equipo` : 'Este ítem se borró en el otro equipo');
      refrescar(); renderPrincipal(); if (typeof refreshRemindersView === 'function') refreshRemindersView('conocimiento');
      return;
    }
    if (!it) return;
    if (it.repeat === 'weekly') {
      it.fecha = addDays(it.fecha, 7);
      while (it.fecha < hoy()) it.fecha = addDays(it.fecha, 7);   // vencida hace semanas: salta a la primera clase de hoy en adelante
      it.hechas = (it.hechas || 0) + 1;
      notify(`✅ ${nombreDe(it)} → próxima ${fmtF(it.fecha)}`);
    } else {
      it.done = true; it.doneEl = hoy();
      notify('✅ ' + nombreDe(it) + ' → historial');
    }
    saveState();
    refresh();
  }
  function reactivar(id) {
    const it = ensureCursada().find(x => x.id === id); if (!it) return;
    it.done = false; it.doneEl = null;
    saveState();
    notify('↩ ' + nombreDe(it) + ' reactivado');
    refresh();
  }
  // Borrar pide confirmación (el mismo modal que borrar un final).
  function del(id) {
    const it = ensureCursada().find(x => x.id === id);
    if (!it) return;
    const borrar = () => {
      const arr = ensureCursada(), i = arr.findIndex(x => x.id === id);
      if (i < 0) return;
      const nombre = nombreDe(arr[i]);
      arr.splice(i, 1);
      saveState(); if (_editId === id) _editId = null;
      notify('🗑 ' + nombre + ' eliminado');
      refresh();
    };
    if (window.Finales && Finales.confirmar) Finales.confirmar({ titulo: '¿Eliminar este ítem?', okTxt: 'Eliminar', peligro: true,
      texto: nombreDe(it) + (it.titulo ? ' · ' + it.titulo : '') + ' · ' + fmtF(it.fecha) + '. No se puede deshacer.', alOk: borrar });
    else borrar();
  }
  // Datos viejos con la materia escrita a mano: se enlaza a una de la carrera con un toque.
  function elegirMateria(id) {
    const it = ensureCursada().find(x => x.id === id);
    if (!it || !window.Finales || !Finales.elegirMateriaPara) return;
    Finales.elegirMateriaPara(it.materia, sid => {
      const m = Finales.materiaDe(sid); if (!m) return;
      it.materia = m.name; it.subjectId = m.id;
      saveState(); notify('🔗 Enlazada con ' + m.name); refresh();
    });
  }

  return { ensureCursada, renderPrincipal, refrescar, open, add, edit, cancelEdit, saveEdit, done, reactivar, del, setFiltro, elegirMateria };
})();
window.Cursada = Cursada;
