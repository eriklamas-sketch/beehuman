// BeeHuman · Edge Function «archivos» · lógica (B3 Expediente con BeeHuman Storage)
//
// Sin dependencias de Deno ni de supabase-js: recibe las operaciones como «deps». Así se prueba igual en local
// (Node) que en Supabase (index.ts conecta las operaciones reales). Es la ÚNICA puerta a los archivos.
//
// Reglas de seguridad:
//  - El actor es SIEMPRE el usuario verificado del JWT (getUser); nunca un dato del cuerpo. Un usuario bloqueado
//    en Auth no pasa getUser.
//  - Las reglas viven en la base: doc_archivo_operar y doc_archivo_destino (solo service_role) validan que el actor
//    esté activo, sea Administrador o Nómina, y que el documento/versión sea de SU cliente; deciden la clave exacta
//    del objeto, el tamaño máximo, los formatos, la vigencia y el historial.
//  - La función nunca elige ni acepta una ruta del navegador: usa la clave que devuelve la base.
//  - El destino de subida es de un solo uso, para esa clave, sin sobrescribir.
//  - Solo cuenta como entregado lo que el servidor confirma: lee el objeto, calcula tamaño y SHA-256 del archivo
//    almacenado y reconoce el tipo real por sus primeros bytes. Si no pasa, la base lo rechaza y la función elimina
//    SOLO ese objeto (D-B3-1); si la eliminación falla, queda como «huérfano conocido».
//  - Los enlaces de descarga duran 60 s y se registran en el historial ANTES de emitirse.
//  - La bitácora solo lleva códigos; nunca nombres de archivo, claves, correos, RFC, CURP ni NSS.

export type Resultado = { status: number; body: Record<string, unknown> };
export type ErrorBase = { code?: string; message?: string } | null;
export type Objeto = { existe: false } | { existe: true; bytes: Uint8Array; tipo: string | null };

export interface Deps {
  getUser(jwt: string): Promise<{ id: string } | null>;
  rpc(funcion: 'doc_archivo_operar' | 'doc_archivo_destino', params: Record<string, unknown>): Promise<{ data: any; error: ErrorBase }>;
  crearDestinoSubida(clave: string): Promise<{ token?: string; error?: string }>;
  leerObjeto(clave: string): Promise<Objeto | { error: string }>;
  eliminarObjeto(clave: string): Promise<{ ok?: boolean; error?: string }>;
  enlaceDescarga(clave: string, segundos: number, nombreDescarga?: string): Promise<{ url?: string; error?: string }>;
  log(codigo: string, detalle?: string): void;
}

