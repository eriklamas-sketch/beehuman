#!/usr/bin/env python3
"""Genera, desde los archivos del repositorio, las variantes LOCALES de la base V1 y de V2.0.

Las migraciones reales llevan candados que solo se cumplen en producción (identidad de tenants y cuentas,
asignación de roles a las 2 cuentas reales) y una verificación de huella EXACTA que en PostgreSQL 16 local
no puede cumplirse (PostgreSQL 17 agrega el privilegio MAINTAIN). Este script los neutraliza de forma
mecánica y verificable; no cambia ninguna otra línea.

Uso: python3 generar_sin_candado.py <dir_supabase> <dir_salida>
Salida: <dir_salida>/base_v1_local.sql y <dir_salida>/v2_0_local.sql
"""
import re, sys, pathlib

def leer(p): return pathlib.Path(p).read_bytes().decode('utf-8')

def base_local(s):
    viejo = "    raise exception 'Verificación: el esquema creado no es idéntico al de producción V1 (huella %). No se aplicó nada.', h;"
    nuevo = "    raise notice 'LOCAL: huella V1 %', h;"
    assert s.count(viejo) == 1, 'base V1: no se encontró la verificación de huella'
    return s.replace(viejo, nuevo)

def v20_local(s):
    for ini, fin in (('-- @@CANDADO_PROD_INICIO', '-- @@CANDADO_PROD_FIN'), ('-- @@ASIGNACIONES_PROD_INICIO', '-- @@ASIGNACIONES_PROD_FIN')):
        pat = re.compile(re.escape(ini) + r'[^\n]*\n.*?' + re.escape(fin) + r'[^\n]*', re.S)
        assert len(pat.findall(s)) == 1, f'V2.0: bloque {ini} no encontrado exactamente una vez'
        s = pat.sub('-- LOCAL: bloque solo-producción omitido', s)
    viejo = "    raise exception 'Verificación: el esquema resultante no es idéntico al de pruebas (huella %).', h;"
    nuevo = "    raise notice 'LOCAL: huella V2.0 %', h;"
    assert s.count(viejo) == 1, 'V2.0: no se encontró la verificación de huella'
    return s.replace(viejo, nuevo)

if __name__ == '__main__':
    sb, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
    (out / 'base_v1_local.sql').write_bytes(base_local(leer(sb / 'migrations/20261001173928_base_v1_esquema_reconstruido.sql')).encode('utf-8'))
    (out / 'v2_0_local.sql').write_bytes(v20_local(leer(sb / 'migrations/20261018000000_beehuman_v2_0_roles_m1_m2.sql')).encode('utf-8'))
    print('variantes locales generadas en', out)
