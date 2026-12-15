"""Cierre B6 · Vacaciones · pruebas de PANTALLA contra la base LOCAL bhui (Postgres + PostgREST :3010) con todo
pendiente/ (B1–B4 y B6) y datos FICTICIOS (semilla de pantallas + ajustes de esta suite). Nada sale a la red.
Diseño v2 §6.2 y criterio de aceptación del plan v3.2:
  U1  Nómina: ficha › «10 Vacaciones»: antigüedad, disponible y tabla por periodo = base (vac_saldo).
  U2  Nómina: captura de saldo inicial con fecha de corte y motivo (validaciones en pantalla) y queda en el historial.
  U3  Coordinador: «Mi equipo» › «Vacaciones»: días propuestos sin descanso, desmarca un festivo, envía; sin anticipo ni «Autorizar».
  U4  Nómina: menú «Vacaciones» › Por autorizar → Autorizar → mensaje; el saldo baja.
  U5  Coordinador abre su hoja → la «V» precargada se ve como «V·», fija y con ayuda «De vacaciones autorizadas».
  U6  Historial de la ficha: quién solicitó y quién autorizó.
  U7  Rechazo con motivo obligatorio desde la vista; cancelación de una autorizada desde la ficha (retira la «V»).
  U8  Rebase: el coordinador ve el aviso; Nómina registra un anticipo con motivo.
  U9  Consulta: sin pestaña, sin apartado en la ficha. Coordinador: sin pestaña «Vacaciones».
  U10 Celular 390 px (Coordinador y Nómina): sin desplazamiento horizontal. Sin errores de JavaScript.
  U11 Interruptor VACACIONES_ACTIVO = false: nada de vacaciones en pantalla.
  U12 Ajustes de la revisión de Erik (14-dic): «Hasta» arranca en «Desde», los días aparecen solos (sin «Ver días»),
      número de pendientes junto a la pestaña, botón de saldo inicial resaltado, textos sin jerga.
Uso: python3 ui_vacaciones.py <index.html> <carpeta_capturas>"""
import sys, os, json, time, hmac, hashlib, base64, subprocess, re, shutil, datetime
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

HTML, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
SUPABASE_JS = os.environ.get('SUPABASE_JS', '/home/claude/herramientas_prueba_bh/env/v21/node_modules/@supabase/supabase-js/dist/umd/supabase.js')
REFS = sorted(set(re.findall(r"https://([a-z0-9]{20})\.supabase\.co", open(HTML, encoding='utf-8').read())))
HOSTS = tuple(f'{r}.supabase.co' for r in REFS)
SECRETO = b"beehuman-local-solo-pruebas-secreto-de-32-caracteres-o-mas"
T = '0a000000-0000-4000-8000-000000000001'; E1 = '0c000000-0000-4000-8000-000000000001'; SEM = '0e000000-0000-4000-8000-000000000007'
U = {'admin': '0b000000-0000-4000-8000-000000000001', 'nomina': '0b000000-0000-4000-8000-000000000002',
     'coord': '0b000000-0000-4000-8000-000000000003', 'consulta': '0b000000-0000-4000-8000-000000000004'}
P = {'ADELA': '0a100000-0000-4000-8000-000000000011', 'BENITO': '0a100000-0000-4000-8000-000000000012',
     'CESAR': '0a100000-0000-4000-8000-000000000013'}
b64 = lambda d: base64.urlsafe_b64encode(d).rstrip(b'=')
def jwt(sub):
    h = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    p = b64(json.dumps({"sub": sub, "role": "authenticated", "aud": "authenticated", "exp": int(time.time()) + 86400}).encode())
    return (h + b'.' + p + b'.' + b64(hmac.new(SECRETO, h + b'.' + p, hashlib.sha256).digest())).decode()
