"""B9 · D16 · Página «Continuar» para enlaces de invitación y recuperación (Auth simulado; nunca toca Supabase).
  C1  Abrir el enlace (#token_hash…&type=invite) muestra «Bienvenido a BeeHuman» y el botón «Continuar»; el token sale
      de la barra de direcciones; NO se llama a /auth/v1/verify.
  C2  Filtro de correo simulado: el mismo enlace se abre 3 veces (otros contextos) y se espera; 0 llamadas a verify.
      Después, la persona pulsa «Continuar»: 1 sola llamada a verify con token_hash y type=invite.
  C3  Tras «Continuar», pantalla de contraseña con los textos de bienvenida; guardar → PUT /user, cierre de sesión global,
      vuelta al inicio de sesión con aviso.
  C4  Enlace vencido o ya usado (verify 403 otp_expired): vuelve a «Recuperar contraseña» con aviso claro; sin sesión.
  C5  Falla de red al pulsar: aviso de conexión, el botón se puede volver a pulsar y no se pierde el enlace.
  C6  type=recovery sin «bienvenida»: «Restablecer contraseña»; con «?bienvenida=1»: textos de bienvenida.
  C7  Forma en la consulta (?token_hash=…&type=recovery), como en la documentación de Supabase: funciona y se limpia.
  C8  Token con forma inválida o tipo desconocido: se ignora y se muestra el inicio de sesión normal.
  C9  Doble clic en «Continuar»: una sola llamada a verify.
  C10 Abandonar la pantalla de contraseña tras «Continuar»: la siguiente visita NO abre la aplicación.
  C11 Compatibilidad: el enlace anterior (#access_token…&type=invite) sigue mostrando «Bienvenido a BeeHuman».
  C12 Celular (390 px): «Continuar» visible sin desplazamiento horizontal; sin errores de JavaScript; nada sale a internet.
Uso: python3 ui_continuar.py <index.html> <carpeta_capturas>"""
import sys, os, json, time, base64
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

HTML, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
REF = 'sflvpgkmtaxzogpgetxn'
UID = 'e9000000-0000-4000-8000-000000000009'; CORREO = 'nueva.persona@beehuman.invalid'
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
b64 = lambda x: base64.urlsafe_b64encode(json.dumps(x).encode()).rstrip(b'=').decode()
TOKEN = b64({'alg': 'HS256', 'typ': 'JWT'}) + '.' + b64({'sub': UID, 'role': 'authenticated', 'aud': 'authenticated', 'exp': int(time.time()) + 3600, 'email': CORREO}) + '.firma'
USUARIO = {'id': UID, 'aud': 'authenticated', 'role': 'authenticated', 'email': CORREO}
TH = 'c0ffee' + '1' * 50
res = []
def ok(c, n, d=''):
    res.append((n, bool(c))); print(('OK    ' if c else 'FALLA ') + n + (f'  [{d}]' if d else ''))

def abrir(b, sufijo, modo_verify='ok', viewport=(1280, 900), reg=None, esperar='#login-screen'):
    ctx = b.new_context(viewport={'width': viewport[0], 'height': viewport[1]})
    reg = reg if reg is not None else {'verify': [], 'put_user': [], 'logout': [], 'rest': [], 'externo': []}
    def ruta(route):
        req = route.request; u = urlparse(req.url)
        if u.netloc in ('fonts.googleapis.com', 'fonts.gstatic.com'): return route.fulfill(body='', content_type='text/css')
        if u.netloc == f'{REF}.supabase.co':
            if req.method == 'OPTIONS': return route.fulfill(status=200, headers=CORS)
            if u.path == '/auth/v1/verify':
                reg['verify'].append(json.loads(req.post_data or '{}'))
                m = modo_verify() if callable(modo_verify) else modo_verify
                if m == 'red': return route.abort()
                if m == 'vencido': return route.fulfill(status=403, headers=CORS, json={'code': 403, 'error_code': 'otp_expired', 'msg': 'Email link is invalid or has expired'})
                return route.fulfill(status=200, headers=CORS, json={'access_token': TOKEN, 'token_type': 'bearer', 'expires_in': 3600,
                                                                     'expires_at': int(time.time()) + 3600, 'refresh_token': 'r1', 'user': USUARIO})
            if u.path == '/auth/v1/user' and req.method == 'GET': return route.fulfill(status=200, headers=CORS, json=USUARIO)
            if u.path == '/auth/v1/user' and req.method == 'PUT': reg['put_user'].append(json.loads(req.post_data or '{}')); return route.fulfill(status=200, headers=CORS, json=USUARIO)
            if u.path == '/auth/v1/logout': reg['logout'].append(u.query); return route.fulfill(status=204, headers=CORS, body='')
            if u.path.startswith('/rest/v1/'): reg['rest'].append(u.path); return route.fulfill(status=200, headers=CORS, json=[])
            return route.fulfill(status=200, headers=CORS, json={})
        if u.scheme in ('http', 'https'): reg['externo'].append(req.url); return route.abort()
        return route.continue_()
    ctx.route('**/*', ruta)
    pg = ctx.new_page(); pg.errores = []
    pg.on('pageerror', lambda e: pg.errores.append(str(e)))
    pg.goto('file://' + os.path.abspath(HTML) + sufijo)
    pg.wait_for_selector(esperar, state='visible', timeout=20000); pg.wait_for_timeout(1200)
    return ctx, pg, reg

