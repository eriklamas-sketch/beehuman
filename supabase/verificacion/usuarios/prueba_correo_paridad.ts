// BeeHuman · B1 · Paridad de la regla de formato de correo: Edge Function (logica.ts) = formulario (app/usuarios.js).
// También muestra qué casos aceptaba la regla anterior (/^[^\s@]+@[^\s@]+\.[^\s@]+$/), la que dejó pasar el 1-dic un
// correo inválido hasta Auth.  Uso: node supabase/verificacion/usuarios/prueba_correo_paridad.ts   (Node 22+)
import { readFileSync } from 'node:fs';
import { validarCorreo as deFuncion, MENSAJE_CORREO as msgFuncion } from '../../functions/admin-usuarios/logica.ts';

const fuente = readFileSync(new URL('../../../app/usuarios.js', import.meta.url), 'utf8');
const m = fuente.match(/\/\/ BH-CORREO-INICIO[\s\S]*?\n([\s\S]*?)\n\s*\/\/ BH-CORREO-FIN/);
if (!m) throw new Error('No se encontró la regla en app/usuarios.js');
const { validarCorreo: deFormulario, MENSAJE_CORREO: msgFormulario } = new Function(m[1] + '\nreturn { validarCorreo, MENSAJE_CORREO };')();
const anterior = (c: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.trim());

let pasa = 0, falla = 0;
function ok(c: boolean, n: string, d = '') { if (c) pasa++; else falla++; console.log((c ? 'OK    ' : 'FALLA ') + n + (d ? `  [${d}]` : '')); }

ok(msgFuncion === msgFormulario, 'P0 el mensaje al usuario es idéntico en ambos lados');
const VALIDOS: [string, string][] = [
  ['Nuevo@Demo.invalid', 'nuevo@demo.invalid'], ['  erik.lamas+b1a@gmail.com  ', 'erik.lamas+b1a@gmail.com'],
  ["o'brien@empresa.com.mx", "o'brien@empresa.com.mx"], ['a.b-c_d@sub.empresa.mx', 'a.b-c_d@sub.empresa.mx'],
  ['x@empresa.co', 'x@empresa.co'], ['nomina@xn--compaa-zwa.mx', 'nomina@xn--compaa-zwa.mx'], ['RH@EMPRESA.COM', 'rh@empresa.com'],
];
const INVALIDOS = ['josé@demo.invalid', 'nombre@demo..invalid', 'nombre@.demo.invalid', 'nombre.@demo.invalid', '.nombre@demo.invalid',
  'nom..bre@demo.invalid', 'nombre@demo.invalid.', 'nombre@-demo.invalid', 'nombre@demo-.invalid', 'nombre@demo.c', 'nombre@demo.c0m',
  'nombre@de_mo.invalid', 'nom"bre@demo.invalid', 'nombre(x)@demo.invalid', 'nombre​@demo.invalid', 'nombre@demo,invalid.mx',
  'nombre@demo.invalid<script>', 'a@b@demo.invalid', 'nombre demo@demo.invalid', 'nombredemo.invalid', 'nombre@demo', '', '   ',
  'x'.repeat(65) + '@demo.invalid', 'a@' + 'b'.repeat(250) + '.mx'];
for (const [c, norm] of VALIDOS) {
  const f = deFuncion(c), p = deFormulario(c);
  ok(f.ok && p.ok && (f as any).email === norm && p.email === norm, `P1 válido ${JSON.stringify(c)} → ${norm} (ambos)`);
}
let antesPasaban = 0;
for (const c of INVALIDOS) {
  const f = deFuncion(c), p = deFormulario(c); if (anterior(c)) antesPasaban++;
  ok(!f.ok && !p.ok && (f as any).motivo === p.motivo, `P2 inválido ${JSON.stringify(c)} rechazado por ambos (${(f as any).motivo})${anterior(c) ? ' · la regla anterior lo ACEPTABA' : ''}`);
}
ok(antesPasaban >= 15, `P3 la regla anterior aceptaba ${antesPasaban} de ${INVALIDOS.length} correos inválidos; la nueva, 0`);
console.log(`RESUMEN|PASA ${pasa}|FALLA ${falla}`);
