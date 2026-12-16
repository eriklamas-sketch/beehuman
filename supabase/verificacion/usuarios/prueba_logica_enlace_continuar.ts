// BeeHuman · B9 · D16 · Pruebas de la lógica del enlace «Continuar» en la Edge Function «admin-usuarios».
// Uso: node supabase/verificacion/usuarios/prueba_logica_enlace_continuar.ts   (Node 22+, sin dependencias)
import { manejar, enlaceContinuar, type Deps } from '../../functions/admin-usuarios/logica.ts';

let pasa = 0, falla = 0;
function ok(c: boolean, n: string, d = '') { if (c) pasa++; else falla++; console.log((c ? 'OK    ' : 'FALLA ') + n + (d ? `  [${d}]` : '')); }

const TH = 'a3f1c9e2b7d4' + '0'.repeat(44);            // forma de un hashed_token de Auth (56 hex)
const AUTH = (t: string) => `https://sflvpgkmtaxzogpgetxn.supabase.co/auth/v1/verify?token=x&type=${t}&redirect_to=y`;
const PROD = 'https://beehuman-mocha.vercel.app/app/';
const PREV = 'https://beehuman-git-cierre-b6-vacaciones-beehuman.vercel.app/app/';

function simular(tokenHash: string | undefined = TH, rpc?: (acc: string, d: any) => any) {
  const llamadas: any[] = [];
  const deps: Deps = {
    async getUser() { return { id: 'actor-1' }; },
    async rpc(_a, acc, d) {
      llamadas.push(['rpc', acc, d]);
      if (rpc) return rpc(acc, d);
      if (acc === 'validar_invitacion') return { data: { existe_en_auth: false }, error: null };
      if (acc === 'reenviar') return { data: { user_id: d.user_id, email: 'x@demo.invalid' }, error: null };
      return { data: { user_id: 'nuevo-1' }, error: null };
    },
    async generarEnlace(tipo, email, r) { llamadas.push(['generarEnlace', tipo, email, r]); return { userId: 'nuevo-1', enlace: AUTH(tipo), tokenHash }; },
    async invitarPorCorreo() { return { userId: 'nuevo-1' }; },
    async recuperarPorCorreo() { return {}; },
    async bloquear() { return {}; },
    async eliminarUsuarioAuth() { return {}; },
    log() {},
  };
  return { deps, llamadas };
}
const INV = (r: string) => ({ accion: 'invitar', datos: { email: 'nuevo@demo.invalid', rol: 'nomina', nombre: 'Nuevo' }, redirect_to: r });

// E1–E3: destinos permitidos → enlace a la app con el token en el fragmento
for (const [n, dest] of [['producción', PROD], ['vista previa', PREV], ['dominio propio', 'https://beehuman.com.mx/app/'], ['localhost', 'http://localhost:8080/app/']]) {
  const s = simular(); const r = await manejar('jwt', INV(dest), s.deps);
  ok(r.status === 200 && r.body.enlace === `${dest}#token_hash=${TH}&type=invite`, `E1 invitar (${n}): enlace a la app con #token_hash y type=invite`, String(r.body.enlace));
}
{ const s = simular(); const r = await manejar('jwt', INV(PROD), s.deps);
  ok(!String(r.body.enlace).includes('/auth/v1/verify') && !String(r.body.enlace).includes('?token_hash'), 'E2 el enlace no pasa por /auth/v1/verify y el token no va en la consulta'); }
{ const s = simular(); const r = await manejar('jwt', { accion: 'reenviar', datos: { user_id: 'u-1' }, redirect_to: PROD + '?bienvenida=1' }, s.deps);
  ok(r.body.enlace === `${PROD}?bienvenida=1#token_hash=${TH}&type=recovery`, 'E3 reenviar una invitación pendiente: conserva «?bienvenida=1» y usa type=recovery', String(r.body.enlace)); }
{ const s = simular(undefined, (acc) => acc === 'validar_invitacion' ? { data: { existe_en_auth: true, user_id: 'u-9' }, error: null } : { data: { user_id: 'u-9' }, error: null });
  const r = await manejar('jwt', INV(PROD), s.deps);
  ok(r.body.enlace === `${PROD}#token_hash=${TH}&type=recovery`, 'E3b correo que ya existía en Auth: enlace «Continuar» de tipo recovery', String(r.body.enlace)); }

// E4–E7: cualquier otra cosa conserva el enlace de Auth (comportamiento anterior)
for (const [n, dest] of [['dominio ajeno', 'https://evil.example/app/'], ['otro equipo de Vercel', 'https://beehuman-mocha-x.vercel.app/app/'],
                          ['ruta distinta de /app/', 'https://beehuman-mocha.vercel.app/otra/'], ['sin diagonal final', 'https://beehuman-mocha.vercel.app/app'],
                          ['archivo local de pruebas', 'https://app.invalid/app/index.html']]) {
  const s = simular(); const r = await manejar('jwt', INV(dest), s.deps);
  ok(r.body.enlace === AUTH('invite'), `E4 destino no permitido (${n}) → enlace de Auth`, String(r.body.enlace).slice(0, 80));
}
{ const s = simular(undefined); s.deps.generarEnlace = async () => ({ userId: 'nuevo-1', enlace: AUTH('invite') });
  const r = await manejar('jwt', INV(PROD), s.deps); ok(r.body.enlace === AUTH('invite'), 'E5 sin token de Auth → enlace de Auth'); }
for (const malo of ['abc', 'x'.repeat(201), 'abc123def456&type=recovery', 'abc123def456#x', '<script>alert(1)</script>']) {
  ok(enlaceContinuar(PROD, 'invite', malo, AUTH('invite')) === AUTH('invite'), `E6 token con forma inválida (${JSON.stringify(malo.slice(0, 24))}) → enlace de Auth`);
}
ok(enlaceContinuar(undefined, 'invite', TH, AUTH('invite')) === AUTH('invite'), 'E7 sin destino → enlace de Auth');
ok(enlaceContinuar(PROD + '#x', 'invite', TH, AUTH('invite')) === AUTH('invite'), 'E7b destino con «#» → enlace de Auth');

// E8: por correo no cambia nada (las plantillas de Auth se configuran aparte)
{ const s = simular(); const r = await manejar('jwt', { ...INV(PROD), envio: 'correo' }, s.deps);
  ok(r.status === 200 && r.body.enlace === null && r.body.enviado_por_correo === true, 'E8 invitación por correo: sin cambios (depende de la plantilla de Auth)'); }

console.log(`RESUMEN|PASA ${pasa}|FALLA ${falla}`);
if (falla) process.exit(1);
