// =====================================================================
// BeeHuman · B1 · Usuarios y accesos (solo Administrador)
// Invitar (enlace copiable; correo cuando exista SMTP propio), rol, alcance,
// ficha vinculada, desactivar/reactivar, reenviar enlace e historial.
// Toda regla vive en la base (admin_usuarios_operar) y se ejecuta a través de
// la Edge Function «admin-usuarios»: esta pantalla nunca escribe accesos.
// Usa del archivo principal: sb, rolActual, empresas, proyectos, personal,
// escapeHtml, pestanaPermitida.
// =====================================================================
(function () {
  'use strict';
  // El envío por correo se enciende cuando el dominio y el SMTP propio estén verificados (plan: 8-ene).
  const ENVIO_CORREO = false;
  const ROLES = {
    administrador: ['Administrador', 'Todo, incluida la administración de usuarios y la configuración.'],
    nomina: ['Nómina', 'Personal, empresas, catálogos, incidencias y exportaciones. No administra usuarios.'],
    consulta: ['Consulta', 'Solo lectura del personal dentro de su alcance (empresas o proyectos).'],
    coordinador: ['Coordinador', 'Su equipo («Mi equipo») y su hoja de incidencias. Requiere su ficha de personal.']
  };
  const ESTADOS = { activo: ['Activo', 'usr-e-ok'], pendiente: ['Invitación pendiente', 'usr-e-pend'], desactivado: ['Desactivado', 'usr-e-off'] };
  // BH-CORREO-INICIO · MISMA regla que la Edge Function admin-usuarios (logica.ts · validarCorreo). La Edge Function
  // vuelve a validar: esta copia solo da el aviso inmediato. Prueba de paridad: verificacion/usuarios/prueba_correo_paridad.ts
  const MENSAJE_CORREO = 'Escribe un correo válido, sin espacios ni acentos (por ejemplo nombre@empresa.com).';
  function validarCorreo(valor) {
    const email = String(valor ?? '').trim().toLowerCase();
    if (!email) return { ok: false, motivo: 'vacio' };
    if (email.length > 254) return { ok: false, motivo: 'largo' };
    if (!/^[\x21-\x7e]+$/.test(email)) return { ok: false, motivo: 'caracteres' };
    const partes = email.split('@');
    if (partes.length !== 2) return { ok: false, motivo: 'arroba' };
    const [local, dominio] = partes;
    if (!local || local.length > 64 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)
        || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return { ok: false, motivo: 'usuario' };
    const etiquetas = dominio.split('.');
    if (etiquetas.length < 2 || etiquetas.some((e) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(e))
        || !/^[a-z]{2,63}$/.test(etiquetas[etiquetas.length - 1])) return { ok: false, motivo: 'dominio' };
    return { ok: true, email };
  }
  // BH-CORREO-FIN
  const ACCION_TXT = { invitar: 'Invitación', reenviar: 'Enlace reenviado', actualizar: 'Cambio de acceso', desactivar: 'Desactivación', reactivar: 'Reactivación', revocar: 'Invitación revocada' };

  const css = `
#panel-usuarios .usr-cab{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start}
#panel-usuarios .usr-acc{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:12px 0}
#panel-usuarios .usr-acc button{margin:0}
#panel-usuarios button.usr-sec{background:#fff;color:var(--v21-navy,#16264A);border:1px solid var(--v21-borde,#E5E9F1);border-radius:9px;padding:7px 12px;font:600 13px Inter,sans-serif;cursor:pointer}
#panel-usuarios button.usr-peligro{background:#fff;color:#B42318;border:1px solid #F2C6C0;border-radius:9px;padding:7px 12px;font:600 13px Inter,sans-serif;cursor:pointer}
#panel-usuarios .usr-msg{margin:10px 0;padding:9px 12px;border-radius:9px;font-size:13px;display:none}
#panel-usuarios .usr-msg.ok{display:block;background:#E8F4E5;color:#1F6B33}
#panel-usuarios .usr-msg.err{display:block;background:#FDECEA;color:#B42318}
#panel-usuarios .usr-msg.info{display:block;background:#EAF0FC;color:#22489E}
#panel-usuarios table.usr-tabla{width:100%;border-collapse:collapse;font-size:13px}
#panel-usuarios .usr-tabla th{text-align:left;font-size:12px;color:#45506A;background:#F3F5FA;padding:8px;border-bottom:1px solid var(--v21-borde,#E5E9F1)}
#panel-usuarios .usr-tabla td{padding:9px 8px;border-bottom:1px solid #EDF0F6;vertical-align:top}
#panel-usuarios .usr-tabla tr.usr-inactivo td{background:#FAFAFB;color:#6B7280}
#panel-usuarios .usr-nom b{display:block}#panel-usuarios .usr-nom small{color:#6B7280;word-break:break-all}
#panel-usuarios .usr-estado{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap}
#panel-usuarios .usr-e-ok{background:#E8F4E5;color:#1F6B33}#panel-usuarios .usr-e-pend{background:#FFF4D6;color:#8A5A00}#panel-usuarios .usr-e-off{background:#F1F2F4;color:#4B5563}
#panel-usuarios .usr-botones{display:flex;gap:6px;flex-wrap:wrap}
#panel-usuarios .usr-aviso{display:block;margin-top:4px;font-size:12px;color:#8A5A00}
#panel-usuarios .usr-caja{border:1px solid var(--v21-borde,#E5E9F1);border-radius:12px;padding:14px;margin:12px 0;background:#FCFCFD}
#panel-usuarios .usr-caja h3{margin:0 0 8px;font-size:15px}
#panel-usuarios .usr-fila{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin:10px 0}
#panel-usuarios .usr-fila label,#panel-usuarios .usr-et{display:block;font-size:12px;color:#5B6680;margin:0 0 4px;font-weight:600}
#panel-usuarios .usr-fila input,#panel-usuarios .usr-fila select,#panel-usuarios .usr-fila textarea{width:100%;box-sizing:border-box}
#panel-usuarios .usr-alc{display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:center;margin:6px 0}
#panel-usuarios .usr-nota{font-size:12px;color:#5B6680}
#panel-usuarios .usr-enlace{display:flex;gap:8px;align-items:center}
#panel-usuarios .usr-enlace button.usr-copiado{background:#1f7a3d;border-color:#1f7a3d;color:#fff}
#panel-usuarios .usr-enlace input{flex:1;min-width:0;font-family:ui-monospace,monospace;font-size:12px}
#panel-usuarios .usr-hist li{margin:0 0 8px;font-size:13px}#panel-usuarios .usr-hist small{color:#6B7280}
#panel-usuarios [hidden]{display:none!important}
@media(max-width:700px){
  #panel-usuarios table.usr-tabla thead{display:none}
  #panel-usuarios table.usr-tabla,#panel-usuarios .usr-tabla tbody,#panel-usuarios .usr-tabla tr,#panel-usuarios .usr-tabla td{display:block;width:100%;box-sizing:border-box}
  #panel-usuarios .usr-tabla tr{display:grid!important;grid-template-columns:1fr 1fr;border:1px solid var(--v21-borde,#E5E9F1);border-radius:12px;margin:0 0 10px;padding:6px 4px;background:#fff}
  #panel-usuarios .usr-tabla td[data-l="Usuario"],#panel-usuarios .usr-tabla td[data-l="Alcance"],#panel-usuarios .usr-tabla td[data-l="Acciones"]{grid-column:1 / -1}
  #panel-usuarios .usr-tabla td[data-l="Rol"]{order:1}#panel-usuarios .usr-tabla td[data-l="Estado"]{order:2}#panel-usuarios .usr-tabla td[data-l="Alcance"]{order:3}
  #panel-usuarios .usr-tabla td[data-l="Último acceso"]{order:4;grid-column:1 / -1}#panel-usuarios .usr-tabla td[data-l="Acciones"]{order:5}
  #panel-usuarios .usr-tabla td[data-l="Usuario"]::before,#panel-usuarios .usr-tabla td[data-l="Acciones"]::before{display:none!important}
  #panel-usuarios .usr-tabla td{border:0;padding:5px 8px}
  #panel-usuarios .usr-tabla td[data-l]::before{content:attr(data-l);display:block;font-size:11px;color:#6B7280;font-weight:600;margin-bottom:2px}
  #panel-usuarios .usr-alc{grid-template-columns:1fr}
  #panel-usuarios .usr-enlace{flex-direction:column;align-items:stretch}
}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const $ = id => document.getElementById(id);
  const esc = v => escapeHtml(v == null ? '' : String(v));
  const S = { lista: [], form: null, confirmar: null, historial: null, enlace: null };

  function fecha(t) {
    if (!t) return '—';
    try { return new Date(t).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return String(t).slice(0, 16).replace('T', ' '); }
  }
  function msg(tipo, texto) { const m = $('usr-msg'); if (!m) return; m.className = 'usr-msg ' + (texto ? tipo : ''); m.textContent = texto || ''; }
  const nombreDe = u => u ? (u.nombre || u.persona_nombre || u.email) : '—';
  const empNom = id => ((typeof empresas !== 'undefined' ? empresas : []).find(e => e.id === id) || {}).nombre || 'Empresa';
  const proNom = id => ((typeof proyectos !== 'undefined' ? proyectos : []).find(p => p.id === id) || {}).nombre || 'Proyecto';

  async function llamar(accion, datos, extra) {
    const cuerpo = Object.assign({ accion, datos, redirect_to: location.origin + location.pathname, envio: 'enlace' }, extra || {});
    const { data, error } = await sb.functions.invoke('admin-usuarios', { body: cuerpo });
    if (!error) return { data };
    let texto = 'No se pudo completar la operación. Intenta de nuevo.';
    try { const j = await error.context.json(); if (j && j.error) texto = j.error; } catch (e) { /* sin cuerpo */ }
    return { error: texto };
  }

  async function cargar() {
    const r = await sb.rpc('admin_usuarios_listar');
    if (r.error) { $('usr-cuerpo').innerHTML = `<div class="usr-msg err">No se pudo cargar la lista de usuarios. ${esc(r.error.message || '')}</div>`; return; }
    S.lista = r.data || [];
    pintar();
  }

  function alcanceTxt(u) {
    if (u.rol === 'coordinador') return u.persona_nombre ? `Ficha: ${esc(u.persona_nombre)}${u.persona_empleado_id ? ' (' + esc(u.persona_empleado_id) + ')' : ''}` : '<span class="usr-aviso">Sin ficha</span>';
    if (u.rol === 'consulta') {
      const a = (u.alcances || []).map(x => [x.empresa, x.proyecto].filter(Boolean).join(' · ')).filter(Boolean);
      return a.length ? esc(a.join(', ')) : '<span class="usr-aviso">Sin alcance: no ve datos</span>';
    }
    return 'Toda la cuenta' + (u.persona_nombre ? `<small style="display:block;color:#6B7280">Ficha: ${esc(u.persona_nombre)}</small>` : '');
  }

  function pintar() {
    const cuenta = e => S.lista.filter(u => u.estado === e).length;
    const [activos, pendientes, desactivados] = [cuenta('activo'), cuenta('pendiente'), cuenta('desactivado')];
    const filas = S.lista.map(u => {
      const [et, cls] = ESTADOS[u.estado] || [u.estado, ''];
      const resp = (u.responsable_de || []).map(r => `${r.area === 'nomina' ? 'Nómina' : 'RH'} en ${r.empresa}`);
      const avisoResp = resp.length ? `<span class="usr-aviso">${u.activo ? 'Responsable que firma: ' : 'Era responsable que firma: '}${esc(resp.join('; '))}${u.activo ? '' : '. Designa a otra persona en Incidencias › Configuración.'}</span>` : '';
      return `<tr data-usr-id="${esc(u.user_id)}" class="${u.activo ? '' : 'usr-inactivo'}">
        <td data-l="Usuario" class="usr-nom"><b>${esc(nombreDe(u))}${u.es_yo ? ' <small>(tú)</small>' : ''}</b>${nombreDe(u) !== u.email ? `<small>${esc(u.email)}</small>` : ''}${avisoResp}</td>
        <td data-l="Rol">${esc((ROLES[u.rol] || [u.rol])[0])}</td>
        <td data-l="Alcance">${alcanceTxt(u)}</td>
        <td data-l="Estado"><span class="usr-estado ${cls}" data-usr-estado="${esc(u.estado)}">${esc(et)}</span></td>
        <td data-l="Último acceso">${esc(fecha(u.ultimo_acceso))}</td>
        <td data-l="Acciones"><div class="usr-botones">
          ${u.activo ? `<button type="button" class="usr-sec" data-usr-editar="${esc(u.user_id)}">Editar</button>` : ''}
          ${u.activo && !u.es_yo ? `<button type="button" class="usr-sec" data-usr-reenviar="${esc(u.user_id)}">${u.estado === 'pendiente' ? 'Reenviar invitación' : 'Enlace de contraseña'}</button>` : ''}
          ${u.estado === 'activo' && !u.es_yo ? `<button type="button" class="usr-peligro" data-usr-desactivar="${esc(u.user_id)}">Desactivar</button>` : ''}
          ${u.estado === 'pendiente' && !u.es_yo ? `<button type="button" class="usr-peligro" data-usr-revocar="${esc(u.user_id)}">Revocar invitación</button>` : ''}
          ${!u.activo ? `<button type="button" class="usr-sec" data-usr-reactivar="${esc(u.user_id)}">Reactivar</button>` : ''}
          <button type="button" class="usr-sec" data-usr-historial="${esc(u.user_id)}">Historial</button>
        </div></td></tr>`;
    }).join('');
    $('usr-cuerpo').innerHTML = `
      <p class="usr-nota" id="usr-conteo"><span data-usr-cuenta="activo">${activos} ${activos === 1 ? 'usuario activo' : 'usuarios activos'}</span> · <span data-usr-cuenta="pendiente">${pendientes} ${pendientes === 1 ? 'invitación pendiente' : 'invitaciones pendientes'}</span> · <span data-usr-cuenta="desactivado">${desactivados} ${desactivados === 1 ? 'desactivado' : 'desactivados'}</span></p>
      <div style="overflow:auto"><table class="usr-tabla" id="usr-lista"><thead><tr><th>Usuario</th><th>Rol</th><th>Alcance</th><th>Estado</th><th>Último acceso</th><th>Acciones</th></tr></thead>
      <tbody>${filas || '<tr><td colspan="6">Sin usuarios.</td></tr>'}</tbody></table></div>
      <div id="usr-revocadas"></div>`;
    pintarRevocadas();
    const porId = id => S.lista.find(u => u.user_id === id);
    document.querySelectorAll('[data-usr-editar]').forEach(b => b.addEventListener('click', () => abrirForm(porId(b.dataset.usrEditar))));
    document.querySelectorAll('[data-usr-reenviar]').forEach(b => b.addEventListener('click', () => reenviar(porId(b.dataset.usrReenviar))));
    document.querySelectorAll('[data-usr-desactivar]').forEach(b => b.addEventListener('click', () => pedirConfirmacion(porId(b.dataset.usrDesactivar), 'desactivar')));
    document.querySelectorAll('[data-usr-revocar]').forEach(b => b.addEventListener('click', () => pedirConfirmacion(porId(b.dataset.usrRevocar), 'revocar')));
    document.querySelectorAll('[data-usr-reactivar]').forEach(b => b.addEventListener('click', () => pedirConfirmacion(porId(b.dataset.usrReactivar), 'reactivar')));
    document.querySelectorAll('[data-usr-historial]').forEach(b => b.addEventListener('click', () => verHistorial(porId(b.dataset.usrHistorial))));
  }

  // Invitaciones revocadas: el usuario de acceso ya no existe; solo queda su evento en el historial.
  async function pintarRevocadas() {
    const el = $('usr-revocadas'); if (!el) return;
    const r = await sb.from('usuarios_eventos').select('user_id, actor_id, antes, motivo, creado_en').eq('accion', 'revocar').order('creado_en', { ascending: false }).limit(50);
    const vigentes = new Set(S.lista.map(u => u.user_id));
    const filas = (r.data || []).filter(e => !vigentes.has(e.user_id));
    if (!filas.length) { el.innerHTML = ''; return; }
    const actor = id => { const x = S.lista.find(v => v.user_id === id); return x ? nombreDe(x) : 'Otro usuario'; };
    el.innerHTML = `<details class="usr-caja" id="usr-revocadas-lista"><summary><b>Invitaciones revocadas (${filas.length})</b></summary>
      <ul class="usr-hist">${filas.map(e => `<li>${esc((e.antes || {}).email || '')} · ${esc((ROLES[(e.antes || {}).rol] || [''])[0])} · ${esc(fecha(e.creado_en))} · por ${esc(actor(e.actor_id))}${e.motivo ? ` · ${esc(e.motivo)}` : ''}</li>`).join('')}</ul></details>`;
  }

  // ---------- formulario: invitar / editar ----------
  function opcionesFicha(sel, actualUser) {
    const vinculadas = new Map(S.lista.filter(u => u.personal_id && u.user_id !== actualUser).map(u => [u.personal_id, nombreDe(u)]));
    const lista = (typeof personal !== 'undefined' ? personal : []).slice().sort((a, b) => String(a.nombre_completo || '').localeCompare(String(b.nombre_completo || ''), 'es'));
    return '<option value="">Sin ficha</option>' + lista.map(p => {
      const ocupada = vinculadas.get(p.id);
      return `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''} ${ocupada ? 'disabled' : ''}>${esc(p.nombre_completo || '')}${p.empleado_id ? ' · ' + esc(p.empleado_id) : ''}${ocupada ? ' — ya vinculada a ' + esc(ocupada) : ''}</option>`;
    }).join('');
  }
  function filaAlcance(a) {
    const emps = (typeof empresas !== 'undefined' ? empresas : []).filter(e => e.activo !== false);
    const pros = typeof proyectos !== 'undefined' ? proyectos : [];
    return `<div class="usr-alc">
      <select class="usr-alc-emp" aria-label="Empresa del alcance"><option value="">Todas las empresas</option>${emps.map(e => `<option value="${esc(e.id)}" ${a && a.empresa_id === e.id ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select>
      <select class="usr-alc-pro" aria-label="Proyecto del alcance"><option value="">Todos los proyectos</option>${pros.map(p => `<option value="${esc(p.id)}" ${a && a.proyecto_id === p.id ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select>
      <button type="button" class="usr-sec" data-usr-alc-quitar>Quitar</button></div>`;
  }
  function abrirForm(u) {
    S.form = u ? { user_id: u.user_id } : {}; S.enlace = null;
    const rol = u ? u.rol : 'nomina';
    $('usr-panel').innerHTML = `<div class="usr-caja" id="usr-form">
      <h3>${u ? 'Editar acceso de ' + esc(nombreDe(u)) : 'Invitar usuario'}</h3>
      <div class="usr-fila">
        ${u ? `<div><span class="usr-et">Correo</span><b>${esc(u.email)}</b></div>` : '<div><label for="usr-f-email">Correo</label><input id="usr-f-email" type="email" autocomplete="off" maxlength="255" placeholder="nombre@empresa.com"></div>'}
        <div><label for="usr-f-nombre">Nombre visible</label><input id="usr-f-nombre" maxlength="120" value="${esc(u ? (u.nombre || '') : '')}" placeholder="Como aparecerá en BeeHuman"></div>
        <div><label for="usr-f-rol">Rol</label><select id="usr-f-rol" ${u && u.es_yo ? 'disabled' : ''}>${Object.entries(ROLES).map(([k, v]) => `<option value="${k}" ${k === rol ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></div>
      </div>
      <p class="usr-nota" id="usr-f-rol-desc"></p>
      ${u && u.es_yo ? '<p class="usr-nota">No puedes cambiar tu propio rol. Otro Administrador puede hacerlo.</p>' : ''}
      <div id="usr-f-ficha-caja" class="usr-fila"><div><label for="usr-f-ficha">Ficha de personal vinculada</label>
        <input id="usr-f-ficha-buscar" placeholder="Buscar por nombre o ID" autocomplete="off" style="margin-bottom:6px">
        <select id="usr-f-ficha">${opcionesFicha(u ? u.personal_id : null, u ? u.user_id : null)}</select>
        <p class="usr-nota" id="usr-f-ficha-nota"></p></div></div>
      <div id="usr-f-alc-caja"><span class="usr-et">Alcance de Consulta</span>
        <p class="usr-nota">Cada renglón concede una empresa, un proyecto o ambos (solo lo que cumpla los dos). Los renglones se suman.</p>
        <div id="usr-f-alcances">${(u && u.rol === 'consulta' && (u.alcances || []).length ? u.alcances : [null]).map(filaAlcance).join('')}</div>
        <button type="button" class="usr-sec" id="usr-f-alc-agregar">Agregar alcance</button></div>
      ${u ? '<div class="usr-fila"><div><label for="usr-f-motivo">Motivo del cambio (opcional)</label><input id="usr-f-motivo" maxlength="500"></div></div>' : ''}
      ${!u && ENVIO_CORREO ? '<div class="usr-fila"><div><label for="usr-f-envio">Cómo enviar la invitación</label><select id="usr-f-envio"><option value="enlace">Enlace para copiar</option><option value="correo">Correo de BeeHuman</option></select></div></div>' : ''}
      <div class="usr-acc"><button type="button" class="primary" id="usr-f-guardar">${u ? 'Guardar cambios' : 'Invitar'}</button><button type="button" class="usr-sec" id="usr-f-cancelar">Cancelar</button></div>
    </div>`;
    const refrescar = () => {
      const r = $('usr-f-rol').value;
      $('usr-f-rol-desc').textContent = (ROLES[r] || ['', ''])[1];
      $('usr-f-ficha-caja').hidden = !['coordinador', 'administrador', 'nomina'].includes(r);
      $('usr-f-ficha-nota').textContent = r === 'coordinador' ? 'Obligatoria: el Coordinador ve a las personas que tienen esta ficha como coordinador.' : 'Opcional: solo identifica a la persona.';
      $('usr-f-alc-caja').hidden = r !== 'consulta';
    };
    $('usr-f-rol').addEventListener('change', refrescar); refrescar();
    $('usr-f-ficha-buscar').addEventListener('input', e => {
      const q = e.target.value.trim().toLowerCase();
      Array.from($('usr-f-ficha').options).forEach(o => { o.hidden = !!q && o.value !== '' && !o.textContent.toLowerCase().includes(q); });
    });
    $('usr-f-alc-agregar').addEventListener('click', () => { $('usr-f-alcances').insertAdjacentHTML('beforeend', filaAlcance(null)); conectarQuitar(); });
    conectarQuitar();
    $('usr-f-cancelar').addEventListener('click', cerrarPanel);
    $('usr-f-guardar').addEventListener('click', guardar);
    msg('', ''); $('usr-form').scrollIntoView({ block: 'nearest' });
    if (!u) $('usr-f-email').focus();
  }
  function conectarQuitar() { document.querySelectorAll('[data-usr-alc-quitar]').forEach(b => { b.onclick = () => b.closest('.usr-alc').remove(); }); }
  function cerrarPanel() { $('usr-panel').innerHTML = ''; S.form = null; }

  async function guardar() {
    const b = $('usr-f-guardar'); const rol = $('usr-f-rol').value;
    const datos = { rol, nombre: $('usr-f-nombre').value.trim() || null };
    if (['coordinador', 'administrador', 'nomina'].includes(rol)) datos.personal_id = $('usr-f-ficha').value || null;
    if (rol === 'consulta') {
      datos.alcances = Array.from(document.querySelectorAll('#usr-f-alcances .usr-alc')).map(f => ({
        empresa_id: f.querySelector('.usr-alc-emp').value || null, proyecto_id: f.querySelector('.usr-alc-pro').value || null
      })).filter(a => a.empresa_id || a.proyecto_id);
      if (!datos.alcances.length) return msg('err', 'Consulta necesita al menos un alcance: elige una empresa, un proyecto o ambos.');
    }
    if (rol === 'coordinador' && !datos.personal_id) return msg('err', 'Elige la ficha de personal del Coordinador.');
    let accion = 'actualizar', extra = {};
    if (S.form && S.form.user_id) {
      datos.user_id = S.form.user_id; const m = $('usr-f-motivo'); if (m && m.value.trim()) datos.motivo = m.value.trim();
    } else {
      accion = 'invitar';
      const c = validarCorreo($('usr-f-email').value);
      if (!c.ok) { $('usr-f-email').focus(); return msg('err', MENSAJE_CORREO); }
      datos.email = c.email;
      if ($('usr-f-envio')) extra.envio = $('usr-f-envio').value;
    }
    b.disabled = true; msg('info', accion === 'invitar' ? 'Creando la invitación…' : 'Guardando…');
    const r = await llamar(accion, datos, extra);
    b.disabled = false;
    if (r.error) return msg('err', r.error);
    await cargar();
    if (accion === 'invitar') { mostrarEnlace(r.data, datos.email, 'invitacion'); }
    else { cerrarPanel(); msg('ok', 'Cambios guardados.'); }
  }

  function mostrarEnlace(data, email, tipo) {
    if (data && data.enviado_por_correo) { cerrarPanel(); return msg('ok', `Se envió el correo a ${email}. Si no llega, usa «Reenviar invitación».`); }
    S.enlace = data && data.enlace;
    $('usr-panel').innerHTML = `<div class="usr-caja" id="usr-enlace">
      <h3>${tipo === 'invitacion' ? 'Invitación creada' : 'Enlace nuevo'} para ${esc(email)}</h3>
      <p class="usr-nota">Copia el enlace y envíalo a la persona por un medio confiable (correo o mensaje directo). Con él crea su contraseña. Funciona una sola vez y vence según la configuración de acceso; si vence, usa «${tipo === 'invitacion' ? 'Reenviar invitación' : 'Enlace de contraseña'}».</p>
      <div class="usr-enlace"><input id="usr-enlace-texto" readonly value="${esc(S.enlace || '')}" aria-label="Enlace de invitación"><button type="button" class="primary" id="usr-enlace-copiar" style="margin:0">Copiar enlace</button></div>
      <p class="usr-nota">Por seguridad, este enlace no se guarda: al cerrar este aviso ya no podrás verlo.</p>
      <div class="usr-acc"><button type="button" class="usr-sec" id="usr-enlace-cerrar">Listo</button></div></div>`;
    $('usr-enlace-copiar').addEventListener('click', async () => {
      const t = $('usr-enlace-texto');
      const boton = $('usr-enlace-copiar');
      try {
        await navigator.clipboard.writeText(t.value); msg('ok', 'Enlace copiado.');
        // Confirmación en el mismo botón: el aviso general puede quedar fuera de la vista.
        boton.textContent = '✓ Enlace copiado'; boton.classList.add('usr-copiado');
        clearTimeout(boton._t); boton._t = setTimeout(() => { boton.textContent = 'Copiar enlace'; boton.classList.remove('usr-copiado'); }, 3000);
      }
      catch (e) { t.select(); msg('info', 'Selecciona el enlace y cópialo con Ctrl+C (o mantén presionado en el celular).'); }
    });
    $('usr-enlace-cerrar').addEventListener('click', () => { cerrarPanel(); msg('', ''); });
    msg('ok', tipo === 'invitacion' ? 'Invitación creada.' : 'Enlace generado.');
  }

  async function reenviar(u) {
    msg('info', 'Generando enlace…');
    // Invitación pendiente: el enlace nuevo es de tipo «recovery»; la marca «bienvenida» hace que la app
    // muestre «Bienvenido a BeeHuman» en vez de «Nueva contraseña».
    const extra = u.estado === 'pendiente' ? { redirect_to: location.origin + location.pathname + '?bienvenida=1' } : null;
    const r = await llamar('reenviar', { user_id: u.user_id }, extra);
    if (r.error) return msg('err', r.error);
    mostrarEnlace(r.data, u.email, u.estado === 'pendiente' ? 'invitacion' : 'contrasena');
  }

  // ---------- desactivar / reactivar (confirmación en la página, sin diálogos del navegador) ----------
  function pedirConfirmacion(u, accion) {
    const resp = (u.responsable_de || []).map(r => `${r.area === 'nomina' ? 'Nómina' : 'RH'} en ${r.empresa}`);
    $('usr-panel').innerHTML = `<div class="usr-caja" id="usr-confirmar">
      <h3>${({ desactivar: 'Desactivar el acceso de ', reactivar: 'Reactivar el acceso de ', revocar: 'Revocar la invitación de ' })[accion]}${esc(nombreDe(u))}</h3>
      <p class="usr-nota">${({
        desactivar: 'Dejará de ver y modificar datos desde su siguiente acción y no podrá volver a iniciar sesión. Su historial y lo que registró se conservan. Puedes reactivarlo después.',
        reactivar: 'Recupera el mismo rol y alcance que tenía. Si olvidó su contraseña, después usa «Enlace de contraseña».',
        revocar: 'El enlace que se envió dejará de funcionar y la persona no podrá crear su contraseña. Si fue un error, puedes invitar de nuevo el mismo correo. La revocación queda en el historial.'
      })[accion]}</p>
      ${accion !== 'reactivar' && resp.length ? `<p class="usr-msg info" style="display:block">Es responsable que firma: ${esc(resp.join('; '))}. ${accion === 'revocar' ? 'Al revocar deja de serlo; designa' : 'Esas firmas quedarán pendientes hasta que designes'} a otra persona en Incidencias › Configuración.</p>` : ''}
      <div class="usr-fila"><div><label for="usr-c-motivo">Motivo (opcional)</label><input id="usr-c-motivo" maxlength="500"></div></div>
      <div class="usr-acc"><button type="button" class="${accion === 'reactivar' ? 'primary' : 'usr-peligro'}" id="usr-c-si" style="margin:0">${({ desactivar: 'Sí, desactivar', reactivar: 'Sí, reactivar', revocar: 'Sí, revocar invitación' })[accion]}</button>
        <button type="button" class="usr-sec" id="usr-c-no">Cancelar</button></div></div>`;
    $('usr-c-no').addEventListener('click', cerrarPanel);
    $('usr-c-si').addEventListener('click', async () => {
      $('usr-c-si').disabled = true;
      const datos = { user_id: u.user_id }; const m = $('usr-c-motivo').value.trim(); if (m) datos.motivo = m;
      const r = await llamar(accion, datos);
      if (r.error) { $('usr-c-si').disabled = false; return msg('err', r.error); }
      cerrarPanel(); await cargar();
      msg(r.data && r.data.aviso ? 'info' : 'ok', (r.data && r.data.aviso) || ({ desactivar: 'Acceso desactivado.', reactivar: 'Acceso reactivado.', revocar: 'Invitación revocada: el enlace ya no funciona.' })[accion]);
    });
    msg('', '');
  }

  // ---------- historial ----------
  function resumenCambio(e) {
    const a = e.antes || {}, d = e.despues || {}, partes = [];
    const nomRol = r => (ROLES[r] || [r || '—'])[0];
    if (e.accion === 'invitar') partes.push(`Rol ${nomRol(d.rol)}`);
    if (e.accion === 'actualizar') {
      if (a.rol !== d.rol) partes.push(`Rol: ${nomRol(a.rol)} → ${nomRol(d.rol)}`);
      if ((a.nombre || '') !== (d.nombre || '')) partes.push(`Nombre: ${a.nombre || '—'} → ${d.nombre || '—'}`);
      if ((a.personal_id || '') !== (d.personal_id || '')) partes.push('Ficha vinculada cambiada');
      if (JSON.stringify(a.alcances || []) !== JSON.stringify(d.alcances || [])) {
        const t = x => (x || []).map(y => [y.empresa_id ? empNom(y.empresa_id) : '', y.proyecto_id ? proNom(y.proyecto_id) : ''].filter(Boolean).join(' · ')).join(', ') || 'ninguno';
        partes.push(`Alcance: ${t(a.alcances)} → ${t(d.alcances)}`);
      }
    }
    return partes.join('; ');
  }
  async function verHistorial(u) {
    const r = await sb.from('usuarios_eventos').select('accion, actor_id, antes, despues, motivo, creado_en').eq('user_id', u.user_id).order('creado_en', { ascending: false }).limit(100);
    if (r.error) return msg('err', 'No se pudo cargar el historial.');
    const actor = id => { const x = S.lista.find(v => v.user_id === id); return x ? nombreDe(x) : 'Usuario de otra sesión'; };
    $('usr-panel').innerHTML = `<div class="usr-caja" id="usr-historial"><h3>Historial de acceso · ${esc(nombreDe(u))}</h3>
      ${(r.data || []).length ? `<ul class="usr-hist">${r.data.map(e => `<li data-usr-evento="${esc(e.accion)}"><b>${esc(ACCION_TXT[e.accion] || e.accion)}</b> · ${esc(fecha(e.creado_en))} · por ${esc(actor(e.actor_id))}
        ${resumenCambio(e) ? `<br><small>${esc(resumenCambio(e))}</small>` : ''}${e.motivo ? `<br><small>Motivo: ${esc(e.motivo)}</small>` : ''}</li>`).join('')}</ul>`
        : '<p class="usr-nota">Sin movimientos registrados desde que existe el historial de accesos.</p>'}
      <div class="usr-acc"><button type="button" class="usr-sec" id="usr-h-cerrar">Cerrar</button></div></div>`;
    $('usr-h-cerrar').addEventListener('click', cerrarPanel);
    msg('', '');
  }

  function abrir() {
    const raiz = $('usr-raiz'); if (!raiz) return;
    if (typeof rolActual === 'undefined' || rolActual !== 'administrador') { raiz.innerHTML = ''; return; }
    raiz.innerHTML = `<div class="card"><div class="usr-cab"><div><h2>Usuarios y accesos</h2>
        <p class="hint">Invita a las personas que usarán BeeHuman, define su rol y alcance, y desactiva el acceso cuando ya no lo necesiten. Cada cambio queda en el historial con autor y fecha.</p></div>
        <div class="usr-acc"><button type="button" class="primary" id="usr-invitar" style="margin:0">Invitar usuario</button></div></div>
      <div class="usr-msg" id="usr-msg"></div><div id="usr-panel"></div><div id="usr-cuerpo"><p class="hint">Cargando…</p></div></div>`;
    $('usr-invitar').addEventListener('click', () => abrirForm(null));
    cargar();
  }

  const btn = document.querySelector('nav.tabs button[data-tab="usuarios"]');
  if (btn) btn.addEventListener('click', () => { if (typeof pestanaPermitida !== 'function' || pestanaPermitida('usuarios')) abrir(); });
  window.beehumanUsuarios = { abrir };
})();