def sql(q, user=None, replica=False):
    pre = 'begin;\n' + ('set local session_replication_role = replica;\n' if replica else '')
    if user: pre += f"select set_config('request.jwt.claims', '{json.dumps({'sub': U[user], 'role': 'authenticated'})}', true);\nset local role authenticated;\n"
    r = subprocess.run(['psql', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-h', '/tmp', '-p', '55432', '-U', 'postgres', '-d', 'bhui'],
                       input=pre + q + ';\ncommit;', capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr)
    out = [l for l in r.stdout.splitlines() if l not in ('', 'SET')]
    return out[-1] if out else ''

res = []
def ok(c, n, d=''):
    res.append((n, bool(c), d)); print(('OK    ' if c else 'FALLA ') + n + (f'  [{d}]' if d else ''), flush=True)

# ---------------- Datos FICTICIOS de esta suite ----------------
HOY = datetime.date.fromisoformat(sql("select public.hoy_mx()"))
def lunes_desde(d):  # primer lunes a partir de d
    return d + datetime.timedelta(days=(7 - d.weekday()) % 7)
L1 = lunes_desde(HOY + datetime.timedelta(days=21))           # semana de vacaciones de ADELA
L2 = L1 + datetime.timedelta(days=14)                          # semana de BENITO (rechazo)
iso = lambda d: d.isoformat()
sql(f"""update public.relaciones_laborales set fecha_ingreso = '{iso(HOY.replace(year=HOY.year - 3))}', fecha_reconocimiento_antiguedad = null
         where personal_id in ('{P['ADELA']}', '{P['BENITO']}') and estado = 'vigente';
        update public.relaciones_laborales set fecha_ingreso = '{iso(HOY - datetime.timedelta(days=200))}', fecha_reconocimiento_antiguedad = null
         where personal_id = '{P['CESAR']}' and estado = 'vigente';
        update public.personal set dias_descanso = 'Sáb,Dom' where id in ('{P['ADELA']}', '{P['BENITO']}', '{P['CESAR']}')""", replica=True)
sql(f"""insert into public.relaciones_laborales (tenant_id, personal_id, empresa_id, fecha_ingreso, fecha_ingreso_origen, estado, fecha_baja, migrado, pendientes_migracion)
        values ('{T}', '{P['ADELA']}', '{E1}', '2015-02-01', 'captura', 'baja', '2017-03-31', false, '{{}}')""", replica=True)   # relación anterior (baja) de ADELA
REL = {k: sql(f"select id from public.relaciones_laborales where personal_id = '{v}' and estado = 'vigente' order by creado_en limit 1") for k, v in P.items()}
PER = sql(f"select public.inc_crear_periodo('{E1}','{SEM}','{iso(L1)}','{iso(L1 + datetime.timedelta(days=6))}')", 'nomina')
saldo = lambda k: json.loads(sql(f"select public.vac_saldo('{REL[k]}')::text", 'nomina'))

CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*',
        'access-control-expose-headers': 'content-range, content-profile, content-disposition'}
def ruta_para(quien):
    def manejar(route):
        req = route.request; u = urlparse(req.url)
        if 'cdn.jsdelivr.net' in req.url and 'supabase-js' in req.url:
            return route.fulfill(path=SUPABASE_JS, content_type='application/javascript')
        if u.netloc == 'fonts.googleapis.com': return route.fulfill(body='', content_type='text/css')
        if u.netloc in HOSTS:
            if req.method == 'OPTIONS': return route.fulfill(status=200, headers=CORS)
            if u.path.startswith('/auth/v1/user'):
                return route.fulfill(json={'id': U[quien], 'aud': 'authenticated', 'role': 'authenticated', 'email': quien + '@demo.invalid'}, headers=CORS)
            if u.path.startswith('/rest/v1/'):
                r = route.fetch(url='http://localhost:3010/' + u.path[len('/rest/v1/'):] + (('?' + u.query) if u.query else ''))
                h = dict(r.headers); h.update(CORS)
                return route.fulfill(status=r.status, headers=h, body=r.body())
            return route.fulfill(json={}, headers=CORS)
        if u.scheme in ('http', 'https'): return route.abort()
        return route.continue_()
    return manejar

def abrir(b, quien, html=HTML, ancho=1440, alto=950):
    ctx = b.new_context(viewport={'width': ancho, 'height': alto}, device_scale_factor=1 if ancho > 800 else 2)
    sesion = {'access_token': jwt(U[quien]), 'token_type': 'bearer', 'expires_in': 86400, 'expires_at': int(time.time()) + 86400,
              'refresh_token': 'x', 'user': {'id': U[quien], 'aud': 'authenticated', 'role': 'authenticated'}}
    for ref in REFS: ctx.add_init_script(f"localStorage.setItem('sb-{ref}-auth-token', {json.dumps(json.dumps(sesion))});")
    ctx.route('**/*', ruta_para(quien))
    pg = ctx.new_page(); pg.errores = []
    pg.on('pageerror', lambda e: pg.errores.append(str(e)))
    pg.on('dialog', lambda d: d.dismiss())
    pg.goto('file://' + os.path.abspath(html))
    pg.wait_for_selector('#app-content', state='visible', timeout=20000); pg.wait_for_timeout(1800)
    return ctx, pg
