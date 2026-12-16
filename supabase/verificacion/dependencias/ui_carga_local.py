"""B9 · Carga de supabase-js alojado con la app y dirección «/app» sin diagonal (Auth simulado; nunca toca Supabase).
  L1  Archivo local: la app inicia, `supabase.createClient` existe, no se pide supabase-js a ninguna CDN, sin errores.
  L2  Versión cargada: el archivo servido es vendor/supabase-js-2.119.0.js.
  L3  Sitio simulado en https://beehuman-mocha.vercel.app: entrar a «/app» redirige a «/app/»; carga vendor y fechas.js
      desde /app/; después de redirigir nada se pide a la raíz del sitio. (Antes de redirigir, el navegador puede
      adelantar la descarga de los scripts de «/app» y recibir 404: no se ejecutan ni afectan; se informa como INFO.)
  L4  La redirección conserva el «#…» del enlace: «/app#error_code=otp_expired» muestra «El enlace venció o ya se usó».
  L5  «/app/» entra directo, sin redirección.
  N1  Control negativo (si se pasa el index.html base como tercer argumento): en «/app» la versión base pide /fechas.js
      a la raíz (defecto latente que la guarda corrige).
Uso: python3 ui_carga_local.py <index.html> <carpeta_capturas> [index.html base para N1]"""
import sys, os
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

HTML, OUT = sys.argv[1], sys.argv[2]; BASE = sys.argv[3] if len(sys.argv) > 3 else None
os.makedirs(OUT, exist_ok=True)
REF = 'sflvpgkmtaxzogpgetxn'; SITIO = 'beehuman-mocha.vercel.app'
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
res = []
def ok(c, n, d=''):
    res.append((n, bool(c))); print(('OK    ' if c else 'FALLA ') + n + (f'  [{d}]' if d else ''))

def ruta_comun(route, reg, raiz_app):
    req = route.request; u = urlparse(req.url)
    reg['todas'].append(req.url)
    if 'cdn.jsdelivr.net' in req.url and 'supabase-js' in req.url:
        reg['cdn_supabase'].append(req.url); return route.abort()
    if u.netloc in ('fonts.googleapis.com', 'fonts.gstatic.com'): return route.fulfill(body='', content_type='text/css')
    if u.netloc == f'{REF}.supabase.co':
        if req.method == 'OPTIONS': return route.fulfill(status=200, headers=CORS)
        return route.fulfill(status=200, headers=CORS, json={})
    if u.netloc == SITIO and raiz_app:
        p = u.path
        if p in ('/app', '/app/'):   # igual que vercel.json: ambas rutas sirven app/index.html
            reg['paginas'].append(p); reg['404_antes'] = list(reg['404']) if p == '/app/' and 'app_slash' not in reg else reg.get('404_antes', [])
            if p == '/app/': reg['app_slash'] = len(reg['404'])
            return route.fulfill(path=os.path.join(raiz_app, 'index.html'), content_type='text/html')
        if p.startswith('/app/'):
            f = os.path.join(raiz_app, p[len('/app/'):])
            if os.path.isfile(f):
                reg['servidos'].append(p); return route.fulfill(path=f, content_type='application/javascript' if f.endswith('.js') else 'text/plain')
        reg['404'].append(p); return route.fulfill(status=404, body='not found')
    if u.scheme in ('http', 'https'): reg['externo'].append(req.url); return route.abort()
    return route.continue_()

def abrir(b, html, url=None):
    ctx = b.new_context(viewport={'width': 1280, 'height': 900})
    reg = {'todas': [], 'cdn_supabase': [], 'paginas': [], 'servidos': [], '404': [], 'externo': []}
    raiz = os.path.dirname(os.path.abspath(html))
    ctx.route('**/*', lambda r: ruta_comun(r, reg, raiz))
    pg = ctx.new_page(); pg.errores = []
    pg.on('pageerror', lambda e: pg.errores.append(str(e)))
    pg.goto(url or ('file://' + os.path.abspath(html)))
    try: pg.wait_for_selector('#login-screen', state='visible', timeout=15000)
    except Exception: pass
    pg.wait_for_timeout(1200)
    return ctx, pg, reg

with sync_playwright() as p:
    b = p.chromium.launch()
    # L1 · L2
    ctx, pg, reg = abrir(b, HTML)
    ok(pg.evaluate("typeof window.supabase === 'object' && typeof window.supabase.createClient === 'function'"), 'L1 supabase.createClient disponible')
    ok(pg.is_visible('#login-screen'), 'L1 pantalla de inicio de sesión visible')
    ok(not reg['cdn_supabase'], 'L1 no se pide supabase-js a una CDN', ','.join(reg['cdn_supabase']))
    ok(not pg.errores, 'L1 sin errores de JavaScript', ' | '.join(pg.errores)[:300])
    ok(any(x.endswith('/app/vendor/supabase-js-2.119.0.js') for x in reg['todas']), 'L2 carga vendor/supabase-js-2.119.0.js')
    pg.screenshot(path=f'{OUT}/l1_archivo_local.png'); ctx.close()
    # L3
    ctx, pg, reg = abrir(b, HTML, f'https://{SITIO}/app')
    ok(urlparse(pg.url).path == '/app/', 'L3 «/app» redirige a «/app/»', pg.url)
    ok('/app/vendor/supabase-js-2.119.0.js' in reg['servidos'] and '/app/fechas.js' in reg['servidos'], 'L3 vendor y fechas.js desde /app/', ','.join(reg['servidos']))
    despues = reg['404'][reg.get('app_slash', 0):]
    ok(not despues, 'L3 después de redirigir, nada se pide a la raíz del sitio', ','.join(despues))
    print(f"INFO  L3 descargas adelantadas por el navegador en «/app» antes de redirigir (404 sin efecto): {','.join(reg.get('404_antes', [])) or 'ninguna'}")
    ok(pg.is_visible('#login-screen') and not pg.errores, 'L3 inicio de sesión visible y sin errores', ' | '.join(pg.errores)[:300])
    pg.screenshot(path=f'{OUT}/l3_app_sin_diagonal.png'); ctx.close()
    # L4
    ctx, pg, reg = abrir(b, HTML, f'https://{SITIO}/app#error_code=otp_expired&error=access_denied')
    pg.wait_for_timeout(800)
    t = pg.inner_text('body')
    ok(urlparse(pg.url).path == '/app/' and 'venció o ya se usó' in t, 'L4 la redirección conserva el «#» del enlace', pg.url)
    pg.screenshot(path=f'{OUT}/l4_hash_conservado.png'); ctx.close()
    # L5
    ctx, pg, reg = abrir(b, HTML, f'https://{SITIO}/app/')
    ok(reg['paginas'] == ['/app/'] and not reg['404'], 'L5 «/app/» entra directo', ','.join(reg['paginas']))
    ctx.close()
    # N1
    if BASE:
        ctx, pg, reg = abrir(b, BASE, f'https://{SITIO}/app')
        ok('/fechas.js' in reg['404'], 'N1 control negativo: la versión base pide /fechas.js a la raíz en «/app»', ','.join(reg['404']))
        ctx.close()
    b.close()

print(f"RESULTADO|{sum(1 for _, x in res if x)} OK|{sum(1 for _, x in res if not x)} FALLA")
sys.exit(0 if all(x for _, x in res) else 1)
