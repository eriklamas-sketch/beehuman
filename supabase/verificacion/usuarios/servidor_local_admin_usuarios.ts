// BeeHuman · B1 · Servidor LOCAL de pruebas para la Edge Function «admin-usuarios».
// Ejecuta la MISMA lógica (functions/admin-usuarios/logica.ts) contra la base local:
//   - la base se llama por PostgREST local (:3010) con un token service_role firmado con el secreto LOCAL,
//     igual que supabase-js en la función real;
//   - Auth se simula sobre auth.users local (crear, bloquear, eliminar); el enlace es ficticio.
// Solo 127.0.0.1. Nunca apunta a Supabase. Uso: node servidor_local_admin_usuarios.ts [puerto]
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { manejar, type Deps } from '../../functions/admin-usuarios/logica.ts';

const SECRETO = 'beehuman-local-solo-pruebas-secreto-de-32-caracteres-o-mas';
const PUERTO = Number(process.argv[2] || 3020);
const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
function firmar(payload: object) {
  const h = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' })), p = b64(JSON.stringify(payload));
  return `${h}.${p}.${b64(crypto.createHmac('sha256', SECRETO).update(`${h}.${p}`).digest())}`;
}
function verificar(jwt: string): any {
  const [h, p, f] = jwt.split('.');
  if (!f || b64(crypto.createHmac('sha256', SECRETO).update(`${h}.${p}`).digest()) !== f) return null;
  const c = JSON.parse(Buffer.from(p, 'base64url').toString());
  return c.exp && c.exp * 1000 < Date.now() ? null : c;
}
const SERVICIO = firmar({ role: 'service_role', exp: Math.floor(Date.now() / 1000) + 86400 });
function psql(sql: string, args: string[] = []): string {
  return execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-h', '/tmp', '-p', '55432', '-U', 'postgres', '-d', 'bhui', ...args, '-c', sql], { encoding: 'utf8' }).trim();
}
const lit = (s: string) => "'" + s.replace(/'/g, "''") + "'";
export const bitacora: string[] = [];

const deps: Deps = {
  async getUser(jwt) {
    const c = verificar(jwt); if (!c?.sub) return null;
    const baneado = psql(`select coalesce(banned_until > now(), false) from auth.users where id = ${lit(c.sub)}`);
    return baneado === 't' || baneado === '' ? null : { id: c.sub };
  },
  async rpc(actor, accion, datos) {
    const r = await fetch('http://127.0.0.1:3010/rpc/admin_usuarios_operar', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICIO}` },
      body: JSON.stringify({ p_actor: actor, p_accion: accion, p_datos: datos }) });
    const j = await r.json();
    return r.ok ? { data: j, error: null } : { data: null, error: { code: j.code, message: j.message } };
  },
  async generarEnlace(tipo, email) {
    let id = psql(`select id from auth.users where lower(email) = lower(${lit(email)})`);
    if (tipo === 'invite') {
      if (id) return { error: 'email_exists' };
      id = crypto.randomUUID();
      psql(`insert into auth.users (id, email, invited_at) values (${lit(id)}, ${lit(email)}, now())`);
    }
    if (!id) return { error: 'user_not_found' };
    return { userId: id, enlace: `https://local.invalid/auth/v1/verify?type=${tipo}&token=${crypto.randomBytes(8).toString('hex')}`, tokenHash: crypto.randomBytes(28).toString('hex') };
  },
  async invitarPorCorreo(email) { const r = await this.generarEnlace('invite', email); return { userId: r.userId, error: r.error }; },
  async recuperarPorCorreo() { return {}; },
  async bloquear(userId, b) { psql(`update auth.users set banned_until = ${b ? "now() + interval '100 years'" : 'null'} where id = ${lit(userId)}`); return {}; },
  async eliminarUsuarioAuth(userId) { psql(`delete from auth.users where id = ${lit(userId)}`); return {}; },
  log(c, d) { bitacora.push(c + ' ' + (d ?? '')); console.error('LOG', c, d ?? ''); },
};

http.createServer(async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  let t = ''; for await (const ch of req) t += ch;
  let cuerpo: unknown = null; try { cuerpo = JSON.parse(t); } catch { /* inválido */ }
  const jwt = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '') || null;
  let r; try { r = await manejar(jwt, cuerpo, deps); } catch (e) { r = { status: 500, body: { error: String(e) } }; }
  res.writeHead(r.status, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(r.body));
}).listen(PUERTO, '127.0.0.1', () => console.log(`admin-usuarios local en 127.0.0.1:${PUERTO}`));
