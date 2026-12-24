// =====================================================================
// BeeHuman · Correlación de columnas (compartida por los importadores)
// Catálogo único de campos estándar + reconocimiento de encabezados.
//   · Los identificadores internos de los campos son fijos (empresa, proyecto, estructura, responsable, trabajador…).
//   · Los sinónimos generales viven aquí, en el código: son iguales para todos los clientes.
//   · Lo que aprende cada cliente (sus encabezados) llega como «reglas» desde su propia tabla
//     importacion_reglas (tipo 'columna', contexto = importador) y nunca se comparte con otro cliente.
// Precedencia por columna: elegido en pantalla › recordado del cliente › sinónimo › contenido.
// Hoy lo usa el importador de estructura; la importación masiva de personal se conectará después (no autorizado aún).
// =====================================================================
(function (raiz) {
  'use strict';
  const norm = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const numero = (v) => { if (typeof v === 'number') return v; const s = String(v ?? '').replace(/[$,\s]/g, ''); return s && !isNaN(Number(s)) ? Number(s) : null; };

  // El orden importa cuando un encabezado coincide con varios campos: gana el primero
  // («JEFE DE ÁREA» → responsable; «CLASIFICACIÓN / NOTA» → clasificación; «LOCALIDAD / CLASIFICACIÓN» → localidad; «NÚM. EMPLEADO» → número).
  const CAMPOS = [
    { id: 'numero_empleado', etiqueta: 'Número de empleado', importadores: ['estructura'], coincide: (h) => /\b(NUM|NO|NUMERO|CLAVE|ID)\b.*\b(EMPLEADO|NOMINA|TRABAJADOR|COLABORADOR|PERSONAL)\b/.test(h) || /^(NUM|NO) (EMP|NOM)/.test(h) || h === 'FICHA' || h === 'NOMINA' },
    { id: 'empresa', etiqueta: 'Empresa', importadores: ['estructura'], coincide: (h) => /^PARA R/.test(h) || /\bEMPRESA\b/.test(h) || /RAZON SOCIAL/.test(h) || /\bPATRON\b/.test(h) },
    { id: 'proyecto', etiqueta: 'Proyecto u obra', importadores: ['estructura'], coincide: (h) => /PROYECTO|\bOBRA\b|\bCLIENTE\b|\bCUENTA\b/.test(h) && !/CLAVE/.test(h) },
    { id: 'localidad', etiqueta: 'Localidad o sucursal', importadores: ['estructura'], coincide: (h) => /LOCALIDAD|SUCURSAL|\bSEDE\b|\bPLAZA\b|UBICACION|CENTRO DE TRABAJO/.test(h) },
    { id: 'clasificacion', etiqueta: 'Clasificación', importadores: ['estructura'], coincide: (h) => /CLASIFIC/.test(h) },
    { id: 'responsable', etiqueta: 'Responsable / encargado / jefe', importadores: ['estructura'], coincide: (h) => /ENCARGADO|\bJEFE\b|SUPERVISOR|COORDINADOR|RESPONSABLE|ADMINISTRADOR/.test(h) },
    { id: 'estructura', etiqueta: 'Área / estructura', importadores: ['estructura'], coincide: (h) => /ESTRUCTURA|\bAREA\b|DEPARTAMENTO|ACTIVIDAD|DIVISION/.test(h) },
    { id: 'nota', etiqueta: 'Nota', importadores: ['estructura'], coincide: (h) => /VALIDACI|\bNOTA\b|OBSERVACION/.test(h) },
    { id: 'puesto', etiqueta: 'Puesto', importadores: ['estructura'], coincide: (h) => /PUESTO|\bCARGO\b|CATEGORIA/.test(h) },
    { id: 'trabajador', etiqueta: 'Trabajador (nombre)', importadores: ['estructura'], coincide: (h) => /^NOMBRE\b|NOMBRE COMPLETO|\bEMPLEADO\b|\bCOLABORADOR\b|\bTRABAJADOR\b|^PERSONA\b/.test(h) && !/\b(NUM|NO|NUMERO|CLAVE|ID)\b/.test(h) },
    { id: 'hc', etiqueta: 'HC', importadores: ['estructura'], coincide: (h) => h === 'HC' || h === 'HEADCOUNT' || h === 'PLANTILLA' },
    { id: 'importe', etiqueta: 'Importe (se conserva)', importadores: ['estructura'], coincide: () => false }
  ];
  const porId = new Map(CAMPOS.map((c) => [c.id, c]));
  const etiqueta = (id) => id == null ? 'No usar' : ((porId.get(id) || {}).etiqueta || id);
  const camposDe = (importador) => CAMPOS.filter((c) => c.importadores.includes(importador || 'estructura'));
  // Columnas que solo aparecen en los Excel que genera BeeHuman (conciliación): se ignoran solas en esos archivos.
  const PROPIAS = new Set(['HOJA', 'FILA', 'PROYECTO EN BEEHUMAN', 'NIVEL DESTINO EN BEEHUMAN', 'QUE SE CREA', 'PERSONA', 'RESPONSABLE DEL AREA', 'LOCALIDAD EN BEEHUMAN', 'DECISIONES']);
  const PELIGRO = [['responsable', 'trabajador']];   // un encabezado que apunta a ambos es ambiguo («Nombre del jefe»)

  // encabezados: textos; filas: filas de datos (arreglos); reglas: Map(encabezadoNormalizado → campo|null) del cliente para este importador;
  // manual: { encabezadoNormalizado: campo|null } elegido en pantalla.
  function reconocer({ encabezados, filas, importador, reglas, manual }) {
    importador = importador || 'estructura'; reglas = reglas || new Map(); manual = manual || {};
    const validos = new Set(camposDe(importador).map((c) => c.id));
    const deBeeHuman = encabezados.some((h) => /BEEHUMAN/.test(norm(h)));
    const valores = (j) => (filas || []).map((r) => r && r[j]).filter((v) => v !== '' && v != null);
    const columnas = encabezados.map((h, i) => {
      const n = norm(h).replace(/\s+ARCHIVO$/, '').replace(/\s+(I|II|III)$/, '').replace(/^(I|II|III)\s+/, '');
      const vs = valores(i); const muestra = vs.slice(0, 3).map((v) => String(v));
      const col = { i, encabezado: String(h ?? '').trim(), n: norm(h), campo: null, origen: null, estado: 'ok', motivo: '', muestra, conDatos: vs.length > 0 };
      if (!col.encabezado) { col.estado = 'vacia'; return col; }
      if (deBeeHuman && PROPIAS.has(norm(h))) { col.origen = 'propia de BeeHuman'; col.estado = 'sin_usar'; return col; }
      if (Object.prototype.hasOwnProperty.call(manual, col.n)) { col.campo = manual[col.n]; col.origen = 'elegido'; return col; }
      if (reglas.has(col.n)) { const c = reglas.get(col.n); col.campo = c && validos.has(c) ? c : null; col.origen = 'recordado'; return col; }
      const coinciden = camposDe(importador).filter((c) => c.coincide(n)).map((c) => c.id);
      if (coinciden.length) {
        col.campo = coinciden[0]; col.origen = 'sinónimo';
        const peligro = PELIGRO.find((par) => par.every((x) => coinciden.includes(x)));
        if (peligro) { col.estado = 'ambigua'; col.motivo = `El encabezado puede ser ${peligro.map(etiqueta).join(' o ')}.`; }
        return col;
      }
      if (vs.length && vs.filter((v) => numero(v) != null).length / vs.length > 0.8) { col.campo = 'importe'; col.origen = 'contenido'; return col; }
      if (vs.length) { col.estado = 'nueva'; col.motivo = 'Columna con datos que no reconocemos.'; }
      return col;
    });
    // Contenido: «7.2 PINTURA» → área; «7. PINTURA» → proyecto (solo si no hay ya una columna para ese campo).
    const usado = (id) => columnas.some((c) => c.campo === id);
    const porContenido = (id, re) => { if (usado(id)) return; const c = columnas.find((x) => !x.campo && x.estado === 'nueva' && (() => { const v = valores(x.i).map(String); return v.length && v.filter((t) => re.test(t.trim())).length / v.length >= 0.6; })()); if (c) { c.campo = id; c.origen = 'contenido'; c.estado = 'ok'; c.motivo = ''; } };
    porContenido('estructura', /^\d+(\.\d+)+\s+\S/);
    porContenido('proyecto', /^\d+\.?\s+\D/);
    // Dos columnas para el mismo campo: la elegida o recordada manda; si no, la primera. Las demás son ambiguas.
    const rango = { elegido: 0, recordado: 1, 'sinónimo': 2, contenido: 3 };
    [...new Set(columnas.map((c) => c.campo).filter((x) => x && x !== 'importe'))].forEach((id) => {
      const cs = columnas.filter((c) => c.campo === id); if (cs.length < 2) return;
      const gana = cs.slice().sort((a, b) => rango[a.origen] - rango[b.origen] || a.i - b.i)[0];
      cs.forEach((c) => { if (c === gana || c.origen === 'elegido') return; c.estado = 'ambigua'; c.motivo = `También parece ${etiqueta(id)}, que ya toma «${gana.encabezado}».`; c.propuesta = c.campo; c.campo = null; });
    });
    const mapeo = {}; columnas.forEach((c) => { if (c.campo && c.campo !== 'importe' && mapeo[c.campo] == null) mapeo[c.campo] = c.i; });
    return { columnas, mapeo, importes: columnas.filter((c) => c.campo === 'importe').map((c) => c.encabezado), revisar: columnas.filter((c) => c.estado === 'nueva' || c.estado === 'ambigua') };
  }

  const api = { CAMPOS, camposDe, etiqueta, norm, reconocer };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.BH_columnas = api;
})(typeof window !== 'undefined' ? window : globalThis);
