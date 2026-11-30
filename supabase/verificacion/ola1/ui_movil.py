"""Incidencias en celular (30-nov-2026) · Pruebas de aceptación en pantalla contra la base LOCAL (Postgres + PostgREST
en :3010) con datos FICTICIOS. Alcance autorizado por Erik (30-nov, 13:15): solo presentación; mismos campos, llamadas
de guardado, cálculos, permisos y reglas.
  M1  Hoja del coordinador en celular: selector de día; una columna de día visible por persona; nombre e ID arriba;
      totales de la semana bajo el nombre; campos a ancho completo; sin encabezados de tabla.
  M2  Capturar asistencia y un concepto desde el celular cambiando de día: lo capturado en un día sigue ahí al volver.
  M3  Guardar: lo guardado en la base coincide EXACTAMENTE con lo capturado (sin pérdidas ni duplicados).
  M4  Cambiar de día varias veces y volver a guardar no cambia la base (sin duplicados).
  M5  Punto en los días con captura; el día elegido se conserva al cambiar de pestaña.
  M6  Escritorio sin cambios: sin selector de día, encabezados y los 7 días visibles.
  M7  Configuración en celular: conceptos como tarjetas, «Editar» visible, sin desbordes.
  M8  Revisión de Nómina en celular (Hojas, Concentrado, hoja enviada): sin desplazamiento horizontal.
  M9  Sin errores de JavaScript; ninguna escritura distinta de las de siempre.
Uso: python3 ui_movil.py <index.html> <carpeta_capturas>"""
import sys, os, json, time, hmac, hashlib, base64, subprocess
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

HTML, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
V21 = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'v21')
REF = 'sflvpgkmtaxzogpgetxn'
SECRETO = b"beehuman-local-solo-pruebas-secreto-de-32-caracteres-o-mas"
T = '0a000000-0000-4000-8000-000000000001'; E1 = '0c000000-0000-4000-8000-000000000001'
U = {'admin': '0b000000-0000-4000-8000-000000000001', 'nomina': '0b000000-0000-4000-8000-000000000002',
     'coord': '0b000000-0000-4000-8000-000000000003', 'consulta': '0b000000-0000-4000-8000-000000000004',
     'rh': '0b000000-0000-4000-8000-000000000005', 'eder': '0b000000-0000-4000-8000-000000000006'}
P = {'ADELA': '0a100000-0000-4000-8000-000000000011', 'BENITO': '0a100000-0000-4000-8000-000000000012',
     'CESAR': '0a100000-0000-4000-8000-000000000013', 'FABIOLA': '0a100000-0000-4000-8000-000000000016'}
b64 = lambda d: base64.urlsafe_b64encode(d).rstrip(b'=')
def jwt(sub):
    h = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    p = b64(json.dumps({"sub": sub, "role": "authenticated", "aud": "authenticated", "exp": int(time.time()) + 86400}).encode())
    return (h + b'.' + p + b'.' + b64(hmac.new(SECRETO, h + b'.' + p, hashlib.sha256).digest())).decode()
def sql(q, user=None, replica=False):
    pre = 'begin;\n' + ('set local session_replication_role = replica;\n' if replica else '')
    if user: pre += f"select set_config('request.jwt.claims', '{json.dumps({'sub': U[user]})}', true);\nset local role authenticated;\n"
    r = subprocess.run(['psql', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-h', '/tmp', '-p', '55432', '-U', 'postgres', '-d', 'bhui'],
                       input=pre + q + ';\ncommit;', capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr)
    out = [l for l in r.stdout.splitlines() if l not in ('', 'SET')]
    return out[-1] if out else ''

res = []
def ok(c, n, d=''):
    res.append((n, bool(c), d)); print(('OK    ' if c else 'FALLA ') + n + (f'  [{d}]' if d else ''))

# ---------------- preparación (datos ficticios) ----------------
sql(f"""
insert into auth.users (id, email) values ('{U['eder']}','eder@demo.invalid');
insert into public.usuarios_tenant (user_id, tenant_id, rol, personal_id) values ('{U['eder']}','{T}','coordinador','0a100000-0000-4000-8000-000000000002');
update public.inc_parametros set responsable_nomina_user = '{U['nomina']}', responsable_rh_user = '{U['rh']}' where empresa_id = '{E1}';
insert into public.inc_conceptos (id, tenant_id, empresa_id, nombre, abreviatura, unidad, tipo, modo, tarifa, factor, orden) values
 ('0e300000-0000-4000-8000-000000000001','{T}','{E1}','Horas extra','HE','horas','horas_extra','beehuman',null,2,1),
 ('0e300000-0000-4000-8000-000000000002','{T}','{E1}','Turno nocturno','T','turnos','turno','tarifa',700,null,2)""", replica=True)
HE = '0e300000-0000-4000-8000-000000000001'
PER = sql(f"select public.inc_crear_periodo('{E1}','0e000000-0000-4000-8000-000000000007','2026-11-02','2026-11-08')", 'nomina')
DIAS = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']
P.update({'DIANA': '0a100000-0000-4000-8000-000000000014'})

CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*',
        'access-control-expose-headers': 'content-range, content-profile'}
