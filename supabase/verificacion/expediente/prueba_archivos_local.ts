// BeeHuman · B3 · Pruebas LOCALES de la Edge Function «archivos».
// Ejecuta la MISMA lógica (functions/archivos/logica.ts) contra:
//   - la base LOCAL b3api con B3 aplicada y las funciones reales doc_archivo_operar / doc_archivo_destino
//     (llamadas con el rol service_role, como lo hará la función en Supabase);
//   - un Storage SIMULADO en memoria que imita lo que importa de Supabase Storage: destino de subida de un solo uso
//     atado a una clave, sin sobrescribir, límite de 10 MB y tipos declarados del bucket, enlaces de 60 s, borrado
//     por clave exacta. Cada objeto también se refleja en storage.objects local para que la conciliación lo vea.
// Nunca apunta a Supabase. Uso: node prueba_archivos_local.ts   (requiere semilla_archivos_local.sql aplicada)
// LO QUE NO PRUEBA: la API real de Storage ni la verificación real del JWT. Eso es S1–S8 en beehuman-pruebas.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { manejar, tipoReal, type Deps } from '../../functions/archivos/logica.ts';

let pasa = 0, falla = 0;
function ok(c: boolean, n: string, d = '') { if (c) pasa++; else falla++; console.log((c ? 'OK    ' : 'FALLA ') + n + (d ? `  [${d}]` : '')); }

