// BeeHuman · Ejercicio integral · Núcleo de la transformación del layout de personal.
// Sin dependencias: funciona igual en el navegador (herramienta) que en Node (pruebas).
// Regla: lo que no se reconoce se ELIMINA. Las identidades se derivan de un HMAC-SHA256 con la frase secreta,
// así la misma persona recibe siempre la misma identidad ficticia sin guardar ninguna tabla de equivalencias.
(function (raiz) {
  'use strict';
  const subtle = (raiz.crypto && raiz.crypto.subtle) || (typeof require === 'function' ? require('crypto').webcrypto.subtle : null);

  // Encabezados de la plantilla de importación de BeeHuman (IMP_COLUMNAS de app/index.html) → tratamiento.
  const TRATAMIENTO = {
    'nombres': 'nombre', 'primer apellido': 'apellido1', 'segundo apellido': 'apellido2', 'nombre': 'nombrecompleto', 'nombre completo': 'nombrecompleto',
    'empresa': 'conservar', 'proyecto': 'conservar', 'rfc': 'rfc', 'curp': 'curp', 'nss': 'nss', 'cp fiscal': 'cp',
    'registro patronal': 'conservar', 'puesto': 'conservar', 'área': 'conservar', 'area': 'conservar',
    'departamento': 'conservar', 'localidad': 'conservar', 'centro de costo': 'conservar',
    'coordinador': 'coordinador', 'coordinador externo': 'coordinador',
    'tipo de empleado': 'conservar', 'turno': 'conservar',
    'fecha de inicio de contrato': 'fecha', 'fecha de vencimiento de contrato': 'fecha',
    'fecha de ingreso': 'fecha', 'fecha de antigüedad': 'fecha', 'fecha de antiguedad': 'fecha',
    'número interno': 'numint', 'numero interno': 'numint', 'sdi': 'importe',
    'tipo de trabajador': 'conservar', 'tipo de salario': 'conservar', 'jornada imss': 'conservar', 'umf': 'conservar',
    'forma de pago 1': 'conservar', 'periodicidad 1': 'conservar', 'modalidad 1': 'conservar', 'importe 1': 'importe',
    'forma de pago 2': 'conservar', 'periodicidad 2': 'conservar', 'modalidad 2': 'conservar', 'importe 2': 'importe',
    // Base de nómina de la carátula ejecutiva (BD_TABLERO / BASE / BASE_INC / CALENDARIO / CAT_COORDINADOR).
    'tipo': 'conservar', 'semana': 'conservar', 'periodo': 'conservar', 'patron': 'conservar', 'para resumen general': 'conservar',
    'i. proyecto': 'conservar', 'ii. estructura': 'estructura', 'iii. encargado': 'coordinador', 'encargado': 'coordinador',
    'estatus': 'conservar', 'paga_incidencia': 'conservar', 'concepto': 'conservar', 'evento': 'conservar',
    'fecha': 'fecha', 'fecha_pago': 'fecha', 'inicio': 'fecha', 'fin': 'fecha',
    'neto nomina imss': 'importe', 'neto nomina efectivo': 'importe', 'neto nomina transfer': 'importe', 'neto nomina': 'importe',
    'subtotal de incidencias': 'importe', 'subtotal': 'importe', 'retroactivo (efectivo)': 'importe', 'retroactivo': 'importe',
    'festivo': 'importe', 'bono': 'importe', 'horas extras': 'importe', 'guardia': 'importe', 'domingo': 'importe',
    'kilometraje': 'importe', 'turno vespertino': 'importe', 'turno vespertino domingo': 'importe', 'dia x noche': 'importe', 'bajada': 'importe'
  };
  const DESCRIPCION = {
    nombre: 'Sustituido por un nombre ficticio (lista genérica)',
    nombrecompleto: 'Nombre completo ficticio (apellidos y nombre), el mismo que recibe la persona en el layout de personal',
    apellido1: 'Sustituido por un apellido ficticio (lista genérica)',
    apellido2: 'Sustituido por «EJ» + código: marca visible de persona del ejercicio',
    rfc: 'RFC ficticio con formato válido (prefijo XX); fecha derivada de la de nacimiento desplazada',
    curp: 'CURP ficticia con formato válido (prefijo XX, entidad NE); fecha de nacimiento desplazada ±180 días',
    nss: 'NSS ficticio de 11 dígitos con dígito verificador IMSS válido (prefijo 99)',
    cp: 'Se conservan los 2 primeros dígitos (entidad); el resto se sustituye',
    coordinador: 'Sustituido por «COORDINADOR» + código estable: el mismo coordinador recibe el mismo código en todas las cargas',
    fecha: 'Fecha laboral desplazada según el desfase elegido',
    numint: 'Número interno ficticio y estable',
    importe: 'Multiplicado por el factor elegido',
    estructura: 'Se conserva. AVISO: si el nombre del nivel contiene el nombre de una persona (p. ej. «7.2 NOMBRE APELLIDO»), cámbialo por un código antes de cargar',
    conservar: 'Se conserva (dato de organización o de configuración, no personal)'
  };
  const NOMBRES = ['ALEJANDRO','ANA','ANDRES','BEATRIZ','CARLOS','CAROLINA','DANIEL','DIANA','EDUARDO','ELENA','FERNANDO','GABRIELA',
    'GUSTAVO','IRMA','JAVIER','JULIA','LAURA','LUIS','MANUEL','MARIA','MARIO','MONICA','NORMA','OSCAR','PATRICIA','RAFAEL','RAQUEL',
    'RICARDO','ROSA','SERGIO','SILVIA','TERESA','VICTOR','YOLANDA','JORGE','ADRIANA','HECTOR','LORENA','RAUL','SANDRA'];
  const APELLIDOS = ['ACOSTA','AGUILAR','ALVARADO','AVILA','BARRERA','CAMPOS','CASTRO','CORTES','DELGADO','DOMINGUEZ','ESTRADA','FUENTES',
    'GALLEGOS','GUERRERO','IBARRA','LEDESMA','LOZANO','MEDINA','MOLINA','NAVARRO','OCHOA','OROZCO','PACHECO','QUINTERO','RIOS',
    'SALAZAR','SANDOVAL','SERRANO','SOLIS','TAPIA','TREJO','VALDEZ','VEGA','ZAMORA','ZUÑIGA','BRAVO','CARDENAS','ESPINOZA','LUNA','PONCE'];
  const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const CONSONANTES = 'BCDFGHJKLMNPQRSTVWXZ';

  // Clave de nombre: sin acentos, mayúsculas, palabras ordenadas (el orden «apellidos nombres» o «nombres apellidos» no importa).
  const claveNombre = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-ZÑ ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  const norm = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const limpio = (t) => String(t ?? '').trim().toUpperCase();

  async function claveHmac(frase) {
    return subtle.importKey('raw', new TextEncoder().encode(frase), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  }
  async function bytes(clave, texto) {
    return new Uint8Array(await subtle.sign('HMAC', clave, new TextEncoder().encode(texto)));
  }
  const num = (b, i, n) => ((b[i] << 8) | b[i + 1]) % n;

  function digitoNss(diez) {
    let s = 0;
    for (let i = 1; i <= 10; i++) { const p = Number(diez[i - 1]) * (2 - (i % 2)); s += Math.floor(p / 10) + (p % 10); }
    return String((10 - (s % 10)) % 10);
  }

  // Fecha de nacimiento: de la CURP (AAMMDD + siglo por el carácter 17) o del RFC; si no hay, una estable ficticia.
  function nacimiento(curp, rfc) {
    const c = limpio(curp), r = limpio(rfc);
    let aa, mm, dd, siglo = null;
    if (/^[A-Z]{4}\d{6}/.test(c)) { aa = +c.slice(4, 6); mm = +c.slice(6, 8); dd = +c.slice(8, 10); siglo = /\d/.test(c[16] || '') ? 1900 : 2000; }
    else if (/^[A-Z]{4}\d{6}/.test(r)) { aa = +r.slice(4, 6); mm = +r.slice(6, 8); dd = +r.slice(8, 10); }
    else return null;
    const anio = (siglo || (aa > 30 ? 1900 : 2000)) + aa;
    const f = new Date(Date.UTC(anio, mm - 1, dd));
    return isNaN(f) ? null : f;
  }
  const iso = (f) => f.toISOString().slice(0, 10);
  const aammdd = (f) => iso(f).slice(2).replace(/-/g, '');

  function parseFecha(v) {
    const t = String(v ?? '').trim(); if (!t) return null;
    let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
    return null;
  }

  // Código estable por coordinador (no depende del orden de las filas): mismo coordinador → mismo código en cada carga.
  async function codigoCoordinador(clave, nombreNormalizado) {
    const b = await bytes(clave, 'coordinador|' + nombreNormalizado);
    return 'COORDINADOR ' + LETRAS[num(b, 0, LETRAS.length)] + LETRAS[num(b, 2, LETRAS.length)] + String(num(b, 4, 90) + 10);
  }

  async function transformar(filas, opciones) {
    const op = Object.assign({ factor: 1, desfaseDias: 0, conservarNumeroInterno: false }, opciones || {});
    if (!op.frase || op.frase.length < 12) throw new Error('La frase secreta debe tener al menos 12 caracteres.');
    if (!(op.factor >= 0.5 && op.factor <= 2)) throw new Error('El factor debe estar entre 0.5 y 2.');
    if (!Number.isInteger(op.desfaseDias) || Math.abs(op.desfaseDias) > 60) throw new Error('El desfase debe ser un entero entre -60 y 60 días.');
    if (!Array.isArray(filas) || filas.length < 2) throw new Error('La hoja no tiene filas debajo de los encabezados.');

    // Encabezados: la primera fila (de las primeras 30) con al menos 2 columnas reconocidas.
    let fe = 0;
    for (let i = 0; i < Math.min(filas.length, 30); i++) {
      const n = (filas[i] || []).filter((h) => TRATAMIENTO[norm(h).replace(/\s*\*$/, '')]).length;
      if (n >= 2) { fe = i; break; }
    }
    filas = filas.slice(fe);
    const encabezados = filas[0].map((h) => String(h ?? '').trim());
    const columnas = encabezados.map((t, i) => {
      const trat = TRATAMIENTO[norm(t).replace(/\s*\*$/, '')] || null;
      return { indice: i, titulo: t, tipo: trat, eliminada: !trat, tratamiento: trat ? DESCRIPCION[trat] : 'ELIMINADA: columna no reconocida' };
    }).filter((c) => c.titulo !== '');
    const col = (tipo) => columnas.filter((c) => c.tipo === tipo).map((c) => c.indice);
    const iCurp = col('curp')[0], iRfc = col('rfc')[0], iNss = col('nss')[0], iNom = col('nombre')[0], iAp1 = col('apellido1')[0], iAp2 = col('apellido2')[0], iNomCompleto = col('nombrecompleto')[0];
    const conservadas = columnas.filter((c) => !c.eliminada);

    const clave = await claveHmac(op.frase);
    const coordinadores = new Map(); // nombre normalizado → «COORDINADOR NN» (orden de aparición, estable con la frase)
    const avisos = [];
    const salida = [conservadas.map((c) => c.titulo)];
    const vistos = new Map();
    const curpPorNombre = new Map();

    for (let r = 1; r < filas.length; r++) {
      const f = filas[r];
      if (!f || f.every((v) => String(v ?? '').trim() === '')) continue;
      const curp = iCurp != null ? limpio(f[iCurp]) : '', rfc = iRfc != null ? limpio(f[iRfc]) : '', nss = iNss != null ? String(f[iNss] ?? '').replace(/\D/g, '') : '';
      // Identidad estable por NOMBRE COMPLETO con las palabras ordenadas: así la misma persona recibe la misma
      // identidad en el layout de personal (Nombres + apellidos) y en la base de nómina (una sola columna NOMBRE,
      // en cualquier orden). Si no hay nombre: CURP > RFC > NSS.
      const nombreReal = claveNombre([iNom, iAp1, iAp2, iNomCompleto].filter((i) => i != null).map((i) => f[i]).join(' '));
      const ident = nombreReal ? 'P:' + nombreReal : curp ? 'C:' + curp : rfc ? 'R:' + rfc.slice(0, 10) : nss ? 'N:' + nss : '';
      if (!ident) { avisos.push(`Fila ${r + 1}: sin nombre, CURP, RFC ni NSS; se omite.`); continue; }
      if (nombreReal && curp) {
        const previa = curpPorNombre.get(nombreReal);
        if (previa && previa !== curp) avisos.push(`Fila ${r + 1}: el mismo nombre que otra persona con CURP distinta; recibirán la misma identidad ficticia. Revisa si son homónimos.`);
        else curpPorNombre.set(nombreReal, curp);
      }
      if (vistos.has(ident)) avisos.push(`Fila ${r + 1}: la misma persona que la fila ${vistos.get(ident)} (misma identidad).`);
      else vistos.set(ident, r + 1);
      const b = await bytes(clave, 'persona|' + ident);
      const sexo = /^[A-Z]{4}\d{6}([HM])/.exec(curp)?.[1] || (b[20] % 2 ? 'H' : 'M');
      const nac0 = nacimiento(curp, rfc);
      const nac = nac0 ? new Date(nac0.getTime() + (num(b, 0, 361) - 180) * 86400000) : new Date(Date.UTC(1975 + num(b, 2, 30), num(b, 4, 12), 1 + num(b, 6, 28)));
      const ab = (k) => LETRAS[num(b, k, LETRAS.length)];
      const codigo = Array.from(b.slice(8, 12)).map((x) => x.toString(36).toUpperCase().padStart(2, '0')).join('').slice(0, 4);
      const valores = {
        nombre: NOMBRES[num(b, 12, NOMBRES.length)],
        apellido1: APELLIDOS[num(b, 14, APELLIDOS.length)],
        apellido2: 'EJ' + codigo,
        rfc: 'XX' + ab(16) + ab(18) + aammdd(nac) + ab(22) + ab(24) + String(num(b, 26, 10)),
        curp: 'XX' + ab(16) + ab(18) + aammdd(nac) + sexo + 'NE' + 'XXX' + ab(28) + String(num(b, 30, 10)),
        nss: (() => { const d = '99' + String(((b[1] << 24) >>> 0 | (b[3] << 16) | (b[5] << 8) | b[7]) >>> 0).padStart(10, '0').slice(-8); return d + digitoNss(d); })(),
        numint: String(10000 + num(b, 10, 89999))
      };
      const fila = [];
      for (const c of conservadas) fila.push(await (async () => {
        const v = f[c.indice];
        const vacio = String(v ?? '').trim() === '';
        switch (c.tipo) {
          case 'nombre': case 'apellido1': return valores[c.tipo];
          case 'nombrecompleto': return `${valores.apellido1} ${valores.apellido2} ${valores.nombre}`;
          case 'apellido2': return valores.apellido2;
          case 'rfc': return vacio ? '' : valores.rfc;
          case 'curp': return vacio ? '' : valores.curp;
          case 'nss': return vacio ? '' : valores.nss;
          case 'cp': { const d = String(v ?? '').replace(/\D/g, ''); return d.length === 5 ? d.slice(0, 2) + String(100 + num(b, 32, 899)) : ''; }
          case 'coordinador': {
            if (vacio) return '';
            const k = norm(v);
            if (!coordinadores.has(k)) coordinadores.set(k, await codigoCoordinador(clave, k));
            return coordinadores.get(k);
          }
          case 'fecha': {
            if (vacio) return '';
            const d = parseFecha(v);
            if (!d) { avisos.push(`Fila ${r + 1}, «${c.titulo}»: fecha no reconocida; se deja vacía.`); return ''; }
            return iso(new Date(d.getTime() + op.desfaseDias * 86400000));
          }
          case 'numint': return vacio ? '' : (op.conservarNumeroInterno ? String(v).trim() : valores.numint);
          case 'importe': {
            if (vacio) return '';
            const n = Number(String(v).replace(/[$,\s]/g, ''));
            if (!isFinite(n)) { avisos.push(`Fila ${r + 1}, «${c.titulo}»: importe no numérico; se deja vacío.`); return ''; }
            return Math.round(n * op.factor * 100) / 100;
          }
          case 'estructura': return v;
          default: return v;
        }
      })());
      salida.push(fila);
    }

    const eliminadas = columnas.filter((c) => c.eliminada).map((c) => c.titulo);
    const informe = [
      'BeeHuman · Ejercicio integral · Informe de transformación',
      `Fecha: ${new Date().toISOString()}`,
      `Personas transformadas: ${salida.length - 1}`,
      `Factor de salarios e importes: ${op.factor}  (para comparar con lo real: importe ÷ ${op.factor})`,
      `Desfase de fechas laborales: ${op.desfaseDias} días`,
      `Número interno: ${op.conservarNumeroInterno ? 'CONSERVADO (real)' : 'sustituido'}`,
      `Coordinadores distintos: ${coordinadores.size} (sustituidos por un código estable; la equivalencia NO se guarda)`,
      '', 'Columnas:', ...columnas.map((c) => `  - ${c.titulo}: ${c.tratamiento}`),
      '', `Columnas eliminadas: ${eliminadas.length ? eliminadas.join(', ') : 'ninguna'}`,
      '', `Avisos: ${avisos.length}`, ...avisos.map((a) => '  - ' + a),
      '', 'Este informe no contiene datos personales.'
    ].join('\n');
    const { frase, ...opcionesSinFrase } = op;
    return { filas: salida, columnas, eliminadas, avisos, opciones: opcionesSinFrase, informe };
  }

  const api = { transformar, digitoNss, nacimiento, TRATAMIENTO };
  if (typeof module === 'object' && module.exports) module.exports = api; else raiz.BHTransformar = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
