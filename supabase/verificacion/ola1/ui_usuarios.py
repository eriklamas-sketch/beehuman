"""B1 · Usuarios y accesos (1-dic-2026) · Pruebas de aceptación en pantalla contra la base LOCAL
(Postgres + PostgREST en :3010) con datos FICTICIOS. La Edge Function «admin-usuarios» corre en local con la MISMA
lógica (functions/admin-usuarios/logica.ts) mediante servidor_local_admin_usuarios.ts; Auth se simula sobre auth.users.
  U1  Solo el Administrador ve «Usuarios»; Nómina, Consulta y Coordinador no (ni forzando la pestaña).
  U2  Lista: los 5 usuarios con rol, alcance y estado (activo / invitación pendiente); el propio sin «Desactivar».
  U3  Invitar Nómina: enlace copiable, vínculo en la base y evento «invitar» con autor.
  U4  Invitar Coordinador: exige ficha; búsqueda de fichas; las ya vinculadas aparecen deshabilitadas.
  U5  Invitar Consulta: exige alcance; guarda empresa y proyecto.
  U6  Reglas de la base visibles en pantalla: correo de otra cuenta y correo repetido.
  U7  Editar alcance: historial con antes → después, autor y motivo.
  U8  Desactivar (confirmación en la página, sin diálogos): el usuario ve «Acceso desactivado» y 0 datos.
  U9  Reactivar: vuelve a entrar con su mismo rol.
  U10 Reenviar enlace; el propio Administrador no puede cambiar su rol.
  U11 Responsables de Incidencias: designar a otro usuario desde la lista; aviso si el responsable se desactiva.
  U12 Encabezado con el nombre visible (también al recargar con la sesión abierta).
  U13 Enlace de invitación (#type=invite): pide crear la contraseña.
  U14 Celular (390 px): tarjetas, formulario y enlace sin desplazamiento horizontal; sin errores de JavaScript.
  U16 Formato de correo (hallazgo del 1-dic): el formulario rechaza correos mal formados sin llamar a la Edge Function;
      llamando directo a la Edge Function (sin el navegador) también se rechazan con 400 sin crear nada en Auth;
      un correo válido con espacios y mayúsculas se guarda normalizado.
Uso: python3 ui_usuarios.py <index.html> <carpeta_capturas>"""
import sys, os, json, time, hmac, hashlib, base64, subprocess
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

HTML, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
AQUI = os.path.dirname(os.path.abspath(__file__))
V21 = os.path.join(AQUI, '..', 'v21')
SERVIDOR = os.path.join(AQUI, '..', 'usuarios', 'servidor_local_admin_usuarios.ts')
REF = 'sflvpgkmtaxzogpgetxn'
SECRETO = b"beehuman-local-solo-pruebas-secreto-de-32-caracteres-o-mas"
T = '0a000000-0000-4000-8000-000000000001'; E1 = '0c000000-0000-4000-8000-000000000001'; E2 = '0c000000-0000-4000-8000-000000000002'
PR1 = '0e100000-0000-4000-8000-000000000001'
U = {'admin': '0b000000-0000-4000-8000-000000000001', 'nomina': '0b000000-0000-4000-8000-000000000002',
     'coord': '0b000000-0000-4000-8000-000000000003', 'consulta': '0b000000-0000-4000-8000-000000000004',
     'rh': '0b000000-0000-4000-8000-000000000005'}
FICHA_LIBRE = '0a100000-0000-4000-8000-000000000011'   # ADELA (sin usuario)
FICHA_OCUPADA = '0a100000-0000-4000-8000-000000000001'  # JOSE MANUEL (coordinador semilla)
b64 = lambda d: base64.urlsafe_b64encode(d).rstrip(b'=')
def jwt(sub):
    h = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    p = b64(json.dumps({"sub": sub, "role": "authenticated", "aud": "authenticated", "exp": int(time.time()) + 86400}).encode())
    return (h + b'.' + p + b'.' + b64(hmac.new(SECRETO, h + b'.' + p, hashlib.sha256).digest())).decode()
