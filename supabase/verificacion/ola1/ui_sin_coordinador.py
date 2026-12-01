"""Aviso de personas sin coordinador (30-nov-2026) · Pruebas de aceptación en pantalla contra la base LOCAL
(Postgres + PostgREST en :3010) con datos FICTICIOS. Misma preparación base que ui_visual_incidencias.py.
Alcance autorizado por Erik (30-nov, 12:41): aviso informativo, solo Administrador y Nómina, en Hojas y Concentrado;
distingue «todo el periodo» de «cobertura parcial»; lista con nombre, ID y días sin cobertura; «Ver en Personal» abre la
ficha; aclara que la asignación ordinaria aplica desde hoy y que un coordinador no puede asignarse a sí mismo.
Sin cambios de base, permisos, cálculo, firma ni procesado.
  S1  Caso 1 · persona sin coordinador todo el periodo (PAOLA, nueva).
  S2  Caso 2 · cobertura parcial: GERARDO (asignación desde el día 4 del periodo) e HILDA (asignación tardía + baja).
  S3  Caso 3 · coordinadores sin coordinador propio (EDER, JOSE MANUEL): etiqueta «Es coordinador».
  S4  La lista coincide EXACTAMENTE con la regla de la base (inc_relacion_en + inc_asignaciones, por día).
  S5  Visible en Hojas y en Concentrado para Nómina y Administrador; el coordinador no lo ve.
  S6  «Ver en Personal» abre la ficha de esa persona en «Laborales · Organización»; textos de ayuda obligatorios.
  S7  No bloquea: firma y procesado siguen con sus mismas condiciones; la vista solo LEE (ninguna escritura).
  S8  Asignar después del periodo no corrige días anteriores (el aviso lo dice y la persona sigue sin cobertura).
  S9  Celular (390 px) sin desplazamiento horizontal; sin errores de JavaScript.
Uso: python3 ui_sin_coordinador.py <index.html> <carpeta_capturas>"""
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
PAOLA = '0a100000-0000-4000-8000-000000000031'
sql(f"""
insert into auth.users (id, email) values ('{U['eder']}','eder@demo.invalid');
insert into public.usuarios_tenant (user_id, tenant_id, rol, personal_id) values ('{U['eder']}','{T}','coordinador','0a100000-0000-4000-8000-000000000002');
insert into public.personal (id, tenant_id, nombre_completo, empleado_id, empresa_id) values ('{PAOLA}','{T}','PAOLA RIOS MENDEZ','BEH-000031','{E1}');
insert into public.relaciones_laborales (tenant_id, personal_id, empresa_id, fecha_ingreso) values ('{T}','{PAOLA}','{E1}','2026-01-01');
update public.inc_asignaciones set desde = '2026-11-05' where personal_id in ('0a100000-0000-4000-8000-000000000021','0a100000-0000-4000-8000-000000000022');
update public.relaciones_laborales set estado = 'baja', fecha_baja = '2026-11-06', causa_baja = '2' where personal_id = '0a100000-0000-4000-8000-000000000022';
update public.inc_parametros set responsable_nomina_user = '{U['nomina']}', responsable_rh_user = '{U['rh']}' where empresa_id = '{E1}'""", replica=True)
PER = sql(f"select public.inc_crear_periodo('{E1}','0e000000-0000-4000-8000-000000000007','2026-11-02','2026-11-08')", 'nomina')
# Verdad de la base, día por día, con la MISMA regla que arma las hojas (inc_relacion_en + asignación que cubre el día).
VERDAD = sql(f"""select coalesce(json_agg(json_build_object('id', pid, 'sin', sin, 'vig', vig, 'total', sin = vig) order by pid), '[]') from (
  select p.id pid, count(*) filter (where not exists (select 1 from public.inc_asignaciones a where a.personal_id = p.id and a.desde <= d::date and (a.hasta is null or d::date <= a.hasta))) sin,
         count(*) vig
    from public.personal p cross join generate_series(date '2026-11-02', date '2026-11-08', interval '1 day') d
   where p.tenant_id = '{T}' and public.inc_relacion_en(p.id, '{E1}', d::date) is not null
   group by p.id) x where sin > 0""")
VERDAD = {v['id']: v for v in json.loads(VERDAD)}
print('Verdad de la base:', {k[-2:]: (v['sin'], v['vig']) for k, v in VERDAD.items()})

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
def filas_aviso(pg):
    return pg.eval_on_selector_all('#inc-sin-coord-tabla tbody tr', """els => els.map(e => ({id: e.dataset.scPersona, tipo: e.dataset.scTipo,
      dias: +e.querySelector('[data-sc-dias]').dataset.scDias, txt: e.innerText.replace(/\\s+/g, ' ').trim(),
      coord: !!e.querySelector('[data-sc-coord]')}))""")
