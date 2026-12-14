// BeeHuman · B1 · Pruebas de la lógica de la Edge Function «admin-usuarios» con operaciones simuladas.
// Uso: node supabase/verificacion/usuarios/prueba_logica_admin_usuarios.ts   (Node 22+, sin dependencias)
import { manejar, type Deps } from '../../functions/admin-usuarios/logica.ts';

let pasa = 0, falla = 0;
function ok(c: boolean, n: string, d = '') { if (c) pasa++; else falla++; console.log((c ? 'OK    ' : 'FALLA ') + n + (d ? `  [${d}]` : '')); }

type Llamada = [string, ...unknown[]];
function simular(o: Partial<{ usuario: string | null; rpc: (a: string, acc: string, d: any) => any; enlaceError: string; bloqueoError: string; elimError: string }> = {}) {
  const llamadas: Llamada[] = []; const logs: string[] = [];
  const deps: Deps = {
    async getUser(jwt) { llamadas.push(['getUser', jwt]); return o.usuario === null ? null : { id: o.usuario || 'actor-1' }; },
    async rpc(actor, accion, datos) {
      llamadas.push(['rpc', actor, accion, datos]);
      if (o.rpc) return o.rpc(actor, accion, datos);
      if (accion === 'validar_invitacion') return { data: { ok: true, existe_en_auth: false, user_id: null }, error: null };
      if (accion === 'reenviar') return { data: { user_id: datos.user_id, email: 'x@demo.invalid' }, error: null };
      return { data: { user_id: datos.user_id || 'nuevo-1', rol: datos.rol }, error: null };
    },
    async generarEnlace(tipo, email, r) { llamadas.push(['generarEnlace', tipo, email, r]); return o.enlaceError ? { error: o.enlaceError } : { userId: 'nuevo-1', enlace: `https://sb.invalid/verify?type=${tipo}` }; },
    async invitarPorCorreo(email, r) { llamadas.push(['invitarPorCorreo', email, r]); return { userId: 'nuevo-1' }; },
    async recuperarPorCorreo(email, r) { llamadas.push(['recuperarPorCorreo', email, r]); return {}; },
    async bloquear(id, b) { llamadas.push(['bloquear', id, b]); return o.bloqueoError ? { error: o.bloqueoError } : {}; },
    async eliminarUsuarioAuth(id) { llamadas.push(['eliminarUsuarioAuth', id]); return o.elimError ? { error: o.elimError } : {}; },
    log(c, d) { logs.push(c + ' ' + (d ?? '')); },
  };
  return { deps, llamadas, logs, nombres: () => llamadas.map(l => l[0] === 'rpc' ? 'rpc:' + l[2] : l[0]) };
}
const errBase = (message: string, code = 'P0001') => ({ data: null, error: { code, message } });
const INV = { accion: 'invitar', datos: { email: 'Nuevo@Demo.invalid', rol: 'nomina', nombre: 'Nuevo' }, redirect_to: 'https://app.invalid/app/index.html' };

// L1–L3: sesión y acción
{ const s = simular(); const r = await manejar(null, INV, s.deps); ok(r.status === 401 && s.llamadas.length === 0, 'L1 sin token → 401, no toca nada'); }
{ const s = simular({ usuario: null }); const r = await manejar('jwt', INV, s.deps); ok(r.status === 401 && !s.nombres().includes('rpc:validar_invitacion'), 'L2 token inválido → 401, no llama a la base'); }
{ const s = simular(); const r = await manejar('jwt', { accion: 'borrar_todo' }, s.deps); ok(r.status === 400 && !s.nombres().some(n => n.startsWith('rpc')), 'L3 acción desconocida → 400'); }

