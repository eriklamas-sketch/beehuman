"""Frente visual de Incidencias (29/30-nov-2026) · Pruebas de aceptación en pantalla contra la base LOCAL
(Postgres + PostgREST en :3010) con datos FICTICIOS. Reutiliza la preparación de ui_b1.py.
Criterios (propuesta aprobada el 28-nov y autorización del 29-nov):
  V1  Encabezado del periodo con franja de cierre (hojas, firma de Nómina, pendientes), igual en Hojas y Concentrado.
  V2  Hojas: tablero ordenado por bloqueo; pendientes visibles; sin botón de procesar; acceso «Ir al cierre en Concentrado».
  V3  Hoja enviada: Importes primero, agrupados por persona, bloqueos primero; cálculo como 2.ª línea; captura y bitácora
      plegables; devolver al final.
  V4  Concentrado: pendientes antes del cierre; cierre en 3 pasos (firmar, exportar, procesar); cada botón deshabilitado dice por qué.
  V5  Estados de firma en la franja: falta, vigente, invalidada; procesar solo con todo completo (misma RPC y condición).
  V6  Hallazgo 1: «Agregar rápido» rellena el formulario y lo dice; no guarda nada.
  V7  Hallazgo 2: en la hoja del coordinador, los totales se distinguen como «Total» (solo lectura) y llevan a su pestaña.
  V8  Hallazgo 3: la rueda del mouse no cambia una casilla numérica enfocada (coordinador e importes de Nómina).
  V9  Celular (390 px) sin desplazamiento horizontal; sin errores de JavaScript.
Uso: python3 ui_visual_incidencias.py <index.html> <carpeta_capturas>"""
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
insert into public.clasificaciones_personal (id, tenant_id, nombre, activo) values ('0f000000-0000-4000-8000-000000000002','{T}','EFECTIVO',true);
insert into public.personal_registros_pago (tenant_id, personal_id, relacion_laboral_id, clasificacion_id, periodicidad_id, sueldo, modalidad_sueldo, dias_periodo, fecha_inicio, empresa_id)
 select '{T}', '{P['ADELA']}', rl.id, '0f000000-0000-4000-8000-000000000002', '0e000000-0000-4000-8000-000000000007', 700, 'neto', 7, '2025-01-01', '{E1}'
 from public.relaciones_laborales rl where rl.personal_id = '{P['ADELA']}';
