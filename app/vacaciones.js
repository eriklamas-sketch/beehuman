// =====================================================================
// BeeHuman · Cierre B6 · Vacaciones (15-dic-2026)
// Diseño: claude/Cierre-B6-vacaciones-analisis-14dic.md (v2). Requiere la migración 20261215000000.
// - Ficha › «10 Vacaciones» (Administrador y Nómina): antigüedad y próximo aniversario, disponible y tabla por
//   periodo de origen, saldo inicial (capturar o corregir con fecha de corte y motivo), solicitudes con sus
//   acciones, anticipos y avisos, historial, y «Solicitar vacaciones» (con anticipo excepcional y motivo).
// - Menú › «Vacaciones» (Administrador y Nómina): Por autorizar · Próximas · Avisos · Historial; filtro por
//   empresa y búsqueda.
// - «Mi equipo» › «Vacaciones» (Coordinador): disponible, solicitar (sin anticipo) y retirar sus solicitudes pendientes.
// - Consulta: no ve nada de vacaciones (la base también lo impide).
// Toda regla vive en la base (vac_*). Aquí solo se presenta y se llama a las funciones.
// Usa del archivo principal: sb, rolActual, empresas, escapeHtml, cambiarPestana.
// =====================================================================
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = v => (typeof escapeHtml === 'function' ? escapeHtml(v) : String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
  const rol = () => (typeof rolActual !== 'undefined' ? rolActual : null);
  const esAN = () => ['administrador', 'nomina'].includes(rol());
  const esCoord = () => rol() === 'coordinador';
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const f = iso => { if (!iso) return '—'; const [a, m, d] = String(iso).slice(0, 10).split('-'); return `${+d} ${MES[+m - 1]} ${a}`; };
  const fc = iso => { const [, m, d] = String(iso).slice(0, 10).split('-'); return `${+d} ${MES[+m - 1]}`; };
  const dow = iso => { const [a, m, d] = String(iso).split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)).getUTCDay(); };
  const fh = ts => { if (!ts) return ''; const d = new Date(ts); return d.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }); };
  const textoError = e => String((e && (e.message || e.details || e.hint)) || e || 'Error desconocido').replace(/^BeeHuman:\s*/, '');
  const ESTADO = { solicitada: ['Por autorizar', 'vac-aviso'], autorizada: ['Autorizada', 'vac-ok'], rechazada: ['Rechazada', 'vac-mal'], cancelada: ['Cancelada', 'vac-gris'] };
  const ORIGEN = { saldo_inicial: 'Saldo inicial', aniversario: 'Aniversario', anticipo: 'Anticipo' };
  const ACCION = { solicitar: 'Solicitud', autorizar: 'Autorización', rechazar: 'Rechazo', cancelar: 'Cancelación', saldo_inicial: 'Saldo inicial',
                   anticipo: 'Anticipo', conflicto: 'No se pudo autorizar: ya había algo capturado en la asistencia', v_escrita: 'Marcada como vacaciones (V) en la asistencia',
                   v_precargada: 'Marcada como vacaciones (V) al abrir la hoja de asistencia', v_retirada: 'Se quitó la marca de vacaciones (V) de la asistencia', aviso_complemento: 'Aviso: corregir la asistencia con un complemento' };
  const ROL = { administrador: 'Administrador', nomina: 'Nómina', coordinador: 'Coordinador', consulta: 'Consulta' };
  const SITUACION = {
    cerrada: ['La asistencia de esos días ya se envió: hay que marcarlos con un complemento', 'vac-aviso'],
    v_por_retirar: ['Cancelada, pero la asistencia ya se envió: quitar las vacaciones con un complemento', 'vac-aviso'],
    sin_coordinador: ['Sin coordinador esos días: nadie lleva su asistencia', 'vac-gris'],
    sin_periodo: ['Se marcarán como vacaciones (V) en la asistencia', 'vac-gris'], sin_hoja: ['Se marcarán como vacaciones (V) en la asistencia', 'vac-gris'],
    conflicto: ['Ya hay algo capturado esos días en la asistencia (falta, incapacidad, descanso o permiso)', 'vac-mal'], escribible: ['Se marcarán como vacaciones (V) al autorizar', 'vac-gris'],
    retirable: ['Hay que quitar la marca de vacaciones', 'vac-gris']
  };

  const css = `
body:not(.vacaciones-activo) [data-tab="vacaciones"],body:not(.vacaciones-activo) [data-detail-tab="vacaciones"],
body.rol-consulta nav.tabs button[data-tab="vacaciones"],body.rol-consulta [data-detail-tab="vacaciones"],
body.rol-consulta [data-detail-section="vacaciones"],body.rol-consulta .vac-equipo-btn{display:none!important}
.app-sidebar .sidebar-nav button[data-tab="vacaciones"] .nav-icon{font-size:0!important;line-height:0!important}
.app-sidebar .sidebar-nav button[data-tab="vacaciones"] .nav-icon::before{content:"";display:inline-block;width:20px;height:20px;flex:none;vertical-align:middle;background:currentColor;-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='4'/%3E%3Cpath d='M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6'/%3E%3C/svg%3E") center/contain no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='4'/%3E%3Cpath d='M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6'/%3E%3C/svg%3E") center/contain no-repeat}
.vac h3{margin:0 0 4px}.vac h4{margin:14px 0 6px;font-size:14px}
.vac .vac-sub{color:#5B6680;font-size:13px;margin:2px 0 10px}
.vac-msg{margin:10px 0;padding:9px 12px;border-radius:9px;font-size:13px;display:none;overflow-wrap:anywhere}
.vac-msg.ok{display:block;background:#E8F4E5;color:#1F6B33}.vac-msg.err{display:block;background:#FDECEA;color:#B42318}
.vac-msg.info{display:block;background:#EAF0FC;color:#22489E}
.vac-cifras{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:8px;margin:10px 0}
.vac-cifra{border:1px solid var(--v21-borde,#E5E9F1);border-radius:12px;padding:9px 11px;background:#fff}
.vac-cifra b{display:block;font-size:22px;line-height:1.15;font-variant-numeric:tabular-nums;color:var(--v21-navy,#16264A)}
.vac-cifra span{font-size:12px;color:#5B6680}.vac-cifra.vac-principal{background:#F3F7FF;border-color:#CFDcF7}
.vac-cifra.vac-neg b{color:#B42318}
.vac-pill{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap}
.vac-ok{background:#E8F4E5;color:#1F6B33}.vac-aviso{background:#FFF4D6;color:#8A5A00}.vac-mal{background:#FDECEA;color:#B42318}.vac-gris{background:#F1F2F4;color:#4B5563}
.vac-tabla-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
.vac-tabla{width:100%;border-collapse:collapse;font-size:13px}
.vac-tabla th{text-align:left;font-size:12px;color:#45506A;background:#F3F5FA;padding:7px 9px;border-bottom:1px solid var(--v21-borde,#E5E9F1);white-space:nowrap}
.vac-tabla td{padding:7px 9px;border-bottom:1px solid #EDF0F6}.vac-tabla td.n{text-align:right;font-variant-numeric:tabular-nums}
.vac-tabla tr.vac-total td{font-weight:700;background:#FAFBFD}
.vac-card{border:1px solid var(--v21-borde,#E5E9F1);border-radius:12px;padding:10px 12px;margin:0 0 8px;background:#fff}
.vac-card-cab{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:flex-start}
.vac-card-cab b{font-size:14px}.vac-card small{color:#5B6680;font-size:12px}
.vac-linea{font-size:13px;margin:4px 0 0;color:#334155;overflow-wrap:anywhere}
.vac-acc{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
.vac button.vac-b,.vac-b{background:#fff;color:var(--v21-navy,#16264A);border:1px solid var(--v21-borde,#E5E9F1);border-radius:9px;padding:7px 12px;font:600 13px Inter,sans-serif;cursor:pointer;margin:0;min-height:36px}
.vac button.vac-prim,.vac-prim{background:var(--v21-navy,#16264A)!important;color:#fff!important;border-color:var(--v21-navy,#16264A)!important}
.vac button.vac-peligro{color:#B42318;border-color:#F3C1BB}
.vac-caja{border:1px solid #CFDcF7;background:#F8FAFF;border-radius:12px;padding:12px;margin:10px 0}
.vac-fila{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.vac-fila label{font-size:12px;color:#45506A;display:block;margin:0 0 3px}
.vac-fila input,.vac-fila select,.vac-caja textarea{width:100%;box-sizing:border-box;margin:0}
.vac-caja textarea{min-height:56px}
.vac-dias{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
.vac-dia{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--v21-borde,#E5E9F1);border-radius:9px;padding:6px 9px;font-size:13px;background:#fff;cursor:pointer;min-height:36px;box-sizing:border-box}
.vac-dia input{width:auto;min-height:0;margin:0}.vac-dia.vac-desc{background:#F5F6F8;color:#6B7280}
.vac-dia input{accent-color:var(--v21-navy,#16264A)}
.vac-dia:has(input:checked){border:1.5px solid var(--v21-navy,#16264A);background:#DCE6FB;color:var(--v21-navy,#16264A);font-weight:600}
.vac-resumen{font-size:15px;margin:2px 0 6px;color:var(--v21-navy,#16264A)}
.vac button.vac-acento,.vac-acento{background:var(--v21-amarillo,#FFC82C)!important;color:var(--v21-navy,#16264A)!important;border-color:#E9B10F!important}
.vac-si{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin:12px 0 4px;padding:10px 12px;border-radius:12px;background:var(--v21-amarillo-suave,#FFF5D6);border:1px solid #F5DE97}
.vac-si>div{flex:1 1 260px}.vac-si .vac-linea{margin-top:2px}
.vac-det{margin:10px 0 0}.vac-det>summary{cursor:pointer;font-weight:600;font-size:13px;color:var(--v21-azul,#2F5FD0);padding:6px 0;list-style-position:inside}
.vac-det[open]>summary{margin-bottom:6px}.vac-ant{border-top:1px solid #EDF0F6;margin-top:16px;padding-top:6px}
.vac-badge{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 6px;margin-left:auto;border-radius:999px;background:var(--v21-amarillo,#FFC82C);color:var(--v21-navy,#16264A);font:700 12px Inter,sans-serif;line-height:1;box-sizing:border-box}
nav.tabs button[data-tab="vacaciones"]{position:relative}
.vac-badge[hidden]{display:none!important}
.vac-subtabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}
.vac-subtabs button{background:#fff;border:1px solid var(--v21-borde,#E5E9F1);border-radius:999px;padding:6px 12px;font:600 13px Inter,sans-serif;cursor:pointer;margin:0;color:#334155}
.vac-subtabs button.activo{background:var(--v21-navy,#16264A);color:#fff;border-color:var(--v21-navy,#16264A)}
.vac-subtabs button span{margin-left:4px;opacity:.8}
.vac-filtros{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin:0 0 12px}
.vac-filtros select,.vac-filtros input{height:38px;width:100%;box-sizing:border-box;margin:0;border-radius:9px}
.vac-hist li{font-size:13px;margin:0 0 6px;overflow-wrap:anywhere}.vac-hist{padding-left:18px;margin:6px 0}
.vac-rel{border-top:1px solid #EDF0F6;padding-top:10px;margin-top:10px}.vac-rel:first-child{border-top:0;margin-top:0;padding-top:0}
#vac-equipo-caja{margin-top:14px}
td.inc-vac{position:relative}
.inc-vac-m{display:inline-block;min-width:34px;padding:6px 4px;border-radius:7px;font-weight:700;text-align:center;cursor:help}
@media (max-width:600px){.vac-cifra b{font-size:19px}.vac-acc button{flex:1 1 auto}.vac-fila{grid-template-columns:1fr 1fr}}
`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const rpc = async (fn, args) => { const r = await sb.rpc(fn, args || {}); if (r.error) throw r.error; return r.data; };
  const pill = (txt, cls) => `<span class="vac-pill ${cls}">${esc(txt)}</span>`;
  const estadoPill = s => pill((ESTADO[s.estado] || [s.estado])[0], (ESTADO[s.estado] || ['', 'vac-gris'])[1]);
  const asignacionTxt = s => (s.asignacion || []).map(a => `${a.dias} ${a.dias === 1 ? 'día' : 'días'} ${a.origen === 'aniversario' ? 'del año ' + a.anio_servicio
    : a.origen === 'anticipo' ? 'de anticipo' : 'del saldo inicial'}`).join(' · ');
  function rangoTxt(s) {
    const fs = s.fechas || [];
    const r = s.fecha_inicio === s.fecha_fin ? f(s.fecha_inicio) : `${f(s.fecha_inicio)} → ${f(s.fecha_fin)}`;
    const continuo = fs.length && ((new Date(s.fecha_fin) - new Date(s.fecha_inicio)) / 864e5 + 1) === fs.length;
    return `${r} · <b>${s.dias} día${s.dias === 1 ? '' : 's'}</b>${continuo ? '' : ` <small>(${fs.map(fc).join(', ')})</small>`}`;
  }
  function avisosHtml(s) {
    const dh = s.dias_hojas || {}; const out = [];
    const tipos = s.estado === 'cancelada' ? ['v_por_retirar'] : s.estado === 'autorizada' ? ['cerrada', 'sin_coordinador', 'sin_hoja', 'sin_periodo'] : ['conflicto', 'sin_coordinador'];
    const vistos = new Set();
    for (const k of tipos) {
      if (!dh[k] || !dh[k].length) continue;
      const [t, c] = SITUACION[k]; if (vistos.has(t)) continue; vistos.add(t);
      const fechas = tipos.filter(x => SITUACION[x] && SITUACION[x][0] === t).flatMap(x => dh[x] || []);
      out.push(`<div class="vac-linea">${pill(t, c)} <small>${fechas.map(fc).join(', ')}</small></div>`);
    }
    return out.join('');
  }
  const tieneAviso = s => { const dh = s.dias_hojas || {};
    return (s.estado === 'autorizada' && ((dh.cerrada || []).length || (dh.sin_coordinador || []).length)) || (s.estado === 'cancelada' && (dh.v_por_retirar || []).length); };

  // ---------------------------------------------------------------------------------------------------------
  // Tarjeta de una solicitud (ficha, vista y Mi equipo)
  // ---------------------------------------------------------------------------------------------------------
  function tarjeta(s, opciones) {
    const o = opciones || {};
    const acc = [];
    if (esAN() && s.estado === 'solicitada') {
      acc.push(`<button type="button" class="vac-b vac-prim" data-vac-acc="autorizar" data-id="${esc(s.id)}">Autorizar</button>`);
      acc.push(`<button type="button" class="vac-b" data-vac-acc="rechazar" data-id="${esc(s.id)}">Rechazar</button>`);
    }
    if ((esAN() && ['solicitada', 'autorizada'].includes(s.estado)) || (esCoord() && s.estado === 'solicitada' && s.mia)) {
      acc.push(`<button type="button" class="vac-b vac-peligro" data-vac-acc="cancelar" data-id="${esc(s.id)}" data-estado="${esc(s.estado)}">${esCoord() ? 'Retirar' : 'Cancelar'}</button>`);
    }
    const quien = [];
    if (s.solicitada_por_email) quien.push(`Solicitó ${esc(s.solicitada_por_email)}${s.solicitada_rol ? ' (' + esc(ROL[s.solicitada_rol] || s.solicitada_rol) + ')' : ''} · ${esc(fh(s.solicitada_en))}`);
    if (s.autorizada_por_email) quien.push(`Autorizó ${esc(s.autorizada_por_email)} · ${esc(fh(s.autorizada_en))}`);
    if (s.rechazada_por_email) quien.push(`Rechazó ${esc(s.rechazada_por_email)} · ${esc(fh(s.rechazada_en))}: ${esc(s.motivo_rechazo || '')}`);
    if (s.cancelada_por_email) quien.push(`Canceló ${esc(s.cancelada_por_email)} · ${esc(fh(s.cancelada_en))}${s.motivo_cancelacion ? ': ' + esc(s.motivo_cancelacion) : ''}`);
    return `<div class="vac-card" data-vac-sol="${esc(s.id)}">
      <div class="vac-card-cab"><div>${o.persona ? `<b>${esc(s.persona)}</b> <small>${esc(s.empleado_id || '')} · ${esc(s.empresa || '')}</small><br>` : ''}
        <span class="vac-linea">${rangoTxt(s)}</span></div>${estadoPill(s)}</div>
      ${s.nota ? `<div class="vac-linea">Nota: ${esc(s.nota)}</div>` : ''}
      ${s.anticipo ? `<div class="vac-linea">${pill('Anticipo de ' + s.dias_anticipo + ' día' + (s.dias_anticipo === 1 ? '' : 's'), 'vac-mal')} <small>${esc(s.motivo_anticipo || '')}</small></div>` : ''}
      ${s.estado === 'autorizada' && (s.asignacion || []).length ? `<div class="vac-linea"><small>Se descuentan: ${esc(asignacionTxt(s))}</small></div>` : ''}
      ${avisosHtml(s)}
      <div class="vac-linea"><small>${quien.join('<br>')}</small></div>
      <div class="vac-msg" data-vac-msg="${esc(s.id)}" role="alert"></div>
      <div data-vac-form="${esc(s.id)}"></div>
      ${acc.length ? `<div class="vac-acc">${acc.join('')}</div>` : ''}
    </div>`;
  }

  // Acciones de una tarjeta. Al terminar se llama alTerminar() para recargar la vista que la contiene.
  function engancharAcciones(raiz, lista, alTerminar) {
    raiz.querySelectorAll('[data-vac-acc]').forEach(b => b.addEventListener('click', () => {
      const s = lista.find(x => x.id === b.dataset.id); if (!s) return;
      const msg = raiz.querySelector(`[data-vac-msg="${s.id}"]`), caja = raiz.querySelector(`[data-vac-form="${s.id}"]`);
      const m = (t, x) => { msg.className = 'vac-msg' + (t ? ' ' + t : ''); msg.innerHTML = x || ''; };
      m('', '');
      const acc = b.dataset.vacAcc;
      if (acc === 'autorizar') return autorizar(s, caja, m, alTerminar, false);
      const requiere = acc === 'rechazar' || (acc === 'cancelar' && s.estado === 'autorizada');
      caja.innerHTML = `<div class="vac-caja"><label for="vac-mot-${esc(s.id)}" style="font-size:12px">${acc === 'rechazar' ? 'Motivo del rechazo (obligatorio)'
        : s.estado === 'autorizada' ? 'Motivo de la cancelación (obligatorio). Los días regresan a su saldo y se quita la marca de vacaciones de la asistencia.' : 'Motivo (opcional)'}</label>
        <textarea id="vac-mot-${esc(s.id)}"></textarea>
        <div class="vac-acc"><button type="button" class="vac-b" data-x>Volver</button><button type="button" class="vac-b vac-prim" data-ok>${acc === 'rechazar' ? 'Rechazar solicitud' : esCoord() ? 'Retirar solicitud' : 'Cancelar solicitud'}</button></div></div>`;
      caja.querySelector('[data-x]').addEventListener('click', () => { caja.innerHTML = ''; });
      caja.querySelector('[data-ok]').addEventListener('click', async ev => {
        const motivo = caja.querySelector('textarea').value.trim();
        if (requiere && !motivo) return m('err', 'Escribe el motivo.');
        ev.target.disabled = true;
        try {
          if (acc === 'rechazar') await rpc('vac_rechazar', { p_solicitud: s.id, p_motivo: motivo });
          else {
            const r = await rpc('vac_cancelar', { p_solicitud: s.id, p_motivo: motivo || null });
            const pend = (r && r.aviso_complemento) || [];
            if (pend.length) { await alTerminar(); return mensajeGlobal('info', `Solicitud cancelada y días devueltos al saldo. La asistencia de ${pend.map(fc).join(', ')} ya se envió: quita ahí las vacaciones con un complemento.`); }
          }
          await alTerminar();
          mensajeGlobal('ok', acc === 'rechazar' ? 'Solicitud rechazada. Queda en el historial con su motivo.' : 'Solicitud cancelada. Los días regresaron a su saldo.');
        } catch (e) { ev.target.disabled = false; m('err', esc(textoError(e))); }
      });
    }));
  }
  let mensajeGlobal = () => {};

  async function autorizar(s, caja, m, alTerminar, conAnticipo) {
    try {
      let args = { p_solicitud: s.id };
      if (conAnticipo) args = { p_solicitud: s.id, p_confirmar_anticipo: true, p_motivo_anticipo: conAnticipo };
      const r = await rpc('vac_autorizar', args);
      if (r && r.ok === false) {
        return m('err', `<b>No se puede autorizar todavía: ya hay algo capturado esos días en la asistencia.</b><ul class="vac-hist">${(r.conflictos || []).map(c =>
          `<li>${esc(f(c.fecha))}: <b>${esc(c.codigo)}</b> en la hoja ${c.tipo === 'complemento' ? 'complemento ' : ''}de ${esc(c.coordinador || '—')} (${esc(c.estado)})</li>`).join('')}</ul>
          Pide al coordinador que corrija su hoja si sigue abierta; si ya se envió, corrígela con un complemento. También puedes cancelar y pedir otra solicitud sin esos días.`);
      }
      const partes = ['Listo, las vacaciones quedaron autorizadas y ya se descontaron del saldo.'];
      if ((r.v_escrita || []).length) partes.push(`En la asistencia ya aparecen como vacaciones (V): ${r.v_escrita.map(fc).join(', ')}.`);
      if ((r.se_precarga_al_abrir || []).length) partes.push(`Cuando el coordinador abra su hoja de asistencia, esos días ya aparecerán marcados como vacaciones (V): ${r.se_precarga_al_abrir.map(fc).join(', ')}.`);
      if ((r.aviso_complemento || []).length) partes.push(`La asistencia de ${r.aviso_complemento.map(fc).join(', ')} ya se envió: márcalos como vacaciones con un complemento.`);
      if ((r.sin_coordinador || []).length) partes.push(`Esos días no tiene coordinador (${r.sin_coordinador.map(fc).join(', ')}), así que nadie los marcará en la asistencia.`);
      if (r.dias_anticipo) partes.push(`Se registró un anticipo de ${r.dias_anticipo} día${r.dias_anticipo === 1 ? '' : 's'}.`);
      await alTerminar();
      mensajeGlobal('ok', partes.join(' '));
    } catch (e) {
      const t = textoError(e); const falta = /faltan (\d+) días de saldo/.exec(t);
      if (falta && !conAnticipo) {
        caja.innerHTML = `<div class="vac-caja"><p class="vac-linea"><b>Le faltan ${esc(falta[1])} día(s) de saldo.</b> Puedes autorizarlos como <b>anticipo</b>: su saldo quedará en negativo y se descontará de los días de su próximo aniversario.</p>
          <label style="font-size:12px" for="vac-ant-${esc(s.id)}">Motivo del anticipo (obligatorio)</label><textarea id="vac-ant-${esc(s.id)}">${esc(s.motivo_anticipo || '')}</textarea>
          <div class="vac-acc"><button type="button" class="vac-b" data-x>Volver</button><button type="button" class="vac-b vac-prim" data-ok>Autorizar con anticipo</button></div></div>`;
        caja.querySelector('[data-x]').addEventListener('click', () => { caja.innerHTML = ''; });
        caja.querySelector('[data-ok]').addEventListener('click', ev => {
          const mot = caja.querySelector('textarea').value.trim(); if (!mot) return m('err', 'Escribe el motivo del anticipo.');
          ev.target.disabled = true; autorizar(s, caja, m, alTerminar, mot).finally(() => { ev.target.disabled = false; });
        });
        return;
      }
      m('err', esc(t));
    }
  }

  // ---------------------------------------------------------------------------------------------------------
  // Saldo de una relación: cifras y tabla por periodo
  // ---------------------------------------------------------------------------------------------------------
  const dd = n => `${n} día${Math.abs(n) === 1 ? '' : 's'}`;
  function resumenTxt(x) {
    if (x.estado_relacion !== 'vigente') return `Le quedaron <b>${dd(x.disponible)}</b> pendientes de esta relación.`;
    if (x.disponible < 0) return `Tiene un anticipo de <b>${dd(-x.disponible)}</b>: se descontará de los días de su próximo aniversario.`;
    if (x.disponible > 0) return `Tiene <b>${dd(x.disponible)}</b> de vacaciones disponibles.`;
    if (!(x.periodos || []).length && x.proximo_aniversario) return `Todavía no tiene días de vacaciones. Al cumplir su primer año (${esc(f(x.proximo_aniversario))}) le corresponden <b>${dd(x.dias_proximo)}</b>.`;
    return 'Por ahora no tiene días disponibles.';
  }
  function saldoHtml(x, completo) {
    const anios = x.anios_cumplidos;
    const cab = x.fecha_antiguedad
      ? `Antigüedad desde ${esc(f(x.fecha_antiguedad))} · ${anios} año${anios === 1 ? '' : 's'} cumplido${anios === 1 ? '' : 's'}${x.proximo_aniversario && x.estado_relacion === 'vigente' ? ` · próximo aniversario ${esc(f(x.proximo_aniversario))} (sumará ${dd(x.dias_proximo)})` : ''}`
      : 'Sin fecha de antigüedad' + (x.saldo_inicial ? ': el saldo es solo el saldo inicial' : '');
    const neg = x.disponible < 0;
    let h = `<div class="vac-sub">${esc(x.empresa || '')}${x.estado_relacion !== 'vigente' ? ' · relación ' + esc(x.estado_relacion) : ''} · ${cab}</div>`;
    h += `<p class="vac-resumen">${resumenTxt(x)}</p>`;
    if (x.bloqueo && x.estado_relacion === 'vigente') h += `<div class="vac-msg err">${esc(x.bloqueo)}${x.sin_base ? (esAN() ? ' Captura el saldo inicial para poder solicitar.' : ' Pide a Nómina que capture el saldo inicial.') : ''}</div>`;
    h += `<div class="vac-cifras">
      <div class="vac-cifra vac-principal${neg ? ' vac-neg' : ''}"><b data-vac-cifra="disponible">${x.disponible}</b><span>Disponibles</span></div>
      <div class="vac-cifra"><b>${x.solicitados}</b><span>Por autorizar</span></div>
      <div class="vac-cifra"><b>${x.programados}</b><span>Autorizados por tomar</span></div>
      <div class="vac-cifra"><b>${x.usados}</b><span>Ya tomados</span></div>
    </div>`;
    if (x.solicitados > 0) h += `<p class="vac-linea"><small>Si se autoriza lo pendiente, le quedarán <b>${dd(x.disponible_tras_solicitudes)}</b>.</small></p>`;
    if (x.anticipo_pendiente > 0 && x.disponible >= 0) h += `<div class="vac-linea">${pill('Anticipo pendiente: ' + dd(x.anticipo_pendiente), 'vac-mal')} <small>se descuenta del siguiente aniversario</small></div>`;
    if (completo) {
      const filas = x.periodos || [];
      if (filas.length) h += `<details class="vac-det"><summary>Ver de dónde salen los días (${dd(x.derecho)} en total)</summary><div class="vac-tabla-wrap"><table class="vac-tabla"><thead><tr><th>Origen</th><th>Año</th><th>Fecha</th><th class="n">Derecho</th><th class="n">Tomados</th><th class="n">Programados</th><th class="n">Pendientes</th></tr></thead><tbody>
        ${filas.map(p => `<tr><td>${esc(ORIGEN[p.origen] || p.origen)}${p.compensa_anticipo ? `<br><small>compensa anticipo de ${p.compensa_anticipo}</small>` : ''}</td>
          <td>${p.origen === 'aniversario' ? p.anio_servicio : p.origen === 'anticipo' && p.anio_servicio ? 'a cuenta del año ' + p.anio_servicio : '—'}</td><td>${esc(f(p.fecha))}</td>
          <td class="n">${p.dias}</td><td class="n">${p.tomados}</td><td class="n">${p.programados}</td><td class="n">${p.pendientes}</td></tr>`).join('')}
        <tr class="vac-total"><td colspan="3">Total</td><td class="n">${x.derecho}</td><td class="n">${x.usados}</td><td class="n">${x.programados}</td><td class="n">${x.disponible}</td></tr>
        </tbody></table></div></details>`;
    }
    return h;
  }
  function saldoInicialHtml(x) {
    if (x.estado_relacion !== 'vigente') return x.saldo_inicial ? `<p class="vac-linea"><small>Saldo inicial: ${dd(x.saldo_inicial.dias)} al ${esc(f(x.saldo_inicial.fecha_corte))}</small></p>` : '';
    return `<div class="vac-si">
        <div><b>Saldo inicial</b><p class="vac-linea">${x.saldo_inicial ? `${dd(x.saldo_inicial.dias)} pendientes al ${esc(f(x.saldo_inicial.fecha_corte))} · ${esc(x.saldo_inicial.motivo)}`
          : '¿Venía con días pendientes de antes de usar BeeHuman? Captúralos aquí para que su saldo arranque completo.'}</p></div>
        <button type="button" class="vac-b vac-acento" data-vac-si="${esc(x.relacion_id)}">${x.saldo_inicial ? 'Corregir saldo inicial' : 'Capturar saldo inicial'}</button>
      </div><div data-vac-si-caja="${esc(x.relacion_id)}"></div>`;
  }

  // ---------------------------------------------------------------------------------------------------------
  // Formulario «Solicitar vacaciones» (ficha y Mi equipo)
  // ---------------------------------------------------------------------------------------------------------
  function formularioSolicitud(caja, personaId, relaciones, alTerminar) {
    const vig = relaciones.filter(r => r.puede_solicitar && r.estado_relacion === 'vigente');   // con una relación de baja ya no se solicitan vacaciones
    if (!vig.length) { caja.innerHTML = `<div class="vac-msg err">${esc((relaciones[0] && relaciones[0].bloqueo) || 'No hay una relación laboral con la que se pueda solicitar.')}</div>`; return; }
    caja.innerHTML = `<div class="vac-caja" id="vac-sol-caja">
      <h4 style="margin-top:0">Solicitar vacaciones</h4>
      <div class="vac-fila">
        ${vig.length > 1 ? `<div><label for="vac-s-rel">Empresa</label><select id="vac-s-rel">${vig.map(r => `<option value="${esc(r.relacion_id)}">${esc(r.empresa)}</option>`).join('')}</select></div>` : ''}
        <div><label for="vac-s-ini">Desde</label><input type="date" id="vac-s-ini"></div>
        <div><label for="vac-s-fin">Hasta</label><input type="date" id="vac-s-fin"></div>
      </div>
      <div id="vac-s-dias"><p class="vac-sub" style="margin:8px 0 0">Elige las fechas y aquí aparecerán los días.</p></div>
      <div id="vac-s-resto" style="display:none">
        <label for="vac-s-nota" style="font-size:12px">Nota (opcional)</label><textarea id="vac-s-nota"></textarea>
        ${esAN() ? `<div id="vac-s-ant" style="display:none;margin-top:8px"><label class="vac-dia" style="width:100%"><input type="checkbox" id="vac-s-ant-ok"> Darle días por adelantado (anticipo): se descuentan de su próximo aniversario</label>
          <label for="vac-s-ant-mot" style="font-size:12px">Motivo del anticipo (obligatorio)</label><textarea id="vac-s-ant-mot"></textarea></div>` : ''}
        <div class="vac-msg" id="vac-s-msg" role="alert"></div>
        <div class="vac-acc"><button type="button" class="vac-b" id="vac-s-cancelar">Cancelar</button><button type="button" class="vac-b vac-prim" id="vac-s-enviar">Enviar solicitud</button></div>
      </div></div>`;
    const relSel = () => ($('vac-s-rel') ? $('vac-s-rel').value : vig[0].relacion_id);
    const rel = () => vig.find(r => r.relacion_id === relSel());
    const msg = (t, x) => { const e = $('vac-s-msg'); if (e) { e.className = 'vac-msg' + (t ? ' ' + t : ''); e.innerHTML = x || ''; } };
    const contar = () => {
      const n = caja.querySelectorAll('#vac-s-dias input:checked').length, disp = rel().disponible_tras_solicitudes;
      const r = $('vac-s-cuenta'); if (r) r.innerHTML = `<b>${dd(n)}</b> elegidos · tiene ${dd(disp)} disponibles${n > disp ? ` · <span class="vac-pill vac-mal">le faltan ${n - Math.max(disp, 0)}</span>` : ''}`;
      if ($('vac-s-ant')) $('vac-s-ant').style.display = n > disp ? 'block' : 'none';
      if (esCoord() && n > disp) msg('err', 'Pide menos días o habla con Nómina: solo Nómina puede autorizar días por adelantado (anticipo).'); else msg('', '');
    };
    $('vac-s-cancelar').addEventListener('click', () => { caja.innerHTML = ''; });
    let turno = 0, ultimo = '';
    const proponer = async () => {
      const ini = $('vac-s-ini').value, fin = $('vac-s-fin').value || ini;
      const d = $('vac-s-dias');
      if (!ini) return;
      if (fin < ini) { ultimo = ''; d.innerHTML = '<div class="vac-msg err">La fecha «Hasta» no puede ser antes de «Desde».</div>'; $('vac-s-resto').style.display = 'none'; return; }
      if (ini + fin === ultimo) return;   // mismas fechas: no se pierden los días que ya desmarcó
      ultimo = ini + fin;
      const t = ++turno;
      try {
        const dias = await rpc('vac_proponer_dias', { p_persona: personaId, p_inicio: ini, p_fin: fin });
        if (t !== turno) return;
        d.innerHTML = `<p class="vac-sub" style="margin:8px 0 0">Marcamos sus días de trabajo (sin sus días de descanso). Si alguno es día festivo, desmárcalo.</p>
          <div class="vac-dias">${dias.map(x => `<label class="vac-dia${x.laborable ? '' : ' vac-desc'}"><input type="checkbox" value="${esc(x.fecha)}" ${x.laborable ? 'checked' : ''}>${esc(DIA[dow(x.fecha)])} ${esc(fc(x.fecha))}</label>`).join('')}</div>
          <div class="vac-linea" id="vac-s-cuenta"></div>`;
        d.querySelectorAll('input').forEach(i => i.addEventListener('change', contar));
        $('vac-s-resto').style.display = 'block'; contar();
      } catch (e) { if (t === turno) { ultimo = ''; d.innerHTML = `<div class="vac-msg err">${esc(textoError(e))}</div>`; } }
    };
    $('vac-s-ini').addEventListener('change', () => {
      const ini = $('vac-s-ini').value, fin = $('vac-s-fin');
      if (ini && (!fin.value || fin.value < ini)) fin.value = ini;   // «Hasta» arranca en la fecha de inicio
      proponer();
    });
    $('vac-s-fin').addEventListener('change', proponer);
    if ($('vac-s-rel')) $('vac-s-rel').addEventListener('change', contar);
    $('vac-s-enviar').addEventListener('click', async ev => {
      const dias = [...caja.querySelectorAll('#vac-s-dias input:checked')].map(i => i.value);
      if (!dias.length) return msg('err', 'Elige al menos un día.');
      const ant = $('vac-s-ant-ok') && $('vac-s-ant-ok').checked;
      ev.target.disabled = true;
      try {
        await rpc('vac_solicitar', { p_relacion: relSel(), p_dias: dias, p_nota: $('vac-s-nota').value.trim() || null,
                                     p_anticipo: !!ant, p_motivo_anticipo: ant ? $('vac-s-ant-mot').value.trim() : null });
        caja.innerHTML = '';
        await alTerminar();
        mensajeGlobal('ok', esCoord() ? `Listo, la solicitud de ${dd(dias.length)} quedó enviada. Nómina la revisará para autorizarla.`
          : `Solicitud registrada (${dd(dias.length)}). Ya aparece en «Vacaciones › Por autorizar».`);
      } catch (e) { ev.target.disabled = false; msg('err', esc(textoError(e))); }
    });
  }

  // ---------------------------------------------------------------------------------------------------------
  // Ficha › Vacaciones
  // ---------------------------------------------------------------------------------------------------------
  let fichaPersona = null;
  async function alAbrirDetalle(p) {
    fichaPersona = p;
    const raiz = $('vacf-raiz'); if (!raiz) return;
    if (!esAN()) { raiz.innerHTML = ''; return; }
    raiz.innerHTML = '<div class="vac"><p class="vac-sub">Cargando vacaciones…</p></div>';
    await pintarFicha();
  }
  async function pintarFicha() {
    const raiz = $('vacf-raiz'); const p = fichaPersona; if (!raiz || !p) return;
    let rels, lista, eventos;
    try {
      [rels, lista, eventos] = await Promise.all([
        rpc('vac_saldo_persona', { p_persona: p.id }),
        rpc('vac_lista', { p_persona: p.id }),
        sb.from('vac_eventos').select('accion,actor_email,rol,detalle,creado_en,solicitud_id').eq('personal_id', p.id).order('creado_en', { ascending: false }).limit(60)
          .then(r => { if (r.error) throw r.error; return r.data; })]);
    } catch (e) { raiz.innerHTML = `<div class="vac"><div class="vac-msg err">No se pudieron cargar las vacaciones: ${esc(textoError(e))}</div></div>`; return; }
    if (fichaPersona !== p) return;
    let h = `<div class="vac" id="vacf"><h3>Vacaciones</h3><div class="vac-msg" id="vacf-msg" role="status"></div>`;
    if (!rels.length) h += `<div class="vac-msg info">Esta persona aún no tiene relación laboral: registra su ingreso en <a href="#" onclick="cambiarSeccionDetalle('laboral');return false;">Relación laboral</a>.</div>`;
    const vigentes = rels.filter(x => x.estado_relacion === 'vigente'), anteriores = rels.filter(x => x.estado_relacion !== 'vigente');
    vigentes.forEach(x => { h += `<div class="vac-rel" data-vac-rel="${esc(x.relacion_id)}">${saldoHtml(x, true)}${saldoInicialHtml(x)}</div>`; });
    if (rels.some(r => r.puede_solicitar && r.estado_relacion === 'vigente')) h += `<div class="vac-acc" style="margin-top:12px"><button type="button" class="vac-b vac-prim" id="vacf-solicitar">Solicitar vacaciones</button></div>`;
    if (anteriores.length) h += `<details class="vac-det vac-ant"><summary>Relaciones laborales anteriores (${anteriores.length})</summary>${anteriores.map(x => `<div class="vac-rel" data-vac-rel="${esc(x.relacion_id)}">${saldoHtml(x, true)}${saldoInicialHtml(x)}</div>`).join('')}</details>`;
    h += `<div id="vacf-sol"></div><h4>Solicitudes</h4>`;
    h += lista.length ? lista.map(s => tarjeta(s)).join('') : '<p class="vac-sub">Sin solicitudes.</p>';
    h += `<details class="vac-det"${eventos.length ? '' : ' open'}><summary>Historial (${eventos.length})</summary>${eventos.length ? `<ul class="vac-hist">${eventos.map(e => `<li><b>${esc(ACCION[e.accion] || e.accion)}</b> · ${esc(fh(e.creado_en))} · ${esc(e.actor_email || '—')}${e.rol ? ' (' + esc(ROL[e.rol] || e.rol) + ')' : ''}${detalleEvento(e)}</li>`).join('')}</ul>` : '<p class="vac-sub">Sin movimientos.</p>'}</details></div>`;
    raiz.innerHTML = h;
    mensajeGlobal = (t, x) => { const e = $('vacf-msg'); if (e) { e.className = 'vac-msg ' + t; e.innerHTML = esc(x); e.scrollIntoView({ block: 'nearest' }); } };
    const recargar = async () => { await pintarFicha(); actualizarPendientes(); };
    engancharAcciones(raiz, lista, recargar);
    const bs = $('vacf-solicitar'); if (bs) bs.addEventListener('click', () => { formularioSolicitud($('vacf-sol'), p.id, rels, recargar); $('vacf-sol').scrollIntoView({ block: 'nearest' }); });
    raiz.querySelectorAll('[data-vac-si]').forEach(b => b.addEventListener('click', () => formSaldoInicial(rels.find(r => r.relacion_id === b.dataset.vacSi), recargar)));
  }
  function detalleEvento(e) {
    const d = e.detalle || {};
    if (e.accion === 'saldo_inicial' && d.despues) return ` · ${d.antes ? `${d.antes.dias} → ` : ''}${d.despues.dias} día(s) al ${esc(f(d.despues.fecha_corte))}: ${esc(d.despues.motivo)}`;
    if (e.accion === 'anticipo') return ` · ${d.dias_anticipo} día(s): ${esc(d.motivo || '')}`;
    if (['rechazar', 'cancelar'].includes(e.accion) && d.motivo) return ` · ${esc(d.motivo)}`;
    if (d.fechas && d.fechas.length) return ` · ${d.fechas.map(fc).join(', ')}`;
    if (e.accion === 'conflicto') return ` · ${(d.conflictos || []).map(c => esc(fc(c.fecha) + ' ' + c.codigo)).join(', ')}`;
    if (e.accion === 'solicitar' && d.dias) return ` · ${d.dias} día(s)`;
    return '';
  }
  function formSaldoInicial(x, recargar) {
    const caja = document.querySelector(`[data-vac-si-caja="${x.relacion_id}"]`); if (!caja) return;
    const si = x.saldo_inicial || {};
    caja.innerHTML = `<div class="vac-caja"><p class="vac-linea" style="margin-top:0">Escribe cuántos días de vacaciones <b>tenía pendientes</b> a una fecha (por ejemplo, los que traía de tu control anterior). Los aniversarios que cumpla después de esa fecha se suman solos.</p>
      <div class="vac-fila"><div><label for="vac-si-fecha">Fecha de corte</label><input type="date" id="vac-si-fecha" value="${esc(si.fecha_corte || '')}"></div>
      <div><label for="vac-si-dias">Días</label><input type="number" min="0" max="1000" step="1" inputmode="numeric" id="vac-si-dias" value="${si.dias != null ? esc(si.dias) : ''}"></div></div>
      <label for="vac-si-motivo" style="font-size:12px">Motivo (obligatorio)</label><textarea id="vac-si-motivo"></textarea>
      <div class="vac-msg" id="vac-si-msg" role="alert"></div>
      <div class="vac-acc"><button type="button" class="vac-b" id="vac-si-x">Cancelar</button><button type="button" class="vac-b vac-prim" id="vac-si-ok">Guardar saldo inicial</button></div></div>`;
    $('vac-si-x').addEventListener('click', () => { caja.innerHTML = ''; });
    $('vac-si-ok').addEventListener('click', async ev => {
      const m = (t, s) => { const e = $('vac-si-msg'); e.className = 'vac-msg ' + t; e.textContent = s; };
      const dias = $('vac-si-dias').value;
      if (!$('vac-si-fecha').value) return m('err', 'Indica la fecha de corte.');
      if (dias === '' || !/^\d+$/.test(dias)) return m('err', 'Los días deben ser un número entero.');
      if (!$('vac-si-motivo').value.trim()) return m('err', 'Escribe el motivo.');
      ev.target.disabled = true;
      try {
        await rpc('vac_capturar_saldo_inicial', { p_relacion: x.relacion_id, p_fecha_corte: $('vac-si-fecha').value, p_dias: +dias, p_motivo: $('vac-si-motivo').value.trim() });
        await recargar(); mensajeGlobal('ok', 'Saldo inicial guardado. Su saldo ya incluye esos días.');
      } catch (e) { ev.target.disabled = false; m('err', textoError(e)); }
    });
  }

  // ---------------------------------------------------------------------------------------------------------
  // Menú › Vacaciones (Administrador y Nómina)
  // ---------------------------------------------------------------------------------------------------------
  const V = { lista: [], vista: 'por_autorizar', empresa: '', q: '' };
  const hoyIso = () => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Mexico_City' })); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const VISTAS = {
    por_autorizar: ['Por autorizar', s => s.estado === 'solicitada'],
    proximas: ['Próximas', s => s.estado === 'autorizada' && s.fecha_fin >= hoyIso()],
    avisos: ['Avisos', s => !!tieneAviso(s)],
    historial: ['Historial', () => true]
  };
  async function cargarVista() {
    const raiz = $('vac-raiz'); if (!raiz) return;
    if (!esAN()) { raiz.innerHTML = ''; return; }
    if (!raiz.innerHTML.trim()) raiz.innerHTML = '<div class="card vac"><h2>Vacaciones</h2><p class="vac-sub">Cargando…</p></div>';
    try { V.lista = await rpc('vac_lista', {}); }
    catch (e) { raiz.innerHTML = `<div class="card vac"><h2>Vacaciones</h2><div class="vac-msg err">No se pudieron cargar las vacaciones: ${esc(textoError(e))}</div></div>`; return; }
    pintarVista();
  }
  function pintarVista(msgPrevio) {
    const raiz = $('vac-raiz');
    const emps = [...new Map(V.lista.map(s => [s.empresa_id, s.empresa])).entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    const norm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const base = V.lista.filter(s => (!V.empresa || s.empresa_id === V.empresa) && (!V.q || norm(s.persona + ' ' + (s.empleado_id || '')).includes(norm(V.q))));
    const cuenta = k => base.filter(VISTAS[k][1]).length;
    let filas = base.filter(VISTAS[V.vista][1]);
    if (V.vista === 'por_autorizar' || V.vista === 'proximas') filas = filas.slice().sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio));
    raiz.innerHTML = `<div class="card vac"><h2>Vacaciones</h2>
      <p class="vac-sub">Aquí llegan las solicitudes de vacaciones de todas tus empresas. Al autorizar, los días se descuentan del saldo y se marcan como vacaciones (V) en la hoja de asistencia. Todo queda en el historial de cada persona.</p>
      <div class="vac-msg" id="vac-msg" role="status"></div>
      <div class="vac-filtros"><select id="vac-f-emp" aria-label="Empresa"><option value="">Todas las empresas</option>${emps.map(([id, n]) => `<option value="${esc(id)}" ${id === V.empresa ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <input type="search" id="vac-f-q" placeholder="Buscar persona o ID" value="${esc(V.q)}" aria-label="Buscar"></div>
      <div class="vac-subtabs" role="tablist">${Object.entries(VISTAS).map(([k, [t]]) => `<button type="button" role="tab" data-vac-vista="${k}" class="${k === V.vista ? 'activo' : ''}">${esc(t)}<span>${cuenta(k)}</span></button>`).join('')}</div>
      <div id="vac-lista">${filas.length ? filas.map(s => tarjeta(s, { persona: true })).join('') : `<p class="vac-sub">${V.vista === 'por_autorizar' ? 'No hay solicitudes por autorizar.' : V.vista === 'avisos' ? 'Sin avisos pendientes.' : 'Sin solicitudes.'}</p>`}</div></div>`;
    mensajeGlobal = (t, x) => { const e = $('vac-msg'); if (e) { e.className = 'vac-msg ' + t; e.textContent = x; e.scrollIntoView({ block: 'nearest' }); } };
    if (msgPrevio) mensajeGlobal(msgPrevio[0], msgPrevio[1]);
    raiz.querySelectorAll('[data-vac-vista]').forEach(b => b.addEventListener('click', () => { V.vista = b.dataset.vacVista; pintarVista(); }));
    $('vac-f-emp').addEventListener('change', e => { V.empresa = e.target.value; pintarVista(); });
    let tq = null; $('vac-f-q').addEventListener('input', e => { clearTimeout(tq); tq = setTimeout(() => { V.q = e.target.value; pintarVista(); const q = $('vac-f-q'); q.focus(); try { q.setSelectionRange(q.value.length, q.value.length); } catch (x) { /* */ } }, 250); });
    engancharAcciones(raiz, filas, async () => { await cargarVista(); });
  }

  // ---------------------------------------------------------------------------------------------------------
  // Mi equipo › Vacaciones (Coordinador)
  // ---------------------------------------------------------------------------------------------------------
  async function abrirEquipo(personaId, nombre) {
    let caja = $('vac-equipo-caja');
    if (!caja) { caja = document.createElement('div'); caja.id = 'vac-equipo-caja'; caja.className = 'card vac'; const cont = $('equipo-contenido'); cont.parentElement.appendChild(caja); }
    caja.dataset.persona = personaId;
    caja.innerHTML = `<h2>Vacaciones · ${esc(nombre)}</h2><p class="vac-sub">Cargando…</p>`;
    caja.scrollIntoView({ behavior: 'smooth', block: 'start' });
    let rels, lista;
    try { [rels, lista] = await Promise.all([rpc('vac_saldo_persona', { p_persona: personaId }), rpc('vac_lista', { p_persona: personaId })]); }
    catch (e) { caja.innerHTML = `<h2>Vacaciones · ${esc(nombre)}</h2><div class="vac-msg err">${esc(textoError(e))}</div>`; return; }
    if (caja.dataset.persona !== personaId) return;
    caja.innerHTML = `<div class="vac-card-cab"><h2 style="margin:0">Vacaciones · ${esc(nombre)}</h2><button type="button" class="vac-b" id="vac-eq-cerrar">Cerrar</button></div>
      <div class="vac-msg" id="vac-eq-msg" role="status"></div>
      ${rels.filter(x => x.estado_relacion === 'vigente').map(x => `<div class="vac-rel">${saldoHtml(x, false)}</div>`).join('') || '<p class="vac-sub">Sin relación laboral vigente.</p>'}
      ${rels.some(r => r.puede_solicitar && r.estado_relacion === 'vigente') ? `<div class="vac-acc"><button type="button" class="vac-b vac-prim" id="vac-eq-solicitar">Solicitar vacaciones</button></div>` : ''}
      <div id="vac-eq-sol"></div>
      <h4>Solicitudes</h4>${lista.length ? lista.map(s => tarjeta(s)).join('') : '<p class="vac-sub">Sin solicitudes.</p>'}`;
    mensajeGlobal = (t, x) => { const e = $('vac-eq-msg'); if (e) { e.className = 'vac-msg ' + t; e.textContent = x; } };
    const recargar = () => abrirEquipo(personaId, nombre);
    $('vac-eq-cerrar').addEventListener('click', () => { caja.remove(); });
    const b = $('vac-eq-solicitar'); if (b) b.addEventListener('click', () => formularioSolicitud($('vac-eq-sol'), personaId, rels, recargar));
    engancharAcciones(caja, lista, recargar);
  }
  const cont = $('equipo-contenido');
  if (cont) cont.addEventListener('click', e => {
    const b = e.target.closest('[data-vac-persona]'); if (!b || !esCoord()) return;
    abrirEquipo(b.dataset.vacPersona, b.dataset.vacNombre || '');
  });

  // Al entrar a «Vacaciones» se vuelve a consultar.
  const cambiarOriginal = window.cambiarPestana;
  if (typeof cambiarOriginal === 'function') {
    window.cambiarPestana = function (tab) {
      cambiarOriginal.apply(this, arguments);
      if (tab === 'vacaciones') cargarVista(); else actualizarPendientes();
    };
  }
  // Número de solicitudes por autorizar junto a la pestaña «Vacaciones» (Administrador y Nómina).
  async function actualizarPendientes() {
    const bts = document.querySelectorAll('nav.tabs button[data-tab="vacaciones"]');
    if (!bts.length) return;
    let n = 0;
    if (esAN() && typeof sb !== 'undefined') {
      try { const r = await sb.from('vac_solicitudes').select('id', { count: 'exact' }).eq('estado', 'solicitada').limit(1); if (!r.error) n = r.count || 0; } catch (e) { /* sin número */ }
    }
    bts.forEach(b => {
      let el = b.querySelector('.vac-badge');
      if (!el) { el = document.createElement('span'); el.className = 'vac-badge'; b.appendChild(el); }
      el.textContent = n > 99 ? '99+' : String(n); el.hidden = !n;
      el.setAttribute('aria-label', n ? `${n} por autorizar` : '');
      b.title = n ? `${n} solicitud${n === 1 ? '' : 'es'} de vacaciones por autorizar` : '';
    });
  }
  const cargarVistaOriginal = cargarVista;
  cargarVista = async function () { await cargarVistaOriginal(); actualizarPendientes(); };
  setTimeout(actualizarPendientes, 2500); setInterval(actualizarPendientes, 60000);
  window.BH_vacaciones = { alAbrirDetalle, recargarVista: cargarVista, recargarFicha: pintarFicha, actualizarPendientes };
  // La ficha pudo abrirse antes de que este archivo terminara de cargar.
  if (typeof detalleActual !== 'undefined' && detalleActual && $('vacf-raiz') && !$('vacf-raiz').innerHTML.trim()) alAbrirDetalle(detalleActual);
})();
