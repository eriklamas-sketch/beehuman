// BeeHuman · Edge Function «admin-usuarios» (B1 Usuarios y accesos)
// Conecta la lógica (logica.ts) con Supabase. Las llaves las inyecta Supabase en el entorno de la función;
// nunca están en el repositorio ni en el navegador. R87: primero las llaves nuevas (sb_secret_ / sb_publishable_),
// con respaldo en las legacy mientras Supabase las mantenga (ver llaves.ts).
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';   // B9: versión exacta (antes jsr «@2»)
import { manejar, type Deps } from './logica.ts';
import { elegirLlave } from './llaves.ts';

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const leerEnv = (n: string) => Deno.env.get(n);
const SERVICIO = elegirLlave('secreta', leerEnv);
const PUBLICA = elegirLlave('publicable', leerEnv);
console.log(JSON.stringify({ fn: 'admin-usuarios', codigo: 'LLAVES', detalle: { secreta: SERVICIO.origen, publicable: PUBLICA.origen } }));
const admin = createClient(URL_SB, SERVICIO.valor, { auth: { persistSession: false, autoRefreshToken: false } });
const publico = createClient(URL_SB, PUBLICA.valor, { auth: { persistSession: false, autoRefreshToken: false } });

// La autorización es por token (Authorization: Bearer), no por cookies: el origen no concede permisos.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const BLOQUEO = '876000h';   // ~100 años: bloqueo indefinido hasta reactivar

const deps: Deps = {
  async getUser(jwt) {
    const { data, error } = await admin.auth.getUser(jwt);
    return error || !data?.user ? null : { id: data.user.id };
  },
  async rpc(actor, accion, datos) {
    const { data, error } = await admin.rpc('admin_usuarios_operar', { p_actor: actor, p_accion: accion, p_datos: datos });
    return { data, error: error ? { code: error.code, message: error.message } : null };
  },
  async generarEnlace(tipo, email, redirectTo) {
    const { data, error } = await admin.auth.admin.generateLink({ type: tipo, email, options: redirectTo ? { redirectTo } : undefined } as any);
    if (error) return { error: error.code || error.message };
    return { userId: data.user?.id, enlace: data.properties?.action_link, tokenHash: data.properties?.hashed_token };
  },
  async invitarPorCorreo(email, redirectTo) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, redirectTo ? { redirectTo } : undefined);
    return error ? { error: error.code || error.message } : { userId: data.user?.id };
  },
  async recuperarPorCorreo(email, redirectTo) {
    const { error } = await publico.auth.resetPasswordForEmail(email, redirectTo ? { redirectTo } : undefined);
    return error ? { error: error.code || error.message } : {};
  },
  async bloquear(userId, bloqueado) {
    const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: bloqueado ? BLOQUEO : 'none' });
    return error ? { error: error.code || error.message } : {};
  },
  async eliminarUsuarioAuth(userId) {
    const { error } = await admin.auth.admin.deleteUser(userId);
    return error ? { error: error.code || error.message } : {};
  },
  log(codigo, detalle) { console.error(JSON.stringify({ fn: 'admin-usuarios', codigo, detalle: detalle ?? null })); },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Método no permitido.' }), { status: 405, headers: { ...CORS, 'Content-Type': 'application/json' } });
  const texto = await req.text();
  if (texto.length > 20000) return new Response(JSON.stringify({ error: 'Solicitud demasiado grande.' }), { status: 413, headers: { ...CORS, 'Content-Type': 'application/json' } });
  let cuerpo: unknown = null;
  try { cuerpo = JSON.parse(texto); } catch { /* cuerpo inválido → la lógica responde «acción no reconocida» */ }
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '') || null;
  let r;
  try { r = await manejar(jwt, cuerpo, deps); }
  catch (e) { deps.log('EXCEPCION', String((e as Error)?.name || 'error')); r = { status: 500, body: { error: 'No se pudo completar la operación. Intenta de nuevo.' } }; }
  return new Response(JSON.stringify(r.body), { status: r.status, headers: { ...CORS, 'Content-Type': 'application/json' } });
});
