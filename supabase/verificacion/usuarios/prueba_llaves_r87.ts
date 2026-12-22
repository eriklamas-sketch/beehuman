// BeeHuman · R87 · Pruebas de la elección de llaves de «admin-usuarios».
// Uso: node --experimental-strip-types supabase/verificacion/usuarios/prueba_llaves_r87.ts   (Node 22+)
import { elegirLlave } from '../../functions/admin-usuarios/llaves.ts';
let pasa = 0, falla = 0;
const ok = (c: boolean, n: string) => { if (c) pasa++; else falla++; console.log((c ? 'OK    ' : 'FALLA ') + n); };
const S = 'sb_secret_' + 'x'.repeat(30), P = 'sb_publishable_' + 'y'.repeat(30), JWT = 'eyJ' + 'z'.repeat(40);
const env = (m: Record<string, string>) => (n: string) => m[n];
let r = elegirLlave('secreta', env({ SUPABASE_SECRET_KEYS: JSON.stringify({ default: S }), SUPABASE_SERVICE_ROLE_KEY: JWT }));
ok(r.origen === 'nueva' && r.valor === S, 'K1 secreta nueva tiene prioridad sobre la legacy');
r = elegirLlave('publicable', env({ SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: P }), SUPABASE_ANON_KEY: JWT }));
ok(r.origen === 'nueva' && r.valor === P, 'K2 publicable nueva tiene prioridad sobre la legacy');
r = elegirLlave('secreta', env({ SUPABASE_SERVICE_ROLE_KEY: JWT }));
ok(r.origen === 'legacy' && r.valor === JWT, 'K3 sin llaves nuevas usa la legacy');
r = elegirLlave('secreta', env({ SUPABASE_SECRET_KEYS: 'no es json', SUPABASE_SERVICE_ROLE_KEY: JWT }));
ok(r.origen === 'legacy', 'K4 JSON inválido → legacy');
r = elegirLlave('secreta', env({ SUPABASE_SECRET_KEYS: JSON.stringify({ default: P }), SUPABASE_SERVICE_ROLE_KEY: JWT }));
ok(r.origen === 'legacy', 'K5 una publicable no se acepta como secreta');
r = elegirLlave('secreta', env({ SUPABASE_SECRET_KEYS: JSON.stringify({ otra: S }) }));
ok(r.origen === 'nueva' && r.valor === S, 'K6 sin «default» usa otra llave válida');
r = elegirLlave('secreta', env({ SUPABASE_SECRET_KEYS: JSON.stringify([S]), SUPABASE_SERVICE_ROLE_KEY: JWT }));
ok(r.origen === 'legacy', 'K7 un arreglo no es un mapa válido → legacy');
let lanzo = false; try { elegirLlave('secreta', env({})); } catch (e) { lanzo = !String((e as Error).message).includes('sb_'); }
ok(lanzo, 'K8 sin ninguna llave falla con un mensaje sin valores de llave');
r = elegirLlave('secreta', env({ SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_' }), SUPABASE_SERVICE_ROLE_KEY: JWT }));
ok(r.origen === 'legacy', 'K9 llave nueva vacía o truncada → legacy');
console.log(`RESUMEN|PASA ${pasa}|FALLA ${falla}`);