peticiones = {k: [] for k in U}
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
                peticiones[quien].append(req.method + ' ' + u.path)
                destino = 'http://localhost:3010/' + u.path[len('/rest/v1/'):] + (('?' + u.query) if u.query else '')
                r = route.fetch(url=destino)
                h = dict(r.headers); h.update(CORS)
                return route.fulfill(status=r.status, headers=h, body=r.body())
            return route.fulfill(json={}, headers=CORS)
        if u.scheme in ('http', 'https'): return route.abort()
        return route.continue_()
    return manejar

def abrir(b, quien, ancho=1440, alto=950):
    ctx = b.new_context(viewport={'width': ancho, 'height': alto}, device_scale_factor=1 if ancho > 800 else 2)
    sesion = {'access_token': jwt(U[quien]), 'token_type': 'bearer', 'expires_in': 86400, 'expires_at': int(time.time()) + 86400,
              'refresh_token': 'x', 'user': {'id': U[quien], 'aud': 'authenticated', 'role': 'authenticated'}}
    ctx.add_init_script(f"localStorage.setItem('sb-{REF}-auth-token', {json.dumps(json.dumps(sesion))});")
    ctx.route('**/*', ruta_para(quien))
    pg = ctx.new_page(); pg.errores = []
    pg.on('pageerror', lambda e: pg.errores.append(str(e)))
    pg.goto('file://' + os.path.abspath(HTML))
    pg.wait_for_selector('#app-content', state='visible', timeout=20000); pg.wait_for_timeout(1500)
    return ctx, pg

# Frente visual (29-nov): «Marcar como procesado» vive en el cierre de «Concentrado»; «Hojas» conserva los pendientes.
def ir_concentrado(pg):
    pg.click('#inc-r-pestanas [data-r-pest="concentrado"]'); pg.wait_for_selector('#inc-c', timeout=15000); pg.wait_for_timeout(800)
def ir_hojas(pg):
    pg.click('#inc-r-pestanas [data-r-pest="hojas"]'); pg.wait_for_selector('#inc-r-tablero', timeout=15000); pg.wait_for_timeout(800)

def incidencias(pg):
    pg.click('nav.tabs button[data-tab="incidencias"]'); pg.wait_for_timeout(900)
def subvistas(pg):
    return pg.eval_on_selector_all('#inc-raiz [data-inc-vista]', 'els => els.map(e => e.textContent.trim())')
def espera(pg, ms=900): pg.wait_for_timeout(ms)
def texto(pg, sel):
    el = pg.query_selector(sel); return el.inner_text().strip() if el else ''
def abrir_hoja_revision(pg):
    incidencias(pg); pg.click('[data-inc-vista="revision"]'); espera(pg)
    pg.click('#inc-r-periodos [data-rev-per]'); espera(pg)
    pg.click('#inc-r-tablero [data-rev-hoja]'); espera(pg, 1200)

def sin_desborde(pg):
    return pg.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
def orden_dom(pg, sels):
    return pg.evaluate("""sels => sels.map(s => { const e = document.querySelector(s); return e ? [...document.querySelectorAll('*')].indexOf(e) : -1; })""", sels)
def periodo_rev(pg):
    incidencias(pg); pg.click('[data-inc-vista="revision"]'); espera(pg); pg.click('#inc-r-periodos [data-rev-per]'); espera(pg, 1200)