def espera(pg, ms=900): pg.wait_for_timeout(ms)
def texto(pg, sel):
    el = pg.query_selector(sel); return el.inner_text().strip() if el else ''
def visible(pg, sel):
    return pg.evaluate("s => { const e = document.querySelector(s); return !!e && e.offsetParent !== null && getComputedStyle(e).display !== 'none'; }", sel)
def sin_desborde(pg):
    return pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1")
def ficha_vacaciones(pg, pid):
    pg.evaluate(f"abrirDetalle('{pid}', 'vacaciones')"); pg.wait_for_selector('#vacf', timeout=15000); espera(pg, 700)
def poner_fecha(pg, sel, d):
    pg.fill(sel, d.strftime('%d/%m/%Y')); pg.dispatch_event(sel, 'change')

with sync_playwright() as p:
    b = p.chromium.launch()
    # ======================= U1–U2 · Nómina en la ficha =======================
    ctx, pg = abrir(b, 'nomina')
    ok(visible(pg, 'nav.tabs button[data-tab="vacaciones"]'), 'U9 Nómina ve la pestaña «Vacaciones»')
    ficha_vacaciones(pg, P['ADELA'])
    s = saldo('ADELA')
    disp = texto(pg, '#vacf [data-vac-cifra="disponible"]')
    filas = pg.evaluate("() => [...document.querySelectorAll('#vacf > .vac-rel .vac-tabla tbody tr')].map(tr => [...tr.cells].map(c => c.textContent.trim()))")
    ok(disp == str(s['disponible']) == '42', 'U1 Disponible en la ficha = base (3 años: 12 + 14 + 16 = 42)', disp)
    ok(len(filas) == 4 and [f[1] for f in filas[:3]] == ['1', '2', '3'] and [f[3] for f in filas[:3]] == ['12', '14', '16'] and filas[3][-1] == '42',
       'U1 Tabla por periodo: años 1–3 con 12, 14 y 16 días y total', str(filas))
    ok('Antigüedad desde' in texto(pg, '#vacf .vac-sub') and 'próximo aniversario' in texto(pg, '#vacf .vac-sub'), 'U1 Antigüedad y próximo aniversario', texto(pg, '#vacf .vac-sub')[:120])
    ok('(sumará 18 días)' in texto(pg, '#vacf .vac-sub') and '(+' not in texto(pg, '#vacf .vac-sub'), 'U1 Texto del próximo aniversario: «sumará 18 días»', texto(pg, '#vacf .vac-sub')[-60:])
    ok(pg.evaluate("() => { const b = document.querySelector('#vacf [data-vac-si]'); return !!b && b.classList.contains('vac-acento'); }"), 'U12 «Capturar saldo inicial» resaltado (amarillo)')
    ok(pg.evaluate("() => { const d = document.querySelector('#vacf details.vac-ant'); return !!d && !d.open && !d.querySelector('[data-vac-si]') && document.querySelectorAll('#vacf [data-vac-si]').length === 1; }"),
       'U12 La relación anterior (baja) va plegada y sin «Capturar saldo inicial»; solo la vigente lo permite')
    ok('42 días de vacaciones disponibles' in texto(pg, '#vacf .vac-resumen'), 'U12 Resumen en lenguaje claro', texto(pg, '#vacf .vac-resumen'))
    pg.screenshot(path=f'{OUT}/u01_ficha_vacaciones.png', full_page=True)
    # U2 saldo inicial de CESAR (200 días de antigüedad: 0 por LFT)
    ficha_vacaciones(pg, P['CESAR'])
    ok(texto(pg, '#vacf [data-vac-cifra="disponible"]') == '0', 'U2 CESAR (7 meses) sin derechos: 0')
    pg.click(f'[data-vac-si="{REL["CESAR"]}"]'); espera(pg, 300)
    poner_fecha(pg, '#vac-si-fecha', HOY - datetime.timedelta(days=30)); pg.fill('#vac-si-dias', '6')
    pg.click('#vac-si-ok'); espera(pg, 400)
    ok('motivo' in texto(pg, '#vac-si-msg').lower(), 'U2 Sin motivo la pantalla lo pide', texto(pg, '#vac-si-msg'))
    pg.fill('#vac-si-motivo', 'Días pendientes del sistema anterior'); pg.click('#vac-si-ok'); espera(pg, 1500)
    ok(texto(pg, '#vacf [data-vac-cifra="disponible"]') == '6' and 'Saldo inicial guardado' in texto(pg, '#vacf-msg'), 'U2 Saldo inicial guardado: disponible 6', texto(pg, '#vacf-msg'))
    hh = pg.evaluate("document.querySelector('#vacf .vac-hist').textContent")
    ok('Saldo inicial' in hh and 'nomina@demo.invalid' in hh, 'U2 El historial registra el saldo inicial y quién', hh[:160])
    ok(sql(f"select count(*) from public.vac_eventos where relacion_laboral_id = '{REL['CESAR']}' and accion = 'saldo_inicial' and actor_id = '{U['nomina']}'") == '1', 'U2 Evento saldo_inicial en la base con actor')
    ok(not pg.errores, 'U1–U2 Nómina sin errores de JavaScript', str(pg.errores[:2]))
    ctx.close()

    # ======================= U3 · Coordinador solicita desde «Mi equipo» =======================
    ctx, pg = abrir(b, 'coord')
    ok(not visible(pg, 'nav.tabs button[data-tab="vacaciones"]'), 'U9 El Coordinador no tiene pestaña «Vacaciones»')
    pg.click('nav.tabs button[data-tab="equipo"]'); espera(pg, 1200)
    pg.click(f'[data-vac-persona="{P["ADELA"]}"]'); pg.wait_for_selector('#vac-equipo-caja .vac-cifras', timeout=15000); espera(pg, 400)
    ok('42' in texto(pg, '#vac-equipo-caja .vac-cifras'), 'U3 El coordinador ve el disponible de su colaboradora (42)')
    ok(not pg.query_selector('#vac-equipo-caja .vac-tabla') and not pg.query_selector('[data-vac-si]'), 'U3 Sin tabla de saldo inicial ni captura para el coordinador')
    pg.click('#vac-eq-solicitar'); espera(pg, 300)
    ok(not pg.query_selector('#vac-s-proponer'), 'U12 Sin botón «Ver días»')
    poner_fecha(pg, '#vac-s-ini', L1); espera(pg, 300)
    ok(pg.evaluate("document.getElementById('vac-s-fin').value") == iso(L1), 'U12 «Hasta» arranca en la fecha de «Desde»', pg.evaluate("document.getElementById('vac-s-fin').value"))
    poner_fecha(pg, '#vac-s-fin', L1 + datetime.timedelta(days=6))
    pg.wait_for_selector('#vac-s-dias .vac-dia', timeout=10000); espera(pg, 900)
    marcados = pg.evaluate("() => [...document.querySelectorAll('#vac-s-dias input')].filter(i => i.checked).map(i => i.value)")
    ok(len(marcados) == 5 and pg.evaluate("() => document.querySelectorAll('#vac-s-dias input').length") == 7, 'U3 Propone 5 laborables de 7 días (sin sábado ni domingo)', str(marcados))
    ok(not pg.query_selector('#vac-s-ant'), 'U3 El coordinador no tiene opción de anticipo')
    ok(not pg.query_selector('#vac-s-rel'), 'U12 La relación de baja no se ofrece para solicitar (sin selector de empresa)')
    festivo = iso(L1 + datetime.timedelta(days=2))
    pg.uncheck(f'#vac-s-dias input[value="{festivo}"]'); pg.fill('#vac-s-nota', 'Viaje familiar')
    pg.screenshot(path=f'{OUT}/u03_coord_solicitar.png', full_page=True)
    pg.click('#vac-s-enviar'); espera(pg, 1800)
    sid = sql(f"select id from public.vac_solicitudes where personal_id = '{P['ADELA']}' order by solicitada_en desc limit 1")
    ok(sql(f"select estado || ' ' || dias || ' ' || solicitada_por from public.vac_solicitudes where id = '{sid}'") == f"solicitada 4 {U['coord']}"
       and sql(f"select count(*) from public.vac_solicitud_dias where solicitud_id = '{sid}' and fecha = '{festivo}'") == '0',
       'U3 Solicitud creada: 4 días (festivo desmarcado), por el coordinador')
    ok('Por autorizar' in texto(pg, f'[data-vac-sol="{sid}"]') and not pg.query_selector(f'[data-vac-sol="{sid}"] [data-vac-acc="autorizar"]')
       and pg.query_selector(f'[data-vac-sol="{sid}"] [data-vac-acc="cancelar"]'), 'U3 La ve «Por autorizar», sin «Autorizar» y con «Retirar»')
    # U8: rebase → aviso para el coordinador
    pg.click('#vac-eq-solicitar'); espera(pg, 300)
    poner_fecha(pg, '#vac-s-ini', L2 + datetime.timedelta(days=21)); poner_fecha(pg, '#vac-s-fin', L2 + datetime.timedelta(days=21 + 62))
    pg.wait_for_selector('#vac-s-dias .vac-dia', timeout=10000); espera(pg, 900)
    ok('le faltan' in texto(pg, '#vac-s-cuenta') and 'solo Nómina puede autorizar' in texto(pg, '#vac-s-msg'), 'U8 El coordinador ve que rebasa el disponible y que el anticipo es con Nómina', texto(pg, '#vac-s-msg'))
    pg.click('#vac-s-enviar'); espera(pg, 1200)
    ok('rebasa el disponible' in texto(pg, '#vac-s-msg') and sql(f"select count(*) from public.vac_solicitudes where personal_id = '{P['ADELA']}'") == '1',
       'U8 La base rechaza la solicitud que rebasa (no se crea)', texto(pg, '#vac-s-msg')[:120])
    ok(not pg.errores, 'U3 Coordinador sin errores de JavaScript', str(pg.errores[:2]))
    ctx.close()

    # ======================= U4 · Nómina autoriza desde la vista =======================
    ctx, pg = abrir(b, 'nomina')
    espera(pg, 1500)
    ok(texto(pg, 'nav.tabs button[data-tab="vacaciones"] .vac-badge') == '1', 'U12 La pestaña «Vacaciones» muestra 1 por autorizar', texto(pg, 'nav.tabs button[data-tab="vacaciones"] .vac-badge'))
    pg.evaluate("cambiarPestana('vacaciones')"); pg.wait_for_selector('#vac-lista', timeout=15000); espera(pg, 600)
    ok(pg.query_selector(f'#vac-lista [data-vac-sol="{sid}"]') is not None and 'ADELA' in texto(pg, f'[data-vac-sol="{sid}"]'), 'U4 «Por autorizar» muestra la solicitud con la persona')
    pg.screenshot(path=f'{OUT}/u04_por_autorizar.png', full_page=True)
    pg.click(f'[data-vac-sol="{sid}"] [data-vac-acc="autorizar"]'); espera(pg, 2000)
    m = texto(pg, '#vac-msg')
    ok('quedaron autorizadas' in m and 'hoja de asistencia' in m and 'vacaciones (V)' in m, 'U4 Mensaje claro: autorizadas y se marcarán como vacaciones (V) en la hoja de asistencia', m[:220])
    espera(pg, 600)
    ok(not visible(pg, 'nav.tabs button[data-tab="vacaciones"] .vac-badge'), 'U12 Tras autorizar, la pestaña ya no muestra pendientes')
    ok(sql(f"select estado || ' ' || autorizada_por from public.vac_solicitudes where id = '{sid}'") == f"autorizada {U['nomina']}" and saldo('ADELA')['disponible'] == 38,
       'Aceptación: Nómina autoriza y el saldo baja (42 → 38)')
    pg.click('[data-vac-vista="proximas"]'); espera(pg, 300)
    ok(pg.query_selector(f'#vac-lista [data-vac-sol="{sid}"]') is not None and 'Se descuentan' in texto(pg, f'[data-vac-sol="{sid}"]'), 'U4 «Próximas» la muestra con el periodo de origen', texto(pg, f'[data-vac-sol="{sid}"]')[:160])
    # U7 rechazo de una solicitud de BENITO hecha por Nómina en la ficha
    ficha_vacaciones(pg, P['BENITO']); pg.click('#vacf-solicitar'); espera(pg, 300)
    poner_fecha(pg, '#vac-s-ini', L2); poner_fecha(pg, '#vac-s-fin', L2 + datetime.timedelta(days=1))
    pg.wait_for_selector('#vac-s-dias .vac-dia', timeout=10000); espera(pg, 900); pg.click('#vac-s-enviar'); espera(pg, 1500)
    sb = sql(f"select id from public.vac_solicitudes where personal_id = '{P['BENITO']}' order by solicitada_en desc limit 1")
    pg.keyboard.press('Escape'); pg.evaluate("document.getElementById('modal-overlay').style.display='none'")
    pg.evaluate("cambiarPestana('vacaciones')"); pg.wait_for_selector('#vac-lista', timeout=15000); espera(pg, 600)
    pg.click('[data-vac-vista="por_autorizar"]'); pg.wait_for_selector(f'#vac-lista [data-vac-sol="{sb}"]', timeout=15000)
    pg.click(f'[data-vac-sol="{sb}"] [data-vac-acc="rechazar"]'); espera(pg, 300)
    pg.click(f'[data-vac-form="{sb}"] [data-ok]'); espera(pg, 400)
    ok('motivo' in texto(pg, f'[data-vac-msg="{sb}"]').lower(), 'U7 Rechazar sin motivo: la pantalla lo pide')
    pg.fill(f'[data-vac-form="{sb}"] textarea', 'Cierre de obra esa semana'); pg.click(f'[data-vac-form="{sb}"] [data-ok]'); espera(pg, 1500)
    ok(sql(f"select estado || ' ' || motivo_rechazo from public.vac_solicitudes where id = '{sb}'") == 'rechazada Cierre de obra esa semana', 'U7 Rechazada con motivo')
    pg.click('[data-vac-vista="historial"]'); espera(pg, 300)
    ok('Rechazada' in texto(pg, f'[data-vac-sol="{sb}"]') and 'Cierre de obra' in texto(pg, f'[data-vac-sol="{sb}"]'), 'U7 El historial de la vista muestra el rechazo y su motivo')
    # U8 anticipo por Nómina (CESAR: disponible 6, pide 8)
    ficha_vacaciones(pg, P['CESAR']); pg.click('#vacf-solicitar'); espera(pg, 300)
    poner_fecha(pg, '#vac-s-ini', L2); poner_fecha(pg, '#vac-s-fin', L2 + datetime.timedelta(days=11))
    pg.wait_for_selector('#vac-s-dias .vac-dia', timeout=10000); espera(pg, 900)
    ok(visible(pg, '#vac-s-ant'), 'U8 Nómina ve la opción de anticipo cuando rebasa')
    pg.check('#vac-s-ant-ok'); pg.fill('#vac-s-ant-mot', 'Autorizado por dirección'); pg.click('#vac-s-enviar'); espera(pg, 1500)
    sc = sql(f"select id from public.vac_solicitudes where personal_id = '{P['CESAR']}' order by solicitada_en desc limit 1")
    ok(sql(f"select anticipo || ' ' || dias_anticipo from public.vac_solicitudes where id = '{sc}'") == 'true 4', 'U8 Solicitud con anticipo de 4 días (10 laborables, disponible 6) y motivo')
    pg.click(f'[data-vac-sol="{sc}"] [data-vac-acc="autorizar"]'); espera(pg, 1500)
    ok(pg.query_selector(f'[data-vac-form="{sc}"] textarea') is not None and 'anticipo' in texto(pg, f'[data-vac-form="{sc}"]'), 'U8 Al autorizar pide confirmar el anticipo')
    pg.click(f'[data-vac-form="{sc}"] [data-ok]'); espera(pg, 2000)
    ok(texto(pg, '#vacf [data-vac-cifra="disponible"]') == '-4' and 'Tiene un anticipo de 4 días' in texto(pg, '#vacf'), 'U8 Autorizado con anticipo: disponible −4 y aviso', texto(pg, '#vacf [data-vac-cifra="disponible"]'))
    tc = pg.evaluate("document.getElementById('vacf').textContent")
    ok('a cuenta del año 1' in tc and 'a cuenta del 1' not in tc, 'U8 Fila de anticipo: «a cuenta del año 1»')
    pg.evaluate("document.querySelectorAll('#vacf details').forEach(d => d.open = true)")
    pg.screenshot(path=f'{OUT}/u08_anticipo.png', full_page=True)
    ok(not pg.errores, 'U4–U8 Nómina sin errores de JavaScript', str(pg.errores[:2]))
    ctx.close()

    # ======================= U5 · Coordinador abre su hoja: «V» precargada =======================
    ctx, pg = abrir(b, 'coord')
    pg.click('nav.tabs button[data-tab="incidencias"]'); espera(pg, 1200)
    pg.click(f'[data-inc-abrir="{PER}"]'); espera(pg, 2000)
    celdas = pg.evaluate("() => [...document.querySelectorAll('td.inc-vac')].map(td => td.innerText.trim() + '|' + td.title)")
    ok(len(celdas) == 4 and all(c == 'V·|De vacaciones autorizadas' for c in celdas), 'U5 La hoja muestra 4 «V·» con ayuda «De vacaciones autorizadas»', str(celdas))
    ok(pg.evaluate("() => [...document.querySelectorAll('td.inc-vac')].every(td => !td.querySelector('select'))"), 'U5 La «V» de vacaciones no se puede cambiar (sin selector)')
    ok(sql(f"select count(*) from public.inc_celdas where vac_solicitud_id = '{sid}' and origen = 'vacaciones'") == '4', 'U5 En la base: 4 celdas «V» de origen vacaciones')
    pg.screenshot(path=f'{OUT}/u05_hoja_v.png', full_page=True)
    ok(not pg.errores, 'U5 Coordinador sin errores de JavaScript', str(pg.errores[:2]))
    ctx.close()

    # ======================= U6–U7 · Historial y cancelación desde la ficha =======================
    ctx, pg = abrir(b, 'admin')
    ficha_vacaciones(pg, P['ADELA'])
    h = pg.evaluate("document.querySelector('#vacf .vac-hist').textContent")
    ok('Solicitud' in h and 'coordinador@demo.invalid' in h and 'Autorización' in h and 'nomina@demo.invalid' in h and 'al abrir la hoja de asistencia' in h,
       'U6 Historial: solicitó el coordinador, autorizó Nómina, marcada como vacaciones al abrir la hoja', h[:300])
    pg.click(f'[data-vac-sol="{sid}"] [data-vac-acc="cancelar"]'); espera(pg, 300)
    pg.click(f'[data-vac-form="{sid}"] [data-ok]'); espera(pg, 300)
    ok('motivo' in texto(pg, f'[data-vac-msg="{sid}"]').lower(), 'U7 Cancelar autorizada sin motivo: la pantalla lo pide')
    pg.fill(f'[data-vac-form="{sid}"] textarea', 'Se reprograma'); pg.click(f'[data-vac-form="{sid}"] [data-ok]'); espera(pg, 1800)
    ok(texto(pg, '#vacf [data-vac-cifra="disponible"]') == '42' and sql(f"select count(*) from public.inc_celdas where vac_solicitud_id = '{sid}'") == '0',
       'U7 Cancelada: restituye (42) y retira la «V» de la hoja abierta')
    ok(not pg.errores, 'U6–U7 Administrador sin errores de JavaScript', str(pg.errores[:2]))
    ctx.close()

    # ======================= U9 · Consulta =======================
    ctx, pg = abrir(b, 'consulta')
    ok(not visible(pg, 'nav.tabs button[data-tab="vacaciones"]'), 'U9 Consulta no ve la pestaña «Vacaciones»')
    pg.evaluate(f"abrirDetalle('{P['ADELA']}')"); espera(pg, 1500)
    ok(pg.evaluate("() => getComputedStyle(document.querySelector('[data-detail-tab=\"vacaciones\"]')).display") == 'none' and not texto(pg, '#vacf-raiz'), 'U9 Consulta no ve el apartado «Vacaciones» en la ficha ni carga datos')
    pg.evaluate("cambiarPestana('vacaciones')"); espera(pg, 400)
    ok(not visible(pg, '#panel-vacaciones'), 'U9 Consulta no puede entrar a la vista aunque lo intente')
    ok(not pg.errores, 'U9 Consulta sin errores de JavaScript', str(pg.errores[:2]))
    ctx.close()

    # ======================= U10 · Celular 390 px =======================
    ctx, pg = abrir(b, 'coord', ancho=390, alto=844)
    pg.evaluate("cambiarPestana('equipo')"); espera(pg, 1200)
    pg.click(f'[data-vac-persona="{P["ADELA"]}"]'); pg.wait_for_selector('#vac-equipo-caja .vac-cifras', timeout=15000); espera(pg, 300)
    pg.click('#vac-eq-solicitar'); espera(pg, 300)
    poner_fecha(pg, '#vac-s-ini', L1); poner_fecha(pg, '#vac-s-fin', L1 + datetime.timedelta(days=13))
    pg.wait_for_selector('#vac-s-dias .vac-dia', timeout=10000); espera(pg, 900)
    pg.evaluate("document.getElementById('vac-equipo-caja').scrollIntoView()")
    ok(pg.evaluate("() => { const c = document.getElementById('vac-equipo-caja').getBoundingClientRect(); return c.right <= window.innerWidth + 1; }"),
       'U10 Celular (coordinador): el panel de vacaciones y el selector de días caben a 390 px')
    tam = pg.evaluate("() => Math.min(...[...document.querySelectorAll('#vac-s-dias .vac-dia')].map(e => e.getBoundingClientRect().height))")
    ok(tam >= 34, 'U10 Celular: días táctiles (≥ 34 px de alto)', str(tam))
    pg.screenshot(path=f'{OUT}/u10_movil_coord.png', full_page=True)
    ok(not pg.errores, 'U10 Celular coordinador sin errores de JavaScript', str(pg.errores[:2]))
    ctx.close()
    ctx, pg = abrir(b, 'nomina', ancho=390, alto=844)
    pg.evaluate("cambiarPestana('vacaciones')"); pg.wait_for_selector('#vac-lista', timeout=15000); espera(pg, 500)
    pg.click('[data-vac-vista="historial"]'); espera(pg, 300)
    ok(sin_desborde(pg), 'U10 Celular (Nómina): la vista «Vacaciones» sin desplazamiento horizontal')
    pg.screenshot(path=f'{OUT}/u10_movil_vista.png', full_page=True)
    ficha_vacaciones(pg, P['CESAR'])
    ok(pg.evaluate("() => { const r = document.getElementById('vacf').getBoundingClientRect(); return r.right <= window.innerWidth + 1; }"), 'U10 Celular (Nómina): la ficha › Vacaciones cabe (la tabla se desplaza dentro de su marco)')
    pg.screenshot(path=f'{OUT}/u10_movil_ficha.png', full_page=True)
    ok(not pg.errores, 'U10 Celular Nómina sin errores de JavaScript', str(pg.errores[:2]))
    ctx.close()

    # ======================= U11 · Interruptor apagado =======================
    apagado = os.path.join(OUT, 'index_vacaciones_apagado.html')
    t = open(HTML, encoding='utf-8').read().replace('const VACACIONES_ACTIVO = true;', 'const VACACIONES_ACTIVO = false;')
    open(apagado, 'w', encoding='utf-8').write(t)
    for f in os.listdir(os.path.dirname(os.path.abspath(HTML))):
        if f.endswith('.js'): shutil.copy(os.path.join(os.path.dirname(os.path.abspath(HTML)), f), OUT)
    ctx, pg = abrir(b, 'nomina', html=apagado)
    ok(not visible(pg, 'nav.tabs button[data-tab="vacaciones"]') and not pg.evaluate("() => !!window.BH_vacaciones"), 'U11 Interruptor apagado (Nómina): sin pestaña ni módulo')
    pg.evaluate(f"abrirDetalle('{P['ADELA']}')"); espera(pg, 1200)
    ok(pg.evaluate("() => getComputedStyle(document.querySelector('[data-detail-tab=\"vacaciones\"]')).display") == 'none', 'U11 Interruptor apagado: sin apartado en la ficha')
    ok(not pg.errores, 'U11 Sin errores de JavaScript con el interruptor apagado', str(pg.errores[:2]))
    ctx.close()
    ctx, pg = abrir(b, 'coord', html=apagado)
    pg.click('nav.tabs button[data-tab="equipo"]'); espera(pg, 1200)
    ok(not pg.query_selector('[data-vac-persona]'), 'U11 Interruptor apagado (Coordinador): «Mi equipo» sin columna de vacaciones')
    ctx.close()
    b.close()

print(f"RESUMEN UI B6: {sum(1 for r in res if r[1])} OK / {sum(1 for r in res if not r[1])} FALLA")
