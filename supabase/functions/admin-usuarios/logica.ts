// BeeHuman · Edge Function «admin-usuarios» · lógica (B1 Usuarios y accesos)
//
// Sin dependencias de Deno ni de supabase-js: recibe las operaciones como «deps», así se prueba igual en
// local (Node) que en Supabase (index.ts conecta las operaciones reales).
//
// Reglas de seguridad:
//  - El actor es SIEMPRE el usuario verificado del JWT (getUser); nunca un dato del cuerpo.
//  - Todas las reglas de negocio viven en la base: admin_usuarios_operar (solo service_role) valida al actor
//    (Administrador activo), el cliente, el rol, la ficha, los alcances y el último Administrador.
//  - Auth solo se toca DESPUÉS de que la base valida. Si el registro en la base falla tras crear el usuario
//    de Auth, ese usuario recién creado se elimina (compensación).
//  - Nunca se registran correos, RFC, CURP ni NSS en la bitácora; solo códigos.

export type Resultado = { status: number; body: Record<string, unknown> };
export type ErrorBase = { code?: string; message?: string } | null;

export interface Deps {
  getUser(jwt: string): Promise<{ id: string } | null>;
  rpc(actor: string, accion: string, datos: Record<string, unknown>): Promise<{ data: any; error: ErrorBase }>;
  // Devuelven el id del usuario de Auth y, si aplica, el enlace de un solo uso y su token (hashed_token de Auth).
  generarEnlace(tipo: 'invite' | 'recovery', email: string, redirectTo?: string): Promise<{ userId?: string; enlace?: string; tokenHash?: string; error?: string }>;
  invitarPorCorreo(email: string, redirectTo?: string): Promise<{ userId?: string; error?: string }>;
  recuperarPorCorreo(email: string, redirectTo?: string): Promise<{ error?: string }>;
  bloquear(userId: string, bloqueado: boolean): Promise<{ error?: string }>;
  eliminarUsuarioAuth(userId: string): Promise<{ error?: string }>;
  log(codigo: string, detalle?: string): void;
}

// ---------------------------------------------------------------------------------------------------------------
// Formato de correo (requisito de B1, hallazgo del 1-dic: un correo inválido llegó hasta Auth y la respuesta fue
// genérica). MISMA regla que app/usuarios.js (prueba de paridad en verificacion/usuarios/prueba_correo_paridad.ts).
// Equivalente o más estricta que la de Supabase Auth: solo ASCII, sin espacios; usuario con los caracteres
// permitidos, sin punto al inicio, al final ni doble; dominio con etiquetas válidas y terminación de letras.
export const MENSAJE_CORREO = 'Escribe un correo válido, sin espacios ni acentos (por ejemplo nombre@empresa.com).';
export function validarCorreo(valor: unknown): { ok: true; email: string } | { ok: false; motivo: string } {
  const email = String(valor ?? '').trim().toLowerCase();
  if (!email) return { ok: false, motivo: 'vacio' };
  if (email.length > 254) return { ok: false, motivo: 'largo' };
  if (!/^[\x21-\x7e]+$/.test(email)) return { ok: false, motivo: 'caracteres' };
  const partes = email.split('@');
  if (partes.length !== 2) return { ok: false, motivo: 'arroba' };
  const [local, dominio] = partes;
  if (!local || local.length > 64 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)
      || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return { ok: false, motivo: 'usuario' };
  const etiquetas = dominio.split('.');
  if (etiquetas.length < 2 || etiquetas.some((e) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(e))
      || !/^[a-z]{2,63}$/.test(etiquetas[etiquetas.length - 1])) return { ok: false, motivo: 'dominio' };
  return { ok: true, email };
}
// Si aun así Auth rechaza el correo, se responde con un mensaje claro (antes: 502 genérico).
const MENSAJE_AUTH_CORREO = 'El sistema de acceso no aceptó este correo. Revisa que esté bien escrito.';
function esRechazoDeCorreo(e?: string): boolean {
  return !!e && (e === 'email_address_invalid' || e === 'validation_failed' || /invalid.*email|email.*invalid|validate email/i.test(e));
}
// ---------------------------------------------------------------------------------------------------------------

const ACCIONES = ['invitar', 'reenviar', 'actualizar', 'desactivar', 'reactivar', 'revocar'] as const;
type Accion = typeof ACCIONES[number];

const frase = (t: string) => { const x = t.replace(/^BeeHuman:\s*/, ''); return x.charAt(0).toUpperCase() + x.slice(1); };
function errorBase(e: ErrorBase): Resultado {
  const msg = (e && e.message) || '';
  if (e && e.code === '42501') return { status: 403, body: { error: frase(msg) || 'Sin permiso.' } };
  if (msg.startsWith('BeeHuman:')) return { status: 400, body: { error: frase(msg) } };
  return { status: 500, body: { error: 'No se pudo completar la operación. Intenta de nuevo.' } };
}

