// BeeHuman · B3 · Servidor LOCAL de pruebas de pantalla para la Edge Function «archivos» y el Storage.
// Ejecuta la MISMA lógica (functions/archivos/logica.ts) contra la base local bhui:
//   - las RPC doc_archivo_operar / doc_archivo_destino se llaman con el rol service_role, como en Supabase;
//   - el JWT se verifica con el secreto LOCAL (igual que PostgREST local);
//   - Storage SIMULADO en memoria con lo que importa de Supabase Storage: destino de subida de un solo uso atado a una
//     clave, sin sobrescribir, límite de 10 MB y tipos del bucket, enlaces de 60 s y borrado por clave exacta.
//     Cada objeto se refleja en storage.objects local (uso de almacenamiento y conciliación lo ven).
// Rutas (Playwright reenvía aquí lo que la página manda a *.supabase.co):
//   POST /archivos                                   → manejar(jwt, cuerpo)
//   PUT  /storage/object/upload/sign/expedientes/... → subida directa del navegador (uploadToSignedUrl, multipart)
//   GET  /storage/object/sign/expedientes/...        → enlace de 60 s (ver/descargar)
//   POST /_prueba/{reemplazar|borrar}                → manipulación fuera de BeeHuman (equivale a la llave de servicio)
//   GET  /_prueba/estado                              → objetos, destinos y bitácora (para las pruebas)
// Solo 127.0.0.1. Nunca apunta a Supabase. Uso: node servidor_local_archivos.ts [puerto]
import http from 'node:http';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { manejar, type Deps } from '../../functions/archivos/logica.ts';