def sql(q, replica=False):
    pre = 'begin;\n' + ('set local session_replication_role = replica;\n' if replica else '')
    r = subprocess.run(['psql', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-h', '/tmp', '-p', '55432', '-U', 'postgres', '-d', 'bhui'],
                       input=pre + q + ';\ncommit;', capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr)
    out = [l for l in r.stdout.splitlines() if l not in ('', 'SET')]
    return out[-1] if out else ''

res = []
def ok(c, n, d=''):
    res.append((n, bool(c), d)); print(('OK    ' if c else 'FALLA ') + n + (f'  [{d}]' if d else ''))

# ---------------- preparación (datos ficticios) ----------------
T2 = '0a000000-0000-4000-8000-0000000000f2'; OTRO = '0b000000-0000-4000-8000-0000000000f2'
sql(f"""
insert into public.tenants (id, nombre) values ('{T2}', 'OTRA CUENTA DEMO');
insert into auth.users (id, email) values ('{OTRO}', 'ajeno@otra.invalid');
insert into public.usuarios_tenant (user_id, tenant_id, rol) values ('{OTRO}', '{T2}', 'administrador');
update auth.users set last_sign_in_at = now() - interval '2 hours' where id in ('{U['admin']}', '{U['nomina']}');
update public.usuarios_tenant set nombre = 'Ana Administradora' where user_id = '{U['admin']}';
insert into public.inc_parametros (empresa_id, tenant_id) values ('{E1}', '{T}') on conflict do nothing""", replica=True)

srv = subprocess.Popen(['node', SERVIDOR, '3020'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
time.sleep(1.5)

CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*',
        'access-control-expose-headers': 'content-range, content-profile'}
llamadas_fn = []
def ruta_para(quien_id):
    def manejar(route):
        req = route.request; u = urlparse(req.url)
        if 'cdn.jsdelivr.net' in req.url and 'supabase-js' in req.url:
            return route.fulfill(path=f'{V21}/node_modules/@supabase/supabase-js/dist/umd/supabase.js', content_type='application/javascript')
        if u.netloc == 'fonts.googleapis.com': return route.fulfill(body='', content_type='text/css')
        if u.netloc == f'{REF}.supabase.co':
            if req.method == 'OPTIONS': return route.fulfill(status=200, headers=CORS)
            if u.path.startswith('/auth/v1/user'):
                # Igual que Supabase Auth real: un usuario bloqueado recibe 403 user_banned aun con sesión abierta.
                if sql(f"select coalesce(banned_until > now(), false) from auth.users where id = '{quien_id}'") == 't':
                    return route.fulfill(status=403, json={'code': 403, 'error_code': 'user_banned', 'msg': 'User is banned'}, headers=CORS)
                em = sql(f"select email from auth.users where id = '{quien_id}'")
                return route.fulfill(json={'id': quien_id, 'aud': 'authenticated', 'role': 'authenticated', 'email': em}, headers=CORS)
            if u.path.startswith('/auth/v1/token'):
                if sql(f"select coalesce(banned_until > now(), false) from auth.users where id = '{quien_id}'") == 't':
                    return route.fulfill(status=400, json={'code': 400, 'error_code': 'user_banned', 'msg': 'User is banned'}, headers=CORS)
                return route.fulfill(json={}, headers=CORS)
            if u.path.startswith('/functions/v1/admin-usuarios'):
                llamadas_fn.append(req.post_data)
                r = route.fetch(url='http://127.0.0.1:3020/', method='POST', post_data=req.post_data,
                                headers={'authorization': req.headers.get('authorization', ''), 'content-type': 'application/json'})
                h = dict(r.headers); h.update(CORS)
                return route.fulfill(status=r.status, headers=h, body=r.body())
            if u.path.startswith('/rest/v1/'):
                destino = 'http://localhost:3010/' + u.path[len('/rest/v1/'):] + (('?' + u.query) if u.query else '')
                r = route.fetch(url=destino)
                h = dict(r.headers); h.update(CORS)
                return route.fulfill(status=r.status, headers=h, body=r.body())
            return route.fulfill(json={}, headers=CORS)
        if u.scheme in ('http', 'https'): return route.abort()
        return route.continue_()
    return manejar

def abrir(b, quien_id, ancho=1440, alto=950, hash_url='', con_sesion=True):
    ctx = b.new_context(viewport={'width': ancho, 'height': alto}, device_scale_factor=1 if ancho > 800 else 2)
    ctx.grant_permissions(['clipboard-read', 'clipboard-write'])
    if con_sesion:
        sesion = {'access_token': jwt(quien_id), 'token_type': 'bearer', 'expires_in': 86400, 'expires_at': int(time.time()) + 86400,
                  'refresh_token': 'x', 'user': {'id': quien_id, 'aud': 'authenticated', 'role': 'authenticated'}}
        ctx.add_init_script(f"localStorage.setItem('sb-{REF}-auth-token', {json.dumps(json.dumps(sesion))});")
    ctx.route('**/*', ruta_para(quien_id))
    pg = ctx.new_page(); pg.errores = []
    pg.on('pageerror', lambda e: pg.errores.append(str(e)))
    pg.on('dialog', lambda d: (pg.errores.append('DIÁLOGO: ' + d.message), d.dismiss()))
    pg.goto('file://' + os.path.abspath(HTML) + hash_url)
    if con_sesion:
        pg.wait_for_selector('#app-content', state='visible', timeout=20000); pg.wait_for_timeout(1500)
    else:
        pg.wait_for_timeout(2500)
    return ctx, pg
def espera(pg, ms=900): pg.wait_for_timeout(ms)
def texto(pg, sel):
    el = pg.query_selector(sel); return el.inner_text().strip() if el else ''
def ir_usuarios(pg):
    pg.click('nav.tabs button[data-tab="usuarios"]'); pg.wait_for_selector('#usr-lista', timeout=15000); espera(pg, 600)
def fila(pg, email):
    return pg.query_selector(f'#usr-lista tr:has-text("{email}")')
def uid_de(email): return sql(f"select id from auth.users where lower(email) = lower('{email}')")
def sin_desborde(pg):
    return pg.evaluate("() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1")

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    # ================= U1 · visibilidad por rol =================
    print('== U1 · solo el Administrador ==')
    for quien in ['nomina', 'consulta', 'coord']:
        ctx, pg = abrir(b, U[quien])
        vis = pg.is_visible('nav.tabs button[data-tab="usuarios"]')
        pg.evaluate("() => cambiarPestana('usuarios')"); espera(pg, 500)
        forzado = pg.is_visible('#panel-usuarios') or pg.query_selector('#usr-lista') is not None
        ok(not vis and not forzado, f'U1 {quien}: no ve «Usuarios» ni puede abrir la pestaña'); ctx.close()

    ctx, pg = abrir(b, U['admin'])
    ok(pg.is_visible('nav.tabs button[data-tab="usuarios"]'), 'U1 Administrador: ve «Usuarios» en el menú')
    # ================= U12 · encabezado =================
    ok(texto(pg, '#usuario-nombre') == 'Ana Administradora', 'U12 encabezado con el nombre visible tras abrir con sesión guardada', texto(pg, '#usuario-nombre'))
    ir_usuarios(pg)
    # ================= U2 · lista =================
    print('== U2 · lista ==')
    filas = pg.eval_on_selector_all('#usr-lista tbody tr', 'els => els.map(e => ({id: e.dataset.usrId, txt: e.innerText.replace(/\\s+/g, " "), estado: (e.querySelector("[data-usr-estado]")||{}).dataset?.usrEstado, desact: !!e.querySelector("[data-usr-desactivar]")}))')
    porid = {f['id']: f for f in filas}
    ok(len(filas) == 5 and set(porid) == set(U.values()), 'U2 lista los 5 usuarios de la cuenta (ninguno de la otra cuenta)', str(len(filas)))
    ok(porid[U['admin']]['estado'] == 'activo' and porid[U['coord']]['estado'] == 'pendiente', 'U2 estado: activo (ya entró) / invitación pendiente (nunca entró)')
    ok('JOSE MANUEL' in porid[U['coord']]['txt'] and 'Coordinador' in porid[U['coord']]['txt'], 'U2 el Coordinador muestra su ficha vinculada')
    ok(not porid[U['admin']]['desact'] and '(tú)' in porid[U['admin']]['txt'], 'U2 el propio Administrador aparece «(tú)» y sin «Desactivar»')
    cont = pg.eval_on_selector_all('#usr-conteo [data-usr-cuenta]', 'els => Object.fromEntries(els.map(e => [e.dataset.usrCuenta, parseInt(e.textContent)]))')
    ok(cont == {'activo': 2, 'pendiente': 3, 'desactivado': 0}, 'U2 contador separado: 2 activos, 3 invitaciones pendientes, 0 desactivados', str(cont))
    pend = pg.query_selector(f'#usr-lista tr[data-usr-id="{U["rh"]}"]')
    ok(pend.query_selector('[data-usr-revocar]') is not None and pend.query_selector('[data-usr-desactivar]') is None, 'U2 una invitación pendiente ofrece «Revocar invitación» en lugar de «Desactivar»')
    pg.screenshot(path=f'{OUT}/1-lista.png', full_page=True)

    # ================= U3 · invitar Nómina =================
    print('== U3 · invitar Nómina ==')
    pg.click('#usr-invitar'); espera(pg, 400)
    pg.fill('#usr-f-email', 'Laura.Nueva@Demo.invalid'); pg.fill('#usr-f-nombre', 'Laura Nueva'); pg.select_option('#usr-f-rol', 'nomina')
    pg.screenshot(path=f'{OUT}/2-invitar.png', full_page=True)
    pg.click('#usr-f-guardar'); pg.wait_for_selector('#usr-enlace', timeout=10000); espera(pg, 500)
    enlace = pg.input_value('#usr-enlace-texto')
    LAURA = uid_de('laura.nueva@demo.invalid')
    ok('type=invite' in enlace and LAURA, 'U3 invitación creada: enlace de invitación visible para copiar', enlace[:60])
    pg.click('#usr-enlace-copiar'); espera(pg, 300)
    ok(pg.evaluate('() => navigator.clipboard.readText()') == enlace, 'U3 «Copiar enlace» lo deja en el portapapeles')
    ok(texto(pg, '#usr-enlace-copiar') == '✓ Enlace copiado', 'U3 el botón confirma «✓ Enlace copiado»', texto(pg, '#usr-enlace-copiar'))
    pg.screenshot(path=f'{OUT}/2b-enlace-copiado.png', full_page=False)
    espera(pg, 3300)
    ok(texto(pg, '#usr-enlace-copiar') == 'Copiar enlace', 'U3 a los 3 segundos el botón vuelve a «Copiar enlace»', texto(pg, '#usr-enlace-copiar'))
    ok(sql(f"select rol||'|'||nombre||'|'||activo from public.usuarios_tenant where user_id='{LAURA}'") == 'nomina|Laura Nueva|true'
       and sql(f"select count(*) from public.usuarios_eventos where user_id='{LAURA}' and accion='invitar' and actor_id='{U['admin']}'") == '1',
       'U3 la base registra el vínculo (Nómina, nombre visible) y el evento con autor')
    ok(fila(pg, 'laura.nueva@demo.invalid') is not None and 'Invitación pendiente' in fila(pg, 'laura.nueva@demo.invalid').inner_text(), 'U3 aparece en la lista como invitación pendiente')
    pg.screenshot(path=f'{OUT}/3-enlace.png', full_page=True)
    pg.click('#usr-enlace-cerrar'); espera(pg, 300)
    ok(pg.query_selector('#usr-enlace') is None, 'U3 al cerrar, el enlace deja de mostrarse (no se guarda)')

    # ================= U4 · invitar Coordinador =================
    print('== U4 · Coordinador ==')
    pg.click('#usr-invitar'); espera(pg, 300)
    pg.fill('#usr-f-email', 'coord.nuevo@demo.invalid'); pg.select_option('#usr-f-rol', 'coordinador')
    pg.click('#usr-f-guardar'); espera(pg, 500)
    ok('ficha' in texto(pg, '#usr-msg').lower() and not uid_de('coord.nuevo@demo.invalid'), 'U4 sin ficha no se envía (mensaje claro; no se crea nada)', texto(pg, '#usr-msg'))
    ocupada = pg.eval_on_selector(f'#usr-f-ficha option[value="{FICHA_OCUPADA}"]', 'o => o.disabled && /ya vinculada/.test(o.textContent)')
    ok(ocupada, 'U4 la ficha ya vinculada a otro usuario aparece deshabilitada')
    pg.fill('#usr-f-ficha-buscar', 'adela'); espera(pg, 200)
    visibles = pg.eval_on_selector_all('#usr-f-ficha option', 'os => os.filter(o => !o.hidden && o.value).map(o => o.value)')
    ok(visibles == [FICHA_LIBRE], 'U4 la búsqueda filtra las fichas por nombre', str(visibles))
    pg.select_option('#usr-f-ficha', FICHA_LIBRE); pg.click('#usr-f-guardar'); pg.wait_for_selector('#usr-enlace', timeout=10000)
    ok(sql(f"select rol||'|'||personal_id from public.usuarios_tenant where user_id='{uid_de('coord.nuevo@demo.invalid')}'") == f'coordinador|{FICHA_LIBRE}', 'U4 Coordinador vinculado a ADELA')
    pg.click('#usr-enlace-cerrar'); espera(pg, 300)

    # ================= U5 · invitar Consulta =================
    print('== U5 · Consulta ==')
    pg.click('#usr-invitar'); espera(pg, 300)
    pg.fill('#usr-f-email', 'consulta.nueva@demo.invalid'); pg.select_option('#usr-f-rol', 'consulta')
    pg.click('#usr-f-guardar'); espera(pg, 400)
    ok('alcance' in texto(pg, '#usr-msg').lower() and not uid_de('consulta.nueva@demo.invalid'), 'U5 sin alcance no se envía', texto(pg, '#usr-msg'))
    pg.select_option('#usr-f-alcances .usr-alc-emp', E1)
    pg.click('#usr-f-alc-agregar'); espera(pg, 200)
    pg.select_option('#usr-f-alcances .usr-alc:nth-child(2) .usr-alc-pro', PR1)
    pg.click('#usr-f-guardar'); pg.wait_for_selector('#usr-enlace', timeout=10000)
    CONS = uid_de('consulta.nueva@demo.invalid')
    ok(sql(f"select string_agg(coalesce(empresa_id::text,'-')||'/'||coalesce(proyecto_id::text,'-'), ',' order by empresa_id nulls last) from public.usuario_alcances where user_id='{CONS}'") == f'{E1}/-,-/{PR1}',
       'U5 alcance guardado: una empresa y un proyecto (dos concesiones)')
    pg.click('#usr-enlace-cerrar'); espera(pg, 300)

    # ================= U6 · reglas de la base en pantalla =================
    print('== U6 · reglas ==')
    pg.click('#usr-invitar'); espera(pg, 300)
    pg.fill('#usr-f-email', 'AJENO@otra.invalid'); pg.click('#usr-f-guardar'); espera(pg, 1200)
    ok('otra cuenta' in texto(pg, '#usr-msg'), 'U6 correo de otra cuenta: rechazado con mensaje de la base', texto(pg, '#usr-msg'))
    pg.fill('#usr-f-email', 'nomina@demo.invalid'); pg.click('#usr-f-guardar'); espera(pg, 1200)
    ok('ya es usuario de esta cuenta' in texto(pg, '#usr-msg'), 'U6 correo repetido: rechazado', texto(pg, '#usr-msg'))
    ok(sql("select count(*) from auth.users where lower(email) in ('ajeno@otra.invalid','nomina@demo.invalid')") == '2', 'U6 los rechazos no crean usuarios de acceso')
    pg.click('#usr-f-cancelar'); espera(pg, 300)

    # ================= U7 · editar alcance + historial =================
    print('== U7 · editar ==')
    fila(pg, 'consulta.nueva@demo.invalid').query_selector('[data-usr-editar]').click(); espera(pg, 400)
    pg.click('#usr-f-alcances .usr-alc:nth-child(2) [data-usr-alc-quitar]'); espera(pg, 200)
    pg.fill('#usr-f-motivo', 'Solo verá la constructora'); pg.click('#usr-f-guardar'); espera(pg, 1500)
    ok(sql(f"select count(*) from public.usuario_alcances where user_id='{CONS}'") == '1' and 'guardados' in texto(pg, '#usr-msg'), 'U7 alcance reducido a la empresa')
    fila(pg, 'consulta.nueva@demo.invalid').query_selector('[data-usr-historial]').click(); pg.wait_for_selector('#usr-historial'); espera(pg, 400)
    h = texto(pg, '#usr-historial')
    ok('Cambio de acceso' in h and 'Alcance:' in h and 'TORRE' not in h.split('→')[-1] and 'Solo verá la constructora' in h and 'Ana Administradora' in h,
       'U7 historial: cambio con antes → después, motivo y autor; también la invitación', h.replace('\n', ' ')[:160])
    pg.screenshot(path=f'{OUT}/4-historial.png', full_page=True)
    pg.click('#usr-h-cerrar')

    # ================= U10 · reenviar / propio rol =================
    print('== U10 · reenviar y propio rol ==')
    fila(pg, 'laura.nueva@demo.invalid').query_selector('[data-usr-reenviar]').click(); pg.wait_for_selector('#usr-enlace', timeout=10000)
    ok('type=recovery' in pg.input_value('#usr-enlace-texto') and sql(f"select count(*) from public.usuarios_eventos where user_id='{LAURA}' and accion='reenviar'") == '1',
       'U10 reenviar: enlace nuevo y evento registrado')
    ok('bienvenida=1' in (llamadas_fn[-1] or ''), 'U10 reenviar una invitación pendiente marca el regreso con «bienvenida»', (llamadas_fn[-1] or '')[:160])
    pg.click('#usr-enlace-cerrar'); espera(pg, 200)
    fila(pg, 'admin@demo.invalid').query_selector('[data-usr-editar]').click(); espera(pg, 300)
    ok(pg.is_disabled('#usr-f-rol') and 'propio rol' in texto(pg, '#usr-form'), 'U10 el Administrador no puede cambiar su propio rol (campo bloqueado y aviso)')
    pg.click('#usr-f-cancelar')

    # ================= U11 · responsables de Incidencias =================
    print('== U11 · responsables ==')
    pg.click('nav.tabs button[data-tab="incidencias"]'); espera(pg); pg.click('[data-inc-vista="config"]'); espera(pg, 1200)
    opciones = pg.eval_on_selector_all('#inc-c-resp-nomina option', 'os => os.map(o => o.textContent)')
    ok(any('Laura Nueva' in o for o in opciones) and not any('consulta' in o.lower() for o in opciones), 'U11 la lista de responsables muestra Administradores y Nómina activos (no Consulta)', str(opciones))
    pg.select_option('#inc-c-resp-nomina', LAURA); pg.click('#inc-c-guardar-resp'); espera(pg, 1200)
    ok(sql(f"select responsable_nomina_user from public.inc_parametros where empresa_id='{E1}'") == LAURA and 'Laura Nueva' in texto(pg, '#inc-c-cuerpo'),
       'U11 el Administrador designa a otra persona como responsable de Nómina', texto(pg, '#inc-c-msg-resp'))
    pg.screenshot(path=f'{OUT}/5-responsables.png', full_page=True)

    # ================= U8 · desactivar =================
    print('== U8 · desactivar ==')
    sql(f"update auth.users set last_sign_in_at = now() where id = '{LAURA}'")   # Laura ya aceptó la invitación y entró
    ir_usuarios(pg)
    fila(pg, 'laura.nueva@demo.invalid').query_selector('[data-usr-desactivar]').click(); pg.wait_for_selector('#usr-confirmar'); espera(pg, 300)
    ok('responsable que firma' in texto(pg, '#usr-confirmar').lower(), 'U8 la confirmación avisa que es responsable que firma')
    pg.fill('#usr-c-motivo', 'Ya no labora en la empresa'); pg.screenshot(path=f'{OUT}/6-desactivar.png', full_page=True)
    pg.click('#usr-c-si'); espera(pg, 1500)
    ok(sql(f"select activo from public.usuarios_tenant where user_id='{LAURA}'") == 'f'
       and sql(f"select banned_until > now() from auth.users where id='{LAURA}'") == 't'
       and 'Desactivado' in fila(pg, 'laura.nueva@demo.invalid').inner_text(), 'U8 desactivado en la base, bloqueado en Auth y marcado en la lista')
    ok('Era responsable' in fila(pg, 'laura.nueva@demo.invalid').inner_text(), 'U8 la lista avisa que era responsable y que hay que designar a otra persona')
    ok(not pg.errores, 'U8 sin diálogos del navegador ni errores de JavaScript (Administrador)', str(pg.errores[:2]))
    ctx.close()
    # Sesión ya abierta: Auth sigue bloqueado (403 user_banned en /user), como en Supabase real.
    ctx, pg = abrir(b, LAURA)
    ok(pg.is_visible('#aviso-rol') and 'Acceso desactivado' in texto(pg, '#aviso-rol') and not pg.is_visible('nav.tabs button[data-tab="lista"]'),
       'U8 con la sesión abierta y Auth bloqueado, ve «Acceso desactivado» y ningún módulo', texto(pg, '#aviso-rol'))
    ok(texto(pg, '#usuario-rol') == 'Acceso desactivado', 'U8 el encabezado dice «Acceso desactivado»', texto(pg, '#usuario-rol'))
    pg.screenshot(path=f'{OUT}/7-acceso-desactivado.png', full_page=True); ctx.close()
    # Sin el bloqueo de Auth (defensa en profundidad), la base sola tampoco entrega datos.
    sql(f"update auth.users set banned_until = null where id='{LAURA}'")
    ctx, pg = abrir(b, LAURA)
    ok(pg.is_visible('#aviso-rol') and 'Acceso desactivado' in texto(pg, '#aviso-rol'), 'U8 sin bloqueo de Auth, el vínculo inactivo basta para mostrar «Acceso desactivado»', texto(pg, '#aviso-rol'))
    ok(json.loads(pg.evaluate("async () => JSON.stringify((await sb.from('personal').select('id')).data)")) == [], 'U8 la base no le entrega datos (0 personas)')
    ctx.close()
    sql(f"update auth.users set banned_until = now() + interval '100 years' where id='{LAURA}'")
    # Intento de iniciar sesión: mensaje en español, sin el texto técnico de Auth.
    ctx, pg = abrir(b, LAURA, con_sesion=False)
    pg.wait_for_selector('#login-email'); pg.fill('#login-email', 'laura.nueva@demo.invalid'); pg.fill('#login-password', 'x-prueba-x')
    pg.click('#btn-login'); pg.wait_for_selector('#toast-login', state='visible'); espera(pg, 300)
    ok('acceso a BeeHuman está desactivado' in texto(pg, '#toast-login') and 'banned' not in texto(pg, '#toast-login'),
       'U8 al intentar entrar, el mensaje dice que el acceso está desactivado (en español)', texto(pg, '#toast-login'))
    pg.screenshot(path=f'{OUT}/7b-login-desactivado.png', full_page=True); ctx.close()

    # ================= U9 · reactivar =================
    print('== U9 · reactivar ==')
    ctx, pg = abrir(b, U['admin']); ir_usuarios(pg)
    fila(pg, 'laura.nueva@demo.invalid').query_selector('[data-usr-reactivar]').click(); pg.wait_for_selector('#usr-confirmar')
    pg.click('#usr-c-si'); espera(pg, 1500)
    ok(sql(f"select activo from public.usuarios_tenant where user_id='{LAURA}'") == 't' and sql(f"select banned_until is null from auth.users where id='{LAURA}'") == 't',
       'U9 reactivado en la base y sin bloqueo en Auth')
    ok(not pg.errores, 'U9 sin errores de JavaScript', str(pg.errores[:2])); ctx.close()
    ctx, pg = abrir(b, LAURA)
    ok(pg.is_visible('nav.tabs button[data-tab="lista"]') and not pg.is_visible('#aviso-rol') and texto(pg, '#usuario-rol') == 'Nómina', 'U9 el usuario reactivado entra con su mismo rol')
    ctx.close()

    # ================= U15 · revocar invitación =================
    print('== U15 · revocar ==')
    ctx, pg = abrir(b, U['admin']); ir_usuarios(pg)
    PEND = uid_de('coord.nuevo@demo.invalid')
    fila(pg, 'coord.nuevo@demo.invalid').query_selector('[data-usr-revocar]').click(); pg.wait_for_selector('#usr-confirmar')
    ok('dejará de funcionar' in texto(pg, '#usr-confirmar'), 'U15 la confirmación explica que el enlace dejará de funcionar')
    pg.fill('#usr-c-motivo', 'Correo equivocado'); pg.click('#usr-c-si'); espera(pg, 1500)
    ok(sql(f"select count(*) from auth.users where id = '{PEND}'") == '0' and fila(pg, 'coord.nuevo@demo.invalid') is None
       and sql(f"select count(*) from public.usuarios_eventos where user_id = '{PEND}' and accion = 'revocar' and motivo = 'Correo equivocado'") == '1',
       'U15 revocada: el usuario de acceso se elimina (el enlace ya no sirve), sale de la lista y queda el evento')
    pg.click('#usr-revocadas-lista summary'); espera(pg, 200)
    ok('coord.nuevo@demo.invalid' in texto(pg, '#usr-revocadas') and 'Correo equivocado' in texto(pg, '#usr-revocadas'), 'U15 aparece en «Invitaciones revocadas» con motivo', texto(pg, '#usr-revocadas')[:120])
    pg.click('#usr-invitar'); espera(pg, 300); pg.fill('#usr-f-email', 'coord.nuevo@demo.invalid'); pg.select_option('#usr-f-rol', 'nomina')
    pg.click('#usr-f-guardar'); pg.wait_for_selector('#usr-enlace', timeout=10000)
    ok(uid_de('coord.nuevo@demo.invalid') not in ('', PEND), 'U15 el mismo correo puede invitarse de nuevo (usuario de acceso nuevo)')
    pg.screenshot(path=f'{OUT}/11-revocadas.png', full_page=True)
    ok(not pg.errores, 'U15 sin errores de JavaScript', str(pg.errores[:2])); ctx.close()

    # ================= U13 · enlace de invitación =================
    print('== U13 · enlace de invitación ==')
    tok = jwt(LAURA)
    ctx, pg = abrir(b, LAURA, hash_url=f'#access_token={tok}&expires_in=3600&refresh_token=x&token_type=bearer&type=invite', con_sesion=False)
    ok(pg.is_visible('#form-nueva-pass') and texto(pg, '#login-titulo') == 'Bienvenido a BeeHuman' and '#' not in pg.url,
       'U13 el enlace de invitación pide crear la contraseña (sin tokens en la barra)', texto(pg, '#login-titulo'))
    pg.screenshot(path=f'{OUT}/8-invitacion-contrasena.png', full_page=True)
    ok(not pg.errores, 'U13 sin errores de JavaScript', str(pg.errores[:2])); ctx.close()
    # Invitación reenviada: enlace de tipo recovery con la marca «?bienvenida=1».
    ctx, pg = abrir(b, LAURA, hash_url=f'?bienvenida=1#access_token={tok}&expires_in=3600&refresh_token=x&token_type=bearer&type=recovery', con_sesion=False)
    ok(pg.is_visible('#form-nueva-pass') and texto(pg, '#login-titulo') == 'Bienvenido a BeeHuman' and 'bienvenida' not in pg.url and '#' not in pg.url,
       'U13 la invitación reenviada también muestra «Bienvenido a BeeHuman» y limpia la dirección', texto(pg, '#login-titulo') + ' ' + pg.url[-40:])
    ctx.close()
    # Enlace de contraseña normal (sin marca): sigue diciendo «Nueva contraseña».
    ctx, pg = abrir(b, LAURA, hash_url=f'#access_token={tok}&expires_in=3600&refresh_token=x&token_type=bearer&type=recovery', con_sesion=False)
    ok(pg.is_visible('#form-nueva-pass') and texto(pg, '#login-titulo') != 'Bienvenido a BeeHuman',
       'U13 el enlace de contraseña normal no muestra la bienvenida', texto(pg, '#login-titulo'))
    ctx.close()

    # ================= U14 · celular =================
    print('== U14 · celular ==')
    ctx, pg = abrir(b, U['admin'], 390, 844); ir_usuarios(pg)
    tarjeta = pg.eval_on_selector('#usr-lista tbody tr', 'e => getComputedStyle(e).display')
    etiqueta = pg.eval_on_selector('#usr-lista tbody td[data-l="Rol"]', 'e => getComputedStyle(e, "::before").content')
    ok(tarjeta in ('block', 'grid') and 'Rol' in etiqueta and sin_desborde(pg), 'U14 lista en tarjetas con etiquetas, sin desplazamiento horizontal', f'{tarjeta} {etiqueta}')
    pg.screenshot(path=f'{OUT}/9-movil-lista.png', full_page=True)
    pg.click('#usr-invitar'); espera(pg, 300); pg.select_option('#usr-f-rol', 'consulta'); espera(pg, 200)
    ok(sin_desborde(pg) and pg.is_visible('#usr-f-alcances'), 'U14 formulario de invitación usable a 390 px')
    pg.fill('#usr-f-email', 'movil@demo.invalid'); pg.select_option('#usr-f-alcances .usr-alc-emp', E2)
    pg.click('#usr-f-guardar'); pg.wait_for_selector('#usr-enlace', timeout=10000); espera(pg, 300)
    ok(sin_desborde(pg) and pg.is_visible('#usr-enlace-copiar'), 'U14 enlace y botón «Copiar» visibles en celular')
    pg.screenshot(path=f'{OUT}/10-movil-enlace.png', full_page=True)
    ok(not pg.errores, 'U14 sin errores de JavaScript', str(pg.errores[:2])); ctx.close()

    # ================= U16 · formato de correo =================
    print('== U16 · formato de correo ==')
    MENSAJE = 'Escribe un correo válido, sin espacios ni acentos (por ejemplo nombre@empresa.com).'
    INVALIDOS = ['josé@demo.invalid', 'nombre@demo..invalid', 'nombre.@demo.invalid', 'nombre\u200b@demo.invalid', 'nombre@demo.invalid.']
    ctx, pg = abrir(b, U['admin']); ir_usuarios(pg)
    usuarios_antes = sql("select count(*) from auth.users")
    for correo in INVALIDOS:
        n = len(llamadas_fn); pg.evaluate("() => { const m = document.getElementById('usr-msg'); if (m) { m.textContent = ''; m.className = 'usr-msg'; } }")
        pg.click('#usr-invitar'); espera(pg, 300)
        pg.fill('#usr-f-email', correo); pg.fill('#usr-f-nombre', 'Correo Malo'); pg.select_option('#usr-f-rol', 'nomina')
        pg.click('#usr-f-guardar'); espera(pg, 700)
        ok(texto(pg, '#usr-msg') == MENSAJE and len(llamadas_fn) == n,
           f'U16 formulario: {correo!r} se rechaza con el aviso y sin llamar a la Edge Function', f'{texto(pg, "#usr-msg")[:50]} · llamadas {len(llamadas_fn) - n}')
        pg.keyboard.press('Escape'); espera(pg, 200)
        if pg.query_selector('#usr-f-cancelar'): pg.click('#usr-f-cancelar'); espera(pg, 200)
    # Sin el navegador: se llama directo a la Edge Function con la sesión del Administrador.
    for correo in INVALIDOS:
        r = pg.evaluate("""async (c) => { const { error } = await sb.functions.invoke('admin-usuarios', { body: { accion: 'invitar',
            datos: { email: c, nombre: 'Directo', rol: 'nomina' }, envio: 'enlace' } });
            if (!error) return { status: 200 }; let j = {}; try { j = await error.context.json(); } catch (e) {}
            return { status: error.context && error.context.status, j }; }""", correo)
        ok(r.get('status') == 400 and r.get('j', {}).get('error') == MENSAJE and r.get('j', {}).get('campo') == 'email',
           f'U16 Edge Function directa: {correo!r} → 400 con el mismo aviso', json.dumps(r, ensure_ascii=False)[:120])
    ok(sql("select count(*) from auth.users") == usuarios_antes and sql("select count(*) from auth.users where email like '%malo%' or email like '%directo%' or email ~ '[^\\x21-\\x7e]'") == '0',
       'U16 ningún correo inválido creó usuarios en Auth ni vínculos', usuarios_antes)
    pg.click('#usr-invitar'); espera(pg, 300)
    pg.fill('#usr-f-email', '  Paco.Valido@Demo.INVALID  '); pg.fill('#usr-f-nombre', 'Paco Válido'); pg.select_option('#usr-f-rol', 'nomina')
    pg.click('#usr-f-guardar'); pg.wait_for_selector('#usr-enlace', timeout=10000); espera(pg, 300)
    ok(sql("select count(*) from auth.users where email = 'paco.valido@demo.invalid'") == '1' and fila(pg, 'paco.valido@demo.invalid') is not None,
       'U16 correo válido con espacios y mayúsculas: se invita normalizado (paco.valido@demo.invalid)')
    ok(not pg.errores, 'U16 sin errores de JavaScript', str(pg.errores[:2])); ctx.close()
    b.close()
finally:
    srv.terminate()

f = sum(1 for r in res if not r[1])
print(f'\nRESUMEN|OK {len(res) - f}|FALLA {f}')
