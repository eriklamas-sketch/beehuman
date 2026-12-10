"""B3 · Pruebas de aceptación de la PANTALLA del expediente, contra la base LOCAL bhui (Postgres + PostgREST :3010)
con B1 + B2 + B3 y datos FICTICIOS, la lógica REAL de la Edge Function «archivos» (servidor_local_archivos.ts, :3030)
y un Storage simulado. Ninguna llamada sale a Supabase: Playwright intercepta *.supabase.co y lo demás se bloquea.
Criterios definidos ANTES de ejecutar (9-dic-2026):
  E1  Solo Administrador y Nómina ven «09 Expediente»; Coordinador y Consulta no pueden leer el expediente.
      Configuración › Documentos del expediente: solo Administrador.
  E2  Sin tipos: el Administrador carga la plantilla sugerida desde la ficha; Nómina ve que debe pedirlo.
  E3  Subir un PDF: exige el vencimiento cuando el tipo lo pide; queda «Entregado», versión 1, y el SHA-256 guardado
      coincide con el archivo; historial con autor.
  E4  Nueva versión: la v2 es la vigente y la v1 se conserva en el historial.
  E5  Un archivo que dice ser PDF pero no lo es: rechazado con su motivo, el objeto se elimina y no cuenta como entregado.
  E6  Más de 10 MB o formato no permitido: se detiene en el navegador, sin llamar a la función ni crear versiones.
  E7  Ver y Descargar: enlace temporal con el archivo correcto; cada uso queda en el historial.
  E8  Verificar: íntegro → mensaje correcto; alterado fuera de BeeHuman → «Archivo alterado» sin Ver/Descargar;
      borrado → «Archivo no disponible»; una versión nueva lo resuelve.
  E9  Contrato: se liga a la relación laboral vigente; firma con fecha; vencimiento → «Por vencer» / «Vencido».
  E10 Anular: solo el Administrador, motivo obligatorio; se conserva con su historial.
  E11 Relación de baja: solo admite documentos de baja (los demás de la relación no se ofrecen).
  E12 Configuración: alta de tipo, regla por empresa «No aplica» (se oculta en el expediente) y desactivar.
  E13 Tomar foto: la foto se reduce a JPG (≤ 2000 px) y se registra como cámara optimizada.
  E14 Celular (390 px) sin desbordes y sin errores de JavaScript en ningún recorrido.
  E15 El expediente no altera el aviso de «cambios sin guardar» de la ficha (sus acciones se guardan al momento).
  E16 Los avisos aparecen donde está la persona: dentro del formulario abierto o junto al documento, y a la vista.
Uso: python3 ui_expediente.py <index.html> <carpeta_capturas>"""
import sys, os, json, time, hmac, hashlib, base64, subprocess, io, re
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from PIL import Image

HTML, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
SUPABASE_JS = os.environ.get('SUPABASE_JS', '/home/claude/herramientas_prueba_bh/env/v21/node_modules/@supabase/supabase-js/dist/umd/supabase.js')
# Proyecto al que apunta el index.html probado (producción en la rama de trabajo, pruebas en la vista previa).
# TODO se intercepta: ninguna llamada sale a la red.
REF = re.search(r"https://([a-z0-9]{20})\.supabase\.co", open(HTML, encoding='utf-8').read()).group(1)
HOSTS = (f'{REF}.supabase.co', 'sflvpgkmtaxzogpgetxn.supabase.co')   # el proyecto del index y el de los enlaces del Storage local
SECRETO = b"beehuman-local-solo-pruebas-secreto-de-32-caracteres-o-mas"
T = '0a000000-0000-4000-8000-000000000001'; E1 = '0c000000-0000-4000-8000-000000000001'
U = {'admin': '0b000000-0000-4000-8000-000000000001', 'nomina': '0b000000-0000-4000-8000-000000000002',
     'coord': '0b000000-0000-4000-8000-000000000003', 'consulta': '0b000000-0000-4000-8000-000000000004'}
P = {'ADELA': '0a100000-0000-4000-8000-000000000011', 'BENITO': '0a100000-0000-4000-8000-000000000012'}
LOCAL = 'http://127.0.0.1:3030'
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
def estado_srv():
    import urllib.request
    return json.loads(urllib.request.urlopen(urllib.request.Request(LOCAL + '/_prueba/estado'), timeout=5).read())
def manipular(accion, clave):
    import urllib.request
    urllib.request.urlopen(urllib.request.Request(LOCAL + '/_prueba/' + accion, data=json.dumps({'clave': clave}).encode(), method='POST'), timeout=5).read()

