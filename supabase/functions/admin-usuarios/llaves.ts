// BeeHuman · R87 · Llaves de Supabase para la Edge Function «admin-usuarios».
// Supabase retira las llaves legacy (SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY) a principios de 2027.
// Se usan primero las llaves nuevas que Supabase inyecta en el entorno de la función:
//   SUPABASE_SECRET_KEYS      = {"default":"sb_secret_..."}       (JSON; nombre de la llave → valor)
//   SUPABASE_PUBLISHABLE_KEYS = {"default":"sb_publishable_..."}
// Si no existen o no son válidas, se usa la legacy correspondiente (para no romper un proyecto que aún no tenga
// llaves nuevas). Ningún valor de llave se escribe en registros: solo el ORIGEN elegido.

export type OrigenLlave = 'nueva' | 'legacy';
export interface Llave { valor: string; origen: OrigenLlave }

const PREFIJO = { secreta: 'sb_secret_', publicable: 'sb_publishable_' } as const;
const NUEVA = { secreta: 'SUPABASE_SECRET_KEYS', publicable: 'SUPABASE_PUBLISHABLE_KEYS' } as const;
const LEGACY = { secreta: 'SUPABASE_SERVICE_ROLE_KEY', publicable: 'SUPABASE_ANON_KEY' } as const;

function nuevaDesdeJson(texto: string | undefined, prefijo: string): string | null {
  if (!texto) return null;
  let obj: unknown;
  try { obj = JSON.parse(texto); } catch { return null; }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const mapa = obj as Record<string, unknown>;
  const valida = (v: unknown): v is string => typeof v === 'string' && v.startsWith(prefijo) && v.length > prefijo.length + 8;
  if (valida(mapa['default'])) return mapa['default'];
  const otra = Object.keys(mapa).sort().map((k) => mapa[k]).find(valida);
  return otra ?? null;
}

export function elegirLlave(tipo: 'secreta' | 'publicable', leer: (nombre: string) => string | undefined): Llave {
  const nueva = nuevaDesdeJson(leer(NUEVA[tipo]), PREFIJO[tipo]);
  if (nueva) return { valor: nueva, origen: 'nueva' };
  const legacy = leer(LEGACY[tipo]);
  if (legacy && legacy.trim()) return { valor: legacy.trim(), origen: 'legacy' };
  throw new Error(`Sin llave ${tipo} de Supabase en el entorno de la función (${NUEVA[tipo]} ni ${LEGACY[tipo]}).`);
}