// L4: invitación por enlace — orden: validar → crear en Auth → registrar
{ const s = simular(); const r = await manejar('jwt', INV, s.deps);
  ok(r.status === 200 && s.nombres().join(',') === 'getUser,rpc:validar_invitacion,generarEnlace,rpc:registrar_invitacion' && String(r.body.enlace).includes('type=invite'),
     'L4 invitar con enlace: validar → Auth → registrar; devuelve enlace', s.nombres().join(','));
  const reg = s.llamadas.find(l => l[2] === 'registrar_invitacion')!;
  ok((reg[3] as any).user_id === 'nuevo-1' && reg[1] === 'actor-1', 'L4b el registro usa el usuario creado y el actor del JWT');
  const gen = s.llamadas.find(l => l[0] === 'generarEnlace')!;
  ok(gen[2] === 'nuevo@demo.invalid' && gen[3] === 'https://app.invalid/app/index.html', 'L4c correo normalizado y redirección https conservada'); }

// L5: si el registro en la base falla tras crear el usuario de Auth, se elimina (compensación)
{ const s = simular({ rpc: (a, acc) => acc === 'validar_invitacion' ? { data: { existe_en_auth: false }, error: null } : errBase('BeeHuman: esa ficha ya está vinculada a otro usuario.') });
  const r = await manejar('jwt', INV, s.deps);
  ok(r.status === 400 && r.body.error === 'Esa ficha ya está vinculada a otro usuario.' && s.nombres().includes('eliminarUsuarioAuth'),
     'L5 falla el registro → 400 con el mensaje de la regla y se elimina el usuario recién creado'); }
{ const s = simular({ elimError: 'x', rpc: (a, acc) => acc === 'validar_invitacion' ? { data: { existe_en_auth: false }, error: null } : errBase('BeeHuman: x.') });
  await manejar('jwt', INV, s.deps); ok(s.logs.some(l => l.startsWith('COMPENSACION_FALLIDA')), 'L5b si la compensación falla, queda en la bitácora'); }

// L6–L7: la base rechaza antes de tocar Auth
{ const s = simular({ rpc: () => errBase('BeeHuman: ese correo ya está registrado en BeeHuman con otra cuenta y no puede agregarse.') });
  const r = await manejar('jwt', INV, s.deps);
  ok(r.status === 400 && !s.nombres().some(n => ['generarEnlace', 'invitarPorCorreo', 'eliminarUsuarioAuth'].includes(n)), 'L6 regla de negocio → 400 sin tocar Auth'); }
{ const s = simular({ rpc: () => errBase('BeeHuman: solo un Administrador activo puede administrar usuarios.', '42501') });
  const r = await manejar('jwt', INV, s.deps);
  ok(r.status === 403 && !s.nombres().includes('generarEnlace'), 'L7 actor sin permiso → 403 sin tocar Auth'); }

// L8: correo ya existente en Auth sin cliente → enlace de recuperación; si el registro falla NO se elimina
{ const s = simular({ rpc: (a, acc) => acc === 'validar_invitacion' ? { data: { existe_en_auth: true, user_id: 'previo-9' }, error: null } : errBase('BeeHuman: x.') });
  const r = await manejar('jwt', INV, s.deps);
  const gen = s.llamadas.find(l => l[0] === 'generarEnlace');
  ok(r.status === 400 && gen?.[1] === 'recovery' && !s.nombres().includes('eliminarUsuarioAuth'), 'L8 usuario previo de Auth: enlace de recuperación y nunca se elimina'); }

// L9: el actor sale del JWT; campos ajenos del cuerpo se descartan
{ const s = simular({ usuario: 'actor-real' });
  await manejar('jwt', { accion: 'actualizar', datos: { user_id: 'u-2', rol: 'nomina', actor: 'intruso', tenant_id: 't-otro', p_actor: 'x', alcances: [{ empresa_id: 'e', proyecto_id: 3 }] } }, s.deps);
  const l = s.llamadas.find(x => x[0] === 'rpc')!; const d = l[3] as any;
  ok(l[1] === 'actor-real' && !('actor' in d) && !('tenant_id' in d) && !('p_actor' in d) && d.alcances[0].proyecto_id === null,
     'L9 actor del JWT; tenant_id/actor del cuerpo descartados; tipos saneados'); }