res = []
def ok(c, n, d=''):
    res.append((n, bool(c), d)); print(('OK    ' if c else 'FALLA ') + n + (f'  [{d}]' if d else ''), flush=True)

# ---------------- archivos FICTICIOS de prueba ----------------
F = '/tmp/exp_ui_archivos'; os.makedirs(F, exist_ok=True)
def pdf(nombre, relleno):
    b = b'%PDF-1.4\n% BeeHuman prueba ' + relleno.encode() + b'\n' + b' ' * 2000 + b'\n%%EOF\n'
    open(f'{F}/{nombre}', 'wb').write(b); return f'{F}/{nombre}', hashlib.sha256(b).hexdigest()
INE1, INE1_SHA = pdf('ine_v1.pdf', 'ine uno'); INE2, INE2_SHA = pdf('ine_v2.pdf', 'ine dos'); INE3, _ = pdf('ine_v3.pdf', 'ine tres')
CONTRATO, _ = pdf('contrato.pdf', 'contrato'); BAJA, _ = pdf('renuncia.pdf', 'renuncia')
FALSO = f'{F}/falso.pdf'; open(FALSO, 'wb').write(b'<html><body>no soy un PDF</body></html>')
GRANDE = f'{F}/grande.pdf'; open(GRANDE, 'wb').write(b'%PDF-1.4\n' + b'0' * (10 * 1024 * 1024 + 10))
DOCX = f'{F}/contrato.docx'; open(DOCX, 'wb').write(b'PK\x03\x04 no permitido')
img = Image.new('RGB', (3000, 4000), (200, 210, 230))
for i in range(0, 3000, 50): img.paste((i % 255, 90, 160), (i, 0, i + 20, 4000))
FOTO = f'{F}/IMG_0001.jpg'; img.save(FOTO, 'JPEG', quality=95); FOTO_TAM = os.path.getsize(FOTO)
PNG = f'{F}/nss.png'; Image.new('RGB', (600, 400), (255, 255, 255)).save(PNG, 'PNG')

# ---------------- preparación de datos FICTICIOS ----------------
# BENITO: su relación laboral terminó (para E11).
sql(f"update public.relaciones_laborales set estado = 'baja', fecha_baja = '2026-11-30' where personal_id = '{P['BENITO']}'", replica=True)
# La migración precarga la plantilla en los clientes existentes: se quita aquí para probar el caso «sin tipos» (E2).
sql(f"delete from public.doc_tipos where tenant_id = '{T}'", replica=True)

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
            destino = None
            if u.path.startswith('/rest/v1/'): destino = 'http://localhost:3010/' + u.path[len('/rest/v1/'):]
            elif u.path == '/functions/v1/archivos': destino = LOCAL + '/archivos'
            elif u.path.startswith('/storage/v1/'): destino = LOCAL + '/storage/' + u.path[len('/storage/v1/'):]
            if destino:
                peticiones.append(f'{quien} {req.method} {u.path}')
                r = route.fetch(url=destino + (('?' + u.query) if u.query else ''))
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
    pg.goto('file://' + os.path.abspath(HTML))
    pg.wait_for_selector('#app-content', state='visible', timeout=20000); pg.wait_for_timeout(1500)
    return ctx, pg

def espera(pg, ms=700): pg.wait_for_timeout(ms)
def ficha(pg, persona):
    pg.evaluate(f"abrirDetalle('{P[persona]}', 'expediente')"); espera(pg, 1500)
def fila(pg, clave): return pg.locator(f'#exp-raiz [data-exp-tipo="{clave}"]')
def pill(pg, clave):
    el = pg.query_selector(f'#exp-raiz [data-exp-tipo="{clave}"] .exp-tipo-cab [data-exp-estado]')
    return el.get_attribute('data-exp-estado') if el else None
def msg(pg):
    pg.wait_for_function(JS_HAY('ok|err|info'), timeout=15000)
    return tuple(pg.evaluate(JS_MSG))
def esperar_msg(pg, ms=15000):
    pg.wait_for_function(JS_HAY('ok|err'), timeout=ms)
    return msg(pg)
# El aviso visible del expediente (dentro del formulario abierto o junto al documento de la última acción).
JS_MSG = """() => { const m = [...document.querySelectorAll('#exp-raiz .exp-msg')].find(x => /\\b(ok|err|info)\\b/.test(x.className));
  return m ? [m.className.replace('exp-msg', '').trim(), m.innerText.trim()] : null; }"""
