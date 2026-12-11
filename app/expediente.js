// =====================================================================
// BeeHuman · B3 · Expediente documental (9-dic-2026)
// - Ficha › «09 Expediente» (Administrador y Nómina): documentos por categoría
//   con su estado, subir («Elegir archivo» o «Tomar foto»), nueva versión, ver,
//   descargar, verificar, fechas y firma, historial y anular (solo Administrador).
// - Configuración › «Documentos del expediente» (solo Administrador): tipos,
//   regla por empresa, plantilla sugerida y uso de almacenamiento.
// Toda regla vive en la base (doc_*) y en la Edge Function «archivos»:
//   preparar → el navegador sube DIRECTO al bucket con un destino de un solo uso
//   → confirmar (la función lee el objeto y calcula tamaño y SHA-256).
// El archivo nunca pasa por la función ni por la base. Los enlaces de ver y
// descargar duran 60 s y cada uso queda en el historial del documento.
// Usa del archivo principal: sb, rolActual, empresas, escapeHtml, detalleActual.
// Requiere la migración 20261203000000 (interruptor EXPEDIENTE_ACTIVO).
// =====================================================================
(function () {
  'use strict';
  const MAX_BYTES = 10 * 1024 * 1024;
  const MIMES = ['application/pdf', 'image/jpeg', 'image/png'];
  const LADO_FOTO = 2000;           // A2: las fotos de la cámara se reducen a ~2000 px (JPG)
  const CATEGORIAS = [
    ['identificacion', 'Identificación'], ['domicilio', 'Domicilio'], ['fiscal', 'Fiscal'],
    ['seguridad_social', 'Seguridad social'], ['relacion_laboral', 'Relación laboral'],
    ['resguardo', 'Resguardos'], ['otro', 'Otros']
  ];
  const CAT_TXT = Object.fromEntries(CATEGORIAS);
  const ESTADO_TXT = {
    entregado: ['Entregado', 'exp-ok'], por_vencer: ['Por vencer', 'exp-aviso'], vencido: ['Vencido', 'exp-mal'],
    falta: ['Falta', 'exp-mal'], sin_cargar: ['Sin cargar', 'exp-gris'], subida_incompleta: ['Subida incompleta', 'exp-aviso'],
    no_disponible: ['Archivo no disponible', 'exp-mal'], modificado: ['Archivo alterado', 'exp-mal'], anulado: ['Anulado', 'exp-gris'],
    no_aplica: ['No aplica', 'exp-gris']
  };
  const ARCHIVO_TXT = { pendiente_confirmar: 'Subida sin confirmar', disponible: 'Disponible', no_disponible: 'No disponible',
                        modificado: 'Alterado fuera de BeeHuman', rechazado: 'Rechazado' };
  const EVENTO_TXT = { crear: 'Documento registrado', preparar_subida: 'Inicio de subida', confirmar: 'Archivo confirmado',
                       nueva_version: 'Nueva versión', rechazar_subida: 'Subida rechazada', abrir: 'Consulta', descargar: 'Descarga',
                       datos: 'Cambio de datos', firma: 'Cambio de firma', anular: 'Anulación', verificar: 'Verificación',
                       estado_archivo: 'Cambio de estado del archivo' };
  const REGLA_TXT = { obligatorio: 'Obligatorio', opcional: 'Opcional', no_aplica: 'No aplica' };

  const css = `
#panel-catalogos>#card-documentos{grid-column:1/-1}
#exp-raiz .exp-cab{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start;margin-bottom:6px}
#exp-raiz h3{margin:0}
.exp-resumen{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 12px}
.exp-resumen span{font-size:12px;padding:4px 10px;border-radius:999px;background:#F3F5FA;color:#334155;font-weight:600}
.exp-resumen span.exp-r-mal{background:#FDECEA;color:#B42318}.exp-resumen span.exp-r-aviso{background:#FFF4D6;color:#8A5A00}
.exp-resumen span.exp-r-ok{background:#E8F4E5;color:#1F6B33}
.exp-msg{margin:10px 0;padding:9px 12px;border-radius:9px;font-size:13px;display:none;overflow-wrap:anywhere}
.exp-msg.ok{display:block;background:#E8F4E5;color:#1F6B33}.exp-msg.err{display:block;background:#FDECEA;color:#B42318}
.exp-msg.info{display:block;background:#EAF0FC;color:#22489E}
.exp-rel{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 12px;font-size:13px}
.exp-rel select{max-width:100%}
.exp-cat{margin:14px 0 4px;font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:#5B6680;font-weight:700}
.exp-tipo{border:1px solid var(--v21-borde,#E5E9F1);border-radius:12px;padding:10px 12px;margin:0 0 8px;background:#fff}
.exp-tipo-cab{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center}
.exp-tipo-nom b{font-size:14px}.exp-tipo-nom small{display:block;color:#64748b;font-size:12px;margin-top:2px}
.exp-pill{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap}
.exp-ok{background:#E8F4E5;color:#1F6B33}.exp-aviso{background:#FFF4D6;color:#8A5A00}.exp-mal{background:#FDECEA;color:#B42318}
.exp-gris{background:#F1F2F4;color:#4B5563}
.exp-doc{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;border-top:1px dashed #E5E9F1;margin-top:8px;padding-top:8px;font-size:13px}
.exp-doc-info{min-width:0;overflow-wrap:anywhere}.exp-doc-info small{display:block;color:#64748b;font-size:12px}
.exp-doc-alerta{color:#B42318;font-size:12px;display:block;margin-top:2px}
.exp-bot{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.exp-bot button,.exp-caja button.exp-sec,.exp-config button.exp-sec{background:#fff;color:var(--v21-navy,#16264A);border:1px solid var(--v21-borde,#E5E9F1);border-radius:9px;padding:6px 11px;font:600 12.5px Inter,sans-serif;cursor:pointer;margin:0}
.exp-bot button.exp-prim,.exp-caja button.exp-prim{background:var(--v21-navy,#16264A);color:#fff;border-color:var(--v21-navy,#16264A)}
.exp-bot button.exp-peligro,.exp-caja button.exp-peligro,.exp-config button.exp-peligro{color:#B42318;border-color:#F2C6C0}
.exp-bot button:disabled,.exp-caja button:disabled{opacity:.55;cursor:default}
.exp-mas{position:relative}.exp-mas>summary{list-style:none;cursor:pointer;border:1px solid var(--v21-borde,#E5E9F1);border-radius:9px;padding:6px 11px;font:600 12.5px Inter,sans-serif;color:var(--v21-navy,#16264A);background:#fff}
.exp-mas>summary::-webkit-details-marker{display:none}
.exp-mas[open]>div{position:absolute;right:0;top:calc(100% + 4px);z-index:30;background:#fff;border:1px solid var(--v21-borde,#E5E9F1);border-radius:10px;box-shadow:0 10px 30px rgba(15,23,42,.15);padding:6px;display:flex;flex-direction:column;gap:4px;min-width:170px}
.exp-mas[open]>div button{text-align:left;border:0!important;width:100%}
.exp-caja{border:1px solid #C9D4EC;border-radius:12px;padding:12px 14px;margin:10px 0;background:#F8FAFE}
.exp-caja h4{margin:0 0 6px;font-size:14px}
.exp-fila{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin:8px 0}
.exp-fila label{display:block;font-size:12px;color:#5B6680;margin:0 0 4px;font-weight:600}
.exp-fila input,.exp-fila select,.exp-fila textarea{width:100%;box-sizing:border-box}
.exp-archivos{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}
.exp-archivos label.exp-elegir{display:inline-flex;align-items:center;gap:6px;border:1px dashed #9FB0D6;border-radius:10px;padding:9px 12px;cursor:pointer;font-size:13px;font-weight:600;color:#22489E;background:#fff}
.exp-archivos input[type=file]{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.exp-elegido{font-size:13px;margin:4px 0;overflow-wrap:anywhere}
.exp-acc{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:10px}
.exp-hist{list-style:none;margin:6px 0 0;padding:0;font-size:13px}
.exp-hist li{padding:6px 0;border-bottom:1px solid #EEF0F4;overflow-wrap:anywhere}.exp-hist small{color:#64748b}
.exp-nota{font-size:12px;color:#5B6680}
.exp-config table{width:100%;border-collapse:collapse;font-size:13px}
.exp-config th{text-align:left;font-size:12px;color:#45506A;background:#F3F5FA;padding:8px;border-bottom:1px solid var(--v21-borde,#E5E9F1)}
.exp-config td{padding:8px;border-bottom:1px solid #EDF0F6;vertical-align:top}
.exp-config tr.exp-inactivo td{color:#6B7280;background:#FAFAFB}
.exp-config .exp-acc-top{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0}
.exp-config .exp-uso{font-size:13px;margin:6px 0 10px;color:#334155}
.exp-config .exp-checks{display:flex;gap:14px;flex-wrap:wrap;margin:8px 0;font-size:13px}
.exp-config .exp-checks label{display:flex;align-items:center;gap:6px;font-weight:500;margin:0}
.exp-config .exp-checks input{width:auto}
@media(max-width:700px){
  #panel-catalogos>#card-documentos{grid-column:auto}
  .exp-doc{flex-direction:column;align-items:stretch}
  .exp-bot{justify-content:flex-start}
  .exp-mas{position:static}.exp-mas[open]{flex-basis:100%}
  .exp-mas[open]>div{position:static;box-shadow:none;margin-top:6px;min-width:0}
  .exp-config table thead{display:none}
  .exp-config table,.exp-config tbody,.exp-config tr,.exp-config td{display:block;width:100%;box-sizing:border-box}
  .exp-config tr{border:1px solid var(--v21-borde,#E5E9F1);border-radius:12px;margin:0 0 10px;padding:6px 4px;background:#fff}
  .exp-config td{border:0;padding:4px 8px}
  .exp-config td[data-l]::before{content:attr(data-l);display:block;font-size:11px;color:#6B7280;font-weight:600}
}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  // ---------------------------------------------------------------- utilidades
  const $ = id => document.getElementById(id);
  const esc = v => (typeof escapeHtml === 'function' ? escapeHtml(v == null ? '' : String(v))
    : String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const rol = () => (typeof rolActual !== 'undefined' ? rolActual : null);
  const esAdmin = () => rol() === 'administrador';
  const puedeVer = () => ['administrador', 'nomina'].includes(rol());
  const aMx = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  function fechaHora(t) {
    if (!t) return '';
    try { return new Date(t).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return String(t).slice(0, 16).replace('T', ' '); }
  }
  const tamTxt = n => !n ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
  const empNom = id => ((typeof empresas !== 'undefined' ? empresas : []).find(e => String(e.id) === String(id)) || {}).nombre || 'Empresa';
  // Mensajes de la base: «BeeHuman: …» → texto para la persona.
  const textoError = e => {
    const m = String((e && (e.message || e.error)) || e || '').replace(/^BeeHuman:\s*/, '').trim();
    if (!m || /failed to fetch|network/i.test(m)) return 'No hay conexión. Revisa tu internet e intenta de nuevo.';
    return m;
  };
  async function archivos(cuerpo) {
    const { data, error } = await sb.functions.invoke('archivos', { body: cuerpo });
    if (!error) return { data };
    let texto = 'No se pudo completar la operación. Intenta de nuevo.', status = 0, body = null;
    try { status = error.context && error.context.status; body = await error.context.json(); if (body && body.error) texto = body.error; } catch (e) { /* sin cuerpo */ }
    if (/failed to fetch|network/i.test(String(error.message || '')) && !status) texto = 'No hay conexión. Revisa tu internet e intenta de nuevo.';
    return { error: texto, status, body };
  }

  // ================================================================ FICHA › 09 EXPEDIENTE
  let S = { p: null, d: null, reglas: [], obligatorioTipo: {}, relSel: null, verNoAplica: false, caja: null };

  // Los avisos se muestran donde está la persona: dentro del formulario abierto o junto al documento
  // de la última acción (no arriba del expediente), y se desplazan a la vista.
  function msg(tipo, texto) {
    const enCaja = S.caja ? document.querySelector('#exp-raiz .exp-caja [data-exp-cmsg]') : null;
    const m = enCaja || $('exp-msg'); if (!m) return;
    if (!enCaja && S.foco) { const f = document.getElementById('exp-t-' + S.foco); if (f && !f.contains(m)) f.insertBefore(m, f.querySelector('[data-exp-caja-de]')); }
    document.querySelectorAll('#exp-raiz .exp-msg').forEach(x => { if (x !== m) { x.className = 'exp-msg'; x.innerHTML = ''; } });
    m.className = 'exp-msg ' + (texto ? tipo : ''); m.innerHTML = texto ? esc(texto) : '';
    if (texto) setTimeout(() => m.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 30);
  }

  async function alAbrirDetalle(p) {
    const raiz = $('exp-raiz'); if (!raiz || !p) return;
    if (!puedeVer()) { raiz.innerHTML = ''; return; }
    S = { p, d: null, reglas: [], obligatorioTipo: {}, relSel: null, verNoAplica: false, caja: null, foco: null };
    raiz.innerHTML = '<p class="hint">Cargando expediente…</p>';
    await cargar();
  }

  async function cargar(mantenerMsg) {
    const raiz = $('exp-raiz'); if (!raiz || !S.p) return;
    const id = S.p.id;
    const [x, tipos, reglas] = await Promise.all([
      sb.rpc('doc_expediente', { p_personal_id: id }),
      sb.from('doc_tipos').select('id, obligatorio'),
      sb.from('doc_tipos_empresa').select('tipo_id, empresa_id, regla')
    ]);
    if (!S.p || S.p.id !== id) return;   // se abrió otra ficha mientras cargaba
    if (x.error) { raiz.innerHTML = `<div class="exp-msg err" style="display:block">No se pudo cargar el expediente: ${esc(textoError(x.error))}</div>`; return; }
    S.d = x.data || { tipos: [], documentos: [], relaciones: [] };
    S.obligatorioTipo = Object.fromEntries(((tipos && tipos.data) || []).map(t => [t.id, !!t.obligatorio]));
    S.reglas = (reglas && reglas.data) || [];
    const rels = S.d.relaciones || [];
    if (!S.relSel || !rels.some(r => r.id === S.relSel)) {
      const vig = rels.filter(r => r.estado === 'vigente');
      S.relSel = ((vig.find(r => String(r.empresa_id) === String(S.d.empresa_actual_id)) || vig[0] || rels[0]) || {}).id || null;
    }
    pintar(mantenerMsg);
  }

  // Regla efectiva de un tipo en una empresa: la de la empresa o, si no tiene, la del cliente.
  function regla(tipo, empresaId) {
    if (!empresaId || String(empresaId) === String(S.d.empresa_actual_id)) return tipo.regla;
    const r = S.reglas.find(x => x.tipo_id === tipo.id && String(x.empresa_id) === String(empresaId));
    if (r) return r.regla;
    return S.obligatorioTipo[tipo.id] ? 'obligatorio' : 'opcional';
  }

  // Renglones que se muestran: cada tipo con sus documentos en el contexto (persona o relación elegida).
  function renglones() {
    const d = S.d, rel = (d.relaciones || []).find(r => r.id === S.relSel) || null;
    const out = [];
    for (const t of d.tipos || []) {
      let docs, empresaCtx, contexto;
      if (t.ambito === 'relacion') {
        docs = (d.documentos || []).filter(x => x.tipo_id === t.id && rel && x.relacion_laboral_id === rel.id);
        empresaCtx = rel ? rel.empresa_id : null; contexto = rel ? 'relacion' : 'sin_relacion';
      } else {
        docs = (d.documentos || []).filter(x => x.tipo_id === t.id && !x.relacion_laboral_id);
        empresaCtx = d.empresa_actual_id; contexto = 'persona';
      }
      const activos = docs.filter(x => x.estado !== 'anulado'), anulados = docs.filter(x => x.estado === 'anulado');
      const rg = regla(t, empresaCtx);
      // Documentos de baja: solo en relaciones terminadas (o si ya hay alguno). En una relación terminada solo se admiten esos.
      if (t.ambito === 'relacion') {
        if (contexto === 'sin_relacion') { if (!docs.length) continue; }
        else if (rel.estado === 'baja' && !t.de_baja && !docs.length) continue;
        else if (rel.estado !== 'baja' && t.de_baja && !docs.length) continue;
      }
      const admite = t.ambito === 'persona' || (rel && (rel.estado !== 'baja' || t.de_baja));
      let estado;
      // B4 (R7): el tipo toma el MEJOR estado de sus documentos activos (cumplido si alguno está vigente),
      // igual que doc_pendientes; un opcional sin archivo no es «Falta» sino «Sin cargar».
      if (activos.length) estado = mejorEstado(activos.map(x => x.estado_entrega));
      else if (rg === 'no_aplica') estado = 'no_aplica';
      else estado = rg === 'obligatorio' ? 'falta' : 'sin_cargar';
      if (estado === 'falta' && rg !== 'obligatorio') estado = 'sin_cargar';
      if (rg === 'no_aplica') estado = 'no_aplica';   // como en doc_pendientes: «no aplica» no cuenta aunque haya archivos (se ven con «Mostrar»)
      out.push({ t, rg, activos, anulados, estado, admite, rel });
    }
    return out;
  }
  // Mismo orden que doc_pendientes (B4): del mejor al peor.
  const ORDEN_MEJOR = ['entregado', 'por_vencer', 'vencido', 'modificado', 'no_disponible', 'subida_incompleta', 'falta', 'sin_cargar', 'anulado'];
  const mejorEstado = lista => lista.slice().sort((a, b) => ORDEN_MEJOR.indexOf(a) - ORDEN_MEJOR.indexOf(b))[0];

  function pintar(mantenerMsg) {
    const raiz = $('exp-raiz'); if (!raiz || !S.d) return;
    const msgPrevio = mantenerMsg && $('exp-msg') ? { c: $('exp-msg').className, h: $('exp-msg').innerHTML } : null;
    const d = S.d, rels = d.relaciones || [];
    if (!(d.tipos || []).length) {
      raiz.innerHTML = `<div class="exp-cab"><div><h3>Expediente</h3><p class="hint" style="margin:4px 0 0">Documentos de la persona, con su estado, versiones e historial.</p></div></div>
        <div class="exp-msg" id="exp-msg"></div>
        <div class="exp-caja" id="exp-sin-tipos"><h4>Aún no hay tipos de documento configurados</h4>
        ${esAdmin() ? `<p class="exp-nota">Carga la plantilla sugerida (INE, CURP, comprobante de domicilio, constancia fiscal, NSS, contrato, resguardos…) y después ajústala en Configuración › Documentos del expediente.</p>
          <div class="exp-acc" style="justify-content:flex-start"><button type="button" class="exp-prim" id="exp-cargar-plantilla">Cargar plantilla sugerida</button></div>`
          : '<p class="exp-nota">Pide al Administrador que configure los tipos de documento en Configuración › Documentos del expediente.</p>'}</div>`;
      const b = $('exp-cargar-plantilla');
      if (b) b.addEventListener('click', async () => {
        b.disabled = true;
        const r = await sb.rpc('doc_plantilla_cargar');
        if (r.error) { b.disabled = false; return msg('err', textoError(r.error)); }
        await cargar(); msg('ok', `Se cargaron ${r.data} tipos de documento sugeridos.`);
      });
      return;
    }
    const filas = renglones();
    const visibles = filas.filter(f => S.verNoAplica || f.estado !== 'no_aplica');
    const ocultos = filas.length - visibles.length;
    const cuenta = e => filas.filter(f => f.estado === e).length;
    const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
    // Mismos conteos que doc_pendientes: una subida incompleta de un obligatorio cuenta como faltante.
    const faltan = filas.filter(f => f.estado === 'falta' || (f.estado === 'subida_incompleta' && f.rg === 'obligatorio')).length;
    const conAlerta = filas.filter(f => ['modificado', 'no_disponible'].includes(f.estado)).length;
    const relSel = rels.find(r => r.id === S.relSel);
    const relTxt = r => `${r.empresa || empNom(r.empresa_id)} · ${r.estado === 'baja' ? 'Baja' + (r.fecha_baja ? ' ' + aMx(r.fecha_baja) : '') : 'Vigente'}${r.fecha_ingreso ? ' · ingreso ' + aMx(r.fecha_ingreso) : ''}`;
    const hayRelacionales = (d.tipos || []).some(t => t.ambito === 'relacion');
    let html = `<div class="exp-cab"><div><h3>Expediente</h3><p class="hint" style="margin:4px 0 0">Documentos de la persona, con su estado, versiones e historial. Formatos: PDF, JPG o PNG de hasta 10 MB.</p></div></div>
      <div class="exp-resumen" id="exp-resumen">
        <span class="exp-r-ok" data-exp-cuenta="entregado">${pl(cuenta('entregado') + cuenta('por_vencer'), 'entregado', 'entregados')}</span>
        <span class="${faltan ? 'exp-r-mal' : ''}" data-exp-cuenta="falta">${faltan} ${faltan === 1 ? 'obligatorio falta' : 'obligatorios faltan'}</span>
        <span class="${cuenta('vencido') ? 'exp-r-mal' : ''}" data-exp-cuenta="vencido">${pl(cuenta('vencido'), 'vencido', 'vencidos')}</span>
        <span class="${cuenta('por_vencer') ? 'exp-r-aviso' : ''}" data-exp-cuenta="por_vencer">${cuenta('por_vencer')} por vencer</span>
        ${conAlerta ? `<span class="exp-r-mal" data-exp-cuenta="alerta">${conAlerta} con alerta</span>` : ''}
      </div>
      <div class="exp-msg" id="exp-msg"></div>`;
    if (hayRelacionales) {
      if (rels.length > 1) {
        html += `<div class="exp-rel"><label for="exp-rel-sel"><b>Relación laboral:</b></label><select id="exp-rel-sel">${rels.map(r =>
          `<option value="${esc(r.id)}"${r.id === S.relSel ? ' selected' : ''}>${esc(relTxt(r))}</option>`).join('')}</select>
          <span class="exp-nota">Contrato, alta IMSS, resguardos y baja se guardan por relación laboral.</span></div>`;
      } else if (relSel) {
        html += `<div class="exp-rel exp-nota">Relación laboral: <b>${esc(relTxt(relSel))}</b>. Contrato, alta IMSS, resguardos y baja se guardan en ella.</div>`;
      } else {
        html += `<div class="exp-msg info" style="display:block">Esta persona aún no tiene relación laboral: registra su ingreso en <a href="#" onclick="cambiarSeccionDetalle('laboral');return false;">Relación laboral</a> para cargar contrato, alta IMSS y resguardos.</div>`;
      }
      if (relSel && relSel.estado === 'baja') html += `<div class="exp-msg info" style="display:block">Esta relación laboral terminó: solo admite documentos de baja (renuncia, finiquito…). Lo que ya se cargó se conserva y se puede consultar.</div>`;
    }
    for (const [cat, catTxt] of CATEGORIAS) {
      const fs = visibles.filter(f => f.t.categoria === cat);
      if (!fs.length) continue;
      html += `<div class="exp-cat">${esc(catTxt)}</div>` + fs.map(htmlRenglon).join('');
    }
    if (ocultos) html += `<p class="exp-nota"><a href="#" id="exp-ver-noaplica">${S.verNoAplica ? 'Ocultar' : 'Mostrar'} ${ocultos} ${ocultos === 1 ? 'tipo que no aplica' : 'tipos que no aplican'} en esta empresa</a></p>`;
    if (!visibles.length) html += '<p class="exp-nota">No hay documentos que apliquen aquí.</p>';
    raiz.innerHTML = html;
    // El aviso general se coloca junto al documento de la última acción.
    const filaFoco = S.foco ? document.getElementById('exp-t-' + S.foco) : null;
    if (filaFoco) filaFoco.insertBefore($('exp-msg'), filaFoco.querySelector('[data-exp-caja-de]'));
    if (msgPrevio) { const m = $('exp-msg'); m.className = msgPrevio.c; m.innerHTML = msgPrevio.h; }
    const sel = $('exp-rel-sel'); if (sel) sel.addEventListener('change', () => { S.relSel = sel.value; S.caja = null; S.foco = null; pintar(); });
    const vn = $('exp-ver-noaplica'); if (vn) vn.addEventListener('click', e => { e.preventDefault(); S.verNoAplica = !S.verNoAplica; pintar(); });
    raiz.querySelectorAll('[data-exp-acc]').forEach(b => b.addEventListener('click', () => {
      const det = b.closest('details'); if (det) det.removeAttribute('open');
      accion(b.dataset.expAcc, b.dataset.tipo, b.dataset.doc, b.dataset.ver);
    }));
    if (S.caja) abrirCaja(S.caja.tipo, S.caja.doc, S.caja.modo, true);
  }

  function htmlRenglon(f) {
    const t = f.t, [et, cls] = ESTADO_TXT[f.estado] || [f.estado, 'exp-gris'];
    const det = [REGLA_TXT[f.rg] || f.rg, t.requiere_vigencia ? 'con vencimiento' : '', t.requiere_firma ? 'requiere firma' : ''].filter(Boolean).join(' · ');
    const docs = f.activos.map(x => htmlDoc(t, x, f.admite)).join('');
    // «Agregar otro» solo si ya hay uno con archivo (p. ej. un segundo resguardo); si el que existe no tiene archivo, se sube ahí.
    const sinArchivo = f.activos.some(x => !x.version_vigente_id);
    const subir = f.admite && !sinArchivo;
    return `<div class="exp-tipo" data-exp-tipo="${esc(t.clave)}" id="exp-t-${esc(t.id)}">
      <div class="exp-tipo-cab"><div class="exp-tipo-nom"><b>${esc(t.nombre)}</b><small>${esc(det)}</small></div>
        <div class="exp-bot"><span class="exp-pill ${cls}" data-exp-estado="${esc(f.estado)}">${esc(et)}</span>
        ${subir ? `<button type="button" class="${f.activos.length ? '' : 'exp-prim'}" data-exp-acc="nuevo" data-tipo="${esc(t.id)}">${f.activos.length ? 'Agregar otro' : 'Subir'}</button>` : ''}</div></div>
      ${docs}
      ${f.anulados.length ? `<div class="exp-nota" style="margin-top:6px">${f.anulados.length} ${f.anulados.length === 1 ? 'documento anulado' : 'documentos anulados'}: ${f.anulados.map(x =>
        `<a href="#" data-exp-acc="historial" data-tipo="${esc(t.id)}" data-doc="${esc(x.id)}" onclick="return false">ver</a>`).join(', ')}</div>` : ''}
      <div data-exp-caja-de="${esc(t.id)}"></div>
    </div>`;
  }

  function htmlDoc(t, x, admite) {
    const v = (x.versiones || []).find(y => y.id === x.version_vigente_id) || null;
    const [et, cls] = ESTADO_TXT[x.estado_entrega] || [x.estado_entrega, 'exp-gris'];
    const partes = [];
    if (v) partes.push(`v${v.numero} · ${esc(v.nombre)} · ${tamTxt(v.tamano)}`);
    else partes.push('Sin archivo');
    if (x.fecha_vencimiento) partes.push(`vence ${aMx(x.fecha_vencimiento)}`);
    if (t.requiere_firma) partes.push(x.firma_estado === 'firmado' ? `firmado${x.firma_fecha ? ' ' + aMx(x.firma_fecha) : ''}` : 'firma pendiente');
    const sub = v ? `Subido por ${esc(v.creado_por || '—')} · ${esc(fechaHora(v.confirmado_en || v.creado_en))}` : '';
    let alerta = '';
    if (x.estado_entrega === 'modificado') alerta = 'El archivo guardado ya no coincide con el que se subió. Sube una nueva versión.';
    else if (x.estado_entrega === 'no_disponible') alerta = 'El archivo ya no está en el almacenamiento. Sube una nueva versión.';
    else if (x.estado_entrega === 'subida_incompleta') alerta = 'Hay una subida sin terminar. Vuelve a subir el archivo.';
    // Ver y descargar solo con el archivo íntegro (la base lo exige): uno alterado o faltante se reemplaza con una versión nueva.
    const conArchivo = v && v.estado_archivo === 'disponible';
    const varias = (x.versiones || []).length > 1;
    return `<div class="exp-doc" data-exp-doc="${esc(x.id)}">
      <div class="exp-doc-info"><span class="exp-pill ${cls}">${esc(et)}</span> ${partes.join(' · ')}${sub ? `<small>${sub}</small>` : ''}${x.notas ? `<small>Nota: ${esc(x.notas)}</small>` : ''}${alerta ? `<span class="exp-doc-alerta">${esc(alerta)}</span>` : ''}</div>
      <div class="exp-bot">
        ${conArchivo ? `<button type="button" data-exp-acc="ver" data-doc="${esc(x.id)}" data-ver="${esc(v.id)}">Ver</button>
        <button type="button" data-exp-acc="descargar" data-doc="${esc(x.id)}" data-ver="${esc(v.id)}">Descargar</button>` : ''}
        ${admite ? `<button type="button" class="${v ? '' : 'exp-prim'}" data-exp-acc="version" data-tipo="${esc(t.id)}" data-doc="${esc(x.id)}">${v ? 'Nueva versión' : 'Subir archivo'}</button>` : ''}
        <details class="exp-mas"><summary>Más</summary><div>
          ${admite ? `<button type="button" data-exp-acc="datos" data-tipo="${esc(t.id)}" data-doc="${esc(x.id)}">Fechas${t.requiere_firma ? ', firma' : ''} y notas</button>` : ''}
          ${v && ['disponible', 'modificado', 'no_disponible'].includes(v.estado_archivo) ? `<button type="button" data-exp-acc="verificar" data-doc="${esc(x.id)}" data-ver="${esc(v.id)}">Verificar archivo</button>` : ''}
          <button type="button" data-exp-acc="historial" data-tipo="${esc(t.id)}" data-doc="${esc(x.id)}">Historial${varias ? ' y versiones' : ''}</button>
          ${esAdmin() ? `<button type="button" class="exp-peligro" data-exp-acc="anular" data-tipo="${esc(t.id)}" data-doc="${esc(x.id)}">Anular</button>` : ''}
        </div></details>
      </div></div>`;
  }

  const tipoPorId = id => (S.d.tipos || []).find(t => t.id === id);
  const docPorId = id => (S.d.documentos || []).find(x => x.id === id);

  async function accion(acc, tipoId, docId, verId) {
    const d0 = docId ? docPorId(docId) : null;
    S.foco = tipoId || (d0 && d0.tipo_id) || null;
    if (acc === 'ver' || acc === 'descargar') return obtenerEnlace(acc, verId);
    if (acc === 'verificar') return verificar(verId);
    const doc = docId ? docPorId(docId) : null;
    abrirCaja(tipoId || (doc && doc.tipo_id), docId || null, acc);
  }

  function cerrarCaja() {
    S.caja = null;
    document.querySelectorAll('#exp-raiz [data-exp-caja-de]').forEach(c => { c.innerHTML = ''; });
  }

  function abrirCaja(tipoId, docId, modo, restaurando) {
    const t = tipoPorId(tipoId); if (!t) return;
    const doc = docId ? docPorId(docId) : null;
    document.querySelectorAll('#exp-raiz [data-exp-caja-de]').forEach(c => { c.innerHTML = ''; });
    const cont = document.querySelector(`#exp-raiz [data-exp-caja-de="${CSS.escape(t.id)}"]`); if (!cont) return;
    S.caja = { tipo: tipoId, doc: docId, modo };
    if (!restaurando) msg('', '');
    if (modo === 'nuevo' || modo === 'version') cont.innerHTML = cajaSubir(t, doc, modo);
    else if (modo === 'datos') cont.innerHTML = cajaDatos(t, doc);
    else if (modo === 'anular') cont.innerHTML = cajaAnular(t, doc);
    else if (modo === 'historial') { cont.innerHTML = '<div class="exp-caja"><p class="hint">Cargando historial…</p></div>'; pintarHistorial(t, doc, cont); return; }
    const cancelar = cont.querySelector('[data-exp-cancelar]'); if (cancelar) cancelar.addEventListener('click', cerrarCaja);
    if (modo === 'nuevo' || modo === 'version') prepararSubir(cont, t, doc, modo);
    if (modo === 'datos') prepararDatos(cont, t, doc);
    if (modo === 'anular') prepararAnular(cont, t, doc);
    if (!restaurando) setTimeout(() => cont.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 30);
  }

  // ---------------------------------------------------------------- subir (documento nuevo o nueva versión)
  function cajaSubir(t, doc, modo) {
    const nuevo = modo === 'nuevo';
    return `<div class="exp-caja" id="exp-caja-subir"><h4>${nuevo ? 'Subir' : 'Nueva versión de'} · ${esc(t.nombre)}</h4>
      ${nuevo ? `<div class="exp-fila">
        <div><label for="exp-f-emision">Fecha de emisión (opcional)</label><input type="date" id="exp-f-emision"></div>
        <div><label for="exp-f-venc">Fecha de vencimiento${t.requiere_vigencia ? '' : ' (opcional)'}</label><input type="date" id="exp-f-venc"${t.requiere_vigencia ? ' required' : ''}></div>
        <div><label for="exp-f-notas">Nota (opcional)</label><input type="text" id="exp-f-notas" maxlength="500"></div></div>`
        : `<p class="exp-nota">La versión anterior se conserva en el historial. Si cambió la vigencia, actualízala después en «Fechas y notas».</p>`}
      <div class="exp-archivos">
        <label class="exp-elegir" for="exp-f-archivo">📄 Elegir archivo<input type="file" id="exp-f-archivo" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"></label>
        <label class="exp-elegir" for="exp-f-camara">📷 Tomar foto<input type="file" id="exp-f-camara" accept="image/*" capture="environment"></label>
      </div>
      <p class="exp-elegido" id="exp-elegido">PDF, JPG o PNG de hasta 10 MB. Las fotos de la cámara se reducen para que suban rápido y sigan legibles.</p>
      <div class="exp-msg" data-exp-cmsg role="alert"></div>
      <div class="exp-acc"><button type="button" class="exp-sec" data-exp-cancelar>Cancelar</button><button type="button" class="exp-prim" id="exp-f-subir" disabled>Subir</button></div>
    </div>`;
  }

  function prepararSubir(cont, t, doc, modo) {
    let elegido = null;   // { blob, nombre, mime, origen, optimizada }
    const info = cont.querySelector('#exp-elegido'), btn = cont.querySelector('#exp-f-subir');
    const alElegir = async (input, origen) => {
      const f = input.files && input.files[0]; input.value = '';
      elegido = null; btn.disabled = true; msg('', '');
      if (!f) return;
      try {
        elegido = await prepararArchivo(f, origen);
        info.textContent = `${elegido.nombre} · ${tamTxt(elegido.blob.size)}${elegido.optimizada ? ' (foto optimizada)' : ''}`;
        btn.disabled = false;
      } catch (e) { info.textContent = ''; msg('err', e.message || String(e)); }
    };
    cont.querySelector('#exp-f-archivo').addEventListener('change', e => alElegir(e.target, 'archivo'));
    cont.querySelector('#exp-f-camara').addEventListener('change', e => alElegir(e.target, 'camara'));
    btn.addEventListener('click', async () => {
      if (!elegido) return;
      msg('', '');
      let docId = doc && doc.id;
      if (modo === 'nuevo') {
        const venc = cont.querySelector('#exp-f-venc').value, emi = cont.querySelector('#exp-f-emision').value;
        if (t.requiere_vigencia && !venc) return msg('err', 'Este documento requiere la fecha de vencimiento.');
        if (emi && venc && venc < emi) return msg('err', 'El vencimiento no puede ser anterior a la emisión.');
      }
      btn.disabled = true; btn.textContent = 'Subiendo…';
      cont.querySelectorAll('input,button').forEach(x => { x.disabled = true; });
      const fallar = texto => { msg('err', texto); cont.querySelectorAll('input,button').forEach(x => { x.disabled = false; }); btn.textContent = 'Subir'; };
      if (modo === 'nuevo') {
        const r = await sb.rpc('doc_crear', {
          p_personal_id: S.p.id, p_tipo_id: t.id, p_relacion_id: t.ambito === 'relacion' ? S.relSel : null,
          p_fecha_emision: cont.querySelector('#exp-f-emision').value || null,
          p_fecha_vencimiento: cont.querySelector('#exp-f-venc').value || null,
          p_notas: cont.querySelector('#exp-f-notas').value.trim() || null
        });
        if (r.error) return fallar(textoError(r.error));
        docId = r.data;
      }
      const res = await subirArchivo(docId, elegido);
      S.caja = null;
      await cargar();
      if (res.ok) msg('ok', `${t.nombre}: archivo guardado (versión ${res.numero}).`);
      else msg('err', res.error + (modo === 'nuevo' ? ' El documento quedó registrado sin archivo: usa «Subir archivo» para intentarlo de nuevo.' : ''));
    });
  }

  // Valida tipo y tamaño; las fotos de la cámara se reducen a JPG (A2).
  async function prepararArchivo(f, origen) {
    let mime = String(f.type || '').toLowerCase();
    if (!mime) { const ext = (f.name.split('.').pop() || '').toLowerCase(); mime = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' }[ext] || ''; }
    if (origen === 'camara' && /^image\//.test(mime)) {
      const blob = await reducirFoto(f);
      if (blob) {
        if (blob.size > MAX_BYTES) throw new Error('La foto sigue pesando más de 10 MB. Toma la foto de nuevo o elige un PDF.');
        return { blob, nombre: (f.name || 'foto').replace(/\.[^.]+$/, '') + '.jpg', mime: 'image/jpeg', origen: 'camara', optimizada: true };
      }
      if (!['image/jpeg', 'image/png'].includes(mime)) throw new Error('No se pudo leer la foto en este navegador. Elige un archivo JPG, PNG o PDF.');
      if (f.size > MAX_BYTES) throw new Error('El archivo pesa más de 10 MB.');
      return { blob: new Blob([await f.arrayBuffer()], { type: mime }), nombre: f.name || 'foto', mime, origen: 'camara', optimizada: false };
    }
    if (!MIMES.includes(mime)) throw new Error('Formato no permitido. Solo PDF, JPG o PNG.');
    if (f.size < 1) throw new Error('El archivo está vacío.');
    if (f.size > MAX_BYTES) throw new Error('El archivo pesa más de 10 MB. Redúcelo o escanéalo con menor resolución.');
    // Se lee a memoria al elegirlo: algunos celulares invalidan el archivo elegido si la pantalla se repinta.
    return { blob: new Blob([await f.arrayBuffer()], { type: mime }), nombre: f.name || 'archivo', mime, origen: 'archivo', optimizada: false };
  }

  async function reducirFoto(f) {
    try {
      const url = URL.createObjectURL(f);
      const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = url; });
      URL.revokeObjectURL(url);
      const k = Math.min(1, LADO_FOTO / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      return await new Promise(ok => c.toBlob(b => ok(b), 'image/jpeg', 0.85));
    } catch (e) { return null; }
  }

  // preparar → subida directa al bucket (destino de un solo uso) → confirmar.
  async function subirArchivo(documentoId, el) {
    const p = await archivos({ accion: 'preparar', documento_id: documentoId, nombre: el.nombre, mime: el.mime, tamano: el.blob.size,
                               origen: el.origen, optimizada: el.optimizada });
    if (p.error) return { error: p.error };
    // storage-js ignora contentType si recibe un Blob: el Blob debe llevar su tipo.
    const cuerpo = el.blob.type === el.mime ? el.blob : new Blob([el.blob], { type: el.mime });
    const s = await sb.storage.from(p.data.bucket || 'expedientes').uploadToSignedUrl(p.data.ruta, p.data.token, cuerpo, { contentType: el.mime });
    // Se confirma aunque la subida haya fallado: así la versión no queda pendiente (la base la rechaza con su motivo).
    const c = await archivos({ accion: 'confirmar', version_id: p.data.version_id });
    if (c.data && c.data.ok) return { ok: true, numero: p.data.numero };
    if (c.status === 422 || (c.body && c.body.ok === false)) {
      const motivo = (c.body && c.body.motivo) || 'el archivo no pasó la revisión';
      return { error: `El archivo no se guardó: ${motivo}.` };
    }
    if (s && s.error && !c.data) return { error: 'No se pudo subir el archivo. Revisa tu conexión e intenta de nuevo.' };
    return { error: c.error || 'No se pudo confirmar el archivo. Intenta de nuevo.' };
  }

  // ---------------------------------------------------------------- ver / descargar / verificar
  async function obtenerEnlace(acc, verId) {
    // La ventana se abre antes de esperar a la red: así el navegador no la bloquea.
    const ventana = acc === 'ver' ? window.open('', '_blank') : null;
    if (ventana) { try { ventana.document.title = 'BeeHuman · Abriendo documento…'; ventana.document.body.innerHTML = '<p style="font:14px sans-serif;padding:20px">Abriendo documento…</p>'; } catch (e) { /* otro origen */ } }
    const r = await archivos({ accion: acc === 'ver' ? 'abrir' : 'descargar', version_id: verId });
    if (r.error || !r.data || !r.data.url) { if (ventana) ventana.close(); return msg('err', r.error || 'No se pudo obtener el archivo.'); }
    if (ventana) { ventana.location.href = r.data.url; msg('info', 'El documento se abrió en otra pestaña. El enlace vence en 60 segundos.'); }
    else if (acc === 'ver') { location.assign(r.data.url); }
    else {
      const a = document.createElement('a'); a.href = r.data.url; a.download = r.data.nombre || 'documento'; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      msg('info', 'Descarga iniciada. Queda registrada en el historial del documento.');
    }
  }

  async function verificar(verId) {
    msg('info', 'Verificando el archivo…');
    const r = await archivos({ accion: 'verificar', version_id: verId });
    if (r.error) return msg('err', r.error);
    const e = r.data && r.data.estado_archivo;
    await cargar(true);
    if (e === 'disponible') msg('ok', 'El archivo está íntegro: coincide con el que se subió.');
    else if (e === 'modificado') msg('err', 'Alerta: el archivo guardado ya no coincide con el que se subió. Sube una nueva versión y avisa al Administrador.');
    else if (e === 'no_disponible') msg('err', 'Alerta: el archivo ya no está en el almacenamiento. Sube una nueva versión.');
    else msg('info', 'Verificación terminada.');
  }

  // ---------------------------------------------------------------- fechas, firma y notas
  function cajaDatos(t, x) {
    return `<div class="exp-caja" id="exp-caja-datos"><h4>Fechas${t.requiere_firma ? ', firma' : ''} y notas · ${esc(t.nombre)}</h4>
      <div class="exp-fila">
        <div><label for="exp-d-emision">Fecha de emisión</label><input type="date" id="exp-d-emision" value="${esc(x.fecha_emision || '')}"></div>
        <div><label for="exp-d-venc">Fecha de vencimiento${t.requiere_vigencia ? '' : ' (opcional)'}</label><input type="date" id="exp-d-venc" value="${esc(x.fecha_vencimiento || '')}"></div>
        ${t.requiere_firma ? `<div><label for="exp-d-firma">Firma</label><select id="exp-d-firma"><option value="pendiente"${x.firma_estado !== 'firmado' ? ' selected' : ''}>Pendiente de firma</option><option value="firmado"${x.firma_estado === 'firmado' ? ' selected' : ''}>Firmado</option></select></div>
        <div id="exp-d-ffirma-c"${x.firma_estado === 'firmado' ? '' : ' hidden'}><label for="exp-d-ffirma">Fecha de firma</label><input type="date" id="exp-d-ffirma" value="${esc(x.firma_fecha || '')}"></div>` : ''}
      </div>
      <div class="exp-fila"><div><label for="exp-d-notas">Nota</label><input type="text" id="exp-d-notas" maxlength="500" value="${esc(x.notas || '')}"></div></div>
      <p class="exp-nota">Cada cambio queda en el historial del documento con tu usuario y la fecha.</p>
      <div class="exp-msg" data-exp-cmsg role="alert"></div>
      <div class="exp-acc"><button type="button" class="exp-sec" data-exp-cancelar>Cancelar</button><button type="button" class="exp-prim" id="exp-d-guardar">Guardar</button></div></div>`;
  }
  function prepararDatos(cont, t, x) {
    const sel = cont.querySelector('#exp-d-firma');
    if (sel) sel.addEventListener('change', () => { cont.querySelector('#exp-d-ffirma-c').hidden = sel.value !== 'firmado'; });
    cont.querySelector('#exp-d-guardar').addEventListener('click', async () => {
      msg('', '');
      const datos = {}, emi = cont.querySelector('#exp-d-emision').value || null, venc = cont.querySelector('#exp-d-venc').value || null;
      const notas = cont.querySelector('#exp-d-notas').value.trim() || null;
      if (t.requiere_vigencia && !venc) return msg('err', 'Este documento requiere la fecha de vencimiento.');
      if (emi && venc && venc < emi) return msg('err', 'El vencimiento no puede ser anterior a la emisión.');
      if (emi !== (x.fecha_emision || null)) datos.fecha_emision = emi;
      if (venc !== (x.fecha_vencimiento || null)) datos.fecha_vencimiento = venc;
      if (notas !== (x.notas || null)) datos.notas = notas;
      if (sel) {
        const fe = sel.value, ff = fe === 'firmado' ? (cont.querySelector('#exp-d-ffirma').value || null) : null;
        if (fe === 'firmado' && !ff) return msg('err', 'Escribe la fecha de firma.');
        if (fe !== x.firma_estado) datos.firma_estado = fe;
        if (ff !== (x.firma_fecha || null)) datos.firma_fecha = ff;
      }
      if (!Object.keys(datos).length) { cerrarCaja(); return msg('info', 'Sin cambios.'); }
      const b = cont.querySelector('#exp-d-guardar'); b.disabled = true;
      const r = await sb.rpc('doc_actualizar', { p_documento_id: x.id, p_datos: datos });
      if (r.error) { b.disabled = false; return msg('err', textoError(r.error)); }
      S.caja = null; await cargar(); msg('ok', `${t.nombre}: datos actualizados.`);
    });
  }

  // ---------------------------------------------------------------- anular (solo Administrador)
  function cajaAnular(t, x) {
    return `<div class="exp-caja" id="exp-caja-anular"><h4>Anular · ${esc(t.nombre)}</h4>
      <p class="exp-nota">El documento deja de contar en el expediente. No se borra nada: sus versiones, archivos e historial se conservan y se pueden consultar.</p>
      <div class="exp-fila"><div><label for="exp-a-motivo">Motivo (obligatorio)</label><textarea id="exp-a-motivo" maxlength="500" rows="2"></textarea></div></div>
      <div class="exp-msg" data-exp-cmsg role="alert"></div>
      <div class="exp-acc"><button type="button" class="exp-sec" data-exp-cancelar>Cancelar</button><button type="button" class="exp-peligro" id="exp-a-si">Anular documento</button></div></div>`;
  }
  function prepararAnular(cont, t, x) {
    cont.querySelector('#exp-a-si').addEventListener('click', async () => {
      msg('', '');
      const motivo = cont.querySelector('#exp-a-motivo').value.trim();
      if (motivo.length < 3) return msg('err', 'Escribe el motivo de la anulación.');
      const b = cont.querySelector('#exp-a-si'); b.disabled = true;
      const r = await sb.rpc('doc_anular', { p_documento_id: x.id, p_motivo: motivo });
      if (r.error) { b.disabled = false; return msg('err', textoError(r.error)); }
      S.caja = null; await cargar(); msg('ok', `${t.nombre}: documento anulado. Se conserva en el historial.`);
    });
  }

  // ---------------------------------------------------------------- historial y versiones
  function resumenEvento(e) {
    const d = e.detalle || {};
    if (e.accion === 'preparar_subida' || e.accion === 'confirmar' || e.accion === 'nueva_version') return d.numero ? `versión ${d.numero}` : '';
    if (e.accion === 'rechazar_subida') return d.motivo || '';
    if (e.accion === 'anular') return d.motivo ? `Motivo: ${d.motivo}` : '';
    if (e.accion === 'estado_archivo' || e.accion === 'verificar') return d.despues ? `${ARCHIVO_TXT[d.antes] || d.antes || ''} → ${ARCHIVO_TXT[d.despues] || d.despues}` : (d.estado ? ARCHIVO_TXT[d.estado] || d.estado : '');
    if (e.accion === 'datos' || e.accion === 'firma') {
      const a = d.antes || {}, b = d.despues || {}, et = { fecha_emision: 'Emisión', fecha_vencimiento: 'Vencimiento', firma_estado: 'Firma', firma_fecha: 'Fecha de firma', notas: 'Nota' };
      const val = (k, v) => v == null || v === '' ? '(vacío)' : /fecha/.test(k) ? aMx(v) : k === 'firma_estado' ? ({ pendiente: 'pendiente', firmado: 'firmado', no_aplica: 'no aplica' }[v] || v) : v;
      return Object.keys(et).filter(k => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)).map(k => `${et[k]}: ${val(k, a[k])} → ${val(k, b[k])}`).join('; ');
    }
    return '';
  }
  async function pintarHistorial(t, x, cont) {
    const r = await sb.from('documento_eventos').select('accion, actor_email, detalle, en, version_id').eq('documento_id', x.id).order('en', { ascending: false }).limit(200);
    if (!S.caja || S.caja.doc !== x.id) return;
    const versiones = x.versiones || [];
    const filasV = versiones.map(v => {
      const consultable = v.estado_archivo === 'disponible';
      return `<li data-exp-version="${esc(v.numero)}"><b>Versión ${esc(v.numero)}</b>${v.id === x.version_vigente_id ? ' <span class="exp-pill exp-ok">vigente</span>' : ''} · ${esc(v.nombre)} · ${tamTxt(v.tamano)}${v.optimizada ? ' · foto optimizada' : ''}
        <br><small>${esc(ARCHIVO_TXT[v.estado_archivo] || v.estado_archivo)}${v.rechazo_motivo ? ': ' + esc(v.rechazo_motivo) : ''} · ${esc(v.creado_por || '—')} · ${esc(fechaHora(v.confirmado_en || v.creado_en))}</small>
        ${consultable ? `<div class="exp-bot" style="margin-top:4px"><button type="button" data-exp-hacc="ver" data-ver="${esc(v.id)}">Ver</button><button type="button" data-exp-hacc="descargar" data-ver="${esc(v.id)}">Descargar</button></div>` : ''}</li>`;
    }).join('');
    const eventos = r.error ? null : (r.data || []);
    cont.innerHTML = `<div class="exp-caja" id="exp-caja-historial"><h4>Historial · ${esc(t.nombre)}${x.estado === 'anulado' ? ' (anulado)' : ''}</h4>
      ${x.estado === 'anulado' ? `<p class="exp-nota">Anulado el ${esc(fechaHora(x.anulado_en))}. Motivo: ${esc(x.anulado_motivo || '')}</p>` : ''}
      <b style="font-size:13px">Versiones</b>${filasV ? `<ul class="exp-hist" id="exp-h-versiones">${filasV}</ul>` : '<p class="exp-nota">Sin archivos.</p>'}
      <b style="font-size:13px;display:block;margin-top:10px">Movimientos</b>
      ${eventos === null ? '<p class="exp-nota">No se pudo cargar el historial.</p>' : eventos.length ? `<ul class="exp-hist" id="exp-h-eventos">${eventos.map(e =>
        `<li data-exp-evento="${esc(e.accion)}"><b>${esc(EVENTO_TXT[e.accion] || e.accion)}</b> · ${esc(fechaHora(e.en))} · ${esc(e.actor_email || 'Sistema')}${resumenEvento(e) ? `<br><small>${esc(resumenEvento(e))}</small>` : ''}</li>`).join('')}</ul>` : '<p class="exp-nota">Sin movimientos.</p>'}
      <div class="exp-acc"><button type="button" class="exp-sec" data-exp-cancelar>Cerrar</button></div></div>`;
    cont.querySelector('[data-exp-cancelar]').addEventListener('click', cerrarCaja);
    cont.querySelectorAll('[data-exp-hacc]').forEach(b => b.addEventListener('click', () => obtenerEnlace(b.dataset.expHacc, b.dataset.ver)));
  }

  // ================================================================ CONFIGURACIÓN › DOCUMENTOS
  let C = { tipos: [], reglas: [], uso: null, conDocs: new Set(), form: null, empresasDe: null, cargado: false };
  function cmsg(tipo, texto) {
    const enForm = document.querySelector('#exp-c-form [data-exp-c-cmsg]');
    const m = enForm || $('exp-c-msg'); if (!m) return;
    document.querySelectorAll('#exp-config-raiz .exp-msg').forEach(x => { if (x !== m) { x.className = 'exp-msg'; x.textContent = ''; } });
    m.className = 'exp-msg ' + (texto ? tipo : ''); m.textContent = texto || '';
    if (texto) setTimeout(() => m.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 30);
  }

  async function cargarConfig() {
    const raiz = $('exp-config-raiz'); if (!raiz) return;
    if (!esAdmin()) { raiz.innerHTML = ''; return; }
    const [t, r, u, d] = await Promise.all([
      sb.from('doc_tipos').select('*').order('orden').order('nombre'),
      sb.from('doc_tipos_empresa').select('tipo_id, empresa_id, regla'),
      sb.rpc('doc_uso_almacenamiento'),
      sb.from('documentos').select('tipo_id')
    ]);
    if (t.error) { raiz.innerHTML = `<div class="exp-msg err" style="display:block">No se pudo cargar la configuración: ${esc(textoError(t.error))}</div>`; return; }
    C.tipos = t.data || []; C.reglas = r.data || []; C.uso = u.error ? null : u.data;
    C.conDocs = new Set(((d && d.data) || []).map(x => x.tipo_id));
    C.cargado = true;
    pintarConfig();
  }

  function pintarConfig() {
    const raiz = $('exp-config-raiz'); if (!raiz) return;
    const uso = C.uso;
    const usoTxt = uso ? `Almacenamiento usado: <b>${tamTxt(uso.uso_bytes) || '0 KB'}</b> en ${uso.archivos} ${uso.archivos === 1 ? 'archivo' : 'archivos'}${uso.limite_bytes ? ` de ${tamTxt(uso.limite_bytes)} (${uso.porcentaje}%)` : ''}.` : '';
    const porEmpresa = id => C.reglas.filter(x => x.tipo_id === id).length;
    raiz.innerHTML = `<div class="exp-config">
      <p class="hint">Qué documentos se piden en el expediente. La regla del cliente aplica a todas las empresas; cada empresa puede marcar un tipo como obligatorio, opcional o «no aplica». Nómina sube y consulta; solo el Administrador configura y anula.</p>
      ${usoTxt ? `<p class="exp-uso" id="exp-c-uso">${usoTxt}</p>` : ''}
      <div class="exp-msg" id="exp-c-msg"></div>
      <div class="exp-acc-top"><button type="button" class="primary" id="exp-c-nuevo" style="margin:0">Agregar tipo de documento</button>
        <button type="button" class="exp-sec" id="exp-c-plantilla">${C.tipos.length ? 'Agregar tipos sugeridos que falten' : 'Cargar plantilla sugerida'}</button></div>
      <div id="exp-c-form"></div>
      ${C.tipos.length ? `<div style="overflow:auto"><table id="exp-c-tabla"><thead><tr><th>Documento</th><th>Categoría</th><th>Se guarda</th><th>Regla del cliente</th><th>Vencimiento / firma</th><th>Estado</th><th></th></tr></thead><tbody>
      ${C.tipos.map(t => `<tr data-exp-ctipo="${esc(t.clave)}" class="${t.activo ? '' : 'exp-inactivo'}">
        <td data-l="Documento"><b>${esc(t.nombre)}</b>${t.de_baja ? '<br><small class="exp-nota">Documento de baja</small>' : ''}</td>
        <td data-l="Categoría">${esc(CAT_TXT[t.categoria] || t.categoria)}</td>
        <td data-l="Se guarda">${t.ambito === 'relacion' ? 'Por relación laboral' : 'Por persona'}</td>
        <td data-l="Regla del cliente">${t.obligatorio ? 'Obligatorio' : 'Opcional'}${porEmpresa(t.id) ? `<br><small class="exp-nota">${porEmpresa(t.id)} ${porEmpresa(t.id) === 1 ? 'empresa con regla propia' : 'empresas con regla propia'}</small>` : ''}</td>
        <td data-l="Vencimiento / firma">${[t.requiere_vigencia ? `Vence (aviso ${t.dias_aviso} días antes)` : '', t.requiere_firma ? 'Requiere firma' : ''].filter(Boolean).join('<br>') || '—'}</td>
        <td data-l="Estado">${t.activo ? 'Activo' : 'Inactivo'}</td>
        <td data-l=""><div class="exp-bot"><button type="button" data-exp-c="editar" data-id="${esc(t.id)}">Editar</button><button type="button" data-exp-c="empresas" data-id="${esc(t.id)}">Por empresa</button>
          <button type="button" class="${t.activo ? 'exp-peligro' : ''}" data-exp-c="${t.activo ? 'desactivar' : 'activar'}" data-id="${esc(t.id)}">${t.activo ? 'Desactivar' : 'Activar'}</button></div></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="exp-nota" id="exp-c-vacio">Aún no hay tipos de documento. Carga la plantilla sugerida o agrega uno.</p>'}
    </div>`;
    $('exp-c-nuevo').addEventListener('click', () => formTipo(null));
    $('exp-c-plantilla').addEventListener('click', async () => {
      const b = $('exp-c-plantilla'); b.disabled = true;
      const r = await sb.rpc('doc_plantilla_cargar');
      if (r.error) { b.disabled = false; return cmsg('err', textoError(r.error)); }
      await cargarConfig();
      cmsg(r.data ? 'ok' : 'info', r.data ? `Se agregaron ${r.data} tipos sugeridos.` : 'Ya tienes todos los tipos sugeridos.');
    });
    raiz.querySelectorAll('[data-exp-c]').forEach(b => b.addEventListener('click', () => {
      const t = C.tipos.find(x => x.id === b.dataset.id); if (!t) return;
      const a = b.dataset.expC;
      if (a === 'editar') formTipo(t);
      else if (a === 'empresas') formEmpresas(t);
      else guardarTipo(t, { activo: a === 'activar' }, a === 'activar' ? 'Tipo activado.' : 'Tipo desactivado: ya no se pide en los expedientes. Los documentos cargados se conservan.');
    }));
  }

  const claveDe = nombre => String(nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

  function formTipo(t) {
    const c = $('exp-c-form'); if (!c) return; cmsg('', '');
    const fijo = t && C.conDocs.has(t.id);
    const x = t || { nombre: '', categoria: 'otro', ambito: 'persona', obligatorio: false, requiere_vigencia: false, dias_aviso: 30, requiere_firma: false, de_baja: false, orden: 100 };
    c.innerHTML = `<div class="exp-caja" id="exp-c-caja-tipo"><h4>${t ? 'Editar' : 'Nuevo'} tipo de documento</h4>
      <div class="exp-fila">
        <div><label for="exp-c-nombre">Nombre</label><input id="exp-c-nombre" maxlength="80" value="${esc(x.nombre)}" placeholder="Ej. Licencia de manejo"></div>
        <div><label for="exp-c-cat">Categoría</label><select id="exp-c-cat">${CATEGORIAS.map(([k, v]) => `<option value="${k}"${x.categoria === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
        <div><label for="exp-c-amb">Se guarda</label><select id="exp-c-amb"${fijo ? ' disabled' : ''}><option value="persona"${x.ambito === 'persona' ? ' selected' : ''}>Por persona (INE, CURP…)</option><option value="relacion"${x.ambito === 'relacion' ? ' selected' : ''}>Por relación laboral (contrato, resguardos…)</option></select></div>
        <div><label for="exp-c-orden">Orden</label><input id="exp-c-orden" type="number" min="0" max="999" value="${esc(x.orden)}"></div>
      </div>
      ${fijo ? '<p class="exp-nota">Este tipo ya tiene documentos: su forma de guardarse no se puede cambiar.</p>' : ''}
      <div class="exp-checks">
        <label><input type="checkbox" id="exp-c-oblig"${x.obligatorio ? ' checked' : ''}> Obligatorio para el cliente</label>
        <label><input type="checkbox" id="exp-c-vig"${x.requiere_vigencia ? ' checked' : ''}> Tiene vencimiento</label>
        <label id="exp-c-dias-c"${x.requiere_vigencia ? '' : ' hidden'}>Avisar <input type="number" id="exp-c-dias" min="0" max="365" value="${esc(x.dias_aviso)}" style="width:70px"> días antes</label>
        <label><input type="checkbox" id="exp-c-firma"${x.requiere_firma ? ' checked' : ''}> Requiere firma</label>
        <label id="exp-c-baja-c"${x.ambito === 'relacion' ? '' : ' hidden'}><input type="checkbox" id="exp-c-baja"${x.de_baja ? ' checked' : ''}${fijo ? ' disabled' : ''}> Documento de baja (solo en relaciones terminadas)</label>
      </div>
      <div class="exp-msg" data-exp-c-cmsg role="alert"></div>
      <div class="exp-acc"><button type="button" class="exp-sec" id="exp-c-cancelar">Cancelar</button><button type="button" class="exp-prim" id="exp-c-guardar">Guardar</button></div></div>`;
    const amb = $('exp-c-amb'), vig = $('exp-c-vig');
    amb.addEventListener('change', () => { $('exp-c-baja-c').hidden = amb.value !== 'relacion'; if (amb.value !== 'relacion') $('exp-c-baja').checked = false; });
    vig.addEventListener('change', () => { $('exp-c-dias-c').hidden = !vig.checked; });
    $('exp-c-cancelar').addEventListener('click', () => { c.innerHTML = ''; });
    $('exp-c-guardar').addEventListener('click', () => {
      const nombre = $('exp-c-nombre').value.trim();
      if (nombre.length < 2) return cmsg('err', 'Escribe el nombre del documento.');
      const dias = parseInt($('exp-c-dias').value, 10), orden = parseInt($('exp-c-orden').value, 10);
      const datos = { nombre, categoria: $('exp-c-cat').value, obligatorio: $('exp-c-oblig').checked, requiere_vigencia: vig.checked,
                      dias_aviso: isNaN(dias) ? 30 : Math.min(365, Math.max(0, dias)), requiere_firma: $('exp-c-firma').checked,
                      orden: isNaN(orden) ? 100 : orden };
      if (!fijo) { datos.ambito = amb.value; datos.de_baja = amb.value === 'relacion' && $('exp-c-baja').checked; }
      if (!t) {
        let clave = claveDe(nombre); if (clave.length < 2) clave = 'doc_' + Date.now().toString(36);
        if (C.tipos.some(y => y.clave === clave)) clave = (clave.slice(0, 34) + '_' + Date.now().toString(36).slice(-5));
        datos.clave = clave;
      }
      guardarTipo(t, datos, t ? 'Tipo de documento actualizado.' : 'Tipo de documento agregado.');
    });
    c.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function guardarTipo(t, datos, ok) {
    const r = await sb.rpc('doc_tipo_guardar', { p_id: t ? t.id : null, p_datos: datos });
    if (r.error) {
      const m = textoError(r.error);
      return cmsg('err', /doc_tipos_nombre_uq|duplicate key/i.test(m) ? 'Ya existe un tipo de documento con ese nombre.' : m);
    }
    await cargarConfig(); cmsg('ok', ok);
  }

  function formEmpresas(t) {
    const c = $('exp-c-form'); if (!c) return; cmsg('', '');
    const lista = (typeof empresas !== 'undefined' ? empresas : []).filter(e => e.activo !== false);
    const base = t.obligatorio ? 'Obligatorio' : 'Opcional';
    const regla = e => (C.reglas.find(x => x.tipo_id === t.id && String(x.empresa_id) === String(e.id)) || {}).regla || '';
    c.innerHTML = `<div class="exp-caja" id="exp-c-caja-empresas"><h4>${esc(t.nombre)} · regla por empresa</h4>
      <p class="exp-nota">Sin regla propia, la empresa usa la del cliente (${esc(base)}).</p>
      ${lista.length ? `<div class="exp-fila">${lista.map(e => `<div><label for="exp-c-e-${esc(e.id)}">${esc(e.nombre)}</label><select id="exp-c-e-${esc(e.id)}" data-exp-emp="${esc(e.id)}" data-antes="${esc(regla(e))}">
        <option value=""${regla(e) ? '' : ' selected'}>Como el cliente (${esc(base)})</option>
        ${['obligatorio', 'opcional', 'no_aplica'].map(k => `<option value="${k}"${regla(e) === k ? ' selected' : ''}>${esc(REGLA_TXT[k])}</option>`).join('')}</select></div>`).join('')}</div>` : '<p class="exp-nota">No hay empresas activas.</p>'}
      <div class="exp-msg" data-exp-c-cmsg role="alert"></div>
      <div class="exp-acc"><button type="button" class="exp-sec" id="exp-c-cancelar">Cancelar</button><button type="button" class="exp-prim" id="exp-c-guardar-emp">Guardar</button></div></div>`;
    $('exp-c-cancelar').addEventListener('click', () => { c.innerHTML = ''; });
    $('exp-c-guardar-emp').addEventListener('click', async () => {
      const b = $('exp-c-guardar-emp'); b.disabled = true;
      const cambios = [...c.querySelectorAll('[data-exp-emp]')].filter(s => s.value !== s.dataset.antes);
      for (const s of cambios) {
        const r = await sb.rpc('doc_tipo_empresa_guardar', { p_tipo_id: t.id, p_empresa_id: s.dataset.expEmp, p_regla: s.value || null });
        if (r.error) { b.disabled = false; await cargarConfig(); return cmsg('err', textoError(r.error)); }
      }
      await cargarConfig();
      cmsg(cambios.length ? 'ok' : 'info', cambios.length ? `Reglas por empresa guardadas (${cambios.length}).` : 'Sin cambios.');
    });
    c.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // La tarjeta se carga al abrirla (Configuración › Documentos del expediente).
  function engancharConfig() {
    const card = $('card-documentos'); if (!card) return;
    const alAbrir = () => setTimeout(() => { if (card.classList.contains('cat-abierta') && esAdmin()) cargarConfig(); }, 30);
    card.addEventListener('click', e => { const h = e.target.closest('h2'); if (h && h.parentElement === card) alAbrir(); });
    const nav = document.querySelector('#panel-catalogos .catnav-item[data-catnav="documentos"]');
    if (nav) nav.addEventListener('click', alAbrir);
  }
  engancharConfig();

  window.BH_expediente = { alAbrirDetalle, recargar: () => cargar(), cargarConfig };
  // La ficha pudo abrirse antes de que este archivo terminara de cargar.
  if (typeof detalleActual !== 'undefined' && detalleActual && $('exp-raiz') && !$('exp-raiz').innerHTML.trim()) alAbrirDetalle(detalleActual);
})();