txt = lambda pg, s: (pg.inner_text(s) if pg.query_selector(s) else '').strip()
vis = lambda pg, s: pg.is_visible(s)
errores = []
with sync_playwright() as p:
    b = p.chromium.launch()
    # C1 · C2
    reg = {'verify': [], 'put_user': [], 'logout': [], 'rest': [], 'externo': []}
    enlace = f'#token_hash={TH}&type=invite'
    for _ in range(3):
        c, pg, _r = abrir(b, enlace, reg=reg, esperar='#btn-continuar'); pg.wait_for_timeout(1500); errores += pg.errores; c.close()
    ctx, pg, reg = abrir(b, enlace, reg=reg, esperar='#btn-continuar')
    ok(txt(pg, '#login-titulo') == 'Bienvenido a BeeHuman' and vis(pg, '#btn-continuar') and not vis(pg, '#form-login'), 'C1 «Bienvenido a BeeHuman» con «Continuar»', txt(pg, '#login-titulo'))
    ok('token_hash' not in pg.url and '#' not in pg.url, 'C1 el token sale de la barra de direcciones', pg.url[-60:])
    pg.wait_for_timeout(2000)
    ok(len(reg['verify']) == 0, 'C2 abrir el enlace 4 veces y esperar: 0 llamadas a verify (el filtro de correo no lo gasta)', str(len(reg['verify'])))
    pg.screenshot(path=f'{OUT}/c1_continuar.png')
    pg.click('#btn-continuar'); pg.wait_for_selector('#form-nueva-pass', state='visible', timeout=10000); pg.wait_for_timeout(500)
    ok(len(reg['verify']) == 1 and reg['verify'][0].get('token_hash') == TH and reg['verify'][0].get('type') == 'invite',
       'C2 al pulsar «Continuar»: 1 llamada a verify con token_hash y type=invite', json.dumps(reg['verify'])[:160])
    # C3
    ok(txt(pg, '#login-titulo') == 'Bienvenido a BeeHuman' and 'al menos 8' in txt(pg, '#login-subtitulo'), 'C3 pantalla de contraseña con textos de bienvenida')
    pg.fill('#nueva-pass', 'Segura2026!'); pg.fill('#nueva-pass2', 'Segura2026!'); pg.click('#btn-nueva-pass')
    pg.wait_for_selector('#form-login', state='visible', timeout=10000); pg.wait_for_timeout(500)
    ok(reg['put_user'] and reg['put_user'][-1].get('password') == 'Segura2026!' and any('scope=global' in q for q in reg['logout'])
       and 'se actualizó' in txt(pg, '#toast-login'), 'C3 guardar: PUT /user, cierre global y aviso en el inicio de sesión')
    ok(pg.evaluate(f"localStorage.getItem('sb-{REF}-auth-token')") is None, 'C3 sin sesión guardada al terminar')
    errores += pg.errores; ctx.close()
    # C4
    ctx, pg, reg = abrir(b, enlace, modo_verify='vencido', esperar='#btn-continuar')
    pg.click('#btn-continuar'); pg.wait_for_selector('#form-recuperar', state='visible', timeout=10000); pg.wait_for_timeout(400)
    ok('venció o ya se usó' in txt(pg, '#toast-recuperar') and pg.evaluate(f"localStorage.getItem('sb-{REF}-auth-token')") is None,
       'C4 enlace vencido o usado: «Recuperar contraseña» con aviso y sin sesión', txt(pg, '#toast-recuperar')[:80])
    pg.screenshot(path=f'{OUT}/c4_vencido.png'); errores += pg.errores; ctx.close()
    # C5
    estado = {'n': 0}
    def red_luego_ok():
        estado['n'] += 1; return 'red' if estado['n'] == 1 else 'ok'
    ctx, pg, reg = abrir(b, enlace, modo_verify=red_luego_ok, esperar='#btn-continuar')
    pg.click('#btn-continuar'); pg.wait_for_timeout(2500)
    ok('conexión' in txt(pg, '#toast-continuar') and vis(pg, '#btn-continuar') and pg.is_enabled('#btn-continuar'), 'C5 falla de red: aviso y botón disponible', txt(pg, '#toast-continuar')[:80])
    pg.click('#btn-continuar'); pg.wait_for_selector('#form-nueva-pass', state='visible', timeout=10000)
    ok(len(reg['verify']) == 2, 'C5 el reintento usa el mismo enlace y continúa', str(len(reg['verify'])))
    errores += pg.errores; ctx.close()
    # C6
    ctx, pg, reg = abrir(b, f'#token_hash={TH}&type=recovery', esperar='#btn-continuar')
    ok(txt(pg, '#login-titulo') == 'Restablecer contraseña', 'C6 recovery sin bienvenida: «Restablecer contraseña»', txt(pg, '#login-titulo'))
    pg.click('#btn-continuar'); pg.wait_for_selector('#form-nueva-pass', state='visible', timeout=10000)
    ok(txt(pg, '#login-titulo') == 'Nueva contraseña' and reg['verify'][0].get('type') == 'recovery', 'C6 tras «Continuar»: «Nueva contraseña», type=recovery')
    errores += pg.errores; ctx.close()
    ctx, pg, reg = abrir(b, f'?bienvenida=1#token_hash={TH}&type=recovery', esperar='#btn-continuar')
    ok(txt(pg, '#login-titulo') == 'Bienvenido a BeeHuman' and 'bienvenida' not in pg.url, 'C6 recovery con «?bienvenida=1»: bienvenida y dirección limpia', pg.url[-40:])
    errores += pg.errores; ctx.close()
    # C7
    ctx, pg, reg = abrir(b, f'?token_hash={TH}&type=recovery', esperar='#btn-continuar')
    ok(vis(pg, '#btn-continuar') and 'token_hash' not in pg.url and not reg['verify'], 'C7 forma en la consulta: «Continuar», sin canjear y dirección limpia', pg.url[-40:])
    errores += pg.errores; ctx.close()
    # C8
    for n, suf in [('token corto', '#token_hash=abc&type=invite'), ('tipo desconocido', f'#token_hash={TH}&type=signup'), ('caracteres raros', '#token_hash=%3Cscript%3Ealert(1)%3C%2Fscript%3E1234&type=invite')]:
        ctx, pg, reg = abrir(b, suf)
        ok(vis(pg, '#form-login') and not vis(pg, '#btn-continuar') and not reg['verify'], f'C8 {n}: se ignora, inicio de sesión normal')
        errores += pg.errores; ctx.close()
    # C9
    ctx, pg, reg = abrir(b, enlace, esperar='#btn-continuar')
    pg.dblclick('#btn-continuar'); pg.wait_for_selector('#form-nueva-pass', state='visible', timeout=10000); pg.wait_for_timeout(500)
    ok(len(reg['verify']) == 1, 'C9 doble clic: una sola llamada a verify', str(len(reg['verify'])))
    # C10 (misma página: abandona sin guardar y vuelve)
    pg.goto('file://' + os.path.abspath(HTML)); pg.wait_for_selector('#login-screen', state='visible', timeout=20000); pg.wait_for_timeout(1200)
    ok(vis(pg, '#form-login') and not vis(pg, '#app-content'), 'C10 abandonar sin guardar: la siguiente visita no abre la aplicación')
    errores += pg.errores; ctx.close()
    # C11
    ctx, pg, reg = abrir(b, f'#access_token={TOKEN}&expires_in=3600&refresh_token=x&token_type=bearer&type=invite', esperar='#form-nueva-pass')
    ok(txt(pg, '#login-titulo') == 'Bienvenido a BeeHuman' and not vis(pg, '#btn-continuar'), 'C11 enlace anterior (#access_token): sigue funcionando')
    errores += pg.errores; ctx.close()
    # C12
    ctx, pg, reg = abrir(b, enlace, viewport=(390, 844), esperar='#btn-continuar')
    ancho = pg.evaluate('document.documentElement.scrollWidth')
    caja = pg.query_selector('#btn-continuar').bounding_box()
    ok(ancho <= 390 and caja and caja['y'] + caja['height'] <= 844, 'C12 celular: «Continuar» visible sin desplazamiento horizontal', f'ancho {ancho}')
    pg.screenshot(path=f'{OUT}/c12_celular.png'); errores += pg.errores
    ok(not errores, 'C12 sin errores de JavaScript', ' | '.join(errores)[:300])
    ok(not reg['externo'], 'C12 nada sale a internet', ','.join(reg['externo'])[:200])
    ctx.close(); b.close()

print(f"RESULTADO|{sum(1 for _, x in res if x)} OK|{sum(1 for _, x in res if not x)} FALLA")
sys.exit(0 if all(x for _, x in res) else 1)
