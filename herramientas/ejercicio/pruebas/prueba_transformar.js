// BeeHuman · Ejercicio · Pruebas del núcleo de transformación. Uso: node herramientas/ejercicio/pruebas/prueba_transformar.js
const T = require('../transformar_nucleo.js');
let pasa = 0, falla = 0; const ok = (c, n) => { if (c) pasa++; else falla++; console.log((c ? 'OK    ' : 'FALLA ') + n); };
const CURP_RE = /^[A-Z][AEIOUX][A-Z]{2}[0-9]{2}(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])[HM](AS|BC|BS|CC|CS|CH|CL|CM|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QO|QR|SP|SL|SR|TC|TL|TS|VZ|YN|ZS|NE)[B-DF-HJ-NP-TV-Z]{3}[A-Z0-9][0-9]$/;
const RFC_RE = /^[A-ZÑ&]{4}[0-9]{6}[A-Z0-9]{3}$/;
const nssValido = (v) => /^\d{11}$/.test(v) && T.digitoNss(v.slice(0, 10)) === v[10];
const enc = ['Nombres *','Primer apellido *','Segundo apellido','Empresa *','Proyecto','RFC','CURP','NSS','CP fiscal','Registro patronal','Puesto','Coordinador','Fecha de ingreso','Fecha de antigüedad','Número interno','SDI','Forma de pago 1','Periodicidad 1','Modalidad 1','Importe 1','Teléfono celular','Correo','Banco','CLABE'];
const real = [
  ['JUAN CARLOS','PEREZ','LOPEZ','GEMSA','OBRA NORTE','PELJ850315AB1','PELJ850315HDFRPN09','12345678903','06600','Y1234567890','OPERADOR','MARIA REAL COORD','2019-02-11','2019-02-11','1234','450.50','NOMINA IMSS','SEMANAL','BRUTO','3,200.00','5511112222','juan@correo.com','BANAMEX','002180012345678901'],
  ['ROSA','MARTINEZ','','ROSMA','OBRA SUR','MARR900101XY2','MARR900101MMCRSS05','','11500','Y9999999999','AYUDANTE','maría real coord','15/06/2021','','','300','EFECTIVO','QUINCENAL','NETO','5000','','','',''],
  ['JUAN CARLOS','PEREZ','LOPEZ','GEMSA','OBRA NORTE','PELJ850315AB1','PELJ850315HDFRPN09','12345678903','06600','Y1234567890','OPERADOR','MARIA REAL COORD','2023-01-02','2019-02-11','1234','470','NOMINA IMSS','SEMANAL','BRUTO','3300','','','','']
];
(async () => {
  const filas = [enc, ...real];
  const r = await T.transformar(filas, { frase: 'frase de prueba larga 123', factor: 1.06, desfaseDias: 0 });
  const h = r.filas[0], f1 = r.filas[1], f2 = r.filas[2], f3 = r.filas[3];
  const v = (fila, t) => fila[h.indexOf(t)];
  ok(['Teléfono celular','Correo','Banco','CLABE'].every(c => !h.includes(c)) && r.eliminadas.length === 4, 'T1 columnas no reconocidas (teléfono, correo, banco, CLABE) se eliminan');
  const texto = JSON.stringify(r.filas) + r.informe;
  ok(!/JUAN|PEREZ|LOPEZ|ROSA|MARTINEZ|PELJ|MARR|12345678903|5511112222|juan@|002180|MARIA REAL|1234\b/i.test(texto.replace(/"1234\d/g,'')), 'T2 ningún dato personal original aparece en el resultado ni en el informe');
  ok(CURP_RE.test(v(f1,'CURP')) && CURP_RE.test(v(f2,'CURP')), 'T3 CURP ficticias pasan la validación de BeeHuman (es_curp_valida)');
  ok(RFC_RE.test(v(f1,'RFC')) && RFC_RE.test(v(f2,'RFC')), 'T4 RFC ficticios pasan la validación de BeeHuman (es_rfc_persona_valido)');
  ok(nssValido(v(f1,'NSS')) && v(f2,'NSS') === '', 'T5 NSS ficticio con dígito verificador IMSS válido; vacío se queda vacío');
  ok(v(f1,'CURP') === v(f3,'CURP') && v(f1,'Nombres *') === v(f3,'Nombres *') && v(f1,'NSS') === v(f3,'NSS'), 'T6 la misma persona recibe la misma identidad (filas 1 y 3)');
  ok(/^COORDINADOR [A-Z]{2}\d{2}$/.test(v(f1,'Coordinador')) && v(f1,'Coordinador') === v(f2,'Coordinador'), 'T7 el mismo coordinador (sin importar mayúsculas y acentos) → mismo código');
  const rInv = await T.transformar([enc, real[1], real[0]], { frase: 'frase de prueba larga 123', factor: 1.06, desfaseDias: 0 });
  ok(rInv.filas[2][h.indexOf('Coordinador')] === v(f1,'Coordinador') && rInv.filas[2][h.indexOf('CURP')] === v(f1,'CURP'), 'T7b con otro orden de filas, la persona y el coordinador reciben los mismos códigos (cargas por periodo)');
  ok(v(f1,'Importe 1') === 3392 && v(f1,'SDI') === 477.53, 'T8 importes × factor 1.06 (3,200.00 → 3392; 450.50 → 477.53)');
  ok(v(f2,'Fecha de ingreso') === '2021-06-15' && v(f1,'Fecha de ingreso') === '2019-02-11', 'T9 fechas laborales sin desfase quedan iguales (DD/MM/AAAA → AAAA-MM-DD)');
  ok(v(f1,'Empresa *') === 'GEMSA' && v(f2,'Proyecto') === 'OBRA SUR' && v(f1,'Registro patronal') === 'Y1234567890', 'T10 datos de organización se conservan');
  ok(v(f1,'CP fiscal').startsWith('06') && v(f1,'CP fiscal') !== '06600' && v(f1,'CP fiscal').length === 5, 'T11 CP conserva la entidad y sustituye el resto');
  ok(v(f1,'Número interno') !== '1234' && /^\d{5}$/.test(v(f1,'Número interno')), 'T12 número interno sustituido por uno ficticio');
  ok(v(f1,'CURP')[10] === 'H' && v(f2,'CURP')[10] === 'M', 'T13 se conserva el sexo de la CURP');
  const r2 = await T.transformar(filas, { frase: 'otra frase distinta 456', factor: 1, desfaseDias: 0 });
  ok(r2.filas[1][h.indexOf('CURP')] !== v(f1,'CURP'), 'T14 con otra frase la identidad cambia');
  const r3 = await T.transformar(filas, { frase: 'frase de prueba larga 123', factor: 1, desfaseDias: -14 });
  ok(r3.filas[2][h.indexOf('Fecha de ingreso')] === '2021-06-01', 'T15 desfase de -14 días se aplica a las fechas laborales');
  ok(r.avisos.some(a => /misma persona/.test(a)), 'T16 avisa cuando dos filas son la misma persona');
  ok(!('frase' in r.opciones) && !r.informe.includes('frase de prueba'), 'T17 la frase secreta no aparece en el resultado ni en el informe');
  let err = ''; try { await T.transformar(filas, { frase: 'corta' }); } catch (e) { err = e.message; }
  ok(/12 caracteres/.test(err), 'T18 rechaza una frase de menos de 12 caracteres');
  const fecha = v(f1,'CURP').slice(4,10); const dias = Math.abs((Date.UTC(2000+ +fecha.slice(0,2) - (+fecha.slice(0,2) > 30 ? 100 : 0), +fecha.slice(2,4)-1, +fecha.slice(4,6)) - Date.UTC(1985,2,15))/86400000);
  ok(dias <= 180 && v(f1,'CURP').slice(4,10) !== '850315', 'T19 fecha de nacimiento desplazada y dentro de ±180 días');

  // Base de nómina (carátula ejecutiva): misma identidad que en el layout de personal, encabezados en la fila 3.
  const nom = [['GRUPO','',''],[],['TIPO','SEMANA','PATRON','PARA RESUMEN GENERAL','I. PROYECTO','II. ESTRUCTURA','III. ENCARGADO','NOMBRE','ESTATUS','NETO NOMINA IMSS','NETO NOMINA EFECTIVO','NETO NOMINA TRANSFER','NETO NOMINA','SUBTOTAL DE INCIDENCIAS','PAGA_INCIDENCIA','CUENTA BANCO'],
    ['SEMANAL','51','GEMSA','GEMSA','OBRA NORTE','7.2 COD01','maria real coord','PEREZ LOPEZ JUAN CARLOS','ACTIVO','1000','200','0','1200','150','SI','0021800']];
  const rn = await T.transformar(nom, { frase: 'frase de prueba larga 123', factor: 1.06, desfaseDias: 0 });
  const hn = rn.filas[0], fn = rn.filas[1], vn = (t) => fn[hn.indexOf(t)];
  ok(hn[0] === 'TIPO' && !hn.includes('CUENTA BANCO'), 'N1 encabezados detectados en la fila 3; columna no reconocida eliminada');
  ok(vn('NOMBRE') === `${v(f1,'Primer apellido *')} ${v(f1,'Segundo apellido')} ${v(f1,'Nombres *')}`, 'N2 la persona de la nómina recibe el MISMO nombre ficticio que en el layout de personal');
  ok(vn('III. ENCARGADO') === v(f1,'Coordinador'), 'N3 el encargado de la nómina recibe el mismo código que el coordinador del layout');
  ok(vn('NETO NOMINA') === 1272 && vn('NETO NOMINA IMSS') === 1060 && vn('SUBTOTAL DE INCIDENCIAS') === 159, 'N4 importes de nómina × factor');
  ok(vn('PATRON') === 'GEMSA' && vn('SEMANA') === '51' && vn('PAGA_INCIDENCIA') === 'SI' && vn('II. ESTRUCTURA') === '7.2 COD01', 'N5 datos de periodo y organización se conservan');
  ok(rn.columnas.find(c => c.titulo === 'II. ESTRUCTURA').tratamiento.includes('AVISO'), 'N6 la estructura lleva aviso por posibles nombres de personas');
  console.log(`RESUMEN|PASA ${pasa}|FALLA ${falla}`);
})();
