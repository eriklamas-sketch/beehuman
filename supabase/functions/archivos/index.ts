// BeeHuman · Edge Function «archivos» (B3 Expediente con BeeHuman Storage).
// Conecta las operaciones reales de Supabase con la lógica de logica.ts. Toda regla vive en logica.ts y en la base.
//
// Variables (las inyecta Supabase; nunca se escriben en el código):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// Despliegue: con verificación de JWT activada (valor por omisión). NO desplegar sin autorización expresa.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';   // B9: versión exacta (antes jsr «@2»)
import { manejar, BUCKET, MAX_BYTES, type Deps } from './logica.ts';

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(URL_SB, SERVICIO, { auth: { persistSession: false, autoRefreshToken: false } });
const almacen = admin.storage.from(BUCKET);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// «No encontrado» de Storage: el objeto no existe (distinto de una falla al leer).
const esNoEncontrado = (e: any) => {
  const s = String(e?.statusCode ?? e?.status ?? '') + ' ' + String(e?.message ?? '') + ' ' + String(e?.error ?? '');
  return /404|not.?found|object not found/i.test(s);
};

const deps: Deps = {
  async getUser(jwt) {
    const { data, error } = await admin.auth.getUser(jwt);
    return error || !data?.user ? null : { id: data.user.id };
  },
  async rpc(funcion, params) {
    const { data, error } = await admin.rpc(funcion, params);
    return { data, error: error ? { code: error.code, message: error.message } : null };
  },
  async crearDestinoSubida(clave) {
    // Sin upsert: si la clave ya tiene objeto, la subida falla (no se sustituye nada).
    const { data, error } = await almacen.createSignedUploadUrl(clave);
    return error || !data?.token ? { error: error?.message || 'sin token' } : { token: data.token };
  },
  async leerObjeto(clave) {
    const { data, error } = await almacen.download(clave);
    if (error) return esNoEncontrado(error) ? { existe: false } : { error: 'lectura' };
    if (data.size > MAX_BYTES + 1) {
      // El bucket ya limita a 10 MB; si aun así llega algo mayor, no se lee completo: se rechaza por tamaño.
      return { existe: true, bytes: new Uint8Array(MAX_BYTES + 1), tipo: data.type || null };
    }
    return { existe: true, bytes: new Uint8Array(await data.arrayBuffer()), tipo: data.type || null };
  },
  async eliminarObjeto(clave) {
    // remove() con UNA clave exacta. Supabase devuelve la lista de objetos eliminados.
    const { data, error } = await almacen.remove([clave]);
    if (error) return { error: 'eliminar' };
    return Array.isArray(data) && data.some((o: any) => o?.name === clave) ? { ok: true } : { error: 'no confirmado' };
  },
  async enlaceDescarga(clave, segundos, nombreDescarga) {
    const { data, error } = await almacen.createSignedUrl(clave, segundos, nombreDescarga ? { download: nombreDescarga } : undefined);
    return error || !data?.signedUrl ? { error: 'enlace' } : { url: data.signedUrl };
  },
  log(codigo, detalle) { console.log(JSON.stringify({ fn: 'archivos', codigo, detalle: detalle ?? null })); },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Método no permitido.' });
  try {
    // El archivo NUNCA pasa por esta función: el cuerpo solo trae datos pequeños.
    const texto = await req.text();
    if (texto.length > 4000) return json(413, { error: 'Solicitud demasiado grande.' });
    let cuerpo: unknown;
    try { cuerpo = JSON.parse(texto); } catch { return json(400, { error: 'Solicitud no válida.' }); }
    const auth = req.headers.get('Authorization') || '';
    const jwt = auth.startsWith('Bearer ') ? auth.slice(7).trim() : null;
    const r = await manejar(jwt, cuerpo, deps);
    return json(r.status, r.body);
  } catch (_e) {
    deps.log('EXCEPCION');
    return json(500, { error: 'No se pudo completar la operación. Intenta de nuevo.' });
  }
});
