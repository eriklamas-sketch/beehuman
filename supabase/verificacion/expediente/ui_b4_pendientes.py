"""B4 · Pruebas de PANTALLA de Expedientes (pendientes y vencimientos), contra la base LOCAL bhui (Postgres + PostgREST
:3010) con B1 + B2 + B3 + B4, la semilla ficticia semilla_ui_b4.sql y el index.html probado. Nada sale a la red.
Criterios (alcance B4, sección 7): A8 (cifras en pantalla = base), A9 (B4 = ficha), A10 (roles en pantalla),
A11 (CSV = filtro), A12 (abrir expediente → sección 09), A13 (filtro de Personal), A14 (390 px, sin errores JS),
más: el contador «Pendientes» existente no cambia, el interruptor PENDIENTES_DOC_ACTIVO apaga todo, y volumen ~500.
Uso: python3 ui_b4_pendientes.py <index.html> <carpeta_capturas>"""
import sys, os, json, time, hmac, hashlib, base64, subprocess, re, csv, io, shutil
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

HTML, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
AQUI = os.path.dirname(os.path.abspath(__file__))
SUPABASE_JS = os.environ.get('SUPABASE_JS', '/home/claude/herramientas_prueba_bh/env/v21/node_modules/@supabase/supabase-js/dist/umd/supabase.js')
REF = re.search(r"https://([a-z0-9]{20})\.supabase\.co", open(HTML, encoding='utf-8').read()).group(1)
HOSTS = (f'{REF}.supabase.co',)
SECRETO = b"beehuman-local-solo-pruebas-secreto-de-32-caracteres-o-mas"
E1, E2 = '0c000000-0000-4000-8000-000000000001', '0c000000-0000-4000-8000-000000000002'
U = {'admin': '0b000000-0000-4000-8000-000000000001', 'nomina': '0b000000-0000-4000-8000-000000000002',
     'coord': '0b000000-0000-4000-8000-000000000003', 'consulta': '0b000000-0000-4000-8000-000000000004'}
P = {'JOSE': '0a100000-0000-4000-8000-000000000001', 'ADELA': '0a100000-0000-4000-8000-000000000011', 'BENITO': '0a100000-0000-4000-8000-000000000012',
     'CESAR': '0a100000-0000-4000-8000-000000000013', 'DIANA': '0a100000-0000-4000-8000-000000000014', 'HILDA': '0a100000-0000-4000-8000-000000000022'}
b64 = lambda d: base64.urlsafe_b64encode(d).rstrip(b'=')
def jwt(sub):
    h = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    p = b64(json.dumps({"sub": sub, "role": "authenticated", "aud": "authenticated", "exp": int(time.time()) + 86400}).encode())
    return (h + b'.' + p + b'.' + b64(hmac.new(SECRETO, h + b'.' + p, hashlib.sha256).digest())).decode()
def psql(q, archivo=None):
    a = ['psql', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-h', '/tmp', '-p', '55432', '-U', 'postgres', '-d', 'bhui'] + (['-f', archivo] if archivo else [])
    r = subprocess.run(a, input=None if archivo else q, capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr)
    return r.stdout.strip()
def b4(user='admin', empresa=None):
    return json.loads(psql(f"begin; select set_config('request.jwt.claims', '{json.dumps({'sub': U[user], 'role': 'authenticated'})}', true); "
                           f"set local role authenticated; select public.doc_pendientes({('%s' % repr(empresa)) if empresa else 'null'})::text; commit;").splitlines()[-1])

res = []
def ok(c, n, d=''):
    res.append((n, bool(c), d)); print(('OK    ' if c else 'FALLA ') + n + (f'  [{d}]' if d else ''), flush=True)

psql(None, os.path.join(AQUI, 'semilla_ui_b4.sql'))

CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*',
        'access-control-expose-headers': 'content-range, content-profile, content-disposition'}
peticiones = []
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
                peticiones.append(f'{quien} {req.method} {u.path}')
                r = route.fetch(url='http://localhost:3010/' + u.path[len('/rest/v1/'):] + (('?' + u.query) if u.query else ''))
                h = dict(r.headers); h.update(CORS)
                return route.fulfill(status=r.status, headers=h, body=r.body())
            return route.fulfill(json={}, headers=CORS)
        if u.scheme in ('http', 'https'): return route.abort()
        return route.continue_()
    return manejar

