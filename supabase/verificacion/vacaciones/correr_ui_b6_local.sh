#!/usr/bin/env bash
# Cierre B6 · Pantallas: base local bhui nueva (todo pendiente/ con B6 + semilla ficticia) + PostgREST :3010; corre ui_vacaciones.py.
# Uso: correr_ui_b6_local.sh [index.html] [carpeta_capturas]. Nada sale a la red.
R=$(cd "$(dirname "$0")/../.." && pwd); H=/home/claude/herramientas_prueba_bh
REPO_SB=$R bash $H/exp/montar_bhui_exp.sh && bash $H/pgrst/iniciar.sh
rm -rf ${2:-/tmp/cap_vac}; timeout 1200 python3 $R/verificacion/vacaciones/ui_vacaciones.py ${1:-$R/../app/index.html} ${2:-/tmp/cap_vac}
