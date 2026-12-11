// =====================================================================
// BeeHuman · B4 · Expedientes: pendientes y vencimientos de documentos por empresa (11-dic-2026)
// Alcance: claude/B4-pendientes-vencimientos-alcance-11dic.md (aprobado).
// - Menú › «Expedientes» (Administrador y Nómina): resumen de cumplimiento por empresa y lista de personas
//   con documentos que faltan, vencidos, por vencer o con alerta de archivo; filtros, CSV y «Abrir expediente».
// - Personal › Más filtros › Pendientes de RH › «Expediente incompleto o con vencimientos».
// - Resumen › Operación › Pendientes y riesgos: renglón propio (NO se suma al contador «Pendientes»).
// Todo el cálculo vive en la base: doc_pendientes() (un solo JSON; valida rol y cliente). Aquí solo se
// filtra y se presenta lo que devuelve. Solo lectura.
// Usa del archivo principal: sb, rolActual, empresas, proyectos, personal, escapeHtml, abrirDetalle,
// cambiarPestana, alCambiarFiltrosPersonal.
// =====================================================================
(function () {
  'use strict';
  const ESTADOS = {
    falta: ['Falta', 'xd-mal'], vencido: ['Vencido', 'xd-mal'], por_vencer: ['Por vencer', 'xd-aviso'], alerta: ['Archivo con alerta', 'xd-mal']
  };
  const CATEGORIAS = { identificacion: 'Identificación', domicilio: 'Domicilio', fiscal: 'Fiscal', seguridad_social: 'Seguridad social',
                       relacion_laboral: 'Relación laboral', resguardo: 'Resguardos', otro: 'Otros' };
  const POR_PAGINA = 100;
  const ICONO = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2h8A1.5 1.5 0 0 1 20.5 9v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z'/%3E%3Cpath d='m9 13.6 2 2 4-4'/%3E%3C/svg%3E";

  const css = `
.app-sidebar .sidebar-nav button[data-tab="expedientes"] .nav-icon{font-size:0!important;line-height:0!important}
.app-sidebar .sidebar-nav button[data-tab="expedientes"] .nav-icon::before{content:"";display:inline-block;width:20px;height:20px;flex:none;vertical-align:middle;background:currentColor;-webkit-mask:url("${ICONO}") center/contain no-repeat;mask:url("${ICONO}") center/contain no-repeat}
#expd-raiz .xd-cab{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-end;margin-bottom:12px}
#expd-raiz h2{margin:0}
#expd-raiz .xd-sub{margin:4px 0 0;color:#5B6680;font-size:13px}
.xd-bot{display:flex;gap:8px;flex-wrap:wrap}
.xd-bot button,.xd-mas{background:#fff;color:var(--v21-navy,#16264A);border:1px solid var(--v21-borde,#E5E9F1);border-radius:9px;padding:8px 12px;font:600 13px Inter,sans-serif;cursor:pointer;margin:0}
.xd-bot button.xd-prim{background:var(--v21-navy,#16264A);color:#fff;border-color:var(--v21-navy,#16264A)}
.xd-filtros{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin:0 0 14px}
.xd-filtros select,.xd-filtros input{height:38px;width:100%;box-sizing:border-box;border-radius:9px;margin:0}
.xd-msg{margin:0 0 12px;padding:9px 12px;border-radius:9px;font-size:13px;display:none}
.xd-msg.err{display:block;background:#FDECEA;color:#B42318}.xd-msg.info{display:block;background:#EAF0FC;color:#22489E}
.xd-tabla{width:100%;border-collapse:collapse;font-size:13px}
.xd-tabla th{text-align:left;font-size:12px;color:#45506A;background:#F3F5FA;padding:8px 10px;border-bottom:1px solid var(--v21-borde,#E5E9F1);white-space:nowrap}
.xd-tabla td{padding:9px 10px;border-bottom:1px solid #EDF0F6;vertical-align:top}
.xd-tabla td.xd-n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.xd-tabla tr.xd-total td{font-weight:700;background:#FAFBFD}
#xd-empresas th:nth-child(2),#xd-empresas th:nth-child(n+4){text-align:right}
.xd-num{background:none;border:0;padding:0;margin:0;font:inherit;color:var(--v21-azul,#2E6BD8);cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.xd-num[disabled]{color:#94A3B8;text-decoration:none;cursor:default}
.xd-barra{display:flex;align-items:center;gap:8px;min-width:130px}
.xd-barra span{flex:1;height:7px;border-radius:99px;background:#EDF0F6;overflow:hidden;min-width:60px}
.xd-barra i{display:block;height:100%;border-radius:99px;background:#278344}
.xd-barra i.xd-medio{background:#C98A00}.xd-barra i.xd-bajo{background:#B42318}
.xd-barra b{font-variant-numeric:tabular-nums;min-width:46px;text-align:right}
.xd-seccion{margin:18px 0 8px;font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:#5B6680;font-weight:700}
.xd-chips{display:flex;flex-wrap:wrap;gap:4px}
.xd-chip{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;white-space:normal;max-width:100%;box-sizing:border-box}
#xd-personas{table-layout:fixed}
#xd-personas th:nth-child(1){width:15%}#xd-personas th:nth-child(2){width:13%}#xd-personas th:nth-child(3){width:20%}
#xd-personas th:nth-child(4),#xd-personas th:nth-child(5){width:15%}#xd-personas th:nth-child(6){width:10%}#xd-personas th:nth-child(7){width:12%}
#xd-personas [data-xd-abrir]{white-space:nowrap}
#xd-personas td{overflow-wrap:anywhere}
@media(max-width:600px){.app-sidebar .sidebar-nav button{flex:0 0 auto;width:auto}}
.xd-mal{background:#FDECEA;color:#B42318}.xd-aviso{background:#FFF4D6;color:#8A5A00}.xd-gris{background:#F1F2F4;color:#4B5563}
.xd-persona b{display:block}.xd-persona small{color:#64748b;font-size:12px}
.xd-vacio{padding:18px;text-align:center;color:#5B6680;font-size:13px}
.xd-pie{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px;font-size:13px;color:#5B6680}
#resumen-expedientes .xd-res{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;font-size:13.5px;padding:10px 12px;border:1px solid var(--v21-borde,#E5E9F1);border-radius:12px;background:#fff;margin-top:12px}
#resumen-expedientes .xd-res a{font-weight:600}
@media(max-width:760px){
  .xd-tabla thead{display:none}
  .xd-tabla,.xd-tabla tbody,.xd-tabla tr,.xd-tabla td{display:block;width:100%;box-sizing:border-box}
  .xd-tabla tr{border:1px solid var(--v21-borde,#E5E9F1);border-radius:12px;margin:0 0 10px;padding:6px 4px;background:#fff}
  .xd-tabla td{border:0;padding:4px 10px}
  .xd-tabla td.xd-n{text-align:left}
  .xd-tabla td[data-l]::before{content:attr(data-l);display:block;font-size:11px;color:#6B7280;font-weight:600}
  .xd-tabla td[data-l=""]::before,.xd-tabla td:not([data-l])::before{display:none}
  .xd-tabla tr.xd-total{background:#FAFBFD}
}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const $ = id => document.getElementById(id);
  const esc = v => (typeof escapeHtml === 'function' ? escapeHtml(v == null ? '' : String(v))
    : String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const rol = () => (typeof rolActual !== 'undefined' ? rolActual : null);
  const puedeVer = () => ['administrador', 'nomina'].includes(rol());
  const aMx = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const n = x => Number(x || 0).toLocaleString('es-MX');
  // Listas globales del archivo principal (declaradas con let: se leen por nombre, no desde window).
  const LISTAS = { empresas: () => (typeof empresas !== 'undefined' ? empresas : []), proyectos: () => (typeof proyectos !== 'undefined' ? proyectos : []),
                   personal: () => (typeof personal !== 'undefined' ? personal : []) };
  const lista = nombre => LISTAS[nombre]() || [];
  const empNom = id => (lista('empresas').find(e => String(e.id) === String(id)) || {}).nombre || 'Sin empresa';
  const proyNom = id => id ? ((lista('proyectos').find(p => String(p.id) === String(id)) || {}).nombre || '') : '';
  const textoError = e => {
    const m = String((e && (e.message || e.error)) || e || '').replace(/^BeeHuman:\s*/, '').trim();
    return !m || /failed to fetch|network/i.test(m) ? 'No hay conexión. Revisa tu internet e intenta de nuevo.' : m;
  };

  // ---------------------------------------------------------------- datos (una sola llamada)
  let D = null, cargando = null, cargadoEn = 0;
  let F = { empresa: '', proyecto: '', categoria: '', estado: '', q: '' }, pagina = 1;
  const tipos = () => Object.fromEntries(((D && D.tipos) || []).map(t => [t.id, t]));

  async function cargar(forzar) {
    if (!puedeVer()) return null;
    if (!forzar && D && Date.now() - cargadoEn < 30000) return D;
    if (cargando) return cargando;
    cargando = (async () => {
      const r = await sb.rpc('doc_pendientes', { p_empresa: null });
      cargando = null;
      if (r.error) throw r.error;
      D = r.data || { personas: [], empresas: [], tipos: [] }; cargadoEn = Date.now();
      return D;
    })();
    try { return await cargando; } catch (e) { cargando = null; throw e; }
  }
  const idsPendientes = () => new Set(((D && D.personas) || []).filter(p => (p.pendientes || []).length || p.sin_relacion).map(p => p.id));

  // Pendientes de una persona que pasan los filtros de categoría y estado.
  function pendientesFiltrados(p) {
    const ti = tipos();
    return (p.pendientes || []).filter(x => (!F.categoria || (ti[x.tipo_id] || {}).categoria === F.categoria)
                                          && (!F.estado || F.estado === 'sin_relacion' || x.estado === F.estado))
                              .sort((a, b) => orden(a.tipo_id) - orden(b.tipo_id));
  }
  // Orden estable de los documentos: el de la plantilla (doc_tipos.orden), igual que en la ficha.
  const orden = id => { const i = ((D && D.tipos) || []).findIndex(t => t.id === id); return i < 0 ? 999 : i; };
  function personasFiltradas() {
    const palabras = String(F.q || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/).filter(Boolean);
    return ((D && D.personas) || []).filter(p => {
      if (F.empresa && String(p.empresa_id) !== F.empresa) return false;
      if (F.proyecto && String(p.proyecto_id || '') !== F.proyecto) return false;
      if (palabras.length) {
        const t = [p.nombre, p.empleado_id, p.numero_interno].filter(Boolean).join(' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        if (!palabras.every(w => t.includes(w))) return false;
      }
      if (F.estado === 'sin_relacion') return !!p.sin_relacion && (!F.categoria || pendientesFiltrados(p).length > 0 || F.categoria === 'relacion_laboral');
      const ps = pendientesFiltrados(p);
      if (ps.length) return true;
      return !F.estado && !F.categoria && !!p.sin_relacion;
    });
  }

  // ---------------------------------------------------------------- pantalla
  function opciones(valores, actual, todos) {
    return `<option value="">${esc(todos)}</option>` + valores.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(actual) ? ' selected' : ''}>${esc(t)}</option>`).join('');
  }
  function pintar(msg) {
    const raiz = $('expd-raiz'); if (!raiz) return;
    if (!puedeVer()) { raiz.innerHTML = ''; return; }
    if (!D) { raiz.innerHTML = '<div class="card"><p class="hint">Cargando expedientes…</p></div>'; return; }
    const ti = tipos();
    const empresasD = D.empresas || [];
    const proys = [...new Set((D.personas || []).map(p => p.proyecto_id).filter(Boolean))].map(id => [id, proyNom(id) || 'Proyecto']).sort((a, b) => a[1].localeCompare(b[1], 'es'));
    const cats = [...new Set((D.tipos || []).map(t => t.categoria))].map(c => [c, CATEGORIAS[c] || c]);
    const sel = personasFiltradas();
    const visibles = sel.slice(0, pagina * POR_PAGINA);
    const barra = pct => {
      if (pct == null) return '<span class="xd-gris xd-chip">—</span>';
      const p = Number(pct), cls = p >= 90 ? '' : p >= 60 ? 'xd-medio' : 'xd-bajo';
      return `<div class="xd-barra"><span><i class="${cls}" style="width:${Math.max(0, Math.min(100, p))}%"></i></span><b>${p.toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %</b></div>`;
    };
    const num = (v, emp, estado) => Number(v) ? `<button type="button" class="xd-num" data-xd-ir="${esc(emp)}" data-xd-estado="${esc(estado)}">${n(v)}</button>` : '<span class="xd-num" disabled>0</span>';
    // Total de todas las empresas (mismas reglas: suma de exigibles y cumplidos)
    const tot = empresasD.reduce((a, e) => { ['personas', 'exigibles', 'cumplidos', 'personas_pendientes', 'faltan', 'vencidos', 'por_vencer', 'alertas', 'sin_relacion'].forEach(k => { a[k] = (a[k] || 0) + Number(e[k] || 0); }); return a; }, {});
    tot.porcentaje = tot.exigibles ? Math.round(1000 * tot.cumplidos / tot.exigibles) / 10 : null;
    const filaEmp = (e, total) => `<tr${total ? ' class="xd-total"' : ''} data-xd-empresa="${esc(total ? '' : e.id)}">
      <td data-l="">${total ? 'Todas las empresas' : esc(e.nombre || empNom(e.id))}</td>
      <td class="xd-n" data-l="Personas vigentes">${n(e.personas)}</td>
      <td data-l="Cumplimiento de obligatorios">${barra(e.porcentaje)}<small style="color:#64748b;font-size:11.5px">${n(e.cumplidos)} de ${n(e.exigibles)}</small></td>
      <td class="xd-n" data-l="Personas con pendientes">${num(e.personas_pendientes, total ? '' : e.id, '')}</td>
      <td class="xd-n" data-l="Faltan obligatorios">${num(e.faltan, total ? '' : e.id, 'falta')}</td>
      <td class="xd-n" data-l="Vencidos">${num(e.vencidos, total ? '' : e.id, 'vencido')}</td>
      <td class="xd-n" data-l="Por vencer">${num(e.por_vencer, total ? '' : e.id, 'por_vencer')}</td>
      <td class="xd-n" data-l="Archivos con alerta">${num(e.alertas, total ? '' : e.id, 'alerta')}</td>
      ${(tot.sin_relacion ? `<td class="xd-n" data-l="Sin relación laboral">${num(e.sin_relacion, total ? '' : e.id, 'sin_relacion')}</td>` : '')}</tr>`;
    const chipsDe = (p, estado) => pendientesFiltrados(p).filter(x => x.estado === estado).map(x => {
      const t = ti[x.tipo_id] || {}; const [, cls] = ESTADOS[estado];
      const fecha = x.fecha_vencimiento ? ` · ${aMx(x.fecha_vencimiento)}${estado === 'por_vencer' ? ` (${x.dias === 0 ? 'hoy' : x.dias + ' d'})` : ''}` : '';
      return `<span class="xd-chip ${cls}" data-xd-doc="${esc(t.clave)}" data-xd-est="${esc(estado)}">${esc(t.nombre || 'Documento')}${esc(fecha)}</span>`;
    }).join('');
    const filaPer = p => {
      const num2 = [p.empleado_id, p.numero_interno].filter(Boolean).join(' · ');
      return `<tr data-xd-persona="${esc(p.id)}">
        <td data-l="" class="xd-persona"><b>${esc(p.nombre)}</b><small>${esc(num2 || 'Sin número')}${p.estatus === 'Suspendido' ? ' · Suspendido' : ''}</small></td>
        <td data-l="Empresa · proyecto">${esc(empNom(p.empresa_id))}${proyNom(p.proyecto_id) ? `<br><small style="color:#64748b">${esc(proyNom(p.proyecto_id))}</small>` : ''}</td>
        <td data-l="Faltan"><div class="xd-chips">${chipsDe(p, 'falta') || '—'}${p.sin_relacion && (!F.estado || F.estado === 'sin_relacion') && (!F.categoria || F.categoria === 'relacion_laboral') ? '<span class="xd-chip xd-gris" data-xd-est="sin_relacion">Sin relación laboral vigente</span>' : ''}</div></td>
        <td data-l="Vencidos"><div class="xd-chips">${chipsDe(p, 'vencido') || '—'}</div></td>
        <td data-l="Por vencer"><div class="xd-chips">${chipsDe(p, 'por_vencer') || '—'}</div></td>
        <td data-l="Archivo con alerta"><div class="xd-chips">${chipsDe(p, 'alerta') || '—'}</div></td>
        <td data-l=""><div class="xd-bot"><button type="button" data-xd-abrir="${esc(p.id)}">Abrir expediente</button></div></td></tr>`;
    };
    raiz.innerHTML = `<div class="card">
      <div class="xd-cab"><div><h2>Expedientes</h2><p class="xd-sub">Pendientes y vencimientos de documentos de las personas vigentes (activas y suspendidas). Corte: ${esc(aMx(D.hoy))}.</p></div>
        <div class="xd-bot"><button type="button" id="xd-actualizar">Actualizar</button><button type="button" class="xd-prim" id="xd-csv"${sel.length ? '' : ' disabled'}>Descargar CSV</button></div></div>
      <div class="xd-msg" id="xd-msg"></div>
      <div class="xd-filtros">
        <select id="xd-f-empresa" aria-label="Empresa">${opciones(empresasD.map(e => [e.id, e.nombre || empNom(e.id)]), F.empresa, 'Todas las empresas')}</select>
        <select id="xd-f-proyecto" aria-label="Proyecto">${opciones(proys, F.proyecto, 'Todos los proyectos')}</select>
        <select id="xd-f-categoria" aria-label="Categoría">${opciones(cats, F.categoria, 'Todas las categorías')}</select>
        <select id="xd-f-estado" aria-label="Estado">${opciones([['falta', 'Faltan obligatorios'], ['vencido', 'Vencidos'], ['por_vencer', 'Por vencer'], ['alerta', 'Archivo con alerta'], ['sin_relacion', 'Sin relación laboral']], F.estado, 'Con cualquier pendiente')}</select>
        <input id="xd-f-q" type="search" placeholder="Buscar nombre o número" value="${esc(F.q)}" aria-label="Buscar">
      </div>
      <div class="xd-seccion">Cumplimiento por empresa</div>
      <div style="overflow:auto"><table class="xd-tabla" id="xd-empresas"><thead><tr><th>Empresa</th><th>Personas</th><th>Obligatorios cumplidos</th><th>Con pendientes</th><th>Faltan</th><th>Vencidos</th><th>Por vencer</th><th>Con alerta</th>${tot.sin_relacion ? '<th>Sin relación</th>' : ''}</tr></thead>
        <tbody>${empresasD.length ? empresasD.map(e => filaEmp(e, false)).join('') + (empresasD.length > 1 ? filaEmp(tot, true) : '') : '<tr><td colspan="9" class="xd-vacio">No hay personas vigentes.</td></tr>'}</tbody></table></div>
      <p class="hint" style="margin:6px 0 0">El cumplimiento considera los documentos obligatorios de cada persona según la regla de su empresa. «Por vencer» todavía cuenta como cumplido. Los filtros de proyecto, categoría y búsqueda afectan solo a la lista de abajo.</p>
      <div class="xd-seccion" id="xd-titulo-lista">Personas con pendientes · ${n(sel.length)}</div>
      <div style="overflow:auto"><table class="xd-tabla" id="xd-personas"><thead><tr><th>Persona</th><th>Empresa · proyecto</th><th>Faltan</th><th>Vencidos</th><th>Por vencer</th><th>Con alerta</th><th></th></tr></thead>
        <tbody>${visibles.length ? visibles.map(filaPer).join('') : `<tr><td colspan="7" class="xd-vacio">${(D.personas || []).length ? 'Nadie cumple con estos filtros.' : 'Sin pendientes: todos los expedientes están al día.'}</td></tr>`}</tbody></table></div>
      ${sel.length > visibles.length ? `<div class="xd-pie"><span>Mostrando ${n(visibles.length)} de ${n(sel.length)}</span><button type="button" class="xd-mas" id="xd-mas">Mostrar ${n(Math.min(POR_PAGINA, sel.length - visibles.length))} más</button></div>` : ''}
    </div>`;
    if (msg) { const m = $('xd-msg'); m.className = 'xd-msg ' + msg[0]; m.textContent = msg[1]; }
    const alCambiar = () => { F = { empresa: $('xd-f-empresa').value, proyecto: $('xd-f-proyecto').value, categoria: $('xd-f-categoria').value,
                                    estado: $('xd-f-estado').value, q: $('xd-f-q').value }; pagina = 1; pintar(); };
    ['xd-f-empresa', 'xd-f-proyecto', 'xd-f-categoria', 'xd-f-estado'].forEach(id => $(id).addEventListener('change', alCambiar));
    let tq = null; $('xd-f-q').addEventListener('input', () => { clearTimeout(tq); tq = setTimeout(() => { const pos = $('xd-f-q').selectionStart; alCambiar(); const q = $('xd-f-q'); q.focus(); try { q.setSelectionRange(pos, pos); } catch (e) { /* */ } }, 250); });
    $('xd-actualizar').addEventListener('click', () => refrescar(true));
    $('xd-csv').addEventListener('click', descargarCSV);
    const mas = $('xd-mas'); if (mas) mas.addEventListener('click', () => { pagina++; pintar(); });
    raiz.querySelectorAll('[data-xd-ir]').forEach(b => b.addEventListener('click', () => {
      F.empresa = b.dataset.xdIr; F.estado = b.dataset.xdEstado; pagina = 1; pintar();
      setTimeout(() => { const t = $('xd-titulo-lista'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30);
    }));
    raiz.querySelectorAll('[data-xd-abrir]').forEach(b => b.addEventListener('click', () => abrirExpediente(b.dataset.xdAbrir)));
  }

  // «Abrir expediente»: la ficha de la persona directamente en la sección 09.
  function abrirExpediente(id) {
    const enLista = lista('personal').some(p => p.id === id);
    if (!enLista || typeof abrirDetalle !== 'function') {
      const m = $('xd-msg'); if (m) { m.className = 'xd-msg info'; m.textContent = 'La lista de Personal todavía se está cargando. Intenta de nuevo en un momento.'; }
      return;
    }
    abrirDetalle(id, 'expediente');
  }

  // ---------------------------------------------------------------- CSV (una fila por persona y documento pendiente)
  function descargarCSV() {
    const ti = tipos(), filas = [];
    const ESTADO_CSV = { falta: 'Falta', vencido: 'Vencido', por_vencer: 'Por vencer', alerta: 'Archivo con alerta' };
    const REGLA = { obligatorio: 'Obligatorio', opcional: 'Opcional' };
    for (const p of personasFiltradas()) {
      const base = [empNom(p.empresa_id), proyNom(p.proyecto_id), p.empleado_id || '', p.numero_interno || '', p.nombre, p.estatus || 'Activo'];
      for (const x of pendientesFiltrados(p)) {
        if (F.estado === 'sin_relacion') break;
        const t = ti[x.tipo_id] || {};
        filas.push([...base, t.nombre || '', CATEGORIAS[t.categoria] || t.categoria || '', REGLA[x.regla] || x.regla || '', ESTADO_CSV[x.estado] || x.estado,
                    aMx(x.fecha_vencimiento), x.dias == null ? '' : x.dias]);
      }
      if (p.sin_relacion && (!F.estado || F.estado === 'sin_relacion') && (!F.categoria || F.categoria === 'relacion_laboral'))
        filas.push([...base, 'Relación laboral', 'Relación laboral', '', 'Sin relación laboral vigente', '', '']);
    }
    const cab = ['Empresa', 'Proyecto', 'Número', 'Número interno', 'Nombre', 'Estatus', 'Documento', 'Categoría', 'Regla', 'Estado', 'Vence', 'Días para vencer'];
    const celda = v => { const s = String(v == null ? '' : v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = '﻿' + [cab, ...filas].map(f => f.map(celda).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `expedientes_pendientes_${String(D.hoy || '').slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---------------------------------------------------------------- Resumen › Operación (renglón propio)
  function pintarResumen() {
    const c = $('resumen-expedientes'); if (!c) return;
    if (!puedeVer() || !D) { c.innerHTML = ''; return; }
    const t = (D.empresas || []).reduce((a, e) => { ['personas_pendientes', 'faltan', 'vencidos', 'por_vencer', 'alertas'].forEach(k => { a[k] += Number(e[k] || 0); }); return a; },
                                        { personas_pendientes: 0, faltan: 0, vencidos: 0, por_vencer: 0, alertas: 0 });
    c.innerHTML = `<div class="xd-res" data-xd-resumen="${t.personas_pendientes}"><b>Expedientes:</b>
      <span>${n(t.personas_pendientes)} ${t.personas_pendientes === 1 ? 'persona' : 'personas'} con pendientes</span>
      <span>${n(t.faltan)} obligatorios faltan</span><span>${n(t.vencidos)} vencidos</span><span>${n(t.por_vencer)} por vencer</span>
      ${t.alertas ? `<span>${n(t.alertas)} con alerta</span>` : ''}
      <a href="#" id="xd-ir-expedientes">Ver Expedientes ›</a></div>`;
    $('xd-ir-expedientes').addEventListener('click', e => { e.preventDefault(); cambiarPestana('expedientes'); });
  }

  // ---------------------------------------------------------------- Personal › Pendientes de RH
  function agregarOpcionPersonal() {
    const s = $('filtro-pendiente'); if (!s || s.querySelector('option[value="expediente"]')) return;
    const o = document.createElement('option'); o.value = 'expediente'; o.textContent = 'Expediente incompleto o con vencimientos';
    s.appendChild(o);
    s.addEventListener('change', async () => {
      if (s.value !== 'expediente' || !puedeVer()) return;
      try { await cargar(false); } catch (e) { return; }
      if (typeof alCambiarFiltrosPersonal === 'function') alCambiarFiltrosPersonal();
    });
  }

  // ---------------------------------------------------------------- refresco
  async function refrescar(forzar) {
    if (!puedeVer()) { pintar(); pintarResumen(); return; }
    if (!D) pintar();
    try { await cargar(forzar); pintar(forzar ? ['info', 'Expedientes actualizados.'] : null); }
    catch (e) { const raiz = $('expd-raiz'); if (raiz) raiz.innerHTML = `<div class="card"><h2>Expedientes</h2><div class="xd-msg err" style="display:block">No se pudieron cargar los expedientes: ${esc(textoError(e))}</div></div>`; }
    pintarResumen();
    const s = $('filtro-pendiente'); if (s && s.value === 'expediente' && typeof alCambiarFiltrosPersonal === 'function') alCambiarFiltrosPersonal();
  }

  // Al entrar a Expedientes o al Resumen se vuelve a consultar (los datos cambian desde la ficha).
  const cambiarOriginal = window.cambiarPestana;
  if (typeof cambiarOriginal === 'function') {
    window.cambiarPestana = function (tab) {
      cambiarOriginal.apply(this, arguments);
      if (tab === 'expedientes') refrescar(true);
      else if (tab === 'resumen') refrescar(false);
    };
  }
  agregarOpcionPersonal();
  // Primer llenado del renglón de Resumen en cuanto se conozca el rol.
  let intentos = 0;
  const arranque = setInterval(() => {
    intentos++;
    if (puedeVer()) { clearInterval(arranque); refrescar(false); }
    else if (intentos > 60) clearInterval(arranque);
  }, 500);

  window.BH_expedientes = {
    tienePendiente: id => idsPendientes().has(id),
    recargar: () => refrescar(true),
    datos: () => D
  };
})();