def rueda(pg, sel, valor):
    pg.fill(sel, valor); pg.focus(sel); pg.hover(sel); pg.mouse.wheel(0, 200); pg.wait_for_timeout(300)
    return pg.input_value(sel), pg.evaluate("s => document.activeElement === document.querySelector(s)", sel)

errores = []
def visibles_dia(pg):
    """Por fila de persona: cuántas celdas de día se ven y qué índice."""
    return pg.evaluate("""() => [...document.querySelectorAll('#inc-hoja-tabla tbody tr[data-pid]')].map(tr =>
      [...tr.querySelectorAll('td[data-di]')].filter(td => td.offsetParent !== null).map(td => td.dataset.di))""")
def elegir_dia(pg, i):
    pg.click(f'#inc-dias-movil [data-dia-i="{i}"]'); pg.wait_for_timeout(200)
def poner(pg, sel, valor, es_select=False):
    el = pg.locator(sel)
    (el.select_option(valor) if es_select else el.fill(str(valor))); el.dispatch_event('change'); pg.wait_for_timeout(150)
def guardado(hoja):
    c = sql(f"select coalesce(string_agg(personal_id||'|'||fecha||'|'||coalesce(codigo,''), ',' order by personal_id, fecha), '') from public.inc_celdas where hoja_id = '{hoja}' and codigo is not null")
    q = sql(f"select coalesce(string_agg(personal_id||'|'||fecha||'|'||concepto_id||'|'||trim_scale(cantidad), ',' order by personal_id, fecha), '') from public.inc_cantidades where hoja_id = '{hoja}' and cantidad <> 0")
    n = sql(f"select (select count(*) from public.inc_celdas where hoja_id = '{hoja}') || '/' || (select count(*) from public.inc_cantidades where hoja_id = '{hoja}')")
    return c, q, n