// L10–L11: desactivar/reactivar
{ const s = simular(); const r = await manejar('jwt', { accion: 'desactivar', datos: { user_id: 'u-3' } }, s.deps);
  const b = s.llamadas.find(l => l[0] === 'bloquear');
  ok(r.status === 200 && s.nombres().join(',') === 'getUser,rpc:desactivar,bloquear' && b?.[1] === 'u-3' && b?.[2] === true, 'L10 desactivar: base primero, luego bloqueo en Auth'); }
{ const s = simular({ rpc: () => errBase('BeeHuman: no puedes desactivar tu propio acceso.') });
  const r = await manejar('jwt', { accion: 'desactivar', datos: { user_id: 'actor-1' } }, s.deps);
  ok(r.status === 400 && !s.nombres().includes('bloquear'), 'L10b si la base rechaza, no se bloquea en Auth'); }
{ const s = simular({ bloqueoError: 'x' }); const r = await manejar('jwt', { accion: 'desactivar', datos: { user_id: 'u-3' } }, s.deps);
  ok(r.status === 200 && typeof r.body.aviso === 'string' && s.logs.some(l => l.startsWith('AUTH_BLOQUEO')), 'L11 bloqueo en Auth falla → 200 con aviso visible y bitácora'); }
{ const s = simular(); await manejar('jwt', { accion: 'reactivar', datos: { user_id: 'u-3' } }, s.deps);
  const b = s.llamadas.find(l => l[0] === 'bloquear'); ok(b?.[2] === false, 'L11b reactivar quita el bloqueo'); }

// L12–L13: reenviar y envío por correo
{ const s = simular(); const r = await manejar('jwt', { accion: 'reenviar', datos: { user_id: 'u-4' } }, s.deps);
  ok(r.status === 200 && String(r.body.enlace).includes('type=recovery'), 'L12 reenviar: enlace nuevo para crear contraseña'); }
{ const s = simular(); const r = await manejar('jwt', { ...INV, envio: 'correo' }, s.deps);
  ok(r.status === 200 && s.nombres().includes('invitarPorCorreo') && !s.nombres().includes('generarEnlace') && r.body.enlace === null, 'L13 envío por correo: sin enlace en la respuesta'); }

