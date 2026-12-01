"""B2 · Fecha efectiva y trazabilidad de movimientos (1-dic-2026) · Pruebas en pantalla contra la base LOCAL
(Postgres + PostgREST en :3010) con datos FICTICIOS.
  E1  Cambiar el puesto en la ficha pide la fecha efectiva (ventana en la página, con el cambio legible y hoy por omisión).
  E2  Fecha futura: la ventana avisa y no guarda nada.
  E3  Cancelar: no se guarda ningún cambio y la ficha lo dice.
  E4  Fecha pasada + motivo: ficha, movimiento (fecha, motivo, autor) y evento de Historia laboral con esa fecha.
  E5  Coordinador: la fecha queda fija en hoy y lo explica; se guarda con hoy y crea la asignación de Incidencias.
  E6  Cambio mixto (contacto + proyecto): la ventana solo lista lo que lleva fecha; los dos se guardan.
  E7  La base rechaza una fecha anterior al ingreso: la ficha muestra el motivo y no guarda nada.
  E8  Línea de tiempo en «Movimientos»: fecha efectiva, nombres legibles (no identificadores), autor y motivo, en orden.
  E9  Selector de proyecto de la lista Personal: pide la fecha; Cancelar regresa el valor; Guardar lo registra.
  E10 El CSV incluye fecha efectiva, motivo y autor.
  E11 Celular (390 px): ventana y línea de tiempo sin desplazamiento horizontal.
  E12 Sin diálogos del navegador ni errores de JavaScript.
Uso: python3 ui_fecha_efectiva.py <index.html> <carpeta_capturas>"""
import sys, os, json, time, hmac, hashlib, base64, subprocess, datetime
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

HTML, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
V21 = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'v21')
REF = 'sflvpgkmtaxzogpgetxn'
SECRETO = b"beehuman-local-solo-pruebas-secreto-de-32-caracteres-o-mas"
T = '0a000000-0000-4000-8000-000000000001'
U = {'admin': '0b000000-0000-4000-8000-000000000001', 'nomina': '0b000000-0000-4000-8000-000000000002'}
ADELA = '0a100000-0000-4000-8000-000000000011'; BENITO = '0a100000-0000-4000-8000-000000000012'
CESAR = '0a100000-0000-4000-8000-000000000013'
JOSE = '0a100000-0000-4000-8000-000000000001'; EDER = '0a100000-0000-4000-8000-000000000002'
PR_JARDINES = '0e100000-0000-4000-8000-000000000001'; PR_TORRE = '0e100000-0000-4000-8000-000000000002'
PU_AUX = '0e300000-0000-4000-8000-000000000001'; PU_SUP = '0e300000-0000-4000-8000-000000000002'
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

HOY = sql("select public.hoy_mx()")
d_hoy = datetime.date.fromisoformat(HOY)
PASADA = (d_hoy - datetime.timedelta(days=10)).isoformat(); FUTURA = (d_hoy + datetime.timedelta(days=1)).isoformat()
mx = lambda iso: f'{iso[8:10]}/{iso[5:7]}/{iso[0:4]}'
# ---------------- preparación (datos ficticios) ----------------
sql(f"""
insert into public.puestos (id, tenant_id, nombre) values ('{PU_AUX}','{T}','AUXILIAR DE OBRA'), ('{PU_SUP}','{T}','SUPERVISOR DE OBRA');
update public.personal set puesto_id = '{PU_AUX}' where id = '{ADELA}';
update public.relaciones_laborales set fecha_ingreso = date '{HOY}' - 120 where personal_id in ('{ADELA}','{BENITO}','{CESAR}')""", replica=True)

CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*',
        'access-control-expose-headers': 'content-range, content-profile'}
def ruta_para(quien):
    def manejar(route):
        req = route.request; u = urlparse(req.url)
        if 'cdn.jsdelivr.net' in req.url and 'supabase-js' in req.url:
            return route.fulfill(path=f'{V21}/node_modules/@supabase/supabase-js/dist/umd/supabase.js', content_type='application/javascript')
        if u.netloc == 'fonts.googleapis.com': return route.fulfill(body='', content_type='text/css')
        if u.netloc == f'{REF}.supabase.co':
            if req.method == 'OPTIONS': return route.fulfill(status=200, headers=CORS)
            if u.path.startswith('/auth/v1/user'):
                return route.fulfill(json={'id': U[quien], 'aud': 'authenticated', 'role': 'authenticated', 'email': quien + '@demo.invalid'}, headers=CORS)
            if u.path.startswith('/rest/v1/'):
                destino = 'http://localhost:3010/' + u.path[len('/rest/v1/'):] + (('?' + u.query) if u.query else '')
                r = route.fetch(url=destino)
                h = dict(r.headers); h.update(CORS)
                return route.fulfill(status=r.status, headers=h, body=r.body())
            return route.fulfill(json={}, headers=CORS)
        if u.scheme in ('http', 'https'): return route.abort()
        return route.continue_()
    return manejar