// ------------------------------------------------------------------ base local
function psql(sql: string): { out: string; err: string } {
  const r = spawnSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-h', '/tmp', '-p', '55432', '-U', 'postgres', '-d', 'b3api', '-c', sql], { encoding: 'utf8' });
  return { out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}
const lit = (s: string) => "'" + s.replace(/'/g, "''") + "'";
const q1 = (sql: string) => { const r = psql(sql); if (r.err) throw new Error(r.err); return r.out; };

const U = (s: string) => `0bb3a000-0000-4000-8000-0000000000${s}`;
const T1 = U('a1'), T2 = U('a2');
const ADMIN1 = U('d1'), NOM1 = U('d2'), CONS1 = U('d3'), COORD1 = U('d4'), NOM_INACT = U('d5'), ADMIN2 = U('d6'), NOM2 = U('d7');
const doc = (tenant: string, clave: string) => q1(`select d.id from public.documentos d join public.doc_tipos t on t.id = d.tipo_id where d.tenant_id = ${lit(tenant)} and t.clave = ${lit(clave)}`);
const D_CONTRATO = doc(T1, 'contrato'), D_CURP = doc(T1, 'curp'), D_CURP_T2 = doc(T2, 'curp');
const estadoDoc = (d: string) => q1(`select public.doc__estado(${lit(d)})`);
const vigente = (d: string) => q1(`select coalesce(version_vigente_id::text, '') from public.documentos where id = ${lit(d)}`);
const ver = (v: string, campo: string) => q1(`select coalesce(${campo}::text, '') from public.documento_versiones where id = ${lit(v)}`);
const ubi = (v: string, campo: string) => q1(`select coalesce(${campo}::text, '') from public.documento_ubicaciones where version_id = ${lit(v)}`);
const cuenta = (sql: string) => Number(q1(sql));
const eventos = (tenant: string) => cuenta(`select count(*) from public.documento_eventos where tenant_id = ${lit(tenant)}`);
const versiones = () => cuenta(`select count(*) from public.documento_versiones`);

// ------------------------------------------------------------------ Storage simulado
type Obj = { bytes: Uint8Array; tipo: string };
const bucket = new Map<string, Obj>();
const destinos = new Map<string, { clave: string; usado: boolean }>();
const enlaces = new Map<string, { clave: string; vence: number }>();
let reloj = Date.now();
const BUCKET_MIMES = ['application/pdf', 'image/jpeg', 'image/png'], BUCKET_MAX = 10 * 1024 * 1024;
function reflejar(clave: string, o: Obj | null) {
  if (o) q1(`insert into storage.objects (bucket_id, name, metadata) values ('expedientes', ${lit(clave)}, jsonb_build_object('size', ${o.bytes.length}, 'mimetype', ${lit(o.tipo)}))
              on conflict (bucket_id, name) do update set metadata = excluded.metadata, updated_at = now()`);
  else q1(`set storage.allow_delete_query = 'true'; delete from storage.objects where bucket_id = 'expedientes' and name = ${lit(clave)}`);
}
// Lo que hará el navegador con el destino firmado (uploadToSignedUrl).
function subirConDestino(token: string, ruta: string, bytes: Uint8Array, tipo: string): string {
  const d = destinos.get(token);
  if (!d) return 'destino inválido';
  if (d.clave !== ruta) return 'ruta distinta al destino';
  if (d.usado) return 'destino ya usado';
  if (bucket.has(ruta)) return 'el objeto ya existe';
  if (bytes.length > BUCKET_MAX) return 'supera el límite del bucket';
  if (!BUCKET_MIMES.includes(tipo)) return 'tipo no permitido por el bucket';
  d.usado = true; const o = { bytes, tipo }; bucket.set(ruta, o); reflejar(ruta, o); return 'subido';
}
function descargarConEnlace(url: string, clave?: string): Uint8Array | string {
  const e = enlaces.get(url);
  if (!e) return 'enlace inválido';
  if (clave && clave !== e.clave) return 'clave distinta';
  if (reloj > e.vence) return 'enlace vencido';
  const o = bucket.get(e.clave); return o ? o.bytes : 'no existe';
}
// Manipulación (equivale a usar la llave de servicio fuera de BeeHuman)
function manipularReemplazar(clave: string, bytes: Uint8Array) { const o = { bytes, tipo: bucket.get(clave)!.tipo }; bucket.set(clave, o); reflejar(clave, o); }
function manipularBorrar(clave: string) { bucket.delete(clave); reflejar(clave, null); }
function manipularSubirSinRegistro(clave: string, bytes: Uint8Array) { const o = { bytes, tipo: 'application/pdf' }; bucket.set(clave, o); reflejar(clave, o); }

// ------------------------------------------------------------------ deps
const tokens = new Map<string, string>([
  ['jwt-admin1', ADMIN1], ['jwt-nom1', NOM1], ['jwt-cons1', CONS1], ['jwt-coord1', COORD1],
  ['jwt-nom-inactiva', NOM_INACT], ['jwt-admin2', ADMIN2], ['jwt-nom2', NOM2]]);
const logs: string[] = [];
const fallas = { destino: false, leer: false, eliminar: false };
const deps: Deps = {
  async getUser(jwt) { const id = tokens.get(jwt); return id ? { id } : null; },
  async rpc(funcion, params) {
    const args = funcion === 'doc_archivo_operar'
      ? `${lit(String(params.p_actor))}::uuid, ${lit(String(params.p_accion))}, ${lit(JSON.stringify(params.p_datos))}::jsonb`
      : `${lit(String(params.p_actor))}::uuid, ${lit(String(params.p_version_id))}::uuid`;
    const r = psql(`set role service_role; select public.${funcion}(${args})::text`);
    if (r.err) {
      const m = r.err.match(/ERROR:\s+([0-9A-Z]{5}):\s+([^\n]*)/);
      return { data: null, error: { code: m?.[1], message: m?.[2] || r.err } };
    }
    return { data: JSON.parse(r.out), error: null };
  },
  async crearDestinoSubida(clave) {
    if (fallas.destino) return { error: 'servicio no disponible' };
    const token = crypto.randomUUID(); destinos.set(token, { clave, usado: false }); return { token };
  },
  async leerObjeto(clave) {
    if (fallas.leer) return { error: 'lectura' };
    const o = bucket.get(clave); return o ? { existe: true, bytes: o.bytes, tipo: o.tipo } : { existe: false };
  },
  async eliminarObjeto(clave) {
    if (fallas.eliminar) return { error: 'eliminar' };
    if (!bucket.has(clave)) return { error: 'no confirmado' };
    bucket.delete(clave); reflejar(clave, null); return { ok: true };
  },
  async enlaceDescarga(clave, segundos) {
    const url = 'https://local.invalid/sign/' + crypto.randomUUID(); enlaces.set(url, { clave, vence: reloj + segundos * 1000 }); return { url };
  },
  log(c, d) { logs.push(c + (d ? ' ' + d : '')); },
};
const llamar = (jwt: string | null, cuerpo: any) => manejar(jwt, cuerpo, deps);

// ------------------------------------------------------------------ archivos ficticios
const sha = (b: Uint8Array) => crypto.createHash('sha256').update(b).digest('hex');
function pdf(kb: number) { const b = Buffer.alloc(kb * 1024, 0x20); Buffer.from('%PDF-1.4\n% BeeHuman prueba\n').copy(b); Buffer.from('\n%%EOF\n').copy(b, b.length - 7); return new Uint8Array(b); }
function jpg(kb: number) { const b = crypto.randomBytes(kb * 1024); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; b[3] = 0xe0; return new Uint8Array(b); }
function png(kb: number) { const b = crypto.randomBytes(kb * 1024); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); return new Uint8Array(b); }
const CONTRATO = pdf(50), FOTO = jpg(1536), ESCANEO = png(300);
const FALSO = new Uint8Array(Buffer.from('<html><body>no soy un PDF</body></html>'));

async function subirCompleto(jwt: string, documento_id: string, nombre: string, mime: string, bytes: Uint8Array, tipoSubida = mime) {
  const p = await llamar(jwt, { accion: 'preparar', documento_id, nombre, mime, tamano: bytes.length, origen: 'archivo' });
  if (p.status !== 200) return { p, s: '', c: null as any };
  const s = subirConDestino(p.body.token as string, p.body.ruta as string, bytes, tipoSubida);
  const c = await llamar(jwt, { accion: 'confirmar', version_id: p.body.version_id });
  return { p, s, c };
}

async function main() {
  const evT1_0 = eventos(T1), evT2_0 = eventos(T2);

  // ---------------- A · Autenticación y entrada
  let r = await llamar(null, { accion: 'preparar' });
  ok(r.status === 401, 'A1 sin token → 401');
  r = await llamar('jwt-falso', { accion: 'preparar' });
  ok(r.status === 401, 'A2 token que Auth no reconoce (falso, vencido o de usuario bloqueado) → 401');
  r = await llamar('jwt-nom1', { accion: 'borrar', version_id: D_CONTRATO });
  ok(r.status === 400, 'A3 acción no permitida (p. ej. «borrar») → 400; la función no tiene acción de borrado');
  r = await llamar('jwt-nom1', { accion: 'confirmar', version_id: '../../otra/clave' });
  ok(r.status === 400, 'A4 identificador que no es UUID (intento de ruta) → 400 sin llamar a la base');
  const v0 = versiones();
  const casos: [string, any][] = [
    ['foto.heic', { mime: 'image/heic', tamano: 1000 }], ['vacio.pdf', { mime: 'application/pdf', tamano: 0 }],
    ['grande.pdf (10 MB + 1)', { mime: 'application/pdf', tamano: 10 * 1024 * 1024 + 1 }], ['tamaño no entero', { mime: 'application/pdf', tamano: '50' }],
  ];
  let todos400 = true;
  for (const [, c] of casos) { const x = await llamar('jwt-nom1', { accion: 'preparar', documento_id: D_CONTRATO, nombre: 'x', ...c }); if (x.status !== 400) todos400 = false; }
  ok(todos400 && versiones() === v0, 'A5 preparar rechaza HEIC, 0 bytes, 10 MB + 1 y tamaño no numérico antes de crear versión', `versiones ${v0}→${versiones()}`);

  // ---------------- F · Flujo normal, integridad y versiones
  const c1 = await subirCompleto('jwt-nom1', D_CONTRATO, 'C:\\Users\\x\\contrato\u0007.pdf', 'application/pdf', CONTRATO);
  const v1 = c1.p.body.version_id as string, k1 = c1.p.body.ruta as string;
  ok(c1.p.status === 200 && c1.s === 'subido' && c1.c.status === 200 && c1.c.body.ok === true, 'F1 Nómina: preparar → subir con destino → confirmar', `${c1.p.status}/${c1.s}/${c1.c?.status}`);
  ok(k1 === `${T1}/${U('b1')}/${D_CONTRATO}/v1-${v1}.pdf`, 'F2 la clave la decide la base: cliente/persona/documento/v1-versión.pdf (sin nombre del archivo)');
  ok(ver(v1, 'nombre_original') === 'contrato.pdf', 'F3 el nombre visible se limpia (sin ruta ni caracteres de control)', ver(v1, 'nombre_original'));
  ok(ver(v1, 'sha256') === sha(CONTRATO) && ver(v1, 'tamano_bytes') === String(CONTRATO.length) && ver(v1, 'mime_detectado') === 'application/pdf',
     'F4 S4 integridad: SHA-256, tamaño y tipo guardados = los del archivo almacenado');
  ok(vigente(D_CONTRATO) === v1 && estadoDoc(D_CONTRATO) === 'entregado', 'F5 el documento queda entregado con v1 vigente');
  r = await llamar('jwt-nom1', { accion: 'confirmar', version_id: v1 });
  ok(r.status === 409 && ver(v1, 'estado_archivo') === 'disponible', 'F6 confirmar dos veces → 409; la versión no cambia');
  ok(subirConDestino(c1.p.body.token as string, k1, pdf(10), 'application/pdf') !== 'subido' && sha(bucket.get(k1)!.bytes) === sha(CONTRATO),
     'F7 S6d el destino de subida no se reutiliza; el objeto original queda intacto');

  // nueva versión: la vigente cambia solo al confirmar
  const p2 = await llamar('jwt-admin1', { accion: 'preparar', documento_id: D_CONTRATO, nombre: 'contrato-firmado.png', mime: 'image/png', tamano: ESCANEO.length, origen: 'archivo' });
  const v2 = p2.body.version_id as string;
  ok(p2.status === 200 && p2.body.numero === 2 && vigente(D_CONTRATO) === v1 && estadoDoc(D_CONTRATO) === 'entregado', 'F8 Administrador prepara v2; mientras no se confirma, v1 sigue vigente');
  ok(subirConDestino(p2.body.token as string, k1, ESCANEO, 'image/png') === 'ruta distinta al destino', 'F9 S6e el destino de v2 no sirve para escribir en la clave de v1');
  subirConDestino(p2.body.token as string, p2.body.ruta as string, ESCANEO, 'image/png');
  r = await llamar('jwt-admin1', { accion: 'confirmar', version_id: v2 });
  ok(r.status === 200 && vigente(D_CONTRATO) === v2 && ver(v1, 'estado_archivo') === 'disponible' && bucket.has(k1),
     'F10 al confirmar v2 pasa a vigente; v1 se conserva como historial (registro y objeto)');
  const v0c = versiones();
  r = await llamar('jwt-nom1', { accion: 'preparar', documento_id: D_CURP, nombre: 'x.png', mime: 'image/png', tamano: 100, origen: 'camara', optimizada: true });
  const r2 = await llamar('jwt-nom1', { accion: 'preparar', documento_id: D_CURP, nombre: 'x.pdf', mime: 'application/pdf', tamano: 100, origen: 'archivo', optimizada: true });
  ok(r.status === 400 && r2.status === 400 && versiones() === v0c, 'F11 A2: «optimizada» solo para foto JPG de cámara; PNG o PDF optimizados → 400 sin versión');

  // abrir / descargar
  const evAntes = eventos(T1);
  r = await llamar('jwt-nom1', { accion: 'abrir', version_id: v2 });
  const url = r.body.url as string;
  ok(r.status === 200 && r.body.expira_en_segundos === 60 && eventos(T1) === evAntes + 1, 'F12 abrir: enlace de 60 s y evento registrado');
  const bajada = descargarConEnlace(url);
  ok(typeof bajada !== 'string' && sha(bajada) === sha(ESCANEO), 'F13 S6a el enlace entrega el archivo correcto (SHA-256 igual)');
  reloj += 61_000;
  ok(descargarConEnlace(url) === 'enlace vencido', 'F14 S6b (simulado) a los 61 s el enlace ya no sirve');
  r = await llamar('jwt-admin1', { accion: 'descargar', version_id: v1 });
  ok(r.status === 200 && descargarConEnlace(r.body.url as string, k1 + 'x') === 'clave distinta', 'F15 S6c (simulado) el enlace no sirve para otra clave; historial v1 descargable');

  // ---------------- R · Rechazos y D-B3-1
  const vAntes = vigente(D_CONTRATO);
  const f = await subirCompleto('jwt-nom1', D_CONTRATO, 'falso.pdf', 'application/pdf', FALSO);
  const vf = f.p.body.version_id as string, kf = f.p.body.ruta as string;
  ok(f.s === 'subido', 'R1 el bucket acepta falso.pdf porque solo revisa el tipo declarado (por eso la función revisa los bytes)');
  ok(f.c.status === 422 && /contenido real/.test(String(f.c.body.motivo)) && f.c.body.eliminado === true, 'R2 falso.pdf (HTML) → rechazado por contenido real', String(f.c.body.motivo));
  ok(!bucket.has(kf) && cuenta(`select count(*) from storage.objects where name = ${lit(kf)}`) === 0, 'R3 D-B3-1 se eliminó SOLO ese objeto');
  ok(ver(vf, 'estado_archivo') === 'rechazado' && ubi(vf, 'estado') === 'rechazado' && ubi(vf, 'objeto_eliminado') === 'true' && vigente(D_CONTRATO) === vAntes && bucket.has(k1),
     'R4 la versión rechazada queda en el historial con su motivo; la vigente y v1 no cambian');
  const m = await subirCompleto('jwt-nom1', D_CURP, 'curp.pdf', 'application/pdf', ESCANEO);
  ok(m.c.status === 422 && !bucket.has(m.p.body.ruta as string), 'R5 PNG declarado como PDF → rechazado y eliminado (bytes ≠ tipo declarado)');
  const pn = await llamar('jwt-nom1', { accion: 'preparar', documento_id: D_CURP, nombre: 'curp.jpg', mime: 'image/jpeg', tamano: FOTO.length });
  r = await llamar('jwt-nom1', { accion: 'confirmar', version_id: pn.body.version_id });
  ok(r.status === 422 && /no llegó/.test(String(r.body.motivo)) && ubi(pn.body.version_id as string, 'estado') === 'rechazado', 'R6 confirmar sin haber subido → «el archivo no llegó»');
  fallas.eliminar = true;
  const h = await subirCompleto('jwt-nom1', D_CURP, 'otro-falso.pdf', 'application/pdf', FALSO);
  fallas.eliminar = false;
  const vh = h.p.body.version_id as string;
  const conc = q1(`select string_agg(tipo || ':' || detalle, ';') from public.doc_conciliacion(${lit(T1)}) where version_id = ${lit(vh)}`);
  ok(h.c.status === 422 && h.c.body.eliminado === false && ubi(vh, 'estado') === 'huerfano_conocido' && /huerfano:rechazado; no se pudo eliminar/.test(conc) && estadoDoc(D_CURP) !== 'entregado',
     'R7 si Storage falla al eliminar: «huérfano conocido», visible en la conciliación, nunca entregado', conc);
  fallas.destino = true;
  const v0b = versiones();
  r = await llamar('jwt-nom1', { accion: 'preparar', documento_id: D_CURP, nombre: 'curp.pdf', mime: 'application/pdf', tamano: CONTRATO.length });
  fallas.destino = false;
  const vd = q1(`select id from public.documento_versiones where documento_id = ${lit(D_CURP)} order by numero desc limit 1`);
  ok(r.status === 503 && versiones() === v0b + 1 && ver(vd, 'estado_archivo') === 'rechazado' && ubi(vd, 'estado') === 'rechazado' && estadoDoc(D_CURP) === 'falta',
     'R8 si Storage no da destino: 503 y la versión se cierra como rechazada (no queda «subida incompleta»)');
  const pl = await llamar('jwt-nom1', { accion: 'preparar', documento_id: D_CURP, nombre: 'curp.jpg', mime: 'image/jpeg', tamano: FOTO.length, origen: 'camara', optimizada: true });
  subirConDestino(pl.body.token as string, pl.body.ruta as string, FOTO, 'image/jpeg');
  ok(estadoDoc(D_CURP) === 'subida_incompleta', 'R9 subida sin confirmar → «subida incompleta», no entregado');
  fallas.leer = true;
  r = await llamar('jwt-nom1', { accion: 'confirmar', version_id: pl.body.version_id });
  fallas.leer = false;
  ok(r.status === 503 && ver(pl.body.version_id as string, 'estado_archivo') === 'pendiente_confirmar', 'R10 si no se puede leer el objeto: 503 y la versión sigue pendiente (se puede reintentar)');
  r = await llamar('jwt-nom1', { accion: 'confirmar', version_id: pl.body.version_id });
  ok(r.status === 200 && estadoDoc(D_CURP) === 'entregado' && ver(pl.body.version_id as string, 'sha256') === sha(FOTO), 'R11 el reintento confirma la foto (JPG 1.5 MB)');
  ok(ver(pl.body.version_id as string, 'origen') === 'camara' && ver(pl.body.version_id as string, 'optimizada') === 'true', 'R12 la foto de cámara optimizada queda registrada como tal');
  const vfoto = pl.body.version_id as string;

  // ---------------- S2 · Otro cliente
  const evT2 = eventos(T2), bT2 = [...bucket.keys()].filter(k => k.startsWith(T2)).length;
  const t2 = await subirCompleto('jwt-nom2', D_CURP_T2, 'curp-t2.pdf', 'application/pdf', CONTRATO);
  const vT2 = t2.p.body.version_id as string;
  const evT2b = eventos(T2);
  let s2 = true; const det: string[] = [];
  for (const jwt of ['jwt-admin1', 'jwt-nom1']) {
    for (const cuerpo of [{ accion: 'preparar', documento_id: D_CURP_T2, nombre: 'x.pdf', mime: 'application/pdf', tamano: 100 },
                          { accion: 'confirmar', version_id: vT2 }, { accion: 'abrir', version_id: vT2 },
                          { accion: 'descargar', version_id: vT2 }, { accion: 'verificar', version_id: vT2 }]) {
      const x = await llamar(jwt, cuerpo); if (x.status !== 403 || x.body.url) { s2 = false; det.push(`${jwt}:${cuerpo.accion}=${x.status}`); }
    }
  }
  ok(t2.c.status === 200 && s2 && eventos(T2) === evT2b && evT2b === evT2 + 2, 'S2 Administrador y Nómina de T1 sobre T2: 403 en las 5 acciones, sin enlaces ni eventos en T2', det.join(' '));
  ok([...bucket.keys()].filter(k => k.startsWith(T2)).length === bT2 + 1, 'S2b T2 solo tiene el objeto que subió su propia Nómina');

  // ---------------- S3 · Roles sin permiso
  const evT1 = eventos(T1), nObj = bucket.size, nVer = versiones();
  let s3 = true; const det3: string[] = [];
  for (const jwt of ['jwt-cons1', 'jwt-coord1', 'jwt-nom-inactiva']) {
    for (const cuerpo of [{ accion: 'preparar', documento_id: D_CONTRATO, nombre: 'x.pdf', mime: 'application/pdf', tamano: 100 },
                          { accion: 'confirmar', version_id: v2 }, { accion: 'abrir', version_id: v2 },
                          { accion: 'descargar', version_id: v2 }, { accion: 'verificar', version_id: v2 }]) {
      const x = await llamar(jwt, cuerpo); if (x.status !== 403 || x.body.url) { s3 = false; det3.push(`${jwt}:${cuerpo.accion}=${x.status}`); }
    }
  }
  ok(s3 && eventos(T1) === evT1 && bucket.size === nObj && versiones() === nVer, 'S3 Consulta, Coordinador y Nómina desactivada: 403 en las 5 acciones; sin eventos, versiones ni objetos', det3.join(' '));

  // ---------------- S4 / S5 · Manipulación y verificación
  r = await llamar('jwt-admin1', { accion: 'verificar', version_id: v2 });
  ok(r.status === 200 && r.body.estado_archivo === 'disponible', 'V1 verificar un archivo íntegro → disponible');
  const k2 = p2.body.ruta as string;
  manipularReemplazar(k2, png(300));
  r = await llamar('jwt-admin1', { accion: 'verificar', version_id: v2 });
  ok(r.body.estado_archivo === 'modificado' && estadoDoc(D_CONTRATO) === 'modificado', 'V2 S4 objeto reemplazado fuera de BeeHuman → «modificado»; deja de contar como entregado');
  r = await llamar('jwt-nom1', { accion: 'abrir', version_id: v2 });
  ok(r.status === 400 && !r.body.url, 'V3 un archivo modificado no se puede abrir (no se emite enlace)');
  const kfoto = q1(`select clave from public.documento_ubicaciones where version_id = ${lit(vfoto)}`);
  manipularBorrar(kfoto);
  r = await llamar('jwt-nom1', { accion: 'verificar', version_id: vfoto });
  const falt = q1(`select count(*) from public.doc_conciliacion(${lit(T1)}) where tipo = 'faltante' and version_id = ${lit(vfoto)}`);
  ok(r.body.estado_archivo === 'no_disponible' && estadoDoc(D_CURP) === 'no_disponible', 'V4 S5 objeto borrado fuera de BeeHuman → «no disponible»; deja de contar como entregado');
  manipularReemplazar(k1, CONTRATO); // sin cambio real: mismo contenido
  manipularBorrar(k1);
  const falt2 = q1(`select count(*) from public.doc_conciliacion(${lit(T1)}) where tipo = 'faltante' and version_id = ${lit(v1)}`);
  ok(falt2 === '1', 'V5 S5 la conciliación detecta el faltante aun ANTES de que alguien pida «verificar»');
  r = await llamar('jwt-nom1', { accion: 'verificar', version_id: vf });
  ok(r.status === 409, 'V6 no se verifica una versión rechazada');
  const huerf = `${T1}/zz-sin-registro/archivo.pdf`;
  manipularSubirSinRegistro(huerf, pdf(5));
  const h1 = q1(`select count(*) from public.doc_conciliacion(${lit(T1)}) where tipo = 'huerfano' and clave = ${lit(huerf)}`);
  const h2 = q1(`select count(*) from public.doc_conciliacion(${lit(T2)}) where clave = ${lit(huerf)}`);
  ok(h1 === '1' && h2 === '0', 'V7 objeto sin registro → huérfano solo en la conciliación de su cliente');
  void falt;

  // ---------------- S7 · Trazabilidad y bitácora
  const acc = q1(`select string_agg(distinct accion, ',' order by accion) from public.documento_eventos where tenant_id = ${lit(T1)}`);
  const necesarias = ['preparar_subida', 'confirmar', 'nueva_version', 'abrir', 'descargar', 'rechazar_subida', 'verificar', 'estado_archivo'];
  ok(necesarias.every(a => acc.split(',').includes(a)), 'S7 historial con preparar_subida, confirmar, nueva_version, abrir, descargar, rechazar_subida, verificar y estado_archivo', acc);
  const sinAutor = cuenta(`select count(*) from public.documento_eventos where tenant_id = ${lit(T1)} and accion in (${necesarias.map(lit).join(',')}) and (actor_id is null or en is null)`);
  ok(sinAutor === 0, 'S7b cada evento de archivo tiene autor y hora');
  const detalles = q1(`select coalesce(string_agg(detalle::text, ' '), '') from public.documento_eventos where tenant_id in (${lit(T1)}, ${lit(T2)})`);
  ok(!/contrato[-.]|falso|curp\.|\.pdf|\.jpg|\.png/i.test(detalles), 'S7c los eventos no guardan nombres de archivo ni claves');
  const bit = logs.join('\n');
  ok(!/[0-9a-f]{8}-[0-9a-f]{4}|\.pdf|\.jpg|\.png|@/i.test(bit), 'S7d la bitácora de la función solo lleva códigos (sin claves, nombres, correos ni IDs)', logs.join(' | '));

  // ---------------- K · Unidades de apoyo
  ok(tipoReal(CONTRATO) === 'application/pdf' && tipoReal(FOTO) === 'image/jpeg' && tipoReal(ESCANEO) === 'image/png' && tipoReal(FALSO) === null,
     'K1 detección por bytes: PDF, JPG, PNG; HTML no se reconoce');
  void evT1_0; void evT2_0;

  console.log(`\nRESUMEN|archivos local|pasa=${pasa}|falla=${falla}|objetos simulados=${bucket.size}`);
  process.exit(falla ? 1 : 0);
}
main().catch(e => { console.error('ERROR', e); process.exit(2); });