def abrir(b, quien, html=HTML, ancho=1440, alto=950):
    ctx = b.new_context(viewport={'width': ancho, 'height': alto}, device_scale_factor=1 if ancho > 800 else 2, accept_downloads=True)
    sesion = {'access_token': jwt(U[quien]), 'token_type': 'bearer', 'expires_in': 86400, 'expires_at': int(time.time()) + 86400,
              'refresh_token': 'x', 'user': {'id': U[quien], 'aud': 'authenticated', 'role': 'authenticated'}}
    ctx.add_init_script(f"localStorage.setItem('sb-{REF}-auth-token', {json.dumps(json.dumps(sesion))});")
    ctx.route('**/*', ruta_para(quien))
    pg = ctx.new_page(); pg.errores = []
    pg.on('pageerror', lambda e: pg.errores.append(str(e)))
    pg.goto('file://' + os.path.abspath(html))
    pg.wait_for_selector('#app-content', state='visible', timeout=20000); pg.wait_for_timeout(1800)
    return ctx, pg
def ir_expedientes(pg):
    pg.evaluate("cambiarPestana('expedientes')"); pg.wait_for_selector('#xd-empresas', timeout=15000); pg.wait_for_timeout(400)
def fila_emp(pg, emp):
    return pg.evaluate("""(e) => { const r = document.querySelector(`#xd-empresas tr[data-xd-empresa="${e}"]`); if (!r) return null;
      const t = [...r.querySelectorAll('td')].map(td => td.innerText.replace(/\\s+/g, ' ').trim()); return t; }""", emp)
def personas_lista(pg):
    return pg.eval_on_selector_all('#xd-personas tr[data-xd-persona]', 'els => els.map(e => e.dataset.xdPersona)')
def chips(pg, persona):
    return pg.eval_on_selector_all(f'#xd-personas tr[data-xd-persona="{persona}"] [data-xd-est]', 'els => els.map(e => (e.dataset.xdDoc || "") + ":" + e.dataset.xdEst).sort()')