def revisar_aviso(pg, donde):
    ok(pg.is_visible('#inc-sin-coord'), f'{donde}: aviso visible')
    if not pg.is_visible('#inc-sin-coord'): return
    pg.click('#inc-sin-coord-det summary'); espera(pg, 300)
    F = filas_aviso(pg)
    ui = {f['id']: f for f in F}
    igual = set(ui) == set(VERDAD) and all(ui[k]['dias'] == VERDAD[k]['sin'] and (ui[k]['tipo'] == 'total') == VERDAD[k]['total'] for k in VERDAD)
    ok(igual, f'{donde}: S4 la lista coincide exactamente con la regla de la base (personas, días sin cobertura y tipo)',
       f"pantalla={sorted((k[-2:], v['dias'], v['tipo']) for k, v in ui.items())} base={sorted((k[-2:], v['sin'], v['total']) for k, v in VERDAD.items())}")
    tot = sum(1 for v in VERDAD.values() if v['total']); par = len(VERDAD) - tot
    cab = texto(pg, '.inc-sincoord-cab b')
    ok(pg.get_attribute('#inc-sin-coord', 'data-sin') == str(tot) and pg.get_attribute('#inc-sin-coord', 'data-parcial') == str(par)
       and 'sin coordinador en todo el periodo' in cab and 'cobertura parcial' in cab, f'{donde}: encabezado distingue todo el periodo ({tot}) y parcial ({par})', cab)
    pa = ui.get(PAOLA, {})
    ok(pa.get('tipo') == 'total' and 'BEH-000031' in pa.get('txt', '') and 'PAOLA RIOS MENDEZ' in pa.get('txt', '') and '7 de 7' in pa.get('txt', ''),
       f'{donde}: S1 PAOLA sin coordinador todo el periodo, con nombre, ID y 7 de 7 días', pa.get('txt', ''))
    ge = ui.get('0a100000-0000-4000-8000-000000000021', {}); hi = ui.get('0a100000-0000-4000-8000-000000000022', {})
    ok(ge.get('tipo') == 'parcial' and '3 de 7' in ge.get('txt', '') and '02/11–04/11' in ge.get('txt', ''),
       f'{donde}: S2 GERARDO cobertura parcial: 3 de 7 días (02/11–04/11)', ge.get('txt', ''))
    ok(hi.get('tipo') == 'parcial' and '3 de 5' in hi.get('txt', '') and '02/11–04/11' in hi.get('txt', ''),
       f'{donde}: S2 HILDA (baja el 06/11): cuenta solo sus días vigentes, 3 de 5', hi.get('txt', ''))
    co = [ui.get('0a100000-0000-4000-8000-000000000002', {}), ui.get('0a100000-0000-4000-8000-000000000001', {})]
    ok(all(c.get('coord') and c.get('tipo') == 'total' for c in co), f'{donde}: S3 EDER y JOSE MANUEL marcados «Es coordinador», sin coordinador propio',
       ' | '.join(c.get('txt', '')[:60] for c in co))
    ay = texto(pg, '#inc-sin-coord-ayuda')
    ok('desde el día en que se guarda' in ay and 'no corrige los días anteriores' in ay and 'no puede asignarse a sí mismo' in ay and 'Laborales · Organización' in ay,
       f'{donde}: S6 ayuda: aplica desde hoy, no corrige días anteriores, un coordinador no se asigna a sí mismo', ay[:160])