def abrir(b, quien, ancho=1440, alto=950):
    ctx = b.new_context(viewport={'width': ancho, 'height': alto}, device_scale_factor=1 if ancho > 800 else 2, accept_downloads=True)
    sesion = {'access_token': jwt(U[quien]), 'token_type': 'bearer', 'expires_in': 86400, 'expires_at': int(time.time()) + 86400,
              'refresh_token': 'x', 'user': {'id': U[quien], 'aud': 'authenticated', 'role': 'authenticated'}}
    ctx.add_init_script(f"localStorage.setItem('sb-{REF}-auth-token', {json.dumps(json.dumps(sesion))});")
    ctx.route('**/*', ruta_para(quien))
    pg = ctx.new_page(); pg.errores = []
    pg.on('pageerror', lambda e: pg.errores.append(str(e)))
    pg.on('dialog', lambda d: (pg.errores.append('DIÁLOGO: ' + d.message), d.dismiss()))
    pg.goto('file://' + os.path.abspath(HTML))
    pg.wait_for_selector('#app-content', state='visible', timeout=20000); pg.wait_for_timeout(1500)
    return ctx, pg
def espera(pg, ms=900): pg.wait_for_timeout(ms)
def texto(pg, sel):
    el = pg.query_selector(sel); return el.inner_text().strip() if el else ''
def ficha(pg, pid, seccion='organizacion'):
    pg.evaluate(f"abrirDetalle('{pid}', '{seccion}')"); espera(pg, 1500)
def guardar(pg):
    pg.click('#btn-guardar-detalle'); espera(pg, 700)
def poner_fecha(pg, iso):
    pg.fill('#mv-f', mx(iso))