update public.inc_parametros set responsable_nomina_user = '{U['nomina']}', responsable_rh_user = '{U['rh']}' where empresa_id = '{E1}';
insert into public.inc_conceptos (id, tenant_id, empresa_id, nombre, abreviatura, unidad, tipo, modo, tarifa, factor, orden) values
 ('0e300000-0000-4000-8000-000000000001','{T}','{E1}','Horas extra','HE','horas','horas_extra','beehuman',null,2,1),
 ('0e300000-0000-4000-8000-000000000002','{T}','{E1}','Turno nocturno','T','turnos','turno','tarifa',700,null,2)""", replica=True)
HE, TN = '0e300000-0000-4000-8000-000000000001', '0e300000-0000-4000-8000-000000000002'
PER = sql(f"select public.inc_crear_periodo('{E1}','0e000000-0000-4000-8000-000000000007','2026-11-02','2026-11-08')", 'nomina')
H = sql(f"select public.inc_abrir_hoja('{PER}')", 'coord')
sql(f"""insert into public.inc_cantidades (hoja_id, personal_id, fecha, concepto_id, cantidad) values
 ('{H}','{P['ADELA']}','2026-11-02','{HE}',2), ('{H}','{P['BENITO']}','2026-11-02','{HE}',2),
 ('{H}','{P['FABIOLA']}','2026-11-03','{HE}',2), ('{H}','{P['CESAR']}','2026-11-04','{TN}',1)""", 'coord')
sql(f"insert into public.inc_celdas (hoja_id, personal_id, fecha, codigo) values ('{H}','{P['CESAR']}','2026-11-05','F')", 'coord')
sql(f"select public.inc_enviar_hoja('{H}', 'Semana normal, una falta')", 'coord')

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
with sync_playwright() as p:
    b = p.chromium.launch()
    # ============ V1–V2 · Hojas ============
    ctx, pg = abrir(b, 'nomina'); periodo_rev(pg)
    celdas = pg.eval_on_selector_all('#inc-franja [data-franja]', 'els => els.map(e => e.dataset.franja + ": " + e.innerText.replace(/\\s+/g," ").trim())')
    ok([c.split(':')[0] for c in celdas] == ['hojas', 'firma', 'pendientes'], 'V1 Franja de cierre con tres celdas en orden (hojas, firma, pendientes)', ' | '.join(celdas))
    ok('1 de 2 hojas enviadas' in celdas[0] and 'EDER' in celdas[0], 'V1 Celda Hojas: «1 de 2 hojas enviadas» y quién falta', celdas[0][:120])
    ok('Falta la firma' in celdas[1], 'V1 Celda Firma: sin firma de Nómina', celdas[1][:80])
    ok('impide' in celdas[2] and 'alerta' in pg.get_attribute('[data-franja="pendientes"]', 'class'), 'V1 Celda Pendientes en rojo con «N impiden firmar · M impiden solo procesar»', celdas[2][:100])
    estados = pg.eval_on_selector_all('#inc-r-tablero tbody tr', 'els => els.map(e => e.dataset.estado)')
    ok(estados == ['sin_abrir', 'enviada'], 'V2 Tablero ordenado por bloqueo (sin abrir antes que enviada)', str(estados))
    ok(pg.query_selector('#inc-r-proc') is None and pg.query_selector('#inc-r-ir-cierre') is not None and pg.query_selector('#inc-r-faltantes li') is not None,
       'V2 Hojas: pendientes listados, sin botón de procesar y con «Ir al cierre en Concentrado»')
    pg.screenshot(path=f'{OUT}/v01_hojas_nomina_sin_firma.png', full_page=True)
    # ============ V3 · Hoja enviada ============
    pg.click('#inc-r-tablero [data-rev-hoja]'); espera(pg, 1200)
    cab = pg.eval_on_selector_all('#inc-r-importes thead th', 'els => els.map(e => e.textContent.trim())')
    ok(cab == ['Concepto', 'Esquema de pago', 'Cantidad', 'Valor por hora', 'Sugerido', 'Final', 'Estado', 'Acción'], 'V3 Columnas de importes', ' | '.join(cab))
    pos = orden_dom(pg, ['#inc-r-firmas', '#inc-r-importes', '#inc-r-captura-sec', '#inc-r-devolver-panel'])
    ok(all(x >= 0 for x in pos) and pos == sorted(pos), 'V3 Orden: firmas → Importes → Captura (plegable) → Devolver al final', str(pos))
    ok(pg.get_attribute('#inc-r-captura-sec', 'open') is not None, 'V3 La captura enviada se muestra abierta y se puede plegar')
    grupos = pg.evaluate("""() => { const out = {}; let act = null;
      for (const tr of document.querySelectorAll('#inc-r-importes tbody tr')) { if (tr.dataset.persona) { act = tr.dataset.persona; out[act] = []; } else if (tr.dataset.linea) out[act].push(tr.dataset.origen); }
      return out; }""")
    rango = {'sin_sueldo': 0, 'por_asignar': 0, 'pendiente': 1}
    ok(grupos and all([rango.get(o, 2) for o in v] == sorted(rango.get(o, 2) for o in v) for v in grupos.values()),
       'V3 Dentro de cada persona, primero lo que bloquea', json.dumps(grupos)[:200])
    ok(pg.query_selector('#inc-r-importes td.inc-imp-concepto [data-calculo]') is not None, 'V3 El cálculo va como segunda línea bajo el concepto')
    ok(pg.query_selector('#inc-r-importes tr.inc-persona .inc-pers-badges') is not None, 'V3 El encabezado de cada persona lleva las insignias de sus estados')
    pg.screenshot(path=f'{OUT}/v02_hoja_enviada.png', full_page=True)
    # ============ V8 · rueda en importes de Nómina ============
    fin = pg.query_selector('[data-final]')
    if fin:
        sel = f'[data-final="{fin.get_attribute("data-final")}"]'
        v, foco = rueda(pg, sel, '150')
        ok(v == '150' and not foco, 'V8 Importe de Nómina: la rueda del mouse no lo cambia (se quita el foco)', f'valor={v} foco={foco}')
    # ============ V4 · Concentrado ============
    pg.click('#inc-r-volver'); espera(pg, 1000)
    pg.click('#inc-r-ir-cierre'); pg.wait_for_selector('#inc-c', timeout=15000); espera(pg, 1000)
    pos = orden_dom(pg, ['#inc-franja', '#inc-c-pendientes', '#inc-c-cierre', '#inc-c-filtros'])
    ok(all(x >= 0 for x in pos) and pos == sorted(pos), 'V4 Orden: franja → pendientes → cierre → tabla por persona', str(pos))
    pasos = pg.eval_on_selector_all('#inc-c-cierre [data-paso]', 'els => els.map(e => e.dataset.paso)')
    ok(pasos == ['firmar', 'exportar', 'procesar'], 'V4 Cierre en 3 pasos en orden', str(pasos))
    ok(pg.is_disabled('#inc-r-proc') and 'Primero resuelve' in texto(pg, '#inc-r-proc-razon'), 'V4 «Marcar como procesado» deshabilitado y dice por qué', texto(pg, '#inc-r-proc-razon'))
    ok(pg.is_disabled('#inc-r-firmar-per') and 'Primero resuelve' in texto(pg, '#inc-c-firma'), 'V4 «Firmar» deshabilitado y dice por qué')
    ok(pg.query_selector('#inc-c-exp-pre') is not None and 'no es requisito' in texto(pg, '[data-paso="exportar"]'), 'V4 Exportar: preliminar disponible; no es requisito para procesar')
    pg.screenshot(path=f'{OUT}/v03_concentrado_con_pendientes.png', full_page=True)
    errores += pg.errores; ctx.close()

    # ============ V7–V8 · hoja del coordinador (EDER abre su hoja) ============
    HE2 = sql(f"select public.inc_abrir_hoja('{PER}')", 'eder')
    ctx, pg = abrir(b, 'eder'); incidencias(pg); espera(pg, 800)
    pg.click(f'[data-inc-hoja="{HE2}"]'); espera(pg, 1500)
    ths = pg.eval_on_selector_all('#inc-tabla th.inc-th-total, table th.inc-th-total', 'els => els.map(e => e.innerText.replace(/\\s+/g," ").trim())')
    ok(len(ths) >= 1 and all(t.startswith('Total') for t in ths) and 'solo suman la semana' in texto(pg, '.inc-leyenda'), 'V7 Totales marcados «Total» (solo lectura) con leyenda', str(ths))
    pg.screenshot(path=f'{OUT}/v04_hoja_coordinador_asistencia.png', full_page=True)
    pg.click('th.inc-th-total'); espera(pg, 600)
    num = pg.query_selector('#panel-incidencias input[type="number"]')
    ok(num is not None and pg.query_selector('button[data-inc-v].activo') and 'Asistencia' not in texto(pg, 'button[data-inc-v].activo'),
       'V7 Pulsar un total abre la pestaña de captura de ese concepto', texto(pg, 'button[data-inc-v].activo'))
    if num:
        sel = '#panel-incidencias input[type="number"]'
        v, foco = rueda(pg, sel, '150')
        ok(v == '150' and not foco, 'V8 Casilla del coordinador: la rueda del mouse no cambia 150', f'valor={v} foco={foco}')
    pg.screenshot(path=f'{OUT}/v05_hoja_coordinador_concepto.png', full_page=True)
    errores += pg.errores; ctx.close()

    # ============ V6 · Agregar rápido ============
    ctx, pg = abrir(b, 'admin'); incidencias(pg); pg.click('[data-inc-vista="config"]'); espera(pg, 1200)
    antes = sql("select count(*) from public.inc_conceptos")
    pg.click('[data-inc-plantilla]'); espera(pg, 600)
    m = texto(pg, '#inc-c-msg-con')
    ok('Todavía no se guarda' in m and 'Agregar concepto' in m and sql("select count(*) from public.inc_conceptos") == antes and 'Rellenar el formulario' in texto(pg, '#inc-vista'),
       'V6 La plantilla solo rellena el formulario, lo dice y no crea el concepto', m[:120])
    pg.screenshot(path=f'{OUT}/v06_config_plantilla.png', full_page=True)
    errores += pg.errores; ctx.close()

    # ============ V5 · estados de firma y procesado ============
    sql(f"select public.inc_enviar_hoja('{HE2}')", 'eder')
    sql(f"select public.inc_capturar_sueldo_manual('{PER}', '{P['FABIOLA']}', 400)", 'nomina')
    sql(f"select public.inc_aceptar_sugeridos(v.id) from public.inc_versiones v join public.inc_hojas h on h.id = v.hoja_id and v.numero = h.version_actual where h.periodo_id = '{PER}'", 'nomina')
    for hh in (H, HE2): sql(f"select public.inc_firmar_hoja('{hh}','rh')", 'rh')
    sql(f"select public.inc_firmar_periodo('{PER}', public.inc_firma_periodo_estado('{PER}')->'huella_actual'->>'total')", 'nomina')
    ctx, pg = abrir(b, 'nomina'); periodo_rev(pg)
    f = texto(pg, '[data-franja="firma"]'); pe = texto(pg, '[data-franja="pendientes"]')
    ok('Vigente' in f and 'Sin pendientes' in pe, 'V5 Firma vigente y sin pendientes en la franja', f[:60] + ' / ' + pe[:60])
    pg.click('#inc-r-ir-cierre'); pg.wait_for_selector('#inc-c', timeout=15000); espera(pg, 1000)
    ok('hecho' in pg.get_attribute('[data-paso="firmar"]', 'class') and not pg.is_disabled('#inc-r-proc') and pg.query_selector('#inc-c-exp-of') is not None,
       'V5 Paso 1 hecho, Excel oficial disponible y procesar habilitado')
    pg.screenshot(path=f'{OUT}/v07_concentrado_listo.png', full_page=True)
    # invalidar: un ajuste después de firmar
    lid = sql(f"select i.id from public.inc_importes i join public.inc_versiones v on v.id = i.version_id join public.inc_hojas h on h.id = v.hoja_id where h.periodo_id = '{PER}' and i.final is not null order by i.id limit 1")
    sql(f"select public.inc_decidir_importe('{lid}', (select final from public.inc_importes where id = '{lid}') + 1, 'Prueba visual: invalidar firma')", 'nomina')
    pg.reload(); pg.wait_for_selector('#app-content', state='visible', timeout=20000); espera(pg, 1200); periodo_rev(pg)
    ok('Invalidada' in texto(pg, '[data-franja="firma"]') and 'alerta' in pg.get_attribute('[data-franja="firma"]', 'class'), 'V5 Firma invalidada visible en la franja', texto(pg, '[data-franja="firma"]')[:90])
    pg.screenshot(path=f'{OUT}/v08_hojas_firma_invalidada.png', full_page=True)
    pg.click('#inc-r-ir-cierre'); pg.wait_for_selector('#inc-c', timeout=15000); espera(pg, 1000)
    ok(pg.is_disabled('#inc-r-proc'), 'V5 Con la firma invalidada no se puede procesar')
    pg.click('#inc-c-firma #inc-r-firmar-per'); espera(pg, 1500)
    ok(not pg.is_disabled('#inc-r-proc'), 'V5 Al volver a firmar, procesar se habilita')
    pg.click('#inc-r-proc'); espera(pg, 1800)
    ok(pg.query_selector('#inc-c-procesado') is not None and pg.query_selector('#inc-r-proc') is None
       and sql(f"select procesado_en is not null from public.inc_periodos where id='{PER}'") == 't', 'V5 Procesado con la misma RPC; el paso 3 lo confirma', texto(pg, '[data-paso="procesar"]')[:80])
    pg.screenshot(path=f'{OUT}/v09_concentrado_procesado.png', full_page=True)
    pg.click('#inc-r-pestanas [data-r-pest="hojas"]'); pg.wait_for_selector('#inc-r-tablero', timeout=15000); espera(pg, 800)
    ok('Periodo procesado' in texto(pg, '[data-franja="pendientes"]') and pg.query_selector('#inc-r-ir-cierre') is None, 'V5 Hojas de un periodo procesado: sin acceso al cierre')
    errores += pg.errores; ctx.close()

    # ============ V9 · celular ============
    ctx, pg = abrir(b, 'nomina', 390, 844); periodo_rev(pg)
    a1 = sin_desborde(pg); pg.screenshot(path=f'{OUT}/v10_celular_hojas.png', full_page=True)
    pg.click('#inc-r-pestanas [data-r-pest="concentrado"]'); pg.wait_for_selector('#inc-c', timeout=15000); espera(pg, 1000)
    a2 = sin_desborde(pg); pg.screenshot(path=f'{OUT}/v11_celular_concentrado.png', full_page=True)
    pg.click('#inc-r-pestanas [data-r-pest="hojas"]'); espera(pg, 1000); pg.click('#inc-r-tablero [data-rev-hoja]'); espera(pg, 1200)
    a3 = sin_desborde(pg); pg.screenshot(path=f'{OUT}/v12_celular_hoja.png', full_page=True)
    ok(all(x[0] <= x[1] + 1 for x in (a1, a2, a3)), 'V9 Celular 390 px: Hojas, Concentrado y hoja enviada sin desplazamiento horizontal', str([a1, a2, a3]))
    errores += pg.errores; ctx.close()
    ok(not errores, 'V9 Sin errores de JavaScript', str(errores[:3]))
    b.close()

print(f"\nRESULTADO: {sum(1 for r in res if r[1])} OK · {sum(1 for r in res if not r[1])} FALLA")
