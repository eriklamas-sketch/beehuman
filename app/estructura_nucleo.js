// =====================================================================
// BeeHuman · EJ-012b · Núcleo de Estructura (sin pantalla ni base de datos)
// Funciones puras: lectura del archivo, análisis, ambigüedades, plan de importación
// y acumulado del árbol (HC). Las usa estructura.js y las prueba
// herramientas/ejercicio/pruebas/prueba_estructura_nucleo.js (Node).
// Reglas (Erik, 23-dic): la clave manda, pero NADA se fusiona sin decisión explícita;
// el responsable puede ser trabajador; hay grupos sin responsable; trabajadores sueltos
// sin inventar responsable; la localidad no es obligatoriamente un nivel; se conserva
// la fuente (claves, HC e importes) en el registro de la importación.
// =====================================================================
(function (raiz) {
  'use strict';

  const TIPOS = { area: 'Área', actividad: 'Actividad', localidad: 'Localidad', grupo: 'Grupo' };

  // ------------------------------------------------------------- texto y claves
  const sinAcentos = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const limpiar = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
  const mayus = (t) => limpiar(t).toUpperCase();
  const normEnc = (t) => sinAcentos(t).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  // Clave de comparación de una persona: palabras sin acentos, ordenadas (el orden no importa).
  const claveNombre = (t) => normEnc(t).replace(/[0-9]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');

  // «7.2.1 TEX» → {clave:'7.2.1', nombre:'TEX'}; «01. OPERACIÓN» → {clave:'01', nombre:'OPERACIÓN'}; «LIMPIEZA» → {clave:null, nombre:'LIMPIEZA'}
  function separarClave(texto) {
    const t = limpiar(texto);
    const m = t.match(/^(\d+(?:\.\d+)*)\.?\s+(.+)$/) || t.match(/^(\d+(?:\.\d+)*)\.?$/);
    if (!m) return { clave: null, nombre: mayus(t) };
    return { clave: m[1], nombre: mayus(m[2] || m[1]) };
  }
  // Comparación de claves: «01» = «1»; «7.02» = «7.2». Las claves no numéricas se comparan en mayúsculas.
  const claveComparable = (c) => c == null ? '' : (/^\d+(\.\d+)*$/.test(String(c).trim())
    ? String(c).trim().split('.').map((x) => String(parseInt(x, 10))).join('.') : mayus(c));
  const esTotal = (t) => /^TOTAL\b/i.test(limpiar(t));
  const numero = (v) => { if (typeof v === 'number') return v; const s = String(v ?? '').replace(/[$,\s]/g, ''); return s && !isNaN(Number(s)) ? Number(s) : null; };

  // ------------------------------------------------------------- reconocimiento de columnas (módulo compartido columnas.js)
  const COL = (typeof module !== 'undefined' && module.exports) ? require('./columnas.js') : raiz.BH_columnas;
  // Campo estándar (catálogo) → nombre interno de este núcleo.
  const A_INTERNO = { numero_empleado: 'numero', responsable: 'tercero', trabajador: 'persona', nota: 'validacion' };
  const interno = (id) => A_INTERNO[id] || id;
  const ETQ_CAMPO = { numero: 'Número de empleado', empresa: 'Empresa', proyecto: 'Proyecto u obra', localidad: 'Localidad o sucursal', clasificacion: 'Clasificación', estructura: 'Área', tercero: 'Responsable / encargado / jefe', validacion: 'Nota', puesto: 'Puesto', persona: 'Trabajador', hc: 'HC' };
  // Reconoce una hoja: fila de encabezados, columna de cada campo, tipo (tabla / lista / canonico), columnas por revisar.
  // opciones.reglasCol: Map(encabezado normalizado → campo estándar | null) del cliente; opciones.manual: lo elegido en pantalla.
  function reconocerHoja(aoa, opciones) {
    opciones = opciones || {};
    let mejor = null;
    for (let i = 0; i < Math.min(aoa.length, 30); i++) {
      const fila = aoa[i] || []; const h = fila.map(normEnc);
      if (h.includes('CLAVE') && h.includes('NOMBRE') && h.includes('PROYECTO CLAVE') && h.includes('CLAVE PADRE')) return { tipo: 'canonico', fila: i, col: {}, sinUso: [], columnas: [], revisar: [] };
      const r = COL.reconocer({ encabezados: fila.map((x) => x == null ? '' : x), filas: aoa.slice(i + 1, i + 301), importador: 'estructura', reglas: opciones.reglasCol, manual: opciones.manual });
      const m = r.mapeo; const n = Object.keys(m).length;
      if ((m.proyecto != null || m.estructura != null || m.trabajador != null || m.responsable != null) && n >= 2 && (!mejor || n > mejor.n)) mejor = { fila: i, r, n };
    }
    if (!mejor) return null;
    const enc = (aoa[mejor.fila] || []).map(limpiar); const cuerpo = aoa.slice(mejor.fila + 1).filter((r) => r && r.some((v) => v !== '' && v != null));
    const valores = (j) => cuerpo.map((r) => limpiar(r[j])).filter(Boolean);
    const col = {}; Object.entries(mejor.r.mapeo).forEach(([id, j]) => { col[interno(id)] = j; });
    const columnas = mejor.r.columnas;
    // Una columna de trabajador que no trae nombres de persona (dos palabras sin números en la mayoría) no hace lista de personal.
    if (col.persona != null) { const v = valores(col.persona); if (v.length < cuerpo.length * 0.5 || v.filter((t) => /^PENDIENTE/i.test(t)).length > v.length * 0.3 || v.filter((t) => t.split(/\s+/).length >= 2 && !/\d/.test(t)).length < v.length * 0.6) { const c = columnas.find((x) => x.i === col.persona); if (c && c.origen !== 'elegido') { c.estado = 'sin_usar'; c.motivo = 'No parecen nombres de persona.'; delete col.persona; } } }
    const tipo = col.persona != null ? 'lista' : 'tabla';
    if (tipo === 'tabla' && col.estructura == null && col.tercero == null) return null;   // sin área ni encargado no es una tabla de estructura
    const faltan = tipo === 'tabla' ? (col.estructura == null ? ['estructura'] : []) : (col.estructura == null && col.proyecto == null ? ['estructura'] : []);
    const revisar = columnas.filter((c) => c.estado === 'nueva' || c.estado === 'ambigua');
    const sinUso = columnas.filter((c) => c.conDatos && !c.campo && c.estado !== 'vacia').map((c) => c.encabezado);
    return { tipo, fila: mejor.fila, col, encabezados: enc, montos: mejor.r.importes, sinUso, faltan, columnas, revisar };
  }
  // Compatibilidad: detectarFormato devuelve {formato, fila}.
  function detectarFormato(aoa) { const r = reconocerHoja(aoa); return r ? { formato: r.tipo === 'canonico' ? 'canonico' : (r.tipo === 'lista' ? 'lista' : 'tabla_dinamica'), fila: r.fila } : null; }

  // ------------------------------------------------------------- contexto (lo que ya existe)
  // ctx: { proyectos, nodos, alias, responsables, asignaciones, personal, localidades, empresas, pendientes, reglas }
  function indiceContexto(ctx) {
    const I = { proy: new Map(), nodo: new Map(), persona: new Map(), personaPalabras: [], numero: new Map(), loc: new Map(), emp: new Map(), resp: new Map(), principal: new Map(), alias: new Map(), reglas: new Map(), reglasCol: new Map(), pend: new Set(), asig: new Set() };
    (ctx.proyectos || []).forEach((p) => {
      const sep = separarClave(p.nombre);
      const k = claveComparable(p.clave || sep.clave || p.nombre);
      I.proy.set(k, Object.assign({ nombreLimpio: sep.nombre }, p));
    });
    const proyPorId = new Map((ctx.proyectos || []).map((p) => [p.id, p]));
    (ctx.nodos || []).forEach((n) => {
      const p = proyPorId.get(n.proyecto_id); if (!p) return;
      const kp = claveComparable(p.clave || separarClave(p.nombre).clave || p.nombre);
      I.nodo.set(kp + '|' + claveComparable(n.clave), n);
    });
    (ctx.alias || []).forEach((a) => { if (!I.alias.has(a.nodo_id)) I.alias.set(a.nodo_id, new Set()); I.alias.get(a.nodo_id).add(normEnc(a.texto)); });
    (ctx.personal || []).forEach((p) => {
      if (p.numero_interno_trabajador) I.numero.set(String(p.numero_interno_trabajador).trim(), p);
      const k = claveNombre(p.nombre_completo);
      if (!k) return;
      if (!I.persona.has(k)) I.persona.set(k, []);
      I.persona.get(k).push(p);
      I.personaPalabras.push({ p, palabras: new Set(k.split(' ')) });
    });
    (ctx.localidades || []).forEach((l) => I.loc.set(normEnc(l.nombre), l));
    (ctx.empresas || []).forEach((e) => { [e.nombre, e.razon_social].filter(Boolean).forEach((t) => I.emp.set(normEnc(t), e)); });
    (ctx.responsables || []).filter((r) => !r.hasta).forEach((r) => I.resp.set(r.nodo_id, r));
    (ctx.asignaciones || []).filter((a) => !a.hasta).forEach((a) => { if (a.tipo === 'principal') I.principal.set(a.personal_id, a); I.asig.add(a.personal_id + '|' + a.nodo_id); });
    (ctx.pendientes || []).filter((p) => p.estado !== 'descartado').forEach((p) => I.pend.add(p.nodo_id + '|' + normEnc(p.texto) + '|' + p.rol));
    (ctx.reglas || []).filter((r) => r.activo !== false).forEach((r) => { if (r.tipo === 'columna') { if (!r.contexto || r.contexto === 'estructura') I.reglasCol.set(r.origen, r.destino.campo == null ? null : r.destino.campo); } else I.reglas.set(r.tipo + '|' + r.contexto + '|' + r.origen, r.destino); });
    return I;
  }
  const regla = (I, tipo, contexto, origen) => I.reglas.get(tipo + '|' + (contexto || '') + '|' + origen);
  // Persona por nombre: exacto (palabras ordenadas) o, si es único, el nombre de la fuente contenido en el de la ficha (p. ej. dos palabras de un nombre de cuatro).
  function buscarPersona(I, texto, numeroInterno) {
    if (numeroInterno && I.numero.has(String(numeroInterno).trim())) return { estado: 'si', persona: I.numero.get(String(numeroInterno).trim()), por: 'numero' };
    const k = claveNombre(texto); if (!k) return { estado: 'no' };
    const ex = I.persona.get(k);
    if (ex && ex.length === 1) return { estado: 'si', persona: ex[0] };
    if (ex && ex.length > 1) return { estado: 'varias', personas: ex };
    const pal = k.split(' '); if (pal.length < 2) return { estado: 'no' };
    const c = I.personaPalabras.filter((x) => pal.every((w) => x.palabras.has(w))).map((x) => x.p);
    if (c.length === 1) return { estado: 'parcial', persona: c[0] };
    if (c.length > 1) return { estado: 'varias', personas: c };
    return { estado: 'no' };
  }

  // ------------------------------------------------------------- análisis
  let _ref = 0; const ref = (p) => p + (++_ref);

  function nuevoAnalisis(formato, archivo) {
    return { formato, archivo, filas: [], errores: [], avisos: [], proyectos: new Map(), nodos: new Map(), valores: [], jefes: [], decisiones: [], asignacionesCanon: [], columnasMonto: [], hojas: [], preguntas: [], pares: [], mapeoAplicado: {} };
  }
  function decision(A, d) { d.id = d.id || ('D' + (A.decisiones.length + 1)); d.elegido = d.elegido ?? null; A.decisiones.push(d); return d; }

  // Proyecto de la fuente → existente o nuevo. Misma clave con otro nombre = decisión.
  // Empresa: del archivo si existe en el catálogo (o por una regla del cliente); si no existe, queda «por completar» con su texto.
  function registrarProyecto(A, I, texto, empresaTexto, claveExplicita) {
    const sep = separarClave(texto);
    const clave = claveExplicita ? limpiar(claveExplicita) : (sep.clave || sep.nombre);
    const k = claveComparable(clave);
    let P = A.proyectos.get(k);
    if (!P) {
      const ex = I.proy.get(k) || [...I.proy.values()].find((p) => normEnc(p.nombreLimpio) === normEnc(sep.nombre) && !p.clave && !separarClave(p.nombre).clave);
      P = { key: k, ref: ref('P'), clave: ex ? (ex.clave || separarClave(ex.nombre).clave || sep.clave || clave) : (sep.clave || clave), nombre: claveExplicita ? mayus(texto) : (sep.clave ? limpiar(texto).toUpperCase() : sep.nombre), nombreLimpio: sep.nombre, existente: ex || null, empresaTexto: null, empresa_id: null, empresaPendiente: null, nombres: new Set([sep.nombre]) };
      A.proyectos.set(k, P);
      if (ex && normEnc(ex.nombreLimpio) !== normEnc(sep.nombre)) {
        P.decision = decision(A, { tipo: 'proyecto_nombre', titulo: `Proyecto ${clave}: «${ex.nombre}» en BeeHuman y «${limpiar(texto)}» en el archivo`, detalle: 'Misma clave con otro nombre.',
          opciones: [['mismo', 'Es el mismo proyecto (se conserva el nombre de BeeHuman)'], ['distinto', 'Es otro proyecto (se crea con la clave ' + clave + '·B)']], propuesta: 'mismo', bloqueante: true, ref: P.ref });
      }
    } else { P.nombres.add(sep.nombre); }
    if (empresaTexto && !P.empresaTexto) {
      P.empresaTexto = mayus(empresaTexto);
      const e = I.emp.get(normEnc(empresaTexto)); const rg = regla(I, 'empresa', '', normEnc(empresaTexto));
      if (e) P.empresa_id = e.id; else if (rg && rg.empresa_id) P.empresa_id = rg.empresa_id;
      else P.empresaPendiente = P.empresaTexto;
    }
    return P;
  }

  // Nivel de la fuente. La identidad es (proyecto, clave). Mismo par con otro nombre = decisión, salvo que el nombre ya sea alterno conocido.
  function registrarNodo(A, I, P, clave, nombre, padreKey, nivel, tipo, generado) {
    const kc = claveComparable(clave);
    const key = P.key + '|' + kc;
    let N = A.nodos.get(key);
    const conocido = (ex, nom) => ex && (normEnc(ex.nombre) === normEnc(nom) || (I.alias.get(ex.id) || new Set()).has(normEnc(nom)));
    if (!N) {
      const ex = I.nodo.get(key) || null;
      N = { key, ref: ref('N'), proyKey: P.key, clave, nombre, nombres: new Set([nombre]), padreKey, nivel, tipo: tipo || 'area', generado: !!generado, existente: ex, localidad: null, fuente: { filas: 0, hc: 0, montos: {} } };
      A.nodos.set(key, N);
      if (ex && !conocido(ex, nombre)) {
        N.decExistente = decision(A, { tipo: 'nombre_existente', titulo: `Nivel ${clave}: «${ex.nombre}» en BeeHuman y «${nombre}» en el archivo`, detalle: 'Misma clave con otro nombre. No se fusiona sin tu confirmación.',
          opciones: [['conservar', 'Mismo nivel: conservar el nombre de BeeHuman y guardar el del archivo como nombre alterno'], ['renombrar', 'Mismo nivel: renombrar (queda en el historial) y guardar el anterior como alterno'], ['distinto', 'Son niveles distintos (se crea con clave ' + clave + '·B)']],
          propuesta: 'conservar', bloqueante: true, nodo: key, par: [ex.nombre, nombre] });
      }
      if (ex && padreKey) {
        const exPadre = ex.padre_id; const nPadre = A.nodos.get(padreKey);
        if (nPadre && nPadre.existente && exPadre && exPadre !== nPadre.existente.id) A.errores.push(`El nivel ${clave} ya existe en BeeHuman debajo de otro nivel padre; corrige la clave o muévelo en pantalla antes de importar.`);
      }
    } else {
      if (N.padreKey !== padreKey) A.errores.push(`La clave ${clave} aparece con dos niveles padre distintos en el archivo.`);
      if (!N.nombres.has(nombre)) {
        N.nombres.add(nombre);
        if (!(N.existente && conocido(N.existente, nombre) && conocido(N.existente, [...N.nombres][0])) && !N.decAlias) {
          N.decAlias = decision(A, { tipo: 'alias', titulo: `Clave ${clave}: nombres distintos en el archivo`, detalle: '', opciones: [['mismo', 'Mismo nivel: el primer nombre queda como nombre y los demás como nombres alternos'], ['distinto', 'Son niveles distintos (cada nombre adicional se crea con clave ' + clave + '·B, ·C…)']], propuesta: 'mismo', bloqueante: true, nodo: key });
        }
        if (N.decAlias) { N.decAlias.detalle = 'Nombres: ' + [...N.nombres].map((x) => '«' + x + '»').join(', ') + '. No se fusiona sin tu confirmación.'; N.decAlias.par = [...N.nombres]; }
      }
    }
    return N;
  }
  function sumarFuente(N, fila, A) {
    if (!N) return;
    N.fuente.filas++;
    if (fila.__hc != null) N.fuente.hc += fila.__hc;
    A.columnasMonto.forEach((c) => { const v = numero(fila[c]); if (v != null) N.fuente.montos[c] = (N.fuente.montos[c] || 0) + v; });
  }

  const PALABRAS_GRUPO = new Set(['BECARIOS', 'VIGILANCIA', 'SOLDADORES', 'OPERADORES', 'LIMPIEZA', 'PINTORES', 'AYUDANTES', 'CHOFERES', 'ARMADORES', 'ELECTRICOS', 'CARPINTEROS']);

  // ------------------------------------------------------------- libro completo (varias hojas)
  // hojas: [{nombre, aoa}]. opciones: {usar:[nombres] (forzar hojas), mapeo:{hoja:{campo:encabezado}}}
  function analizarLibro(hojas, ctx, archivo, opciones) {
    opciones = opciones || {}; _ref = 0;
    const I = indiceContexto(ctx);
    const recs = hojas.map((h) => ({ nombre: h.nombre, aoa: h.aoa, rec: reconocerHoja(h.aoa, { reglasCol: I.reglasCol, manual: (opciones.mapeo || {})[h.nombre] }) }));
    const canon = recs.find((x) => x.rec && x.rec.tipo === 'canonico');
    if (canon) {
      const asig = hojas.find((h) => normEnc(h.nombre) === 'ASIGNACIONES');
      const A = analizarCanonico(canon.aoa, canon.rec.fila, ctx, archivo, asig ? asig.aoa : null);
      A.hojas = recs.map((x) => ({ nombre: x.nombre, tipo: x === canon ? 'plantilla BeeHuman' : (asig && x.nombre === asig.nombre ? 'asignaciones' : 'no se usó'), usada: x === canon || !!(asig && x.nombre === asig.nombre) }));
      construirPreguntas(A, I);
      return A;
    }
    const A = nuevoAnalisis('tabla_dinamica', archivo);
    A.reglasColumnaNuevas = {}; Object.values(opciones.mapeo || {}).forEach((m) => Object.entries(m || {}).forEach(([enc, campo]) => { A.reglasColumnaNuevas[enc] = campo; }));
    // Hojas reconocidas; las que repiten el contenido de otra (otra versión) no se usan salvo que se pida.
    const firma = (x) => { const c = x.rec.col; return new Set(x.aoa.slice(x.rec.fila + 1).map((r) => [c.proyecto, c.estructura, c.tercero, c.persona].map((j) => j == null ? '' : normEnc(r[j])).join('|')).filter((s) => s.replace(/\|/g, ''))); };
    const elegidas = [];
    // Excel de conciliación generado por BeeHuman: solo su hoja de traza es fuente; las demás son reportes.
    const esTraza = (x) => x.rec && (x.aoa[x.rec.fila] || []).some((h) => normEnc(h) === 'NIVEL DESTINO EN BEEHUMAN');
    const conciliacion = recs.some(esTraza);
    recs.forEach((x) => {
      if (conciliacion && !esTraza(x)) { A.hojas.push({ nombre: x.nombre, tipo: 'reporte del Excel de conciliación de BeeHuman', usada: false }); return; }
      if (!x.rec) { A.hojas.push({ nombre: x.nombre, tipo: 'sin columnas reconocidas', usada: false }); return; }
      const f = firma(x); x.firma = f;
      const igual = elegidas.find((y) => { const inter = [...f].filter((s) => y.firma.has(s)).length; return inter / Math.max(1, Math.min(f.size, y.firma.size)) >= 0.8; });
      const forzada = (opciones.usar || []).includes(x.nombre);
      if (igual && !forzada) { A.hojas.push({ nombre: x.nombre, tipo: (x.rec.tipo === 'lista' ? 'lista de personal' : 'tabla por proyecto') + ` (parece otra versión de «${igual.nombre}»)`, usada: false, rec: x.rec }); return; }
      elegidas.push(x);
      A.hojas.push({ nombre: x.nombre, tipo: x.rec.tipo === 'lista' ? 'lista de personal' : 'tabla por proyecto', usada: true, rec: x.rec });
    });
    if (elegidas.length && elegidas.every((x) => x.rec.tipo === 'lista')) A.formato = 'lista';
    let offset = 0;
    elegidas.forEach((x, hi) => {
      A.mapeoAplicado[x.nombre] = Object.fromEntries(Object.entries(x.rec.col).map(([c, j]) => [c, x.rec.encabezados[j]]));
      x.rec.montos.forEach((m) => { if (!A.columnasMonto.includes(m)) A.columnasMonto.push(m); });
      A.columnas = A.columnas || {}; A.columnas[x.nombre] = x.rec.columnas;
      if (x.rec.faltan.length || x.rec.revisar.length) { A.revisarCols = A.revisarCols || []; A.revisarCols.push({ hoja: x.nombre, faltan: x.rec.faltan, columnas: x.rec.revisar.map((c) => ({ n: c.n, encabezado: c.encabezado, estado: c.estado, motivo: c.motivo, propuesta: c.propuesta || c.campo || null, muestra: c.muestra })) }); }
      if (x.rec.tipo === 'lista') procesarLista(A, I, x, offset, elegidas.length > 1); else procesarTabla(A, I, x, offset, elegidas.length > 1);
      offset += 100000;
    });
    if (!elegidas.length) A.errores.push('Ninguna hoja tiene columnas reconocibles (proyecto u obra, área, encargado o jefe, persona).');
    proponerValores(A, I);
    proponerLocalidades(A, I);
    decisionesEmpresa(A, ctx);
    aplicarReglas(A, I);
    construirPreguntas(A, I);
    return A;
  }
  // Compatibilidad con la versión anterior (una hoja).
  function analizarTablaDinamica(aoa, filaEnc, ctx, archivo) { return analizarLibro([{ nombre: 'Hoja', aoa }], ctx, archivo); }
  const etFila = (f) => (f.__hoja ? f.__hoja + ' · ' : '') + 'fila ' + f.__fila;

  // Tabla por proyecto (tabla dinámica o lista por niveles): I / II / III / localidad …
  function procesarTabla(A, I, x, offset, multi) {
    const { aoa, rec } = x; const col = rec.col; const enc = rec.encabezados; const filaEnc = rec.fila;
    let ultimo = { empresa: '', proyecto: '', estructura: '' }; const vistos = new Map();
    aoa.slice(filaEnc + 1).forEach((r, idx) => {
      if (!r || r.every((v) => v === '' || v == null)) return;
      const crudo = {}; enc.forEach((h, i) => { if (h) crudo[h] = r[i] ?? ''; });
      const val = (k) => col[k] != null ? limpiar(r[col[k]]) : '';
      if (['empresa', 'proyecto', 'estructura', 'tercero'].some((k) => esTotal(val(k)))) return;
      const nFila = filaEnc + idx + 2;
      const fila = Object.assign({ __n: offset + nFila, __fila: nFila, __hoja: multi ? x.nombre : '' }, crudo);
      if (col.hc != null) fila.__hc = numero(r[col.hc]);
      const e = val('empresa') || ultimo.empresa, pr = val('proyecto') || ultimo.proyecto, es = val('estructura') || (val('proyecto') ? '' : ultimo.estructura);
      ultimo = { empresa: e, proyecto: pr, estructura: es };
      const firmaFila = JSON.stringify(r);
      A.filas.push(fila);
      if (vistos.has(firmaFila)) { fila.__duplicada = vistos.get(firmaFila); A.avisos.push(`${etFila(fila)} es idéntica a la fila ${vistos.get(firmaFila)}: se conserva en el registro y se cuenta una vez.`); return; }
      vistos.set(firmaFila, nFila);
      if (!pr && !es) { A.errores.push(`${etFila(fila)}: sin proyecto ni área; queda fuera y se reporta.`); return; }
      const P = registrarProyecto(A, I, pr || 'GENERAL', e);
      if (!pr) A.avisos.push(`${etFila(fila)}: sin proyecto; se agrupa en «GENERAL».`);
      if (!es) { A.errores.push(`${etFila(fila)}: sin área (columna ${ETQ_CAMPO.estructura}); queda fuera y se reporta.`); return; }
      const sE = separarClave(es);
      const claveE = sE.clave || sE.nombre;
      const NE = registrarNodo(A, I, P, claveE, sE.nombre, null, 1, 'area', !sE.clave);
      const t = val('tercero'); const loc = val('localidad'); const cla = val('clasificacion');
      let destino = NE;
      if (t) {
        const sT = separarClave(t);
        if (sT.clave && claveComparable(sT.clave).startsWith(claveComparable(claveE) + '.')) {
          const segP = claveComparable(sT.clave).split('.'); segP.pop();
          const kPadre = P.key + '|' + segP.join('.');
          const padre = A.nodos.get(kPadre) || NE;
          if (padre === NE && segP.join('.') !== claveComparable(claveE)) A.avisos.push(`${etFila(fila)}: ${sT.clave} no tiene su nivel intermedio en el archivo; se coloca debajo de ${claveE}.`);
          destino = registrarNodo(A, I, P, sT.clave, sT.nombre, padre.key, padre.nivel + 1, I.loc.has(normEnc(sT.nombre)) ? 'localidad' : 'grupo', false);
        } else {
          const kv = NE.key + '|' + normEnc(t);
          let V = A.valores.find((y) => y.key === kv);
          if (!V) { V = { key: kv, nodo: NE.key, texto: mayus(t), filas: [], hc: null, loc: new Set(), cla: new Set() }; A.valores.push(V); }
          V.filas.push(fila.__n); if (fila.__hc != null) V.hc = (V.hc || 0) + fila.__hc;
          if (loc) V.loc.add(mayus(loc)); if (cla) V.cla.add(mayus(cla));
          fila.__valor = kv;
        }
      }
      fila.__nodo = destino.key; fila.__ne = NE.key; fila.__loc = loc ? mayus(loc) : ''; fila.__ter = t ? mayus(t) : ''; fila.__nota = val('validacion'); fila.__est = mayus(es); fila.__proy = mayus(pr || 'GENERAL');
      sumarFuente(destino, fila, A);
      if (destino !== NE) sumarFuente(NE, Object.assign({}, fila, { __soloTotal: true }), A);
    });
  }

  // Lista de personal: una fila por persona, con proyecto/obra, área, jefe y localidad como atributos.
  //   Persona → asignación si tiene ficha (número o nombre exacto); si no, pendiente de vincular (automático).
  //   Jefe → responsable del área solo si se confirma el patrón (una pregunta). Si el jefe también aparece como persona, también trabaja.
  //   Localidad → común a todas las personas del área: del área; distinta: localidad particular de la persona (automático).
  function procesarLista(A, I, x, offset, multi) {
    const { aoa, rec } = x; const col = rec.col; const enc = rec.encabezados; const filaEnc = rec.fila; const vistos = new Map();
    aoa.slice(filaEnc + 1).forEach((r, idx) => {
      if (!r || r.every((v) => v === '' || v == null)) return;
      const crudo = {}; enc.forEach((h, i) => { if (h) crudo[h] = r[i] ?? ''; });
      const val = (k) => col[k] != null ? limpiar(r[col[k]]) : '';
      const nFila = filaEnc + idx + 2;
      const fila = Object.assign({ __n: offset + nFila, __fila: nFila, __hoja: multi ? x.nombre : '' }, crudo);
      A.filas.push(fila);
      const firmaFila = JSON.stringify(r);
      if (vistos.has(firmaFila)) { fila.__duplicada = vistos.get(firmaFila); A.avisos.push(`${etFila(fila)} es idéntica a la fila ${vistos.get(firmaFila)}: se conserva en el registro y se cuenta una vez.`); return; }
      vistos.set(firmaFila, nFila);
      const persona = val('persona'); const num = val('numero');
      if (!persona && !num) { A.avisos.push(`${etFila(fila)}: sin nombre ni número de empleado; se conserva en el registro.`); fila.__sinPersona = true; }
      const pr = val('proyecto') || 'GENERAL'; const es = val('estructura') || 'GENERAL';
      if (!val('proyecto') && !A.avisos.some((a) => a.startsWith('Sin columna de proyecto'))) A.avisos.push('Sin columna de proyecto u obra en ' + x.nombre + ': las áreas se agrupan en el proyecto «GENERAL».');
      const P = registrarProyecto(A, I, pr, val('empresa'));
      const sE = separarClave(es);
      const NE = registrarNodo(A, I, P, sE.clave || sE.nombre, sE.nombre, null, 1, 'area', !sE.clave);
      const loc = val('localidad'); const jefe = val('jefe') || val('tercero');
      fila.__nodo = NE.key; fila.__ne = NE.key; fila.__loc = loc ? mayus(loc) : ''; fila.__ter = jefe ? mayus(jefe) : ''; fila.__nota = val('validacion'); fila.__est = mayus(es); fila.__proy = mayus(pr); fila.__persona = mayus(persona); fila.__num = num;
      sumarFuente(NE, fila, A);
      if (persona || num) {
        const b = buscarPersona(I, persona, num);
        const V = { key: NE.key + '|P|' + (num || normEnc(persona)) + '|' + nFila, nodo: NE.key, texto: mayus(persona || ('NÚM. ' + num)), numero: num, filas: [fila.__n], hc: 1, loc: new Set(loc ? [mayus(loc)] : []), cla: new Set(), esPersonaLista: true, persona: (b.estado === 'si') ? b.persona : null, coincidencia: b.estado };
        A.valores.push(V); fila.__valor = V.key;
      }
      if (jefe) { let J = A.jefes.find((j) => j.nodo === NE.key && normEnc(j.texto) === normEnc(jefe)); if (!J) { J = { nodo: NE.key, texto: mayus(jefe), filas: [] }; A.jefes.push(J); } J.filas.push(fila.__n); }
    });
    // Localidad en lista: común al área → del área; si varía → particular de cada persona (sin pregunta).
    const porNodo = new Map(); A.filas.filter((f) => f.__persona != null && f.__nodo).forEach((f) => { if (!porNodo.has(f.__nodo)) porNodo.set(f.__nodo, []); porNodo.get(f.__nodo).push(f); });
    porNodo.forEach((fs, k) => { const ls = [...new Set(fs.map((f) => f.__loc))]; if (ls.length === 1 && ls[0]) { A.nodos.get(k).localidad = ls[0]; A.locComunes = A.locComunes || []; A.locComunes.push({ nivel: A.nodos.get(k).clave, localidad: ls[0], filas: fs.map((f) => f.__fila) }); } else fs.forEach((f) => { if (f.__loc) f.__locParticular = true; }); });
  }

  // Categorías de la columna III para presentar y aceptar en bloque.
  const CATEGORIAS = {
    responsable: { titulo: 'Posibles responsables', ayuda: 'El mismo nombre aparece en varias filas del nivel (o con HC mayor a 1). Puede ser quien encabeza el nivel, pero NO se decide solo: confírmalo. Si no tiene ficha, queda como responsable pendiente de vincular.', ejemplo: 'Ejemplo: un nombre que se repite en 5 filas de 7.2 con distintas localidades.' },
    sin_ficha: { titulo: 'Trabajadores sin ficha', ayuda: 'Nombres que aparecen una sola vez y todavía no tienen ficha en BeeHuman. Se conservan como pendientes de vincular, con su nivel, sus filas originales y su localidad. No se crean fichas ficticias; los vinculas cuando cargues el personal.', ejemplo: 'Ejemplo: «PERSONA 07» en 1.2 CDMX → pendiente de vincular en 1.2.' },
    con_ficha: { titulo: 'Trabajadores con ficha', ayuda: 'Coinciden con una ficha de BeeHuman; se crea su asignación en el nivel.', ejemplo: '' },
    grupo: { titulo: 'Grupos y subniveles', ayuda: 'Valores que no son personas: grupos sin responsable (BECARIOS, VIGILANCIA, SOLDADORES) o subniveles/clasificaciones (CANCUN, COZUMEL). Se crean como un nivel debajo del nivel II.', ejemplo: 'Ejemplo: 8.3 HUATULCO › SOLDADORES (grupo sin responsable).' }
  };

  // III → responsable / trabajador / grupo / subnivel. La repetición SUGIERE responsable, pero queda por confirmar.
  function proponerValores(A, I) {
    A.valores.forEach((V) => {
      const N = A.nodos.get(V.nodo);
      if (V.esPersonaLista) {
        V.decision = decision(A, { tipo: 'tercero', categoria: 'persona_lista', titulo: `${N.clave} ${N.nombre} › «${V.texto}»`, detalle: V.persona ? `Ficha: ${V.persona.nombre_completo}` : (V.coincidencia === 'parcial' || V.coincidencia === 'varias' ? 'Coincidencia no exacta con fichas: queda pendiente de vincular (con sugerencias).' : 'Sin ficha: queda pendiente de vincular.'), opciones: [['trabajador', 'Trabajador del área'], ['ignorar', 'Ignorar']], propuesta: 'trabajador', bloqueante: false, valor: V.key, elegido: 'trabajador' });
        return;
      }
      const b = buscarPersona(I, V.texto);
      V.persona = (b.estado === 'si') ? b.persona : null;
      const esLoc = V.loc.has(V.texto) || I.loc.has(normEnc(V.texto));
      const esGrupo = V.cla.has(V.texto) || PALABRAS_GRUPO.has(normEnc(V.texto));
      const sf = V.persona ? '' : ' — sin ficha: queda pendiente de vincular';
      const ops = [['responsable', 'Responsable del nivel' + sf], ['responsable_y_trabajador', 'Responsable y también trabajador del nivel (cuenta una vez en el HC)' + sf],
        ['trabajador', V.persona ? 'Trabajador del nivel (se crea su asignación)' : 'Trabajador pendiente de vincular (se conserva; sin ficha ficticia)'],
        ['grupo', 'Grupo sin responsable (nivel debajo de ' + N.clave + ')'], ['subnivel', 'Subnivel o clasificación operativa (nivel debajo de ' + N.clave + ')'], ['ignorar', 'Ignorar (queda solo en el registro de la importación)']];
      let propuesta, bloqueante, categoria, motivo;
      const repetido = V.filas.length > 1 || (V.hc != null && V.hc > 1);
      if (esGrupo || esLoc) {
        propuesta = esGrupo ? 'grupo' : 'subnivel'; bloqueante = false; categoria = 'grupo';
        motivo = esGrupo ? 'Coincide con la clasificación del renglón o con un nombre de grupo.' : 'Coincide con una localidad: se propone como subnivel.';
      } else if (repetido) {
        propuesta = 'responsable'; bloqueante = true; categoria = 'responsable';
        motivo = `Aparece en ${V.filas.length} fila(s)${V.hc != null ? ', HC fuente ' + V.hc : ''}${V.loc.size > 1 ? ', con localidades ' + [...V.loc].join(', ') : ''}. Sugerencia: responsable. Confírmalo.` + (V.persona ? ` Ficha: ${V.persona.nombre_completo}.` : ' No tiene ficha.');
      } else {
        propuesta = 'trabajador'; categoria = V.persona ? 'con_ficha' : 'sin_ficha';
        bloqueante = false;   // lo seguro: con ficha → asignación; sin ficha (o coincidencia dudosa) → pendiente de vincular
        motivo = V.persona ? `Coincide con ${V.persona.nombre_completo}.` : (b.estado === 'varias' || b.estado === 'parcial' ? 'Coincidencia no exacta con fichas: queda pendiente de vincular, con sugerencias.' : 'Una sola fila; no hay ficha con ese nombre: queda pendiente de vincular.');
      }
      V.decision = decision(A, { tipo: 'tercero', categoria, titulo: `${N.clave} ${N.nombre} › «${V.texto}»`, detalle: motivo + ` · filas ${V.filas.map((n) => (A.filas.find((f) => f.__n === n) || {}).__fila || n).join(', ')}`, opciones: ops, propuesta, bloqueante, valor: V.key, elegido: bloqueante ? null : propuesta });
    });
    (A.jefes || []).forEach((J) => { const N = A.nodos.get(J.nodo); J.decision = decision(A, { tipo: 'jefe', nodo: J.nodo, texto: J.texto, titulo: `${N.clave} ${N.nombre} › jefe «${J.texto}»`, detalle: `${J.filas.length} persona(s) lo tienen como jefe.`, opciones: [['responsable', 'Encabeza el área'], ['ignorar', 'Ignorar (queda en el registro)']], propuesta: 'responsable', bloqueante: true }); });
  }

  // LOCALIDAD de la fuente, con origen visible:
  //   común a todo el nivel → localidad del nivel (informativa, sin decisión);
  //   si varía dentro del nivel, cada localidad es una decisión con tres destinos:
  //     «asignacion»     → localidad particular de la(s) persona(s) de esas filas;
  //     «clasificacion»  → clasificación del nivel (subnivel de tipo localidad);
  //     «catalogo» / «ignorar»; y «igual:X» cuando un nombre contiene a otro (sugerencia, nunca automática).
  //   Propuesta: persona que aparece una sola vez → asignación; misma persona en varias localidades o fila sin persona → clasificación.
  function proponerLocalidades(A, I) {
    const porNodo = new Map();
    A.filas.forEach((f) => { if (!f.__nodo || f.__persona != null || f.__duplicada) return; if (!porNodo.has(f.__nodo)) porNodo.set(f.__nodo, []); porNodo.get(f.__nodo).push(f); });
    A.locComunes = A.locComunes || [];
    porNodo.forEach((filas, key) => {
      const N = A.nodos.get(key);
      const locs = [...new Set(filas.map((f) => f.__loc).filter(Boolean))];
      if (!locs.length) return;
      if (locs.length === 1 && filas.every((f) => f.__loc === locs[0])) { N.localidad = locs[0]; A.locComunes.push({ nivel: N.clave + ' ' + N.nombre, localidad: locs[0], filas: filas.map((f) => f.__n) }); return; }
      locs.forEach((L) => {
        const fs = filas.filter((f) => f.__loc === L);
        const vals = fs.map((f) => f.__valor && A.valores.find((v) => v.key === f.__valor));
        const particular = fs.every((f, i) => vals[i] && vals[i].filas.length === 1 && vals[i].loc.size === 1 && vals[i].decision.categoria !== 'grupo');
        const similares = locs.filter((o) => o !== L && normEnc(o).length >= 2 && normEnc(L).length >= 2 && (normEnc(o).startsWith(normEnc(L)) || normEnc(L).startsWith(normEnc(o))));
        const origen = fs.map((f) => `${etFila(f)}: encargado «${f.__ter || '—'}»${f.__nota ? ' · nota del archivo: ' + f.__nota : ''}`).join(' | ');
        const opciones = [['asignacion', 'Localidad particular de la(s) persona(s) de esas filas (asignación)'], ['clasificacion', 'Clasificación del nivel: subnivel de tipo localidad debajo de ' + N.clave], ['catalogo', 'Solo registrarla en el catálogo de localidades'], ['ignorar', 'Ignorar (queda en el registro)']]
          .concat(similares.map((o) => ['igual:' + o, `Es el mismo punto que «${o}» (se usa «${o}» y «${L}» se guarda como nombre alterno)`]));
        decision(A, { tipo: 'localidad', titulo: `${N.clave} ${N.nombre} · localidad «${L}» (${fs.length} de ${filas.length} filas)`,
          detalle: `Origen: ${origen}.` + (particular ? ' Una persona con su localidad: se sugiere localidad particular.' : ' La misma persona aparece con varias localidades o la fila no tiene persona: se sugiere clasificación del nivel.') + (similares.length ? ` Posible mismo punto que ${similares.map((o) => '«' + o + '»').join(', ')} — no se fusiona sin tu confirmación.` : ''),
          opciones, similares, propuesta: particular ? 'asignacion' : 'clasificacion', bloqueante: true, nodo: key, localidad: L, filas: fs.map((f) => f.__n) });
      });
    });
  }

  // Empresa operativa por proyecto: obligatoria antes de confirmar; nunca se inventa.
  function decisionesEmpresa(A, ctx) {
    const emps = (ctx.empresas || []).filter((e) => e.activo !== false);
    A.proyectos.forEach((P) => {
      if (P.empresa_id || P.empresaPendiente) return;
      if (P.existente && P.existente.empresa_id) { P.empresa_id = P.existente.empresa_id; return; }
      P.decEmpresa = decision(A, { tipo: 'empresa', titulo: `${P.existente ? P.existente.nombre : P.nombre}`, detalle: P.empresaTexto ? `El archivo dice «${P.empresaTexto}», que no está registrada en Empresas.` : 'El archivo no trae empresa operativa para este proyecto.',
        opciones: emps.map((e) => [e.id, e.nombre]), propuesta: null, bloqueante: true, ref: P.ref });
    });
  }

  // Contexto estable de una regla: clave del proyecto | clave del nivel (de la fuente, comparables).
  const ctxNodo = (A, nodoKey) => nodoKey;

  // Aplica lo que el cliente ya decidió en importaciones anteriores (solo sus reglas: llegan filtradas por cliente).
  function aplicarReglas(A, I) {
    A.decisiones.forEach((d) => {
      let rg = null;
      if (d.tipo === 'tercero') { const V = A.valores.find((v) => v.key === d.valor); rg = V && regla(I, 'tercero', V.nodo, normEnc(V.texto)); if (rg && d.opciones.some((o) => o[0] === rg.decision)) { d.excepcion = rg.decision; d.elegido = rg.decision; d.porRegla = true; } }
      else if (d.tipo === 'jefe') { rg = regla(I, 'tercero', d.nodo, 'JEFE|' + normEnc(d.texto)); if (rg) { d.excepcion = rg.decision; d.elegido = rg.decision; d.porRegla = true; } }
      else if (d.tipo === 'localidad') { rg = regla(I, 'localidad', d.nodo, normEnc(d.localidad)); if (rg && (d.opciones.some((o) => o[0] === rg.decision))) { d.excepcion = rg.decision; d.elegido = rg.decision; d.porRegla = true; } }
      else if (d.tipo === 'alias' || d.tipo === 'nombre_existente') { const par = (d.par || []).map(normEnc).sort().join('|'); rg = regla(I, 'par', d.nodo, par); if (rg) { d.excepcion = rg.mismo ? (d.tipo === 'alias' ? 'mismo' : 'conservar') : 'distinto'; d.elegido = d.excepcion; d.porRegla = true; } }
    });
    // Pares de localidades parecidas ya respondidos
    A.decisiones.filter((d) => d.tipo === 'localidad').forEach((d) => (d.similares || []).forEach((o) => { const rg = regla(I, 'par', d.nodo, [normEnc(d.localidad), normEnc(o)].sort().join('|')); if (rg) { d.parResp = d.parResp || {}; d.parResp[o] = !!rg.mismo; } }));
  }

  // Preguntas por patrón (máximo una por tipo). Las decisiones individuales quedan como excepciones.
  function construirPreguntas(A, I) {
    A.preguntas = []; A.pares = [];
    const sinResolver = (d) => !d.porRegla && d.bloqueante;
    if ((A.revisarCols || []).length) { const items = A.revisarCols.flatMap((h) => h.columnas.map((c) => Object.assign({ hoja: h.hoja }, c))); const falta = A.revisarCols.some((h) => h.faltan.length); A.preguntas.push({ id: 'Q-col', tipo: 'columnas', titulo: falta ? '¿Qué columna indica el área? Revisa estas columnas' : 'Revisa estas columnas', ayuda: (falta ? 'No encontramos la columna de área, departamento o estructura. ' : '') + 'Son columnas nuevas o que pueden significar dos cosas. Elige a qué campo de BeeHuman corresponde cada una (o «No usar»). BeeHuman lo recordará para tu empresa y no volverá a preguntar.', items, faltan: falta, respuesta: null }); }
    const emp = A.decisiones.filter((d) => d.tipo === 'empresa');
    if (emp.length) A.preguntas.push({ id: 'Q-empresa', tipo: 'empresa', titulo: '¿A qué empresa pertenece cada proyecto?', ayuda: 'Tu archivo no trae la empresa de estos proyectos. Elige una para cada uno (o «todos los que faltan»). Se guarda en el proyecto y no se vuelve a preguntar.', miembros: emp.map((d) => d.id), respuesta: 'individual' });
    const resp = A.decisiones.filter((d) => d.tipo === 'tercero' && d.categoria === 'responsable' && sinResolver(d));
    if (resp.length) A.preguntas.push({ id: 'Q-resp', tipo: 'patron', titulo: `¿Los nombres que se repiten dentro de un área son quienes la encabezan?`, ayuda: `Encontramos ${resp.length} nombre(s) que aparecen en varias filas de su área (p. ej. ${resp.slice(0, 2).map((d) => d.titulo).join('; ')}). Si dices que sí, quedan como responsables (si no tienen ficha, pendientes de vincular).`, opciones: [['responsable', 'Sí, son quienes encabezan su área'], ['trabajador', 'No, son trabajadores'], ['uno', 'Revisar uno por uno']], miembros: resp.map((d) => d.id), respuesta: null });
    const jef = A.decisiones.filter((d) => d.tipo === 'jefe' && sinResolver(d));
    if (jef.length) A.preguntas.push({ id: 'Q-jefe', tipo: 'patron', titulo: '¿La columna de jefe indica quién encabeza cada área?', ayuda: `${jef.length} jefe(s) en tu lista. Si dices que sí, cada uno queda como responsable de su área (si también aparece como persona, también trabaja ahí).`, opciones: [['responsable', 'Sí'], ['ignorar', 'No (se conserva solo en el registro)'], ['uno', 'Revisar uno por uno']], miembros: jef.map((d) => d.id), respuesta: null });
    const locM = A.decisiones.filter((d) => d.tipo === 'localidad' && d.propuesta === 'clasificacion' && sinResolver(d));
    if (locM.length) A.preguntas.push({ id: 'Q-locM', tipo: 'patron', titulo: 'Cuando un mismo encargado aparece con varias localidades (o la fila no tiene persona), ¿son puntos de trabajo dentro del área?', ayuda: `${locM.length} caso(s), p. ej. ${locM.slice(0, 3).map((d) => d.localidad).join(', ')}. Sí: se crean como puntos dentro del área. No: solo se registran en el catálogo de localidades.`, opciones: [['clasificacion', 'Sí, son puntos dentro del área'], ['catalogo', 'No, solo registrar la localidad'], ['uno', 'Revisar uno por uno']], miembros: locM.map((d) => d.id), respuesta: null });
    const locU = A.decisiones.filter((d) => d.tipo === 'localidad' && d.propuesta === 'asignacion' && sinResolver(d));
    if (locU.length) A.preguntas.push({ id: 'Q-locU', tipo: 'patron', titulo: 'Cuando una persona tiene su propia localidad, distinta a la del resto de su área, ¿es solo de esa persona?', ayuda: `${locU.length} caso(s), p. ej. ${locU.slice(0, 3).map((d) => d.localidad).join(', ')}.`, opciones: [['asignacion', 'Sí, es solo de esa persona'], ['clasificacion', 'No, es un punto dentro del área'], ['uno', 'Revisar uno por uno']], miembros: locU.map((d) => d.id), respuesta: null });
    // Pares «¿es lo mismo?» (misma clave con otro nombre, nombres que empiezan igual): una sola pregunta con un sí/no por par.
    A.decisiones.filter((d) => (d.tipo === 'alias' || d.tipo === 'nombre_existente') && sinResolver(d)).forEach((d) => A.pares.push({ id: 'PR-' + d.id, tipo: d.tipo, decision: d.id, nodo: d.nodo, a: d.par[0], b: d.par.slice(1).join(' / '), nombres: d.par, respuesta: null }));
    const hechos = new Set();
    A.decisiones.filter((d) => d.tipo === 'localidad').forEach((d) => (d.similares || []).forEach((o) => {
      const k = d.nodo + '|' + [d.localidad, o].sort().join('|'); if (hechos.has(k)) return; hechos.add(k);
      const dO = A.decisiones.find((x) => x.tipo === 'localidad' && x.nodo === d.nodo && x.localidad === o);
      const ya = d.parResp && d.parResp[o] != null;
      if (!ya) A.pares.push({ id: 'PR-' + d.id + '-' + normEnc(o).replace(/\s+/g, ''), tipo: 'localidad', decision: d.id, otra: dO && dO.id, nodo: d.nodo, a: d.localidad, b: o, nombres: [d.localidad, o], respuesta: null });
    }));
    if (A.pares.length) A.preguntas.push({ id: 'Q-pares', tipo: 'pares', titulo: '¿Estos nombres son lo mismo?', ayuda: 'Nombres distintos con la misma clave o que empiezan igual. BeeHuman no los une si no lo confirmas; si dices que sí, se guarda uno y el otro queda como nombre alterno (no se pierde).', pares: A.pares.map((p) => p.id), respuesta: 'individual' });
    resolver(A);
  }

  // Aplica las respuestas: patrón → miembros (salvo excepciones individuales); pares → «mismo» o «distinto».
  function resolver(A) {
    A.preguntas.forEach((q) => {
      if (q.tipo !== 'patron') return;
      q.miembros.forEach((id) => { const d = A.decisiones.find((x) => x.id === id); d.elegido = d.excepcion != null ? d.excepcion : (q.respuesta && q.respuesta !== 'uno' ? q.respuesta : null); });
    });
    A.pares.forEach((p) => {
      const d = A.decisiones.find((x) => x.id === p.decision);
      if (p.tipo === 'alias') d.elegido = p.respuesta == null ? null : (p.respuesta ? 'mismo' : 'distinto');
      else if (p.tipo === 'nombre_existente') d.elegido = p.respuesta == null ? null : (p.respuesta ? 'conservar' : 'distinto');
      else if (p.tipo === 'localidad') { [[d, p.b], [A.decisiones.find((x) => x.id === p.otra), p.a]].forEach(([dx, o]) => { if (!dx) return; dx.parResp = dx.parResp || {}; if (p.respuesta != null) dx.parResp[o] = p.respuesta; else delete dx.parResp[o]; }); }
    });
    // Localidad con par confirmado como «mismo»: la más corta se une a la más larga (la más larga se conserva).
    A.decisiones.filter((d) => d.tipo === 'localidad' && d.parResp).forEach((d) => Object.entries(d.parResp).forEach(([o, mismo]) => { if (mismo && normEnc(d.localidad).length <= normEnc(o).length) d.elegido = 'igual:' + o; }));
  }
  function responder(A, preguntaId, valor, extra) {
    const q = A.preguntas.find((x) => x.id === preguntaId); if (!q) return;
    if (q.tipo === 'pares') { const p = A.pares.find((x) => x.id === extra); if (p) p.respuesta = valor; }
    else if (q.tipo === 'empresa') { const d = A.decisiones.find((x) => x.id === extra); if (d) d.elegido = valor || null; }
    else q.respuesta = valor;
    resolver(A);
  }
  function excepcion(A, decisionId, valor) { const d = A.decisiones.find((x) => x.id === decisionId); if (d) { d.excepcion = valor || null; resolver(A); } }

  // Lo que falta para confirmar: preguntas sin contestar y, en «uno por uno», los casos sin elegir.
  function pendientes(A) {
    const falta = [];
    A.preguntas.forEach((q) => {
      if (q.tipo === 'columnas') { falta.push(q); return; }   // se resuelve eligiendo en la tabla de columnas (vuelve a analizar)
      if (q.tipo === 'empresa') { q.miembros.forEach((id) => { const d = A.decisiones.find((x) => x.id === id); if (!d.elegido) falta.push(d); }); return; }
      if (q.tipo === 'pares') { A.pares.forEach((p) => { if (p.respuesta == null) falta.push(p); }); return; }
      if (!q.respuesta) { falta.push(q); return; }
      if (q.respuesta === 'uno') q.miembros.forEach((id) => { const d = A.decisiones.find((x) => x.id === id); if (!d.elegido) falta.push(d); });
    });
    const enPregunta = new Set(A.preguntas.flatMap((q) => q.miembros || []).concat(A.pares.map((p) => p.decision)));
    A.decisiones.forEach((d) => { if (d.bloqueante && !d.elegido && !d.porRegla && !enPregunta.has(d.id) && d.tipo !== 'localidad') falta.push(d); });
    return falta;
  }
  function numPreguntas(A) { return A.preguntas.length; }

  // Formato canónico (hoja «Estructura» + opcional «Asignaciones»)
  function analizarCanonico(aoa, filaEnc, ctx, archivo, aoaAsig) {
    _ref = 0;
    const A = nuevoAnalisis('canonico', archivo); const I = indiceContexto(ctx);
    const encN = (aoa[filaEnc] || []).map(normEnc); const enc = (aoa[filaEnc] || []).map(limpiar);
    const ix = (n) => encN.indexOf(n);
    const c = { pc: ix('PROYECTO CLAVE'), p: ix('PROYECTO'), e: ix('EMPRESA OPERATIVA'), k: ix('CLAVE'), n: ix('NOMBRE'), kp: ix('CLAVE PADRE'), t: ix('TIPO'), l: ix('LOCALIDAD'), r: ix('RESPONSABLE'), al: ix('ALIAS') };
    const filasN = [];
    aoa.slice(filaEnc + 1).forEach((r, idx) => {
      if (!r || r.every((v) => v === '' || v == null)) return;
      const crudo = { __n: filaEnc + idx + 2 }; enc.forEach((h, i) => { if (h) crudo[h] = r[i] ?? ''; });
      A.filas.push(crudo);
      const v = (i) => i >= 0 ? limpiar(r[i]) : '';
      if (!v(c.k) || !v(c.n) || (!v(c.pc) && !v(c.p))) { A.errores.push(`Fila ${crudo.__n}: faltan PROYECTO_CLAVE/PROYECTO, CLAVE o NOMBRE.`); return; }
      const tipo = normEnc(v(c.t)).toLowerCase().replace('area', 'area');
      const tipoOk = { area: 'area', 'área': 'area', actividad: 'actividad', localidad: 'localidad', grupo: 'grupo', '': 'area' }[tipo];
      if (tipoOk === undefined) A.errores.push(`Fila ${crudo.__n}: TIPO «${v(c.t)}» no válido (área, actividad, localidad o grupo).`);
      filasN.push({ n: crudo.__n, pc: v(c.pc), p: v(c.p) || v(c.pc), e: v(c.e), k: v(c.k), nom: mayus(v(c.n)), kp: v(c.kp), tipo: tipoOk || 'area', loc: mayus(v(c.l)), resp: v(c.r), alias: v(c.al) });
    });
    // Orden padre → hijo por número de segmentos y presencia del padre.
    const pend = filasN.slice(); const hechos = new Set(); let vueltas = 0;
    while (pend.length && vueltas++ < 20) {
      for (let i = pend.length - 1; i >= 0; i--) {
        const f = pend[i]; const P = registrarProyecto(A, I, f.p, f.e, f.pc || null);
        const kPadre = f.kp ? P.key + '|' + claveComparable(f.kp) : null;
        if (kPadre && !A.nodos.has(kPadre) && !I.nodo.has(kPadre)) continue;
        let padre = kPadre ? A.nodos.get(kPadre) : null;
        if (kPadre && !padre) { const ex = I.nodo.get(kPadre); padre = registrarNodo(A, I, P, ex.clave, ex.nombre, null, ex.nivel, ex.tipo, false); padre.soloReferencia = true; }
        const N = registrarNodo(A, I, P, f.k, f.nom, padre ? padre.key : null, padre ? padre.nivel + 1 : 1, f.tipo, false);
        if (f.loc) N.localidad = f.loc;
        if (f.alias) f.alias.split(/[;|]/).map(mayus).filter(Boolean).forEach((a) => { N.aliasCanon = N.aliasCanon || new Set(); N.aliasCanon.add(a); });
        if (f.resp) {
          const porNum = (ctx.personal || []).find((p) => String(p.numero_interno_trabajador || '').trim() === f.resp);
          const b = porNum ? { estado: 'si', persona: porNum } : buscarPersona(I, f.resp);
          N.respCanon = (b.estado === 'si') ? { personal_id: b.persona.id, nombre: b.persona.nombre_completo } : { externo: mayus(f.resp) };
          if (b.estado !== 'si') decision(A, { tipo: 'responsable_canon', titulo: `${f.k} ${f.nom}: responsable «${f.resp}»`, detalle: b.estado === 'parcial' ? 'Coincidencia parcial con ' + b.persona.nombre_completo : 'No hay ficha con ese número interno o nombre.', opciones: [['externo', 'Registrar como responsable sin ficha (texto)'], ['ninguno', 'Sin responsable']].concat(b.estado === 'parcial' ? [['persona', 'Es ' + b.persona.nombre_completo]] : []), propuesta: 'externo', bloqueante: true, nodo: N.key, persona: b.persona ? b.persona.id : null });
        }
        hechos.add(f.n); pend.splice(i, 1);
      }
    }
    pend.forEach((f) => A.errores.push(`Fila ${f.n}: el nivel padre ${f.kp} no existe ni en el archivo ni en BeeHuman.`));
    if (aoaAsig && aoaAsig.length > 1) analizarAsignacionesCanon(A, I, aoaAsig, ctx);
    decisionesEmpresa(A, ctx);
    return A;
  }
  function analizarAsignacionesCanon(A, I, aoa, ctx) {
    const encN = (aoa[0] || []).map(normEnc); const ix = (n) => encN.indexOf(n);
    const c = { ni: ix('NUMERO INTERNO'), pc: ix('PROYECTO CLAVE'), k: ix('CLAVE'), t: ix('TIPO'), d: ix('DESDE'), h: ix('HASTA'), l: ix('LOCALIDAD') };
    aoa.slice(1).forEach((r, idx) => {
      if (!r || r.every((v) => v === '' || v == null)) return;
      const v = (i) => i >= 0 ? limpiar(r[i]) : ''; const n = idx + 2;
      const per = (ctx.personal || []).find((p) => String(p.numero_interno_trabajador || '').trim() === v(c.ni));
      if (!per) { A.errores.push(`Asignaciones fila ${n}: no hay persona con número interno «${v(c.ni)}».`); return; }
      const key = claveComparable(v(c.pc)) + '|' + claveComparable(v(c.k));
      if (!A.nodos.has(key) && !I.nodo.has(key)) { A.errores.push(`Asignaciones fila ${n}: el nivel ${v(c.pc)} / ${v(c.k)} no existe.`); return; }
      const tipo = (normEnc(v(c.t)).toLowerCase() || 'principal');
      if (!['principal', 'adicional', 'temporal'].includes(tipo)) { A.errores.push(`Asignaciones fila ${n}: TIPO «${v(c.t)}» no válido.`); return; }
      if (tipo === 'temporal' && !v(c.h)) { A.errores.push(`Asignaciones fila ${n}: una asignación temporal necesita HASTA.`); return; }
      A.asignacionesCanon.push({ n, personal_id: per.id, nombre: per.nombre_completo, nodo: key, tipo, desde: aIso(v(c.d)), hasta: aIso(v(c.h)), loc: mayus(v(c.l)) });
    });
  }
  function aIso(t) { const s = limpiar(t); if (!s) return null; let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`; m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; return null; }

  // ------------------------------------------------------------- validación y plan

  // Dos responsables vigentes en un mismo nivel no están permitidos: se revisa con las decisiones actuales.
  function conflictos(A) {
    const out = []; const porNodo = new Map();
    A.valores.forEach((V) => { const e = V.decision.elegido || (V.decision.bloqueante ? null : V.decision.propuesta); if (e === 'responsable' || e === 'responsable_y_trabajador') { if (!porNodo.has(V.nodo)) porNodo.set(V.nodo, []); porNodo.get(V.nodo).push(V.texto); } });
    porNodo.forEach((lista, k) => { const N = A.nodos.get(k); if (lista.length > 1) out.push(`${N.clave} ${N.nombre}: ${lista.length} responsables (${lista.join(', ')}). Solo puede haber uno vigente; marca a los demás como trabajadores.`); });
    return out;
  }

  const TXT_CAT = { duplicada: 'Fila duplicada (se cuenta una vez)', asignacion: 'Asignación de trabajador (con ficha)', pendiente_trabajador: 'Trabajador pendiente de vincular', responsable: 'Responsable del nivel (con ficha)', pendiente_responsable: 'Responsable pendiente de vincular', grupo: 'Grupo sin responsable', subnivel: 'Subnivel / clasificación', nivel: 'Nivel (fila sin encargado o subnivel con clave)', ignorado: 'Ignorado (solo en el registro)', sin_destino: 'SIN DESTINO' };
  const TXT_LOC = { nivel: 'localidad del nivel', particular: 'localidad particular de la persona', clasificacion: 'clasificación del nivel (subnivel)', catalogo: 'solo en el catálogo', ignorada: 'ignorada' };

  function construirPlan(A, ctx, opciones) {
    opciones = opciones || {};
    const I = indiceContexto(ctx);
    const limpia = (f) => { const o = {}; Object.keys(f).forEach((k) => { if (k === '__n' || !k.startsWith('__')) o[k === '__n' ? 'fila' : k] = f[k]; }); return o; };
    const plan = { archivo: A.archivo, formato: A.formato, filas: A.filas.map(limpia), decisiones: [], resumen: { fuente_por_nivel: {}, columnas_monto: A.columnasMonto, localidades_comunes: A.locComunes || [], traza: [], conciliacion: {} }, localidades: [], proyectos: [], nodos: [], alias: [], responsables: [], asignaciones: [], pendientes: [] };
    const locRef = new Map();
    const usarLoc = (nombre) => { const k = normEnc(nombre); if (!k) return null; if (!locRef.has(k)) { const r = ref('L'); locRef.set(k, r); plan.localidades.push({ ref: r, nombre: mayus(nombre), existe: I.loc.has(k) }); } return locRef.get(k); };
    const elegido = (d) => d ? (d.elegido || (d.bloqueante ? d.propuesta : d.propuesta)) : null;
    A.decisiones.forEach((d) => { const e = d.elegido || d.propuesta; plan.decisiones.push({ id: d.id, tipo: d.tipo, titulo: d.titulo, elegido: e, texto: ((d.opciones || []).find((o) => o[0] === e) || [])[1] || e, confirmada: !!d.elegido }); });
    const info = new Map(); // ref → {clave, nombre, proyecto}
    const fuenteNivel = (P, clave) => (P.clave || '') + ' / ' + clave;

    // Proyectos
    A.proyectos.forEach((P) => {
      const dist = elegido(P.decision) === 'distinto';
      const empresa_id = P.empresa_id || (P.decEmpresa ? P.decEmpresa.elegido : null) || null;
      P._nombreFinal = P.existente && !dist ? P.existente.nombre : P.nombre;
      if (P.existente && !dist) {
        const pendEmp = !empresa_id && !P.existente.empresa_id ? P.empresaPendiente : null;
        const cambia = (!P.existente.clave && P.clave) || (empresa_id && empresa_id !== P.existente.empresa_id) || (pendEmp && pendEmp !== P.existente.empresa_pendiente);
        plan.proyectos.push({ ref: P.ref, id: P.existente.id, clave: P.clave, nombre: P.existente.nombre, empresa_id, empresa_pendiente: pendEmp, accion: cambia ? 'actualizar' : 'referencia' });
      } else plan.proyectos.push({ ref: P.ref, clave: dist ? P.clave + '·B' : P.clave, nombre: P.nombre, empresa_id, empresa_pendiente: empresa_id ? null : P.empresaPendiente, accion: 'crear' });
    });

    // Niveles del archivo (padre → hijo); misma clave con otro nombre según la decisión (alias / renombrar / distinto)
    const ordenados = [...A.nodos.values()].sort((a, b) => a.nivel - b.nivel);
    const extra = []; const refPorKey = new Map();
    ordenados.forEach((N) => {
      const P = A.proyectos.get(N.proyKey);
      const padreRef = N.padreKey ? refPorKey.get(N.padreKey) : null;
      const locR = N.localidad ? usarLoc(N.localidad) : null;
      const nombres = [...N.nombres];
      const dEx = elegido(N.decExistente), dAl = elegido(N.decAlias);
      if (N.existente && dEx !== 'distinto') {
        const renombrar = dEx === 'renombrar';
        const cambia = renombrar || (locR && N.existente.localidad_id == null) || (N.tipo && N.tipo !== N.existente.tipo && !N.soloReferencia && A.formato === 'canonico');
        const nombre = renombrar ? nombres[0] : N.existente.nombre;
        plan.nodos.push({ ref: N.ref, id: N.existente.id, proyecto_ref: P.ref, clave: N.existente.clave, nombre, tipo: A.formato === 'canonico' ? N.tipo : null, localidad_ref: N.existente.localidad_id ? null : locR, renombrar, accion: cambia ? 'actualizar' : 'referencia' });
        const alterno = renombrar ? [N.existente.nombre] : [];
        nombres.forEach((x) => { if (normEnc(x) !== normEnc(nombre)) alterno.push(x); });
        if (dAl === 'distinto') alterno.length = renombrar ? 1 : 0;
        alterno.forEach((t) => plan.alias.push({ nodo_ref: N.ref, texto: t, fuente: A.archivo || 'importación' }));
        info.set(N.ref, { clave: N.existente.clave, nombre, proyecto: P._nombreFinal, id: N.existente.id });
      } else {
        const clave = N.existente ? N.clave + '·B' : N.clave;
        plan.nodos.push({ ref: N.ref, proyecto_ref: P.ref, padre_ref: padreRef, nivel: N.nivel, clave, nombre: nombres[0], tipo: N.tipo, localidad_ref: locR, accion: 'crear' });
        info.set(N.ref, { clave, nombre: nombres[0], proyecto: P._nombreFinal });
        if (dAl === 'distinto') nombres.slice(1).forEach((x, i) => { const r = ref('N'); const c2 = N.clave + '·' + String.fromCharCode(66 + i + (N.existente ? 1 : 0)); extra.push({ ref: r, proyecto_ref: P.ref, padre_ref: padreRef, nivel: N.nivel, clave: c2, nombre: x, tipo: N.tipo, localidad_ref: locR, accion: 'crear' }); info.set(r, { clave: c2, nombre: x, proyecto: P._nombreFinal }); N._extraPorNombre = N._extraPorNombre || new Map(); N._extraPorNombre.set(x, r); });
        else nombres.slice(1).forEach((x) => plan.alias.push({ nodo_ref: N.ref, texto: x, fuente: A.archivo || 'importación' }));
      }
      if (N.aliasCanon) N.aliasCanon.forEach((t) => plan.alias.push({ nodo_ref: N.ref, texto: t, fuente: A.archivo || 'importación' }));
      refPorKey.set(N.key, N.ref);
      plan.resumen.fuente_por_nivel[fuenteNivel(P, N.clave)] = { filas: N.fuente.filas, hc: N.fuente.hc, montos: N.fuente.montos };
      if (N.respCanon) {
        const dR = A.decisiones.find((d) => d.tipo === 'responsable_canon' && d.nodo === N.key); const e = elegido(dR);
        if (e === 'ninguno') { /* sin responsable */ }
        else if (e === 'persona') plan.responsables.push({ nodo_ref: N.ref, personal_id: dR.persona, reemplazar: !!opciones.reemplazarResponsables });
        else if (N.respCanon.personal_id) plan.responsables.push({ nodo_ref: N.ref, personal_id: N.respCanon.personal_id, reemplazar: !!opciones.reemplazarResponsables });
        else plan.pendientes.push({ nodo_ref: N.ref, texto: N.respCanon.externo, rol: 'responsable', tambien_trabaja: false, filas: [], fuente: [] });
      }
    });
    plan.nodos.push(...extra);
    const nuevoNodo = (N, clave, nombre, tipo, locR) => {
      const P = A.proyectos.get(N.proyKey); const r = ref('N');
      clave = clave.slice(0, 40);
      const ex = I.nodo.get(P.key + '|' + claveComparable(clave));
      if (ex) { plan.nodos.push({ ref: r, id: ex.id, proyecto_ref: P.ref, clave: ex.clave, nombre: ex.nombre, accion: 'referencia' }); info.set(r, { clave: ex.clave, nombre: ex.nombre, proyecto: P._nombreFinal, id: ex.id }); return r; }
      plan.nodos.push({ ref: r, proyecto_ref: P.ref, padre_ref: N.ref, nivel: N.nivel + 1, clave, nombre, tipo, localidad_ref: locR || null, accion: 'crear' });
      info.set(r, { clave, nombre, proyecto: P._nombreFinal }); return r;
    };
    const slug = (t) => normEnc(t).replace(/\s+/g, '');

    // Localidades: primero las decisiones directas; después las «igual:X» (usan el destino de X).
    const locRes = new Map(); const kLoc = (nodo, L) => nodo + '||' + L;
    const locDecs = A.decisiones.filter((d) => d.tipo === 'localidad');
    const subLoc = new Map();
    const aplicar = (d, e, L) => {
      const N = A.nodos.get(d.nodo);
      if (e === 'asignacion') return { modo: 'particular', loc_ref: usarLoc(L), nombre: L };
      if (e === 'clasificacion') {
        const k = N.key + '|LOC|' + normEnc(L);
        if (!subLoc.has(k)) { const lr = usarLoc(L); const P = A.proyectos.get(N.proyKey); const clave = N.clave + '-' + slug(L); subLoc.set(k, { r: nuevoNodo(N, clave, L, 'localidad', lr), lr, clave }); plan.resumen.fuente_por_nivel[fuenteNivel(P, clave.slice(0, 40))] = { filas: d.filas.length, hc: null, montos: {} }; }
        const x = subLoc.get(k); return { modo: 'clasificacion', nodo_ref: x.r, loc_ref: x.lr, nombre: L };
      }
      if (e === 'catalogo') { usarLoc(L); return { modo: 'catalogo', nombre: L }; }
      return { modo: 'ignorada', nombre: L };
    };
    locDecs.forEach((d) => { const e = elegido(d); if (!String(e).startsWith('igual:')) locRes.set(kLoc(d.nodo, d.localidad), aplicar(d, e, d.localidad)); });
    locDecs.forEach((d) => {
      const e = elegido(d); if (!String(e).startsWith('igual:')) return;
      const X = e.slice(6); const dX = locDecs.find((x) => x.nodo === d.nodo && x.localidad === X);
      let res = locRes.get(kLoc(d.nodo, X));
      if (!res) { const eX = elegido(dX); res = aplicar(dX || d, String(eX).startsWith('igual:') ? 'clasificacion' : eX, X); locRes.set(kLoc(d.nodo, X), res); }
      if (res.nodo_ref) plan.alias.push({ nodo_ref: res.nodo_ref, texto: d.localidad, fuente: A.archivo || 'importación' });
      locRes.set(kLoc(d.nodo, d.localidad), Object.assign({}, res, { igualA: X, nombre: d.localidad }));
    });
    const locDeFila = (f) => {
      if (!f.__loc) return null;
      if (f.__locParticular) return { modo: 'particular', loc_ref: usarLoc(f.__loc), nombre: f.__loc };
      const r = locRes.get(kLoc(f.__nodo, f.__loc)); if (r) return r;
      const N = A.nodos.get(f.__nodo); if (N && N.localidad === f.__loc) return { modo: 'nivel', nombre: f.__loc };
      return null;
    };

    // Traza por fila
    const traza = new Map();
    A.filas.forEach((f) => {
      const lf = locDeFila(f); const N = f.__nodo ? A.nodos.get(f.__nodo) : null;
      const P = N ? A.proyectos.get(N.proyKey) : null;
      const base = N ? (lf && lf.nodo_ref ? lf.nodo_ref : refPorKey.get(N.key)) : null;
      traza.set(f.__n, { n: f.__n, fila: f.__fila || f.__n, hoja: f.__hoja || '', dup: f.__duplicada, persona0: f.__persona, proyecto: f.__proy || '', estructura: f.__est || '', encargado: f.__ter || '', loc: f.__loc || '', nota: f.__nota || '', destino: base, cat: N ? 'nivel' : 'sin_destino', persona: '', locTxt: lf ? (lf.igualA ? `${lf.nombre} → «${lf.igualA}» (${TXT_LOC[lf.modo]})` : `${lf.nombre} (${TXT_LOC[lf.modo]})`) : '', decisiones: [], proyFinal: P ? P._nombreFinal : '' });
    });
    const marcar = (n, campos) => Object.assign(traza.get(n), campos);
    locDecs.forEach((d) => d.filas.forEach((n) => traza.get(n) && traza.get(n).decisiones.push(d.id)));

    // Valores de III
    const hijos = new Map();
    A.valores.forEach((V) => {
      const e = elegido(V.decision); const N = A.nodos.get(V.nodo); const Nref = refPorKey.get(N.key);
      V.filas.forEach((n) => traza.get(n).decisiones.push(V.decision.id));
      const filasV = V.filas.map((n) => A.filas.find((f) => f.__n === n));
      if (e === 'grupo' || e === 'subnivel') {
        const k = N.key + '|' + V.texto;
        if (!hijos.has(k)) {
          const tipo = e === 'grupo' ? 'grupo' : (I.loc.has(normEnc(V.texto)) || V.loc.has(V.texto) ? 'localidad' : 'actividad');
          const r = nuevoNodo(N, N.clave + '-' + slug(V.texto), V.texto, tipo, tipo === 'localidad' ? usarLoc(V.texto) : null);
          hijos.set(k, r);
          plan.resumen.fuente_por_nivel[fuenteNivel(A.proyectos.get(N.proyKey), info.get(r).clave)] = { filas: V.filas.length, hc: V.hc, montos: {} };
        }
        V.filas.forEach((n) => marcar(n, { destino: hijos.get(k), cat: e === 'grupo' ? 'grupo' : 'subnivel' }));
        return;
      }
      if (e === 'ignorar') { V.filas.forEach((n) => marcar(n, { cat: 'ignorado' })); return; }
      if (e === 'responsable' || e === 'responsable_y_trabajador') {
        const tambien = e === 'responsable_y_trabajador';
        if (V.persona) {
          plan.responsables.push({ nodo_ref: Nref, personal_id: V.persona.id, reemplazar: !!opciones.reemplazarResponsables });
          if (tambien) { const ya = I.principal.get(V.persona.id); if (!(ya && N.existente && ya.nodo_id === N.existente.id)) plan.asignaciones.push({ personal_id: V.persona.id, nodo_ref: Nref, tipo: ya && !opciones.cerrarPrincipal ? 'adicional' : 'principal', cerrar_principal: !!opciones.cerrarPrincipal }); }
          V.filas.forEach((n) => marcar(n, { cat: 'responsable', persona: V.persona.nombre_completo + (tambien ? ' (también trabaja)' : ''), responsableDe: Nref }));
        } else {
          plan.pendientes.push({ nodo_ref: Nref, texto: V.texto, rol: 'responsable', tambien_trabaja: tambien, filas: V.filas, fuente: filasV.map(limpia), hc_fuente: V.hc });
          V.filas.forEach((n) => marcar(n, { cat: 'pendiente_responsable', persona: 'Pendiente de vincular' + (tambien ? ' (también trabaja)' : ''), responsableDe: Nref }));
        }
        return;
      }
      // trabajador: agrupado por destino (nivel, o subnivel de clasificación de su localidad)
      const grupos = new Map();
      V.filas.forEach((n) => { const t = traza.get(n); const k = t.destino || Nref; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(n); });
      let primera = true;
      grupos.forEach((ns, destRef) => {
        const f0 = A.filas.find((f) => f.__n === ns[0]); const lf = locDeFila(f0);
        const locR = lf && lf.modo === 'particular' ? lf.loc_ref : null;
        if (V.persona) {
          const ya = I.principal.get(V.persona.id);
          const tipo = !primera ? 'adicional' : (ya && !opciones.cerrarPrincipal ? 'adicional' : 'principal');
          if (!(ya && N.existente && ya.nodo_id === N.existente.id && primera)) plan.asignaciones.push({ personal_id: V.persona.id, nodo_ref: destRef, tipo, cerrar_principal: !!opciones.cerrarPrincipal && primera, localidad_ref: locR });
          ns.forEach((n) => marcar(n, { cat: 'asignacion', persona: V.persona.nombre_completo + (tipo === 'adicional' ? ' (adicional)' : '') }));
        } else {
          plan.pendientes.push({ nodo_ref: destRef, texto: V.texto, rol: 'trabajador', tambien_trabaja: false, localidad_ref: locR, filas: ns, fuente: ns.map((n) => limpia(A.filas.find((f) => f.__n === n))), hc_fuente: grupos.size === 1 ? V.hc : null });
          ns.forEach((n) => marcar(n, { cat: 'pendiente_trabajador', persona: 'Pendiente de vincular' }));
        }
        primera = false;
      });
    });

    // Jefes (lista de personal): responsable del área solo si se confirmó; si hay varios en un área, el más frecuente.
    const porNodoJ = new Map(); (A.jefes || []).forEach((J) => { if (elegido(J.decision) !== 'responsable') return; if (!porNodoJ.has(J.nodo)) porNodoJ.set(J.nodo, []); porNodoJ.get(J.nodo).push(J); });
    porNodoJ.forEach((js, k) => {
      js.sort((a, b) => b.filas.length - a.filas.length); const J = js[0]; const N = A.nodos.get(k); const Nref = refPorKey.get(k);
      if (js.length > 1) A.avisos.push(`${N.clave} ${N.nombre}: ${js.length} jefes distintos; se toma «${J.texto}» (el más frecuente). Los demás quedan en el registro.`);
      const b = buscarPersona(I, J.texto);
      if (b.estado === 'si') plan.responsables.push({ nodo_ref: Nref, personal_id: b.persona.id, reemplazar: !!opciones.reemplazarResponsables });
      else plan.pendientes.push({ nodo_ref: Nref, texto: J.texto, rol: 'responsable', tambien_trabaja: false, filas: J.filas, fuente: J.filas.map((n) => limpia(A.filas.find((f) => f.__n === n))) });
      js.forEach((Jx) => Jx.filas.forEach((n) => { const t = traza.get(n); if (t) t.jefe = Jx.texto + (Jx === J ? (b.estado === 'si' ? ' (responsable)' : ' (responsable pendiente de vincular)') : ' (no se tomó)'); }));
    });
    // Filas duplicadas: mismo destino que su original, contadas una vez.
    traza.forEach((t) => { if (t.dup == null) return; const o = [...traza.values()].find((x) => x.hoja === t.hoja && x.fila === t.dup); if (o) Object.assign(t, { destino: o.destino, cat: 'duplicada', persona: o.persona, locTxt: o.locTxt }); });
    // Asignaciones del formato canónico
    A.asignacionesCanon.forEach((x) => {
      const nodoRef = refPorKey.get(x.nodo) || (() => { const ex = I.nodo.get(x.nodo); const r = ref('N'); plan.nodos.push({ ref: r, id: ex.id, accion: 'referencia', clave: ex.clave }); refPorKey.set(x.nodo, r); info.set(r, { clave: ex.clave, nombre: ex.nombre }); return r; })();
      const ya = I.principal.get(x.personal_id);
      plan.asignaciones.push({ personal_id: x.personal_id, nodo_ref: nodoRef, tipo: x.tipo === 'principal' && ya && !opciones.cerrarPrincipal ? 'adicional' : x.tipo, cerrar_principal: !!opciones.cerrarPrincipal, desde: x.desde, hasta: x.hasta, localidad_ref: x.loc ? usarLoc(x.loc) : null });
    });
    const vistos = new Set(); plan.responsables = plan.responsables.filter((r) => { if (vistos.has(r.nodo_ref)) return false; vistos.add(r.nodo_ref); return true; });

    // Traza final y conciliación
    const etq = (r) => { const x = info.get(r); return x ? `${x.clave} ${x.nombre}` : ''; };
    plan.resumen.traza = [...traza.values()].sort((a, b) => a.n - b.n).map((t) => ({
      'Hoja': t.hoja, 'Fila': t.fila, 'Persona (archivo)': t.persona0 || '', 'Proyecto (archivo)': t.proyecto, 'Estructura II (archivo)': t.estructura, 'Encargado III (archivo)': t.encargado, 'Localidad (archivo)': t.loc, 'Nota del archivo': t.nota,
      'Proyecto en BeeHuman': t.proyFinal, 'Nivel destino en BeeHuman': t.destino ? etq(t.destino) : '', 'Qué se crea': TXT_CAT[t.cat] + (t.responsableDe ? ' de ' + etq(t.responsableDe) : ''), 'Persona': t.persona, 'Responsable del área': t.jefe || '', 'Localidad en BeeHuman': t.locTxt, 'Decisiones': t.decisiones.join(', ') }));
    const cuenta = {}; traza.forEach((t) => { cuenta[t.cat] = (cuenta[t.cat] || 0) + 1; });
    plan.resumen.conciliacion = { filas_archivo: A.filas.length, con_destino: [...traza.values()].filter((t) => t.destino).length, sin_destino: [...traza.values()].filter((t) => !t.destino).length, por_tipo: Object.fromEntries(Object.entries(cuenta).map(([k, v]) => [TXT_CAT[k], v])) };
    // Plantilla de BeeHuman: cada fila válida ES un nivel; solo las filas con error quedan sin destino.
    if (A.formato === 'canonico') { const malas = new Set(A.errores.map((e) => (/^Fila (\d+)/.exec(e) || [])[1]).filter(Boolean)); plan.resumen.conciliacion = { filas_archivo: A.filas.length, con_destino: A.filas.length - malas.size, sin_destino: malas.size, por_tipo: { 'Nivel de la plantilla': A.filas.length - malas.size } }; }
    // Lo que ya existe no se vuelve a crear (reimportación sin cambios = 0 cambios).
    const idDe = (r) => (info.get(r) || {}).id;
    plan.pendientes = plan.pendientes.filter((p) => { const id = idDe(p.nodo_ref); return !(id && I.pend.has(id + '|' + normEnc(p.texto) + '|' + p.rol)); });
    // Decisión de Erik (28-dic): la estructura describe la ORGANIZACIÓN. Las personas sin ficha no se cargan como pendientes;
    // se colocan en su nivel cuando se carga su ficha (columna «Nivel de estructura» de la importación de personal).
    // Solo se ligan las personas que YA tienen ficha. opciones.crearPendientes = true conserva el comportamiento anterior.
    if (opciones.crearPendientes === false) {
      plan.resumen.sin_ficha_no_cargadas = plan.pendientes.map((p) => ({ texto: p.texto, rol: p.rol }));
      plan.resumen.traza.forEach((t) => { if (/pendiente de vincular/.test(t['Qué se crea'] || '')) t['Qué se crea'] = 'Persona sin ficha: no se carga (se coloca al cargar su ficha)'; });
      if (plan.resumen.conciliacion && plan.resumen.conciliacion.por_tipo) { const pt = plan.resumen.conciliacion.por_tipo; let n = 0; ['Trabajador pendiente de vincular', 'Responsable pendiente de vincular'].forEach((k) => { n += pt[k] || 0; delete pt[k]; }); if (n) pt['Persona sin ficha (no se carga)'] = n; }
      plan.pendientes = [];
    }
    plan.responsables = plan.responsables.filter((r) => { const id = idDe(r.nodo_ref); const ex = id && I.resp.get(id); return !(ex && ex.personal_id && ex.personal_id === r.personal_id); });
    plan.asignaciones = plan.asignaciones.filter((a) => { const id = idDe(a.nodo_ref); return !(id && I.asig.has(a.personal_id + '|' + id)); });
    const yaAlias = (r, t) => { const id = idDe(r); return id && (I.alias.get(id) || new Set()).has(normEnc(t)); };
    plan.alias = plan.alias.filter((a) => !yaAlias(a.nodo_ref, a.texto));
    // Lo que el cliente decidió en esta importación se recuerda (solo para este cliente).
    plan.reglas = [];
    const addR = (tipo, contexto, origen, destino) => plan.reglas.push({ tipo, contexto, origen, destino });
    A.decisiones.forEach((d) => {
      if (d.porRegla || !d.elegido) return;
      if (d.tipo === 'tercero' && d.categoria === 'responsable') { const V = A.valores.find((v) => v.key === d.valor); addR('tercero', V.nodo, normEnc(V.texto), { decision: d.elegido }); }
      if (d.tipo === 'jefe') addR('tercero', d.nodo, 'JEFE|' + normEnc(d.texto), { decision: d.elegido });
      if (d.tipo === 'localidad') addR('localidad', d.nodo, normEnc(d.localidad), { decision: d.elegido });
    });
    A.pares.forEach((p) => { if (p.respuesta != null) addR('par', p.nodo, p.nombres.map(normEnc).sort().join('|'), { mismo: !!p.respuesta }); });
    Object.entries(A.reglasColumnaNuevas || {}).forEach(([enc, campo]) => addR('columna', 'estructura', normEnc(enc), { campo: campo == null ? null : campo }));
    plan._info = info;
    return plan;
  }

  function resumenPlan(plan) {
    const c = (arr, a) => arr.filter((x) => x.accion === a).length;
    return { proyectosNuevos: c(plan.proyectos, 'crear'), proyectosActualizados: c(plan.proyectos, 'actualizar'), proyectosSinCambio: c(plan.proyectos, 'referencia'),
      nivelesNuevos: c(plan.nodos, 'crear'), nivelesActualizados: c(plan.nodos, 'actualizar'), nivelesSinCambio: c(plan.nodos, 'referencia'),
      alias: plan.alias.length, localidades: plan.localidades.filter((l) => !l.existe).length, responsables: plan.responsables.length, asignaciones: plan.asignaciones.length,
      pendientesTrabajador: plan.pendientes.filter((p) => p.rol === 'trabajador').length, pendientesResponsable: plan.pendientes.filter((p) => p.rol === 'responsable').length,
      pendientesSinFicha: plan.pendientes.filter((p) => p.rol === 'trabajador').length, reglas: (plan.reglas || []).length,
      proyectosEmpresaPendiente: plan.proyectos.filter((p) => !p.empresa_id && p.empresa_pendiente).length };
  }

  // Explicación en lenguaje llano de lo detectado y del resultado (paso 1 de la simulación y hoja «Resumen» del Excel).
  function explicar(A, plan) {
    const R = resumenPlan(plan); const out = [];
    const sf = (plan.resumen && plan.resumen.sin_ficha_no_cargadas) || [];
    if (sf.length) out.push(`Personas: ${sf.length} nombre(s) del archivo no tienen ficha en BeeHuman y no se cargan; se colocarán en su nivel cuando cargues su ficha.`);
    const usadas = (A.hojas || []).filter((h) => h.usada), otras = (A.hojas || []).filter((h) => !h.usada);
    if (A.hojas && A.hojas.length) out.push(`Hojas: usamos ${usadas.map((h) => `«${h.nombre}» (${h.tipo})`).join(', ') || 'ninguna'}${otras.length ? `; no usamos ${otras.map((h) => `«${h.nombre}» (${h.tipo})`).join(', ')}` : ''}.`);
    Object.entries(A.mapeoAplicado || {}).forEach(([hoja, m]) => out.push(`Columnas reconocidas en «${hoja}»: ${Object.entries(m).map(([c, e]) => `${ETQ_CAMPO[c] || c} ← «${e}»`).join(', ')}.`));
    const sinUso = usadas.flatMap((h) => (h.rec && h.rec.sinUso) || []); if (sinUso.length) out.push(`Columnas que se conservan en el registro sin usarse: ${sinUso.map((x) => '«' + x + '»').join(', ')}.`);
    const proy = [...A.proyectos.values()]; const exist = proy.filter((p) => p.existente).length;
    out.push(`${A.filas.length} filas de ${proy.length} proyecto(s) (${exist} ya existen en BeeHuman${proy.length - exist ? `, ${proy.length - exist} nuevos` : ''}) y ${A.nodos.size} área(s).`);
    const pend = proy.filter((p) => p.empresaPendiente && !p.empresa_id); const deArchivo = proy.filter((p) => p.empresaTexto && p.empresa_id).length;
    if (deArchivo || pend.length) out.push(`Empresa operativa: ${deArchivo} proyecto(s) la toman del archivo${pend.length ? `; ${pend.length} quedan «por completar» porque ${[...new Set(pend.map((p) => '«' + p.empresaPendiente + '»'))].join(', ')} no está registrada en Empresas (no se inventa y no se bloquea lo demás)` : ''}.`);
    const conFicha = A.valores.filter((v) => v.persona && (v.decision.elegido === 'trabajador' || v.esPersonaLista)).length;
    const auto = A.valores.filter((v) => !v.persona && ['sin_ficha', 'persona_lista'].includes(v.decision.categoria)).length;
    const grupos = A.valores.filter((v) => v.decision.categoria === 'grupo').length;
    out.push(`Personas: ${conFicha} con ficha (se asignan solas) y ${auto} sin ficha (quedan pendientes de vincular, sin preguntar). Grupos reconocidos: ${grupos}.`);
    const porRegla = A.decisiones.filter((d) => d.porRegla).length; if (porRegla) out.push(`Ya lo sabíamos: ${porRegla} decisión(es) se tomaron de importaciones anteriores de este cliente.`);
    out.push(`Preguntas para ti: ${A.preguntas.length}${A.preguntas.length ? ' (' + A.preguntas.map((q) => q.titulo.replace(/\?.*$/, '?')).join(' · ') + ')' : ''}.`);
    const creados = plan.nodos.filter((n) => n.accion === 'crear'); const base = creados.filter((n) => !n.padre_ref).length;
    out.push(`Se crearán ${creados.length} área(s) (${base} principales y ${creados.length - base} dentro de ellas), ${R.localidades} localidad(es) nueva(s) en el catálogo, ${R.responsables} responsable(s) y ${R.asignaciones} asignación(es) con ficha, y ${R.pendientesTrabajador + R.pendientesResponsable} pendiente(s) de vincular.`);
    const c = plan.resumen.conciliacion;
    out.push(`Conciliación: ${c.filas_archivo} filas → ${c.con_destino} con destino en BeeHuman, ${c.sin_destino} sin destino${c.sin_destino ? ' (reportadas como errores)' : ''}.`);
    return out;
  }

  // Libro de conciliación (SheetJS): Resumen, Traza por fila, Niveles, Pendientes, Localidades, Decisiones.
  function libroConciliacion(XLSX, A, plan) {
    const wb = XLSX.utils.book_new(); const info = plan._info || new Map();
    const etq = (r) => { const x = info.get(r); return x ? `${x.clave} ${x.nombre}` : ''; };
    const loc = (r) => r ? (plan.localidades.find((l) => l.ref === r) || {}).nombre || '' : '';
    const proy = (r) => (plan.proyectos.find((p) => p.ref === r) || {}).nombre || '';
    const hoja = (nombre, filas) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas.length ? filas : [{ '': 'Sin registros' }]), nombre);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Conciliación de la importación de estructura · BeeHuman'], ['Archivo', A.archivo || ''], ['Generado', new Date().toISOString().replace('T', ' ').slice(0, 16)], ['Decisiones por confirmar', pendientes(A).length + (pendientes(A).length ? ' (aún no se puede confirmar)' : ' (listo para confirmar)')], [], ['Qué encontramos y qué se guardará']].concat(explicar(A, plan).map((t) => [t])).concat([[], ['Conciliación por tipo de destino', 'Filas']]).concat(Object.entries(plan.resumen.conciliacion.por_tipo).map(([k, v]) => [k, v])).concat([['Total filas del archivo', plan.resumen.conciliacion.filas_archivo], ['Con nivel destino', plan.resumen.conciliacion.con_destino], ['Sin destino', plan.resumen.conciliacion.sin_destino]])), 'Resumen');
    hoja('Traza por fila', plan.resumen.traza);
    hoja('Niveles', plan.nodos.filter((n) => n.accion !== 'referencia' || n.renombrar).map((n) => { const f = plan.resumen.fuente_por_nivel[((plan.proyectos.find((p) => p.ref === n.proyecto_ref) || {}).clave || '') + ' / ' + n.clave] || {}; return Object.assign({ 'Proyecto': proy(n.proyecto_ref), 'Clave': n.clave, 'Nombre': n.nombre, 'Nivel padre': n.padre_ref ? etq(n.padre_ref) : '(debajo del proyecto)', 'Tipo': TIPOS[n.tipo] || n.tipo || '', 'Localidad': loc(n.localidad_ref), 'Acción': { crear: 'Alta', actualizar: 'Cambio', referencia: 'Sin cambio' }[n.accion], 'Filas en la fuente': f.filas ?? '', 'HC en la fuente': f.hc ?? '' }, Object.fromEntries(Object.entries(f.montos || {}).map(([k, v]) => ['Fuente ' + k, v]))); }));
    hoja('Pendientes de vincular', plan.pendientes.map((p) => ({ 'Nivel': etq(p.nodo_ref), 'Texto original': p.texto, 'Rol': p.rol === 'responsable' ? 'Responsable' + (p.tambien_trabaja ? ' (también trabaja)' : '') : 'Trabajador', 'Filas del archivo': (p.filas || []).join(', '), 'HC en la fuente': p.hc_fuente ?? '', 'Localidad particular': loc(p.localidad_ref) })));
    hoja('Localidades', (plan.resumen.localidades_comunes || []).map((l) => ({ 'Localidad': l.localidad, 'Nivel': l.nivel, 'Destino': 'Localidad del nivel (común a todas sus filas)', 'Filas': l.filas.join(', ') }))
      .concat(A.decisiones.filter((d) => d.tipo === 'localidad').map((d) => { const e = d.elegido || d.propuesta; return { 'Localidad': d.localidad, 'Nivel': d.titulo.split(' · ')[0], 'Destino': ((d.opciones.find((o) => o[0] === e) || [])[1] || e) + (d.elegido ? '' : ' (PROPUESTA, sin confirmar)'), 'Filas': d.filas.join(', ') }; })));
    hoja('Lo aprendido', (plan.reglas || []).map((r) => ({ 'Tipo': r.tipo, 'Dónde': r.contexto, 'Texto del archivo': r.origen, 'Decisión': JSON.stringify(r.destino) })));
    hoja('Decisiones', plan.decisiones.map((d) => ({ 'Id': d.id, 'Tipo': d.tipo, 'Asunto': d.titulo, 'Decisión': d.texto || '', 'Estado': d.confirmada ? 'Confirmada' : (d.elegido ? 'Propuesta (sin confirmar)' : 'Sin elegir') })));
    return wb;
  }

  // Excel de la estructura ACTUAL (lo que hay hoy en BeeHuman). La hoja «Estructura» y la hoja «Asignaciones» usan el
  // formato de la plantilla de BeeHuman, así que el mismo archivo se puede volver a importar sin crear duplicados.
  // Los responsables pendientes de vincular van en una columna aparte que la importación no lee.
  function libroEstructura(XLSX, ctx) {
    const wb = XLSX.utils.book_new();
    const proyecto = new Map((ctx.proyectos || []).map((p) => [p.id, p]));
    const empresa = new Map((ctx.empresas || []).map((e) => [e.id, e]));
    const loc = new Map((ctx.localidades || []).map((l) => [l.id, l]));
    const persona = new Map((ctx.personal || []).map((p) => [p.id, p]));
    const nodo = new Map((ctx.nodos || []).map((n) => [n.id, n]));
    const pc = (p) => p ? (p.clave || separarClave(p.nombre).clave || '') : '';
    const resp = new Map((ctx.responsables || []).filter((r) => !r.hasta).map((r) => [r.nodo_id, r]));
    const pend = (ctx.pendientes || []).filter((p) => p.estado === 'pendiente');
    const alias = new Map(); (ctx.alias || []).forEach((a) => { if (!alias.has(a.nodo_id)) alias.set(a.nodo_id, []); alias.get(a.nodo_id).push(a.texto); });
    const arbol = construirArbol(ctx, {});
    const hcNodo = new Map(); const visitar = (n) => { if (n.tipo === 'nodo') hcNodo.set(n.id, n); (n.hijos || []).forEach(visitar); }; arbol.raices.forEach(visitar);
    const ord = (a, b) => String(claveComparable(pc(proyecto.get(a.proyecto_id)))).localeCompare(String(claveComparable(pc(proyecto.get(b.proyecto_id)))), 'es', { numeric: true }) || String(claveComparable(a.clave)).localeCompare(String(claveComparable(b.clave)), 'es', { numeric: true });
    const nodos = (ctx.nodos || []).filter((n) => n.activo !== false).slice().sort(ord);
    const textoPersona = (id) => { const p = persona.get(id) || {}; return String(p.numero_interno_trabajador || '').trim() || p.nombre_completo || ''; };
    const est = [['PROYECTO_CLAVE', 'PROYECTO', 'EMPRESA_OPERATIVA', 'CLAVE', 'NOMBRE', 'CLAVE_PADRE', 'TIPO', 'LOCALIDAD', 'RESPONSABLE', 'ALIAS', 'RESPONSABLE PENDIENTE DE VINCULAR', 'HC', 'TRABAJADORES PENDIENTES DE VINCULAR']];
    const proyConNodos = new Set();
    nodos.forEach((n) => {
      const p = proyecto.get(n.proyecto_id) || {}; proyConNodos.add(p.id);
      const r = resp.get(n.id); const rp = pend.find((x) => x.nodo_id === n.id && x.rol === 'responsable');
      const a = hcNodo.get(n.id) || {};
      est.push([pc(p), p.nombre || '', (empresa.get(p.empresa_id) || {}).nombre || '', n.clave, n.nombre, n.padre_id ? (nodo.get(n.padre_id) || {}).clave || '' : '', n.tipo || 'area',
        n.localidad_id ? (loc.get(n.localidad_id) || {}).nombre || '' : '', r ? (r.personal_id ? textoPersona(r.personal_id) : r.externo || '') : '', (alias.get(n.id) || []).join(';'),
        rp ? rp.texto : '', a.hc || 0, a.pend || 0]);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(est), 'Estructura');
    const asig = [['NUMERO_INTERNO', 'PROYECTO_CLAVE', 'CLAVE', 'TIPO', 'DESDE', 'HASTA', 'LOCALIDAD', 'NOMBRE']];
    (ctx.asignaciones || []).filter((a) => !a.hasta || a.tipo === 'temporal').forEach((a) => {
      const n = nodo.get(a.nodo_id); const p = persona.get(a.personal_id); if (!n || !p) return;
      asig.push([String(p.numero_interno_trabajador || '').trim(), pc(proyecto.get(n.proyecto_id)), n.clave, a.tipo, a.desde || a.vigente_desde || '', a.hasta || '', a.localidad_id ? (loc.get(a.localidad_id) || {}).nombre || '' : '', p.nombre_completo || '']);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(asig), 'Asignaciones');
    const per = [['Proyecto', 'Clave', 'Nivel', 'Nombre', 'Rol', 'Situación', 'Localidad']];
    nodos.forEach((n) => {
      const p = proyecto.get(n.proyecto_id) || {}; const a = hcNodo.get(n.id); if (!a) return;
      a.personas.forEach((x) => per.push([p.nombre || '', n.clave, n.nombre, x.nombre || '', x.tipo === 'pendiente' ? (x.rol === 'responsable' ? 'Responsable' : 'Trabajador') : (x.esResponsable ? 'Responsable y trabajador' : 'Trabajador'), x.tipo === 'pendiente' ? 'Pendiente de vincular' : 'Con ficha · ' + x.tipo, x.localidad || '']));
      const r = resp.get(n.id); if (r && !(a.personas || []).some((x) => x.esResponsable)) per.push([p.nombre || '', n.clave, n.nombre, r.personal_id ? (persona.get(r.personal_id) || {}).nombre_completo || '' : r.externo || '', 'Responsable', r.personal_id ? 'Con ficha' : 'Sin ficha', '']);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(per.length > 1 ? per : per.concat([['Sin personas']])), 'Personas');
    const por = [['Qué falta', 'Detalle']];
    (ctx.proyectos || []).filter((p) => !p.empresa_id).forEach((p) => por.push(['Proyecto sin empresa operativa', p.nombre + (p.empresa_pendiente ? ' (en el archivo: ' + p.empresa_pendiente + ')' : '')]));
    (ctx.proyectos || []).filter((p) => !proyConNodos.has(p.id)).forEach((p) => por.push(['Proyecto sin niveles', p.nombre]));
    const np = pend.length; if (np) por.push(['Personas pendientes de vincular a su ficha', np + ' (detalle en la hoja Personas)']);
    if (arbol.sinAsignar) por.push(['Personas activas sin asignación principal', String(arbol.sinAsignar)]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(por.length > 1 ? por : por.concat([['Nada pendiente', '']])), 'Por completar');
    return wb;
  }

  // ------------------------------------------------------------- árbol y acumulados
  // HC = personas DISTINTAS con asignación principal vigente en el nivel o debajo (una persona cuenta una vez,
  // aunque además sea responsable). Adicionales/temporales aparte. Pendientes de vincular aparte (no son HC).
  function construirArbol(ctx, filtro) {
    filtro = filtro || {};
    const activo = new Set((ctx.personal || []).filter((p) => !p.fecha_baja && p.estatus !== 'Baja').map((p) => p.id));
    const persona = new Map((ctx.personal || []).map((p) => [p.id, p]));
    const loc = new Map((ctx.localidades || []).map((l) => [l.id, l]));
    const emp = new Map((ctx.empresas || []).map((e) => [e.id, e]));
    const hijos = new Map(); const nodos = new Map();
    (ctx.nodos || []).forEach((n) => { if (!filtro.inactivos && n.activo === false) return; nodos.set(n.id, Object.assign({}, n, { hijos: [] })); });
    nodos.forEach((n) => { const p = n.padre_id && nodos.get(n.padre_id); if (p) p.hijos.push(n); else { if (!hijos.has(n.proyecto_id)) hijos.set(n.proyecto_id, []); hijos.get(n.proyecto_id).push(n); } });
    const resp = new Map((ctx.responsables || []).filter((r) => !r.hasta).map((r) => [r.nodo_id, r]));
    const pend = new Map(); (ctx.pendientes || []).filter((p) => p.estado === 'pendiente').forEach((p) => { if (!pend.has(p.nodo_id)) pend.set(p.nodo_id, []); pend.get(p.nodo_id).push(p); });
    const asig = (ctx.asignaciones || []).filter((a) => !a.hasta && activo.has(a.personal_id));
    const principal = new Map(); const otras = new Map();
    asig.forEach((a) => { const m = a.tipo === 'principal' ? principal : otras; if (!m.has(a.nodo_id)) m.set(a.nodo_id, []); m.get(a.nodo_id).push(a); });
    const ordenClave = (a, b) => String(claveComparable(a.clave)).localeCompare(String(claveComparable(b.clave)), 'es', { numeric: true });
    const textoResp = (r) => r ? (r.personal_id ? (persona.get(r.personal_id) || {}).nombre_completo || 'Persona' : r.externo) : null;

    function recorrer(n, respHer, locHer) {
      const r = resp.get(n.id); const ps = pend.get(n.id) || [];
      const pr = ps.find((p) => p.rol === 'responsable');
      const respEf = r ? { texto: textoResp(r), heredado: false, personal_id: r.personal_id || null } : pr ? { texto: pr.texto, pendiente: true, heredado: false } : (respHer ? Object.assign({}, respHer, { heredado: true }) : null);
      const locEf = n.localidad_id ? { id: n.localidad_id, nombre: (loc.get(n.localidad_id) || {}).nombre, heredada: false } : (locHer ? Object.assign({}, locHer, { heredada: true }) : null);
      n.hijos.sort(ordenClave);
      const set = new Set((principal.get(n.id) || []).map((a) => a.personal_id));
      const directos = new Set(set);
      const otrasSet = new Set((otras.get(n.id) || []).map((a) => a.personal_id));
      const personas = (principal.get(n.id) || []).map((a) => ({ id: a.personal_id, nombre: (persona.get(a.personal_id) || {}).nombre_completo, tipo: 'principal', localidad: a.localidad_id ? (loc.get(a.localidad_id) || {}).nombre : (locEf && locEf.nombre) || null, excepcionLocalidad: !!a.localidad_id, esResponsable: !!(r && r.personal_id === a.personal_id) }))
        .concat((otras.get(n.id) || []).map((a) => ({ id: a.personal_id, nombre: (persona.get(a.personal_id) || {}).nombre_completo, tipo: a.tipo, hasta: a.hasta })))
        .concat(ps.map((p) => ({ id: null, pendienteId: p.id, nombre: p.texto, tipo: 'pendiente', rol: p.rol, localidad: p.localidad_id ? (loc.get(p.localidad_id) || {}).nombre : null })));
      let pendTotal = ps.filter((p) => p.rol === 'trabajador').length;
      const hijosR = n.hijos.map((h) => recorrer(h, respEf && !respEf.pendiente && { texto: respEf.texto, personal_id: respEf.personal_id }, locEf && { id: locEf.id, nombre: locEf.nombre }));
      hijosR.forEach((h) => { h._set.forEach((x) => set.add(x)); h._otras.forEach((x) => otrasSet.add(x)); pendTotal += h.pend; });
      set.forEach((x) => otrasSet.delete(x));
      return { tipo: 'nodo', id: n.id, clave: n.clave, nombre: n.nombre, tipoNivel: n.tipo || 'area', nivel: n.nivel, activo: n.activo !== false, responsable: respEf, localidad: locEf, hcDirecto: directos.size, hc: set.size, otras: otrasSet.size, pend: pendTotal, personas, hijos: hijosR, _set: set, _otras: otrasSet };
    }
    const proyectos = (ctx.proyectos || []).filter((p) => (!filtro.proyecto || p.id === filtro.proyecto) && (!filtro.empresa || (p.empresa_id || '') === (filtro.empresa === 'sin' ? '' : filtro.empresa)));
    const porEmpresa = new Map();
    proyectos.forEach((p) => {
      const hs = (hijos.get(p.id) || []).sort(ordenClave).map((n) => recorrer(n, null, null));
      const set = new Set(); const ot = new Set(); let pe = 0; hs.forEach((h) => { h._set.forEach((x) => set.add(x)); h._otras.forEach((x) => ot.add(x)); pe += h.pend; }); set.forEach((x) => ot.delete(x));
      const sep = separarClave(p.nombre);
      const nodoP = { tipo: 'proyecto', id: p.id, clave: p.clave || sep.clave || '', nombre: p.nombre, hc: set.size, otras: ot.size, pend: pe, hijos: hs, _set: set, _otras: ot, empresa_id: p.empresa_id || null };
      const k = p.empresa_id || '';
      if (!porEmpresa.has(k)) porEmpresa.set(k, []);
      porEmpresa.get(k).push(nodoP);
    });
    const raices = [...porEmpresa.entries()].map(([k, ps]) => {
      ps.sort(ordenClave);
      const set = new Set(); let pe = 0; ps.forEach((p) => { p._set.forEach((x) => set.add(x)); pe += p.pend; });
      return { tipo: 'empresa', id: k || 'sin', nombre: k ? ((emp.get(k) || {}).nombre || 'Empresa') : 'Sin empresa operativa', hc: set.size, pend: pe, hijos: ps, _set: set };
    }).sort((a, b) => (a.id === 'sin') - (b.id === 'sin') || a.nombre.localeCompare(b.nombre, 'es'));
    const total = new Set(); let pendT = 0; raices.forEach((r) => { r._set.forEach((x) => total.add(x)); pendT += r.pend; });
    const conPrincipal = new Set(asig.filter((a) => a.tipo === 'principal').map((a) => a.personal_id));
    const sinAsignar = [...activo].filter((id) => !conPrincipal.has(id)).length;
    return { raices, total: total.size, sinAsignar, activos: activo.size, pendientes: pendT };
  }

  // Sugerencias para vincular un pendiente: fichas cuyas palabras contienen las del texto (o viceversa), ordenadas.
  function sugerencias(texto, personal) {
    const k = claveNombre(texto).split(' ').filter(Boolean); if (!k.length) return [];
    return (personal || []).filter((p) => !p.fecha_baja).map((p) => {
      const w = new Set(claveNombre(p.nombre_completo).split(' '));
      const comunes = k.filter((x) => w.has(x)).length;
      const exacto = comunes === k.length && w.size === k.length;
      return { persona: p, comunes, exacto, todas: comunes === k.length };
    }).filter((x) => x.comunes > 0).sort((a, b) => b.exacto - a.exacto || b.todas - a.todas || b.comunes - a.comunes).slice(0, 8);
  }

  // Personas por localidad efectiva (la de su asignación o la heredada del nivel), en todos los proyectos.
  function porLocalidad(ctx) {
    const arbol = construirArbol(ctx, {}); const m = new Map();
    const visitar = (n, proyecto) => {
      if (n.tipo === 'nodo') n.personas.filter((p) => p.tipo === 'principal').forEach((p) => {
        const k = p.localidad || 'Sin localidad'; if (!m.has(k)) m.set(k, { localidad: k, personas: new Set(), proyectos: new Map() });
        const e = m.get(k); e.personas.add(p.id); e.proyectos.set(proyecto, (e.proyectos.get(proyecto) || new Set()).add(p.id));
      });
      (n.hijos || []).forEach((h) => visitar(h, n.tipo === 'proyecto' ? n.nombre : proyecto));
    };
    arbol.raices.forEach((r) => r.hijos.forEach((p) => visitar(p, p.nombre)));
    return [...m.values()].map((e) => ({ localidad: e.localidad, hc: e.personas.size, proyectos: [...e.proyectos.entries()].map(([p, s]) => ({ proyecto: p, hc: s.size })).sort((a, b) => b.hc - a.hc) }))
      .sort((a, b) => (a.localidad === 'Sin localidad') - (b.localidad === 'Sin localidad') || b.hc - a.hc);
  }

  const api = { analizarLibro, reconocerHoja, responder, excepcion, resolver, numPreguntas, ETQ_CAMPO, TIPOS, CATEGORIAS, libroConciliacion, libroEstructura, explicar, sugerencias, separarClave, claveComparable, claveNombre, normEnc, detectarFormato, analizarTablaDinamica, analizarCanonico, pendientes, conflictos, construirPlan, resumenPlan, construirArbol, porLocalidad, buscarPersona, indiceContexto };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.BH_estructuraNucleo = api;
})(typeof window !== 'undefined' ? window : globalThis);