def toast(pg): return texto(pg, '#toast-detalle')
def sin_desborde(pg): return pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1")

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx, pg = abrir(b, 'nomina')

    # ---------------- E1–E4: puesto en la ficha ----------------
    print('== E1-E4 · puesto ==')
    ficha(pg, ADELA)
    pg.select_option('#d-cat-puestos', PU_SUP); guardar(pg)
    ok(pg.is_visible('#mv-fecha') and 'Puesto: AUXILIAR DE OBRA → SUPERVISOR DE OBRA' in texto(pg, '#mv-fecha .mv-cambios')
       and pg.input_value('#mv-f') == mx(HOY),
       'E1 cambiar el puesto pide la fecha efectiva, con el cambio legible y hoy por omisión', texto(pg, '#mv-fecha .mv-cambios'))
    pg.screenshot(path=f'{OUT}/1-ventana-fecha.png')
    poner_fecha(pg, FUTURA); pg.click('#mv-si'); espera(pg, 400)
    ok(pg.is_visible('#mv-fecha') and 'no puede ser futura' in texto(pg, '#mv-err')
       and sql(f"select puesto_id from public.personal where id='{ADELA}'") == PU_AUX,
       'E2 fecha futura: la ventana avisa y no se guarda nada', texto(pg, '#mv-err'))
    pg.click('#mv-no'); espera(pg, 500)
    ok(not pg.is_visible('#mv-fecha') and 'No se guardó ningún cambio' in toast(pg)
       and sql(f"select count(*) from public.movimientos where personal_id='{ADELA}'") == '0',
       'E3 Cancelar: no se guarda ningún cambio y la ficha lo dice', toast(pg))
    guardar(pg); pg.wait_for_selector('#mv-fecha')
    poner_fecha(pg, PASADA); pg.fill('#mv-m', 'Promoción por desempeño'); pg.click('#mv-si'); espera(pg, 2500)
    mov = sql(f"select fecha_efectiva||'|'||motivo||'|'||usuario||'|'||valor_anterior||'|'||valor_nuevo from public.movimientos where personal_id='{ADELA}' and campo='puesto_id'")
    ok(sql(f"select puesto_id from public.personal where id='{ADELA}'") == PU_SUP
       and mov == f'{PASADA}|Promoción por desempeño|nomina@demo.invalid|{PU_AUX}|{PU_SUP}'
       and sql(f"select count(*) from public.eventos_laborales where personal_id='{ADELA}' and tipo='cambio_puesto' and fecha_efectiva='{PASADA}' and motivo='Promoción por desempeño'") == '1'
       and mx(PASADA) in toast(pg),
       'E4 fecha pasada: ficha, movimiento (fecha, motivo, autor, antes y después) y evento de Historia laboral', mov + ' · ' + toast(pg))

    # ---------------- E5: coordinador solo hoy ----------------
    print('== E5 · coordinador ==')
    ficha(pg, BENITO)
    pg.select_option('#d-coordinador-select', EDER); guardar(pg); pg.wait_for_selector('#mv-fecha')
    ok(pg.is_disabled('#mv-f') and pg.input_value('#mv-f') == mx(HOY) and 'aplica desde hoy' in texto(pg, '#mv-fecha'),
       'E5 coordinador: la fecha queda fija en hoy y la ventana lo explica')
    pg.screenshot(path=f'{OUT}/2-coordinador-hoy.png')
    pg.click('#mv-si'); espera(pg, 2500)
    ok(sql(f"select coordinador_id from public.personal where id='{BENITO}'") == EDER
       and sql(f"select fecha_efectiva from public.movimientos where personal_id='{BENITO}' and campo='coordinador_id'") == HOY
       and sql(f"select count(*) from public.inc_asignaciones where personal_id='{BENITO}' and coordinador_id='{EDER}' and desde='{HOY}' and hasta is null") == '1',
       'E5 se guarda con la fecha de hoy y crea la asignación de Incidencias desde hoy')

    # ---------------- E6: cambio mixto ----------------
    print('== E6 · cambio mixto ==')
    ficha(pg, CESAR)
    pg.select_option('#d-proyecto', PR_TORRE)
    pg.evaluate("cambiarSeccionDetalle('contacto')"); espera(pg, 300)
    pg.fill('#d-emerg-nombre', 'MARTA HINOJOSA'); guardar(pg); pg.wait_for_selector('#mv-fecha')
    lista = texto(pg, '#mv-fecha .mv-cambios')
    ok('Proyecto: JARDINES DE MEXICO → TORRE NORTE' in lista and 'MARTA' not in lista and 'Contacto' not in lista,
       'E6 la ventana solo lista lo que lleva fecha efectiva', lista)
    pg.click('#mv-si'); espera(pg, 2500)
    ok(sql(f"select proyecto_id||'|'||contacto_emergencia_nombre from public.personal where id='{CESAR}'") == f'{PR_TORRE}|MARTA HINOJOSA'
       and sql(f"select count(*) from public.movimientos where personal_id='{CESAR}' and campo='contacto_emergencia_nombre' and fecha_efectiva is null") == '1'
       and sql(f"select count(*) from public.movimientos where personal_id='{CESAR}' and campo='proyecto_id' and fecha_efectiva='{HOY}'") == '1',
       'E6 se guardan los dos: el proyecto con fecha efectiva y el contacto en la bitácora general')

    # ---------------- E7: la base rechaza antes del ingreso ----------------
    print('== E7 · antes del ingreso ==')
    ficha(pg, CESAR)
    pg.select_option('#d-proyecto', PR_JARDINES); guardar(pg); pg.wait_for_selector('#mv-fecha')
    antiguo = (d_hoy - datetime.timedelta(days=400)).isoformat()
    poner_fecha(pg, antiguo); pg.click('#mv-si'); espera(pg, 2000)
    ok('No se guardó ningún cambio' in toast(pg) and 'anterior al ingreso' in toast(pg)
       and sql(f"select proyecto_id from public.personal where id='{CESAR}'") == PR_TORRE,
       'E7 fecha anterior al ingreso: la ficha muestra el motivo de la base y no guarda nada', toast(pg))

    # ---------------- E8: línea de tiempo ----------------
    print('== E8 · línea de tiempo ==')
    ficha(pg, ADELA, 'movimientos'); espera(pg, 800)
    linea = texto(pg, '#mv-linea')
    ok(pg.is_visible('#mv-linea') and mx(PASADA) in linea and 'fecha efectiva' in linea
       and 'Puesto: AUXILIAR DE OBRA → SUPERVISOR DE OBRA' in linea and 'Motivo: Promoción por desempeño' in linea
       and 'nomina@demo.invalid' in linea and '0e300000' not in linea,
       'E8 la línea de tiempo muestra fecha efectiva, nombres legibles, motivo y autor', linea[:160])
    pg.screenshot(path=f'{OUT}/3-linea-tiempo.png')
    ficha(pg, CESAR, 'movimientos'); espera(pg, 800)
    items = pg.eval_on_selector_all('#mv-linea li', 'els => els.map(e => e.dataset.mvCampo)')
    ok(len(items) == 2 and set(items) == {'proyecto_id', 'contacto_emergencia_nombre'} and 'fecha de registro' in texto(pg, '#mv-linea'),
       'E8 los datos generales aparecen con su fecha de registro', str(items))

    # ---------------- E10: CSV ----------------
    print('== E10 · CSV ==')
    ficha(pg, ADELA, 'movimientos')
    with pg.expect_download() as dl: pg.click('#btn-descargar-historial')
    contenido = open(dl.value.path(), encoding='utf-8-sig').read()
    ok('"Fecha efectiva","Motivo","Registrado por"' in contenido and mx(PASADA) in contenido and 'Promoción por desempeño' in contenido,
       'E10 el CSV incluye fecha efectiva, motivo y autor', contenido.splitlines()[0][:120])
    pg.evaluate("cerrarDetalleYa()"); espera(pg, 500)

    # ---------------- E9: selector de proyecto en la lista ----------------
    print('== E9 · selector de la lista ==')
    pg.click('nav.tabs button[data-tab="lista"]'); espera(pg, 1200)
    pg.evaluate("""() => { const el = [...document.querySelectorAll('select.per-proy')].find(x => x.closest('tr') && x.closest('tr').innerText.includes('BEH-000013')); el.id = 'zz-sel'; }""")
    pg.select_option('#zz-sel', PR_JARDINES); pg.wait_for_selector('#mv-fecha')
    ok('Proyecto: TORRE NORTE → JARDINES DE MEXICO' in texto(pg, '#mv-fecha .mv-cambios'), 'E9 el selector de la lista pide la fecha efectiva')
    pg.click('#mv-no'); espera(pg, 400)
    ok(pg.input_value('#zz-sel') == PR_TORRE and sql(f"select proyecto_id from public.personal where id='{CESAR}'") == PR_TORRE,
       'E9 Cancelar regresa el selector a su valor y no guarda')
    pg.select_option('#zz-sel', PR_JARDINES); pg.wait_for_selector('#mv-fecha'); pg.click('#mv-si'); espera(pg, 2000)
    ok(sql(f"select proyecto_id from public.personal where id='{CESAR}'") == PR_JARDINES
       and sql(f"select count(*) from public.movimientos where personal_id='{CESAR}' and campo='proyecto_id' and fecha_efectiva='{HOY}'") == '2'
       and 'fecha efectiva' in texto(pg, '#conn-status'),
       'E9 Guardar registra el cambio con fecha efectiva y lo avisa', texto(pg, '#conn-status'))
    ok(not pg.errores, 'E12 sin diálogos del navegador ni errores de JavaScript (escritorio)', str(pg.errores[:2]))
    ctx.close()

    # ---------------- E11: celular ----------------
    print('== E11 · celular ==')
    ctx, pg = abrir(b, 'admin', 390, 844)
    ficha(pg, ADELA, 'organizacion')
    pg.select_option('#d-cat-puestos', PU_AUX); guardar(pg); pg.wait_for_selector('#mv-fecha')
    caja = pg.eval_on_selector('#mv-fecha .mv-caja', 'e => { const r = e.getBoundingClientRect(); return [r.left, r.right]; }')
    ok(caja[0] >= 0 and caja[1] <= 390 and sin_desborde(pg), 'E11 celular: la ventana cabe en 390 px', str(caja))
    pg.screenshot(path=f'{OUT}/4-celular-ventana.png')
    pg.click('#mv-si'); espera(pg, 2500)
    ficha(pg, ADELA, 'movimientos'); espera(pg, 800)
    cols = pg.eval_on_selector('#mv-linea li', "e => getComputedStyle(e).gridTemplateColumns.split(' ').length")
    ok(cols == 1 and sin_desborde(pg) and 'Ana Administradora' not in texto(pg, '#mv-linea') and 'admin@demo.invalid' in texto(pg, '#mv-linea'),
       'E11 celular: la línea de tiempo en una columna y sin desbordes', f'cols={cols}')
    pg.screenshot(path=f'{OUT}/5-celular-linea.png', full_page=True)
    ok(not pg.errores, 'E12 sin diálogos del navegador ni errores de JavaScript (celular)', str(pg.errores[:2]))
    ctx.close(); b.close()

fallas = [r for r in res if not r[1]]
print(f'\n{len(res) - len(fallas)}/{len(res)} pruebas correctas')
sys.exit(1 if fallas else 0)