// L14–L16: errores y bitácora
{ const s = simular({ rpc: () => ({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "x" Key (email)=(a@b.c)' } }) });
  const r = await manejar('jwt', INV, s.deps);
  ok(r.status === 500 && !String(r.body.error).includes('@'), 'L14 error inesperado → 500 genérico, sin filtrar datos'); }
{ const s = simular({ enlaceError: 'email_exists' }); const r = await manejar('jwt', INV, s.deps);
  ok(r.status === 502 && !s.nombres().includes('rpc:registrar_invitacion') && s.logs.every(l => !l.includes('@')), 'L15 Auth falla al crear: no se registra nada; la bitácora no lleva correos'); }
{ const s = simular(); const r = await manejar('jwt', { ...INV, redirect_to: 'javascript:alert(1)' }, s.deps);
  const gen = s.llamadas.find(l => l[0] === 'generarEnlace'); ok(r.status === 200 && gen?.[3] === undefined, 'L16 redirección no https se descarta (Auth usa su sitio predeterminado)'); }

// L17–L19: revocar invitación
{ const s = simular(); const r = await manejar('jwt', { accion: 'revocar', datos: { user_id: 'u-5' } }, s.deps);
  ok(r.status === 200 && r.body.revocada === true && s.nombres().join(',') === 'getUser,rpc:revocar_invitacion,eliminarUsuarioAuth', 'L17 revocar: la base valida y registra; después se elimina el usuario de Auth'); }
{ const s = simular({ rpc: () => errBase('BeeHuman: esta persona ya entró a BeeHuman; usa «Desactivar».') });
  const r = await manejar('jwt', { accion: 'revocar', datos: { user_id: 'u-5' } }, s.deps);
  ok(r.status === 400 && !s.nombres().includes('eliminarUsuarioAuth'), 'L18 si ya entró alguna vez, la base rechaza y no se elimina nada'); }
{ const s = simular({ elimError: 'x' }); const r = await manejar('jwt', { accion: 'revocar', datos: { user_id: 'u-5' } }, s.deps);
  const b = s.llamadas.find(l => l[0] === 'bloquear');
  ok(r.status === 200 && r.body.revocada === false && b?.[2] === true && typeof r.body.aviso === 'string', 'L19 si Auth no elimina, queda bloqueado y con aviso visible'); }


// L20–L24: formato de correo (hallazgo del 1-dic: un correo inválido llegó hasta Auth y la respuesta fue genérica)
const MSG_CORREO = 'Escribe un correo válido, sin espacios ni acentos (por ejemplo nombre@empresa.com).';
const INVALIDOS = ['josé@demo.invalid', 'nombre@demo..invalid', 'nombre.@demo.invalid', '.nombre@demo.invalid', 'nom..bre@demo.invalid',
  'nombre@demo.invalid.', 'nombre@-demo.invalid', 'nombre@demo.c', 'nombre@demo.c0m', 'nombre@de_mo.invalid', 'nom"bre@demo.invalid',
  'nombre​@demo.invalid', 'nombre@demo,invalid.mx', 'a@b@demo.invalid', 'nombre demo@demo.invalid', '', '   '];
for (const correo of INVALIDOS) {
  const s = simular(); const r = await manejar('jwt', { ...INV, datos: { ...INV.datos, email: correo } }, s.deps);
  ok(r.status === 400 && r.body.error === MSG_CORREO && r.body.campo === 'email' && s.nombres().join(',') === 'getUser',
     `L20 ${JSON.stringify(correo)} → 400 antes de la base y de Auth`, s.nombres().join(','));
}
{ const s = simular(); await manejar('jwt', { ...INV, datos: { ...INV.datos, email: 'nombre​@demo.invalid' } }, s.deps);
  ok(s.logs.some(l => l.startsWith('CORREO_INVALIDO')) && !s.logs.some(l => l.includes('demo.invalid')), 'L21 la bitácora registra el motivo, nunca el correo'); }
{ const s = simular(); const r = await manejar('jwt', { ...INV, envio: 'correo', datos: { ...INV.datos, email: '  Paco.Valido@Demo.INVALID ' } }, s.deps);
  const val = s.llamadas.find(l => l[2] === 'validar_invitacion')!; const inv = s.llamadas.find(l => l[0] === 'invitarPorCorreo')!;
  ok(r.status === 200 && (val[3] as any).email === 'paco.valido@demo.invalid' && inv[1] === 'paco.valido@demo.invalid',
     'L22 correo válido con espacios y mayúsculas: la base y Auth reciben el mismo correo normalizado'); }
for (const codigo of ['email_address_invalid', 'validation_failed', 'Unable to validate email address: invalid format']) {
  const s = simular({ enlaceError: codigo }); const r = await manejar('jwt', INV, s.deps);
  ok(r.status === 400 && r.body.error === 'El sistema de acceso no aceptó este correo. Revisa que esté bien escrito.' && !s.nombres().includes('rpc:registrar_invitacion'),
     `L23 si Auth aun así rechaza el correo (${codigo}) → 400 claro, sin registrar nada`, `${r.status} ${r.body.error}`);
}
{ const s = simular(); s.deps.invitarPorCorreo = async () => ({ error: 'email_address_invalid' });
  const r = await manejar('jwt', { ...INV, envio: 'correo' }, s.deps); ok(r.status === 400 && r.body.campo === 'email', 'L23b igual en la invitación por correo'); }
{ const s = simular({ enlaceError: 'over_email_send_rate_limit' }); const r = await manejar('jwt', INV, s.deps);
  ok(r.status === 502 && r.body.error === 'No se pudo generar el enlace de invitación.', 'L24 cualquier otro error de Auth conserva su respuesta anterior (502)'); }

console.log(`RESUMEN|PASA ${pasa}|FALLA ${falla}`);
if (falla) process.exit(1);
