// =====================================================================
// BeeHuman · B2 Fecha efectiva y trazabilidad de movimientos (1-dic-2026)
// - pedir(): ventana en la página (sin diálogos del navegador) que pide la
//   fecha efectiva y el motivo de un cambio de puesto, proyecto, área,
//   departamento, centro de costo, localidad, jefe o coordinador.
//   Pasada o de hoy, nunca futura; el coordinador solo con la fecha de hoy.
// - guardar(): llama a personal_cambiar_organizacion (la base valida todo).
// - pintarLinea(): línea de tiempo legible en la sección «Movimientos».
// Requiere la migración 20261202000000 (interruptor FECHA_EFECTIVA_ACTIVA).
// =====================================================================
(function () {
  'use strict';
  const CAMPOS = ['puesto_id', 'proyecto_id', 'area_id', 'departamento_id', 'centro_costo_id',
                  'localidad_id', 'jefe_id', 'coordinador_id', 'coordinador_externo'];
  const ETIQUETA = {
    puesto_id: 'Puesto', proyecto_id: 'Proyecto', area_id: 'Área', departamento_id: 'Departamento',
    centro_costo_id: 'Centro de costo', localidad_id: 'Localidad', jefe_id: 'Jefe directo',
    coordinador_id: 'Coordinador', coordinador_externo: 'Coordinador (externo)',
    empresa_id: 'Empresa', registro_patronal_id: 'Registro patronal', numero_interno_trabajador: 'Número interno',
    nombres: 'Nombre(s)', primer_apellido: 'Primer apellido', segundo_apellido: 'Segundo apellido',
    nombre_completo: 'Nombre completo', rfc: 'RFC', curp: 'CURP', nss: 'NSS', cp_fiscal: 'CP fiscal',
    tipo_empleado: 'Tipo de empleado', turno: 'Turno', tipo_jornada: 'Jornada', estatus: 'Estatus',
    fecha_inicio_contrato: 'Inicio de contrato', fecha_vencimiento_contrato: 'Vencimiento de contrato',
    fecha_baja: 'Fecha de baja', comentario_baja: 'Comentario de baja', subcontratacion: 'Subcontratación',
    contacto_emergencia_nombre: 'Contacto de emergencia', contacto_emergencia_telefono: 'Teléfono de emergencia',
    contacto_emergencia_parentesco: 'Parentesco del contacto', contacto_emergencia_direccion: 'Dirección del contacto',
    telefono: 'Teléfono', email: 'Correo', fecha_nacimiento: 'Fecha de nacimiento', sexo: 'Sexo',
    telefono_celular: 'Teléfono celular', telefono_casa: 'Teléfono de casa', correo_electronico: 'Correo personal',
    calle_numero: 'Calle y número', colonia: 'Colonia', poblacion: 'Municipio o alcaldía',
    codigo_postal: 'Código postal', entidad_federativa: 'Entidad federativa'
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hoyIso = () => (typeof fechaLocalHoy === 'function' ? fechaLocalHoy()
    : new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date()));
  const aMx = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const etiqueta = campo => ETIQUETA[campo] || campo;
  function legible(campo, valor) {
    if (valor === null || valor === undefined || valor === '') return '(vacío)';
    if (typeof valorLegibleHistorial === 'function') {
      const v = valorLegibleHistorial(campo, valor);
      if (v !== valor || !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(valor))) return v;
      return '(registro no disponible)';
    }
    return valor;
  }

  // ---------- estilos (una vez) ----------
  const css = document.createElement('style');
  css.textContent = `
  .mv-fondo{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px}
  .mv-caja{background:#fff;border-radius:14px;max-width:520px;width:100%;max-height:calc(100vh - 32px);overflow:auto;padding:20px 22px;box-shadow:0 20px 50px rgba(15,23,42,.25)}
  .mv-caja h3{margin:0 0 6px;font-size:17px}
  .mv-caja .mv-cambios{margin:8px 0 14px;padding:0;list-style:none;font-size:13px}
  .mv-caja .mv-cambios li{padding:6px 10px;background:#f6f7fb;border-radius:8px;margin-bottom:6px;overflow-wrap:anywhere}
  .mv-caja label{display:block;font-weight:600;font-size:13px;margin:10px 0 4px}
  .mv-caja textarea{width:100%;min-height:64px;box-sizing:border-box}
  .mv-caja .mv-err{color:var(--danger,#b91c1c);font-size:13px;margin:8px 0 0;display:none}
  .mv-caja .mv-acc{display:flex;gap:8px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap}
  .mv-linea{list-style:none;margin:10px 0 0;padding:0;max-height:520px;overflow:auto}
  .mv-linea li{display:grid;grid-template-columns:104px 1fr;gap:12px;padding:10px 4px;border-bottom:1px solid #eef0f4;font-size:13px}
  .mv-linea .mv-f{font-weight:700;white-space:nowrap}
  .mv-linea .mv-f small{display:block;font-weight:500;color:#64748b;white-space:normal}
  .mv-linea .mv-v{overflow-wrap:anywhere}
  .mv-linea .mv-meta{color:#64748b;font-size:12px;margin-top:3px}
  .mv-linea .mv-motivo{margin-top:3px;font-style:italic}
  @media(max-width:560px){.mv-linea li{grid-template-columns:1fr;gap:2px}.mv-caja{padding:16px}}
  `;
  document.head.appendChild(css);

  // ---------- ventana de fecha efectiva ----------
  // cambios: [{campo, antes, despues}] (valores crudos). Devuelve {fecha, motivo} o null si se cancela.
  function pedir(cambios) {
    return new Promise(resolve => {
      const soloHoy = cambios.some(c => c.campo === 'coordinador_id' || c.campo === 'coordinador_externo');
      const hoy = hoyIso();
      const fondo = document.createElement('div');
      fondo.className = 'mv-fondo'; fondo.id = 'mv-fecha';
      fondo.innerHTML = `<div class="mv-caja" role="dialog" aria-modal="true" aria-labelledby="mv-titulo">
        <h3 id="mv-titulo">¿Desde qué fecha aplica el cambio?</h3>
        <p class="hint" style="margin:0">Queda en la línea de tiempo de la persona con tu nombre, la fecha efectiva y los valores anterior y nuevo.</p>
        <ul class="mv-cambios">${cambios.map(c => `<li><b>${esc(etiqueta(c.campo))}:</b> ${esc(legible(c.campo, c.antes))} → ${esc(legible(c.campo, c.despues))}</li>`).join('')}</ul>
        <label for="mv-f">Fecha efectiva</label>
        <input type="date" id="mv-f" max="${hoy}" value="${hoy}"${soloHoy ? ' disabled' : ''}>
        <p class="hint" style="margin:4px 0 0">${soloHoy ? 'El cambio de coordinador aplica desde hoy: sus hojas de Incidencias se asignan a partir de hoy.' : 'Puede ser hoy o una fecha pasada; no se aceptan fechas futuras.'}</p>
        <label for="mv-m">Motivo <span style="font-weight:400;color:#64748b">(opcional)</span></label>
        <textarea id="mv-m" maxlength="500" placeholder="Ej. Promoción, cambio de obra, reestructura del área"></textarea>
        <p class="mv-err" id="mv-err" role="alert"></p>
        <div class="mv-acc"><button type="button" class="primary" id="mv-no" style="margin:0;background:var(--surface-2);color:var(--text)">Cancelar</button>
          <button type="button" class="primary" id="mv-si" style="margin:0">Guardar con esta fecha</button></div></div>`;
      document.body.appendChild(fondo);
      const f = fondo.querySelector('#mv-f'), err = fondo.querySelector('#mv-err');
      const cerrar = v => { document.removeEventListener('keydown', tecla); fondo.remove(); resolve(v); };
      const tecla = e => { if (e.key === 'Escape') cerrar(null); };
      document.addEventListener('keydown', tecla);
      fondo.querySelector('#mv-no').addEventListener('click', () => cerrar(null));
      fondo.querySelector('#mv-si').addEventListener('click', () => {
        const fecha = soloHoy ? hoy : (f.value || '');
        const mal = t => { err.textContent = t; err.style.display = 'block'; };
        if (!fecha) return mal('Escribe la fecha efectiva con formato DD/MM/AAAA.');
        if (fecha > hoy) return mal(`La fecha efectiva no puede ser futura (hoy es ${aMx(hoy)}).`);
        cerrar({ fecha, motivo: fondo.querySelector('#mv-m').value.trim() || null });
      });
      setTimeout(() => (soloHoy ? fondo.querySelector('#mv-m') : f).focus(), 30);
    });
  }

  // ---------- guardar en la base ----------
  async function guardar(personalId, cambios, conf) {
    const obj = {};
    cambios.forEach(c => { obj[c.campo] = (c.despues === '' || c.despues === undefined) ? null : c.despues; });
    const { data, error } = await sb.rpc('personal_cambiar_organizacion', {
      p_personal_id: personalId, p_cambios: obj, p_fecha_efectiva: conf.fecha, p_motivo: conf.motivo });
    if (error) {
      const m = String(error.message || '');
      return { error: m.startsWith('BeeHuman:') ? m.replace(/^BeeHuman:\s*/, '') : (typeof traducirErrorSupabase === 'function' ? traducirErrorSupabase(error) : m) };
    }
    return { n: data };
  }

  // ---------- línea de tiempo ----------
  function pintarLinea(cont, historial) {
    if (!cont) return;
    if (!historial || !historial.length) { cont.innerHTML = ''; return; }
    const filas = historial.slice().sort((a, b) => {
      const fa = a.fecha_efectiva || String(a.fecha || '').slice(0, 10), fb = b.fecha_efectiva || String(b.fecha || '').slice(0, 10);
      return fa < fb ? 1 : fa > fb ? -1 : (String(a.fecha) < String(b.fecha) ? 1 : -1);
    });
    cont.innerHTML = `<ul class="mv-linea" id="mv-linea">${filas.map(m => {
      const reg = m.fecha ? new Date(m.fecha).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', dateStyle: 'short', timeStyle: 'short' }) : '';
      const fechaTxt = m.fecha_efectiva ? aMx(m.fecha_efectiva) : aMx(new Date(m.fecha).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' }));
      const tipoFecha = m.fecha_efectiva ? 'fecha efectiva' : 'fecha de registro';
      return `<li data-mv-campo="${esc(m.campo)}"${m.fecha_efectiva ? ` data-mv-efectiva="${esc(m.fecha_efectiva)}"` : ''}>
        <div class="mv-f">${esc(fechaTxt)}<small>${tipoFecha}</small></div>
        <div class="mv-v"><b>${esc(etiqueta(m.campo))}:</b> ${esc(legible(m.campo, m.valor_anterior))} → ${esc(legible(m.campo, m.valor_nuevo))}
          ${m.motivo ? `<div class="mv-motivo">Motivo: ${esc(m.motivo)}</div>` : ''}
          <div class="mv-meta">Registrado ${esc(reg)} por ${esc(m.usuario || 'sistema')}</div></div></li>`;
    }).join('')}</ul>`;
  }

  window.BH_mov = { CAMPOS, etiqueta, legible, pedir, guardar, pintarLinea };
})();