// Solo se aceptan los campos conocidos; cualquier otro se descarta antes de llegar a la base.
function limpiarDatos(d: any): Record<string, unknown> {
  const x = (d && typeof d === 'object') ? d : {};
  const out: Record<string, unknown> = {};
  for (const k of ['email', 'nombre', 'rol', 'personal_id', 'user_id', 'motivo']) {
    if (x[k] === undefined || x[k] === null) continue;
    if (typeof x[k] !== 'string' || x[k].length > 500) continue;
    out[k] = x[k];
  }
  if (Array.isArray(x.alcances)) {
    out.alcances = x.alcances.slice(0, 50).map((a: any) => ({
      empresa_id: typeof a?.empresa_id === 'string' ? a.empresa_id : null,
      proyecto_id: typeof a?.proyecto_id === 'string' ? a.proyecto_id : null,
    }));
  }
  return out;
}

function redireccion(r: unknown): string | undefined {
  // Supabase Auth solo acepta destinos de su lista permitida; aquí solo se descarta lo que no es https (o localhost).
  if (typeof r !== 'string' || r.length > 500) return undefined;
  return /^https:\/\/[^\s]+$/.test(r) || /^http:\/\/localhost(:\d+)?\//.test(r) ? r : undefined;
}

// ---------------------------------------------------------------------------------------------------------------
// B9 · D16 · Enlaces que los filtros de correo no gastan. El enlace de Auth (/auth/v1/verify) se consume con solo
// abrirlo, y los filtros de correo corporativo lo abren por adelantado. En su lugar se entrega un enlace a la propia
// app con el token en el fragmento (#, no llega a ningún servidor): la app muestra «Continuar» y canjea el token
// (verifyOtp) solo cuando la persona lo pulsa. Solo para destinos de la app en la lista permitida; con cualquier otro
// destino se conserva el enlace de Auth (comportamiento anterior), que además valida su propia lista de redirección.
export const DESTINOS_APP: RegExp[] = [
  /^https:\/\/beehuman-mocha\.vercel\.app\/app\/(\?[^#\s]*)?$/,                       // producción
  /^https:\/\/beehuman-[a-z0-9-]+-beehuman\.vercel\.app\/app\/(\?[^#\s]*)?$/,          // vistas previas del equipo beehuman
  /^https:\/\/(www\.)?beehuman\.com\.mx\/app\/(\?[^#\s]*)?$/,                          // dominio propio, cuando se conecte
  /^http:\/\/localhost(:\d+)?\/app\/(\?[^#\s]*)?$/,                                    // pruebas locales
];
export function enlaceContinuar(redirectTo: string | undefined, tipo: 'invite' | 'recovery', tokenHash?: string, enlaceAuth?: string): string | undefined {
  if (!redirectTo || !tokenHash || !/^[A-Za-z0-9_-]{10,200}$/.test(tokenHash)) return enlaceAuth;
  if (!DESTINOS_APP.some((r) => r.test(redirectTo))) return enlaceAuth;
  return `${redirectTo}#token_hash=${tokenHash}&type=${tipo}`;
}
// ---------------------------------------------------------------------------------------------------------------

export async function manejar(jwt: string | null, cuerpo: any, deps: Deps): Promise<Resultado> {
  if (!jwt) return { status: 401, body: { error: 'Sesión no válida. Vuelve a iniciar sesión.' } };
  const actor = await deps.getUser(jwt);
  if (!actor) return { status: 401, body: { error: 'Sesión no válida. Vuelve a iniciar sesión.' } };

  const accion = cuerpo?.accion as Accion;
  if (!ACCIONES.includes(accion)) return { status: 400, body: { error: 'Acción no reconocida.' } };
  const datos = limpiarDatos(cuerpo?.datos);
  const redirectTo = redireccion(cuerpo?.redirect_to);
  const envio = cuerpo?.envio === 'correo' ? 'correo' : 'enlace';

  if (accion === 'invitar') {
    // El formato se valida AQUÍ, antes de la base y de Auth: el navegador por sí solo no basta.
    const c = validarCorreo(datos.email);
    if (!c.ok) { deps.log('CORREO_INVALIDO', c.motivo); return { status: 400, body: { error: MENSAJE_CORREO, campo: 'email' } }; }
    datos.email = c.email;
    const v = await deps.rpc(actor.id, 'validar_invitacion', datos);
    if (v.error) return errorBase(v.error);
    const email = c.email;
    let userId: string | undefined = v.data?.user_id || undefined;
    let enlace: string | undefined;
    let creado = false;
    if (!v.data?.existe_en_auth) {
      if (envio === 'correo') {
        const r = await deps.invitarPorCorreo(email, redirectTo);
        if (r.error || !r.userId) { deps.log('AUTH_INVITAR', r.error); if (esRechazoDeCorreo(r.error)) return { status: 400, body: { error: MENSAJE_AUTH_CORREO, campo: 'email' } }; return { status: 502, body: { error: 'No se pudo enviar la invitación por correo. Usa el enlace copiable.' } }; }
        userId = r.userId;
      } else {
        const r = await deps.generarEnlace('invite', email, redirectTo);
        if (r.error || !r.userId) { deps.log('AUTH_ENLACE', r.error); if (esRechazoDeCorreo(r.error)) return { status: 400, body: { error: MENSAJE_AUTH_CORREO, campo: 'email' } }; return { status: 502, body: { error: 'No se pudo generar el enlace de invitación.' } }; }
        userId = r.userId; enlace = enlaceContinuar(redirectTo, 'invite', r.tokenHash, r.enlace);
      }
      creado = true;
    } else {
      // Ya existía en Auth sin cliente (p. ej. una invitación anterior que se revirtió): se le envía un enlace para crear contraseña.
      if (envio === 'correo') {
        const r = await deps.recuperarPorCorreo(email, redirectTo);
        if (r.error) { deps.log('AUTH_RECUPERAR', r.error); return { status: 502, body: { error: 'No se pudo enviar el correo. Usa el enlace copiable.' } }; }
      } else {
        const r = await deps.generarEnlace('recovery', email, redirectTo);
        if (r.error) { deps.log('AUTH_ENLACE', r.error); return { status: 502, body: { error: 'No se pudo generar el enlace de invitación.' } }; }
        enlace = enlaceContinuar(redirectTo, 'recovery', r.tokenHash, r.enlace);
      }
    }
    const reg = await deps.rpc(actor.id, 'registrar_invitacion', { ...datos, user_id: userId });
    if (reg.error) {
      if (creado && userId) {
        const c = await deps.eliminarUsuarioAuth(userId);
        if (c.error) deps.log('COMPENSACION_FALLIDA', c.error);
      }
      return errorBase(reg.error);
    }
    return { status: 200, body: { usuario: reg.data, enlace: enlace ?? null, enviado_por_correo: envio === 'correo' } };
  }

  if (accion === 'reenviar') {
    const r = await deps.rpc(actor.id, 'reenviar', datos);
    if (r.error) return errorBase(r.error);
    const email = String(r.data?.email || '');
    if (envio === 'correo') {
      const c = await deps.recuperarPorCorreo(email, redirectTo);
      if (c.error) { deps.log('AUTH_RECUPERAR', c.error); return { status: 502, body: { error: 'No se pudo enviar el correo. Usa el enlace copiable.' } }; }
      return { status: 200, body: { usuario: r.data, enlace: null, enviado_por_correo: true } };
    }
    const e = await deps.generarEnlace('recovery', email, redirectTo);
    if (e.error) { deps.log('AUTH_ENLACE', e.error); return { status: 502, body: { error: 'No se pudo generar el enlace.' } }; }
    return { status: 200, body: { usuario: r.data, enlace: enlaceContinuar(redirectTo, 'recovery', e.tokenHash, e.enlace) ?? null, enviado_por_correo: false } };
  }

  if (accion === 'revocar') {
    // La base valida (invitación nunca usada, mismo cliente) y la marca inactiva con su evento. Después se elimina el
    // usuario de Auth: el enlace que se envió deja de funcionar y el correo puede invitarse de nuevo.
    const r = await deps.rpc(actor.id, 'revocar_invitacion', datos);
    if (r.error) return errorBase(r.error);
    const e = await deps.eliminarUsuarioAuth(String(datos.user_id));
    if (e.error) {
      deps.log('AUTH_REVOCAR', e.error);
      const b = await deps.bloquear(String(datos.user_id), true);
      if (b.error) deps.log('AUTH_BLOQUEO', b.error);
      return { status: 200, body: { usuario: r.data, revocada: false, aviso: 'La invitación quedó desactivada en BeeHuman y el acceso bloqueado, pero no se pudo eliminar el usuario de acceso. El enlace ya no da acceso a datos.' } };
    }
    return { status: 200, body: { usuario: r.data, revocada: true } };
  }

  const r = await deps.rpc(actor.id, accion, datos);
  if (r.error) return errorBase(r.error);
  if (accion === 'desactivar' || accion === 'reactivar') {
    // La base ya cortó (o devolvió) el acceso. El bloqueo en Auth impide además iniciar sesión o renovar la sesión.
    const b = await deps.bloquear(String(datos.user_id), accion === 'desactivar');
    if (b.error) {
      deps.log('AUTH_BLOQUEO', b.error);
      return { status: 200, body: { usuario: r.data, aviso: accion === 'desactivar'
        ? 'El acceso quedó desactivado: ya no puede ver ni modificar datos. No se pudo bloquear además el inicio de sesión; si entra, verá que su acceso está desactivado.'
        : 'El acceso quedó activo en BeeHuman, pero no se pudo quitar el bloqueo de inicio de sesión. Intenta de nuevo.' } };
    }
  }
  return { status: 200, body: { usuario: r.data } };
}
