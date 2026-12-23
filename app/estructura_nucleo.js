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

  // ------------------------------------------------------------- lectura de la hoja
  const ENC = {
    empresa: (h) => /^PARA R/.test(h) || h === 'EMPRESA' || h === 'EMPRESA OPERATIVA',
    proyecto: (h) => /PROYECTO/.test(h) && !/CLAVE/.test(h),
    estructura: (h) => /ESTRUCTURA/.test(h),
    tercero: (h) => /ENCARGADO/.test(h),
    localidad: (h) => /LOCALIDAD/.test(h),
    clasificacion: (h) => /CLASIFIC/.test(h) && !/LOCALIDAD/.test(h),
    validacion: (h) => /VALIDACI/.test(h)
  };
  // Detecta formato y encabezados en las primeras 30 filas.
  function detectarFormato(aoa) {
    for (let i = 0; i < Math.min(aoa.length, 30); i++) {
      const h = (aoa[i] || []).map(normEnc);
      if (h.includes('CLAVE') && h.includes('NOMBRE') && (h.includes('PROYECTO CLAVE') || h.includes('PROYECTO'))) return { formato: 'canonico', fila: i };
      if (h.some(ENC.proyecto) && h.some(ENC.estructura)) return { formato: 'tabla_dinamica', fila: i };
    }
    return null;
  }

  // ------------------------------------------------------------- contexto (lo que ya existe)
  // ctx: { proyectos:[{id,nombre,clave,empresa_id}], nodos:[{id,proyecto_id,padre_id,nivel,clave,nombre,tipo,localidad_id,activo}],
  //        alias:[{nodo_id,texto}], responsables:[{nodo_id,personal_id,externo,hasta}], asignaciones:[...],
  //        personal:[{id,nombre_completo,numero_interno_trabajador,fecha_baja,estatus}], localidades:[{id,nombre}], empresas:[{id,nombre,razon_social}] }
  function indiceContexto(ctx) {
    const I = { proy: new Map(), nodo: new Map(), persona: new Map(), personaPalabras: [], loc: new Map(), emp: new Map(), resp: new Map(), principal: new Map() };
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
    (ctx.personal || []).forEach((p) => {
      const k = claveNombre(p.nombre_completo);
      if (!k) return;
      if (!I.persona.has(k)) I.persona.set(k, []);
      I.persona.get(k).push(p);
      I.personaPalabras.push({ p, palabras: new Set(k.split(' ')) });
    });
    (ctx.localidades || []).forEach((l) => I.loc.set(normEnc(l.nombre), l));
    (ctx.empresas || []).forEach((e) => { [e.nombre, e.razon_social].filter(Boolean).forEach((t) => I.emp.set(normEnc(t), e)); });
    (ctx.responsables || []).filter((r) => !r.hasta).forEach((r) => I.resp.set(r.nodo_id, r));
    (ctx.asignaciones || []).filter((a) => !a.hasta && a.tipo === 'principal').forEach((a) => I.principal.set(a.personal_id, a));
    return I;
  }
  // Persona por nombre: exacto (palabras ordenadas) o, si es único, el nombre de la fuente contenido en el de la ficha (p. ej. dos palabras de un nombre de cuatro).
  function buscarPersona(I, texto) {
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
    return { formato, archivo, filas: [], errores: [], avisos: [], proyectos: new Map(), nodos: new Map(), valores: [], filasLoc: [], decisiones: [], asignacionesCanon: [], columnasMonto: [] };
  }
  function decision(A, d) { d.id = d.id || ('D' + (A.decisiones.length + 1)); d.elegido = d.elegido ?? null; A.decisiones.push(d); return d; }

  // Proyecto de la fuente → existente o nuevo. Misma clave con otro nombre = decisión.
  function registrarProyecto(A, I, texto, empresaTexto, claveExplicita) {
    const sep = separarClave(texto);
    const clave = claveExplicita ? limpiar(claveExplicita) : (sep.clave || sep.nombre);
    const k = claveComparable(clave);
    let P = A.proyectos.get(k);
    if (!P) {
      const ex = I.proy.get(k) || [...I.proy.values()].find((p) => normEnc(p.nombreLimpio) === normEnc(sep.nombre) && !p.clave && !separarClave(p.nombre).clave);
      P = { key: k, ref: ref('P'), clave: ex ? (ex.clave || separarClave(ex.nombre).clave || sep.clave || clave) : (sep.clave || clave), nombre: claveExplicita ? mayus(texto) : (sep.clave ? limpiar(texto).toUpperCase() : sep.nombre), nombreLimpio: sep.nombre, existente: ex || null, empresaTexto: null, empresa_id: null, nombres: new Set([sep.nombre]) };
      A.proyectos.set(k, P);
      if (ex && normEnc(ex.nombreLimpio) !== normEnc(sep.nombre)) {
        P.decision = decision(A, { tipo: 'proyecto_nombre', titulo: `Proyecto ${clave}: «${ex.nombre}» en BeeHuman y «${limpiar(texto)}» en el archivo`, detalle: 'Misma clave con otro nombre.',
          opciones: [['mismo', 'Es el mismo proyecto (se conserva el nombre de BeeHuman)'], ['distinto', 'Es otro proyecto (se crea con la clave ' + clave + '·B)']], propuesta: 'mismo', bloqueante: true, ref: P.ref });
      }
    } else { P.nombres.add(sep.nombre); }
    if (empresaTexto && !P.empresaTexto) {
      P.empresaTexto = mayus(empresaTexto);
      const e = I.emp.get(normEnc(empresaTexto));
      if (e) P.empresa_id = e.id;
      else if (!A.avisos.some((a) => a.includes('«' + P.empresaTexto + '»'))) A.avisos.push(`Empresa operativa «${P.empresaTexto}» no está registrada en Empresas: los proyectos que la usan quedan sin empresa operativa (regístrala y vuelve a importar, o asígnala en pantalla).`);
    }
    return P;
  }

  // Nivel de la fuente. La identidad es (proyecto, clave). Mismo par con otro nombre = decisión (alias / distinto).
  function registrarNodo(A, I, P, clave, nombre, padreKey, nivel, tipo, generado) {
    const kc = claveComparable(clave);
    const key = P.key + '|' + kc;
    let N = A.nodos.get(key);
    if (!N) {
      const ex = I.nodo.get(key) || null;
      N = { key, ref: ref('N'), proyKey: P.key, clave, nombre, nombres: new Set([nombre]), padreKey, nivel, tipo: tipo || 'area', generado: !!generado, existente: ex, localidad: null, fuente: { filas: 0, hc: 0, montos: {} } };
      A.nodos.set(key, N);
      if (ex && normEnc(ex.nombre) !== normEnc(nombre)) {
        N.decExistente = decision(A, { tipo: 'nombre_existente', titulo: `Nivel ${clave}: «${ex.nombre}» en BeeHuman y «${nombre}» en el archivo`, detalle: 'Misma clave con otro nombre. No se fusiona sin tu confirmación.',
          opciones: [['conservar', 'Mismo nivel: conservar el nombre de BeeHuman y guardar el del archivo como nombre alterno'], ['renombrar', 'Mismo nivel: renombrar (queda en el historial) y guardar el anterior como alterno'], ['distinto', 'Son niveles distintos (se crea con clave ' + clave + '·B)']],
          propuesta: 'conservar', bloqueante: true, nodo: key });
      }
      if (ex && padreKey) {
        const exPadre = ex.padre_id; const nPadre = A.nodos.get(padreKey);
        if (nPadre && nPadre.existente && exPadre && exPadre !== nPadre.existente.id) A.errores.push(`El nivel ${clave} ya existe en BeeHuman debajo de otro nivel padre; corrige la clave o muévelo en pantalla antes de importar.`);
      }
    } else {
      if (N.padreKey !== padreKey) A.errores.push(`La clave ${clave} aparece con dos niveles padre distintos en el archivo.`);
      if (!N.nombres.has(nombre)) {
        N.nombres.add(nombre);
        if (!N.decAlias) {
          N.decAlias = decision(A, { tipo: 'alias', titulo: `Clave ${clave}: nombres distintos en el archivo`, detalle: '', opciones: [['mismo', 'Mismo nivel: el primer nombre queda como nombre y los demás como nombres alternos'], ['distinto', 'Son niveles distintos (cada nombre adicional se crea con clave ' + clave + '·B, ·C…)']], propuesta: 'mismo', bloqueante: true, nodo: key });
        }
        N.decAlias.detalle = 'Nombres: ' + [...N.nombres].map((x) => '«' + x + '»').join(', ') + '. No se fusiona sin tu confirmación.';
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

  // Formato «tabla dinámica» (I. PROYECTO / II. ESTRUCTURA / III. ENCARGADO / LOCALIDAD …)
  function analizarTablaDinamica(aoa, filaEnc, ctx, archivo) {
    _ref = 0;
    const A = nuevoAnalisis('tabla_dinamica', archivo); const I = indiceContexto(ctx);
    const enc = (aoa[filaEnc] || []).map((h) => limpiar(h));
    const encN = enc.map(normEnc);
    const col = {}; Object.keys(ENC).forEach((k) => { const i = encN.findIndex(ENC[k]); if (i >= 0) col[k] = i; });
    const iHC = encN.findIndex((h) => h === 'HC');
    const usadas = new Set(Object.values(col).concat(iHC >= 0 ? [iHC] : []));
    // Columnas de importes: las demás con valores numéricos (se conservan tal cual).
    const cuerpo = aoa.slice(filaEnc + 1);
    enc.forEach((h, i) => { if (!h || usadas.has(i)) return; const vals = cuerpo.map((r) => r && r[i]).filter((v) => v !== '' && v != null); if (vals.length && vals.filter((v) => numero(v) != null).length / vals.length > 0.8) A.columnasMonto.push(h); });
    let ultimo = { empresa: '', proyecto: '', estructura: '' };
    cuerpo.forEach((r, idx) => {
      if (!r || r.every((v) => v === '' || v == null)) return;
      const crudo = {}; enc.forEach((h, i) => { if (h) crudo[h] = r[i] ?? ''; });
      const val = (k) => col[k] != null ? limpiar(r[col[k]]) : '';
      if (['empresa', 'proyecto', 'estructura', 'tercero'].some((k) => esTotal(val(k)))) return;   // renglones de totales de la tabla dinámica
      const fila = Object.assign({ __n: filaEnc + idx + 2 }, crudo);
      if (iHC >= 0) fila.__hc = numero(r[iHC]);
      // Relleno hacia abajo (celdas vacías de la tabla dinámica)
      const e = val('empresa') || ultimo.empresa, pr = val('proyecto') || ultimo.proyecto, es = val('estructura') || (val('proyecto') ? '' : ultimo.estructura);
      ultimo = { empresa: e, proyecto: pr, estructura: es };
      A.filas.push(fila);
      if (!pr) { A.errores.push(`Fila ${fila.__n}: sin proyecto.`); return; }
      const P = registrarProyecto(A, I, pr, e);
      if (!es) { A.errores.push(`Fila ${fila.__n}: sin estructura (II).`); return; }
      const sE = separarClave(es);
      const claveE = sE.clave || sE.nombre;
      const NE = registrarNodo(A, I, P, claveE, sE.nombre, null, 1, 'area', !sE.clave);
      const t = val('tercero'); const loc = val('localidad'); const cla = val('clasificacion');
      let destino = NE;
      if (t) {
        const sT = separarClave(t);
        if (sT.clave && claveComparable(sT.clave).startsWith(claveComparable(claveE) + '.')) {
          // Subnivel con clave propia (7.2.1 TEX, 8.1.2 MEZZANINE)
          const segP = claveComparable(sT.clave).split('.'); segP.pop();
          const kPadre = P.key + '|' + segP.join('.');
          const padre = A.nodos.get(kPadre) || NE;
          if (padre === NE && segP.join('.') !== claveComparable(claveE)) A.avisos.push(`Fila ${fila.__n}: ${sT.clave} no tiene su nivel intermedio en el archivo; se coloca debajo de ${claveE}.`);
          destino = registrarNodo(A, I, P, sT.clave, sT.nombre, padre.key, padre.nivel + 1, I.loc.has(normEnc(sT.nombre)) ? 'localidad' : 'grupo', false);
        } else {
          // Valor de III que no es subnivel: se acumula por (estructura, texto) para proponer qué es.
          const kv = NE.key + '|' + normEnc(t);
          let V = A.valores.find((x) => x.key === kv);
          if (!V) { V = { key: kv, nodo: NE.key, texto: mayus(t), filas: [], hc: null, loc: new Set(), cla: new Set() }; A.valores.push(V); }
          V.filas.push(fila.__n); if (fila.__hc != null) V.hc = (V.hc || 0) + fila.__hc;
          if (loc) V.loc.add(mayus(loc)); if (cla) V.cla.add(mayus(cla));
          fila.__valor = kv;
        }
      }
      fila.__nodo = destino.key; fila.__ne = NE.key; fila.__loc = loc ? mayus(loc) : ''; fila.__ter = t ? mayus(t) : ''; fila.__nota = val('validacion'); fila.__est = mayus(es); fila.__proy = mayus(pr);
      sumarFuente(destino, fila, A);
      if (destino !== NE) sumarFuente(NE, Object.assign({}, fila, { __soloTotal: true }), A);
    });
    proponerValores(A, I);
    proponerLocalidades(A, I);
    decisionesEmpresa(A, ctx);
    return A;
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
      const b = buscarPersona(I, V.texto);
      V.persona = (b.estado === 'si' || b.estado === 'parcial') ? b.persona : null;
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
        bloqueante = !(V.persona && b.estado === 'si');
        motivo = V.persona ? `Coincide con ${V.persona.nombre_completo}${b.estado === 'parcial' ? ' (coincidencia parcial: revisa)' : ''}.` : (b.estado === 'varias' ? 'Coincide con varias fichas: queda pendiente para elegir al vincular.' : 'Una sola fila; no hay ficha con ese nombre.');
      }
      V.decision = decision(A, { tipo: 'tercero', categoria, titulo: `${N.clave} ${N.nombre} › «${V.texto}»`, detalle: motivo + ` · filas ${V.filas.join(', ')}`, opciones: ops, propuesta, bloqueante, valor: V.key, elegido: bloqueante ? null : propuesta });
    });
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
    A.filas.forEach((f) => { if (!f.__nodo) return; if (!porNodo.has(f.__nodo)) porNodo.set(f.__nodo, []); porNodo.get(f.__nodo).push(f); });
    A.locComunes = [];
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
        const origen = fs.map((f) => `fila ${f.__n}: encargado «${f.__ter || '—'}»${f.__nota ? ' · nota del archivo: ' + f.__nota : ''}`).join(' | ');
        const opciones = [['asignacion', 'Localidad particular de la(s) persona(s) de esas filas (asignación)'], ['clasificacion', 'Clasificación del nivel: subnivel de tipo localidad debajo de ' + N.clave], ['catalogo', 'Solo registrarla en el catálogo de localidades'], ['ignorar', 'Ignorar (queda en el registro)']]
          .concat(similares.map((o) => ['igual:' + o, `Es el mismo punto que «${o}» (se usa «${o}» y «${L}» se guarda como nombre alterno)`]));
        decision(A, { tipo: 'localidad', titulo: `${N.clave} ${N.nombre} · localidad «${L}» (${fs.length} de ${filas.length} filas)`,
          detalle: `Origen: ${origen}.` + (particular ? ' Una persona con su localidad: se sugiere localidad particular.' : ' La misma persona aparece con varias localidades o la fila no tiene persona: se sugiere clasificación del nivel.') + (similares.length ? ` Posible mismo punto que ${similares.map((o) => '«' + o + '»').join(', ')} — no se fusiona sin tu confirmación.` : ''),
          opciones, propuesta: particular ? 'asignacion' : 'clasificacion', bloqueante: true, nodo: key, localidad: L, filas: fs.map((f) => f.__n) });
      });
    });
  }

  // Empresa operativa por proyecto: obligatoria antes de confirmar; nunca se inventa.
  function decisionesEmpresa(A, ctx) {
    const emps = (ctx.empresas || []).filter((e) => e.activo !== false);
    A.proyectos.forEach((P) => {
      if (P.empresa_id) return;
      if (P.existente && P.existente.empresa_id) { P.empresa_id = P.existente.empresa_id; return; }
      P.decEmpresa = decision(A, { tipo: 'empresa', titulo: `${P.existente ? P.existente.nombre : P.nombre}`, detalle: P.empresaTexto ? `El archivo dice «${P.empresaTexto}», que no está registrada en Empresas.` : 'El archivo no trae empresa operativa para este proyecto.',
        opciones: emps.map((e) => [e.id, e.nombre]), propuesta: null, bloqueante: true, ref: P.ref });
    });
  }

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
  function pendientes(A) { return A.decisiones.filter((d) => d.bloqueante && !d.elegido); }

  // Dos responsables vigentes en un mismo nivel no están permitidos: se revisa con las decisiones actuales.
  function conflictos(A) {
    const out = []; const porNodo = new Map();
    A.valores.forEach((V) => { const e = V.decision.elegido || (V.decision.bloqueante ? null : V.decision.propuesta); if (e === 'responsable' || e === 'responsable_y_trabajador') { if (!porNodo.has(V.nodo)) porNodo.set(V.nodo, []); porNodo.get(V.nodo).push(V.texto); } });
    porNodo.forEach((lista, k) => { const N = A.nodos.get(k); if (lista.length > 1) out.push(`${N.clave} ${N.nombre}: ${lista.length} responsables (${lista.join(', ')}). Solo puede haber uno vigente; marca a los demás como trabajadores.`); });
    return out;
  }

  const TXT_CAT = { asignacion: 'Asignación de trabajador (con ficha)', pendiente_trabajador: 'Trabajador pendiente de vincular', responsable: 'Responsable del nivel (con ficha)', pendiente_responsable: 'Responsable pendiente de vincular', grupo: 'Grupo sin responsable', subnivel: 'Subnivel / clasificación', nivel: 'Nivel (fila sin encargado o subnivel con clave)', ignorado: 'Ignorado (solo en el registro)', sin_destino: 'SIN DESTINO' };
  const TXT_LOC = { nivel: 'localidad del nivel', particular: 'localidad particular de la persona', clasificacion: 'clasificación del nivel (subnivel)', catalogo: 'solo en el catálogo', ignorada: 'ignorada' };

  function construirPlan(A, ctx, opciones) {
    opciones = opciones || {};
    const I = indiceContexto(ctx);
    const limpia = (f) => { const o = {}; Object.keys(f).forEach((k) => { if (k === '__n' || !k.startsWith('__')) o[k === '__n' ? 'fila' : k] = f[k]; }); return o; };
    const plan = { archivo: A.archivo, formato: A.formato, filas: A.filas.map(limpia), decisiones: [], resumen: { fuente_por_nivel: {}, columnas_monto: A.columnasMonto, localidades_comunes: A.locComunes || [], traza: [], conciliacion: {} }, localidades: [], proyectos: [], nodos: [], alias: [], responsables: [], asignaciones: [], pendientes: [] };
    const locRef = new Map();
    const usarLoc = (nombre) => { const k = normEnc(nombre); if (!k) return null; if (!locRef.has(k)) { const r = ref('L'); locRef.set(k, r); plan.localidades.push({ ref: r, nombre: mayus(nombre) }); } return locRef.get(k); };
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
        const cambia = (!P.existente.clave && P.clave) || (empresa_id && empresa_id !== P.existente.empresa_id);
        plan.proyectos.push({ ref: P.ref, id: P.existente.id, clave: P.clave, nombre: P.existente.nombre, empresa_id, accion: cambia ? 'actualizar' : 'referencia' });
      } else plan.proyectos.push({ ref: P.ref, clave: dist ? P.clave + '·B' : P.clave, nombre: P.nombre, empresa_id, accion: 'crear' });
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
        info.set(N.ref, { clave: N.existente.clave, nombre, proyecto: P._nombreFinal });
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
      traza.set(f.__n, { n: f.__n, proyecto: f.__proy || '', estructura: f.__est || '', encargado: f.__ter || '', loc: f.__loc || '', nota: f.__nota || '', destino: base, cat: N ? 'nivel' : 'sin_destino', persona: '', locTxt: lf ? (lf.igualA ? `${lf.nombre} → «${lf.igualA}» (${TXT_LOC[lf.modo]})` : `${lf.nombre} (${TXT_LOC[lf.modo]})`) : '', decisiones: [], proyFinal: P ? P._nombreFinal : '' });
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
      'Fila': t.n, 'Proyecto (archivo)': t.proyecto, 'Estructura II (archivo)': t.estructura, 'Encargado III (archivo)': t.encargado, 'Localidad (archivo)': t.loc, 'Nota del archivo': t.nota,
      'Proyecto en BeeHuman': t.proyFinal, 'Nivel destino en BeeHuman': t.destino ? etq(t.destino) : '', 'Qué se crea': TXT_CAT[t.cat] + (t.responsableDe ? ' de ' + etq(t.responsableDe) : ''), 'Persona': t.persona, 'Localidad en BeeHuman': t.locTxt, 'Decisiones': t.decisiones.join(', ') }));
    const cuenta = {}; traza.forEach((t) => { cuenta[t.cat] = (cuenta[t.cat] || 0) + 1; });
    plan.resumen.conciliacion = { filas_archivo: A.filas.length, con_destino: [...traza.values()].filter((t) => t.destino).length, sin_destino: [...traza.values()].filter((t) => !t.destino).length, por_tipo: Object.fromEntries(Object.entries(cuenta).map(([k, v]) => [TXT_CAT[k], v])) };
    plan._info = info;
    return plan;
  }

  function resumenPlan(plan) {
    const c = (arr, a) => arr.filter((x) => x.accion === a).length;
    return { proyectosNuevos: c(plan.proyectos, 'crear'), proyectosActualizados: c(plan.proyectos, 'actualizar'), proyectosSinCambio: c(plan.proyectos, 'referencia'),
      nivelesNuevos: c(plan.nodos, 'crear'), nivelesActualizados: c(plan.nodos, 'actualizar'), nivelesSinCambio: c(plan.nodos, 'referencia'),
      alias: plan.alias.length, localidades: plan.localidades.length, responsables: plan.responsables.length, asignaciones: plan.asignaciones.length,
      pendientesTrabajador: plan.pendientes.filter((p) => p.rol === 'trabajador').length, pendientesResponsable: plan.pendientes.filter((p) => p.rol === 'responsable').length,
      pendientesSinFicha: plan.pendientes.filter((p) => p.rol === 'trabajador').length };
  }

  // Explicación en lenguaje llano de lo detectado y del resultado (paso 1 de la simulación y hoja «Resumen» del Excel).
  function explicar(A, plan) {
    const R = resumenPlan(plan); const out = [];
    const proy = [...A.proyectos.values()]; const exist = proy.filter((p) => p.existente).length;
    const niv = [...A.nodos.values()];
    out.push(`El archivo tiene ${A.filas.length} filas de detalle de ${proy.length} proyecto(s) y ${niv.length} nivel(es) con clave.`);
    out.push(`Proyectos: ${exist} ya existen en BeeHuman${proy.length - exist ? ` y ${proy.length - exist} son nuevos` : ''}. «Con cambio» significa que se les completa la clave${proy.some((p) => p.decEmpresa) ? ' y la empresa operativa que elijas' : ''}; no se renombran.`);
    const cats = {}; A.valores.forEach((V) => { cats[V.decision.categoria] = (cats[V.decision.categoria] || 0) + 1; });
    out.push(`Columna III (encargado): ${A.valores.length} valor(es) distintos → ${Object.entries(cats).map(([k, v]) => `${v} ${CATEGORIAS[k].titulo.toLowerCase()}`).join(', ')}.`);
    const nDec = A.decisiones.filter((d) => d.tipo === 'localidad').length;
    out.push(`Localidades: ${(A.locComunes || []).length} son comunes a todo su nivel (se guardan en el nivel y la heredan sus niveles de abajo) y ${nDec} varían dentro de un nivel (tú decides si son de la persona o clasificación del nivel). Catálogo resultante: ${R.localidades} localidad(es); los nombres parecidos no se fusionan.`);
    const creados = plan.nodos.filter((n) => n.accion === 'crear'); const base = creados.filter((n) => !n.padre_ref).length;
    out.push(`Niveles nuevos: ${creados.length} = ${base} de la columna II + ${creados.length - base} debajo de ellos (grupos, subniveles o clasificaciones de localidad, según tus decisiones).`);
    out.push(`Personas: ${R.responsables} responsable(s) y ${R.asignaciones} asignación(es) con ficha; ${R.pendientesTrabajador} trabajador(es) y ${R.pendientesResponsable} responsable(s) quedan pendientes de vincular porque aún no tienen ficha.`);
    const c = plan.resumen.conciliacion;
    out.push(`Conciliación: ${c.filas_archivo} filas → ${c.con_destino} con nivel destino, ${c.sin_destino} sin destino. ${Object.entries(c.por_tipo).map(([k, v]) => `${k}: ${v}`).join(' · ')}.`);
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
    hoja('Decisiones', plan.decisiones.map((d) => ({ 'Id': d.id, 'Tipo': d.tipo, 'Asunto': d.titulo, 'Decisión': d.texto || '', 'Estado': d.confirmada ? 'Confirmada' : (d.elegido ? 'Propuesta (sin confirmar)' : 'Sin elegir') })));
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

  const api = { TIPOS, CATEGORIAS, libroConciliacion, explicar, sugerencias, separarClave, claveComparable, claveNombre, normEnc, detectarFormato, analizarTablaDinamica, analizarCanonico, pendientes, conflictos, construirPlan, resumenPlan, construirArbol, porLocalidad, buscarPersona, indiceContexto };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.BH_estructuraNucleo = api;
})(typeof window !== 'undefined' ? window : globalThis);