export const BUCKET = 'expedientes';
export const MAX_BYTES = 10 * 1024 * 1024;
export const MIMES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export const SEGUNDOS_ENLACE = 60;
const ACCIONES = ['preparar', 'confirmar', 'abrir', 'descargar', 'verificar'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GENERICO = 'No se pudo completar la operación. Intenta de nuevo.';

const frase = (t: string) => { const x = t.replace(/^BeeHuman:\s*/, ''); return x.charAt(0).toUpperCase() + x.slice(1); };
function errorBase(e: ErrorBase): Resultado {
  const msg = (e && e.message) || '';
  if (e && e.code === '42501') return { status: 403, body: { error: frase(msg) || 'Sin permiso.' } };
  if (msg.startsWith('BeeHuman:')) return { status: 400, body: { error: frase(msg) } };
  return { status: 500, body: { error: GENERICO } };
}

// Tipo real por la firma de los primeros bytes (no por la extensión ni por lo que declara el navegador).
export function tipoReal(b: Uint8Array): string | null {
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return 'application/pdf'; // %PDF-
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  return null;
}
// La base genera la clave con la extensión del tipo declarado: …/v{n}-{uuid}.pdf|jpg|png
export function tipoDeClave(clave: string): string | null {
  const ext = (clave.split('.').pop() || '').toLowerCase();
  return ext === 'pdf' ? 'application/pdf' : ext === 'jpg' ? 'image/jpeg' : ext === 'png' ? 'image/png' : null;
}
export async function sha256Hex(b: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', b as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(d)).map(x => x.toString(16).padStart(2, '0')).join('');
}
// Nombre visible: sin rutas ni caracteres de control; solo vive en la base, nunca en la clave.
export function limpiarNombre(n: unknown): string {
  if (typeof n !== 'string') return 'archivo';
  const x = n.replace(/[\u0000-\u001f\u007f]/g, '').split(/[\\/]/).pop()!.trim().slice(0, 200);
  return x || 'archivo';
}

async function operar(deps: Deps, actor: string, accion: string, datos: Record<string, unknown>) {
  return deps.rpc('doc_archivo_operar', { p_actor: actor, p_accion: accion, p_datos: datos });
}

export async function manejar(jwt: string | null, cuerpo: any, deps: Deps): Promise<Resultado> {
  if (!jwt) return { status: 401, body: { error: 'Inicia sesión de nuevo.' } };
  const usuario = await deps.getUser(jwt);
  if (!usuario) return { status: 401, body: { error: 'Inicia sesión de nuevo.' } };
  const actor = usuario.id;
  const accion = cuerpo && typeof cuerpo === 'object' ? cuerpo.accion : undefined;
  if (!(ACCIONES as readonly string[]).includes(accion)) return { status: 400, body: { error: 'Acción no reconocida.' } };

  // ------------------------------------------------------------------ preparar
  if (accion === 'preparar') {
    const { documento_id, mime, tamano, origen, optimizada } = cuerpo;
    if (typeof documento_id !== 'string' || !UUID.test(documento_id)) return { status: 400, body: { error: 'Documento no válido.' } };
    if (!(MIMES as readonly string[]).includes(mime)) return { status: 400, body: { error: 'Formato no permitido. Solo PDF, JPG o PNG.' } };
    if (!Number.isInteger(tamano) || tamano < 1 || tamano > MAX_BYTES) return { status: 400, body: { error: 'El archivo debe pesar como máximo 10 MB.' } };
    if (origen !== undefined && origen !== 'archivo' && origen !== 'camara') return { status: 400, body: { error: 'Origen no válido.' } };
    if (optimizada !== undefined && typeof optimizada !== 'boolean') return { status: 400, body: { error: 'Dato no válido.' } };
    // A2: solo se optimizan fotos JPG tomadas con la cámara (nunca PDF).
    if (optimizada === true && !(origen === 'camara' && mime === 'image/jpeg')) return { status: 400, body: { error: 'Solo se optimizan fotos tomadas con la cámara.' } };
    const r = await operar(deps, actor, 'preparar', {
      documento_id, nombre: limpiarNombre(cuerpo.nombre), mime, tamano, origen: origen ?? 'archivo', optimizada: optimizada ?? false,
    });
    if (r.error) return errorBase(r.error);
    const clave = r.data?.clave as string;
    const d = await deps.crearDestinoSubida(clave);
    if (d.error || !d.token) {
      deps.log('DESTINO_SUBIDA', d.error || 'sin token');
      // La versión no debe quedar pendiente sin destino: se cierra como «el archivo no llegó».
      // Sin destino nadie pudo subir nada: no hay objeto que eliminar.
      const c = await operar(deps, actor, 'confirmar', { version_id: r.data.version_id, existe: false });
      if (c.error) deps.log('CIERRE_PREPARAR', c.error.code || 'error');
      else {
        const rr = await operar(deps, actor, 'rechazo_resultado', { version_id: r.data.version_id, eliminado: true });
        if (rr.error) deps.log('RECHAZO_RESULTADO', rr.error.code || 'error');
      }
      return { status: 503, body: { error: 'No se pudo preparar la subida. Intenta de nuevo.' } };
    }
    return { status: 200, body: {
      version_id: r.data.version_id, numero: r.data.numero, bucket: BUCKET, ruta: clave, token: d.token, expira_en: r.data.expira_en,
    } };
  }

  const version_id = cuerpo.version_id;
  if (typeof version_id !== 'string' || !UUID.test(version_id)) return { status: 400, body: { error: 'Versión no válida.' } };

  // ------------------------------------------------------------------ abrir / descargar
  if (accion === 'abrir' || accion === 'descargar') {
    const r = await operar(deps, actor, accion, { version_id });     // valida y registra el evento
    if (r.error) return errorBase(r.error);
    const e = await deps.enlaceDescarga(r.data.clave, SEGUNDOS_ENLACE, accion === 'descargar' ? limpiarNombre(r.data.nombre) : undefined);
    if (e.error || !e.url) { deps.log('ENLACE', e.error || 'sin url'); return { status: 503, body: { error: GENERICO } }; }
    return { status: 200, body: { url: e.url, expira_en_segundos: SEGUNDOS_ENLACE, nombre: r.data.nombre, mime: r.data.mime } };
  }

  // confirmar y verificar necesitan la clave exacta y el estado (la base valida al actor y al cliente)
  const dest = await deps.rpc('doc_archivo_destino', { p_actor: actor, p_version_id: version_id });
  if (dest.error) return errorBase(dest.error);
  const clave = dest.data?.clave as string;
  const estado = dest.data?.estado_archivo as string;

  // ------------------------------------------------------------------ confirmar
  if (accion === 'confirmar') {
    if (estado !== 'pendiente_confirmar') return { status: 409, body: { error: 'Esta versión ya fue confirmada o rechazada.' } };
    const o = await deps.leerObjeto(clave);
    if ('error' in o) { deps.log('LEER_OBJETO', o.error); return { status: 503, body: { error: 'No se pudo revisar el archivo. Intenta confirmar de nuevo.' } }; }
    let datos: Record<string, unknown>;
    if (!o.existe) {
      datos = { version_id, existe: false };
    } else {
      const declarado = tipoDeClave(clave);
      const real = tipoReal(o.bytes);
      // Solo se acepta si los bytes, el tipo declarado y el tipo con que quedó guardado coinciden.
      const coincide = real !== null && real === declarado && (o.tipo === null || o.tipo.split(';')[0].trim() === declarado);
      datos = { version_id, existe: true, tamano: o.bytes.length, sha256: await sha256Hex(o.bytes),
                mime_detectado: coincide ? real : 'application/octet-stream' };
      if (!coincide) deps.log('TIPO_NO_COINCIDE');
    }
    const c = await operar(deps, actor, 'confirmar', datos);
    if (c.error) return errorBase(c.error);
    if (c.data?.ok) return { status: 200, body: { ok: true, version_id, estado_entrega: c.data.estado_entrega } };
    // Rechazado: eliminar SOLO la clave exacta que generó BeeHuman.
    let eliminado = false;
    if (c.data?.eliminar_clave !== clave) {
      deps.log('CLAVE_DISTINTA');
    } else if (o.existe) {
      const x = await deps.eliminarObjeto(clave);
      eliminado = !!x.ok && !x.error;
      if (!eliminado) deps.log('ELIMINAR_RECHAZADO', x.error || 'sin confirmación');
    } else {
      eliminado = true;   // no había objeto: no queda nada que eliminar
    }
    const rr = await operar(deps, actor, 'rechazo_resultado', { version_id, eliminado });
    if (rr.error) deps.log('RECHAZO_RESULTADO', rr.error.code || 'error');
    return { status: 422, body: { ok: false, motivo: c.data?.motivo, eliminado } };
  }

  // ------------------------------------------------------------------ verificar
  if (!['disponible', 'no_disponible', 'modificado'].includes(estado)) return { status: 409, body: { error: 'Solo se verifican versiones confirmadas.' } };
  const o = await deps.leerObjeto(clave);
  if ('error' in o) { deps.log('LEER_OBJETO', o.error); return { status: 503, body: { error: 'No se pudo revisar el archivo. Intenta de nuevo.' } }; }
  const v = await operar(deps, actor, 'verificar_resultado',
    o.existe ? { version_id, existe: true, sha256: await sha256Hex(o.bytes) } : { version_id, existe: false });
  if (v.error) return errorBase(v.error);
  return { status: 200, body: { version_id, estado_archivo: v.data?.estado_archivo } };
}
