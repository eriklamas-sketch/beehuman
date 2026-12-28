// =====================================================================
// BeeHuman · EJ-012b · Estructura organizacional (pantalla, importador y ficha)
// Árbol por empresa operativa › proyecto › niveles, que se expande y contrae como la
// tabla dinámica de nómina, con HC acumulado (personas distintas), responsable propio o
// heredado y localidad propia o heredada. Vista por localidad. Importador con simulación
// y decisiones explícitas (no fusiona ni borra nada por su cuenta). Ficha › Asignaciones.
// Usa del archivo principal: sb, rolActual, personal, escapeHtml, traducirErrorSupabase, abrirDetalle.
// Usa el núcleo: window.BH_estructuraNucleo (estructura_nucleo.js).
// Los importes de nómina se encienden en E6 sobre este mismo acumulado.
// =====================================================================
(function () {
  'use strict';
  const NUC = window.BH_estructuraNucleo;
  const $ = (id) => document.getElementById(id);
  const esc = (t) => escapeHtml(t == null ? '' : String(t));
  const esAdmin = () => rolActual === 'administrador';
  const esAN = () => rolActual === 'administrador' || rolActual === 'nomina';
  const hoy = () => new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
  const textoError = (e) => (typeof traducirErrorSupabase === 'function' ? traducirErrorSupabase(e) : (e && e.message) || String(e));
  const XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
  const XLSX_SRI = 'sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw';
  function cargarXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise((ok, mal) => { const s = document.createElement('script'); s.src = XLSX_URL; s.integrity = XLSX_SRI; s.crossOrigin = 'anonymous'; s.onload = () => ok(window.XLSX); s.onerror = () => mal(new Error('No se pudo cargar el lector de Excel.')); document.head.appendChild(s); });
  }

  const css = `
#panel-estructura .est-cab{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
#panel-estructura .est-sub{color:#5B6680;font-size:13px;margin:4px 0 0}
#panel-estructura .est-tabs{display:flex;gap:6px;margin:14px 0;flex-wrap:wrap}
#panel-estructura .est-tabs button,#panel-estructura .est-btn{margin:0;background:#fff;color:#16264A;border:1px solid #E5E9F1;border-radius:9px;padding:7px 12px;font:600 13px Inter,sans-serif;cursor:pointer}
#panel-estructura .est-tabs button[aria-current="true"]{background:#16264A;color:#fff;border-color:#16264A}
#panel-estructura .est-tabs button[data-alerta]{background:#FFF1C7;border-color:#F5B400;color:#6B4A00;font-weight:700}#panel-estructura .est-tabs button[data-alerta][aria-current="true"]{background:#F5B400;color:#16264A;border-color:#F5B400}
#panel-estructura .est-tabs .est-tab-acc{margin-left:auto;display:flex;gap:8px}
#panel-estructura .est-tabs .est-tab-desc{background:#fff;color:#16264A;border:1px solid #16264A;font-weight:700}
#panel-estructura .est-tabs .est-tab-imp{background:#F5B400;color:#16264A;border-color:#E0A300;font-weight:700}
#panel-estructura .est-tabs .est-tab-imp[aria-current="true"]{background:#16264A;color:#F5B400;border-color:#16264A}
#panel-estructura .est-paso{border:1px solid #E5E9F1;border-radius:12px;margin:14px 0;background:#fff}
#panel-estructura .est-paso>h3{margin:0;padding:12px 14px;background:#F3F5FA;border-radius:12px 12px 0 0;font-size:15px}
#panel-estructura .est-paso>h3 span{display:inline-block;width:24px;height:24px;line-height:24px;text-align:center;border-radius:50%;background:#16264A;color:#fff;margin-right:8px;font-size:13px}
#panel-estructura .est-paso>.est-in{padding:12px 14px}
#panel-estructura .est-ayuda{font-size:13px;color:#45506A;margin:0 0 6px}
#panel-estructura .est-ej{font-size:12px;color:#5B6680;background:#F7F8FB;border-left:3px solid #C9D2E5;padding:5px 8px;margin:0 0 8px}
#panel-estructura details.est-det>summary{cursor:pointer;font-size:13px;font-weight:600;color:#22489E;margin:6px 0}
#panel-estructura .est-ok{color:#1F6B33;font-weight:600}#panel-estructura .est-falta{color:#8A5A00;font-weight:600}
#panel-estructura .est-pend{color:#8A5A00;font-style:italic}
#panel-estructura .est-btn.pri{background:#16264A;color:#fff;border-color:#16264A}
#panel-estructura .est-btn:disabled{opacity:.45;cursor:default}
#panel-estructura .est-fil{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}
#panel-estructura .est-fil select{width:auto;min-width:180px;margin:0}
#panel-estructura table.est-t{width:100%;border-collapse:collapse;font-size:13px}
#panel-estructura .est-t th{background:#16264A;color:#fff;text-align:left;padding:6px 8px;font-size:12px;position:sticky;top:0}
#panel-estructura .est-t th.n,#panel-estructura .est-t td.n{text-align:right;font-variant-numeric:tabular-nums}
#panel-estructura .est-t td{padding:5px 8px;border-bottom:1px solid #EDF0F6;vertical-align:middle}
#panel-estructura .est-t tr.e-emp td{background:#DCE4F5;font-weight:700}
#panel-estructura .est-t tr.e-proy td{background:#F1F4FB;font-weight:600}
#panel-estructura .est-t tr.e-nodo{cursor:pointer}
#panel-estructura .est-t tr.e-nodo:hover td{background:#FAFBFE}
#panel-estructura .est-t tr.e-sel td{background:#FFF7DB!important}
#panel-estructura .est-t tr.e-inact td{color:#9AA3B5}
#panel-estructura .est-t tr.e-tot td{background:#16264A;color:#fff;font-weight:700}
#panel-estructura .est-tg{display:inline-block;width:18px;text-align:center;cursor:pointer;color:#5B6680;user-select:none}
#panel-estructura .est-chip{display:inline-block;font-size:11px;padding:1px 7px;border-radius:999px;background:#EEF1F7;color:#45506A;margin-left:6px}
#panel-estructura .est-her{color:#8A93A6;font-style:italic}
#panel-estructura .est-card{border:1px solid #E5E9F1;border-radius:12px;padding:14px;margin:12px 0;background:#fff}
#panel-estructura .est-card h3{margin:0 0 8px;font-size:15px}
#panel-estructura .est-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}
#panel-estructura .est-grid label{font-size:12px;color:#45506A;display:block;margin-bottom:3px}
#panel-estructura .est-grid input,#panel-estructura .est-grid select{margin:0}
#panel-estructura .est-msg{margin:10px 0;padding:9px 12px;border-radius:9px;font-size:13px;display:none}
#panel-estructura .est-msg.ok{display:block;background:#E8F4E5;color:#1F6B33}
#panel-estructura .est-msg.err{display:block;background:#FDECEA;color:#B42318}
#panel-estructura .est-msg.info{display:block;background:#EAF0FC;color:#22489E}
#panel-estructura .est-dec{border:1px solid #E5E9F1;border-radius:10px;padding:9px 11px;margin:6px 0}
#panel-estructura .est-dec.pend{border-color:#F0C36D;background:#FFFBEF}
#panel-estructura .est-dec b{font-size:13px}
#panel-estructura .est-dec small{display:block;color:#5B6680;margin:2px 0 6px}
#panel-estructura .est-dec select{margin:0;width:100%}
#panel-estructura .est-kpis{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0}
#panel-estructura .est-kpi{border:1px solid #E5E9F1;border-radius:10px;padding:8px 12px;min-width:120px}
#panel-estructura .est-kpi b{display:block;font-size:18px}
#panel-estructura .est-kpi span{font-size:12px;color:#5B6680}
#panel-estructura ul.est-l{margin:6px 0;padding-left:18px;font-size:13px}
#asigf-raiz .est-card{border:1px solid #E5E9F1;border-radius:12px;padding:14px;margin:0 0 12px;background:#fff}
#asigf-raiz table{width:100%;border-collapse:collapse;font-size:13px}#asigf-raiz td,#asigf-raiz th{padding:6px;border-bottom:1px solid #EDF0F6;text-align:left}
#asigf-raiz .est-msg{margin:10px 0;padding:9px 12px;border-radius:9px;font-size:13px;display:none}
#asigf-raiz .est-msg.ok{display:block;background:#E8F4E5;color:#1F6B33}#asigf-raiz .est-msg.err{display:block;background:#FDECEA;color:#B42318}#asigf-raiz .est-msg.info{display:block;background:#EAF0FC;color:#22489E}
#asigf-raiz .est-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}
#asigf-raiz .est-grid label{font-size:12px;color:#45506A;display:block;margin-bottom:3px}
#asigf-raiz .est-btn{margin:0;background:#fff;color:#16264A;border:1px solid #E5E9F1;border-radius:9px;padding:6px 11px;font:600 13px Inter,sans-serif;cursor:pointer}
#asigf-raiz .est-btn.pri{background:#16264A;color:#fff;border-color:#16264A}
#asigf-raiz .est-chip{display:inline-block;font-size:11px;padding:1px 7px;border-radius:999px;background:#EEF1F7;color:#45506A}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  // ------------------------------------------------------------------ datos
  const D = { proyectos: [], nodos: [], responsables: [], asignaciones: [], alias: [], localidades: [], empresas: [], niveles: [], centros: [], importaciones: [], pendientes: [], reglas: [] };
  let cargado = false;
  const abiertos = new Set(); let seleccion = null; let vista = 'arbol';
  const filtro = { empresa: '', proyecto: '', inactivos: false };
  async function q(p) { const r = await p; if (r.error) throw r.error; return r.data || []; }
  async function cargar() {
    const [pr, no, re, as, al, lo, em, ni, cc, pe, rg] = await Promise.all([
      q(sb.from('proyectos').select('*').order('nombre')),
      q(sb.from('estructura_nodos').select('*')),
      q(sb.from('estructura_responsables').select('*')),
      q(sb.from('personal_asignaciones').select('*')),
      q(sb.from('estructura_alias').select('*')),
      q(sb.from('localidades').select('*').order('nombre')),
      q(sb.from('empresas').select('id,nombre,razon_social,activo').order('nombre')),
      q(sb.from('estructura_niveles').select('*').order('orden')),
      q(sb.from('centros_costo').select('id,nombre,activo').order('nombre')),
      q(sb.from('estructura_pendientes').select('*').order('creado_en')),
      q(sb.from('importacion_reglas').select('*').order('creado_en'))]);
    Object.assign(D, { proyectos: pr, nodos: no, responsables: re, asignaciones: as, alias: al, localidades: lo, empresas: em, niveles: ni, centros: cc, pendientes: pe, reglas: rg });
    cargado = true;
  }
  const ctx = () => ({ reglas: D.reglas, pendientes: D.pendientes, proyectos: D.proyectos, nodos: D.nodos, responsables: D.responsables, asignaciones: D.asignaciones, alias: D.alias, localidades: D.localidades, empresas: D.empresas, personal: (typeof personal !== 'undefined' ? personal : []) });
  const nombreNivel = (orden) => { const n = D.niveles.find((x) => x.orden === orden); return n ? n.nombre : 'Nivel ' + orden; };
  const nodoPorId = (id) => D.nodos.find((n) => n.id === id);
  const proyPorId = (id) => D.proyectos.find((p) => p.id === id);
  function rutaNodo(id) { const out = []; let n = nodoPorId(id); while (n) { out.unshift(n.clave + ' ' + n.nombre); n = n.padre_id ? nodoPorId(n.padre_id) : null; } return out.join(' › '); }
  function etiquetaNodo(id) { const n = nodoPorId(id); if (!n) return '—'; const p = proyPorId(n.proyecto_id); return (p ? p.nombre + ' › ' : '') + rutaNodo(id); }
  function opcionesNodos(sel) {
    const porProy = new Map(); D.nodos.filter((n) => n.activo !== false).forEach((n) => { if (!porProy.has(n.proyecto_id)) porProy.set(n.proyecto_id, []); porProy.get(n.proyecto_id).push(n); });
    return [...porProy.entries()].map(([pid, ns]) => {
      ns.sort((a, b) => NUC.claveComparable(a.clave).localeCompare(NUC.claveComparable(b.clave), 'es', { numeric: true }));
      return `<optgroup label="${esc((proyPorId(pid) || {}).nombre || 'Proyecto')}">${ns.map((n) => `<option value="${n.id}"${n.id === sel ? ' selected' : ''}>${'  '.repeat(n.nivel - 1)}${esc(n.clave + ' ' + n.nombre)}</option>`).join('')}</optgroup>`;
    }).join('');
  }
  const optsLoc = (sel) => '<option value="">— Sin localidad propia —</option>' + D.localidades.filter((l) => l.activo !== false || l.id === sel).map((l) => `<option value="${l.id}"${l.id === sel ? ' selected' : ''}>${esc(l.nombre)}</option>`).join('');

  // ------------------------------------------------------------------ panel
  function msg(id, t, tipo) { const el = $(id); if (!el) return; el.textContent = t || ''; el.className = 'est-msg ' + (t ? tipo : ''); }
  async function abrirPanel() {
    const raiz = $('est-raiz'); if (!raiz) return;
    if (!esAN()) { raiz.innerHTML = ''; return; }
    { // Se recargan los datos cada vez que se abre Estructura (no hace falta un botón «Actualizar»).
      if (!cargado) raiz.innerHTML = '<p class="est-sub">Cargando estructura…</p>';
      try { await cargar(); } catch (e) { raiz.innerHTML = `<div class="est-msg err" style="display:block">No se pudo cargar la estructura: ${esc(textoError(e))}</div>`; return; }
    }
    pintar();
  }
  function pintar() {
    const raiz = $('est-raiz'); if (!raiz) return;
    const t = (v, txt) => `<button type="button" data-v="${v}" aria-current="${vista === v}">${txt}</button>`;
    raiz.innerHTML = `<div class="card"><div class="est-cab"><div><h2 style="margin:0">Estructura</h2>
      <p class="est-sub">Empresa operativa › proyecto › niveles › personal. El HC cuenta personas distintas con asignación principal vigente (el responsable cuenta si también está asignado como trabajador). Los importes de nómina se suman aquí cuando entre el concentrado (E6).</p></div></div>
      <nav class="est-tabs" id="est-tabs">${t('arbol', 'Árbol')}${t('localidad', 'Por localidad')}${t('proyectos', 'Proyectos y niveles')}${(() => { const n = D.pendientes.filter((p) => p.estado === 'pendiente').length + D.proyectos.filter((p) => !p.empresa_id).length; return t('pendientes', (n ? '⚠ ' : '') + 'Por completar' + (n ? ' (' + n + ')' : '')).replace('<button', n ? '<button data-alerta="1"' : '<button'); })()}<span class="est-tab-acc"><button type="button" class="est-tab-desc" id="est-descargar" title="Descarga la estructura como está hoy en BeeHuman. El mismo archivo se puede volver a importar.">⇩ Descargar Excel</button>${esAdmin() ? `<button type="button" class="est-tab-imp" data-v="importar" aria-current="${vista === 'importar'}">⇪ Importar desde Excel</button>` : ''}</span></nav>
      <div class="est-msg" id="est-msg" role="status"></div><div id="est-cuerpo"></div></div>`;
    $('est-tabs').onclick = (e) => { const b = e.target.closest('button[data-v]'); if (!b) return; vista = b.dataset.v; pintar(); };
    $('est-descargar').onclick = async () => { try { const X = await cargarXlsx(); X.writeFile(NUC.libroEstructura(X, ctx()), 'BeeHuman_estructura_' + new Date().toISOString().slice(0, 10) + '.xlsx'); } catch (e) { msg('est-msg', 'No se pudo generar el Excel: ' + textoError(e), 'err'); } };
    ({ arbol: pintarArbol, localidad: pintarLocalidad, proyectos: pintarProyectos, importar: pintarImportar, pendientes: pintarPendientes })[vista]();
  }

  // ------------------------------------------------------------------ árbol
  function pintarArbol() {
    const c = $('est-cuerpo');
    const A = NUC.construirArbol(ctx(), filtro);
    const empOpts = '<option value="">Todas las empresas operativas</option>' + D.empresas.map((e) => `<option value="${e.id}"${filtro.empresa === e.id ? ' selected' : ''}>${esc(e.nombre)}</option>`).join('') + `<option value="sin"${filtro.empresa === 'sin' ? ' selected' : ''}>Sin empresa operativa</option>`;
    const proyOpts = '<option value="">Todos los proyectos</option>' + D.proyectos.map((p) => `<option value="${p.id}"${filtro.proyecto === p.id ? ' selected' : ''}>${esc(p.nombre)}</option>`).join('');
    const filas = [];
    const fila = (n, prof, padreAbierto) => {
      if (!padreAbierto) return;
      const k = n.tipo + ':' + n.id; const tieneHijos = (n.hijos && n.hijos.length) || (n.tipo === 'nodo' && n.personas && n.personas.length);
      const abierto = abiertos.has(k);
      const tg = tieneHijos ? `<span class="est-tg" data-tg="${k}">${abierto ? '▾' : '▸'}</span>` : '<span class="est-tg"></span>';
      const pad = `padding-left:${8 + prof * 18}px`;
      if (n.tipo === 'empresa') filas.push(`<tr class="e-emp"><td style="${pad}">${tg}${esc(n.nombre)}</td><td></td><td></td><td class="n">${n.hc}</td><td class="n"></td><td class="n">${n.pend || ''}</td></tr>`);
      else if (n.tipo === 'proyecto') filas.push(`<tr class="e-proy"><td style="${pad}">${tg}${esc(n.nombre)}${n.clave ? `<span class="est-chip">clave ${esc(n.clave)}</span>` : ''}</td><td></td><td></td><td class="n">${n.hc}</td><td class="n">${n.otras || ''}</td><td class="n">${n.pend || ''}</td></tr>`);
      else {
        const r = n.responsable ? (n.responsable.pendiente ? `<span class="est-pend">${esc(n.responsable.texto)} (pendiente de vincular)</span>` : `<span class="${n.responsable.heredado ? 'est-her' : ''}">${esc(n.responsable.texto)}${n.responsable.heredado ? ' (heredado)' : ''}</span>`) : '<span class="est-her">Sin responsable</span>';
        const l = n.localidad ? `<span class="${n.localidad.heredada ? 'est-her' : ''}">${esc(n.localidad.nombre)}${n.localidad.heredada ? ' (heredada)' : ''}</span>` : '';
        filas.push(`<tr class="e-nodo${seleccion === n.id ? ' e-sel' : ''}${n.activo ? '' : ' e-inact'}" data-nodo="${n.id}"><td style="${pad}">${tg}<b>${esc(n.clave)}</b> ${esc(n.nombre)}<span class="est-chip">${esc(NUC.TIPOS[n.tipoNivel] || n.tipoNivel)}</span>${n.activo ? '' : '<span class="est-chip">inactivo</span>'}</td><td>${r}</td><td>${l}</td><td class="n">${n.hc}</td><td class="n">${n.otras || ''}</td><td class="n">${n.pend || ''}</td></tr>`);
        if (abierto) n.personas.forEach((p) => filas.push(p.tipo === 'pendiente' ? `<tr><td style="padding-left:${8 + (prof + 1) * 18 + 18}px" class="est-pend">◦ ${esc(p.nombre)} <span class="est-chip">pendiente de vincular${p.rol === 'responsable' ? ' · responsable' : ''}</span></td><td></td><td>${esc(p.localidad || '')}</td><td></td><td></td><td class="n">${p.rol === 'trabajador' ? 1 : ''}</td></tr>` : `<tr><td style="padding-left:${8 + (prof + 1) * 18 + 18}px">• <a href="#" data-persona="${p.id}">${esc(p.nombre || 'Persona')}</a>${p.tipo !== 'principal' ? `<span class="est-chip">${p.tipo}</span>` : ''}${p.esResponsable ? '<span class="est-chip">responsable</span>' : ''}</td><td></td><td>${p.localidad ? esc(p.localidad) + (p.excepcionLocalidad ? ' <span class="est-chip">excepción</span>' : '') : ''}</td><td class="n">${p.tipo === 'principal' ? 1 : ''}</td><td class="n">${p.tipo !== 'principal' ? 1 : ''}</td><td></td></tr>`));
      }
      (n.hijos || []).forEach((h) => fila(h, prof + 1, abierto));
    };
    A.raices.forEach((r) => fila(r, 0, true));
    c.innerHTML = `<div class="est-fil"><select id="est-f-emp">${empOpts}</select><select id="est-f-proy">${proyOpts}</select>
      <label style="font-size:13px;display:flex;gap:6px;align-items:center"><input type="checkbox" id="est-f-inact" style="width:auto;margin:0"${filtro.inactivos ? ' checked' : ''}> Ver inactivos</label>
      <button type="button" class="est-btn" id="est-exp">Expandir todo</button><button type="button" class="est-btn" id="est-con">Contraer todo</button>
      ${esAdmin() ? '<button type="button" class="est-btn pri" id="est-nuevo1">+ Nivel en un proyecto</button>' : ''}</div>
      <div class="est-kpis"><div class="est-kpi"><b>${A.total}</b><span>HC con asignación principal</span></div><div class="est-kpi"><b>${A.sinAsignar}</b><span>Personas activas sin asignación principal</span></div><div class="est-kpi"><b>${D.nodos.filter((n) => n.activo !== false).length}</b><span>Niveles activos</span></div><div class="est-kpi"><b>${A.pendientes}</b><span>Pendientes de vincular (no cuentan en HC)</span></div></div>
      <div id="est-editor"></div>
      <div style="overflow:auto;max-height:70vh"><table class="est-t"><thead><tr><th>Estructura</th><th>Responsable</th><th>Localidad</th><th class="n">HC</th><th class="n">Adic./temp.</th><th class="n">Pend.</th></tr></thead>
      <tbody>${filas.join('') || '<tr><td colspan="6">Todavía no hay niveles. Créalos aquí o impórtalos desde Excel.</td></tr>'}<tr class="e-tot"><td>Total general</td><td></td><td></td><td class="n">${A.total}</td><td></td><td class="n">${A.pendientes || ''}</td></tr></tbody></table></div>`;
    $('est-f-emp').onchange = (e) => { filtro.empresa = e.target.value; pintarArbol(); };
    $('est-f-proy').onchange = (e) => { filtro.proyecto = e.target.value; pintarArbol(); };
    $('est-f-inact').onchange = (e) => { filtro.inactivos = e.target.checked; pintarArbol(); };
    $('est-exp').onclick = () => { const marcar = (n) => { abiertos.add(n.tipo + ':' + n.id); (n.hijos || []).forEach(marcar); }; A.raices.forEach(marcar); pintarArbol(); };
    $('est-con').onclick = () => { abiertos.clear(); pintarArbol(); };
    if ($('est-nuevo1')) $('est-nuevo1').onclick = () => editorNuevo(null);
    c.querySelector('tbody').onclick = (e) => {
      const tg = e.target.closest('[data-tg]'); if (tg) { const k = tg.dataset.tg; abiertos.has(k) ? abiertos.delete(k) : abiertos.add(k); pintarArbol(); return; }
      const ap = e.target.closest('[data-persona]'); if (ap) { e.preventDefault(); if (typeof abrirDetalle === 'function') abrirDetalle(ap.dataset.persona); return; }
      const tr = e.target.closest('tr[data-nodo]'); if (tr) { seleccion = tr.dataset.nodo; pintarArbol(); editorNodo(seleccion); }
    };
    if (seleccion && nodoPorId(seleccion)) editorNodo(seleccion);
  }

  // Editor de un nivel (solo Administrador edita; Nómina consulta)
  async function editorNodo(id) {
    const n = nodoPorId(id); const box = $('est-editor'); if (!n || !box) return;
    const p = proyPorId(n.proyecto_id); const r = D.responsables.find((x) => x.nodo_id === id && !x.hasta);
    const alias = D.alias.filter((a) => a.nodo_id === id);
    const pers = (typeof personal !== 'undefined' ? personal : []).filter((x) => !x.fecha_baja).sort((a, b) => String(a.nombre_completo).localeCompare(String(b.nombre_completo), 'es'));
    const dis = esAdmin() ? '' : ' disabled';
    box.innerHTML = `<div class="est-card"><h3>${esc(n.clave)} ${esc(n.nombre)} <span class="est-chip">${esc(nombreNivel(n.nivel))}</span></h3>
      <p class="est-sub" style="margin:0 0 10px">${esc(p ? p.nombre : '')} › ${esc(rutaNodo(id))}</p>
      <div class="est-grid">
        <div><label>Clave (original, no cambia)</label><input value="${esc(n.clave)}" disabled></div>
        <div><label>Nombre</label><input id="ed-nombre" value="${esc(n.nombre)}"${dis}></div>
        <div><label>Tipo</label><select id="ed-tipo"${dis}>${Object.entries(NUC.TIPOS).map(([k, v]) => `<option value="${k}"${n.tipo === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
        <div><label>Localidad propia (la heredan los niveles de abajo)</label><select id="ed-loc"${dis}>${optsLoc(n.localidad_id)}</select></div>
        <div><label>Centro de costo (no es responsable)</label><select id="ed-cc"${dis}><option value="">— Ninguno —</option>${D.centros.map((c2) => `<option value="${c2.id}"${c2.id === n.centro_costo_id ? ' selected' : ''}>${esc(c2.nombre)}</option>`).join('')}</select></div>
        <div><label>Fecha efectiva del cambio</label><input type="date" id="ed-fecha" value="${hoy()}"${dis}></div>
      </div>
      <h3 style="margin-top:14px">Responsable</h3>
      <p class="est-sub" style="margin:0 0 6px">Actual: ${r ? esc(r.personal_id ? ((pers.find((x) => x.id === r.personal_id) || {}).nombre_completo || 'Persona') : r.externo + ' (sin ficha)') + ' desde ' + esc(BH_fechas.aMx(r.desde)) : 'sin responsable propio'}. El responsable no se cuenta en el HC a menos que también tenga asignación en el nivel.</p>
      <div class="est-grid">
        <div><label>Responsable</label><select id="ed-resp"${dis}><option value="">— Sin responsable —</option><option value="__ext"${r && r.externo ? ' selected' : ''}>Sin ficha (escribir nombre)…</option>${pers.map((x) => `<option value="${x.id}"${r && r.personal_id === x.id ? ' selected' : ''}>${esc(x.nombre_completo)}</option>`).join('')}</select></div>
        <div><label>Nombre (si no tiene ficha)</label><input id="ed-ext" value="${esc(r && r.externo || '')}"${dis}></div>
        <div><label>Desde</label><input type="date" id="ed-rdesde" value="${hoy()}"${dis}></div>
        <div style="display:flex;align-items:flex-end;gap:6px"><label style="display:flex;gap:6px;align-items:center;font-size:12px"><input type="checkbox" id="ed-rtrab" style="width:auto;margin:0"${dis}> Asignarlo también como trabajador aquí</label></div>
      </div>
      <h3 style="margin-top:14px">Nombres alternos</h3>
      <p class="est-sub" style="margin:0 0 6px">${alias.length ? alias.map((a) => `<span class="est-chip">${esc(a.texto)}${a.fuente ? ' · ' + esc(a.fuente) : ''}</span>`).join(' ') : 'Ninguno.'} Se usan para reconocer el nivel en importaciones y en la nómina.</p>
      ${esAdmin() ? `<div class="est-fil"><input id="ed-alias" placeholder="Nuevo nombre alterno (p. ej. TEX)" style="max-width:260px;margin:0"><button type="button" class="est-btn" id="ed-alias-add">Agregar</button></div>` : ''}
      <div class="est-msg" id="ed-msg"></div>
      <div class="est-fil" style="margin-top:10px">${esAdmin() ? `<button type="button" class="est-btn pri" id="ed-guardar">Guardar cambios</button><button type="button" class="est-btn" id="ed-hijo">+ Nivel debajo</button><button type="button" class="est-btn" id="ed-activo">${n.activo === false ? 'Reactivar' : 'Desactivar'}</button>` : ''}<button type="button" class="est-btn" id="ed-hist">Ver historial</button><button type="button" class="est-btn" id="ed-cerrar">Cerrar</button></div>
      <div id="ed-hist-box"></div></div>`;
    $('ed-cerrar').onclick = () => { seleccion = null; box.innerHTML = ''; pintarArbol(); };
    $('ed-hist').onclick = async () => {
      try {
        const h = await q(sb.from('estructura_nodos_historial').select('*').eq('nodo_id', id).order('creado_en', { ascending: false }));
        const rs = D.responsables.filter((x) => x.nodo_id === id).sort((a, b) => String(b.desde).localeCompare(a.desde));
        $('ed-hist-box').innerHTML = `<div class="est-card"><b>Cambios del nivel</b><ul class="est-l">${h.map((x) => `<li>${esc(BH_fechas.aMx(x.fecha_efectiva))} · ${esc(x.campo)}: ${esc(valorHist(x.campo, x.valor_anterior))} → ${esc(valorHist(x.campo, x.valor_nuevo))}</li>`).join('') || '<li>Sin cambios registrados.</li>'}</ul>
          <b>Responsables</b><ul class="est-l">${rs.map((x) => `<li>${esc(x.personal_id ? ((personal.find((y) => y.id === x.personal_id) || {}).nombre_completo || 'Persona') : x.externo)} · ${esc(BH_fechas.aMx(x.desde))} – ${x.hasta ? esc(BH_fechas.aMx(x.hasta)) : 'vigente'}</li>`).join('') || '<li>Ninguno.</li>'}</ul></div>`;
      } catch (e) { msg('ed-msg', 'No se pudo leer el historial: ' + textoError(e), 'err'); }
    };
    if (!esAdmin()) return;
    $('ed-alias-add').onclick = async () => {
      const t = $('ed-alias').value.trim(); if (!t) return;
      const { error } = await sb.from('estructura_alias').insert({ nodo_id: id, texto: t, fuente: 'captura en pantalla' });
      if (error) return msg('ed-msg', 'No se guardó: ' + textoError(error), 'err');
      await recargarYEditar(id, 'Nombre alterno agregado.');
    };
    $('ed-hijo').onclick = () => editorNuevo(id);
    $('ed-activo').onclick = async () => {
      if (n.activo !== false) {
        const vivos = D.asignaciones.filter((a) => a.nodo_id === id && !a.hasta).length;
        const hijosV = D.nodos.filter((x) => x.padre_id === id && x.activo !== false).length;
        if (vivos || hijosV) return msg('ed-msg', `No se puede desactivar: tiene ${vivos} asignación(es) vigente(s) y ${hijosV} nivel(es) activo(s) debajo. Muévelos o termínalos primero.`, 'err');
      }
      const { error } = await sb.from('estructura_nodos').update({ activo: n.activo === false, vigente_desde: $('ed-fecha').value || hoy() }).eq('id', id);
      if (error) return msg('ed-msg', 'No se guardó: ' + textoError(error), 'err');
      await recargarYEditar(id, n.activo === false ? 'Nivel reactivado.' : 'Nivel desactivado (se conserva con su historial).');
    };
    $('ed-guardar').onclick = async () => {
      const fecha = $('ed-fecha').value; if (!fecha) return msg('ed-msg', 'Escribe la fecha efectiva.', 'err');
      const cambios = {};
      const nom = $('ed-nombre').value.trim().replace(/\s+/g, ' ').toUpperCase();
      if (!nom) return msg('ed-msg', 'El nombre no puede quedar vacío.', 'err');
      if (nom !== n.nombre) cambios.nombre = nom;
      if ($('ed-tipo').value !== n.tipo) cambios.tipo = $('ed-tipo').value;
      if (($('ed-loc').value || null) !== (n.localidad_id || null)) cambios.localidad_id = $('ed-loc').value || null;
      if (($('ed-cc').value || null) !== (n.centro_costo_id || null)) cambios.centro_costo_id = $('ed-cc').value || null;
      try {
        if (Object.keys(cambios).length) {
          cambios.vigente_desde = fecha;
          const { error } = await sb.from('estructura_nodos').update(cambios).eq('id', id); if (error) throw error;
          if (cambios.nombre) await sb.from('estructura_alias').insert({ nodo_id: id, texto: n.nombre, fuente: 'nombre anterior' });
        }
        // Responsable
        const vr = $('ed-resp').value; const ext = $('ed-ext').value.trim(); const desde = $('ed-rdesde').value || hoy();
        const nuevo = vr === '' ? null : vr === '__ext' ? (ext ? { externo: ext } : null) : { personal_id: vr };
        if (vr === '__ext' && !ext) throw new Error('Escribe el nombre del responsable sin ficha.');
        const igual = (!r && !nuevo) || (r && nuevo && ((nuevo.personal_id && r.personal_id === nuevo.personal_id) || (nuevo.externo && r.externo === nuevo.externo.toUpperCase().replace(/\s+/g, ' '))));
        if (!igual) {
          if (r) { const { error } = await sb.from('estructura_responsables').update({ hasta: desde > r.desde ? restarDia(desde) : r.desde }).eq('id', r.id); if (error) throw error; }
          if (nuevo) { const { error } = await sb.from('estructura_responsables').insert(Object.assign({ nodo_id: id, desde }, nuevo)); if (error) throw error; }
        }
        if ($('ed-rtrab').checked && nuevo && nuevo.personal_id) {
          const ya = D.asignaciones.find((a) => a.personal_id === nuevo.personal_id && a.tipo === 'principal' && !a.hasta);
          if (!ya) { const { error } = await sb.from('personal_asignaciones').insert({ personal_id: nuevo.personal_id, nodo_id: id, tipo: 'principal', desde, motivo: 'Responsable que también trabaja en el nivel' }); if (error) throw error; }
          else if (ya.nodo_id !== id) { const { error } = await sb.from('personal_asignaciones').insert({ personal_id: nuevo.personal_id, nodo_id: id, tipo: 'adicional', desde, motivo: 'Responsable que también trabaja en el nivel' }); if (error) throw error; }
        }
        await recargarYEditar(id, 'Cambios guardados.');
      } catch (e) { msg('ed-msg', 'No se guardó: ' + textoError(e), 'err'); await recargarSilencioso(); }
    };
  }
  function valorHist(campo, v) {
    if (v == null) return '—';
    if (campo === 'localidad_id') return (D.localidades.find((l) => l.id === v) || {}).nombre || v;
    if (campo === 'centro_costo_id') return (D.centros.find((l) => l.id === v) || {}).nombre || v;
    if (campo === 'padre_id') return rutaNodo(v) || v;
    if (campo === 'tipo') return NUC.TIPOS[v] || v;
    return v;
  }
  const restarDia = (iso) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
  async function recargarSilencioso() { try { await cargar(); } catch (e) { /* se reintenta al actualizar */ } }
  async function recargarYEditar(id, texto) { await recargarSilencioso(); pintarArbol(); if (id) { seleccion = id; await editorNodo(id); } msg('ed-msg', texto, 'ok'); }

  function editorNuevo(padreId) {
    const box = $('est-editor'); const padre = padreId ? nodoPorId(padreId) : null;
    box.innerHTML = `<div class="est-card"><h3>${padre ? 'Nuevo nivel debajo de ' + esc(padre.clave + ' ' + padre.nombre) : 'Nuevo nivel en un proyecto'}</h3>
      <div class="est-grid">
        ${padre ? '' : `<div><label>Proyecto</label><select id="nv-proy">${D.proyectos.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select></div>`}
        <div><label>Clave (se conserva tal cual)</label><input id="nv-clave" placeholder="${padre ? esc(padre.clave) + '.1' : 'p. ej. 7.2'}"></div>
        <div><label>Nombre</label><input id="nv-nombre"></div>
        <div><label>Tipo</label><select id="nv-tipo">${Object.entries(NUC.TIPOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div><label>Localidad propia</label><select id="nv-loc">${optsLoc(null)}</select></div>
        <div><label>Vigente desde</label><input type="date" id="nv-desde" value="${hoy()}"></div>
      </div><div class="est-msg" id="nv-msg"></div>
      <div class="est-fil" style="margin-top:10px"><button type="button" class="est-btn pri" id="nv-ok">Crear nivel</button><button type="button" class="est-btn" id="nv-no">Cancelar</button></div></div>`;
    $('nv-no').onclick = () => { box.innerHTML = ''; };
    $('nv-ok').onclick = async () => {
      const fila = { proyecto_id: padre ? padre.proyecto_id : $('nv-proy').value, padre_id: padre ? padre.id : null, nivel: padre ? padre.nivel + 1 : 1, clave: $('nv-clave').value.trim(), nombre: $('nv-nombre').value.trim(), tipo: $('nv-tipo').value, localidad_id: $('nv-loc').value || null, vigente_desde: $('nv-desde').value || hoy() };
      if (!fila.clave || !fila.nombre) return msg('nv-msg', 'Escribe la clave y el nombre.', 'err');
      if (D.nodos.some((x) => x.proyecto_id === fila.proyecto_id && NUC.claveComparable(x.clave) === NUC.claveComparable(fila.clave))) return msg('nv-msg', 'Ya existe un nivel con esa clave en el proyecto.', 'err');
      if (fila.nivel > 8) return msg('nv-msg', 'El máximo es de 8 niveles debajo del proyecto.', 'err');
      const { data, error } = await sb.from('estructura_nodos').insert(fila).select().single();
      if (error) return msg('nv-msg', 'No se creó: ' + textoError(error), 'err');
      if (padre) abiertos.add('nodo:' + padre.id);
      abiertos.add('proyecto:' + fila.proyecto_id);
      await recargarYEditar(data.id, 'Nivel creado.');
    };
  }

  // ------------------------------------------------------------------ por localidad
  function pintarLocalidad() {
    const L = NUC.porLocalidad(ctx());
    $('est-cuerpo').innerHTML = `<p class="est-sub">Personas con asignación principal vigente, por su localidad efectiva (la de su asignación o la heredada de su nivel), en todos los proyectos. La localidad no tiene que ser un nivel.</p>
      <table class="est-t"><thead><tr><th>Localidad</th><th>Proyectos</th><th class="n">HC</th></tr></thead><tbody>
      ${L.map((x) => `<tr><td><b>${esc(x.localidad)}</b></td><td>${x.proyectos.map((p) => esc(p.proyecto) + ' (' + p.hc + ')').join(' · ')}</td><td class="n">${x.hc}</td></tr>`).join('') || '<tr><td colspan="3">Sin asignaciones todavía.</td></tr>'}</tbody></table>`;
  }

  // ------------------------------------------------------------------ proyectos y nombres de niveles
  function pintarProyectos() {
    const dis = esAdmin() ? '' : ' disabled';
    const maxNivel = Math.max(3, ...D.nodos.map((n) => n.nivel));
    $('est-cuerpo').innerHTML = `<div class="est-card"><h3>Proyectos</h3><p class="est-sub">La clave del proyecto es la de tu operación (p. ej. 7). La empresa operativa agrupa los proyectos (vista Operativo); la empresa que paga a cada persona es su patrón, en su ficha (vista Nómina).</p>
      <table class="est-t"><thead><tr><th>Proyecto</th><th>Clave</th><th>Empresa operativa</th><th></th></tr></thead><tbody>
      ${D.proyectos.map((p) => `<tr><td>${esc(p.nombre)}</td><td><input data-pc="${p.id}" value="${esc(p.clave || '')}" style="margin:0;max-width:110px"${dis}></td>
        <td><select data-pe="${p.id}" style="margin:0"${dis}><option value="">— Sin empresa operativa —</option>${D.empresas.map((e) => `<option value="${e.id}"${p.empresa_id === e.id ? ' selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></td>
        <td>${esAdmin() ? `<button type="button" class="est-btn" data-pg="${p.id}">Guardar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
      <div class="est-card"><h3>Nombres de los niveles</h3><p class="est-sub">Nombre genérico de cada profundidad debajo del proyecto, para tu operación. No obliga a que todos los proyectos lleguen al mismo nivel; el significado de cada nivel lo da su tipo.</p>
      <div class="est-grid">${Array.from({ length: maxNivel }, (_, i) => i + 1).map((o) => `<div><label>Nivel ${o}</label><input data-nv="${o}" value="${esc((D.niveles.find((x) => x.orden === o) || {}).nombre || '')}" placeholder="${['Estructura', 'Subestructura', 'Grupo'][o - 1] || 'Nivel ' + o}"${dis}></div>`).join('')}</div>
      ${esAdmin() ? '<div class="est-fil" style="margin-top:10px"><button type="button" class="est-btn pri" id="nv-guardar">Guardar nombres</button></div>' : ''}</div>`;
    if (!esAdmin()) return;
    $('est-cuerpo').onclick = async (e) => {
      const b = e.target.closest('[data-pg]'); if (!b) return;
      const id = b.dataset.pg; const clave = document.querySelector(`[data-pc="${id}"]`).value.trim() || null; const empresa_id = document.querySelector(`[data-pe="${id}"]`).value || null;
      const { error } = await sb.from('proyectos').update({ clave, empresa_id }).eq('id', id);
      if (error) return msg('est-msg', 'No se guardó el proyecto: ' + (String(error.message).includes('proyectos_clave_uq') ? 'esa clave ya la usa otro proyecto.' : textoError(error)), 'err');
      await recargarSilencioso(); pintarProyectos(); msg('est-msg', 'Proyecto guardado.', 'ok');
    };
    $('nv-guardar').onclick = async () => {
      try {
        for (const el of document.querySelectorAll('[data-nv]')) {
          const orden = Number(el.dataset.nv); const nombre = el.value.trim(); const ex = D.niveles.find((x) => x.orden === orden);
          if (!nombre) continue;
          if (ex && ex.nombre !== nombre) { const { error } = await sb.from('estructura_niveles').update({ nombre }).eq('id', ex.id); if (error) throw error; }
          else if (!ex) { const { error } = await sb.from('estructura_niveles').insert({ orden, nombre }); if (error) throw error; }
        }
        await recargarSilencioso(); pintarProyectos(); msg('est-msg', 'Nombres de niveles guardados.', 'ok');
      } catch (e) { msg('est-msg', 'No se guardó: ' + textoError(e), 'err'); }
    };
  }

  // ------------------------------------------------------------------ importador
  let imp = null; // { A, plan, archivo, libro }
  function pintarImportar() {
    $('est-cuerpo').innerHTML = `<div class="est-card"><h3>Importar desde tu Excel</h3>
      <p class="est-ayuda">Sube tu Excel tal como lo usas: una lista de personal (nombre, obra, área, jefe, sucursal…) o tu tabla por proyecto. No necesitas una plantilla de BeeHuman. BeeHuman reconoce las hojas y columnas, aplica lo que ya sabe de tu empresa y te pregunta solo lo indispensable. Nada se guarda, se fusiona ni se borra hasta que confirmes.</p>
      <div class="est-fil"><input type="file" id="imp-arch" accept=".xlsx,.xls,.xlsb,.csv" style="max-width:320px;margin:0"><button type="button" class="est-btn pri" id="imp-sim" disabled>Revisar archivo</button><button type="button" class="est-btn" id="imp-reglas">Lo que BeeHuman recuerda</button><button type="button" class="est-btn" id="imp-hist">Importaciones anteriores</button><button type="button" class="est-btn" id="imp-plantilla">Plantilla (opcional)</button></div>
      <div class="est-msg" id="imp-msg"></div><div id="imp-res"></div></div>`;
    $('imp-arch').onchange = async (e) => {
      const f = e.target.files[0]; imp = null; $('imp-res').innerHTML = ''; if (!f) return;
      try {
        const X = await cargarXlsx(); const libro = X.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
        imp = { libro, archivo: f.name, X, usar: [], mapeo: {} }; $('imp-sim').disabled = false;
        msg('imp-msg', `${f.name}: ${libro.SheetNames.length} hoja(s). Pulsa «Revisar archivo».`, 'info');
      } catch (er) { msg('imp-msg', 'No se pudo leer el archivo: ' + textoError(er), 'err'); }
    };
    $('imp-sim').onclick = simular;
    $('imp-plantilla').onclick = descargarPlantilla;
    $('imp-hist').onclick = historialImportaciones;
    $('imp-reglas').onclick = pintarReglas;
  }
  async function simular() {
    if (!imp) return;
    try { await cargar(); } catch (e) { return msg('imp-msg', 'No se pudo leer la estructura actual: ' + textoError(e), 'err'); }
    const X = imp.X;
    const hojas = imp.libro.SheetNames.map((n) => ({ nombre: n, aoa: X.utils.sheet_to_json(imp.libro.Sheets[n], { header: 1, defval: '', raw: true }).map((r) => r.map((v) => v instanceof Date ? v.toISOString().slice(0, 10) : v)) }));
    imp.A = NUC.analizarLibro(hojas, ctx(), imp.archivo, { usar: imp.usar, mapeo: imp.mapeo });
    imp.opc = imp.opc || { cerrarPrincipal: false, reemplazarResponsables: false, crearPendientes: false };
    msg('imp-msg', 'Revisión lista. Nada se ha guardado todavía.', 'info');
    pintarSimulacion();
  }
  const nombreEmp = (id) => (D.empresas.find((e) => e.id === id) || {}).nombre || '';
  const COLS = window.BH_columnas;
  const ORIGEN = { elegido: 'elegido por ti', recordado: 'recordado de tu empresa', 'sinónimo': 'reconocido por el nombre', contenido: 'reconocido por el contenido', 'propia de BeeHuman': 'columna de BeeHuman' };
  function selectorCampo(hoja, n, actual) {
    return `<select data-colmap="${esc(hoja)}" data-coln="${esc(n)}" style="margin:0;min-width:200px"><option value=""${actual === undefined ? ' selected' : ''}>— Elige —</option>${COLS.camposDe('estructura').map((c) => `<option value="${c.id}"${actual === c.id ? ' selected' : ''}>${esc(c.etiqueta)}</option>`).join('')}<option value="__no"${actual === null ? ' selected' : ''}>No usar (se conserva en el registro)</option></select>`;
  }
  function tablaColumnas(A) {
    return Object.entries(A.columnas || {}).map(([hoja, cols]) => {
      const vis = cols.filter((c) => c.estado !== 'vacia'); const rev = vis.filter((c) => c.estado === 'nueva' || c.estado === 'ambigua').length;
      return `<details class="est-det"${rev ? ' open' : ''}><summary>Columnas de «${esc(hoja)}»: ${vis.filter((c) => c.campo).length} reconocidas${rev ? `, <span class="est-falta">${rev} por revisar</span>` : ''} — puedes corregir cualquiera</summary>
        <table class="est-t"><thead><tr><th>Encabezado en tu archivo</th><th>Ejemplos</th><th>Campo en BeeHuman</th><th>Cómo se decidió</th></tr></thead><tbody>
        ${vis.map((c) => `<tr><td><b>${esc(c.encabezado)}</b>${c.estado === 'nueva' ? ' <span class="est-chip" style="background:#FFF4D6">nueva</span>' : c.estado === 'ambigua' ? ' <span class="est-chip" style="background:#FFF4D6">ambigua</span>' : ''}${c.motivo ? `<br><small class="est-sub">${esc(c.motivo)}</small>` : ''}</td><td><small>${esc(c.muestra.join(' · '))}</small></td><td>${selectorCampo(hoja, c.n, c.estado === 'nueva' || c.estado === 'ambigua' ? undefined : c.campo)}</td><td><small>${esc(c.campo === 'importe' ? 'importe (por contenido)' : ORIGEN[c.origen] || (c.estado === 'nueva' ? 'sin reconocer' : ''))}</small></td></tr>`).join('')}</tbody></table></details>`;
    }).join('');
  }
  function tarjetaPregunta(A, q, i) {
    const cab = (listo) => `<h3>Pregunta ${i + 1} de ${A.preguntas.length}: ${esc(q.titulo)} ${listo ? '<span class="est-ok">· respondida</span>' : '<span class="est-falta">· por responder</span>'}</h3><p class="est-ayuda">${esc(q.ayuda || '')}</p>`;
    if (q.tipo === 'columnas') return `<div class="est-card">${cab(false)}${q.items.map((c) => `<div class="est-dec pend" style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><span><b>«${esc(c.encabezado)}»</b> <small>${esc(c.hoja)} · ${esc(c.motivo)}${c.muestra.length ? ' · p. ej. ' + esc(c.muestra.join(', ')) : ''}${c.propuesta ? ' · sugerencia: ' + esc(COLS.etiqueta(c.propuesta)) : ''}</small></span>${selectorCampo(c.hoja, c.n, undefined)}</div>`).join('')}</div>`;
    if (q.tipo === 'empresa') {
      const ds = q.miembros.map((id) => A.decisiones.find((x) => x.id === id)); const faltan = ds.filter((d) => !d.elegido).length;
      return `<div class="est-card">${cab(!faltan)}<div class="est-fil">${D.empresas.filter((e) => e.activo !== false).map((e) => `<button type="button" class="est-btn" data-emp-todos="${e.id}">Todos los que faltan → ${esc(e.nombre)}</button>`).join('')}</div>
        ${ds.map((d) => `<div class="est-dec${d.elegido ? '' : ' pend'}"><b>${esc(d.titulo)}</b><small>${esc(d.detalle)}</small><select data-emp="${d.id}"><option value="">— Elige la empresa —</option>${d.opciones.map(([v, t]) => `<option value="${v}"${d.elegido === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`).join('')}</div>`;
    }
    if (q.tipo === 'pares') {
      const pend = A.pares.filter((p) => p.respuesta == null).length;
      return `<div class="est-card">${cab(!pend)}<div class="est-fil"><button type="button" class="est-btn" data-pares="si">Todos son lo mismo</button><button type="button" class="est-btn" data-pares="no">Ninguno es lo mismo</button></div>
        ${A.pares.map((p) => { const N = A.nodos.get(p.nodo); return `<div class="est-dec${p.respuesta == null ? ' pend' : ''}" style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><span><b>«${esc(p.a)}» y «${esc(p.b)}»</b><small>${esc(N ? N.clave + ' ' + N.nombre : '')}${p.tipo === 'nombre_existente' ? ' · el primero es el nombre actual en BeeHuman' : ''}</small></span>
          <span style="display:flex;gap:6px"><button type="button" class="est-btn${p.respuesta === true ? ' pri' : ''}" data-par="${p.id}" data-v="si">Sí, es lo mismo</button><button type="button" class="est-btn${p.respuesta === false ? ' pri' : ''}" data-par="${p.id}" data-v="no">No, son distintos</button></span></div>`; }).join('')}</div>`;
    }
    const miembros = q.miembros.map((id) => A.decisiones.find((x) => x.id === id));
    return `<div class="est-card">${cab(q.respuesta && (q.respuesta !== 'uno' || miembros.every((d) => d.elegido)))}
      <div class="est-fil">${q.opciones.map(([v, t]) => `<button type="button" class="est-btn${q.respuesta === v ? ' pri' : ''}" data-q="${q.id}" data-v="${v}">${esc(t)}</button>`).join('')}</div>
      <details class="est-det"${q.respuesta === 'uno' ? ' open' : ''}><summary>${q.respuesta === 'uno' ? 'Elige caso por caso' : `Ver los ${miembros.length} casos`} (puedes cambiar cualquiera como excepción)</summary>
      ${miembros.map((d) => `<div class="est-dec${!d.elegido ? ' pend' : ''}"><b>${esc(d.titulo)}</b><small>${esc(d.detalle || '')}</small><select data-exc="${d.id}"><option value="">${d.excepcion ? '— Quitar excepción —' : '— Según la respuesta general —'}</option>${d.opciones.map(([v, t]) => `<option value="${esc(v)}"${d.excepcion === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`).join('')}</details></div>`;
  }
  function pintarSimulacion() {
    const A = imp.A; const plan = NUC.construirPlan(A, ctx(), imp.opc); imp.plan = plan;
    const R = NUC.resumenPlan(plan); const pend = NUC.pendientes(A); const conf = NUC.conflictos(A);
    const filasPlan = plan.nodos.filter((n) => n.accion !== 'referencia' || n.renombrar).map((n) => {
      const pr = plan.proyectos.find((p) => p.ref === n.proyecto_ref) || {};
      const f = plan.resumen.fuente_por_nivel[(pr.clave || '') + ' / ' + n.clave] || {};
      const montos = Object.entries(f.montos || {}).map(([k, v]) => esc(k) + ' ' + Number(v).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })).join(' · ');
      const loc = n.localidad_ref ? (plan.localidades.find((l) => l.ref === n.localidad_ref) || {}).nombre : '';
      const padre = n.padre_ref ? (plan._info.get(n.padre_ref) || {}) : null;
      return `<tr><td>${esc(pr.nombre || '')}</td><td>${padre ? esc(padre.clave) + ' › ' : ''}<b>${esc(n.clave)}</b> ${esc(n.nombre || '')}</td><td>${esc(NUC.TIPOS[n.tipo] || n.tipo || '')}</td><td>${esc(loc || '')}</td><td>${{ crear: 'Alta', actualizar: 'Cambio', referencia: 'Sin cambio' }[n.accion]}</td><td class="n">${f.filas || ''}</td><td class="n">${f.hc || ''}</td><td>${montos}</td></tr>`;
    }).join('');
    const c = plan.resumen.conciliacion;
    const bloqueo = A.errores.length && c.con_destino === 0 || pend.length || conf.length;
    const auto = A.decisiones.filter((d) => !d.bloqueante && d.elegido && d.tipo === 'tercero');
    $('imp-res').innerHTML = `
      <section class="est-paso"><h3><span>1</span>Esto entendimos</h3><div class="est-in"><ul class="est-l">${NUC.explicar(A, plan).map((t) => '<li>' + esc(t) + '</li>').join('')}</ul>${tablaColumnas(A)}
        ${(A.hojas || []).some((h) => !h.usada && h.rec) ? `<p class="est-ayuda">¿Una hoja que no usamos sí te sirve? ${(A.hojas || []).filter((h) => !h.usada && h.rec).map((h) => `<button type="button" class="est-btn" data-usar="${esc(h.nombre)}">Usar también «${esc(h.nombre)}»</button>`).join(' ')}</p>` : ''}
        ${A.errores.length ? `<div class="est-msg err" style="display:block"><b>Filas que quedan fuera (${A.errores.length}); el resto sí se importa:</b><ul class="est-l">${A.errores.map((e) => '<li>' + esc(e) + '</li>').join('')}</ul></div>` : ''}
        ${A.avisos.length ? `<details class="est-det"><summary>Avisos (${A.avisos.length})</summary><ul class="est-l">${A.avisos.map((e) => '<li>' + esc(e) + '</li>').join('')}</ul></details>` : ''}</div></section>
      <section class="est-paso"><h3><span>2</span>${A.preguntas.length ? `Solo ${A.preguntas.length === 1 ? 'una pregunta' : A.preguntas.length + ' preguntas'}` : 'No hay nada que preguntarte'} ${pend.length ? `<span class="est-falta" style="background:none;color:#8A5A00;width:auto">· faltan ${pend.length}</span>` : '<span class="est-ok" style="background:none;color:#1F6B33;width:auto">· listo</span>'}</h3><div class="est-in">
        ${conf.length ? `<div class="est-msg err" style="display:block"><b>Conflictos:</b><ul class="est-l">${conf.map((e) => '<li>' + esc(e) + '</li>').join('')}</ul></div>` : ''}
        ${A.preguntas.map((q, i) => tarjetaPregunta(A, q, i)).join('')}
        <details class="est-det"><summary>Ver lo que se decidió solo (${auto.length}) y lo que ya sabíamos (${A.decisiones.filter((d) => d.porRegla).length})</summary><ul class="est-l">${auto.slice(0, 300).map((d) => `<li>${esc(d.titulo)} → ${esc((d.opciones.find((o) => o[0] === d.elegido) || [])[1] || d.elegido)}${d.persona ? '' : ''}</li>`).join('')}${A.decisiones.filter((d) => d.porRegla).map((d) => `<li>${esc(d.titulo || d.localidad || '')} → ${esc(d.elegido)} <span class="est-chip">ya lo sabíamos</span></li>`).join('')}</ul></details>
        <details class="est-det"><summary>Opciones si ya existen asignaciones o responsables</summary>
          <label style="display:flex;gap:6px;font-size:13px"><input type="checkbox" id="opc-cp" style="width:auto;margin:0"${imp.opc.cerrarPrincipal ? ' checked' : ''}> Si una persona ya tiene asignación principal en otra área, cerrarla y dejar la nueva como principal (si no, la nueva queda como adicional).</label>
          <label style="display:flex;gap:6px;font-size:13px;margin-top:6px"><input type="checkbox" id="opc-rr" style="width:auto;margin:0"${imp.opc.reemplazarResponsables ? ' checked' : ''}> Si un área ya tiene otro responsable vigente, reemplazarlo (el anterior queda en el historial).</label></details></div></section>
      <section class="est-paso"><h3><span>3</span>Qué se guardará</h3><div class="est-in">
        <div class="est-kpis">${[['Áreas nuevas', R.nivelesNuevos, ''], ['Proyectos con cambio', R.proyectosActualizados, 'clave y empresa'], ['Responsables', R.responsables, 'con ficha'], ['Asignaciones', R.asignaciones, 'con ficha'], ['Por completar', R.pendientesTrabajador + R.pendientesResponsable + R.proyectosEmpresaPendiente, `${R.pendientesTrabajador + R.pendientesResponsable} personas · ${R.proyectosEmpresaPendiente} proyectos sin empresa`], ['Localidades nuevas', R.localidades, 'en el catálogo'], ['Nombres alternos', R.alias, 'se conservan'], ['Se recordará', R.reglas, 'decisiones para la próxima vez']].map(([t, v, s2]) => `<div class="est-kpi"><b>${v}</b><span>${t}${s2 ? '<br><small>' + esc(s2) + '</small>' : ''}</span></div>`).join('')}</div>
        <div class="est-msg ${c.sin_destino ? 'err' : 'ok'}" style="display:block"><b>Conciliación:</b> ${c.filas_archivo} filas → ${c.con_destino} con destino en BeeHuman, ${c.sin_destino} sin destino${c.sin_destino ? ' (las filas que quedan fuera, arriba)' : ''}. ${Object.entries(c.por_tipo).map(([k, v]) => esc(k) + ': ' + v).join(' · ')}.</div>
        <div class="est-fil"><button type="button" class="est-btn" id="imp-excel">⬇ Descargar Excel de conciliación</button></div>
        <details class="est-det"><summary>Ver las áreas que se crean o cambian (${plan.nodos.filter((n) => n.accion !== 'referencia').length})</summary><div style="overflow:auto;max-height:50vh"><table class="est-t"><thead><tr><th>Proyecto</th><th>Área</th><th>Tipo</th><th>Localidad</th><th>Acción</th><th class="n">Filas fuente</th><th class="n">HC fuente</th><th>Importes fuente</th></tr></thead><tbody>${filasPlan || '<tr><td colspan="8">Sin cambios.</td></tr>'}</tbody></table></div></details>
        <div class="est-fil" style="margin-top:12px"><button type="button" class="est-btn pri" id="imp-ok"${bloqueo ? ' disabled' : ''}>Confirmar importación</button><span class="est-sub">${bloqueo ? `Falta: ${[conf.length && conf.length + ' conflicto(s)', pend.length && pend.length + ' respuesta(s)'].filter(Boolean).join(', ')}.` : 'Listo. Se aplica todo o nada; lo incompleto queda en «Por completar».'}</span></div></div></section>`;
    const repintar = () => pintarSimulacion();
    $('imp-res').onchange = (e) => {
      const t = e.target;
      if (t.dataset.colmap != null) { const h = t.dataset.colmap; imp.mapeo[h] = imp.mapeo[h] || {}; if (!t.value) delete imp.mapeo[h][t.dataset.coln]; else imp.mapeo[h][t.dataset.coln] = t.value === '__no' ? null : t.value; simular(); return; }
      if (t.dataset.emp) { NUC.responder(A, 'Q-empresa', t.value, t.dataset.emp); repintar(); return; }
      if (t.dataset.exc) { NUC.excepcion(A, t.dataset.exc, t.value); repintar(); return; }
      if (t.id === 'opc-cp') { imp.opc.cerrarPrincipal = t.checked; repintar(); }
      if (t.id === 'opc-rr') { imp.opc.reemplazarResponsables = t.checked; repintar(); }
    };
    $('imp-res').onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.q) { NUC.responder(A, b.dataset.q, b.dataset.v); repintar(); return; }
      if (b.dataset.par) { NUC.responder(A, 'Q-pares', b.dataset.v === 'si', b.dataset.par); repintar(); return; }
      if (b.dataset.pares) { A.pares.forEach((p) => NUC.responder(A, 'Q-pares', b.dataset.pares === 'si', p.id)); repintar(); return; }
      if (b.dataset.empTodos) { A.decisiones.filter((d) => d.tipo === 'empresa' && !d.elegido).forEach((d) => NUC.responder(A, 'Q-empresa', b.dataset.empTodos, d.id)); repintar(); return; }
      if (b.dataset.usar) { imp.usar.push(b.dataset.usar); simular(); return; }
      if (b.id === 'imp-excel') { const X = await cargarXlsx(); X.writeFile(NUC.libroConciliacion(X, A, NUC.construirPlan(A, ctx(), imp.opc)), 'BeeHuman_conciliacion_estructura.xlsx'); return; }
      if (b.id === 'imp-ok') await confirmar();
    };
  }
  async function confirmar() {
    const b = $('imp-ok'); b.disabled = true; b.textContent = 'Importando…';
    const plan = NUC.construirPlan(imp.A, ctx(), imp.opc); delete plan._info;
    const { data, error } = await sb.rpc('estructura_importar', { p_plan: plan });
    if (error) { b.disabled = false; b.textContent = 'Confirmar importación'; return msg('imp-msg', 'No se importó nada (todo o nada): ' + textoError(error), 'err'); }
    await recargarSilencioso();
    imp = null; $('imp-res').innerHTML = '';
    msg('imp-msg', `Importación aplicada: ${data.niveles_nuevos} área(s) nueva(s), ${data.proyectos_actualizados} proyecto(s) con cambio, ${data.responsables} responsable(s), ${data.asignaciones} asignación(es), ${data.pendientes} por completar y ${data.reglas} decisión(es) recordadas para la próxima vez. Revisa el Árbol y «Por completar».`, 'ok');
  }
  function pintarReglas() {
    const etTipo = { columna: 'Columna', tercero: 'Persona / encargado', localidad: 'Localidad', par: '¿Es lo mismo?', empresa: 'Empresa' };
    const nodoDe = (ctxto) => { const [pc, nc] = String(ctxto || '').split('|'); return nc ? `${pc} / ${nc}` : (ctxto ? 'Importador: ' + ctxto : ''); };
    const lista = (D.reglas || []).slice().sort((a, b) => (b.activo - a.activo) || String(b.creado_en).localeCompare(a.creado_en));
    $('imp-res').innerHTML = `<div class="est-card"><h3>Lo que BeeHuman recuerda de tu empresa</h3><p class="est-ayuda">Decisiones que tomaste en importaciones anteriores. Se aplican solas en las siguientes y solo para tu empresa. Si una ya no es correcta, desactívala: la próxima vez se volverá a preguntar.</p>
      <table class="est-t"><thead><tr><th>Tipo</th><th>Proyecto / área</th><th>Texto del archivo</th><th>Decisión</th><th>Desde</th><th></th></tr></thead><tbody>
      ${lista.map((r) => `<tr${r.activo ? '' : ' style="color:#9AA3B5"'}><td>${esc(etTipo[r.tipo] || r.tipo)}</td><td>${esc(nodoDe(r.contexto))}</td><td>${esc(r.origen)}</td><td>${esc(r.tipo === 'columna' ? COLS.etiqueta(r.destino.campo) : r.destino.decision || (r.destino.mismo != null ? (r.destino.mismo ? 'Sí, es lo mismo' : 'No, son distintos') : '') || nombreEmp(r.destino.empresa_id))}</td><td>${esc(new Date(r.creado_en).toLocaleDateString('es-MX'))}</td><td>${r.activo ? `<button type="button" class="est-btn" data-desact="${r.id}">Desactivar</button>` : 'inactiva'}</td></tr>`).join('') || '<tr><td colspan="6">Todavía no hay decisiones guardadas.</td></tr>'}</tbody></table></div>`;
    $('imp-res').onclick = async (e) => {
      const b = e.target.closest('[data-desact]'); if (!b) return;
      const { error } = await sb.from('importacion_reglas').update({ activo: false, actualizado_en: new Date().toISOString() }).eq('id', b.dataset.desact);
      if (error) return msg('imp-msg', 'No se desactivó: ' + textoError(error), 'err');
      await recargarSilencioso(); pintarReglas(); msg('imp-msg', 'Desactivada. La próxima importación volverá a preguntar.', 'ok');
    };
  }
  async function historialImportaciones() {
    try {
      const h = await q(sb.from('estructura_importaciones').select('id,archivo,formato,resumen,creado_en').order('creado_en', { ascending: false }).limit(30));
      $('imp-res').innerHTML = `<div class="est-card"><h3>Importaciones anteriores</h3><table class="est-t"><thead><tr><th>Fecha</th><th>Archivo</th><th>Resultado</th><th></th></tr></thead><tbody>${h.map((x) => `<tr><td>${esc(new Date(x.creado_en).toLocaleString('es-MX'))}</td><td>${esc(x.archivo || '')}</td><td>${esc(['niveles_nuevos', 'alias', 'responsables', 'asignaciones', 'pendientes'].map((k) => k.replace('_', ' ') + ' ' + (x.resumen[k] ?? 0)).join(' · '))}</td><td>${(x.resumen.traza || []).length ? `<button type="button" class="est-btn" data-traza="${x.id}">⬇ Conciliación</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="4">Ninguna.</td></tr>'}</tbody></table></div>`;
      $('imp-res').onclick = async (e) => {
        const b = e.target.closest('[data-traza]'); if (!b) return;
        const x = h.find((y) => y.id === b.dataset.traza); const X = await cargarXlsx(); const wb = X.utils.book_new();
        X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['Conciliación guardada de la importación'], ['Archivo', x.archivo || ''], ['Fecha', new Date(x.creado_en).toLocaleString('es-MX')], []].concat(Object.entries((x.resumen.conciliacion || {}).por_tipo || {}).map(([k, v]) => [k, v])).concat([['Total filas', (x.resumen.conciliacion || {}).filas_archivo], ['Sin destino', (x.resumen.conciliacion || {}).sin_destino]])), 'Resumen');
        X.utils.book_append_sheet(wb, X.utils.json_to_sheet(x.resumen.traza), 'Traza por fila');
        const pe = D.pendientes.filter((p) => p.importacion_id === x.id).map((p) => ({ 'Nivel': etiquetaNodo(p.nodo_id), 'Texto original': p.texto, 'Rol': p.rol, 'Filas': (p.filas || []).join(', '), 'Estado': p.estado, 'Vinculado con': p.personal_id ? ((personal.find((y) => y.id === p.personal_id) || {}).nombre_completo || p.personal_id) : '', 'Motivo': p.motivo || '' }));
        X.utils.book_append_sheet(wb, X.utils.json_to_sheet(pe.length ? pe : [{ '': 'Sin pendientes' }]), 'Pendientes');
        X.writeFile(wb, 'BeeHuman_conciliacion_guardada.xlsx');
      };
    } catch (e) { msg('imp-msg', 'No se pudo leer: ' + textoError(e), 'err'); }
  }

  // ------------------------------------------------------------------ pendientes de vincular
  const filtroPend = { estado: 'pendiente', texto: '' }; let ultimosDescartes = [];
  function pintarPendientes() {
    const pers = (typeof personal !== 'undefined' ? personal : []).filter((p) => !p.fecha_baja);
    const lista = D.pendientes.filter((p) => (filtroPend.estado === 'todos' || p.estado === filtroPend.estado) && (!filtroPend.texto || p.texto.includes(filtroPend.texto.toUpperCase())));
    const sug = new Map(lista.filter((p) => p.estado === 'pendiente').map((p) => [p.id, NUC.sugerencias(p.texto, pers)]));
    const exactos = [...sug.entries()].filter(([, s2]) => s2.length && s2[0].exacto && !(s2[1] && s2[1].exacto));
    const loc = (id) => id ? (D.localidades.find((l) => l.id === id) || {}).nombre : '';
    const sinEmp = D.proyectos.filter((p) => !p.empresa_id);
    const empPorTexto = (t) => D.empresas.find((e) => NUC.normEnc(e.nombre) === NUC.normEnc(t || '') || NUC.normEnc(e.razon_social || '') === NUC.normEnc(t || ''));
    $('est-cuerpo').innerHTML = `<div class="est-card"><h3>Proyectos sin empresa operativa (${sinEmp.length})</h3>
      <p class="est-ayuda">Se importaron sin empresa porque el archivo no la traía o porque la empresa del archivo no está registrada en Empresas. Elige la empresa; si es nueva, regístrala primero en Empresas y aquí aparecerá para ligarla. BeeHuman recordará la equivalencia para la próxima importación.</p>
      ${sinEmp.length ? `<table class="est-t"><thead><tr><th>Proyecto</th><th>Empresa en el archivo</th><th>Empresa operativa</th><th></th></tr></thead><tbody>${sinEmp.map((p) => { const sug = empPorTexto(p.empresa_pendiente); return `<tr><td>${esc(p.nombre)}</td><td>${esc(p.empresa_pendiente || '—')}</td><td><select data-pe-sel="${p.id}" style="margin:0"><option value="">— Elige —</option>${D.empresas.filter((e) => e.activo !== false).map((e) => `<option value="${e.id}"${sug && sug.id === e.id ? ' selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></td><td>${esAdmin() ? `<button type="button" class="est-btn" data-pe-ok="${p.id}">Guardar</button>` : ''}</td></tr>`; }).join('')}</tbody></table>` : '<p class="est-ok">Todos los proyectos tienen empresa operativa.</p>'}</div>
      <div class="est-card"><h3>Personas por vincular</h3>
      <p class="est-ayuda">Trabajadores y responsables que venían en un archivo sin ficha en BeeHuman. Se conservan con su nivel, sus filas originales y su localidad. Al vincularlos con su ficha se crea su asignación (o su responsabilidad) en ese nivel. No cuentan en el HC hasta que se vinculan. Si la persona todavía no tiene ficha (por ejemplo, viene en una nómina que aún no cargas), déjala pendiente. Descartar no borra y se puede deshacer.</p>
      <div class="est-fil"><select id="pd-est" style="width:auto"><option value="pendiente"${filtroPend.estado === 'pendiente' ? ' selected' : ''}>Pendientes</option><option value="vinculado"${filtroPend.estado === 'vinculado' ? ' selected' : ''}>Vinculados</option><option value="descartado"${filtroPend.estado === 'descartado' ? ' selected' : ''}>Descartados</option><option value="todos"${filtroPend.estado === 'todos' ? ' selected' : ''}>Todos</option></select>
        <input id="pd-txt" placeholder="Buscar texto…" value="${esc(filtroPend.texto)}" style="max-width:220px;margin:0">
        ${exactos.length ? `<button type="button" class="est-btn pri" id="pd-exactos">Vincular las ${exactos.length} coincidencias exactas</button>` : ''}
        <button type="button" class="est-btn" id="pd-des-sel" style="display:none">Descartar seleccionadas</button>
        <label style="font-size:12px;display:flex;gap:6px;align-items:center"><input type="checkbox" id="pd-cp" style="width:auto;margin:0"> Si ya tiene principal en otro nivel, cerrarla</label></div>
      <div class="est-msg" id="pd-msg"></div>
      ${pers.length ? '' : '<div class="est-msg info" style="display:block">Todavía no hay personal en este cliente: carga el personal (layout o alta individual) y vuelve aquí para vincular.</div>'}
      <div style="overflow:auto;max-height:65vh"><table class="est-t"><thead><tr><th style="width:28px">${lista.some((p) => p.estado === 'pendiente') ? '<input type="checkbox" id="pd-todos" title="Seleccionar todas las visibles" style="width:auto;margin:0">' : ''}</th><th>Nivel</th><th>Texto original</th><th>Rol</th><th>Filas del archivo</th><th class="n">HC fuente</th><th>Localidad</th><th>Vincular con / estado</th></tr></thead><tbody>
      ${lista.map((p) => { const s2 = sug.get(p.id) || []; return `<tr><td>${p.estado === 'pendiente' ? `<input type="checkbox" data-pd-chk="${p.id}" style="width:auto;margin:0">` : ''}</td><td>${esc(etiquetaNodo(p.nodo_id))}</td><td><b>${esc(p.texto)}</b></td><td>${p.rol === 'responsable' ? 'Responsable' + (p.tambien_trabaja ? ' (también trabaja)' : '') : 'Trabajador'}</td><td>${esc((p.filas || []).join(', '))}</td><td class="n">${p.hc_fuente ?? ''}</td><td>${esc(loc(p.localidad_id) || '')}</td>
        <td>${p.estado === 'pendiente' ? `<span style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><select data-pd-sel="${p.id}" style="margin:0;min-width:220px"><option value="">— Elige la ficha —</option>${s2.map((x) => `<option value="${x.persona.id}">${esc(x.persona.nombre_completo)}${x.exacto ? ' (exacta)' : ` (${x.comunes} palabra(s))`}</option>`).join('')}${s2.length ? '<option disabled>──────────</option>' : ''}${pers.filter((x) => !s2.some((y) => y.persona.id === x.id)).map((x) => `<option value="${x.id}">${esc(x.nombre_completo)}</option>`).join('')}</select><button type="button" class="est-btn" data-pd-vin="${p.id}">Vincular</button><button type="button" class="est-btn" data-pd-des="${p.id}">Descartar</button></span>`
          : p.estado === 'vinculado' ? `<span class="est-ok">Vinculado con ${esc((pers.find((x) => x.id === p.personal_id) || {}).nombre_completo || 'ficha')}</span>` : `<span style="display:flex;gap:8px;align-items:center"><span class="est-her">Descartado${p.motivo && p.motivo !== 'Descartado sin motivo' ? ': ' + esc(p.motivo) : ''}</span><button type="button" class="est-btn" data-pd-res="${p.id}">Restaurar</button></span>`}</td></tr>`; }).join('') || '<tr><td colspan="8">Sin registros.</td></tr>'}</tbody></table></div></div>`;
    $('pd-est').onchange = (e) => { filtroPend.estado = e.target.value; pintarPendientes(); };
    const contarSel = () => { const n = document.querySelectorAll('[data-pd-chk]:checked').length; const b = $('pd-des-sel'); b.style.display = n ? '' : 'none'; b.textContent = `Descartar seleccionadas (${n})`; };
    $('est-cuerpo').onchange = (e) => { if (e.target.id === 'pd-todos') document.querySelectorAll('[data-pd-chk]').forEach((c) => { c.checked = e.target.checked; }); if (e.target.id === 'pd-todos' || e.target.matches('[data-pd-chk]')) contarSel(); };
    $('pd-txt').onchange = (e) => { filtroPend.texto = e.target.value.trim(); pintarPendientes(); };
    const resolver = async (id, accion, personaId, motivo) => {
      const { error } = await sb.rpc('estructura_resolver_pendiente', { p_id: id, p_accion: accion, p_personal: personaId || null, p_cerrar_principal: $('pd-cp').checked, p_reemplazar: false, p_motivo: motivo || null, p_desde: hoy() });
      return error;
    };
    $('est-cuerpo').onclick = async (e) => {
      const bpe = e.target.closest('[data-pe-ok]');
      if (bpe) {
        const pr = D.proyectos.find((p) => p.id === bpe.dataset.peOk); const emp = document.querySelector(`[data-pe-sel="${pr.id}"]`).value;
        if (!emp) return msg('pd-msg', 'Elige la empresa operativa.', 'err');
        const { error } = await sb.from('proyectos').update({ empresa_id: emp, empresa_pendiente: null }).eq('id', pr.id);
        if (error) return msg('pd-msg', 'No se guardó: ' + textoError(error), 'err');
        if (pr.empresa_pendiente) await sb.from('importacion_reglas').insert({ tipo: 'empresa', contexto: '', origen: NUC.normEnc(pr.empresa_pendiente), destino: { empresa_id: emp } });
        await recargarSilencioso(); pintarPendientes(); msg('pd-msg', 'Empresa operativa guardada' + (pr.empresa_pendiente ? ` y recordada para «${pr.empresa_pendiente}»` : '') + '.', 'ok'); return;
      }
      const bv = e.target.closest('[data-pd-vin]'), bd = e.target.closest('[data-pd-des]');
      if (bv) {
        const sel = document.querySelector(`[data-pd-sel="${bv.dataset.pdVin}"]`).value; if (!sel) return msg('pd-msg', 'Elige la ficha con la que se vincula.', 'err');
        const er = await resolver(bv.dataset.pdVin, 'vincular', sel); if (er) return msg('pd-msg', 'No se vinculó: ' + textoError(er), 'err');
        await recargarSilencioso(); pintarPendientes(); msg('pd-msg', 'Vinculado: se creó su asignación en el nivel.', 'ok'); return;
      }
      // Descartar es un toque (sin motivo obligatorio) y se puede deshacer.
      const descartar = async (ids) => {
        let ok2 = 0; const errs = [];
        for (const id of ids) { const er = await resolver(id, 'descartar'); if (er) errs.push(textoError(er)); else ok2++; }
        ultimosDescartes = ids;
        await recargarSilencioso(); pintarPendientes();
        msg('pd-msg', `${ok2 === 1 ? 'Descartada 1 persona' : `Descartadas ${ok2} personas`}.` + (errs.length ? ` ${errs.length} no se pudieron: ${errs[0]}` : ''), errs.length ? 'err' : 'ok');
        const m = $('pd-msg'); if (ok2) { m.insertAdjacentHTML('beforeend', ' <a href="#" id="pd-deshacer" style="font-weight:700">Deshacer</a>'); }
      };
      if (bd) return descartar([bd.dataset.pdDes]);
      if (e.target.id === 'pd-des-sel') return descartar([...document.querySelectorAll('[data-pd-chk]:checked')].map((c) => c.dataset.pdChk));
      if (e.target.id === 'pd-deshacer') { e.preventDefault(); const ids = ultimosDescartes; ultimosDescartes = []; for (const id of ids) await resolver(id, 'restaurar'); await recargarSilencioso(); pintarPendientes(); msg('pd-msg', 'Listo: se deshizo el descarte.', 'ok'); return; }
      const br = e.target.closest('[data-pd-res]');
      if (br) { const er = await resolver(br.dataset.pdRes, 'restaurar'); if (er) return msg('pd-msg', 'No se restauró: ' + textoError(er), 'err'); await recargarSilencioso(); pintarPendientes(); msg('pd-msg', 'Restaurada: vuelve a estar pendiente de vincular.', 'ok'); return; }
      if (e.target.id === 'pd-exactos') {
        let ok2 = 0; const errs = [];
        for (const [id, s2] of exactos) { const er = await resolver(id, 'vincular', s2[0].persona.id); if (er) errs.push(textoError(er)); else ok2++; }
        await recargarSilencioso(); pintarPendientes(); msg('pd-msg', `Vinculados ${ok2}.` + (errs.length ? ` ${errs.length} no se pudieron: ${errs[0]}` : ''), errs.length ? 'err' : 'ok');
      }
    };
  }
  async function descargarPlantilla() {
    const X = await cargarXlsx(); const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['PROYECTO_CLAVE', 'PROYECTO', 'EMPRESA_OPERATIVA', 'CLAVE', 'NOMBRE', 'CLAVE_PADRE', 'TIPO', 'LOCALIDAD', 'RESPONSABLE', 'ALIAS'],
      ['7', 'PINTURA', 'ROSMA', '7.2', 'PINTURA', '', 'area', '', 'número interno o nombre', ''],
      ['7', 'PINTURA', 'ROSMA', '7.2.1', 'TEXCOCO', '7.2', 'localidad', 'TEXCOCO', '', 'TEX'],
      ['8', 'OBRA', 'ROSMA', '8.3', 'HUATULCO', '', 'area', 'HUATULCO', '', ''],
      ['8', 'OBRA', 'ROSMA', '8.3.1', 'SOLDADORES', '8.3', 'grupo', '', '', '']]), 'Estructura');
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['NUMERO_INTERNO', 'PROYECTO_CLAVE', 'CLAVE', 'TIPO', 'DESDE', 'HASTA', 'LOCALIDAD'], ['1001', '7', '7.2.1', 'principal', '01/01/2027', '', ''], ['1002', '8', '8.3', 'temporal', '01/01/2027', '31/03/2027', 'COZUMEL']]), 'Asignaciones');
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['Instrucciones'], ['Estructura: un renglón por nivel. CLAVE_PADRE vacío = nivel debajo del proyecto. TIPO: area, actividad, localidad o grupo.'], ['RESPONSABLE: número interno de la ficha o nombre; si no hay ficha queda como responsable sin ficha. Vacío = sin responsable (los grupos pueden no tenerlo).'], ['ALIAS: otros nombres del nivel separados por punto y coma (p. ej. TEX;TEXCOCO).'], ['Asignaciones: TIPO principal, adicional o temporal (temporal requiere HASTA). LOCALIDAD solo si la persona trabaja en un punto distinto al de su nivel.'], ['Las fechas van en DD/MM/AAAA. Nada se guarda sin pasar por la simulación.']]), 'Instrucciones');
    X.writeFile(wb, 'BeeHuman_plantilla_estructura.xlsx');
  }

  // ------------------------------------------------------------------ ficha › Asignaciones
  let fichaP = null;
  async function alAbrirDetalle(p) {
    fichaP = p; const raiz = $('asigf-raiz'); if (!raiz) return;
    if (!esAN()) { raiz.innerHTML = ''; return; }
    raiz.innerHTML = '<p class="hint">Cargando asignaciones…</p>';
    try { await cargar(); } catch (e) { raiz.innerHTML = `<div class="est-msg err" style="display:block">No se pudieron cargar: ${esc(textoError(e))}</div>`; return; }
    if (fichaP !== p) return;
    pintarFicha();
  }
  function pintarFicha() {
    const p = fichaP; const raiz = $('asigf-raiz'); if (!raiz || !p) return;
    const mias = D.asignaciones.filter((a) => a.personal_id === p.id).sort((a, b) => (!!a.hasta - !!b.hasta) || String(b.desde).localeCompare(a.desde));
    const resp = D.responsables.filter((r) => r.personal_id === p.id && !r.hasta);
    const loc = (id) => id ? (D.localidades.find((l) => l.id === id) || {}).nombre : '';
    raiz.innerHTML = `<div class="est-card"><h3>Asignaciones en la estructura</h3>
      <p class="hint" style="margin:0 0 8px">Una sola asignación principal vigente (cuenta en el HC de su nivel). Las adicionales y temporales se ven aparte y no duplican el HC.${resp.length ? ' Es responsable de: ' + resp.map((r) => esc(etiquetaNodo(r.nodo_id))).join('; ') + '.' : ''}</p>
      <div class="est-msg" id="asf-msg"></div>
      <table><thead><tr><th>Nivel</th><th>Tipo</th><th>Desde</th><th>Hasta</th><th>Localidad (excepción)</th><th></th></tr></thead><tbody>
      ${mias.map((a) => `<tr${a.hasta ? ' style="color:#8A93A6"' : ''}><td>${esc(etiquetaNodo(a.nodo_id))}</td><td><span class="est-chip">${esc(a.tipo)}</span></td><td>${esc(BH_fechas.aMx(a.desde))}</td><td>${a.hasta ? esc(BH_fechas.aMx(a.hasta)) : 'vigente'}</td><td>${esc(loc(a.localidad_id) || '')}</td>
        <td>${!a.hasta ? `<span style="display:flex;gap:6px;align-items:center"><input type="date" data-fin-f="${a.id}" style="max-width:150px;margin:0"><button type="button" class="est-btn" data-fin="${a.id}">Terminar</button></span>` : ''}</td></tr>`).join('') || '<tr><td colspan="6">Sin asignaciones.</td></tr>'}</tbody></table></div>
      <div class="est-card"><h3>Nueva asignación</h3><div class="est-grid">
        <div style="grid-column:span 2"><label>Nivel</label><select id="asf-nodo">${opcionesNodos(null) || '<option value="">Primero crea la estructura</option>'}</select></div>
        <div><label>Tipo</label><select id="asf-tipo"><option value="principal">Principal</option><option value="adicional">Adicional</option><option value="temporal">Temporal</option></select></div>
        <div><label>Desde</label><input type="date" id="asf-desde" value="${hoy()}"></div>
        <div><label>Hasta (temporal)</label><input type="date" id="asf-hasta"></div>
        <div><label>Localidad distinta a la de su nivel</label><select id="asf-loc">${optsLoc(null).replace('— Sin localidad propia —', '— La de su nivel —')}</select></div>
        <div style="grid-column:span 2"><label>Motivo</label><input id="asf-motivo" maxlength="300"></div>
      </div><div class="est-fil" style="margin-top:10px;display:flex;gap:8px"><button type="button" class="est-btn pri" id="asf-ok">Guardar asignación</button></div></div>`;
    raiz.onclick = async (e) => {
      const b = e.target.closest('[data-fin]');
      if (b) {
        const a = D.asignaciones.find((x) => x.id === b.dataset.fin); const f = document.querySelector(`[data-fin-f="${a.id}"]`).value;
        if (!f) return msg('asf-msg', 'Escribe la fecha en que termina.', 'err');
        if (f < a.desde) return msg('asf-msg', 'La fecha de término no puede ser anterior al inicio.', 'err');
        const { error } = await sb.from('personal_asignaciones').update({ hasta: f }).eq('id', a.id);
        if (error) return msg('asf-msg', 'No se guardó: ' + textoError(error), 'err');
        await recargarSilencioso(); pintarFicha(); msg('asf-msg', 'Asignación terminada (queda en el historial).', 'ok'); return;
      }
      if (e.target.id === 'asf-ok') {
        const fila = { personal_id: p.id, nodo_id: $('asf-nodo').value, tipo: $('asf-tipo').value, desde: $('asf-desde').value, hasta: $('asf-hasta').value || null, localidad_id: $('asf-loc').value || null, motivo: $('asf-motivo').value.trim() || null };
        if (!fila.nodo_id || !fila.desde) return msg('asf-msg', 'Elige el nivel y la fecha de inicio.', 'err');
        if (fila.tipo === 'temporal' && !fila.hasta) return msg('asf-msg', 'Una asignación temporal necesita fecha de término.', 'err');
        if (fila.hasta && fila.hasta < fila.desde) return msg('asf-msg', 'La fecha de término no puede ser anterior al inicio.', 'err');
        const ya = D.asignaciones.find((a) => a.personal_id === p.id && a.tipo === 'principal' && !a.hasta);
        try {
          if (fila.tipo === 'principal' && ya) {
            if (ya.nodo_id === fila.nodo_id) return msg('asf-msg', 'Ya tiene su asignación principal en ese nivel.', 'err');
            if (!confirmarCambioPrincipal(ya, fila)) return;
            const { error } = await sb.from('personal_asignaciones').update({ hasta: fila.desde > ya.desde ? restarDia(fila.desde) : ya.desde }).eq('id', ya.id); if (error) throw error;
          }
          const { error } = await sb.from('personal_asignaciones').insert(fila); if (error) throw error;
          await recargarSilencioso(); pintarFicha(); msg('asf-msg', 'Asignación guardada.', 'ok');
        } catch (er) { await recargarSilencioso(); pintarFicha(); msg('asf-msg', 'No se guardó: ' + textoError(er), 'err'); }
      }
    };
  }
  // Cambio de asignación principal: se confirma en la misma pantalla (sin ventanas del navegador).
  function confirmarCambioPrincipal(ya, fila) {
    const btn = $('asf-ok');
    if (btn.dataset.confirmar === '1') { btn.dataset.confirmar = ''; return true; }
    btn.dataset.confirmar = '1'; btn.textContent = 'Confirmar cambio de principal';
    msg('asf-msg', `Ya tiene asignación principal en ${etiquetaNodo(ya.nodo_id)}. Al confirmar, esa termina el día anterior a ${BH_fechas.aMx(fila.desde)} y la nueva queda como principal. Pulsa de nuevo para confirmar.`, 'info');
    return false;
  }

  window.BH_estructura = { abrirPanel, alAbrirDetalle, recargar: async () => { cargado = false; } };
  // La pestaña pudo abrirse antes de que este archivo cargara.
  if (document.getElementById('panel-estructura') && document.getElementById('panel-estructura').classList.contains('active')) abrirPanel();
  if (typeof detalleActual !== 'undefined' && detalleActual && $('asigf-raiz')) alAbrirDetalle(detalleActual);
})();