def JS_HAY(c): return "() => [...document.querySelectorAll('#exp-raiz .exp-msg')].some(x => /\\b(" + c + ")\\b/.test(x.className))"
def msg_en(pg, contenedor):
    # ¿El aviso visible está dentro de «contenedor» y a la vista (dentro de la ventana del modal)?
    return pg.evaluate("""(sel) => { const m = [...document.querySelectorAll('#exp-raiz .exp-msg')].find(x => /\\b(ok|err|info)\\b/.test(x.className));
      const c = document.querySelector(sel); if (!m || !c || !c.contains(m)) return false;
      const r = m.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }""", contenedor)
def mas(pg, clave, acc):
    fila(pg, clave).locator('details.exp-mas summary').first.click(); espera(pg, 200)
    fila(pg, clave).locator(f'[data-exp-acc="{acc}"]').first.click(); espera(pg, 500)
def subir(pg, clave, archivo, venc=None, camara=False, boton='nuevo', mime=None):
    fila(pg, clave).locator(f'[data-exp-acc="{boton}"]').first.click(); espera(pg, 400)
    if venc is not None: pg.fill('#exp-f-venc', venc)
    sel = '#exp-f-camara' if camara else '#exp-f-archivo'
    if mime: pg.set_input_files(sel, files=[{'name': os.path.basename(archivo), 'mimeType': mime, 'buffer': open(archivo, 'rb').read()}])
    else: pg.set_input_files(sel, archivo)
    espera(pg, 900)
def doc_de(clave, persona='ADELA', campo='d.id', extra=''):
    return sql(f"select {campo} from public.documentos d join public.doc_tipos t on t.id = d.tipo_id where d.personal_id = '{P[persona]}' and t.clave = '{clave}' {extra} order by d.creado_en desc limit 1")
def vigente(clave, persona='ADELA', campo='v.numero'):
    return sql(f"select {campo} from public.documentos d join public.doc_tipos t on t.id = d.tipo_id join public.documento_versiones v on v.id = d.version_vigente_id where d.personal_id = '{P[persona]}' and t.clave = '{clave}' and d.estado = 'activo' order by d.creado_en desc limit 1")
def clave_obj(clave):
    return sql(f"select u.clave from public.documentos d join public.doc_tipos t on t.id = d.tipo_id join public.documento_ubicaciones u on u.version_id = d.version_vigente_id where d.personal_id = '{P['ADELA']}' and t.clave = '{clave}' and d.estado = 'activo' order by d.creado_en desc limit 1")
def eventos(clave):
    return sql(f"select string_agg(e.accion || '=' || e.n, ' ' order by e.accion) from (select accion, count(*) n from public.documento_eventos x where x.documento_id = (select d.id from public.documentos d join public.doc_tipos t on t.id = d.tipo_id where d.personal_id = '{P['ADELA']}' and t.clave = '{clave}' and d.estado = 'activo' order by d.creado_en desc limit 1) group by accion) e")
def hoy_mas(dias):
    return sql(f"select to_char(public.hoy_mx() + {dias}, 'DD/MM/YYYY')")

