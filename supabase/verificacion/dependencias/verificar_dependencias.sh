#!/usr/bin/env bash
# B9 · Verificación de dependencias de terceros (solo lectura). Uso: bash verificar_dependencias.sh [raíz del repositorio]
# PASA si:
#   D1  el supabase-js alojado tiene la huella registrada;
#   D2  (con red a npm) es idéntico al archivo publicado en npm para esa versión;
#   D3  app/index.html carga supabase-js desde vendor/ y no desde una CDN;
#   D4  toda URL de CDN en app/ e index.html lleva versión exacta (x.y.z) y la app le asigna integridad (SRI);
#   D5  las Edge Functions importan supabase-js con versión exacta;
#   D6  la guarda de «/app» sin diagonal está antes del primer script.
set -u
R=${1:-$(cd "$(dirname "$0")/../../.." && pwd)}
VER=2.119.0
SHA=a867edbcfb029370aeec7223dd6180b560b621fbe3bc64c6584fb0369d1b7bce
ok=0; falla=0
r() { if [ "$2" = 1 ]; then echo "OK    $1"; ok=$((ok+1)); else echo "FALLA $1"; falla=$((falla+1)); fi; }

F=$R/app/vendor/supabase-js-$VER.js
[ -f "$F" ] && [ "$(sha256sum "$F" | cut -d' ' -f1)" = "$SHA" ] && r "D1 huella del supabase-js alojado" 1 || r "D1 huella del supabase-js alojado" 0

T=$(mktemp -d)
if (cd "$T" && timeout 60 npm pack "@supabase/supabase-js@$VER" --silent >/dev/null 2>&1 && tar xzf ./*.tgz); then
  cmp -s "$T/package/dist/umd/supabase.js" "$F" && r "D2 idéntico al publicado en npm" 1 || r "D2 idéntico al publicado en npm" 0
else echo "AVISO D2 sin acceso a npm: no se comparó con el publicado"; fi
rm -rf "$T"

H=$R/app/index.html
grep -q "<script src=\"vendor/supabase-js-$VER.js\"></script>" "$H" && ! grep -qE 'jsdelivr[^"]*supabase-js' "$H" && r "D3 supabase-js desde vendor/" 1 || r "D3 supabase-js desde vendor/" 0

d4=1
while IFS= read -r url; do
  echo "$url" | grep -qE '@[0-9]+\.[0-9]+\.[0-9]+/' || { echo "      sin versión exacta: $url"; d4=0; continue; }
  archivo=$(grep -rlF "$url" "$R/app" "$R/index.html" | head -1)
  grep -qE "sha384-[A-Za-z0-9+/=]{64}" "$archivo" || { echo "      sin SRI en $archivo: $url"; d4=0; }
done < <(grep -rhoE "https://(cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh)[^\"' )]*" "$R/app" "$R/index.html" | sort -u)
r "D4 CDN con versión exacta y SRI" $d4

d5=1
for f in "$R"/supabase/functions/*/index.ts; do
  if grep -qE "supabase-js" "$f"; then grep -qE "@supabase/supabase-js@[0-9]+\.[0-9]+\.[0-9]+'" "$f" || { echo "      sin versión exacta: $f"; d5=0; }; fi
done
r "D5 Edge Functions con versión exacta" $d5

g=$(grep -n "location.pathname === '/app'" "$H" | head -1 | cut -d: -f1); s=$(grep -n "<script src=" "$H" | head -1 | cut -d: -f1)
[ -n "$g" ] && [ -n "$s" ] && [ "$g" -lt "$s" ] && r "D6 guarda de /app antes del primer script" 1 || r "D6 guarda de /app antes del primer script" 0

echo "RESULTADO|$ok OK|$falla FALLA"
[ "$falla" = 0 ]