errores = {}
with sync_playwright() as pw:
    b = pw.chromium.launch()

    # ---------------- A10 · roles en pantalla ----------------
    for rol in ('coord', 'consulta'):
        c, pg = abrir(b, rol)
        pg.evaluate("cambiarPestana('expedientes')"); pg.wait_for_timeout(500)
        ok(not pg.is_visible('nav.tabs button[data-tab="expedientes"]') and not pg.is_visible('#panel-expedientes')
           and pg.inner_html('#expd-raiz').strip() == '' and not any('doc_pendientes' in x for x in peticiones if x.startswith(rol)),
           f'A10 {rol}: sin menú, sin pantalla y sin llamar a doc_pendientes')
        errores[rol] = pg.errores; c.close()

    # ---------------- Pantalla (Administrador) ----------------
    ca, pa = abrir(b, 'admin')
    ok(pa.is_visible('nav.tabs button[data-tab="expedientes"]'), 'Menú «Expedientes» visible para el Administrador')
    orden = pa.eval_on_selector_all('nav.tabs button[data-tab]', 'els => els.map(e => e.dataset.tab)')
    ok(orden.index('expedientes') == orden.index('lista') + 1, 'Expedientes va justo debajo de Personal')
    ir_expedientes(pa)
    pa.screenshot(path=f'{OUT}/b4_01_expedientes.png', full_page=True)
    j = b4('admin')
    e1 = next(e for e in j['empresas'] if e['id'] == E1); e2 = next(e for e in j['empresas'] if e['id'] == E2)
    esperado = 'E1 personas=7 exig=41 cumpl=5 pct=12.2 pend=7 faltan=34 venc=1 pv=1 alerta=1 sinrel=1 | E2 personas=2 exig=10 cumpl=0 faltan=10'
    real = (f"E1 personas={e1['personas']} exig={e1['exigibles']} cumpl={e1['cumplidos']} pct={e1['porcentaje']} pend={e1['personas_pendientes']} "
            f"faltan={e1['faltan']} venc={e1['vencidos']} pv={e1['por_vencer']} alerta={e1['alertas']} sinrel={e1['sin_relacion']} | "
            f"E2 personas={e2['personas']} exig={e2['exigibles']} cumpl={e2['cumplidos']} faltan={e2['faltan']}")
    ok(real == esperado, 'A8 Cifras de la base = semilla (Baja fuera, «no aplica» fuera, dos INE = cumplida, sin relación)', real)
    t1 = fila_emp(pa, E1)
    ok(t1 and t1[1] == '7' and '12.2 %' in t1[2] and '5 de 41' in t1[2] and t1[3:9] == ['7', '34', '1', '1', '1', '1'],
       'A8 Tabla por empresa en pantalla = base', ' | '.join(t1 or []))
    tot = fila_emp(pa, '')
    ok(tot and tot[1] == '9' and '5 de 51' in tot[2] and tot[4] == '44', 'A8 Renglón «Todas las empresas» = suma', ' | '.join(tot or []))
    ids = personas_lista(pa)
    ok(len(ids) == 9 and P['BENITO'] not in ids, 'Lista: 9 personas con pendientes; la persona en Baja no aparece', str(len(ids)))
    ok(chips(pa, P['ADELA']) == ['comprobante_domicilio:por_vencer', 'constancia_fiscal:alerta', 'ine:vencido'],
       'Lista: ADELA con INE vencida, comprobante por vencer y constancia con alerta', str(chips(pa, P['ADELA'])))
    ok('ine:falta' not in chips(pa, P['CESAR']) and 'constancia_fiscal:vencido' not in ''.join(chips(pa, P['HILDA'])) and 'constancia_fiscal' not in ''.join(chips(pa, P['HILDA'])),
       'Lista: CESAR (dos INE, una vigente) sin INE pendiente; HILDA sin constancia («no aplica» en su empresa)')
    ok(':sin_relacion' in ''.join(chips(pa, P['DIANA'])), 'Lista: DIANA marcada «Sin relación laboral vigente»')

    # Filtros
    pa.select_option('#xd-f-estado', 'vencido'); pa.wait_for_timeout(300)
    ok(personas_lista(pa) == [P['ADELA']], 'Filtro estado «Vencidos»: solo ADELA')
    pa.select_option('#xd-f-estado', ''); pa.select_option('#xd-f-empresa', E2); pa.wait_for_timeout(300)
    ok(sorted(personas_lista(pa)) == sorted(['0a100000-0000-4000-8000-000000000021', P['HILDA']]), 'Filtro empresa 2: GERARDO e HILDA')
    pa.select_option('#xd-f-empresa', ''); pa.select_option('#xd-f-categoria', 'fiscal'); pa.wait_for_timeout(300)
    ok(P['ADELA'] in personas_lista(pa) and all(c.startswith('constancia_fiscal') for p in personas_lista(pa) for c in chips(pa, p)),
       'Filtro categoría «Fiscal»: solo pendientes fiscales', str({p[-2:]: chips(pa, p) for p in personas_lista(pa)}))
    pa.select_option('#xd-f-categoria', ''); pa.fill('#xd-f-q', 'adela'); pa.wait_for_timeout(700)
    ok(personas_lista(pa) == [P['ADELA']], 'Búsqueda por nombre')
    pa.fill('#xd-f-q', ''); pa.wait_for_timeout(700)

    # Clic en una cifra de la tabla → filtra la lista
    pa.click(f'#xd-empresas tr[data-xd-empresa="{E1}"] [data-xd-estado="por_vencer"]'); pa.wait_for_timeout(400)
    ok(personas_lista(pa) == [P['ADELA']] and pa.input_value('#xd-f-estado') == 'por_vencer' and pa.input_value('#xd-f-empresa') == E1,
       'Clic en «Por vencer» de la empresa 1 aplica ese filtro')

    # A11 · CSV = filtro aplicado
    with pa.expect_download(timeout=10000) as dl:
        pa.click('#xd-csv')
    filas = list(csv.reader(io.StringIO(open(dl.value.path(), encoding='utf-8-sig').read())))
    ok(filas[0][:6] == ['Empresa', 'Proyecto', 'Número', 'Número interno', 'Nombre', 'Estatus'] and len(filas) == 2
       and filas[1][4] == 'ADELA PALACIOS GALVAN' and filas[1][9] == 'Por vencer' and filas[1][11] == '20',
       'A11 CSV con el filtro «Por vencer»: 1 fila (ADELA, comprobante, 20 días)', str(filas[1:]))
    pa.select_option('#xd-f-estado', ''); pa.select_option('#xd-f-empresa', ''); pa.wait_for_timeout(300)
    with pa.expect_download(timeout=10000) as dl:
        pa.click('#xd-csv')
    filas = list(csv.reader(io.StringIO(open(dl.value.path(), encoding='utf-8-sig').read())))[1:]
    esperadas = sum(len(p['pendientes']) for p in j['personas']) + sum(1 for p in j['personas'] if p['sin_relacion'])
    ok(len(filas) == esperadas == 48 and not any('BENITO' in f[4] for f in filas), 'A11 CSV sin filtros: una fila por persona y documento pendiente (48), sin la Baja', str(len(filas)))

    # A12 · Abrir expediente → ficha en la sección 09
    pa.click(f'#xd-personas tr[data-xd-persona="{P["ADELA"]}"] [data-xd-abrir]'); pa.wait_for_timeout(1800)
    ok(pa.is_visible('#modal-overlay') and pa.get_attribute('[data-detail-tab="expediente"]', 'class') and 'active' in pa.get_attribute('[data-detail-tab="expediente"]', 'class')
       and pa.is_visible('#exp-raiz [data-exp-tipo="ine"]'), 'A12 «Abrir expediente» abre la ficha de ADELA en la sección 09')
    pa.screenshot(path=f'{OUT}/b4_02_ficha_desde_expedientes.png')

    # A9 · B4 = ficha (conteos del resumen de la ficha)
    def ficha_cuentas(pg, persona):
        pg.evaluate("cerrarDetalleYa()"); pg.evaluate(f"abrirDetalle('{persona}', 'expediente')"); pg.wait_for_selector('#exp-resumen', timeout=10000); pg.wait_for_timeout(300)
        t = pg.inner_text('#exp-resumen')
        g = lambda pat: int((re.search(pat, t) or [0, '0'])[1])
        return {'faltan': g(r'(\d+) obligatorios? falta'), 'vencidos': g(r'(\d+) vencidos?'), 'por_vencer': g(r'(\d+) por vencer'), 'alerta': g(r'(\d+) con alerta')}
    def b4_cuentas(persona):
        p = next((x for x in j['personas'] if x['id'] == persona), {'pendientes': []})
        c = {'faltan': 0, 'vencidos': 0, 'por_vencer': 0, 'alerta': 0}
        for x in p['pendientes']: c[{'falta': 'faltan', 'vencido': 'vencidos', 'por_vencer': 'por_vencer', 'alerta': 'alerta'}[x['estado']]] += 1
        return c
    for nombre in ('ADELA', 'CESAR', 'JOSE', 'HILDA'):
        f, k = ficha_cuentas(pa, P[nombre]), b4_cuentas(P[nombre])
        ok(f == k, f'A9 {nombre}: el resumen de la ficha coincide con Expedientes', f'ficha {f} · B4 {k}')
    pa.evaluate("cerrarDetalleYa()")

    # A13 · Personal › Pendientes de RH › «Expediente incompleto o con vencimientos»
    pa.evaluate("cambiarPestana('lista')"); pa.wait_for_timeout(500)
    pa.evaluate("document.getElementById('filtro-estatus').value = ''")
    if not pa.is_visible('#filtro-pendiente'): pa.click('#per-mas'); pa.wait_for_timeout(300)
    pa.select_option('#filtro-pendiente', 'expediente'); pa.wait_for_timeout(1500)
    vistos = pa.evaluate("filtrarYOrdenarPersonal().map(p => p.id)")
    ok(sorted(vistos) == sorted(p['id'] for p in j['personas']), 'A13 Filtro de Personal = personas de Expedientes', f'{len(vistos)} personas')
    pa.screenshot(path=f'{OUT}/b4_03_personal_filtro.png')

    # Resumen › Operación: renglón propio; el contador «Pendientes» no cambia
    pa.evaluate("cambiarPestana('resumen'); cambiarVistaResumen('operacion')"); pa.wait_for_timeout(1200)
    pa.evaluate("document.getElementById('res-sec-pendientes').open = true"); pa.wait_for_timeout(300)
    renglon = pa.inner_text('#resumen-expedientes')
    dash_con = pa.inner_text('#dash-pendientes')
    ok('9 personas con pendientes' in renglon and '44 obligatorios faltan' in renglon, 'Resumen › Operación: renglón «Expedientes» con sus cifras', renglon.replace('\n', ' ')[:110])
    pa.screenshot(path=f'{OUT}/b4_04_resumen.png', full_page=True)
    pa.click('#xd-ir-expedientes'); pa.wait_for_timeout(800)
    ok(pa.is_visible('#panel-expedientes'), '«Ver Expedientes ›» lleva a la pantalla')
    errores['admin'] = pa.errores; ca.close()

    # Interruptor apagado: sin menú, sin opción en Personal, sin renglón; el contador «Pendientes» es el mismo
    apagado = os.path.join(OUT, 'index_b4_apagado.html')
    src = open(HTML, encoding='utf-8').read()
    assert src.count('const PENDIENTES_DOC_ACTIVO = true;') == 1
    open(apagado, 'w', encoding='utf-8').write(src.replace('const PENDIENTES_DOC_ACTIVO = true;', 'const PENDIENTES_DOC_ACTIVO = false;'))
    for f in os.listdir(os.path.dirname(os.path.abspath(HTML))):
        if f.endswith('.js'): shutil.copy(os.path.join(os.path.dirname(os.path.abspath(HTML)), f), OUT)
    # B9: supabase-js se aloja en vendor/ junto a index.html; la copia necesita la misma carpeta al lado.
    if os.path.isdir(os.path.join(os.path.dirname(os.path.abspath(HTML)), 'vendor')):
        shutil.copytree(os.path.join(os.path.dirname(os.path.abspath(HTML)), 'vendor'), os.path.join(OUT, 'vendor'), dirs_exist_ok=True)
    cx, px = abrir(b, 'admin', html=apagado)
    px.evaluate("cambiarPestana('resumen'); cambiarVistaResumen('operacion')"); px.wait_for_timeout(1200)
    ok(not px.is_visible('nav.tabs button[data-tab="expedientes"]') and px.query_selector('#filtro-pendiente option[value="expediente"]') is None
       and px.inner_text('#resumen-expedientes').strip() == '' and px.evaluate("typeof window.BH_expedientes") == 'undefined',
       'Interruptor PENDIENTES_DOC_ACTIVO = false: sin menú, sin opción en Personal y sin renglón')
    ok(px.inner_text('#dash-pendientes') == dash_con, 'El contador «Pendientes» existente es el mismo con y sin B4', f'{dash_con}')
    errores['apagado'] = px.errores; cx.close()

    # Nómina
    cn, pn = abrir(b, 'nomina'); ir_expedientes(pn)
    ok(len(personas_lista(pn)) == 9, 'Nómina ve Expedientes con las mismas 9 personas')
    errores['nomina'] = pn.errores; cn.close()

    # ---------------- A14 · Celular 390 px ----------------
    cm, pm = abrir(b, 'admin', ancho=390, alto=844); ir_expedientes(pm)
    sin_desborde = pm.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1 && document.querySelector('#panel-expedientes').scrollWidth <= window.innerWidth + 1")
    pm.screenshot(path=f'{OUT}/b4_05_celular.png', full_page=False)
    pm.evaluate("document.getElementById('xd-titulo-lista').scrollIntoView()"); pm.wait_for_timeout(300)
    pm.screenshot(path=f'{OUT}/b4_06_celular_lista.png', full_page=False)
    tarjetas = pm.evaluate("getComputedStyle(document.querySelector('#xd-personas tr[data-xd-persona]')).display")
    ok(sin_desborde and tarjetas == 'block', 'A14 Celular 390 px: sin desbordes y la lista en tarjetas', f'{sin_desborde} {tarjetas}')
    errores['celular'] = pm.errores; cm.close()

    todos = {k: v for k, v in errores.items() if v}
    ok(not todos, 'A14 Sin errores de JavaScript (Administrador, Nómina, Coordinador, Consulta, celular, interruptor apagado)', str(todos)[:200])

    # ---------------- Volumen (~500 personas) ----------------
    psql("""begin; set local session_replication_role = replica;
      insert into public.personal (id, tenant_id, nombre_completo, empresa_id, estatus, empleado_id)
      select ('0a900000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, '0a000000-0000-4000-8000-000000000001', 'ZZ VOLUMEN ' || g,
             case when g % 2 = 0 then '0c000000-0000-4000-8000-000000000001' else '0c000000-0000-4000-8000-000000000002' end::uuid,
             case when g % 25 = 0 then 'Baja' else 'Activo' end, 'VOL-' || g from generate_series(1, 500) g;
      insert into public.relaciones_laborales (id, tenant_id, personal_id, empresa_id, fecha_ingreso, estado)
      select gen_random_uuid(), p.tenant_id, p.id, p.empresa_id, public.hoy_mx() - 100, 'vigente' from public.personal p where p.nombre_completo like 'ZZ VOLUMEN %';
      do $v$ declare x record; d uuid; v uuid; begin
        for x in select p.id, p.tenant_id, p.empresa_id, t.id tipo, t.clave, row_number() over () n
                   from public.personal p join public.doc_tipos t on t.tenant_id = p.tenant_id and t.clave in ('ine','curp','nss','comprobante_domicilio')
                  where p.nombre_completo like 'ZZ VOLUMEN %' loop
          d := gen_random_uuid(); v := gen_random_uuid();
          insert into public.documentos (id, tenant_id, personal_id, empresa_id, tipo_id, fecha_vencimiento)
          values (d, x.tenant_id, x.id, x.empresa_id, x.tipo, case when x.clave in ('ine','comprobante_domicilio') then public.hoy_mx() + ((x.n % 200) - 40)::int end);
          insert into public.documento_versiones (id, tenant_id, documento_id, numero, nombre_original, mime_declarado, tamano_declarado, estado_archivo, subida_expira_en, sha256, tamano_bytes, confirmado_en)
          values (v, x.tenant_id, d, 1, 'v.pdf', 'application/pdf', 100, case when x.n % 97 = 0 then 'modificado' else 'disponible' end, now(), repeat('a', 64), 100, now());
          update public.documentos set version_vigente_id = v where id = d;
        end loop; end $v$;
      commit;""")
    psql("analyze")   # en Supabase las estadísticas se mantienen solas (autovacuum); aquí se fuerzan tras la carga masiva
    n_pers = psql("select count(*) from public.personal where coalesce(estatus,'Activo') <> 'Baja'")
    n_docs = psql("select count(*) from public.documentos")
    t0 = time.time(); jv = b4('admin'); t_sql = time.time() - t0
    import urllib.request
    req = urllib.request.Request('http://localhost:3010/rpc/doc_pendientes', data=b'{}', method='POST',
                                 headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + jwt(U['admin'])})
    t0 = time.time(); cuerpo = urllib.request.urlopen(req, timeout=30).read(); t_api1 = time.time() - t0
    tiempos = []
    for _ in range(5):
        t0 = time.time(); urllib.request.urlopen(req, timeout=30).read(); tiempos.append(time.time() - t0)
    t_api = sorted(tiempos)[2]
    cv, pv = abrir(b, 'admin')
    t0 = time.time(); ir_expedientes(pv); t_ui = time.time() - t0
    nlista = pv.inner_text('#xd-titulo-lista')
    pv.click('#xd-mas'); pv.wait_for_timeout(300)
    filas_tras_mas = len(personas_lista(pv))
    pv.screenshot(path=f'{OUT}/b4_07_volumen.png')
    ok(t_api < 1.0 and t_ui < 3.0 and len(cuerpo) < 2_000_000 and filas_tras_mas == 200,
       'Volumen: ~500 personas más: una llamada a la API, pantalla paginada de 100 en 100',
       f'personas vigentes {n_pers} · documentos {n_docs} · personas con pendientes {len(jv["personas"])} · API 1ª llamada {t_api1*1000:.0f} ms, mediana de 5 {t_api*1000:.0f} ms · '
       f'{len(cuerpo)/1024:.0f} KB · pantalla (incluye 400 ms de espera fija) {t_ui*1000:.0f} ms · {nlista}')
    errores['volumen'] = pv.errores; cv.close()
    ok(not pv.errores, 'Volumen sin errores de JavaScript', str(pv.errores)[:150])
    b.close()

total = len(res); malas = [r for r in res if not r[1]]
print(f'\nRESULTADO: {total - len(malas)} de {total} OK')
for n_, _, d in malas: print('  FALLA:', n_, d)