errores_js = {}
with sync_playwright() as p:
    b = p.chromium.launch()

    # ============ E1 / E2 · Nómina primero (sin tipos configurados) ============
    cn, pn = abrir(b, 'nomina'); ficha(pn, 'ADELA')
    ok(pn.is_visible('[data-detail-tab="expediente"]'), 'E1 Nómina ve la pestaña «09 Expediente»')
    txt = pn.inner_text('#exp-raiz')
    ok('Pide al Administrador' in txt and not pn.query_selector('#exp-cargar-plantilla'), 'E2 Nómina sin tipos: ve que debe pedirlo al Administrador (sin botón de plantilla)')
    pn.evaluate("cerrarDetalleYa()"); pn.evaluate("cambiarPestana('catalogos')"); espera(pn)
    ok(not pn.is_visible('#card-documentos') and not pn.is_visible('.catnav-item[data-catnav="documentos"]'), 'E1 Nómina no ve Configuración › Documentos del expediente')
    errores_js['nomina-1'] = pn.errores; cn.close()

    for rol in ('coord', 'consulta'):
        try: sql(f"select public.doc_expediente('{P['ADELA']}')", rol); leyo = True
        except RuntimeError as e: leyo = False; err = str(e)
        ok(not leyo and 'sin permiso' in err.lower(), f'E1 {rol}: la base le niega el expediente', err.strip().splitlines()[0][:90] if not leyo else 'LEYÓ')
        cx, px = abrir(b, rol)
        ok(not px.is_visible('[data-detail-tab="expediente"]'), f'E1 {rol}: no ve la pestaña del expediente')
        errores_js[rol] = px.errores; cx.close()

    # ============ E2 · Administrador carga la plantilla desde la ficha ============
    ca, pa = abrir(b, 'admin'); ficha(pa, 'ADELA')
    pa.screenshot(path=f'{OUT}/exp_00_sin_tipos.png', full_page=True)
    pa.click('#exp-cargar-plantilla'); m = esperar_msg(pa)
    n_tipos = pa.locator('#exp-raiz .exp-tipo').count()
    cats = pa.eval_on_selector_all('#exp-raiz .exp-cat', 'els => els.map(e => e.textContent.trim())')
    ok(m[0] == 'ok' and '15' in m[1], 'E2 Plantilla cargada desde la ficha', m[1])
    ok(n_tipos == 14 and cats == ['Identificación', 'Domicilio', 'Fiscal', 'Seguridad social', 'Relación laboral', 'Resguardos'],
       'E2 Expediente agrupado por categoría (14 tipos: la «Baja» solo aparece en relaciones terminadas)', f'{n_tipos} · {cats}')
    falta = pa.get_attribute('[data-exp-cuenta="falta"]', 'class') or ''
    ok('6 obligatorios faltan' in pa.inner_text('#exp-resumen') and 'exp-r-mal' in falta, 'E2 Resumen: 6 obligatorios faltan', pa.inner_text('#exp-resumen').replace('\n', ' · '))
    ok(pill(pa, 'ine') == 'falta' and pill(pa, 'acta_nacimiento') == 'sin_cargar', 'E2 Estados iniciales: obligatorio «Falta», opcional «Sin cargar»')

    # ============ E3 · Subir PDF con vencimiento obligatorio ============
    subir(pa, 'ine', INE1)
    pa.click('#exp-f-subir'); m = msg(pa)
    ok(m[0] == 'err' and 'vencimiento' in m[1] and doc_de('ine') == '', 'E3 Sin vencimiento: se detiene antes de registrar nada', m[1])
    pa.wait_for_timeout(500)
    ok(msg_en(pa, '#exp-caja-subir'), 'E16 El aviso de validación aparece dentro del formulario de carga y a la vista')
    pa.fill('#exp-f-venc', '31/12/2030'); pa.click('#exp-f-subir'); m = esperar_msg(pa)
    sha_db = vigente('ine', campo='v.sha256')
    ok(m[0] == 'ok' and pill(pa, 'ine') == 'entregado' and vigente('ine') == '1', 'E3 INE subida: «Entregado», versión 1', m[1])
    ok(sha_db == INE1_SHA and any(o['sha256'] == INE1_SHA for o in estado_srv()['objetos']), 'E3 SHA-256 guardado = archivo local = objeto almacenado', sha_db[:16])
    ok(doc_de('ine', campo='d.fecha_vencimiento') == '2030-12-31', 'E3 Vencimiento guardado (31/12/2030)')
    ok(eventos('ine') == 'confirmar=1 crear=1 preparar_subida=1', 'E3 Historial: crear, preparar y confirmar', eventos('ine'))
    pa.screenshot(path=f'{OUT}/exp_01_ine_entregada.png', full_page=True)

    # ============ E4 · Nueva versión ============
    subir(pa, 'ine', INE2, boton='version'); pa.click('#exp-f-subir'); m = esperar_msg(pa)
    ok(m[0] == 'ok' and vigente('ine') == '2' and vigente('ine', campo='v.sha256') == INE2_SHA, 'E4 Nueva versión: la v2 es la vigente', m[1])
    mas(pa, 'ine', 'historial'); pa.wait_for_selector('#exp-h-versiones', timeout=8000)
    hv = pa.inner_text('#exp-h-versiones'); he = pa.inner_text('#exp-h-eventos')
    ok('Versión 2' in hv and 'Versión 1' in hv and 'vigente' in hv and 'admin@demo.invalid' in he and 'Nueva versión' in he,
       'E4 Historial: v1 conservada, v2 vigente, autor y «Nueva versión»')
    pa.screenshot(path=f'{OUT}/exp_02_historial.png', full_page=True)
    pa.click('#exp-caja-historial [data-exp-cancelar]'); espera(pa, 300)

    # ============ E5 · Archivo falso ============
    antes = len(estado_srv()['objetos'])
    subir(pa, 'curp', FALSO, mime='application/pdf'); pa.click('#exp-f-subir'); m = esperar_msg(pa)
    est = sql(f"select v.estado_archivo || '|' || coalesce(v.rechazo_motivo,'') from public.documento_versiones v join public.documentos d on d.id = v.documento_id join public.doc_tipos t on t.id = d.tipo_id where d.personal_id = '{P['ADELA']}' and t.clave = 'curp'")
    ok(m[0] == 'err' and 'no es PDF' in m[1] and est.startswith('rechazado|'), 'E5 Falso PDF: rechazado con su motivo', m[1][:90])
    ok(len(estado_srv()['objetos']) == antes and pill(pa, 'curp') == 'falta', 'E5 Objeto eliminado y la CURP sigue en «Falta»')

    # ============ E6 · Límites en el navegador ============
    n_ver = sql("select count(*) from public.documento_versiones"); n_pet = len(peticiones)
    subir(pa, 'comprobante_domicilio', GRANDE, venc='31/12/2026'); m = msg(pa)
    ok(m[0] == 'err' and '10 MB' in m[1] and pa.is_disabled('#exp-f-subir'), 'E6 Más de 10 MB: detenido en el navegador', m[1])
    pa.set_input_files('#exp-f-archivo', files=[{'name': 'contrato.docx', 'mimeType': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'buffer': open(DOCX, 'rb').read()}]); espera(pa, 500)
    m = msg(pa)
    ok(m[0] == 'err' and 'Formato no permitido' in m[1], 'E6 Word: formato no permitido', m[1])
    ok(sql("select count(*) from public.documento_versiones") == n_ver and not any('archivos' in x for x in peticiones[n_pet:]),
       'E6 Sin llamadas a la función ni versiones nuevas')
    pa.click('#exp-caja-subir [data-exp-cancelar]'); espera(pa, 300)

    # ============ E7 · Ver y descargar ============
    vistas = []
    ca.on('response', lambda r: vistas.append((r.url, r.status)) if '/object/sign/expedientes/' in r.url else None)
    with ca.expect_page(timeout=10000) as nueva:
        fila(pa, 'ine').locator('[data-exp-acc="ver"]').first.click()
    pv = nueva.value; pv.wait_for_timeout(2000)
    # Chromium sin pantalla no tiene visor de PDF: la pestaña nueva recibe el archivo (200) aunque no lo dibuje.
    ok(any(st == 200 and 'token=' in u and 'download=' not in u for u, st in vistas), 'E7 «Ver» abre el enlace temporal (60 s) en otra pestaña y recibe el archivo', str([(urlparse(u).path[-24:], st) for u, st in vistas])[:90])
    pv.close()
    with pa.expect_download(timeout=10000) as dl:
        fila(pa, 'ine').locator('[data-exp-acc="descargar"]').first.click()
    ruta = dl.value.path(); bajado = hashlib.sha256(open(ruta, 'rb').read()).hexdigest()
    ok(bajado == INE2_SHA and dl.value.suggested_filename == 'ine_v2.pdf', 'E7 «Descargar»: el archivo bajado es la v2 exacta, con su nombre', dl.value.suggested_filename)
    ok(eventos('ine') == 'abrir=1 confirmar=1 crear=1 descargar=1 nueva_version=1 preparar_subida=2', 'E7 Cada uso queda en el historial', eventos('ine'))

    # ============ E8 · Verificar ============
    mas(pa, 'ine', 'verificar'); m = esperar_msg(pa)
    ok(m[0] == 'ok' and 'íntegro' in m[1], 'E8 Verificar archivo íntegro', m[1])
    manipular('reemplazar', clave_obj('ine')); mas(pa, 'ine', 'verificar'); m = esperar_msg(pa)
    sin_ver = fila(pa, 'ine').locator('[data-exp-acc="ver"]').count() == 0 and fila(pa, 'ine').locator('[data-exp-acc="descargar"]').count() == 0
    ok(m[0] == 'err' and pill(pa, 'ine') == 'modificado' and sin_ver and 'ya no coincide' in pa.inner_text('[data-exp-tipo="ine"]'),
       'E8 Alterado fuera de BeeHuman: «Archivo alterado», sin Ver/Descargar y con indicación', m[1][:70])
    ok('1 con alerta' in pa.inner_text('#exp-resumen'), 'E8 Resumen cuenta la alerta')
    pa.screenshot(path=f'{OUT}/exp_03_alterado.png', full_page=True)
    subir(pa, 'ine', INE3, boton='version'); pa.click('#exp-f-subir'); m = esperar_msg(pa)
    ok(m[0] == 'ok' and pill(pa, 'ine') == 'entregado' and vigente('ine') == '3', 'E8 Una versión nueva lo resuelve (v3 entregada)')
    subir(pa, 'nss', PNG); pa.click('#exp-f-subir'); m = esperar_msg(pa)
    manipular('borrar', clave_obj('nss')); mas(pa, 'nss', 'verificar'); m = esperar_msg(pa)
    ok(m[0] == 'err' and pill(pa, 'nss') == 'no_disponible', 'E8 Borrado fuera de BeeHuman: «Archivo no disponible»', m[1][:70])

    # ============ E9 · Contrato, firma y vencimientos ============
    subir(pa, 'contrato', CONTRATO); pa.click('#exp-f-subir'); m = esperar_msg(pa)
    rel = sql(f"select id from public.relaciones_laborales where personal_id = '{P['ADELA']}' and estado = 'vigente'")
    ok(m[0] == 'ok' and doc_de('contrato', campo='d.relacion_laboral_id') == rel and doc_de('contrato', campo='d.firma_estado') == 'pendiente',
       'E9 Contrato ligado a la relación laboral vigente, firma pendiente')
    mas(pa, 'contrato', 'datos'); pa.select_option('#exp-d-firma', 'firmado'); pa.click('#exp-d-guardar'); m = msg(pa)
    ok(m[0] == 'err' and 'fecha de firma' in m[1], 'E9 «Firmado» exige la fecha de firma', m[1])
    pa.wait_for_timeout(500)
    ok(msg_en(pa, '#exp-caja-datos'), 'E16 «Escribe la fecha de firma» aparece dentro de «Fechas, firma y notas» y a la vista')
    pa.fill('#exp-d-ffirma', '05/12/2026'); pa.click('#exp-d-guardar'); m = esperar_msg(pa)
    ok(m[0] == 'ok' and doc_de('contrato', campo="d.firma_estado || ' ' || d.firma_fecha") == 'firmado 2026-12-05' and 'firma=1' in eventos('contrato'),
       'E9 Firma registrada con fecha y en el historial', eventos('contrato'))
    pa.wait_for_timeout(600)
    ok(msg_en(pa, '[data-exp-tipo="contrato"]'), 'E16 El aviso de guardado aparece junto al contrato y a la vista (no arriba del expediente)')
    mas(pa, 'ine', 'datos'); pa.fill('#exp-d-venc', hoy_mas(20)); pa.click('#exp-d-guardar'); m = esperar_msg(pa)
    ok(pill(pa, 'ine') == 'por_vencer', 'E9 Vence en 20 días (aviso de 60): «Por vencer»')
    mas(pa, 'ine', 'datos'); pa.fill('#exp-d-emision', hoy_mas(-400)); pa.fill('#exp-d-venc', hoy_mas(-1)); pa.click('#exp-d-guardar'); m = esperar_msg(pa)
    ok(pill(pa, 'ine') == 'vencido' and '1 vencido' in pa.inner_text('#exp-resumen'), 'E9 Venció ayer: «Vencido» y contado en el resumen')
    pa.screenshot(path=f'{OUT}/exp_04_firma_vencido.png', full_page=True)

    # ============ E13 · Tomar foto (reducción) ============
    subir(pa, 'comprobante_domicilio', FOTO, venc='31/12/2027', camara=True)
    elegido = pa.inner_text('#exp-elegido')
    pa.click('#exp-f-subir'); m = esperar_msg(pa, 20000)
    v = vigente('comprobante_domicilio', campo="v.origen || '|' || v.optimizada || '|' || coalesce(v.mime_detectado,'') || '|' || v.tamano_bytes || '|' || v.nombre_original")
    partes = v.split('|')
    obj = next((o for o in estado_srv()['objetos'] if o['clave'] == clave_obj('comprobante_domicilio')), None)
    ok(m[0] == 'ok' and partes[:3] == ['camara', 'true', 'image/jpeg'] and int(partes[3]) < FOTO_TAM and partes[4].endswith('.jpg'),
       'E13 Foto de cámara: JPG optimizado más ligero que el original', f'{FOTO_TAM} → {partes[3]} bytes · {elegido}')
    ok(obj is not None and obj['tipo'] == 'image/jpeg', 'E13 El objeto guardado es JPG')

    # ============ E10 · Anular ============
    mas(pa, 'curp', 'anular')
    pa.click('#exp-a-si'); m = msg(pa)
    ok(m[0] == 'err' and 'motivo' in m[1], 'E10 Anular exige motivo', m[1])
    pa.fill('#exp-a-motivo', 'Capturado por error'); pa.click('#exp-a-si'); m = esperar_msg(pa)
    ok(m[0] == 'ok' and doc_de('curp', campo='d.estado') == 'anulado' and '1 documento anulado' in pa.inner_text('[data-exp-tipo="curp"]')
       and pill(pa, 'curp') == 'falta', 'E10 CURP anulada: se conserva y el tipo vuelve a «Falta»')
    errores_js['admin-1'] = pa.errores; ca.close()

    cn, pn = abrir(b, 'nomina'); ficha(pn, 'ADELA')
    ok(pn.locator('#exp-raiz [data-exp-acc="anular"]').count() == 0 and pn.locator('#exp-raiz [data-exp-acc="version"]').count() > 0,
       'E10 Nómina sube versiones pero no tiene «Anular»')
    ok(pill(pn, 'ine') == 'vencido' and pill(pn, 'contrato') == 'entregado', 'E1 Nómina ve el mismo expediente')
    try: sql(f"select public.doc_anular('{doc_de('contrato')}', 'prueba nómina')", 'nomina'); anulo = True
    except RuntimeError: anulo = False
    ok(not anulo, 'E10 La base tampoco deja anular a Nómina')
    errores_js['nomina-2'] = pn.errores; cn.close()

    # ============ E11 · Relación de baja ============
    ca, pa = abrir(b, 'admin'); ficha(pa, 'BENITO')
    txt = pa.inner_text('#exp-raiz')
    ok('terminó' in txt and fila(pa, 'baja').count() == 1 and fila(pa, 'contrato').count() == 0 and fila(pa, 'resguardo_celular').count() == 0 and fila(pa, 'ine').count() == 1,
       'E11 Relación terminada: solo «Baja» entre los de la relación; los personales siguen')
    subir(pa, 'baja', BAJA); pa.click('#exp-f-subir'); m = esperar_msg(pa)
    ok(m[0] == 'ok' and vigente('baja', 'BENITO') == '1', 'E11 Documento de baja guardado en la relación terminada')

    # ============ E12 · Configuración ============
    dialogos = []; pa.on('dialog', lambda d: (dialogos.append(d.message), d.dismiss()))
    pa.evaluate("cerrarDetalle()"); espera(pa, 400)
    ok(not dialogos and not pa.is_visible('#modal-overlay'), 'E15 Cerrar la ficha después de usar el expediente no pide «cambios sin guardar»', str(dialogos)[:80])
    pa.evaluate("cambiarPestana('catalogos')"); espera(pa)
    pa.click('#card-documentos > h2 .cat-toggle'); pa.wait_for_selector('#exp-c-tabla', timeout=8000)
    ok(pa.locator('#exp-c-tabla tbody tr').count() == 15 and 'Almacenamiento usado' in pa.inner_text('#exp-config-raiz'),
       'E12 Configuración: 15 tipos y uso de almacenamiento', pa.inner_text('#exp-c-uso') if pa.query_selector('#exp-c-uso') else '')
    pa.screenshot(path=f'{OUT}/exp_05_config.png', full_page=True)
    pa.click('#exp-c-nuevo'); pa.fill('#exp-c-nombre', 'Licencia de manejo'); pa.check('#exp-c-vig'); pa.fill('#exp-c-dias', '45'); pa.click('#exp-c-guardar')
    pa.wait_for_function("() => /\\bok\\b/.test((document.getElementById('exp-c-msg')||{}).className||'')", timeout=8000)
    ok(sql("select clave || '|' || requiere_vigencia || '|' || dias_aviso || '|' || categoria from public.doc_tipos where nombre = 'Licencia de manejo'") == 'licencia_de_manejo|true|45|otro',
       'E12 Alta de tipo «Licencia de manejo» (vence, aviso 45 días)')
    pa.click('[data-exp-ctipo="acta_nacimiento"] [data-exp-c="empresas"]'); espera(pa, 300)
    pa.select_option(f'#exp-c-e-{E1}', 'no_aplica'); pa.click('#exp-c-guardar-emp')
    pa.wait_for_function("() => /\\bok\\b/.test((document.getElementById('exp-c-msg')||{}).className||'')", timeout=8000)
    ok(sql(f"select regla from public.doc_tipos_empresa te join public.doc_tipos t on t.id = te.tipo_id where t.clave = 'acta_nacimiento' and te.empresa_id = '{E1}'") == 'no_aplica'
       and 'empresa con regla propia' in pa.inner_text('[data-exp-ctipo="acta_nacimiento"]'), 'E12 Regla por empresa: «No aplica» guardada y visible')
    pa.click('[data-exp-ctipo="solicitud_empleo"] [data-exp-c="desactivar"]')
    pa.wait_for_function("() => /\\bok\\b/.test((document.getElementById('exp-c-msg')||{}).className||'')", timeout=8000)
    ok(sql("select activo from public.doc_tipos where clave = 'solicitud_empleo'") == 'f', 'E12 Tipo desactivado')
    ok(sql("select count(*) from public.config_eventos") != '0', 'E12 Cambios de configuración en su historial', sql("select string_agg(entidad || ':' || accion, ' ' order by id) from public.config_eventos"))
    ficha(pa, 'ADELA')
    ok(fila(pa, 'acta_nacimiento').count() == 0 and fila(pa, 'solicitud_empleo').count() == 0 and fila(pa, 'licencia_de_manejo').count() == 1
       and pa.is_visible('#exp-ver-noaplica'), 'E12 En el expediente: «no aplica» oculto (con opción de mostrar), desactivado fuera, tipo nuevo dentro')
    pa.click('#exp-ver-noaplica'); espera(pa, 300)
    ok(fila(pa, 'acta_nacimiento').count() == 1 and pill(pa, 'acta_nacimiento') == 'no_aplica', 'E12 «Mostrar» enseña el tipo como «No aplica»')
    errores_js['admin-2'] = pa.errores; ca.close()

    # ============ E14 · Celular 390 px ============
    cm, pm = abrir(b, 'admin', 390, 844); ficha(pm, 'ADELA')
    a1 = pm.evaluate("document.querySelector('#modal-overlay').scrollWidth <= window.innerWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1")
    pm.screenshot(path=f'{OUT}/exp_06_celular_expediente.png', full_page=True)
    fila(pm, 'contrato').locator('details.exp-mas summary').first.click(); espera(pm, 300)
    menu = pm.evaluate("(() => { const r = document.querySelector('[data-exp-tipo=\"contrato\"] details.exp-mas[open] > div').getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1; })()")
    pm.screenshot(path=f'{OUT}/exp_07_celular_menu.png', full_page=False)
    fila(pm, 'contrato').locator('details.exp-mas summary').first.click()
    fila(pm, 'resguardo_celular').locator('[data-exp-acc="nuevo"]').click(); espera(pm, 300)
    a2 = pm.evaluate("document.querySelector('#modal-overlay').scrollWidth <= window.innerWidth + 1")
    ok(pm.is_visible('label[for="exp-f-camara"]'), 'E14 Celular: «Tomar foto» disponible')
    pm.screenshot(path=f'{OUT}/exp_08_celular_subir.png', full_page=True)
    dm = []; pm.on('dialog', lambda d: (dm.append(d.message), d.dismiss()))
    pm.evaluate("cerrarDetalle()"); espera(pm, 400)
    ok(not dm and not pm.is_visible('#modal-overlay'), 'E15 Celular: cerrar con una subida abierta no pide «cambios sin guardar»', str(dm)[:80])
    pm.evaluate("cambiarPestana('catalogos')"); espera(pm)
    pm.click('#card-documentos > h2 .cat-toggle'); pm.wait_for_selector('#exp-c-tabla', timeout=8000); espera(pm, 500)
    a3 = pm.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
    pm.screenshot(path=f'{OUT}/exp_09_celular_config.png', full_page=True)
    ok(a1 and a2 and a3 and menu, 'E14 Celular 390 px: expediente, subida, menú y configuración sin desbordes', f'{a1} {a2} {a3} menú {menu}')
    errores_js['celular'] = pm.errores; cm.close()

    todos = {k: v for k, v in errores_js.items() if v}
    ok(not todos, 'E14 Sin errores de JavaScript (Administrador, Nómina, Coordinador, Consulta, celular)', str(todos)[:200])
    b.close()

srv = estado_srv()
ok(not [x for x in srv['bitacora'] if x.startswith('EXCEPCION') or x.startswith('REFLEJAR')], 'Servidor local sin excepciones', str(srv['bitacora'])[:150])
total = len(res); malas = [r for r in res if not r[1]]
print(f'\nRESULTADO: {total - len(malas)} de {total} OK')
for n, _, d in malas: print('  FALLA:', n, d)