const SECRETO = 'beehuman-local-solo-pruebas-secreto-de-32-caracteres-o-mas';
const PUERTO = Number(process.argv[2] || 3030);
const BASE_PUBLICA = 'https://sflvpgkmtaxzogpgetxn.supabase.co/storage/v1';
const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
function verificar(jwt: string): any {
  const [h, p, f] = jwt.split('.');
  if (!f || b64(crypto.createHmac('sha256', SECRETO).update(`${h}.${p}`).digest()) !== f) return null;
  const c = JSON.parse(Buffer.from(p, 'base64url').toString());
  return c.exp && c.exp * 1000 < Date.now() ? null : c;
}
function psql(sql: string): { out: string; err: string } {
  const r = spawnSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-h', '/tmp', '-p', '55432', '-U', 'postgres', '-d', 'bhui', '-c', sql], { encoding: 'utf8' });
  return { out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}
const lit = (s: string) => "'" + s.replace(/'/g, "''") + "'";

type Obj = { bytes: Uint8Array; tipo: string };
const bucket = new Map<string, Obj>();
const destinos = new Map<string, { clave: string; usado: boolean }>();
const enlaces = new Map<string, { clave: string; vence: number }>();
const bitacora: string[] = [];
const subidas: string[] = [];
const BUCKET_MIMES = ['application/pdf', 'image/jpeg', 'image/png'], BUCKET_MAX = 10 * 1024 * 1024;
function reflejar(clave: string, o: Obj | null) {
  const r = o ? psql(`insert into storage.objects (bucket_id, name, metadata) values ('expedientes', ${lit(clave)}, jsonb_build_object('size', ${o.bytes.length}, 'mimetype', ${lit(o.tipo)}))
                      on conflict (bucket_id, name) do update set metadata = excluded.metadata, updated_at = now()`)
              : psql(`set storage.allow_delete_query = 'true'; delete from storage.objects where bucket_id = 'expedientes' and name = ${lit(clave)}`);
  if (r.err) bitacora.push('REFLEJAR ' + r.err.slice(0, 80));
}

const deps: Deps = {
  async getUser(jwt) {
    const c = verificar(jwt); if (!c?.sub) return null;
    const b = psql(`select coalesce(banned_until > now(), false) from auth.users where id = ${lit(c.sub)}`).out;
    return b === 't' || b === '' ? null : { id: c.sub };
  },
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
  async crearDestinoSubida(clave) { const token = crypto.randomUUID(); destinos.set(token, { clave, usado: false }); return { token }; },
  async leerObjeto(clave) { const o = bucket.get(clave); return o ? { existe: true, bytes: o.bytes, tipo: o.tipo } : { existe: false }; },
  async eliminarObjeto(clave) { if (!bucket.has(clave)) return { error: 'no confirmado' }; bucket.delete(clave); reflejar(clave, null); return { ok: true }; },
  async enlaceDescarga(clave, segundos, nombre) {
    const token = crypto.randomUUID(); enlaces.set(token, { clave, vence: Date.now() + segundos * 1000 });
    return { url: `${BASE_PUBLICA}/object/sign/expedientes/${clave}?token=${token}${nombre ? '&download=' + encodeURIComponent(nombre) : ''}` };
  },
  log(c, d) { bitacora.push(c + (d ? ' ' + d : '')); },
};

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS' };
const responder = (res: http.ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}) => {
  res.writeHead(status, { ...CORS, 'Content-Type': 'application/json', ...extra }); res.end(JSON.stringify(body));
};
async function leerCuerpo(req: http.IncomingMessage): Promise<Buffer> { const p: Buffer[] = []; for await (const ch of req) p.push(ch as Buffer); return Buffer.concat(p); }

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  const u = new URL(req.url || '/', 'http://127.0.0.1');
  const cuerpo = await leerCuerpo(req);
  try {
    if (u.pathname === '/archivos' && req.method === 'POST') {
      let c: unknown = null; try { c = JSON.parse(cuerpo.toString('utf8')); } catch { /* inválido */ }
      const jwt = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '') || null;
      const r = await manejar(jwt, c, deps);
      return responder(res, r.status, r.body);
    }
    const sub = u.pathname.match(/^\/storage\/object\/upload\/sign\/expedientes\/(.+)$/);
    if (sub && req.method === 'PUT') {
      const ruta = decodeURIComponent(sub[1]); const d = destinos.get(u.searchParams.get('token') || '');
      // Igual que storage-js con un Blob: multipart con el archivo en el campo «» (o el cuerpo crudo con content-type).
      let bytes: Uint8Array, tipo = '';
      const ct = String(req.headers['content-type'] || '');
      if (/multipart\/form-data/i.test(ct)) {
        const fd = await new Request('http://x', { method: 'POST', headers: { 'content-type': ct }, body: cuerpo }).formData();
        const f = [...fd.values()].find(v => typeof v !== 'string') as Blob | undefined;
        if (!f) return responder(res, 400, { statusCode: '400', error: 'Bad Request', message: 'sin archivo' });
        bytes = new Uint8Array(await f.arrayBuffer()); tipo = (f.type || '').split(';')[0];
      } else { bytes = new Uint8Array(cuerpo); tipo = ct.split(';')[0]; }
      const mal = (m: string, s = 400) => { subidas.push('RECHAZADA ' + m); return responder(res, s, { statusCode: String(s), error: 'Error', message: m }); };
      if (!d) return mal('invalid signature', 403);
      if (d.clave !== ruta) return mal('invalid signature: path mismatch', 403);
      if (d.usado) return mal('The resource already exists', 409);
      if (bucket.has(ruta)) return mal('The resource already exists', 409);
      if (bytes.length > BUCKET_MAX) return mal('The object exceeded the maximum allowed size', 413);
      if (!BUCKET_MIMES.includes(tipo)) return mal(`mime type ${tipo || 'application/octet-stream'} is not supported`, 415);
      d.usado = true; const o = { bytes, tipo }; bucket.set(ruta, o); reflejar(ruta, o); subidas.push(`OK ${tipo} ${bytes.length}`);
      return responder(res, 200, { Key: 'expedientes/' + ruta });
    }
    const baj = u.pathname.match(/^\/storage\/object\/sign\/expedientes\/(.+)$/);
    if (baj && req.method === 'GET') {
      const e = enlaces.get(u.searchParams.get('token') || '');
      const ruta = decodeURIComponent(baj[1]);
      if (!e || e.clave !== ruta) return responder(res, 400, { statusCode: '400', error: 'InvalidJWT', message: 'invalid signature' });
      if (Date.now() > e.vence) return responder(res, 400, { statusCode: '400', error: 'InvalidJWT', message: '"exp" claim timestamp check failed' });
      const o = bucket.get(ruta); if (!o) return responder(res, 404, { statusCode: '404', error: 'not_found', message: 'Object not found' });
      const dl = u.searchParams.get('download');
      res.writeHead(200, { ...CORS, 'Content-Type': o.tipo, 'Content-Length': String(o.bytes.length),
        ...(dl !== null ? { 'Content-Disposition': `attachment; filename="${(dl || ruta.split('/').pop() || 'archivo').replace(/"/g, '')}"` } : {}) });
      return res.end(Buffer.from(o.bytes));
    }
    if (u.pathname === '/_prueba/estado') {
      return responder(res, 200, { objetos: [...bucket.entries()].map(([k, o]) => ({ clave: k, tamano: o.bytes.length, tipo: o.tipo,
        sha256: crypto.createHash('sha256').update(o.bytes).digest('hex') })), subidas, bitacora });
    }
    if (u.pathname === '/_prueba/reemplazar' || u.pathname === '/_prueba/borrar') {
      const { clave } = JSON.parse(cuerpo.toString('utf8'));
      if (!bucket.has(clave)) return responder(res, 404, { error: 'no existe' });
      if (u.pathname.endsWith('borrar')) { bucket.delete(clave); reflejar(clave, null); }
      else { const o = { bytes: new Uint8Array(Buffer.from('%PDF-1.4\n% alterado fuera de BeeHuman\n%%EOF\n')), tipo: 'application/pdf' }; bucket.set(clave, o); reflejar(clave, o); }
      return responder(res, 200, { ok: true });
    }
    return responder(res, 404, { error: 'ruta' });
  } catch (e) {
    bitacora.push('EXCEPCION ' + String(e).slice(0, 120));
    return responder(res, 500, { error: 'No se pudo completar la operación. Intenta de nuevo.' });
  }
}).listen(PUERTO, '127.0.0.1', () => console.log(`archivos + storage locales en 127.0.0.1:${PUERTO}`));