with sync_playwright() as p:
    b = p.chromium.launch()
    # ---------- Nómina · Hojas ----------
    ctx, pg = abrir(b, 'nomina'); periodo_rev(pg)
    pg.screenshot(path=f'{OUT}/s01_hojas_nomina.png', full_page=True)
    revisar_aviso(pg, 'Nómina · Hojas')
    pg.screenshot(path=f'{OUT}/s02_hojas_nomina_lista.png', full_page=True)
    fal = texto(pg, '#inc-r-faltantes')
    ok('coordinador' not in texto(pg, '#inc-franja [data-franja="pendientes"]').lower() and 'sin coordinador' not in fal.lower(),
       'S7 El aviso no se suma a los pendientes que bloquean firma o procesado', fal[:100])
    # Ver en Personal
    pg.click(f'#inc-sin-coord-tabla [data-sc-ficha="0a100000-0000-4000-8000-000000000021"]'); espera(pg, 1200)
    sec = pg.eval_on_selector('.detail-section.active', 'e => e.dataset.detailSection') if pg.query_selector('.detail-section.active') else ''
    ok(pg.is_visible('#modal-overlay') and 'GERARDO' in texto(pg, '#d-nombre-titulo').upper() and sec == 'organizacion',
       'S6 «Ver en Personal» abre la ficha de GERARDO en «Laborales · Organización»', f"{texto(pg, '#d-nombre-titulo')} · {sec}")
    pg.screenshot(path=f'{OUT}/s03_ver_en_personal.png', full_page=False)
    errores += pg.errores; ctx.close()
    # ---------- Nómina · Concentrado ----------
    ctx, pg = abrir(b, 'nomina'); periodo_rev(pg); ir_concentrado(pg)
    revisar_aviso(pg, 'Nómina · Concentrado')
    pg.screenshot(path=f'{OUT}/s04_concentrado_nomina.png', full_page=True)
    errores += pg.errores; ctx.close()
    # ---------- Administrador ----------
    ctx, pg = abrir(b, 'admin'); periodo_rev(pg)
    ok(pg.is_visible('#inc-sin-coord'), 'S5 Administrador · Hojas: aviso visible')
    ir_concentrado(pg); ok(pg.is_visible('#inc-sin-coord'), 'S5 Administrador · Concentrado: aviso visible')
    errores += pg.errores; ctx.close()
    # ---------- Coordinador y Consulta: no lo ven ----------
    for quien in ('coord', 'consulta'):
        ctx, pg = abrir(b, quien); tab = pg.query_selector('nav.tabs button[data-tab="incidencias"]')
        if tab and tab.is_visible(): incidencias(pg)
        ok(pg.query_selector('#inc-sin-coord') is None and pg.query_selector('[data-inc-vista="revision"]') is None,
           f'S5 {quien}: sin aviso ni Revisión'); errores += pg.errores; ctx.close()
    # ---------- S7: solo lectura ----------
    escrituras = [x for x in peticiones['nomina'] + peticiones['admin'] if not x.startswith('GET ') and '/rpc/' not in x]
    ok(not escrituras, 'S7 La vista con el aviso no escribe en ninguna tabla', str(escrituras[:3]))
    lecturas = sorted({x.split(' ')[1] for x in peticiones['nomina'] if x.startswith('GET ')})
    ok('/rest/v1/inc_asignaciones' in lecturas and '/rest/v1/relaciones_laborales' in lecturas, 'S4 El aviso usa lecturas de tablas existentes (asignaciones y relaciones)', ', '.join(lecturas))
    # ---------- S8: asignar hoy (después del periodo) no corrige días anteriores ----------
    # B2: el guardado de la ficha cambia el coordinador con personal_cambiar_organizacion (fecha efectiva = hoy).
    sql(f"""select public.personal_cambiar_organizacion('{PAOLA}', '{{"coordinador_id": "0a100000-0000-4000-8000-000000000002"}}'::jsonb, public.hoy_mx(), null)""", 'admin')
    desde = sql(f"select desde from public.inc_asignaciones where personal_id = '{PAOLA}'")
    ctx, pg = abrir(b, 'nomina'); periodo_rev(pg); pg.click('#inc-sin-coord-det summary'); espera(pg, 300)
    pa = {f['id']: f for f in filas_aviso(pg)}.get(PAOLA, {})
    ok(desde and desde > '2026-11-08' and pa.get('tipo') == 'total' and '7 de 7' in pa.get('txt', ''),
       'S8 Asignar a PAOLA desde la ficha hoy (desde ' + str(desde) + ') no cubre los días ya pasados: sigue «todo el periodo»', pa.get('txt', ''))
    errores += pg.errores; ctx.close()
    # ---------- S9: celular ----------
    ctx, pg = abrir(b, 'nomina', 390, 844); periodo_rev(pg); pg.click('#inc-sin-coord-det summary'); espera(pg, 300)
    w = sin_desborde(pg)
    ok(w[0] <= w[1] + 1, 'S9 Celular 390 px: sin desplazamiento horizontal con la lista abierta', str(w))
    pg.screenshot(path=f'{OUT}/s05_celular.png', full_page=True)
    errores += pg.errores; ctx.close()
    ok(not errores, 'S9 Sin errores de JavaScript', '; '.join(errores)[:200])
    b.close()

total = len(res); malos = [r for r in res if not r[1]]
print(f'\nRESULTADO: {total - len(malos)} de {total} OK')
for n, _, d in malos: print('  FALLA:', n, d)
sys.exit(1 if malos else 0)