with sync_playwright() as p:
    b = p.chromium.launch()
    # ============ M1–M5 · Coordinador en celular ============
    ctx, pg = abrir(b, 'coord', 390, 844); incidencias(pg)
    pg.click('[data-inc-abrir]'); pg.wait_for_selector('#inc-hoja-tabla', timeout=15000); espera(pg, 800)
    HOJA = sql(f"select id from public.inc_hojas where periodo_id = '{PER}' and tipo = 'normal' limit 1")
    pg.screenshot(path=f'{OUT}/m01_coord_asistencia.png', full_page=True)
    chips = pg.eval_on_selector_all('#inc-dias-movil [data-dia-i]', 'els => els.map(e => e.textContent.trim())')
    vis = visibles_dia(pg)
    ok(len(chips) == 7 and pg.is_visible('#inc-dias-movil'), 'M1 Selector de día visible con los 7 días', ', '.join(chips))
    ok(vis and all(len(v) == 1 and v[0] == vis[0][0] for v in vis), 'M1 Una sola columna de día visible por persona (la misma para todas)', str(vis[:3]))
    ok(not pg.is_visible('#inc-hoja-tabla thead'), 'M1 Sin encabezados de tabla en celular')
    geo = pg.evaluate("""() => { const tr = document.querySelector('#inc-hoja-tabla tbody tr[data-pid]');
      const n = tr.querySelector('td.inc-col-persona').getBoundingClientRect(), s = [...tr.querySelectorAll('td[data-di] select')].find(x => x.offsetParent);
      const r = s.getBoundingClientRect(); return [Math.round(n.top), Math.round(r.top), Math.round(r.width), window.innerWidth]; }""")
    ok(geo[0] < geo[1] and geo[2] >= 0.6 * geo[3], 'M1 Nombre e ID arriba; campo a ancho completo (≥ 60 % de la pantalla)', str(geo))
    w = sin_desborde(pg); ok(w[0] <= w[1] + 1, 'M1 Hoja del coordinador sin desplazamiento horizontal (390 px)', str(w))
    # M2: asistencia en dos días distintos
    elegir_dia(pg, 1); poner(pg, f'select[data-k="{P["ADELA"]}|{DIAS[1]}"]', 'F', True)
    elegir_dia(pg, 3); poner(pg, f'select[data-k="{P["BENITO"]}|{DIAS[3]}"]', 'I', True)
    ok(visibles_dia(pg)[0] == ['3'], 'M2 Al elegir otro día se muestra esa columna', str(visibles_dia(pg)[0]))
    elegir_dia(pg, 1)
    ok(pg.input_value(f'select[data-k="{P["ADELA"]}|{DIAS[1]}"]') == 'F' and pg.input_value(f'select[data-k="{P["BENITO"]}|{DIAS[3]}"]') == 'I',
       'M2 Al volver de día, lo capturado sigue ahí (asistencia)')
    puntos = pg.eval_on_selector_all('#inc-dias-movil .con-datos', 'els => els.map(e => e.dataset.diaI)')
    ok(puntos == ['1', '3'], 'M5 Punto en los días con captura (asistencia)', str(puntos))
    pg.screenshot(path=f'{OUT}/m02_coord_asistencia_dia.png', full_page=True)
    # M2: concepto HE en dos días; el día elegido se conserva al cambiar de pestaña
    pg.click(f'[data-inc-v="{HE}"]'); espera(pg, 400)
    ok(pg.get_attribute('#inc-hoja-tabla', 'data-dia-movil') == '1', 'M5 El día elegido se conserva al cambiar de pestaña', pg.get_attribute('#inc-hoja-tabla', 'data-dia-movil'))
    elegir_dia(pg, 0); poner(pg, f'input[data-k="{P["CESAR"]}|{DIAS[0]}|{HE}"]', 2)
    elegir_dia(pg, 2); poner(pg, f'input[data-k="{P["CESAR"]}|{DIAS[2]}|{HE}"]', 1.5)
    elegir_dia(pg, 0)
    tot = texto(pg, f'td[data-tot="{P["CESAR"]}|{HE}"]')
    ok(pg.input_value(f'input[data-k="{P["CESAR"]}|{DIAS[0]}|{HE}"]') == '2' and '3.5' in tot,
       'M2 Concepto: lo capturado sigue al volver de día y el total de la semana (bajo el nombre) suma 3.5', tot)
    pos = pg.evaluate(f"""() => {{ const tr = document.querySelector('tr[data-pid="{P["CESAR"]}"]');
      const n = tr.querySelector('td.inc-col-persona').getBoundingClientRect().bottom, t = tr.querySelector('td.inc-total').getBoundingClientRect().top,
            d = [...tr.querySelectorAll('td[data-di]')].find(x => x.offsetParent).getBoundingClientRect().top; return [n, t, d]; }}""")
    ok(pos[0] <= pos[1] + 1 and pos[1] < pos[2], 'M1 Totales de la semana entre el nombre y el campo del día', str([round(x) for x in pos]))
    pg.screenshot(path=f'{OUT}/m03_coord_concepto.png', full_page=True)
    # M3: guardar y comparar con la base
    pg.click('#inc-guardar'); espera(pg, 1800)
    c, q, n = guardado(HOJA)
    esp_c = ','.join(sorted([f'{P["ADELA"]}|{DIAS[1]}|F', f'{P["BENITO"]}|{DIAS[3]}|I']))
    esp_q = ','.join(sorted([f'{P["CESAR"]}|{DIAS[0]}|{HE}|2', f'{P["CESAR"]}|{DIAS[2]}|{HE}|1.5']))
    ok(c == esp_c, 'M3 Asistencia guardada = lo capturado en celular', c)
    ok(q == esp_q, 'M3 Horas extra guardadas = lo capturado en celular', q)
    # M4: cambiar de día varias veces, volver a guardar: la base no cambia
    for i in [4, 0, 6, 2, 1, 5, 3]: elegir_dia(pg, i)
    pg.click(f'[data-inc-v="asistencia"]'); espera(pg, 300)
    for i in [2, 6, 0]: elegir_dia(pg, i)
    pg.click('#inc-guardar'); espera(pg, 1800)
    c2, q2, n2 = guardado(HOJA)
    ok((c2, q2, n2) == (c, q, n), 'M4 Cambiar de día y volver a guardar no pierde ni duplica valores', f'{n} → {n2}')
    w = sin_desborde(pg); ok(w[0] <= w[1] + 1, 'M1 Sin desbordes tras capturar y guardar', str(w))
    errores += pg.errores
    escr = [x for x in peticiones['coord'] if not x.startswith('GET ')]
    ok(all(any(t in x for t in ('/rpc/', 'inc_celdas', 'inc_cantidades', 'inc_observaciones', 'inc_hojas')) for x in escr),
       'M9 El coordinador solo escribió en sus tablas de captura de siempre', ', '.join(sorted(set(x.split(' ')[0] + ' ' + x.split('/')[-1] for x in escr)))[:200])
    ctx.close()
    # ============ M6 · Escritorio sin cambios ============
    ctx, pg = abrir(b, 'coord'); incidencias(pg); pg.click('[data-inc-hoja]'); pg.wait_for_selector('#inc-hoja-tabla', timeout=15000); espera(pg, 800)
    v = visibles_dia(pg)
    ok(not pg.is_visible('#inc-dias-movil') and pg.is_visible('#inc-hoja-tabla thead') and all(len(x) == 7 for x in v),
       'M6 Escritorio: sin selector de día, con encabezados y los 7 días visibles', str(v[:1]))
    pg.screenshot(path=f'{OUT}/m04_coord_escritorio.png', full_page=True)
    errores += pg.errores; ctx.close()
    # ============ M7 · Configuración en celular ============
    ctx, pg = abrir(b, 'admin', 390, 844); incidencias(pg); pg.click('[data-inc-vista="config"]'); espera(pg, 1300)
    w = sin_desborde(pg)
    ok(not pg.is_visible('#inc-c-conceptos thead') and pg.is_visible('#inc-c-conceptos [data-inc-editar]') and w[0] <= w[1] + 1,
       'M7 Configuración: conceptos en tarjetas, «Editar» visible y sin desbordes', str(w))
    tarjeta = texto(pg, '#inc-c-conceptos tbody tr')
    etiquetas = pg.evaluate("() => [...document.querySelectorAll('#inc-c-conceptos tbody tr:first-child td')].filter(td => td.offsetParent).map(td => getComputedStyle(td, '::before').content).filter(c => c && c !== 'none')")
    ok('HE' in tarjeta and 'Horas extra' in tarjeta and all(f'"{x}"' in etiquetas for x in ('Unidad', 'Cálculo', 'Valor', 'Estado')),
       'M7 Cada tarjeta muestra columna, nombre y sus datos con etiqueta', ' · '.join(etiquetas) + ' || ' + tarjeta.replace('\n', ' · ')[:100])
    pg.screenshot(path=f'{OUT}/m05_config_celular.png', full_page=True)
    errores += pg.errores; ctx.close()
    # ============ M8 · Revisión de Nómina en celular ============
    sql(f"select public.inc_enviar_hoja('{HOJA}', 'Prueba móvil')", 'coord')
    ctx, pg = abrir(b, 'nomina', 390, 844); periodo_rev(pg)
    w1 = sin_desborde(pg); pg.screenshot(path=f'{OUT}/m06_nomina_hojas.png', full_page=True)
    tab = pg.evaluate("() => { const t = document.querySelector('#inc-r-tablero'); return [getComputedStyle(t.querySelector('thead')).display, t.scrollWidth <= t.parentElement.clientWidth + 1, !!t.querySelector('[data-rev-hoja]') && t.querySelector('[data-rev-hoja]').getBoundingClientRect().right <= window.innerWidth]; }")
    ok(tab[0] == 'none' and tab[1] and tab[2], 'M8 Tablero de Hojas en celular: tarjetas sin desplazamiento dentro de la tabla y «Revisar» a la vista', str(tab))
    ir_concentrado(pg); w2 = sin_desborde(pg); pg.screenshot(path=f'{OUT}/m07_nomina_concentrado.png', full_page=True)
    ir_hojas(pg); pg.click('#inc-r-tablero [data-rev-hoja]'); espera(pg, 1500); w3 = sin_desborde(pg)
    pg.screenshot(path=f'{OUT}/m08_nomina_hoja_enviada.png', full_page=True)
    ok(all(x[0] <= x[1] + 1 for x in (w1, w2, w3)), 'M8 Nómina en celular: Hojas, Concentrado y hoja enviada sin desplazamiento horizontal', str([w1, w2, w3]))
    errores += pg.errores; ctx.close()
    ok(not errores, 'M9 Sin errores de JavaScript', '; '.join(errores)[:200])
    b.close()

total = len(res); malos = [r for r in res if not r[1]]
print(f'\nRESULTADO: {total - len(malos)} de {total} OK')
for n, _, d in malos: print('  FALLA:', n, d)
sys.exit(1 if malos else 0)
