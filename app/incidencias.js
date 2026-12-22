// =====================================================================
// BeeHuman · Ola 1 · Incidencias (hoja semanal del coordinador)
// Etapas 2 y 3: configuración (Administrador), periodos (Nómina y
// Administrador) y hoja del coordinador. B1 (fase 2): revisión de Nómina
// (tablero del periodo, hoja enviada, importes por esquema, devolución,
// firmas, sueldo manual y procesado). B1.1: valor por hora configurable
// (factor doble y umbral por empresa, horas sencillas, esquema preferido,
// esquema por asignar, motivo y bitácora de ajustes). Concentrado, comparativo y
// exportaciones son etapas posteriores (B3, B4').
// Toda regla de negocio y de permisos vive en la base (tablas inc_*):
// esta pantalla solo la refleja. El coordinador nunca recibe importes
// calculados con sueldo: la base no se los entrega.
// Usa del archivo principal: sb, rolActual, rolPersonalId, empresas,
// periodicidades, escapeHtml.
// =====================================================================
(function () {
  'use strict';

  // ---------- estilos de la sección (línea visual V2.1) ----------
  const css = `
#panel-incidencias .inc-sub{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 14px}
#panel-incidencias .inc-sub button,#panel-incidencias .inc-seg button{background:var(--v21-superficie,#fff);border:1px solid var(--v21-borde,#E5E9F1);color:var(--v21-texto-2,#5B6680);border-radius:999px;padding:7px 14px;font:600 13px Inter,sans-serif;cursor:pointer;margin:0}
#panel-incidencias .inc-sub button.activo,#panel-incidencias .inc-seg button.activo{background:var(--v21-navy,#16264A);border-color:var(--v21-navy,#16264A);color:#fff}
#panel-incidencias .inc-seg{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}
#panel-incidencias .inc-fila{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;align-items:end;margin:10px 0}
#panel-incidencias .inc-fila label{display:block;font-size:12px;color:var(--v21-texto-2,#5B6680);margin:0 0 4px;font-weight:600}
#panel-incidencias .inc-fila input,#panel-incidencias .inc-fila select{width:100%;box-sizing:border-box}
#panel-incidencias .inc-acciones{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:12px 0}
#panel-incidencias .inc-acciones button{margin:0}
#panel-incidencias button.inc-sec{background:var(--v21-superficie,#fff);color:var(--v21-navy,#16264A);border:1px solid var(--v21-borde,#E5E9F1);border-radius:9px;padding:8px 14px;font:600 13px Inter,sans-serif;cursor:pointer}
#panel-incidencias button.inc-peligro{background:#fff;color:#B42318;border:1px solid #F2C6C0;border-radius:9px;padding:8px 14px;font:600 13px Inter,sans-serif;cursor:pointer}
#panel-incidencias .inc-msg{margin:10px 0;padding:9px 12px;border-radius:9px;font-size:13px;display:none}
#panel-incidencias .inc-msg.ok{display:block;background:#E8F4E5;color:#1F6B33}
#panel-incidencias .inc-msg.err{display:block;background:#FDECEA;color:#B42318}
#panel-incidencias .inc-msg.info{display:block;background:#EAF0FC;color:#22489E}
#panel-incidencias .inc-tabla-wrap{overflow:auto;border:1px solid var(--v21-borde,#E5E9F1);border-radius:12px;max-height:70vh}
#panel-incidencias table.inc-tabla{border-collapse:separate;border-spacing:0;width:100%;font-size:13px}
#panel-incidencias .inc-tabla th{position:sticky;top:0;background:#F3F5FA;color:#45506A;font-weight:600;font-size:12px;padding:8px 6px;border-bottom:1px solid var(--v21-borde,#E5E9F1);text-align:center;white-space:nowrap;z-index:2}
#panel-incidencias .inc-tabla td{padding:5px 6px;border-bottom:1px solid #EDF0F6;text-align:center;vertical-align:middle;background:#fff}
#panel-incidencias .inc-tabla th.inc-col-persona,#panel-incidencias .inc-tabla td.inc-col-persona{position:sticky;left:0;text-align:left;z-index:3;min-width:190px;max-width:230px;box-shadow:1px 0 0 #E5E9F1}
#panel-incidencias .inc-tabla th.inc-col-persona{z-index:4}
#panel-incidencias .inc-tabla td.inc-col-persona b{display:block;font-size:13px;color:var(--v21-texto,#1C2840);white-space:normal}
#panel-incidencias .inc-tabla td.inc-col-persona small{color:var(--v21-texto-3,#8690A6);font-size:11px}
#panel-incidencias .inc-tabla td.inc-fuera{background:#F5F6F8;color:#A0A7B6;font-size:11px}
#panel-incidencias .inc-tabla select,#panel-incidencias .inc-tabla input{margin:0;padding:5px 4px;font-size:13px;border:1px solid var(--v21-borde,#E5E9F1);border-radius:7px;background:#fff;width:64px;box-sizing:border-box;text-align:center}
#panel-incidencias .inc-tabla select.inc-proy{width:130px;text-align:left}
#panel-incidencias .inc-tabla input.inc-texto{width:180px;text-align:left}
#panel-incidencias .inc-tabla td.inc-total{font-weight:600;color:var(--v21-navy,#16264A);background:#FAFBFD;white-space:nowrap}
#panel-incidencias .inc-tabla tr.inc-sum td{font-weight:700;background:#F3F5FA}
#panel-incidencias .inc-cod-F{background:#FDECEA!important;color:#B42318}
#panel-incidencias .inc-cod-I{background:#FFF4D6!important;color:#8A5A00}
#panel-incidencias .inc-cod-D,#panel-incidencias .inc-cod-V,#panel-incidencias .inc-cod-P{background:#EAF0FC!important;color:#22489E}
#panel-incidencias .inc-aviso{display:inline-block;background:#FFF4D6;color:#8A5A00;border-radius:999px;padding:2px 8px;font-size:11px;font-weight:600;white-space:nowrap}
#panel-incidencias .inc-leyenda{font-size:12px;color:var(--v21-texto-2,#5B6680);margin:8px 0;display:flex;gap:14px;flex-wrap:wrap}
#panel-incidencias .inc-estado{display:inline-block;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:600}
#panel-incidencias .inc-estado.borrador{background:#F1F2F4;color:#4B5565}
#panel-incidencias .inc-estado.enviada{background:#E8F4E5;color:#1F6B33}
#panel-incidencias .inc-estado.devuelta{background:#FDECEA;color:#B42318}
#panel-incidencias .inc-estado.procesada{background:#EAF0FC;color:#22489E}
#panel-incidencias .inc-lista{width:100%;border-collapse:collapse;font-size:13px}
#panel-incidencias .inc-lista th{text-align:left;font-size:12px;color:#45506A;background:#F3F5FA;padding:8px 10px}
#panel-incidencias .inc-lista td{padding:9px 10px;border-top:1px solid #EDF0F6;vertical-align:middle}
#panel-incidencias .inc-cab{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start}
#panel-incidencias .inc-cab h2{margin:0}
#panel-incidencias .inc-nota{font-size:12px;color:var(--v21-texto-3,#8690A6)}
#panel-incidencias textarea{width:100%;box-sizing:border-box;min-height:60px}
#panel-incidencias .inc-chips{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}
#panel-incidencias .inc-chip{background:#F3F5FA;color:#45506A;border-radius:999px;padding:4px 11px;font-size:12px;font-weight:600}
#panel-incidencias .inc-chip.alerta{background:#FDECEA;color:#B42318}
#panel-incidencias .inc-chip.ok{background:#E8F4E5;color:#1F6B33}
#panel-incidencias .inc-estado.sin_abrir{background:#FFF4D6;color:#8A5A00}
#panel-incidencias .inc-mod{display:inline-block;border-radius:6px;padding:2px 7px;font-size:11px;font-weight:700;letter-spacing:.02em}
#panel-incidencias .inc-mod.bruto{background:#EAF0FC;color:#22489E}
#panel-incidencias .inc-mod.neto{background:#E8F4E5;color:#1F6B33}
#panel-incidencias .inc-mod.manual{background:#FFF4D6;color:#8A5A00}
#panel-incidencias .inc-mod.tarifa{background:#F1F2F4;color:#4B5565}
#panel-incidencias .inc-dec{display:inline-block;border-radius:999px;padding:2px 9px;font-size:11px;font-weight:600;white-space:nowrap}
#panel-incidencias .inc-dec.pendiente{background:#FFF4D6;color:#8A5A00}
#panel-incidencias .inc-dec.aceptado{background:#E8F4E5;color:#1F6B33}
#panel-incidencias .inc-dec.modificado{background:#EAF0FC;color:#22489E}
#panel-incidencias .inc-dec.sin_sueldo{background:#B42318;color:#fff}
#panel-incidencias .inc-dec.sin_importe,#panel-incidencias .inc-dec.descartado{background:#F1F2F4;color:#6B7385}
#panel-incidencias .inc-dec.por_asignar{background:#8A5A00;color:#fff}
#panel-incidencias .inc-imp tr.inc-por-asignar td{background:#FFFAEB}
#panel-incidencias .inc-imp select.inc-esq{margin:4px 0 0;padding:4px 6px;font-size:12px;max-width:220px}
#panel-incidencias .inc-imp input.inc-motivo-aj{width:110px;margin:4px 0 0;padding:4px 6px;font-size:12px;border:1px solid var(--v21-borde,#E5E9F1);border-radius:7px}
#panel-incidencias .inc-calc{font-size:12px;color:#45506A;min-width:120px}
#panel-incidencias .inc-imp td{text-align:left;padding:7px 8px;font-size:13px;border-top:1px solid #EDF0F6;vertical-align:middle}
#panel-incidencias .inc-imp td.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
#panel-incidencias .inc-imp th{text-align:left;font-size:12px;color:#45506A;background:#F3F5FA;padding:7px 8px;white-space:nowrap}
#panel-incidencias .inc-imp th.n{text-align:right}
#panel-incidencias .inc-imp tr.inc-persona td{background:#FAFBFD;font-weight:700;color:var(--v21-texto,#1C2840);border-top:2px solid #E5E9F1}
#panel-incidencias .inc-imp tr.inc-sin-sueldo td{background:#FFF6F5}
#panel-incidencias .inc-imp tr.inc-descartada td{color:#9AA1B0;text-decoration:line-through}
#panel-incidencias .inc-imp input.inc-final{width:110px;margin:0;padding:5px 6px;text-align:right;border:1px solid var(--v21-borde,#E5E9F1);border-radius:7px}
#panel-incidencias .inc-imp input.inc-manual{width:100px;margin:0 6px 0 0;padding:5px 6px;text-align:right;border:1px solid #F2C6C0;border-radius:7px}
#panel-incidencias .inc-imp button{margin:0 4px 0 0;padding:5px 10px;font-size:12px}
#panel-incidencias .inc-motivo{display:block;font-size:12px;color:#B42318;margin-top:3px}
#panel-incidencias .inc-subtot{font-size:12px;color:#45506A;font-weight:600}
#panel-incidencias .inc-subtot span{margin-right:12px;white-space:nowrap}
#panel-incidencias .inc-panel{border:1px solid var(--v21-borde,#E5E9F1);border-radius:12px;padding:12px 14px;margin:12px 0;background:#FBFCFE}
#panel-incidencias .inc-volver{background:none;border:0;color:var(--v21-navy,#16264A);font:600 13px Inter,sans-serif;cursor:pointer;padding:0;margin:0 0 8px}
#panel-incidencias .inc-msg.aviso{display:block;background:#FFF4D6;color:#6B4500;border:1px solid #F3D58A}
#panel-incidencias .inc-panel>summary{cursor:pointer;list-style-position:outside}
#panel-incidencias .inc-c-secs{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px;margin-top:10px}
#panel-incidencias .inc-c-sec{border:1px solid var(--v21-borde,#E5E9F1);border-radius:10px;padding:8px 10px;background:#fff;display:flex;flex-direction:column;gap:2px;font-size:12px;color:#45506A}
#panel-incidencias .inc-c-sec b{font-size:13px;color:var(--v21-texto,#1C2840)}
#panel-incidencias .inc-c-sec .inc-c-sec-est{font-weight:600;color:#6B7385}
#panel-incidencias .inc-c-sec.ok .inc-c-sec-est{color:#1F6B33}
#panel-incidencias .inc-c-sec.alerta{border-color:#F2C6C0;background:#FFF6F5}
#panel-incidencias .inc-c-sec.alerta .inc-c-sec-est{color:#B42318}
#panel-incidencias .inc-c-grupo{border-left:3px solid #C9D1E0;padding:4px 0 4px 10px;margin:10px 0;font-size:13px}
#panel-incidencias .inc-c-grupo.alerta{border-left-color:#B42318}
#panel-incidencias .inc-c-grupo.info{border-left-color:#22489E}
#panel-incidencias .inc-c-grupo p{margin:2px 0}
#panel-incidencias .inc-c-grupo ul,#panel-incidencias .inc-c-detbloque ul{margin:4px 0 0 18px;padding:0}
#panel-incidencias .inc-c-filtros{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:14px 0 8px;font-size:13px}
#panel-incidencias .inc-c-filtros input[type=search]{min-width:220px;margin:0}
#panel-incidencias .inc-c-filtros select{margin:0;width:auto}
#panel-incidencias .inc-c-filtros label{display:flex;gap:5px;align-items:center;color:#45506A}
#panel-incidencias .inc-c-filtros label input{margin:0;width:auto}
#panel-incidencias .inc-c-resp td small{display:block;color:var(--v21-texto-3,#8690A6);font-size:11px}
#panel-incidencias .inc-c-resp td.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
#panel-incidencias .inc-c-resp td.inc-c-vacia{color:#B8BFCC}
#panel-incidencias .inc-c-resp td.inc-c-nombre{min-width:170px}
#panel-incidencias tr.inc-c-det td{background:#FAFBFD}
#panel-incidencias .inc-c-detalle{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px;font-size:12px;color:#45506A}
#panel-incidencias .inc-c-detbloque b{font-size:12px;color:var(--v21-texto,#1C2840)}
@media (max-width:700px){
  #panel-incidencias .inc-c-resp thead{display:none}
  #panel-incidencias .inc-c-resp,#panel-incidencias .inc-c-resp tbody,#panel-incidencias .inc-c-resp tr,#panel-incidencias .inc-c-resp td{display:block;width:100%;box-sizing:border-box}
  #panel-incidencias .inc-c-resp tr{border-top:2px solid #E5E9F1;padding:6px 0}
  #panel-incidencias .inc-c-resp td{border:0;padding:3px 10px;display:flex;justify-content:space-between;gap:10px;text-align:right}
  #panel-incidencias .inc-c-resp td::before{content:attr(data-l);font-size:11px;font-weight:600;color:#8690A6;text-align:left;flex:0 0 40%}
  #panel-incidencias .inc-c-resp td.inc-c-vacia{display:none}
  #panel-incidencias .inc-c-resp td.inc-c-nombre{display:block;text-align:left}
  #panel-incidencias .inc-c-resp td.inc-c-nombre::before,#panel-incidencias .inc-c-resp td.inc-c-acc::before,#panel-incidencias tr.inc-c-det td::before{content:none}
  #panel-incidencias .inc-c-resp td.inc-c-acc{justify-content:flex-end}
  #panel-incidencias tr.inc-c-det td{display:block;text-align:left}
  #panel-incidencias .inc-c-filtros input[type=search]{min-width:0;width:100%}
  #panel-incidencias .inc-tabla th.inc-col-persona,#panel-incidencias .inc-tabla td.inc-col-persona{min-width:128px;max-width:140px}
  #panel-incidencias .inc-tabla td.inc-col-persona b{font-size:12px}
  #panel-incidencias .inc-tabla-wrap{max-height:none}
  #panel-incidencias .inc-e-acc{flex-wrap:wrap}
  #panel-incidencias .inc-c-resp td.inc-e-sit{display:block;text-align:left}
  #panel-incidencias .inc-c-resp td.inc-e-sit::before{display:block;margin-bottom:4px}
}
#panel-incidencias .inc-dias-movil{display:none}
@media (max-width:700px){
  /* Hoja del coordinador en celular: selector de día y una tarjeta por persona con el día elegido (solo presentación). */
  #panel-incidencias .inc-dias-movil{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 8px}
  #panel-incidencias .inc-dias-movil button{margin:0;padding:6px 10px;border:1px solid var(--v21-borde,#E5E9F1);border-radius:999px;background:#fff;color:#45506A;font:600 13px Inter,sans-serif;position:relative}
  #panel-incidencias .inc-dias-movil button.activo{background:var(--v21-navy,#16264A);border-color:var(--v21-navy,#16264A);color:#fff}
  #panel-incidencias .inc-dias-movil button.con-datos::after{content:'';position:absolute;top:2px;right:4px;width:6px;height:6px;border-radius:50%;background:#E0A100}
  #panel-incidencias .inc-tabla-wrap:has(> table.inc-hoja){border:0;overflow:visible}
  #panel-incidencias table.inc-hoja thead{display:none}
  #panel-incidencias table.inc-hoja,#panel-incidencias table.inc-hoja tbody{display:block;width:100%}
  #panel-incidencias table.inc-hoja tr{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:10px 12px;margin-bottom:8px;border:1px solid var(--v21-borde,#E5E9F1);border-radius:12px;background:#fff}
  #panel-incidencias table.inc-hoja td{display:block;border:0;padding:0;background:none;text-align:left}
  #panel-incidencias table.inc-hoja td.inc-col-persona{position:static;flex:1 1 100%;min-width:0;max-width:none;box-shadow:none;order:0}
  #panel-incidencias table.inc-hoja td.inc-col-persona b{display:inline;font-size:14px}
  #panel-incidencias table.inc-hoja td.inc-col-persona small{margin-left:6px}
  #panel-incidencias table.inc-hoja td.inc-total{order:1;flex:0 0 auto;font-size:12px;padding:2px 8px;border-radius:999px;border:1px solid #E5E9F1;background:#F3F5FA}
  #panel-incidencias table.inc-hoja td.inc-total::before{content:attr(data-l) ': ';font-weight:600;color:#8690A6}
  #panel-incidencias table.inc-hoja td.inc-total br{display:none}
  #panel-incidencias table.inc-hoja td.inc-total small{margin-left:4px}
  #panel-incidencias table.inc-hoja td[data-di]{order:2;flex:1 1 100%;display:flex;align-items:center;gap:10px}
  #panel-incidencias table.inc-hoja td[data-di]::before{content:attr(data-l);flex:0 0 64px;font-size:12px;font-weight:600;color:#8690A6}
  #panel-incidencias table.inc-hoja td[data-di] select,#panel-incidencias table.inc-hoja td[data-di] input{flex:1 1 auto;width:100%;min-height:40px;font-size:16px}
  #panel-incidencias table.inc-hoja td.inc-fuera{color:#A0A7B6;font-size:13px}
  /* El color del código de asistencia va en el campo, no en la franja de la etiqueta */
  #panel-incidencias table.inc-hoja td[data-di][class*="inc-cod-"]{background:none!important}
  #panel-incidencias table.inc-hoja td.inc-cod-F select{background:#FDECEA;color:#B42318;border-color:#F2C6C0}
  #panel-incidencias table.inc-hoja td.inc-cod-I select{background:#FFF4D6;color:#8A5A00;border-color:#F3D9A4}
  #panel-incidencias table.inc-hoja td.inc-cod-D select,#panel-incidencias table.inc-hoja td.inc-cod-V select,#panel-incidencias table.inc-hoja td.inc-cod-P select{background:#EAF0FC;color:#22489E;border-color:#C9D6F2}
  /* La leyenda de «Total» a la derecha es de escritorio; en celular los totales van bajo el nombre */
  #panel-incidencias .inc-leyenda .inc-ley-total{display:none}
  #panel-incidencias table.inc-hoja td[data-av]{order:3;flex:1 1 100%}
  #panel-incidencias table.inc-hoja td[data-av]:empty{display:none}
  #panel-incidencias table.inc-hoja td.inc-m-ancho{order:4;flex:1 1 100%}
  #panel-incidencias table.inc-hoja td.inc-m-ancho::before{content:attr(data-l);display:block;font-size:12px;font-weight:600;color:#8690A6;margin-bottom:3px}
  #panel-incidencias table.inc-hoja td.inc-m-ancho input.inc-texto{width:100%;min-height:40px;font-size:16px}
  #panel-incidencias table.inc-hoja tr.inc-sum{background:#F3F5FA}
  #panel-incidencias table.inc-hoja tr.inc-sum td:not(.inc-col-persona):not([data-di]){display:none}
  ${Array.from({ length: 31 }, (_, i) => `#panel-incidencias table.inc-hoja[data-dia-movil="${i}"] [data-di]:not([data-di="${i}"]){display:none}`).join('\n  ')}
  /* Configuración: tabla de conceptos en tarjetas */
  #panel-incidencias table.inc-k-lista td.inc-c-nombre b{font-size:14px}
}
#panel-incidencias .inc-m-solo{display:none}
@media (max-width:700px){
  #panel-incidencias .inc-m-solo{display:inline;font-weight:500;color:var(--v21-texto,#1C2840)}
  #panel-incidencias .inc-c-resp td.inc-m-oculto{display:none}
}
#panel-incidencias td.inc-e-sit .inc-chip{display:inline-block;margin:2px 4px 2px 0;max-width:100%;white-space:normal;box-sizing:border-box}
#panel-incidencias .inc-e-grupo{margin:18px 0 6px;font-size:15px;color:var(--v21-texto,#1C2840)}
#panel-incidencias .inc-e-grupo span{font-weight:500;color:#8690A6;font-size:13px}
#panel-incidencias .inc-e-acc{display:flex;gap:6px;justify-content:flex-end;align-items:center}
#panel-incidencias .inc-e-acc button{margin:0;white-space:nowrap}
#panel-incidencias .inc-e-form{display:flex;flex-direction:column;gap:6px;margin-top:6px;text-align:left}
#panel-incidencias .inc-e-form textarea{width:100%;min-height:54px;box-sizing:border-box;font:13px Inter,sans-serif;margin:0}
#panel-incidencias .inc-franja{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0 4px}
#panel-incidencias .inc-franja-celda{border:1px solid var(--v21-borde,#E5E9F1);border-radius:10px;padding:9px 12px;background:#fff;display:flex;flex-direction:column;gap:4px;min-width:0;font-size:13px;color:#45506A}
#panel-incidencias .inc-franja-celda>small{font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#8690A6}
#panel-incidencias .inc-franja-celda>b{font-size:14px;color:var(--v21-texto,#1C2840)}
#panel-incidencias .inc-franja-celda .inc-chips{margin:2px 0 0;gap:6px}
#panel-incidencias .inc-franja-celda.ok{border-color:#BFE0BC;background:#F5FBF4}
#panel-incidencias .inc-franja-celda.alerta{border-color:#F2C6C0;background:#FFF6F5}
#panel-incidencias .inc-franja-celda.alerta>b{color:#B42318}
#panel-incidencias button.inc-franja-ir{background:none;border:0;padding:0;margin:0;color:var(--v21-navy,#16264A);font:600 12px Inter,sans-serif;text-decoration:underline;cursor:pointer;text-align:left}
#panel-incidencias .inc-cierre{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:10px}
#panel-incidencias .inc-paso{border:1px solid var(--v21-borde,#E5E9F1);border-radius:10px;padding:10px 12px;background:#fff;min-width:0}
#panel-incidencias .inc-paso>.inc-paso-t{display:block;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#8690A6;margin-bottom:6px}
#panel-incidencias .inc-paso .inc-panel{border:0;padding:0;margin:0;background:none}
#panel-incidencias .inc-paso .inc-panel>b:first-child{display:none}
#panel-incidencias .inc-paso.hecho{border-color:#BFE0BC;background:#F5FBF4}
#panel-incidencias .inc-paso .inc-chips{margin:4px 0}
#panel-incidencias .inc-paso .inc-acciones{margin:8px 0 4px}
#panel-incidencias .inc-razon{display:block;font-size:12px;color:#8A5A00;margin-top:4px}
#panel-incidencias .inc-imp td.inc-imp-concepto{min-width:170px}
#panel-incidencias .inc-imp td.inc-imp-concepto>b{margin-right:2px}
#panel-incidencias .inc-imp td.inc-imp-concepto small.inc-calc-l{display:block;font-size:11px;color:#6B7385;font-weight:400;margin-top:2px;white-space:normal}
#panel-incidencias .inc-imp tbody tr:not(.inc-persona) td{height:40px;box-sizing:border-box}
#panel-incidencias .inc-imp tr.inc-persona .inc-pers-badges{display:inline-flex;gap:6px;flex-wrap:wrap;margin-left:8px;vertical-align:middle;font-weight:600}
#panel-incidencias .inc-dec-nota{display:block;font-size:11px;color:#6B7385;font-weight:400;margin-top:2px}
#panel-incidencias details.inc-plegable{margin:16px 0 0;border-top:1px solid #EDF0F6;padding-top:10px}
#panel-incidencias details.inc-plegable>summary{cursor:pointer;font:700 15px Inter,sans-serif;color:var(--v21-texto,#1C2840)}
#panel-incidencias details.inc-plegable>summary span{font-weight:500;font-size:12px;color:#8690A6;margin-left:6px}
#panel-incidencias .inc-peligro-zona{border:1px solid #F2C6C0;border-radius:12px;padding:12px 14px;margin:18px 0 0;background:#FFFBFA}
#panel-incidencias .inc-peligro-zona>small{display:block;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#B42318;margin-bottom:6px}
#panel-incidencias .inc-tabla th.inc-th-total,#panel-incidencias .inc-tabla td.inc-total{background:#F3F5FA;color:#45506A;font-style:normal;border-left:1px solid #E5E9F1}
#panel-incidencias .inc-tabla th.inc-th-total{cursor:pointer}
#panel-incidencias .inc-tabla th.inc-th-total span{display:block;font-size:10px;font-weight:600;color:#8690A6;letter-spacing:.03em}
#panel-incidencias .inc-leyenda .inc-ley-total{color:#45506A}
#panel-incidencias h3.inc-sec-t{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#6B7385;margin:0}
#panel-incidencias .inc-sec-cab{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:22px 0 8px}
#panel-incidencias .inc-sec-cab .inc-acciones{margin:0}
#panel-incidencias .inc-consulta{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:6px 0 4px}
#panel-incidencias .inc-consulta[hidden],#panel-incidencias .inc-form-caja[hidden]{display:none}
#panel-incidencias .inc-consulta>div{border:1px solid var(--v21-borde,#E5E9F1);border-radius:10px;padding:8px 12px;background:#fff;min-width:0}
#panel-incidencias .inc-consulta small{display:block;font-size:11px;color:#8690A6;margin-bottom:2px}
#panel-incidencias .inc-consulta b{font-size:14px;color:var(--v21-texto,#1C2840)}
#panel-incidencias .inc-form-caja{border:1px solid #DCE3F0;border-radius:12px;padding:12px 14px;background:#FAFBFE;margin:10px 0 4px}
#panel-incidencias .inc-form-caja>h3{margin:0 0 4px;font-size:15px}
#panel-incidencias .inc-p-crear .inc-fila{grid-template-columns:repeat(4,minmax(150px,1fr)) auto}
#panel-incidencias .inc-p-crear .inc-fila button{margin:0;white-space:nowrap}
#panel-incidencias .card+.card.inc-p-lista-card{margin-top:14px}
#panel-incidencias .inc-sincoord{border:1px solid #F3D9A4;background:#FFFBF2;border-radius:10px;padding:9px 12px;margin:8px 0 4px;font-size:13px}
#panel-incidencias .inc-sincoord-cab{display:flex;flex-direction:column;gap:2px}
#panel-incidencias .inc-sincoord-cab>b{color:#8A5A00}
#panel-incidencias .inc-sincoord details>summary{cursor:pointer;font-weight:600;color:var(--v21-navy,#16264A);margin-top:6px}
#panel-incidencias .inc-sincoord table{margin-top:8px}
#panel-incidencias .inc-sincoord-tag{display:inline-block;margin-left:6px;padding:0 6px;border-radius:999px;background:#EEF1F7;color:#45506A;font-size:11px;font-weight:600}
#panel-incidencias .inc-sincoord #inc-sin-coord-ayuda{margin-top:8px}
@media (max-width:700px){
  #panel-incidencias .inc-franja,#panel-incidencias .inc-cierre{grid-template-columns:1fr}
  #panel-incidencias .inc-consulta{grid-template-columns:repeat(2,minmax(0,1fr))}
  #panel-incidencias .inc-p-crear .inc-fila{grid-template-columns:1fr}
}
#panel-incidencias .inc-sub .inc-cuenta{display:inline-block;min-width:18px;padding:0 5px;margin-left:4px;border-radius:999px;background:#B42318;color:#fff;font-size:11px;line-height:18px;text-align:center}
nav.tabs button[data-tab="incidencias"] .inc-aviso{display:inline-block;min-width:18px;padding:0 5px;margin-left:6px;border-radius:999px;background:#B42318;color:#fff;font:700 11px/18px Inter,sans-serif;text-align:center;vertical-align:middle}
nav.tabs button[data-tab="incidencias"] .inc-aviso[hidden]{display:none}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  // Hallazgo 3 del piloto (un bono de 150 se guardó como 149.99): con el cursor encima, la rueda del mouse cambiaba
  // la casilla numérica enfocada. En Incidencias la rueda solo desplaza la página; el valor no cambia.
  document.addEventListener('wheel', ev => {
    const el = ev.target;
    if (el && el.matches && el.matches('#panel-incidencias input[type="number"]') && document.activeElement === el) el.blur();
  }, { capture: true, passive: true });

  // ---------- utilidades ----------
  const $ = id => document.getElementById(id);
  const esc = v => escapeHtml(v);
  const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const CODIGOS = [['', '·'], ['F', 'F'], ['I', 'I'], ['D', 'D'], ['V', 'V'], ['P', 'P']];
  const NOMBRE_CODIGO = { F: 'Falta', I: 'Incapacidad', D: 'Descanso', V: 'Vacaciones', P: 'Permiso' };
  const ESTADOS = { borrador: 'Borrador', enviada: 'Enviada', devuelta: 'Devuelta', procesada: 'Procesada' };
  const fechaUTC = s => new Date(s + 'T12:00:00Z');
  const dia = s => { const d = fechaUTC(s); return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()}`; };
  // Fechas completas siempre en DD/MM/AAAA (decisión de Erik, 9-nov): sin nombres de mes ambiguos.
  const fechaLarga = s => { const d = fechaUTC(s); return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`; };
  const sumar = (s, n) => { const d = fechaUTC(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const rango = (a, b) => { const r = []; for (let f = a; f <= b; f = sumar(f, 1)) r.push(f); return r; };
  const semana = s => { const d = fechaUTC(s); const w = (d.getUTCDay() + 6) % 7; return sumar(s, -w); };
  const dinero = n => Number(n || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
  const num = v => { const n = Number(String(v).replace(',', '.')); return isFinite(n) ? n : 0; };
  const limpiarError = e => String((e && (e.message || e.details)) || e || 'Error desconocido').replace(/^BeeHuman:\s*/, '');
  // El coordinador no lee la tabla empresas: sus nombres llegan de inc_empresas_visibles (solo empresas de sus periodos).
  const nombreEmpresa = id => { const e = (typeof empresas !== 'undefined' ? empresas : []).find(x => x.id === id); return e ? e.nombre : (S.empVisibles.get(id) || ''); };
  async function cargarEmpresasVisibles() {
    if (rolActual !== 'coordinador') return;
    const { data, error } = await sb.rpc('inc_empresas_visibles');
    if (!error) S.empVisibles = new Map((data || []).map(e => [e.id, e.nombre]));
  }
  const conEmpresa = id => { const n = nombreEmpresa(id); return n ? n + ' · ' : ''; };
  function msg(id, tipo, texto) { const el = $(id); if (!el) return; el.className = 'inc-msg ' + tipo; el.textContent = texto; }

  const S = { vista: null, usuarioId: null, tenantId: null, cfg: { empresaId: null }, hoja: null, obsGral: {}, rev: {}, empVisibles: new Map() };
  // La observación general se guarda en la base al enviar; mientras tanto se conserva como borrador local.
  const obsGralLeer = id => { if (S.obsGral[id] != null) return S.obsGral[id]; try { return localStorage.getItem('bh-inc-obs-' + id); } catch (e) { return null; } };
  const obsGralGuardar = (id, v) => { S.obsGral[id] = v; try { v ? localStorage.setItem('bh-inc-obs-' + id, v) : localStorage.removeItem('bh-inc-obs-' + id); } catch (e) { /* sin almacenamiento */ } };

  async function contexto() {
    if (S.usuarioId) return;
    const { data: { user } } = await sb.auth.getUser();
    S.usuarioId = user ? user.id : null;
    const { data } = await sb.from('usuarios_tenant').select('tenant_id').eq('user_id', S.usuarioId).maybeSingle();
    S.tenantId = data ? data.tenant_id : null;
  }

  // ---------- entrada ----------
  async function abrir() {
    const raiz = $('inc-raiz'); if (!raiz) return;
    await contexto();
    await actualizarAviso();
    // B6: «Envíos» es la primera pestaña de Nómina y del Administrador; el número son los envíos que esperan a Nómina.
    const envios = ['envios', 'Envíos' + (S.pendientes ? ` <span class="inc-cuenta" data-e-cuenta>${S.pendientes}</span>` : '')];
    const vistas = rolActual === 'administrador' ? [envios, ['revision', 'Revisión'], ['periodos', 'Periodos'], ['config', 'Configuración']]
      : rolActual === 'nomina' ? [envios, ['revision', 'Revisión'], ['periodos', 'Periodos'], ['config', 'Configuración']]
      : rolActual === 'coordinador' ? [['hojas', 'Mis hojas']] : [];
    if (!vistas.length) { raiz.innerHTML = '<div class="card"><p class="hint">Esta sección no está disponible para tu rol.</p></div>'; return; }
    if (!S.vista || !vistas.some(v => v[0] === S.vista)) S.vista = vistas[0][0];
    raiz.innerHTML = (vistas.length > 1 ? `<div class="inc-sub">${vistas.map(([k, n]) => `<button type="button" data-inc-vista="${k}" class="${k === S.vista ? 'activo' : ''}">${n}</button>`).join('')}</div>` : '')
      + '<div id="inc-vista"></div>';
    raiz.querySelectorAll('[data-inc-vista]').forEach(b => b.addEventListener('click', () => { S.vista = b.dataset.incVista; S.hoja = null; S.rev = {}; abrir(); }));
    if (S.vista === 'envios') return vistaEnvios();
    if (S.vista === 'revision') return vistaRevision();
    if (S.vista === 'periodos') return vistaPeriodos();
    if (S.vista === 'config') return vistaConfig();
    if (S.vista === 'hojas') return S.hoja ? vistaHoja(S.hoja.id) : vistaMisHojas();
  }

  // =====================================================================
  // B6 · Envíos recibidos (Nómina y Administrador)
  // Estados de la base: nuevo · en_revision · atendido · reemplazado · devuelto · cerrado_procesado.
  // Abrir registra la primera apertura (queda «En revisión») y NUNCA atiende; solo «Marcar como atendido» atiende.
  // =====================================================================
  const tipoEnvio = x => x.tipo_evento === 'complemento'
    ? (x.posterior_procesamiento ? 'Complemento posterior al procesamiento' : 'Complemento') + (x.version_numero > 1 ? ` · reenvío v${x.version_numero}` : '')
    : x.version_numero > 1 ? `Reenvío v${x.version_numero} (tras devolución)` : 'Hoja original';
  function situacionEnvio(x) {
    const c = [];
    if (x.estado === 'atendido') c.push(x.atencion_tipo === 'automatica'
      ? `<span class="inc-chip" data-e-auto>Atendido automáticamente · ${esc(x.motivo_atencion || '')}</span>`
      : `<span class="inc-chip ok">✓ Atendido por ${esc(x.atendida_por || '')} · ${esc(fechaHora(x.atendida_en))}</span>${x.nota_atencion ? `<small>Nota: ${esc(x.nota_atencion)}</small>` : ''}`);
    else if (x.estado === 'reemplazado') c.push(`<span class="inc-chip">Reemplazado por la versión ${esc(x.version_actual)}</span>`);
    else if (x.estado === 'devuelto') c.push('<span class="inc-chip alerta">Devuelto; espera reenvío del coordinador</span>');
    else if (x.estado === 'cerrado_procesado') c.push('<span class="inc-chip">Cerrado al procesar el periodo</span>');
    else {
      if (x.estado === 'en_revision') c.push(`<span class="inc-chip" data-e-abierta>Abierto por ${esc(x.abierta_por || '')} · ${esc(fechaHora(x.abierta_en))}</span>`);
      c.push(x.lineas_por_decidir > 0 ? `<span class="inc-chip alerta" data-e-imp>${plural(x.lineas_por_decidir, 'importe por decidir', 'importes por decidir')}</span>`
        : '<span class="inc-chip ok" data-e-imp>Importes resueltos</span>');
      if (x.firma_rh_requerida && !x.firma_rh) c.push('<span class="inc-chip alerta">Falta firma de RH</span>');
    }
    if (x.periodo_procesado_en) c.push('<span class="inc-chip">Periodo procesado</span>');
    return c.join(' ');
  }
  async function vistaEnvios() {
    const cont = $('inc-vista');
    const emps = (typeof empresas !== 'undefined' ? empresas : []).filter(e => e.activo !== false);
    cont.innerHTML = `<div class="card">
      <div class="inc-cab"><div><h2>Envíos recibidos</h2><p class="hint">Cada hoja que envía un coordinador —original, reenvío o complemento— llega aquí. Abrir un envío no lo marca como atendido: márcalo cuando termines.</p></div></div>
      <div class="inc-c-filtros"><label for="inc-e-emp">Empresa</label><select id="inc-e-emp"><option value="">Todas</option>${emps.map(e => `<option value="${esc(e.id)}"${S.envEmp === e.id ? ' selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></div>
      <div class="inc-msg" id="inc-e-msg"></div>
      <div id="inc-e-lista"><p class="hint">Cargando…</p></div>
    </div>`;
    $('inc-e-emp').addEventListener('change', () => { S.envEmp = $('inc-e-emp').value || null; listarEnvios(); });
    listarEnvios();
  }
  async function listarEnvios() {
    const el = $('inc-e-lista'); if (!el) return;
    const { data, error } = await sb.rpc('inc_bandeja_envios', { p_empresa: S.envEmp || null, p_dias_atendidos: 30 });
    if (!$('inc-e-lista')) return;
    if (error) { el.innerHTML = errHtml(error); return; }
    const filas = data || [];
    const grupo = (id, titulo, vacio, xs) => `<h3 class="inc-e-grupo" id="inc-e-g-${id}">${titulo} <span>(${xs.length})</span></h3>` + (xs.length
      ? `<table class="inc-lista inc-c-resp" id="inc-e-${id}"><thead><tr><th>Empresa</th><th>Periodo</th><th>Coordinador</th><th>Envío</th><th>Versión</th><th>Recibido</th><th>Situación</th><th></th></tr></thead><tbody>${xs.map(x => {
          const abierto = x.estado === 'nuevo' || x.estado === 'en_revision';
          return `<tr data-evento="${esc(x.evento_id)}" data-estado="${esc(x.estado)}" data-hoja="${esc(x.hoja_id)}">
          <td data-l="Empresa">${esc(x.empresa)}</td><td data-l="Periodo">${esc(fechaLarga(x.periodo_inicio))} – ${esc(fechaLarga(x.periodo_fin))}</td>
          <td data-l="Coordinador">${esc(x.coordinador || '')}</td><td data-l="Envío">${esc(tipoEnvio(x))}</td><td data-l="Versión">v${esc(x.version_numero)}</td>
          <td data-l="Recibido">${esc(fechaHora(x.enviado_en))}</td><td data-l="Situación" class="inc-e-sit">${situacionEnvio(x)}</td>
          <td class="inc-c-acc"><div class="inc-e-acc">${abierto
            ? `<button type="button" class="primary" data-e-abrir="${esc(x.evento_id)}">Abrir</button><button type="button" class="inc-sec" data-e-atender="${esc(x.evento_id)}">Marcar como atendido</button>`
            : `<button type="button" class="inc-sec" data-e-ver="${esc(x.evento_id)}">Ver hoja</button>`}</div>
            ${S.envAtendiendo === x.evento_id ? `<div class="inc-e-form"><label for="inc-e-nota">Nota (opcional)</label><textarea id="inc-e-nota" maxlength="500" placeholder="Qué se revisó o resolvió"></textarea>
              <div class="inc-e-acc"><button type="button" class="inc-sec" id="inc-e-no">Cancelar</button><button type="button" class="primary" id="inc-e-si">Confirmar atendido</button></div></div>` : ''}</td></tr>`;
        }).join('')}</tbody></table>` : `<p class="hint" id="inc-e-vacio-${id}">${vacio}</p>`);
    el.innerHTML = grupo('nuevos', 'Nuevos', 'No hay envíos nuevos.', filas.filter(x => x.estado === 'nuevo'))
      + grupo('revision', 'En revisión', 'Nadie tiene envíos abiertos sin atender.', filas.filter(x => x.estado === 'en_revision'))
      + grupo('cerrados', 'Atendidos y cerrados · últimos 30 días', 'Sin envíos atendidos en los últimos 30 días.', filas.filter(x => !['nuevo', 'en_revision'].includes(x.estado)))
      + '<p class="inc-nota">Un reenvío cierra la versión anterior («Reemplazado») sin borrar su historial. Abrir, atender o cerrar un envío no cambia firmas ni periodos.</p>';
    const porId = new Map(filas.map(x => [x.evento_id, x]));
    const irHoja = x => { S.vista = 'revision'; S.hoja = null; S.rev = { periodoId: x.periodo_id, hojaId: x.hoja_id }; abrir(); };
    el.querySelectorAll('[data-e-abrir]').forEach(b => b.addEventListener('click', async () => {
      const x = porId.get(b.dataset.eAbrir); b.disabled = true;
      const { error: e } = await sb.rpc('inc_envio_abrir', { p_evento: x.evento_id });
      if (e) { b.disabled = false; return msg('inc-e-msg', 'err', limpiarError(e)); }
      irHoja(x);
    }));
    el.querySelectorAll('[data-e-ver]').forEach(b => b.addEventListener('click', () => irHoja(porId.get(b.dataset.eVer))));
    el.querySelectorAll('[data-e-atender]').forEach(b => b.addEventListener('click', () => { S.envAtendiendo = b.dataset.eAtender; listarEnvios(); }));
    if ($('inc-e-no')) $('inc-e-no').addEventListener('click', () => { S.envAtendiendo = null; listarEnvios(); });
    if ($('inc-e-si')) { $('inc-e-nota').focus(); $('inc-e-si').addEventListener('click', async () => {
      $('inc-e-si').disabled = true;
      const { data: r, error: e } = await sb.rpc('inc_envio_atender', { p_evento: S.envAtendiendo, p_nota: $('inc-e-nota').value });
      if (e) { $('inc-e-si').disabled = false; return msg('inc-e-msg', 'err', limpiarError(e)); }
      S.envAtendiendo = null; msg('inc-e-msg', 'ok', r || 'Envío marcado como atendido.');
      await actualizarAviso(); listarEnvios();
    }); }
  }

  // =====================================================================
  // Periodos (Nómina y Administrador)
  // =====================================================================
  async function vistaPeriodos() {
    const cont = $('inc-vista');
    const emps = (typeof empresas !== 'undefined' ? empresas : []).filter(e => e.activo !== false);
    const pers = (typeof periodicidades !== 'undefined' ? periodicidades : []);
    // Dos tarjetas: crear (edición) y consultar la lista (consulta). Mismos controles, ids y llamadas que antes.
    cont.innerHTML = `<div class="card inc-p-crear" id="inc-p-crear-card">
      <div class="inc-cab"><div><h2>Crear periodo</h2><p class="hint">Cada periodo abre una hoja por coordinador. Los coordinadores capturan, envían y la hoja queda cerrada para ellos.</p></div></div>
      <div class="inc-fila">
        <div><label for="inc-p-emp">Empresa</label><select id="inc-p-emp">${emps.map(e => `<option value="${esc(e.id)}">${esc(e.nombre)}</option>`).join('')}</select></div>
        <div><label for="inc-p-per">Periodicidad</label><select id="inc-p-per">${pers.map(p => `<option value="${esc(p.id)}" data-dias="${esc(p.dias_default || 7)}">${esc(p.nombre)}</option>`).join('')}</select></div>
        <div><label for="inc-p-ini">Inicio</label><input type="date" id="inc-p-ini"></div>
        <div><label for="inc-p-fin">Fin</label><input type="date" id="inc-p-fin"></div>
        <div><button type="button" class="primary" id="inc-p-crear">Crear periodo</button></div>
      </div>
      <span class="inc-nota">El fin se calcula con los días de la periodicidad; puedes ajustarlo.</span>
      <div class="inc-msg" id="inc-p-msg"></div>
    </div>
    <div class="card inc-p-lista-card" id="inc-p-lista-card">
      <div class="inc-cab"><div><h2>Periodos de incidencias</h2><p class="hint">Todas las empresas, del más reciente al más antiguo.</p></div></div>
      <div id="inc-p-lista"><p class="hint">Cargando…</p></div>
      <p class="inc-nota">Para revisar las hojas enviadas, decidir importes, firmar y marcar el periodo como procesado, usa «Revisar» o la pestaña «Revisión».</p>
    </div>`;
    const ajustarFin = () => {
      const ini = $('inc-p-ini').value; const opt = $('inc-p-per').selectedOptions[0];
      if (ini && opt) $('inc-p-fin').value = sumar(ini, Math.max(1, Math.round(num(opt.dataset.dias))) - 1);
    };
    const hoy = new Date(); const lun = new Date(Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()));
    lun.setUTCDate(lun.getUTCDate() + ((8 - (lun.getUTCDay() || 7)) % 7 || 7));
    $('inc-p-ini').value = lun.toISOString().slice(0, 10); ajustarFin();
    $('inc-p-ini').addEventListener('change', ajustarFin); $('inc-p-per').addEventListener('change', ajustarFin);
    $('inc-p-crear').addEventListener('click', async () => {
      const b = $('inc-p-crear'); b.disabled = true;
      const { error } = await sb.rpc('inc_crear_periodo', { p_empresa: $('inc-p-emp').value, p_periodicidad: $('inc-p-per').value || null, p_inicio: $('inc-p-ini').value, p_fin: $('inc-p-fin').value });
      b.disabled = false;
      if (error) return msg('inc-p-msg', 'err', limpiarError(error));
      msg('inc-p-msg', 'ok', 'Periodo creado. Los coordinadores ya pueden abrir su hoja.'); listarPeriodos();
    });
    listarPeriodos();
  }
  async function listarPeriodos() {
    const { data, error } = await sb.from('inc_periodos').select('id, empresa_id, inicio, fin, procesado_en').order('inicio', { ascending: false }).limit(60);
    const el = $('inc-p-lista'); if (!el) return;
    if (error) { el.innerHTML = `<div class="inc-msg err" style="display:block">${esc(limpiarError(error))}</div>`; return; }
    if (!data.length) { el.innerHTML = '<p class="hint">Todavía no hay periodos.</p>'; return; }
    const { data: hojas } = await sb.from('inc_hojas').select('periodo_id, estado, tipo');
    const porPer = new Map(); (hojas || []).filter(h => h.tipo === 'normal').forEach(h => { const a = porPer.get(h.periodo_id) || { env: 0, tot: 0 }; a.tot++; if (h.estado !== 'borrador') a.env++; porPer.set(h.periodo_id, a); });
    el.innerHTML = `<table class="inc-lista inc-c-resp" id="inc-p-periodos"><thead><tr><th>Empresa</th><th>Periodo</th><th>Hojas enviadas</th><th>Estado</th><th></th></tr></thead><tbody>${data.map(p => {
      const a = porPer.get(p.id) || { env: 0, tot: 0 };
      return `<tr data-periodo="${esc(p.id)}"><td data-l="Empresa">${esc(nombreEmpresa(p.empresa_id))}</td><td data-l="Periodo">${esc(fechaLarga(p.inicio))} – ${esc(fechaLarga(p.fin))}</td><td data-l="Hojas enviadas">${a.env} de ${a.tot} enviadas</td><td data-l="Estado">${p.procesado_en ? '<span class="inc-estado procesada">Procesado</span>' : '<span class="inc-estado borrador">Abierto</span>'}</td>
        <td class="inc-c-acc"><button type="button" class="inc-sec" data-p-rev="${esc(p.id)}">Revisar</button></td></tr>`;
    }).join('')}</tbody></table>`;
    // Cada fila abre su propio periodo en «Revisión» (antes la lista era solo informativa).
    el.querySelectorAll('[data-p-rev]').forEach(b => b.addEventListener('click', () => { S.vista = 'revision'; S.hoja = null; S.rev = { periodoId: b.dataset.pRev }; abrir(); }));
  }

  // =====================================================================
  // Configuración (Administrador)
  // =====================================================================
  const TIPOS = [['horas_extra', 'Horas extra (dobles y triples)'], ['horas', 'Horas sencillas'], ['domingo', 'Domingo trabajado'], ['turno', 'Turno'], ['descuento', 'Descuento operativo'], ['otro', 'Otro']];
  const UNIDADES = [['horas', 'Horas'], ['turnos', 'Turnos'], ['dias', 'Días'], ['importe', 'Importe']];
  const MODOS = [['beehuman', 'Calcula BeeHuman'], ['tarifa', 'Tarifa propia'], ['sin_importe', 'Sin importe']];
  const PLANTILLAS = {
    he: { nombre: 'Horas extra', abreviatura: 'HE', tipo: 'horas_extra', unidad: 'horas', modo: 'beehuman' },
    dom: { nombre: 'Domingo trabajado', abreviatura: 'DOM', tipo: 'domingo', unidad: 'dias', modo: 'beehuman' },
    tn: { nombre: 'Turno nocturno', abreviatura: 'T', tipo: 'turno', unidad: 'turnos', modo: 'tarifa', tarifa: 700 },
    desc: { nombre: 'Descuento operativo', abreviatura: 'DESC', tipo: 'descuento', unidad: 'importe', modo: 'tarifa', tarifa: 1 }
  };
  const opciones = (lista, v) => lista.map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n}</option>`).join('');

  const nombreClasif = id => { const c = (S.cfg.clasificaciones || []).find(x => x.id === id); return c ? c.nombre : 'Clasificación'; };
  function valorConcepto(c) {
    if (c.tipo === 'descuento') return 'Importe capturado';
    if (c.modo === 'sin_importe') return 'Sin importe';
    const area = S.cfg.tarifas.some(t => t.concepto_id === c.id) ? ' + por área' : '';
    if (c.tarifa != null && (c.modo === 'tarifa' || c.tipo === 'domingo')) return dinero(c.tarifa) + (c.unidad === 'horas' ? ' por hora' : '') + area + (c.tipo === 'horas_extra' ? ' × dobles / triples' : '');
    if (c.tipo === 'horas_extra') return 'Sueldo ÷ jornada × dobles / triples';
    if (c.tipo === 'horas' || c.unidad === 'horas') return 'Sueldo ÷ jornada' + (c.factor != null && Number(c.factor) !== 1 ? ' × ' + c.factor : '');
    if (c.tipo === 'domingo') return 'Prima dominical';
    return c.factor != null ? 'Sueldo diario × ' + c.factor : 'Sueldo diario';
  }

  async function vistaConfig() {
    const cont = $('inc-vista');
    const emps = (typeof empresas !== 'undefined' ? empresas : []).filter(e => e.activo !== false);
    if (!S.cfg.empresaId && emps.length) S.cfg.empresaId = emps[0].id;
    cont.innerHTML = `<div class="card">
      <div class="inc-cab"><div><h2>Configuración de incidencias</h2><p class="hint">Conceptos, cálculo y responsables por empresa. Los cambios no alteran hojas ya enviadas: cada envío conserva la configuración con la que se calculó.</p></div>
      <div style="min-width:240px"><label for="inc-c-emp" class="inc-nota">Empresa</label><select id="inc-c-emp">${emps.map(e => `<option value="${esc(e.id)}" ${e.id === S.cfg.empresaId ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select></div></div>
      <div id="inc-c-cuerpo"><p class="hint">Cargando…</p></div></div>`;
    $('inc-c-emp').addEventListener('change', e => { S.cfg.empresaId = e.target.value; S.cfg.editando = null; S.cfg.editPrm = false; cargarConfig(); });
    cargarConfig();
  }
  async function cargarConfig() {
    const emp = S.cfg.empresaId;
    const [prm, con, are, cls] = await Promise.all([
      sb.from('inc_parametros').select('*').eq('empresa_id', emp).maybeSingle(),
      sb.from('inc_conceptos').select('*').eq('empresa_id', emp).order('orden').order('nombre'),
      sb.from('areas').select('id, nombre').order('nombre'),
      sb.from('clasificaciones_personal').select('id, nombre').order('nombre')
    ]);
    const err = prm.error || con.error;
    if (err) { $('inc-c-cuerpo').innerHTML = `<div class="inc-msg err" style="display:block">${esc(limpiarError(err))}</div>`; return; }
    S.cfg.prm = prm.data; S.cfg.conceptos = con.data || []; S.cfg.areas = are.data || []; S.cfg.clasificaciones = cls.data || [];
    // B1: usuarios que pueden firmar (Administrador y Nómina). Sin B1 en la base, queda vacío y se conserva «Designarme».
    const rs = await sb.rpc('usuarios_responsables');
    S.cfg.responsables = rs.error ? null : (rs.data || []);
    const ids = S.cfg.conceptos.map(c => c.id);
    const ta = ids.length ? await sb.from('inc_tarifas_area').select('*').in('concepto_id', ids) : { data: [] };
    S.cfg.tarifas = ta.data || [];
    pintarConfig();
  }
  function pintarConfig() {
    const p = S.cfg.prm || { base_calculo: 'mixto', jornada_horas: 8, umbral_triples_semana: 9, factor_doble: 2, factor_triple: 3, aviso_horas_dia: 3, aviso_dias_semana: 3, prima_dominical_pct: 25 };
    const resp = (uid) => {
      if (!uid) return 'Sin designar';
      const u = (S.cfg.responsables || []).find(x => x.user_id === uid);
      if (!u) return uid === S.usuarioId ? 'Tú' : 'Otro usuario';
      return u.nombre + (uid === S.usuarioId ? ' (tú)' : '') + (u.activo ? '' : ' — acceso desactivado: designa a otra persona');
    };
    const opResp = (sel) => '<option value="">Sin designar</option>' + (S.cfg.responsables || []).filter(u => u.activo || u.user_id === sel)
      .map(u => `<option value="${esc(u.user_id)}" ${u.user_id === sel ? 'selected' : ''} ${u.activo ? '' : 'disabled'}>${esc(u.nombre)} · ${u.rol === 'administrador' ? 'Administrador' : 'Nómina'}${u.user_id === S.usuarioId ? ' (tú)' : ''}</option>`).join('');
    const ed = S.cfg.editando || {};
    const soloLectura = rolActual !== 'administrador';
    // El formulario de concepto solo se muestra al pulsar «Nuevo concepto», una plantilla o «Editar».
    const formCon = !soloLectura && S.cfg.editando != null;
    const BASES = [['mixto', 'Mixto (todos los esquemas)'], ['bruto', 'Solo bruto'], ['neto', 'Solo neto']];
    const nf = v => (v == null || v === '') ? '—' : String(Number(v));
    // Consulta: todos ven los valores. Edición: solo el Administrador, con «Editar parámetros»
    // (abierta de entrada si la empresa todavía no tiene parámetros guardados).
    const editPrm = !soloLectura && (!!S.cfg.editPrm || !S.cfg.prm);
    const consultaPrm = [
      ['Base de cálculo', (BASES.find(x => x[0] === p.base_calculo) || [, p.base_calculo])[1]],
      ['Horas de la jornada', nf(p.jornada_horas) + ' h'],
      ['Horas dobles por semana antes de triples', p.umbral_triples_semana == null ? 'Sin triples' : nf(p.umbral_triples_semana) + ' h'],
      ['Factor de horas dobles', '× ' + nf(p.factor_doble ?? 2)],
      ['Factor de horas triples', '× ' + nf(p.factor_triple)],
      ['Aviso: horas extra por día', nf(p.aviso_horas_dia) + ' h'],
      ['Aviso: días con horas extra por semana', nf(p.aviso_dias_semana)],
      ['Prima dominical', nf(p.prima_dominical_pct) + ' %']
    ];
    $('inc-c-cuerpo').innerHTML = `
      <div class="inc-sec-cab"><h3 class="inc-sec-t">Parámetros de cálculo</h3>
        ${!soloLectura && S.cfg.prm && !editPrm ? '<div class="inc-acciones"><button type="button" class="inc-sec" id="inc-c-editar-prm">Editar parámetros</button></div>' : ''}</div>
      ${S.cfg.prm || soloLectura ? `<div class="inc-consulta" id="inc-c-prm-consulta" ${editPrm ? 'hidden' : ''}>${consultaPrm.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>
      ${S.cfg.prm ? '' : '<p class="inc-nota" id="inc-c-prm-pred">Valores predeterminados: el Administrador todavía no guarda los parámetros de esta empresa.</p>'}` : ''}
      <span class="inc-nota">Historial de asignaciones desde: ${p.inicio_historial ? esc(fechaLarga(p.inicio_historial)) : 'se fija al crear el primer periodo'}</span>
      ${soloLectura ? '' : `<div class="inc-form-caja" id="inc-c-prm-form" ${editPrm ? '' : 'hidden'}>
      <h3>${S.cfg.prm ? 'Editar parámetros' : 'Definir parámetros'}</h3>
      <div class="inc-fila">
        <div><label for="inc-c-base">Base de cálculo</label><select id="inc-c-base">${opciones([['mixto', 'Mixto (todos los esquemas)'], ['bruto', 'Solo bruto'], ['neto', 'Solo neto']], p.base_calculo)}</select></div>
        <div><label for="inc-c-jor">Horas de la jornada</label><input id="inc-c-jor" type="number" step="0.5" min="1" value="${esc(p.jornada_horas)}"></div>
        <div><label for="inc-c-umb">Horas dobles por semana antes de triples</label><input id="inc-c-umb" type="number" step="0.5" min="0" placeholder="Vacío = sin triples" value="${esc(p.umbral_triples_semana ?? '')}"></div>
        <div><label for="inc-c-fdo">Factor de horas dobles</label><input id="inc-c-fdo" type="number" step="0.1" min="0" value="${esc(p.factor_doble ?? 2)}"></div>
        <div><label for="inc-c-ftr">Factor de horas triples</label><input id="inc-c-ftr" type="number" step="0.1" min="0" value="${esc(p.factor_triple)}"></div>
        <div><label for="inc-c-avh">Aviso: horas extra por día</label><input id="inc-c-avh" type="number" step="0.5" min="0" value="${esc(p.aviso_horas_dia)}"></div>
        <div><label for="inc-c-avd">Aviso: días con horas extra por semana</label><input id="inc-c-avd" type="number" step="1" min="0" value="${esc(p.aviso_dias_semana)}"></div>
        <div><label for="inc-c-pdm">Prima dominical (%)</label><input id="inc-c-pdm" type="number" step="0.5" min="0" value="${esc(p.prima_dominical_pct)}"></div>
      </div>
      <p class="inc-nota">Valor por hora = tarifa del concepto, o sueldo diario del esquema ÷ horas de la jornada. Horas extra: × factor de dobles hasta el umbral de la semana (lunes a domingo, sumando todos los días); después × factor de triples. Umbral vacío: todas dobles.</p>
      <div class="inc-acciones"><button type="button" class="primary" id="inc-c-guardar-prm">Guardar parámetros</button>
        ${S.cfg.prm ? '<button type="button" class="inc-sec" id="inc-c-cancelar-prm">Cancelar</button>' : ''}</div>
      </div>`}
      <div class="inc-msg" id="inc-c-msg-prm"></div>

      <div class="inc-sec-cab"><h3 class="inc-sec-t">Responsables que firman</h3></div>
      <p class="hint">Nómina: <b>${resp(p.responsable_nomina_user)}</b> · RH: <b>${resp(p.responsable_rh_user)}</b></p>
      ${soloLectura ? '' : (S.cfg.responsables ? `<div class="inc-fila" id="inc-c-resp-form">
        <div><label for="inc-c-resp-nomina">Responsable de Nómina</label><select id="inc-c-resp-nomina">${opResp(p.responsable_nomina_user)}</select></div>
        <div><label for="inc-c-resp-rh">Responsable de RH</label><select id="inc-c-resp-rh">${opResp(p.responsable_rh_user)}</select></div></div>
      <div class="inc-acciones"><button type="button" class="primary" id="inc-c-guardar-resp">Guardar responsables</button>
        <button type="button" class="inc-sec" data-inc-resp="responsable_nomina_user">Designarme responsable de Nómina</button>
        <button type="button" class="inc-sec" data-inc-resp="responsable_rh_user">Designarme responsable de RH</button></div>
      <p class="inc-nota">Solo pueden firmar usuarios activos con rol Administrador o Nómina. Los usuarios se administran en «Usuarios».</p>`
      : `<div class="inc-acciones"><button type="button" class="inc-sec" data-inc-resp="responsable_nomina_user">Designarme responsable de Nómina</button>
        <button type="button" class="inc-sec" data-inc-resp="responsable_rh_user">Designarme responsable de RH</button></div>`)}
      <div class="inc-msg" id="inc-c-msg-resp"></div>

      <div class="inc-sec-cab"><h3 class="inc-sec-t">Conceptos (columnas de la hoja)</h3>
        ${soloLectura || formCon ? '' : '<div class="inc-acciones"><button type="button" class="primary" id="inc-c-nuevo">Nuevo concepto</button></div>'}</div>
      ${soloLectura ? '' : `<div class="inc-acciones"><span class="inc-nota">Rellenar el formulario con una plantilla:</span>
        ${Object.entries(PLANTILLAS).map(([k, t]) => `<button type="button" class="inc-sec" data-inc-plantilla="${k}">${esc(t.nombre)}</button>`).join('')}</div>`}
      ${S.cfg.conceptos.length ? `<div class="inc-tabla-wrap" style="max-height:none"><table class="inc-lista inc-c-resp inc-k-lista" id="inc-c-conceptos"><thead><tr><th>Columna</th><th>Concepto</th><th>Unidad</th><th>Cálculo</th><th>Valor</th><th>Esquema preferido</th><th>Estado</th><th></th></tr></thead><tbody>
        ${S.cfg.conceptos.map(c => `<tr><td class="inc-c-nombre"><b>${esc(c.abreviatura)}</b> <span class="inc-m-solo">· ${esc(c.nombre)}</span></td><td data-l="Concepto" class="inc-m-oculto">${esc(c.nombre)}</td><td data-l="Unidad">${esc((UNIDADES.find(u => u[0] === c.unidad) || [, c.unidad])[1])}</td>
          <td data-l="Cálculo">${esc((MODOS.find(m => m[0] === c.modo) || [, c.modo])[1])}</td>
          <td data-l="Valor">${esc(valorConcepto(c))}</td>
          <td data-l="Esquema preferido">${c.modo === 'tarifa' && c.tipo !== 'descuento' ? esc(c.clasificacion_pago_id ? nombreClasif(c.clasificacion_pago_id) : 'Sin preferido') : '—'}</td>
          <td data-l="Estado">${c.activo ? '<span class="inc-estado enviada">Activo</span>' : '<span class="inc-estado borrador">Inactivo</span>'}</td>
          <td class="inc-c-acc${soloLectura ? ' inc-c-vacia' : ''}">${soloLectura ? '' : `<button type="button" class="inc-sec" data-inc-editar="${esc(c.id)}">Editar</button>`}</td></tr>`).join('')}</tbody></table></div>`
        : `<p class="hint">${soloLectura ? 'Sin conceptos todavía. Los da de alta el Administrador.' : 'Sin conceptos todavía. Pulsa «Nuevo concepto» o elige una plantilla para rellenar el formulario, y después «Agregar concepto».'}</p>`}
      ${soloLectura ? '' : `<div id="inc-c-form" class="inc-form-caja" ${formCon ? '' : 'hidden'}>
      <h3 id="inc-c-form-titulo">${ed.id ? 'Editar concepto: ' + esc(ed.nombre || '') : 'Nuevo concepto'}</h3>
      <div class="inc-fila">
        <div><label for="inc-k-nom">Nombre</label><input id="inc-k-nom" maxlength="60" value="${esc(ed.nombre || '')}"></div>
        <div><label for="inc-k-abr">Abreviatura (columna)</label><input id="inc-k-abr" maxlength="6" value="${esc(ed.abreviatura || '')}"></div>
        <div><label for="inc-k-tipo">Tipo</label><select id="inc-k-tipo">${opciones(TIPOS, ed.tipo || 'horas_extra')}</select></div>
        <div><label for="inc-k-uni">Unidad</label><select id="inc-k-uni">${opciones(UNIDADES, ed.unidad || 'horas')}</select></div>
        <div><label for="inc-k-modo">Cálculo</label><select id="inc-k-modo">${opciones(MODOS, ed.modo || 'beehuman')}</select></div>
        <div><label for="inc-k-tar">Tarifa por unidad (opcional)</label><input id="inc-k-tar" type="number" step="0.01" min="0" value="${esc(ed.tarifa ?? '')}"></div>
        <div><label for="inc-k-fac">Factor (turnos y otros)</label><input id="inc-k-fac" type="number" step="0.01" min="0" value="${esc(ed.factor ?? '')}"></div>
        <div id="inc-k-cls-caja"><label for="inc-k-cls">Esquema preferido (tarifa)</label><select id="inc-k-cls"><option value="">Sin preferido</option>${(S.cfg.clasificaciones || []).map(x => `<option value="${esc(x.id)}" ${x.id === ed.clasificacion_pago_id ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></div>
        <div><label for="inc-k-ord">Orden</label><input id="inc-k-ord" type="number" step="1" value="${esc(ed.orden ?? S.cfg.conceptos.length + 1)}"></div>
      </div>
      <p class="inc-nota" id="inc-k-ayuda"></p>
      <div class="inc-acciones"><button type="button" class="primary" id="inc-k-guardar">${ed.id ? 'Guardar cambios' : 'Agregar concepto'}</button>
        ${ed.id ? `<button type="button" class="inc-sec" id="inc-k-activo">${ed.activo ? 'Desactivar' : 'Activar'}</button>` : ''}<button type="button" class="inc-sec" id="inc-k-cancelar">Cancelar</button></div>
      ${ed.id && (ed.modo === 'tarifa' || ed.tipo === 'domingo') && ed.tipo !== 'descuento' ? `
        <h3 style="margin:18px 0 4px">Tarifa por área para ${esc(ed.nombre)}</h3>
        <p class="hint">Sustituye la tarifa general para las personas de esa área.</p>
        ${S.cfg.tarifas.filter(t => t.concepto_id === ed.id).map(t => `<div class="inc-acciones"><span>${esc((S.cfg.areas.find(a => a.id === t.area_id) || {}).nombre || 'Área')}: <b>${esc(dinero(t.tarifa))}</b></span><button type="button" class="inc-peligro" data-inc-quitar-tarifa="${esc(t.id)}">Quitar</button></div>`).join('')}
        <div class="inc-fila"><div><label for="inc-t-area">Área</label><select id="inc-t-area">${S.cfg.areas.map(a => `<option value="${esc(a.id)}">${esc(a.nombre)}</option>`).join('')}</select></div>
          <div><label for="inc-t-monto">Tarifa</label><input id="inc-t-monto" type="number" step="0.01" min="0"></div>
          <div><button type="button" class="inc-sec" id="inc-t-agregar">Agregar tarifa por área</button></div></div>
        <div class="inc-msg" id="inc-c-msg-tar"></div>` : ''}
      </div>`}
      <div class="inc-msg" id="inc-c-msg-con"></div>`;
    if (soloLectura) {
      $('inc-c-cuerpo').insertAdjacentHTML('afterbegin', '<div class="inc-msg info" style="display:block" id="inc-c-solo-lectura">Consulta: la configuración de cálculo la cambia el Administrador.</div>');
      return;
    }
    if ($('inc-c-editar-prm')) $('inc-c-editar-prm').addEventListener('click', () => { S.cfg.editPrm = true; pintarConfig(); const f = $('inc-c-prm-form'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    if ($('inc-c-cancelar-prm')) $('inc-c-cancelar-prm').addEventListener('click', () => { S.cfg.editPrm = false; pintarConfig(); });
    if ($('inc-c-nuevo')) $('inc-c-nuevo').addEventListener('click', () => { S.cfg.editando = {}; pintarConfig(); const f = $('inc-c-form'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); $('inc-k-nom').focus({ preventScroll: true }); });
    const ayuda = () => {
      const t = $('inc-k-tipo').value, m = $('inc-k-modo').value;
      const textos = {
        horas_extra: m === 'tarifa' ? 'Tarifa por hora × factor de dobles hasta el umbral semanal de la empresa; después × factor de triples.' : m === 'sin_importe' ? 'Solo horas, sin importe.' : 'Valor por hora = sueldo diario del esquema ÷ horas de jornada; × factor de dobles hasta el umbral semanal, después × factor de triples.',
        horas: m === 'tarifa' ? 'Horas × tarifa (sin dobles ni triples).' : m === 'sin_importe' ? 'Solo horas, sin importe.' : 'Horas × sueldo diario del esquema ÷ horas de jornada (sin dobles ni triples).',
        domingo: 'Si tiene tarifa (general o por área) esa es el pago completo; si no, se calcula la prima dominical sobre el sueldo diario.',
        turno: m === 'tarifa' ? 'Tarifa fija por turno.' : 'Calcula BeeHuman: sueldo diario × factor (por ejemplo 0.25 = 25 % de prima).',
        descuento: 'Importe capturado por el coordinador con motivo y conformidad; Nómina decide si se aplica.',
        otro: m === 'tarifa' ? 'Cantidad × tarifa.' : m === 'sin_importe' ? 'Solo cantidades, sin importe.' : 'Calcula BeeHuman: cantidad × sueldo diario × factor.'
      };
      $('inc-k-ayuda').textContent = (textos[t] || '') + (m === 'tarifa' && t !== 'descuento' ? ' El importe se liga al esquema preferido si la persona tiene exactamente uno vigente; sin preferido, si tiene un solo esquema. Si no, Nómina lo asigna en la revisión.' : '');
      $('inc-k-cls-caja').hidden = !(m === 'tarifa' && t !== 'descuento');
      if (t === 'descuento') { $('inc-k-uni').value = 'importe'; $('inc-k-modo').value = 'tarifa'; $('inc-k-tar').value = 1; }
    };
    ['inc-k-tipo', 'inc-k-modo'].forEach(id => $(id).addEventListener('change', ayuda)); ayuda();
    $('inc-c-guardar-prm').addEventListener('click', guardarParametros);
    document.querySelectorAll('[data-inc-resp]').forEach(b => b.addEventListener('click', () => designar(b.dataset.incResp)));
    if ($('inc-c-guardar-resp')) $('inc-c-guardar-resp').addEventListener('click', () => designar(null, {
      responsable_nomina_user: $('inc-c-resp-nomina').value || null, responsable_rh_user: $('inc-c-resp-rh').value || null }));
    document.querySelectorAll('[data-inc-plantilla]').forEach(b => b.addEventListener('click', () => {
      S.cfg.editando = Object.assign({}, PLANTILLAS[b.dataset.incPlantilla]); pintarConfig();
      // La plantilla solo rellena: el concepto no existe hasta pulsar «Agregar concepto» (hallazgo 1 del piloto).
      msg('inc-c-msg-con', 'info', `Formulario rellenado con «${PLANTILLAS[b.dataset.incPlantilla].nombre}». Todavía no se guarda: revisa los datos y pulsa «Agregar concepto».`);
      const f = $('inc-c-form'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); $('inc-k-nom').focus({ preventScroll: true });
    }));
    document.querySelectorAll('[data-inc-editar]').forEach(b => b.addEventListener('click', () => { S.cfg.editando = Object.assign({}, S.cfg.conceptos.find(c => c.id === b.dataset.incEditar)); pintarConfig(); const f = $('inc-c-form'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
    $('inc-k-guardar').addEventListener('click', guardarConcepto);
    if ($('inc-k-cancelar')) $('inc-k-cancelar').addEventListener('click', () => { S.cfg.editando = null; pintarConfig(); });
    if ($('inc-k-activo')) $('inc-k-activo').addEventListener('click', async () => {
      const { error } = await sb.from('inc_conceptos').update({ activo: !ed.activo }).eq('id', ed.id);
      if (error) return msg('inc-c-msg-con', 'err', limpiarError(error));
      S.cfg.editando = null; cargarConfig();
    });
    if ($('inc-t-agregar')) $('inc-t-agregar').addEventListener('click', async () => {
      const monto = $('inc-t-monto').value;
      if (monto === '') return msg('inc-c-msg-tar', 'err', 'Escribe la tarifa.');
      const { error } = await sb.from('inc_tarifas_area').insert({ tenant_id: S.tenantId, concepto_id: ed.id, area_id: $('inc-t-area').value, tarifa: num(monto) });
      if (error) return msg('inc-c-msg-tar', 'err', error.code === '23505' ? 'Esa área ya tiene tarifa para este concepto.' : limpiarError(error));
      cargarConfig();
    });
    document.querySelectorAll('[data-inc-quitar-tarifa]').forEach(b => b.addEventListener('click', async () => {
      const { error } = await sb.from('inc_tarifas_area').delete().eq('id', b.dataset.incQuitarTarifa);
      if (error) return msg('inc-c-msg-tar', 'err', limpiarError(error));
      cargarConfig();
    }));
  }
  async function guardarParametros() {
    const v = {
      base_calculo: $('inc-c-base').value, jornada_horas: num($('inc-c-jor').value),
      umbral_triples_semana: $('inc-c-umb').value.trim() === '' ? null : num($('inc-c-umb').value),
      factor_doble: num($('inc-c-fdo').value), factor_triple: num($('inc-c-ftr').value), aviso_horas_dia: num($('inc-c-avh').value), aviso_dias_semana: Math.round(num($('inc-c-avd').value)),
      prima_dominical_pct: num($('inc-c-pdm').value), actualizado_por: S.usuarioId, actualizado_en: new Date().toISOString()
    };
    if (v.jornada_horas <= 0) return msg('inc-c-msg-prm', 'err', 'Las horas de la jornada deben ser mayores a cero.');
    if (!(v.factor_doble > 0) || !(v.factor_triple > 0)) return msg('inc-c-msg-prm', 'err', 'Los factores de dobles y triples deben ser mayores a cero.');
    const r = S.cfg.prm ? await sb.from('inc_parametros').update(v).eq('empresa_id', S.cfg.empresaId)
      : await sb.from('inc_parametros').insert(Object.assign({ empresa_id: S.cfg.empresaId, tenant_id: S.tenantId }, v));
    if (r.error) return msg('inc-c-msg-prm', 'err', limpiarError(r.error));
    S.cfg.editPrm = false; await cargarConfig(); msg('inc-c-msg-prm', 'ok', 'Parámetros guardados. Aplican a las hojas que se envíen desde ahora.');
  }
  async function designar(campo, valores) {
    const v = valores || { [campo]: S.usuarioId };
    const r = S.cfg.prm ? await sb.from('inc_parametros').update(v).eq('empresa_id', S.cfg.empresaId)
      : await sb.from('inc_parametros').insert(Object.assign({ empresa_id: S.cfg.empresaId, tenant_id: S.tenantId }, v));
    if (r.error) return msg('inc-c-msg-resp', 'err', limpiarError(r.error));
    await cargarConfig(); msg('inc-c-msg-resp', 'ok', 'Responsable designado.');
  }
  async function guardarConcepto() {
    const ed = S.cfg.editando || {};
    const v = {
      nombre: $('inc-k-nom').value.trim(), abreviatura: $('inc-k-abr').value.trim().toUpperCase(), tipo: $('inc-k-tipo').value,
      unidad: $('inc-k-uni').value, modo: $('inc-k-modo').value, orden: Math.round(num($('inc-k-ord').value)),
      tarifa: $('inc-k-tar').value === '' ? null : num($('inc-k-tar').value), factor: $('inc-k-fac').value === '' ? null : num($('inc-k-fac').value),
      clasificacion_pago_id: null
    };
    if (v.modo === 'tarifa' && v.tipo !== 'descuento') v.clasificacion_pago_id = $('inc-k-cls').value || null;
    if (!v.nombre || !v.abreviatura) return msg('inc-c-msg-con', 'err', 'Nombre y abreviatura son obligatorios.');
    if (v.modo === 'tarifa' && v.tarifa == null) return msg('inc-c-msg-con', 'err', 'El cálculo «Tarifa propia» necesita una tarifa.');
    const r = ed.id ? await sb.from('inc_conceptos').update(v).eq('id', ed.id)
      : await sb.from('inc_conceptos').insert(Object.assign({ tenant_id: S.tenantId, empresa_id: S.cfg.empresaId, activo: true }, v));
    if (r.error) return msg('inc-c-msg-con', 'err', r.error.code === '23505' ? 'Ya existe un concepto con esa abreviatura en la empresa.' : limpiarError(r.error));
    S.cfg.editando = null; await cargarConfig(); msg('inc-c-msg-con', 'ok', 'Concepto guardado.');
  }

  // =====================================================================
  // Coordinador: mis hojas
  // =====================================================================
  // Ids de las hojas candidatas que no tienen personas asignadas ni capturas (celdas, cantidades u observaciones).
  async function hojasVaciasSinPersonas(cands) {
    if (!cands.length) return new Set();
    const ids = cands.map(x => x.id);
    const [ce, ca, ob, ...gente] = await Promise.all([
      sb.from('inc_celdas').select('hoja_id').in('hoja_id', ids),
      sb.from('inc_cantidades').select('hoja_id').in('hoja_id', ids),
      sb.from('inc_observaciones').select('hoja_id').in('hoja_id', ids),
      ...ids.map(id => sb.rpc('inc_personas_hoja', { p_hoja: id }))
    ]);
    if (ce.error || ca.error || ob.error || gente.some(g => g.error)) return new Set();
    const conCaptura = new Set([...(ce.data || []), ...(ca.data || []), ...(ob.data || [])].map(x => x.hoja_id));
    return new Set(ids.filter((id, i) => !conCaptura.has(id) && !(gente[i].data || []).length));
  }

  async function vistaMisHojas() {
    const cont = $('inc-vista');
    cont.innerHTML = `<div class="card"><h2>Mis hojas de incidencias</h2>
      <p class="hint">Captura lo que no fue un día normal de tu gente y envía la hoja al cerrar el periodo. Al enviarla queda cerrada para ti; si hay un error, Nómina te la devuelve o puedes mandar un complemento.</p>
      <div id="inc-h-lista"><p class="hint">Cargando…</p></div><div class="inc-msg" id="inc-h-msg"></div></div>`;
    if (!rolPersonalId) { $('inc-h-lista').innerHTML = '<p class="hint">Tu usuario no está ligado a una ficha de persona. Pide al administrador que lo vincule.</p>'; return; }
    // La base ya filtra: solo periodos donde el coordinador tiene personal o una hoja suya.
    const [per, hj] = await Promise.all([
      sb.from('inc_periodos').select('id, empresa_id, inicio, fin, procesado_en').order('inicio', { ascending: false }).limit(30),
      sb.from('inc_hojas').select('id, periodo_id, tipo, estado, version_actual, hoja_raiz_id, observacion_general, creado_en').order('creado_en'),
      cargarEmpresasVisibles()
    ]);
    if (per.error || hj.error) { $('inc-h-lista').innerHTML = `<div class="inc-msg err" style="display:block">${esc(limpiarError(per.error || hj.error))}</div>`; return; }
    if (!per.data.length) { $('inc-h-lista').innerHTML = '<p class="hint">Nómina todavía no abre ningún periodo.</p>'; return; }
    const hojas = hj.data || [];
    // Hojas vacías sin personas (misma regla que la hoja y la base): se ofrecen como «Ver hoja», no «Capturar».
    const vacias = await hojasVaciasSinPersonas(hojas.filter(x => x.tipo === 'normal' && x.estado === 'borrador' && !x.version_actual
      && !String(x.observacion_general || '').trim() && !String(obsGralLeer(x.id) || '').trim()));
    $('inc-h-lista').innerHTML = `<table class="inc-lista"><thead><tr><th>Periodo</th><th>Empresa</th><th>Mi hoja</th><th></th></tr></thead><tbody>${per.data.map(p => {
      const h = hojas.find(x => x.periodo_id === p.id && x.tipo === 'normal');
      const comps = hojas.filter(x => x.periodo_id === p.id && x.tipo === 'complemento');
      const estado = h ? `<span class="inc-estado ${h.estado}">${ESTADOS[h.estado]}</span>` : (p.procesado_en ? '<span class="inc-estado procesada">Procesado</span>' : '<span class="inc-estado borrador">Sin abrir</span>');
      const accion = h ? `<button type="button" class="inc-sec" data-inc-hoja="${esc(h.id)}">${vacias.has(h.id) ? 'Ver hoja' : h.estado === 'borrador' || h.estado === 'devuelta' ? 'Capturar' : 'Ver'}</button>`
        : (p.procesado_en ? '' : `<button type="button" class="primary" style="margin:0" data-inc-abrir="${esc(p.id)}">Abrir hoja</button>`);
      return `<tr><td>${esc(fechaLarga(p.inicio))} – ${esc(fechaLarga(p.fin))}</td><td>${esc(nombreEmpresa(p.empresa_id) || '—')}</td><td>${estado}${comps.length ? ` <span class="inc-nota">+ ${comps.length} complemento${comps.length > 1 ? 's' : ''}</span>` : ''}</td><td>${accion}
        ${comps.map((c, i) => `<button type="button" class="inc-sec" data-inc-hoja="${esc(c.id)}">Complemento ${i + 1}</button>`).join(' ')}</td></tr>`;
    }).join('')}</tbody></table>`;
    document.querySelectorAll('[data-inc-hoja]').forEach(b => b.addEventListener('click', () => { S.hoja = { id: b.dataset.incHoja }; vistaHoja(b.dataset.incHoja); }));
    document.querySelectorAll('[data-inc-abrir]').forEach(b => b.addEventListener('click', async () => {
      const { data, error } = await sb.rpc('inc_abrir_hoja', { p_periodo: b.dataset.incAbrir });
      if (error) return msg('inc-h-msg', 'err', limpiarError(error));
      S.hoja = { id: data }; vistaHoja(data);
    }));
  }

  // =====================================================================
  // Coordinador: la hoja
  // =====================================================================
  async function vistaHoja(hojaId) {
    const cont = $('inc-vista');
    cont.innerHTML = '<div class="card"><p class="hint">Cargando la hoja…</p></div>';
    const { data: h, error: e1 } = await sb.from('inc_hojas').select('*').eq('id', hojaId).maybeSingle();
    if (e1 || !h) { cont.innerHTML = `<div class="card"><div class="inc-msg err" style="display:block">${esc(limpiarError(e1 || 'No se encontró la hoja.'))}</div></div>`; return; }
    const [pe, gente, ce, ca, ob, co, ev, pr] = await Promise.all([
      sb.from('inc_periodos').select('*').eq('id', h.periodo_id).single(),
      sb.rpc('inc_personas_hoja', { p_hoja: hojaId }),
      sb.from('inc_celdas').select('*').eq('hoja_id', hojaId),
      sb.from('inc_cantidades').select('*').eq('hoja_id', hojaId),
      sb.from('inc_observaciones').select('*').eq('hoja_id', hojaId),
      sb.from('inc_conceptos').select('*').order('orden').order('nombre'),
      sb.from('inc_eventos').select('*').eq('hoja_id', hojaId).order('creado_en', { ascending: false }),
      sb.from('proyectos').select('id, nombre').order('nombre')
    ]);
    const err = pe.error || gente.error || ce.error || ca.error || ob.error || co.error;
    if (err) { cont.innerHTML = `<div class="card"><div class="inc-msg err" style="display:block">${esc(limpiarError(err))}</div></div>`; return; }
    if (!S.empVisibles.has(pe.data.empresa_id)) await cargarEmpresasVisibles();
    const periodo = pe.data;
    const conceptos = (co.data || []).filter(c => c.empresa_id === periodo.empresa_id && (c.activo || (ca.data || []).some(q => q.concepto_id === c.id)));
    const ids = conceptos.map(c => c.id);
    const [ta, prm, raiz] = await Promise.all([
      ids.length ? sb.from('inc_tarifas_area').select('*').in('concepto_id', ids) : { data: [] },
      sb.from('inc_parametros').select('*').eq('empresa_id', periodo.empresa_id).maybeSingle(),
      h.tipo === 'complemento' ? sb.from('inc_cantidades').select('personal_id, fecha, concepto_id, cantidad').eq('hoja_id', h.hoja_raiz_id) : { data: [] }
    ]);
    // personas y días permitidos (según el historial de asignaciones)
    const personas = new Map();
    (gente.data || []).forEach(r => {
      if (!personas.has(r.personal_id)) personas.set(r.personal_id, { id: r.personal_id, nombre: r.nombre_completo, empleado: r.empleado_id, area: r.area_id, proyecto: r.proyecto_id, dias: new Set() });
      personas.get(r.personal_id).dias.add(r.fecha);
    });
    const mapa = (arr, k) => new Map((arr || []).map(x => [k(x), Object.assign({}, x)]));
    S.hoja = {
      id: hojaId, h, periodo, conceptos, personas: [...personas.values()], dias: rango(periodo.inicio, periodo.fin),
      tarifas: ta.data || [], prm: prm.data || { aviso_horas_dia: 3, aviso_dias_semana: 3 }, proyectos: pr.error ? [] : (pr.data || []),
      celdas: mapa(ce.data, x => x.personal_id + '|' + x.fecha), cant: mapa(ca.data, x => x.personal_id + '|' + x.fecha + '|' + x.concepto_id),
      obs: mapa(ob.data, x => x.personal_id), eventos: ev.data || [], raiz: raiz.data || [],
      vista: (S.hoja && S.hoja.id === hojaId && S.hoja.vista) || 'asistencia', sucio: false, confirmarEnvio: false
    };
    if (['borrador', 'devuelta'].includes(h.estado) && obsGralLeer(hojaId) != null) S.hoja.h.observacion_general = obsGralLeer(hojaId);
    S.hoja.orig = { celdas: new Map([...S.hoja.celdas].map(([k, v]) => [k, Object.assign({}, v)])), cant: new Map([...S.hoja.cant].map(([k, v]) => [k, Object.assign({}, v)])), obs: new Map([...S.hoja.obs].map(([k, v]) => [k, Object.assign({}, v)])) };
    pintarHoja();
  }

  const editable = () => S.hoja && ['borrador', 'devuelta'].includes(S.hoja.h.estado);
  function tarifaDe(c, persona) {
    const t = S.hoja.tarifas.find(x => x.concepto_id === c.id && x.area_id === persona.area);
    return t ? Number(t.tarifa) : (c.tarifa != null ? Number(c.tarifa) : null);
  }
  // El coordinador solo ve importes que no dependen del sueldo.
  function importeVisible(c, persona, cant) {
    if (c.tipo === 'descuento') return cant;
    if (c.tipo === 'horas_extra') return null;   // B1.1: dobles y triples se calculan en el servidor
    if (c.modo === 'tarifa' || (c.tipo === 'domingo' && tarifaDe(c, persona) != null)) { const t = tarifaDe(c, persona); return t == null ? null : cant * t; }
    return null;
  }
  function avisos(p) {
    const he = S.hoja.conceptos.filter(c => c.tipo === 'horas_extra').map(c => c.id);
    if (!he.length) return [];
    const porDia = new Map();
    S.hoja.dias.forEach(f => { let s = 0; he.forEach(cid => { const q = S.hoja.cant.get(p.id + '|' + f + '|' + cid); if (q) s += num(q.cantidad); }); if (s > 0) porDia.set(f, s); });
    const out = [];
    const maxDia = num(S.hoja.prm.aviso_horas_dia), maxDias = num(S.hoja.prm.aviso_dias_semana);
    const dExc = [...porDia].filter(([, s]) => maxDia > 0 && s > maxDia).map(([f]) => dia(f));
    if (dExc.length) out.push(`Más de ${maxDia} h extra: ${dExc.join(', ')}`);
    const porSem = new Map(); [...porDia.keys()].forEach(f => porSem.set(semana(f), (porSem.get(semana(f)) || 0) + 1));
    if ([...porSem.values()].some(n => maxDias > 0 && n > maxDias)) out.push(`Horas extra en más de ${maxDias} días de la semana`);
    return out;
  }

  // D2: hoja normal nunca enviada, sin personas asignadas y sin ninguna captura u observación.
  // No se envía y no bloquea el procesamiento (la base aplica la misma regla).
  const hojaVaciaSinPersonas = H => H.h.tipo === 'normal' && !H.h.version_actual && !H.personas.length
    && !H.celdas.size && !H.cant.size && !H.obs.size && !String(H.h.observacion_general || '').trim();

  function pintarHoja() {
    const H = S.hoja, vacia = hojaVaciaSinPersonas(S.hoja), ed = editable() && !vacia, dis = ed ? '' : 'disabled';
    const empresaTxt = nombreEmpresa(H.periodo.empresa_id) || 'esta empresa';
    const cont = $('inc-vista');
    const dev = H.h.estado === 'devuelta' ? H.eventos.find(e => e.tipo === 'devolucion') : null;
    const vistas = [['asistencia', 'Asistencia'], ...H.conceptos.map(c => [c.id, c.abreviatura + ' · ' + c.nombre]), ...(H.proyectos.length ? [['proyecto', 'Proyecto por día']] : [])];
    const cDesc = H.conceptos.find(c => c.id === H.vista && c.tipo === 'descuento');
    const conc = H.conceptos.find(c => c.id === H.vista);
    const enRaiz = (pid, f, cid) => H.raiz.find(q => q.personal_id === pid && q.fecha === f && q.concepto_id === cid);
    // Móvil: cada celda de día lleva su índice (data-di) y su etiqueta (data-l). Se usan atributos y no clases
    // porque cambiarCelda reescribe la clase de la celda de asistencia.
    const di = f => ` data-di="${H.dias.indexOf(f)}" data-l="${esc(dia(f))}"`;
    const celda = (p, f) => celda0(p, f).replace(/^<td/, '<td' + di(f));
    const celda0 = (p, f) => {
      if (!p.dias.has(f)) return '<td class="inc-fuera" title="Sin asignación contigo este día">—</td>';
      const k = p.id + '|' + f;
      if (H.vista === 'asistencia') {
        const c = H.celdas.get(k), v = c && c.codigo || '';
        // Cierre B6: «V» de vacaciones autorizadas: fija (solo Nómina la retira cancelando la solicitud).
        if (c && c.origen === 'vacaciones') return `<td class="inc-cod-V inc-vac" title="De vacaciones autorizadas"><span class="inc-vac-m" data-k="${k}" aria-label="${esc(p.nombre)} ${dia(f)}: vacaciones autorizadas">V·</span></td>`;
        return `<td class="${v ? 'inc-cod-' + v : ''}"><select data-k="${k}" data-campo="codigo" aria-label="${esc(p.nombre)} ${dia(f)}" ${dis}>${CODIGOS.map(([val, t]) => `<option value="${val}" ${val === v ? 'selected' : ''}>${t}</option>`).join('')}</select></td>`;
      }
      if (H.vista === 'proyecto') {
        const c = H.celdas.get(k), v = c && c.proyecto_id || '';
        return `<td><select class="inc-proy" data-k="${k}" data-campo="proyecto_id" aria-label="Proyecto ${esc(p.nombre)} ${dia(f)}" ${dis}><option value="">${esc(nombreProyecto(p.proyecto) || 'De la ficha')}</option>${H.proyectos.map(x => `<option value="${esc(x.id)}" ${x.id === v ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></td>`;
      }
      const q = H.cant.get(k + '|' + H.vista), r = enRaiz(p.id, f, H.vista);
      if (r) return `<td title="Ya enviado en la hoja original">${esc(Number(r.cantidad))}</td>`;
      return `<td><input type="number" min="0" step="${conc && conc.unidad === 'importe' ? '0.01' : '0.5'}" inputmode="decimal" data-k="${k}|${H.vista}" data-campo="cantidad" value="${q ? esc(Number(q.cantidad)) : ''}" aria-label="${esc(conc ? conc.abreviatura : '')} ${esc(p.nombre)} ${dia(f)}" ${dis}></td>`;
    };
    const totales = p => H.conceptos.map(c => `<td class="inc-total" data-tot="${esc(p.id)}|${esc(c.id)}" data-l="Total ${esc(c.abreviatura)}">${totalHtml(p, c)}</td>`).join('');
    const extra = p => {
      if (H.vista === 'asistencia') { const o = H.obs.get(p.id); return `<td class="inc-m-ancho" data-l="Observación"><input class="inc-texto" data-obs="${esc(p.id)}" value="${esc(o ? o.texto : '')}" placeholder="Observación" aria-label="Observación ${esc(p.nombre)}" ${dis}></td>`; }
      if (cDesc) {
        const q = H.dias.map(f => H.cant.get(p.id + '|' + f + '|' + cDesc.id)).find(Boolean) || {};
        return `<td class="inc-m-ancho" data-l="Motivo"><input class="inc-texto" data-desc-motivo="${esc(p.id)}" value="${esc(q.motivo || '')}" placeholder="Motivo (obligatorio)" ${dis}></td><td class="inc-m-ancho" data-l="Conformidad"><label style="font-size:12px;white-space:nowrap"><input type="checkbox" data-desc-conf="${esc(p.id)}" ${q.conformidad_declarada ? 'checked' : ''} ${dis} style="width:auto"> El trabajador está de acuerdo</label></td>`;
      }
      return '';
    };
    const sumaCol = f => `<td data-sum="${f}"${di(f)}>${conc ? sumaHtml(f, conc) : ''}</td>`;
    // Móvil: día visible (se conserva al cambiar de pestaña; por omisión, hoy si cae en el periodo).
    if (H.diaMovil == null || H.diaMovil >= H.dias.length) { const hoy = new Date().toISOString().slice(0, 10); H.diaMovil = Math.max(0, H.dias.indexOf(hoy)); }
    const selDias = !vacia && H.personas.length ? `<div class="inc-dias-movil" id="inc-dias-movil" role="tablist" aria-label="Día que se muestra">${H.dias.map((f, i) =>
      `<button type="button" data-dia-i="${i}" class="${i === H.diaMovil ? 'activo' : ''}${diaConDatos(f) ? ' con-datos' : ''}" aria-pressed="${i === H.diaMovil}">${esc(dia(f))}</button>`).join('')}</div>` : '';
    const titulo = H.h.tipo === 'complemento' ? `Complemento · ${H.h.posterior_procesamiento ? 'posterior al procesamiento' : 'antes del procesamiento'}` : 'Hoja de incidencias';
    cont.innerHTML = `<div class="card">
      <div class="inc-cab"><div><p class="inc-nota" style="margin:0"><a href="#" id="inc-volver">‹ Mis hojas</a></p><h2>${titulo}</h2>
        <p class="hint" style="margin:4px 0 0">${esc(conEmpresa(H.periodo.empresa_id))}${esc(fechaLarga(H.periodo.inicio))} – ${esc(fechaLarga(H.periodo.fin))}</p></div>
        <div><span class="inc-estado ${H.h.estado}">${ESTADOS[H.h.estado]}</span>${H.h.version_actual ? ` <span class="inc-nota">Versión ${H.h.version_actual}</span>` : ''}</div></div>
      ${dev ? `<div class="inc-msg err" style="display:block"><b>Devuelta por ${esc(dev.nombre || 'Nómina')}:</b> ${esc(dev.motivo)}</div>` : ''}
      ${H.h.tipo === 'complemento' ? '<div class="inc-msg info" style="display:block">Registra solo lo que faltó en la hoja original. Lo que ya se envió aparece como dato fijo y no se puede repetir.</div>' : ''}
      ${vacia ? `<div class="inc-msg info" style="display:block" id="inc-sin-personas">No tienes personas asignadas en <b>${esc(empresaTxt)}</b> durante este periodo. Esta hoja no se envía y no bloquea el procesamiento del periodo.</div>`
        : !H.personas.length ? `<div class="inc-msg info" style="display:block" id="inc-sin-personas">No tienes personas asignadas en <b>${esc(empresaTxt)}</b> durante este periodo.</div>` : ''}
      ${!H.proyectos.length && ed ? '<p class="inc-nota" id="inc-nota-proyecto">Proyecto por día: pendiente. Tu usuario no tiene acceso al catálogo de proyectos; habilitarlo requiere una función nueva en la base. Mientras tanto, anótalo en la observación de la persona.</p>' : ''}
      <div class="inc-seg" role="tablist">${vistas.map(([k, n]) => `<button type="button" data-inc-v="${esc(k)}" class="${k === H.vista ? 'activo' : ''}">${esc(n)}</button>`).join('')}</div>
      <div class="inc-leyenda">${H.vista === 'asistencia' ? '<span><b>·</b> Asistió</span><span><b>F</b> Falta</span><span><b>I</b> Incapacidad</span><span><b>D</b> Descanso</span><span><b>V</b> Vacaciones</span><span><b>P</b> Permiso</span><span><b>—</b> Sin asignación contigo ese día</span>' + (H.conceptos.length ? '<span class="inc-ley-total">Las columnas «Total» de la derecha solo suman la semana: para capturar, elige el concepto en los botones de arriba.</span>' : '')
        : H.vista === 'proyecto' ? '<span>Cambia el proyecto solo los días que la persona trabajó en otro; la ficha no se modifica.</span>'
        : conc ? `<span>Captura ${esc(conc.unidad === 'importe' ? 'el importe' : 'la cantidad de ' + conc.unidad)} por día.${(conc.modo === 'beehuman' && !(conc.tipo === 'domingo' && conc.tarifa != null)) || (conc.tipo === 'horas_extra' && conc.modo !== 'sin_importe') ? ' El importe lo calcula Nómina.' : ''}</span>` : ''}</div>
      ${selDias}
      <div class="inc-tabla-wrap"><table class="inc-tabla inc-hoja" id="inc-hoja-tabla" data-dia-movil="${H.diaMovil}"><thead><tr><th class="inc-col-persona">Colaborador</th>${H.dias.map((f, i) => `<th data-di="${i}">${esc(dia(f))}</th>`).join('')}
        ${H.conceptos.map(c => `<th class="inc-th-total" data-ir-concepto="${esc(c.id)}" title="Total de la semana de ${esc(c.nombre)} (solo lectura). Se captura por día en la pestaña «${esc(c.abreviatura)}»."><span>Total</span>${esc(c.abreviatura)}</th>`).join('')}<th>Avisos</th>${H.vista === 'asistencia' ? '<th>Observación</th>' : cDesc ? '<th>Motivo</th><th>Conformidad</th>' : ''}</tr></thead>
        <tbody>${H.personas.map(p => { return `<tr data-pid="${esc(p.id)}"><td class="inc-col-persona"><b>${esc(p.nombre)}</b><small>${esc(p.empleado || '')}</small></td>${H.dias.map(f => celda(p, f)).join('')}${totales(p)}<td data-av="${esc(p.id)}" data-l="Avisos">${avisosHtml(p)}</td>${extra(p)}</tr>`; }).join('')}
        ${conc ? `<tr class="inc-sum"><td class="inc-col-persona">Total del día</td>${H.dias.map(sumaCol).join('')}${H.conceptos.map(() => '<td></td>').join('')}<td></td>${cDesc ? '<td></td><td></td>' : ''}</tr>` : ''}</tbody></table></div>
      ${vacia ? '' : `<div style="margin-top:14px"><label for="inc-obs-gral" class="inc-nota">Observación general de la hoja (por ejemplo, por qué subieron las horas extra)</label>
        <textarea id="inc-obs-gral" ${dis}>${esc(H.h.observacion_general || '')}</textarea></div>`}
      <div class="inc-acciones">
        ${ed ? `<button type="button" class="inc-sec" id="inc-guardar">Guardar borrador</button>
          <button type="button" class="primary" style="margin:0" id="inc-enviar">${H.confirmarEnvio ? 'Confirmar: enviar y cerrar' : 'Enviar y cerrar'}</button>
          ${H.confirmarEnvio ? '<span class="inc-nota">Al enviar ya no podrás editarla; solo Nómina puede devolvértela.</span>' : ''}` : ''}
        ${!ed && !vacia && H.h.tipo === 'normal' ? '<button type="button" class="inc-sec" id="inc-complemento">Agregar complemento</button>' : ''}
        <span class="inc-nota" id="inc-sucio">${H.sucio ? 'Cambios sin guardar' : ''}</span>
      </div>
      <div class="inc-msg" id="inc-msg"></div>
    </div>`;
    $('inc-volver').addEventListener('click', ev => { ev.preventDefault(); salirHoja(); });
    cont.querySelectorAll('[data-inc-v]').forEach(b => b.addEventListener('click', () => { H.vista = b.dataset.incV; H.confirmarEnvio = false; pintarHoja(); }));
    cont.querySelectorAll('[data-ir-concepto]').forEach(th => th.addEventListener('click', () => { H.vista = th.dataset.irConcepto; H.confirmarEnvio = false; pintarHoja(); }));
    cont.querySelectorAll('select[data-k], input[data-k]').forEach(el => el.addEventListener('change', () => cambiarCelda(el)));
    // Móvil: cambiar de día solo cambia qué columna se ve; los campos de todos los días siguen en la página.
    cont.querySelectorAll('[data-dia-i]').forEach(b => b.addEventListener('click', () => {
      H.diaMovil = Number(b.dataset.diaI); const t = $('inc-hoja-tabla'); if (t) t.dataset.diaMovil = H.diaMovil;
      cont.querySelectorAll('[data-dia-i]').forEach(x => { const a = x === b; x.classList.toggle('activo', a); x.setAttribute('aria-pressed', a); });
    }));
    cont.querySelectorAll('[data-obs]').forEach(el => el.addEventListener('change', () => {
      const o = H.obs.get(el.dataset.obs) || { personal_id: el.dataset.obs }; o.texto = el.value.trim(); H.obs.set(el.dataset.obs, o); marcar();
    }));
    cont.querySelectorAll('[data-desc-motivo]').forEach(el => el.addEventListener('change', () => aplicarDesc(el.dataset.descMotivo, { motivo: el.value.trim() })));
    cont.querySelectorAll('[data-desc-conf]').forEach(el => el.addEventListener('change', () => aplicarDesc(el.dataset.descConf, { conformidad_declarada: el.checked })));
    const og = $('inc-obs-gral'); if (og) og.addEventListener('change', () => { H.h.observacion_general = og.value; obsGralGuardar(H.id, og.value); marcar(); });
    if ($('inc-guardar')) $('inc-guardar').addEventListener('click', async () => { const ok = await guardar(); if (ok) { await vistaHoja(H.id); msg('inc-msg', 'ok', 'Borrador guardado.'); } });
    if ($('inc-enviar')) $('inc-enviar').addEventListener('click', enviar);
    if ($('inc-complemento')) $('inc-complemento').addEventListener('click', async () => {
      const { data, error } = await sb.rpc('inc_abrir_hoja', { p_periodo: H.periodo.id, p_complemento_de: H.id });
      if (error) return msg('inc-msg', 'err', limpiarError(error));
      S.hoja = { id: data }; vistaHoja(data);
    });
  }
  function totalHtml(p, c) {
    let s = 0; S.hoja.dias.forEach(f => { const q = S.hoja.cant.get(p.id + '|' + f + '|' + c.id); if (q) s += num(q.cantidad); });
    const imp = s ? importeVisible(c, p, s) : null;
    return `${s ? (c.unidad === 'importe' ? esc(dinero(s)) : esc(s)) : '—'}${imp != null && c.unidad !== 'importe' ? `<br><small>${esc(dinero(imp))}</small>` : ''}`;
  }
  function avisosHtml(p) { const av = avisos(p); return av.length ? `<span class="inc-aviso" title="${esc(av.join(' · '))}">⚠ ${av.length}</span>` : ''; }
  function sumaHtml(f, c) { let s = 0; S.hoja.personas.forEach(p => { const q = S.hoja.cant.get(p.id + '|' + f + '|' + c.id); if (q) s += num(q.cantidad); }); return s ? String(s) : ''; }
  // Actualiza solo totales, avisos y suma del día, sin redibujar la tabla (no se pierde lo que se está escribiendo).
  function refrescar(pid, fecha) {
    const H = S.hoja, p = H.personas.find(x => x.id === pid); if (!p) return;
    H.conceptos.forEach(c => { const td = document.querySelector(`td[data-tot="${pid}|${c.id}"]`); if (td) td.innerHTML = totalHtml(p, c); });
    const av = document.querySelector(`td[data-av="${pid}"]`); if (av) av.innerHTML = avisosHtml(p);
    const conc = H.conceptos.find(c => c.id === H.vista);
    const sm = document.querySelector(`td[data-sum="${fecha}"]`); if (sm && conc) sm.textContent = sumaHtml(fecha, conc);
    marcarDiaMovil(fecha);
  }
  // Móvil: punto en el día que ya tiene captura en la pestaña actual (solo presentación).
  function diaConDatos(f) {
    const H = S.hoja;
    if (H.vista === 'asistencia') return H.personas.some(p => { const c = H.celdas.get(p.id + '|' + f); return c && c.codigo; });
    if (H.vista === 'proyecto') return H.personas.some(p => { const c = H.celdas.get(p.id + '|' + f); return c && c.proyecto_id; });
    return H.personas.some(p => { const q = H.cant.get(p.id + '|' + f + '|' + H.vista); return q && num(q.cantidad); });
  }
  function marcarDiaMovil(f) {
    const i = S.hoja.dias.indexOf(f), b = document.querySelector(`#inc-dias-movil [data-dia-i="${i}"]`);
    if (b) b.classList.toggle('con-datos', !!diaConDatos(f));
  }
  function nombreProyecto(id) { const p = (S.hoja.proyectos || []).find(x => x.id === id); return p ? p.nombre : ''; }
  function marcar() { S.hoja.sucio = true; S.hoja.confirmarEnvio = false; const s = $('inc-sucio'); if (s) s.textContent = 'Cambios sin guardar'; }
  function cambiarCelda(el) {
    const H = S.hoja, campo = el.dataset.campo;
    if (campo === 'cantidad') {
      const k = el.dataset.k, v = el.value === '' ? '' : num(el.value);
      const [pid, f, cid] = k.split('|');
      if (v === '' || v === 0) { const q = H.cant.get(k); if (q) q.cantidad = 0; }
      else { const q = H.cant.get(k) || Object.assign({ personal_id: pid, fecha: f, concepto_id: cid }, (H.descPend || {})[pid] || {}); q.cantidad = v; H.cant.set(k, q); }
      marcar(); refrescar(pid, f); return;
    }
    const k = el.dataset.k, [pid, f] = k.split('|');
    const c = H.celdas.get(k) || { personal_id: pid, fecha: f };
    c[campo] = el.value || null; H.celdas.set(k, c);
    if (campo === 'codigo') el.parentElement.className = el.value ? 'inc-cod-' + el.value : '';
    marcar(); marcarDiaMovil(f);
  }
  function aplicarDesc(pid, cambios) {
    const H = S.hoja, cid = H.vista;
    H.dias.forEach(f => { const q = H.cant.get(pid + '|' + f + '|' + cid); if (q) Object.assign(q, cambios); });
    H.descPend = H.descPend || {}; H.descPend[pid] = Object.assign(H.descPend[pid] || {}, cambios);
    marcar();
  }
  function salirHoja() {
    if (S.hoja && S.hoja.sucio && !window.confirm('Tienes cambios sin guardar. ¿Salir sin guardar?')) return;
    S.hoja = null; vistaMisHojas();
  }

  // Guarda solo las diferencias contra lo cargado. Las reglas (fechas,
  // asignación, duplicados, motivo del descuento) las valida la base.
  async function guardar() {
    const H = S.hoja; if (!editable()) return true;
    const ops = [];
    const descConc = new Set(H.conceptos.filter(c => c.tipo === 'descuento').map(c => c.id));
    for (const [k, c] of H.celdas) {
      const o = H.orig.celdas.get(k), vacio = !c.codigo && !c.proyecto_id && !c.centro_costo_id;
      if (c.id && vacio) ops.push(() => sb.from('inc_celdas').delete().eq('id', c.id));
      else if (c.id && (o.codigo !== c.codigo || o.proyecto_id !== c.proyecto_id)) ops.push(() => sb.from('inc_celdas').update({ codigo: c.codigo || null, proyecto_id: c.proyecto_id || null }).eq('id', c.id));
      else if (!c.id && !vacio) ops.push(() => sb.from('inc_celdas').insert({ hoja_id: H.id, personal_id: c.personal_id, fecha: c.fecha, codigo: c.codigo || null, proyecto_id: c.proyecto_id || null }));
    }
    for (const [k, q] of H.cant) {
      const o = H.orig.cant.get(k), cant = num(q.cantidad);
      const extraDesc = descConc.has(q.concepto_id) ? Object.assign({ motivo: q.motivo || null, conformidad_declarada: !!q.conformidad_declarada }, (H.descPend || {})[q.personal_id] || {}) : {};
      if (q.id && cant <= 0) ops.push(() => sb.from('inc_cantidades').delete().eq('id', q.id));
      else if (q.id && (num(o.cantidad) !== cant || (descConc.has(q.concepto_id) && (o.motivo !== extraDesc.motivo || !!o.conformidad_declarada !== extraDesc.conformidad_declarada))))
        ops.push(() => sb.from('inc_cantidades').update(Object.assign({ cantidad: cant }, extraDesc)).eq('id', q.id));
      else if (!q.id && cant > 0) ops.push(() => sb.from('inc_cantidades').insert(Object.assign({ hoja_id: H.id, personal_id: q.personal_id, fecha: q.fecha, concepto_id: q.concepto_id, cantidad: cant }, extraDesc)));
    }
    for (const [pid, o] of H.obs) {
      const ori = H.orig.obs.get(pid);
      if (o.id && !o.texto) ops.push(() => sb.from('inc_observaciones').delete().eq('id', o.id));
      else if (o.id && ori.texto !== o.texto) ops.push(() => sb.from('inc_observaciones').update({ texto: o.texto }).eq('id', o.id));
      else if (!o.id && o.texto) ops.push(() => sb.from('inc_observaciones').insert({ hoja_id: H.id, personal_id: pid, texto: o.texto }));
    }
    const errores = [];
    for (const op of ops) { const { error } = await op(); if (error) errores.push(error.code === '23505' ? 'Hay un registro repetido (misma persona, día y concepto).' : limpiarError(error)); }
    if (errores.length) { msg('inc-msg', 'err', 'No se guardó todo: ' + [...new Set(errores)].join(' · ')); return false; }
    H.sucio = false; return true;
  }
  async function enviar() {
    const H = S.hoja;
    if (!H.confirmarEnvio) { H.confirmarEnvio = true; pintarHoja(); return; }
    $('inc-enviar').disabled = true;
    const ok = await guardar(); if (!ok) { H.confirmarEnvio = false; return; }
    const { error } = await sb.rpc('inc_enviar_hoja', { p_hoja: H.id, p_observacion_general: (H.h.observacion_general || '').trim() || null });
    if (error) { H.confirmarEnvio = false; pintarHoja(); return msg('inc-msg', 'err', limpiarError(error)); }
    obsGralGuardar(H.id, null);
    await vistaHoja(H.id); msg('inc-msg', 'ok', 'Hoja enviada y cerrada. Nómina ya la puede revisar.');
  }

  // =====================================================================
  // B1 · Revisión de Nómina (Nómina y Administrador)
  // Toda decisión pasa por funciones del servidor; la pantalla no calcula
  // importes: solo suma, por separado, lo que el servidor ya calculó.
  // =====================================================================
  const ESTADO_TAB = { sin_abrir: 'Sin abrir', borrador: 'En captura', enviada: 'Enviada', devuelta: 'Devuelta', procesada: 'Procesada' };
  const MODALIDAD = { bruto: 'Bruto', neto: 'Neto', manual: 'Sueldo manual' };
  const DECISION = { pendiente: 'Por decidir', aceptado: 'Aceptado', modificado: 'Modificado', sin_sueldo: 'Sin sueldo', sin_importe: 'Sin importe', descartado: 'Descartado', por_asignar: 'Esquema por asignar' };
  const CATEGORIAS = [['bruto', 'Bruto'], ['neto', 'Neto'], ['manual', 'Sueldo manual'], ['tarifa', 'Sin esquema asignado'], ['descuento', 'Descuentos']];
  const errHtml = e => `<div class="inc-msg err" style="display:block">${esc(limpiarError(e))}</div>`;
  const fechaHora = ts => { try { return new Date(ts).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(ts).slice(0, 16); } };
  const plural = (n, s, p) => `${n} ${n === 1 ? s : (p || s + 's')}`;

  async function vistaRevision() {
    if (S.rev.hojaId) return revHoja();
    if (S.rev.periodoId && S.rev.vista === 'concentrado') return revConcentrado();
    if (S.rev.periodoId) return revPeriodo();
    return revPeriodos();
  }

  // ---------- 1. Periodos ----------
  async function revPeriodos() {
    const cont = $('inc-vista');
    cont.innerHTML = `<div class="card"><h2>Revisión de incidencias</h2>
      <p class="hint">Elige un periodo para ver quién ya envió su hoja, revisar la captura y decidir los importes.</p>
      <div id="inc-r-lista"><p class="hint">Cargando…</p></div></div>`;
    const [per, hj] = await Promise.all([
      sb.from('inc_periodos').select('id, empresa_id, inicio, fin, procesado_en').order('inicio', { ascending: false }).limit(60),
      sb.from('inc_hojas').select('periodo_id, estado, tipo')
    ]);
    const el = $('inc-r-lista'); if (!el) return;
    if (per.error || hj.error) { el.innerHTML = errHtml(per.error || hj.error); return; }
    if (!per.data.length) { el.innerHTML = '<p class="hint">Todavía no hay periodos. Créalos en «Periodos».</p>'; return; }
    const cuenta = new Map();
    (hj.data || []).filter(h => h.tipo === 'normal').forEach(h => {
      const a = cuenta.get(h.periodo_id) || { env: 0, dev: 0 };
      if (['enviada', 'procesada'].includes(h.estado)) a.env++;
      if (h.estado === 'devuelta') a.dev++;
      cuenta.set(h.periodo_id, a);
    });
    el.innerHTML = `<table class="inc-lista inc-c-resp" id="inc-r-periodos"><thead><tr><th>Empresa</th><th>Periodo</th><th>Hojas</th><th>Estado</th><th></th></tr></thead><tbody>${per.data.map(p => {
      const a = cuenta.get(p.id) || { env: 0, dev: 0 };
      return `<tr><td data-l="Empresa">${esc(nombreEmpresa(p.empresa_id))}</td><td data-l="Periodo">${esc(fechaLarga(p.inicio))} – ${esc(fechaLarga(p.fin))}</td>
        <td data-l="Hojas">${plural(a.env, 'enviada')}${a.dev ? ` <span class="inc-chip alerta">${plural(a.dev, 'devuelta')}</span>` : ''}</td>
        <td data-l="Estado">${p.procesado_en ? '<span class="inc-estado procesada">Procesado</span>' : '<span class="inc-estado borrador">Abierto</span>'}</td>
        <td class="inc-c-acc"><button type="button" class="inc-sec" data-rev-per="${esc(p.id)}">Revisar</button></td></tr>`;
    }).join('')}</tbody></table>`;
    el.querySelectorAll('[data-rev-per]').forEach(b => b.addEventListener('click', () => { S.rev = { periodoId: b.dataset.revPer }; vistaRevision(); }));
  }

  const SECCION_HUELLA = { hojas: 'hojas', personas: 'personas y relaciones', dias: 'días', cantidades: 'cantidades', importes: 'importes',
    esquemas: 'esquemas de pago', descuentos: 'descuentos', informativos: 'informativos (INFONAVIT y pensión)', movimientos: 'movimientos laborales' };

  // Bloque de la firma única de Nómina del periodo (opción B). Lo usan el tablero y el concentrado; solo pinta
  // el estado que devuelve la base (inc_firma_periodo_estado o el campo «firma» de inc_concentrado_periodo).
  function htmlFirmaPeriodo(o) {
    const firmaEst = o.firmaEst, firmasHist = o.hist || [];
    if (!firmaEst) return o.error ? `<div class="inc-msg err" style="display:block">Firma de Nómina: ${esc(limpiarError(o.error))}</div>` : '';
    const f = firmaEst.firma, est = firmaEst.estado, cuando = f ? `${esc(f.nombre || '')} · ${esc(fechaHora(f.creado_en))}` : '';
    const sec = (firmaEst.secciones_cambiadas || []).map(x => SECCION_HUELLA[x] || x).join(', ');
    const estado = est === 'vigente' ? `<span class="inc-chip ok" data-firma-estado="vigente">✓ Firma de Nómina vigente · ${cuando}</span>`
      : est === 'invalidada' && o.procesado ? `<span class="inc-chip alerta" data-firma-estado="invalidada" data-firma-procesado>La firma de ${cuando} autorizó lo que se procesó; después cambió: ${esc(sec)}. El periodo ya está procesado: no se vuelve a firmar.</span>`
      : est === 'invalidada' ? `<span class="inc-chip alerta" data-firma-estado="invalidada">La firma de ${cuando} ya no es vigente: el concentrado cambió después de firmar. Cambió: ${esc(sec)}.</span>`
      : est === 'definicion_anterior' ? `<span class="inc-chip alerta" data-firma-estado="definicion_anterior">La firma de ${cuando} se hizo con una definición anterior; vuelve a firmar el periodo.</span>`
      // Procesado sin firma de periodo: solo puede venir de antes de la opción B (hoy procesar exige la firma vigente).
      : o.procesado ? `<span class="inc-chip" data-firma-estado="sin_firma" data-firma-regla-anterior>Procesado con la regla anterior: Nómina firmaba cada hoja. Este periodo no lleva firma de periodo y no hay nada pendiente.</span>`
      : `<span class="inc-chip alerta" data-firma-estado="sin_firma">Falta la firma de Nómina del periodo</span>`;
    let accion = '';
    if (!o.procesado && est !== 'vigente' && o.soloEstado) {
      // Pestaña «Hojas»: solo informa. La firma de Nómina se inicia exclusivamente desde «Concentrado».
      accion = `<button type="button" class="inc-sec" id="inc-r-ir-conc">Revisar y firmar en «Concentrado»</button><span class="inc-nota">Nómina firma el periodo desde el concentrado, para firmar exactamente lo que revisa.</span>`;
    } else if (!o.procesado && est !== 'vigente') {
      if (!o.resp) accion = '<span class="inc-nota">Designa al responsable de Nómina para poder firmar.</span>';
      else if (o.resp !== S.usuarioId) accion = '<span class="inc-nota">Solo el responsable designado de Nómina firma el periodo.</span>';
      else if (o.bloquean) accion = `<button type="button" class="inc-sec" id="inc-r-firmar-per" disabled>${est === 'sin_firma' ? 'Firmar el periodo como Nómina' : 'Volver a firmar el periodo'}</button><span class="inc-nota">Primero resuelve los pendientes de hojas, importes y descuentos.</span>`;
      else accion = `<button type="button" class="inc-sec" id="inc-r-firmar-per">${est === 'sin_firma' ? 'Firmar el periodo como Nómina' : 'Volver a firmar el periodo'}</button><span class="inc-nota">Tu firma autoriza el concentrado completo del periodo; cualquier cambio posterior la invalida.</span>`;
    }
    const primera = firmasHist.findIndex(x => !x.hoja_id);
    const hist = firmasHist.map((e, i) => `<li data-firma-hist="${e.hoja_id ? 'hoja' : (i === primera ? est : 'reemplazada')}">${esc(e.nombre || '')} · ${esc(fechaHora(e.creado_en))} — ${
      e.hoja_id ? (o.procesado && est === 'sin_firma' ? 'firma por hoja (regla anterior, con la que se procesó)' : 'firma anterior por hoja; ya no autoriza el periodo')
      : i === primera ? ({ vigente: 'vigente', invalidada: 'invalidada (cambió: ' + esc(sec) + ')', definicion_anterior: 'definición anterior' }[est] || est)
      : 'reemplazada por una firma posterior'}</li>`).join('');
    return `<div id="inc-r-firma-per"><div class="inc-chips">${estado}${accion}</div>${hist ? `<details id="inc-r-firmas-hist"><summary class="inc-nota">Historial de firmas de Nómina (${firmasHist.length})</summary><ul style="margin:6px 0 0 18px;padding:0">${hist}</ul></details>` : ''}</div>`;
  }
  // Se envía la huella del concentrado que se tenía a la vista: si cambió mientras se revisaba, la base rechaza la firma.
  function conectarFirmaPeriodo(periodoId, huella, recargar) {
    const bfp = $('inc-r-firmar-per');
    if (bfp) bfp.addEventListener('click', async () => {
      bfp.disabled = true;
      const { data, error } = await sb.rpc('inc_firmar_periodo', { p_periodo: periodoId, p_huella_revisada: huella });
      if (error) { await recargar(); return msg('inc-r-msg', 'err', limpiarError(error)); }
      await recargar(); msg('inc-r-msg', 'ok', data || 'Firma de Nómina del periodo registrada.');
    });
  }
  // Pestañas del periodo: «Hojas» (tablero) y «Concentrado» (B-b).
  const pestanasPeriodo = activa => `<div class="inc-seg" id="inc-r-pestanas" role="tablist">
      <button type="button" role="tab" data-r-pest="hojas" class="${activa === 'hojas' ? 'activo' : ''}">Hojas</button>
      <button type="button" role="tab" data-r-pest="concentrado" class="${activa === 'concentrado' ? 'activo' : ''}">Concentrado</button></div>`;
  function conectarPestanas(periodoId) {
    document.querySelectorAll('#inc-r-pestanas [data-r-pest]').forEach(b => b.addEventListener('click', () => {
      S.rev = b.dataset.rPest === 'concentrado' ? { periodoId, vista: 'concentrado' } : { periodoId }; vistaRevision();
    }));
  }

  // ---------- Encabezado del periodo (propuesta visual 28-nov, decisión 1) ----------
  // Solo reorganiza datos que cada vista ya cargó (tablero, faltantes y estado de firma): no hay consultas nuevas.
  // Resumen de hojas: misma regla que el tablero (D2: borrador sin personas ni capturas no bloquea).
  function resumenHojas(filas, faltan, procesado, flError) {
    const noBloquea = f => !procesado && !flError && f.estado === 'borrador' && !f.version_actual && Number(f.personas) === 0
      && !faltan.some(x => x.tipo === 'hoja' && String(x.detalle).startsWith(f.coordinador + ':'));
    const env = filas.filter(f => ['enviada', 'procesada'].includes(f.estado)).length;
    const sinEnviar = filas.filter(f => ['sin_abrir', 'borrador'].includes(f.estado) && !noBloquea(f));
    const noRequieren = filas.filter(noBloquea).length;
    const dev = filas.filter(f => f.estado === 'devuelta');
    return { noBloquea, env, sinEnviar, noRequieren, requeridas: filas.length - noRequieren, dev };
  }
  const chipsHojas = R => `<div class="inc-chips" id="inc-r-resumen">
        ${R.noRequieren ? `<span class="inc-chip" id="inc-r-no-requieren">${plural(R.noRequieren, 'hoja')} sin personal: no requiere${R.noRequieren === 1 ? '' : 'n'} envío</span>` : ''}
        ${R.sinEnviar.length ? `<span class="inc-chip alerta" id="inc-r-faltan">Falta${R.sinEnviar.length === 1 ? '' : 'n'} por enviar: ${esc(R.sinEnviar.map(f => f.coordinador).join(', '))}</span>` : ''}
        ${R.dev.length ? `<span class="inc-chip alerta">${plural(R.dev.length, 'devuelta')} sin reenviar</span>` : ''}
      </div>`;
  function textoFirmaCorta(firmaEst, procesado) {
    if (!firmaEst) return ['No disponible', '', ''];
    const f = firmaEst.firma, est = firmaEst.estado, quien = f ? `${f.nombre || ''} · ${fechaHora(f.creado_en)}` : '';
    const sec = (firmaEst.secciones_cambiadas || []).map(x => SECCION_HUELLA[x] || x).join(', ');
    if (est === 'vigente') return ['Vigente', quien, 'ok'];
    if (est === 'invalidada' && procesado) return ['Cambió después de procesar', quien + (sec ? ' · cambió: ' + sec : ''), 'alerta'];
    if (est === 'invalidada') return ['Invalidada', 'Cambió: ' + sec, 'alerta'];
    if (est === 'definicion_anterior') return ['Definición anterior', 'Hay que volver a firmar', 'alerta'];
    if (procesado) return ['Regla anterior', 'Procesado con firma por hoja', ''];
    return ['Falta la firma', 'Se firma en «Concentrado»', ''];
  }
  // o: { R, firmaEst, procesado, bloquean, soloProcesar, flError, listaId }
  function htmlFranja(o) {
    const [fT, fD, fC] = textoFirmaCorta(o.firmaEst, o.procesado);
    const nB = o.bloquean.length, nP = o.soloProcesar.length;
    const pend = o.procesado ? ['Periodo procesado', '', 'ok']
      : o.flError ? ['No se pudo leer', o.flError, 'alerta']
      : !nB && !nP ? ['Sin pendientes', 'Listo para cerrar', 'ok']
      : [`${nB} impide${nB === 1 ? '' : 'n'} firmar · ${nP} impide${nP === 1 ? '' : 'n'} solo procesar`, '', nB ? 'alerta' : ''];
    const R = o.R;
    return `<div class="inc-franja" id="inc-franja">
      <div class="inc-franja-celda ${R.requeridas && R.env === R.requeridas && !R.dev.length ? 'ok' : (R.sinEnviar.length || R.dev.length ? 'alerta' : '')}" data-franja="hojas"><small>Hojas</small>
        <b>${R.requeridas ? `${R.env} de ${plural(R.requeridas, 'hoja')} enviadas` : 'Sin hojas requeridas'}</b>${chipsHojas(R)}</div>
      <div class="inc-franja-celda ${fC}" data-franja="firma"><small>Firma de Nómina del periodo</small><b>${esc(fT)}</b>${fD ? `<span class="inc-nota">${esc(fD)}</span>` : ''}</div>
      <div class="inc-franja-celda ${pend[2]}" data-franja="pendientes"><small>Pendientes</small><b>${esc(pend[0])}</b>${pend[1] ? `<span class="inc-nota">${esc(pend[1])}</span>` : ''}
        ${!o.procesado && (nB || nP) && o.listaId ? `<button type="button" class="inc-franja-ir" data-ir-lista="${esc(o.listaId)}">Ver la lista</button>` : ''}</div>
    </div>`;
  }
  function conectarFranja() {
    document.querySelectorAll('#inc-franja [data-ir-lista]').forEach(b => b.addEventListener('click', () => {
      const el = $(b.dataset.irLista); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
  }
  // ---------- Aviso: personas del periodo sin coordinador (informativo; no bloquea firma ni procesado) ----------
  // Replica, con datos que Administrador y Nómina ya leen, la regla con la que la base arma las hojas
  // (inc_personas_hoja + inc_relacion_en): una persona entra a una hoja el día D si tiene una asignación de
  // coordinador que cubre D y una relación laboral vigente con la empresa del periodo ese día.
  const ddmm = s => { const d = fechaUTC(s); return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
  function rangosDias(dias) {
    const out = []; let ini = null, prev = null;
    dias.forEach(d => { if (prev && sumar(prev, 1) === d) { prev = d; return; } if (ini) out.push([ini, prev]); ini = prev = d; });
    if (ini) out.push([ini, prev]);
    return out.map(([a, b]) => a === b ? ddmm(a) : `${ddmm(a)}–${ddmm(b)}`).join(', ');
  }
  async function coberturaCoordinador(pe) {
    if (!['administrador', 'nomina'].includes(rolActual)) return null;
    const [rl, as] = await Promise.all([
      sb.from('relaciones_laborales').select('personal_id, estado, fecha_ingreso, fecha_baja').eq('empresa_id', pe.empresa_id).neq('estado', 'anulada'),
      sb.from('inc_asignaciones').select('personal_id, coordinador_id, desde, hasta').lte('desde', pe.fin).or(`hasta.is.null,hasta.gte.${pe.inicio}`)
    ]);
    if (rl.error || as.error) return { error: limpiarError(rl.error || as.error) };
    const dias = []; for (let d = pe.inicio; d <= pe.fin; d = sumar(d, 1)) dias.push(d);
    const vigente = (r, d) => (!r.fecha_ingreso || r.fecha_ingreso <= d) && ((r.estado === 'vigente' && !r.fecha_baja) || (r.fecha_baja && d <= r.fecha_baja));
    const relPor = new Map(), asgPor = new Map(), coordinan = new Set();
    (rl.data || []).forEach(r => { if (!relPor.has(r.personal_id)) relPor.set(r.personal_id, []); relPor.get(r.personal_id).push(r); });
    (as.data || []).forEach(a => { if (!asgPor.has(a.personal_id)) asgPor.set(a.personal_id, []); asgPor.get(a.personal_id).push(a); coordinan.add(a.coordinador_id); });
    const pers = new Map((typeof personal !== 'undefined' ? personal : []).map(x => [x.id, x]));
    const lista = [];
    relPor.forEach((rels, pid) => {
      const vig = dias.filter(d => rels.some(r => vigente(r, d)));
      if (!vig.length) return;
      const asg = asgPor.get(pid) || [];
      const sin = vig.filter(d => !asg.some(a => a.desde <= d && (!a.hasta || d <= a.hasta)));
      if (!sin.length) return;
      const x = pers.get(pid) || {};
      lista.push({ id: pid, nombre: x.nombre_completo || 'Persona sin nombre en la lista', empleado: x.empleado_id || '—', total: sin.length === vig.length,
        diasSin: sin.length, diasVig: vig.length, rangos: rangosDias(sin), coordinador: coordinan.has(pid), externo: x.coordinador_externo || '' });
    });
    lista.sort((a, b) => (b.total - a.total) || a.nombre.localeCompare(b.nombre, 'es'));
    return { lista, sin: lista.filter(x => x.total).length, parcial: lista.filter(x => !x.total).length };
  }
  function htmlSinCoord(cob, procesado) {
    if (!cob) return '';
    if (cob.error) return `<div class="inc-sincoord" id="inc-sin-coord" data-error="1"><b>No se pudo revisar quién tiene coordinador</b><span class="inc-nota">${esc(cob.error)}</span></div>`;
    if (!cob.lista.length) return '';
    const partes = [];
    if (cob.sin) partes.push(`${plural(cob.sin, 'persona')} sin coordinador en todo el periodo`);
    if (cob.parcial) partes.push(`${plural(cob.parcial, 'persona')} con cobertura parcial`);
    return `<div class="inc-sincoord" id="inc-sin-coord" data-sin="${cob.sin}" data-parcial="${cob.parcial}">
      <div class="inc-sincoord-cab"><b>${esc(partes.join(' · '))}</b>
        <span class="inc-nota">Aviso informativo: sus incidencias de esos días no llegan a ninguna hoja y en el concentrado aparecen sin incidencias. No impide firmar ni procesar.</span></div>
      <details id="inc-sin-coord-det"><summary>Ver quiénes y cómo resolverlo</summary>
        <div class="inc-tabla-wrap" style="max-height:none"><table class="inc-lista inc-c-resp" id="inc-sin-coord-tabla"><thead><tr><th>Persona</th><th>ID</th><th>Situación</th><th>Días sin cobertura</th><th></th></tr></thead><tbody>
        ${cob.lista.map(x => `<tr data-sc-persona="${esc(x.id)}" data-sc-tipo="${x.total ? 'total' : 'parcial'}">
          <td data-l="Persona"><b>${esc(x.nombre)}</b>${x.coordinador ? '<span class="inc-sincoord-tag" data-sc-coord>Es coordinador</span>' : ''}${x.externo ? `<span class="inc-sincoord-tag" data-sc-externo>Coordinador externo: ${esc(x.externo)}</span>` : ''}</td>
          <td data-l="ID">${esc(x.empleado)}</td>
          <td data-l="Situación">${x.total ? '<span class="inc-estado devuelta">Sin coordinador todo el periodo</span>' : '<span class="inc-estado borrador">Cobertura parcial</span>'}</td>
          <td data-l="Días sin cobertura" data-sc-dias="${x.diasSin}"><b>${x.diasSin} de ${x.diasVig}</b> <span class="inc-nota">${esc(x.rangos)}</span></td>
          <td class="inc-c-acc"><button type="button" class="inc-sec" data-sc-ficha="${esc(x.id)}">Ver en Personal</button></td></tr>`).join('')}
        </tbody></table></div>
        <p class="inc-nota" id="inc-sin-coord-ayuda"><b>Cómo resolverlo:</b> «Ver en Personal» abre la ficha en «Laborales · Organización»; ahí se elige su coordinador «Del directorio» y se guarda.
          La asignación aplica <b>desde el día en que se guarda</b>: no corrige los días anteriores de este periodo.
          Un coordinador <b>no puede asignarse a sí mismo</b>: elige a otra persona como su coordinador.
          Un coordinador externo no tiene hoja en BeeHuman.${procesado ? ' Este periodo ya está procesado: la asignación servirá para los periodos siguientes.' : ''}</p>
      </details></div>`;
  }
  function conectarSinCoord() {
    document.querySelectorAll('#inc-sin-coord [data-sc-ficha]').forEach(b => b.addEventListener('click', () => {
      if (typeof abrirDetalle === 'function') abrirDetalle(b.dataset.scFicha, 'organizacion');
    }));
  }
  const ORDEN_TABLERO = { devuelta: 0, sin_abrir: 1, borrador: 1, enviada: 2, procesada: 2 };

  // ---------- 2. Tablero del periodo ----------
  async function revPeriodo() {
    const cont = $('inc-vista');
    cont.innerHTML = '<div class="card"><p class="hint">Cargando el periodo…</p></div>';
    // B5: primero se sincronizan los descuentos de créditos del periodo, para
    // que la lista de faltantes los incluya. Sin el módulo, se ignora.
    const cred = window.credPanelPeriodo ? await sb.rpc('cred_descuentos_periodo', { p_periodo: S.rev.periodoId }) : null;
    const [pe, tb, fl] = await Promise.all([
      sb.from('inc_periodos').select('*').eq('id', S.rev.periodoId).single(),
      sb.rpc('inc_tablero_periodo', { p_periodo: S.rev.periodoId }),
      sb.rpc('inc_faltantes_procesar', { p_periodo: S.rev.periodoId })
    ]);
    if (pe.error || tb.error) { cont.innerHTML = `<div class="card">${errHtml(pe.error || tb.error)}</div>`; return; }
    const p = pe.data, filas = tb.data || [];
    // Opción B (23-nov): una sola firma de Nómina por periodo, validada contra la huella actual del concentrado.
    const [prmP, fEst, fHist] = await Promise.all([
      sb.from('inc_parametros').select('responsable_nomina_user').eq('empresa_id', p.empresa_id).maybeSingle(),
      sb.rpc('inc_firma_periodo_estado', { p_periodo: p.id }),
      sb.from('inc_eventos').select('id, hoja_id, version_id, nombre, creado_en').eq('periodo_id', p.id).eq('tipo', 'firma_nomina')
        .order('creado_en', { ascending: false })
    ]);
    const respNomina = prmP.data ? prmP.data.responsable_nomina_user : null;
    const cobCoord = await coberturaCoordinador(p);
    const firmaEst = fEst.error ? null : fEst.data;
    const firmasHist = fHist.data || [];
    const faltan = p.procesado_en ? [] : (fl.error ? [{ tipo: 'error', detalle: limpiarError(fl.error) }] : (fl.data || []));
    // D2: una hoja en borrador sin personas que la base no cuenta como faltante
    // (sin capturas ni observaciones) se muestra, pero no bloquea.
    const R = resumenHojas(filas, faltan, !!p.procesado_en, !!fl.error), noBloquea = R.noBloquea;
    // Pendientes que bloquean la firma de Nómina: hojas, importes, descuentos y la falta de responsable (las firmas de RH no).
    const bloqueanFirma = faltan.filter(bloqueaFirma), soloProcesar = faltan.filter(f => !bloqueaFirma(f));
    const bloqueFirmaPeriodo = () => htmlFirmaPeriodo({ firmaEst, error: fEst.error, hist: firmasHist, procesado: !!p.procesado_en, resp: respNomina, bloquean: bloqueanFirma.length, soloEstado: true });
    // Tablero ordenado por bloqueo: devueltas, sin enviar, enviadas y, al final, las que no requieren envío (orden estable).
    const ordenFila = f => noBloquea(f) ? 3 : (ORDEN_TABLERO[f.estado] ?? 2);
    const filasOrd = filas.map((f, i) => [f, i]).sort((a, b) => ordenFila(a[0]) - ordenFila(b[0]) || a[1] - b[1]).map(x => x[0]);
    cont.innerHTML = `<div class="card">
      <button type="button" class="inc-volver" id="inc-r-volver">← Periodos</button>
      <div class="inc-cab"><div><h2>${esc(nombreEmpresa(p.empresa_id))} · ${esc(fechaLarga(p.inicio))} – ${esc(fechaLarga(p.fin))}</h2>
        <p class="hint">Una fila por coordinador con personal de esta empresa (relación laboral vigente) en el periodo.</p></div>
        <div>${p.procesado_en ? '<span class="inc-estado procesada">Procesado</span>' : '<span class="inc-estado borrador">Abierto</span>'}</div></div>
      ${htmlFranja({ R, firmaEst, procesado: !!p.procesado_en, bloquean: bloqueanFirma, soloProcesar, flError: fl.error ? limpiarError(fl.error) : '', listaId: 'inc-r-faltantes' })}
      ${htmlSinCoord(cobCoord, !!p.procesado_en)}
      ${pestanasPeriodo('hojas')}
      ${filas.length ? `<div class="inc-tabla-wrap" style="max-height:none"><table class="inc-lista inc-c-resp" id="inc-r-tablero"><thead><tr><th>Coordinador</th><th>Personas</th><th>Hoja</th><th>Firma RH (versión vigente)</th><th>Complementos</th><th></th></tr></thead><tbody>${filasOrd.map(f => `<tr data-coord="${esc(f.coordinador_id)}" data-estado="${esc(f.estado)}">
        <td class="inc-c-nombre"><b>${esc(f.coordinador)}</b>${f.estado === 'devuelta' && f.ultimo_motivo ? `<span class="inc-motivo">Devuelta: ${esc(f.ultimo_motivo)}</span>` : ''}</td>
        <td data-l="Personas">${f.personas}</td>
        <td data-l="Hoja"><span class="inc-estado ${esc(f.estado)}">${esc(ESTADO_TAB[f.estado] || f.estado)}</span>${noBloquea(f) ? ' <span class="inc-nota" data-no-bloquea>sin personas · no bloquea</span>' : ''}${f.version_actual ? ` <span class="inc-nota">v${f.version_actual}${f.enviada_en ? ' · ' + esc(fechaHora(f.enviada_en)) : ''}</span>` : ''}</td>
        <td data-l="Firma RH">${f.version_actual ? `${f.firma_rh ? '✓' : '—'} RH` : '—'}</td>
        <td data-l="Complementos">${f.complementos || '—'}</td>
        <td class="inc-c-acc${f.version_actual ? '' : ' inc-c-vacia'}">${f.version_actual ? `<button type="button" class="inc-sec" data-rev-hoja="${esc(f.hoja_id)}">Revisar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="hint">Ningún coordinador tiene personal con relación laboral en esta empresa durante el periodo.</p>'}
      <div id="inc-r-cred">${cred && cred.error ? `<div class="inc-msg err" style="display:block">Descuentos de créditos: ${esc(limpiarError(cred.error))}</div>` : ''}</div>
      <div class="inc-msg" id="inc-r-msg"></div>
      ${p.procesado_en ? `<p class="inc-nota">Procesado el ${esc(fechaHora(p.procesado_en))} · Lo que llegue después entra como complemento.</p>${bloqueFirmaPeriodo()}`
        : `<div class="inc-panel" id="inc-r-pend-panel"><b>Pendientes del periodo</b>
        ${faltan.length ? `<div class="inc-msg err" style="display:block" id="inc-r-faltantes"><b>Falta${faltan.length === 1 ? '' : 'n'} ${faltan.length} pendiente${faltan.length === 1 ? '' : 's'} para procesar:</b><ul style="margin:6px 0 0 18px;padding:0">${faltan.map(f => `<li data-tipo="${esc(f.tipo)}">${esc(f.detalle)}</li>`).join('')}</ul></div>`
          : R.noRequieren ? '<div class="inc-msg ok" style="display:block" id="inc-r-faltantes">No hay pendientes que bloqueen el procesamiento. Las hojas sin personal asignado y sin capturas no requieren envío.</div>'
          : '<div class="inc-msg ok" style="display:block" id="inc-r-faltantes">Todo está completo: hojas enviadas, importes decididos y firmas registradas.</div>'}
        ${bloqueFirmaPeriodo()}
        <div class="inc-acciones"><button type="button" class="primary" id="inc-r-ir-cierre">Ir al cierre en «Concentrado»</button>
          <span class="inc-nota">Firmar, exportar el Excel oficial y marcar como procesado se hacen en «Concentrado».</span></div></div>`}
    </div>`;
    $('inc-r-volver').addEventListener('click', () => { S.rev = {}; vistaRevision(); });
    conectarPestanas(p.id);
    conectarFranja(); conectarSinCoord();
    if (cred && cred.data && window.credPanelPeriodo) window.credPanelPeriodo($('inc-r-cred'), Object.assign({ periodo_id: p.id }, cred.data), revPeriodo);
    cont.querySelectorAll('[data-rev-hoja]').forEach(b => b.addEventListener('click', () => { S.rev = { periodoId: p.id, hojaId: b.dataset.revHoja }; vistaRevision(); }));
    // Desde «Hojas» no se firma ni se procesa: los botones llevan al cierre en el concentrado.
    ['inc-r-ir-conc', 'inc-r-ir-cierre'].forEach(id => { if ($(id)) $(id).addEventListener('click', () => { S.rev = { periodoId: p.id, vista: 'concentrado' }; vistaRevision(); }); });
  }

  // ---------- 2b. Concentrado del periodo (B-b) ----------
  // Pinta lo que devuelve inc_concentrado_periodo: datos, estado, faltantes, huella y firma salen de una sola
  // instantánea de la base. La pantalla no recalcula estados ni importes; solo los agrupa para leerlos.
  const SECCIONES_ORDEN = ['hojas', 'personas', 'dias', 'cantidades', 'importes', 'esquemas', 'descuentos', 'informativos', 'movimientos'];
  const TIPO_MOV = { ingreso: 'Ingreso', reingreso: 'Reingreso', baja: 'Baja', modificacion_salario: 'Mod. salario' };
  const TIPO_CRED = { infonavit: 'INFONAVIT', fonacot: 'FONACOT', prestamo: 'Préstamo', anticipo: 'Anticipo', pension: 'Pensión alimenticia', otro: 'Otro descuento' };
  const UNIDAD = { horas: 'h', turnos: 'turnos', dias: 'días', importe: '$' };
  const ESTADO_CONC = { preliminar: ['Preliminar', 'borrador', 'Hay pendientes: las cifras pueden cambiar.'], listo: ['Listo para procesar', 'enviada', 'Sin pendientes: el concentrado está completo.'],
    procesado: ['Procesado', 'procesada', ''] };
  const mayus = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const cant = (n, c) => `${fmtN(n)}${c && UNIDAD[c.unidad] && c.unidad !== 'importe' ? ' ' + UNIDAD[c.unidad] : ''}`;
  // Pendientes que bloquean la firma (misma regla que inc_faltantes_bloqueantes): hojas, importes, descuentos y falta de responsable.
  const bloqueaFirma = f => f.tipo !== 'firma' || String(f.detalle).startsWith('Designa al responsable de Nómina');

  // ---------- Excel canónico V1 (oficial) y reporte preliminar de acumulado ----------
  // Diseño: Excel-canonico-V1-diseno-funcional-24nov. La base valida (B01–B08, BP1–BP3), arma las filas,
  // calcula las huellas y registra el evento; esta pantalla solo escribe el .xlsx con tipos explícitos.
  // El oficial vuelve a calcular huella_archivo aquí y no descarga nada si no es igual a la del servidor (B06).
  const EXCELJS_URL = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
  const EXCELJS_SRI = 'sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz';
  let excelJsPromesa = null;
  function cargarExcelJS() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (!excelJsPromesa) excelJsPromesa = new Promise((ok, mal) => {
      const sc = document.createElement('script');
      sc.src = EXCELJS_URL; sc.integrity = EXCELJS_SRI; sc.crossOrigin = 'anonymous';
      sc.onload = () => window.ExcelJS ? ok(window.ExcelJS) : mal(new Error('El generador de Excel no se cargó.'));
      sc.onerror = () => { excelJsPromesa = null; mal(new Error('No se pudo cargar el generador de Excel. Revisa tu conexión e intenta de nuevo.')); };
      document.head.appendChild(sc);
    });
    return excelJsPromesa;
  }
  // Descripción de cada encabezado (nota de Excel; no forma parte del contrato).
  const EXP_DESC = {
    numero_interno: 'Número interno de la persona en su relación laboral principal', nombre_completo: 'Nombre de la persona (informativo)',
    rfc: 'RFC (informativo, fuera de la firma)', curp: 'CURP (informativo, fuera de la firma)', nss: 'NSS (informativo, fuera de la firma)',
    registro_patronal: 'Registro patronal', fecha_ingreso: 'Fecha de ingreso de la relación principal', fecha_baja: 'Fecha de baja de la relación principal',
    alta_en_periodo: 'Alta dentro del periodo', baja_en_periodo: 'Baja dentro del periodo', dias_vigentes: 'Días vigentes en el periodo',
    relaciones_en_periodo: 'Relaciones laborales vigentes en el periodo', esquemas_en_periodo: 'Esquemas de pago vigentes en el periodo',
    proyecto: 'Proyecto', coordinadores: 'Coordinadores de la persona en el periodo', con_incidencias: 'Tiene incidencias en el periodo',
    persona_id: 'Identificador BeeHuman de la persona', relacion_laboral_id: 'Identificador de la relación laboral', clasificacion: 'Clasificación del esquema',
    modalidad: 'Modalidad del sueldo (bruto o neto); nunca se suman entre sí', sueldo: 'Sueldo del esquema', dias_periodo: 'Días del periodo del esquema',
    fecha_inicio: 'Inicio de vigencia', fecha_fin: 'Fin de vigencia', activo: 'Esquema activo', registro_pago_id: 'Identificador del esquema de pago',
    fecha: 'Fecha', codigo: 'Clave', codigo_nombre: 'Nombre de la clave del día', centro_costo: 'Centro de costo', hoja_tipo: 'original o complemento',
    version_hoja: 'Versión vigente de la hoja', hoja_id: 'Identificador de la hoja', periodo_origen_id: 'Periodo donde se capturó la línea',
    concepto_clave: 'Abreviatura del concepto', unidad: 'Unidad', cantidad: 'Cantidad capturada', tipo_linea: 'Tipo de línea', concepto_id: 'Identificador del concepto',
    naturaleza: 'percepcion o deduccion', importe: 'Importe decidido; vacío = no decidido o no aplica, 0.00 = decidido en cero',
    clase: 'descuento (con importe) o informativo', tipo_credito: 'Tipo de crédito', etiqueta: 'Etiqueta del crédito', referencia_credito: 'Referencia del crédito',
    infonavit_tipo: 'Tipo de descuento INFONAVIT', infonavit_valor: 'Valor del descuento INFONAVIT', pension_forma: 'Forma de la pensión', pension_valor: 'Valor de la pensión',
    credito_id: 'Identificador del crédito', descuento_id: 'Identificador del descuento del periodo', tipo: 'Tipo', fecha_efectiva: 'Fecha efectiva', causa: 'Causa',
    evento_id: 'Identificador del evento', catalogo: 'Catálogo', clave_beehuman: 'Clave en BeeHuman', abreviatura: 'Abreviatura', nombre: 'Nombre', modo: 'Modo de cálculo',
    sistema_externo: 'Sistema externo (lo llena un adaptador)', clave_externa: 'Clave en el sistema externo (lo llena un adaptador)',
    estado: 'Estado de la línea en el reporte preliminar', motivo_pendiente: 'Por qué sigue pendiente', importe_sugerido: 'Importe sugerido por BeeHuman (no decidido)',
    seccion: 'Sección', clave: 'Dato', valor: 'Valor', nivel: 'bloqueo, advertencia o informativo', resultado: 'Resultado', hoja: 'Hoja relacionada',
    referencia_id: 'Identificador relacionado', mensaje: 'Explicación'
  };
  const EXP_NUM = /^-?\d+(\.\d+)?$/;
  const expLinea = a => '[' + a.map(v => JSON.stringify(typeof v === 'string' ? v.normalize('NFC') : v)).join(',') + ']';
  async function expHuellaArchivo(x) {
    let t = expLinea([x.formato, x.version_formato]) + '\n';
    for (const h of x.hojas) {
      t += expLinea(['#hoja', h.nombre]) + '\n' + expLinea(h.columnas.map(c => c.n)) + '\n';
      for (const r of h.filas) t += expLinea(r) + '\n';
    }
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
    return Array.from(new Uint8Array(b)).map(n => n.toString(16).padStart(2, '0')).join('');
  }
  function expCelda(cell, v, t, unidad) {
    if (v === null || v === undefined || v === '') return;
    if (t === 'booleano') { cell.value = v === true || v === 'true'; return; }
    if (t === 'fecha') { const [a, m, d] = String(v).split('-').map(Number); cell.value = new Date(Date.UTC(a, m - 1, d)); cell.numFmt = 'dd/mm/yyyy'; return; }
    if (t === 'importe') { cell.value = Number(v); cell.numFmt = '#,##0.00'; return; }
    if (t === 'numero') { cell.value = Number(v); cell.numFmt = '0.####'; return; }
    if (t === 'entero') { cell.value = Number(v); cell.numFmt = '0'; return; }
    if (t === 'mixto' && unidad && EXP_NUM.test(String(v))) { cell.value = Number(v); cell.numFmt = unidad === 'MXN' ? '#,##0.00' : '0.####'; return; }
    cell.value = String(v);                                   // texto explícito: «=», «+», «-» o «@» no se evalúan
  }
  function expHoja(wb, h, pre) {
    const ws = wb.addWorksheet(h.nombre, { properties: { tabColor: { argb: pre ? 'FFF79009' : 'FF16264A' } }, views: [{ state: 'frozen', ySplit: 1 }] });
    if (pre) { ws.headerFooter.oddHeader = '&C&B PRELIMINAR — NO AUTORIZADO'; ws.headerFooter.oddFooter = '&L&8 Los datos pueden cambiar; no usar para alimentar sistemas de nómina.'; }
    const cols = h.columnas, iu = cols.findIndex(c => c.n === 'unidad');
    ws.columns = cols.map(c => ({ width: Math.min(Math.max(c.n.length + 2, c.t === 'texto' ? 14 : 12), 40) }));
    const cab = ws.getRow(1);
    cols.forEach((c, i) => { const cell = cab.getCell(i + 1); cell.value = c.n; cell.font = { bold: true };
      if (EXP_DESC[c.n]) cell.note = EXP_DESC[c.n]; });
    h.filas.forEach((r, j) => { const row = ws.getRow(j + 2); r.forEach((v, i) => expCelda(row.getCell(i + 1), v, cols[i].t, iu >= 0 ? r[iu] : null)); });
    if (h.filas.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  }
  async function exportarExcel(periodoId, modalidad, msgId) {
    const pre = modalidad === 'preliminar';
    msg(msgId, 'info', pre ? 'Armando el reporte preliminar…' : 'Validando la firma y armando el Excel oficial…');
    let ExcelJS;
    try { ExcelJS = await cargarExcelJS(); } catch (e) { return msg(msgId, 'err', e.message); }
    const { data: x, error } = await sb.rpc(pre ? 'inc_exportacion_preliminar' : 'inc_exportacion_canonica', { p_periodo: periodoId });
    if (error) return msg(msgId, 'err', limpiarError(error));
    if (!pre) {
      const h = await expHuellaArchivo(x);
      if (h !== x.huella_archivo) return msg(msgId, 'err', 'El archivo no cuadra con el concentrado firmado; no se generó. (B06)');
    }
    const wb = new ExcelJS.Workbook();
    wb.creator = 'BeeHuman'; wb.created = new Date(); wb.title = pre ? 'PRELIMINAR — NO AUTORIZADO' : 'Excel canónico BeeHuman';
    wb.subject = pre ? `PRELIMINAR — no autorizado · ${x.formato} ${x.version_formato}` : `${x.formato} ${x.version_formato}`;
    wb.keywords = pre ? 'PRELIMINAR NO AUTORIZADO' : 'beehuman.canonico'; wb.category = 'Confidencial';
    wb.description = 'huella_datos_exportados ' + x.huella_datos_exportados + (x.huella_archivo ? ' · huella_archivo ' + x.huella_archivo : '');
    [x.resumen, ...x.hojas, x.validaciones].forEach(h => expHoja(wb, h, pre));
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = x.nombre_archivo; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    msg(msgId, 'ok', pre ? `Reporte preliminar descargado (${x.nombre_archivo}). No está autorizado: no lo uses para alimentar la nómina.`
      : `Excel oficial descargado (${x.nombre_archivo}). Exportación número ${x.exportacion_numero} de esta firma.`
        + (x.huella_datos_exportados_anterior && x.huella_datos_exportados_anterior !== x.huella_datos_exportados
          ? ` Los datos descriptivos cambiaron desde la exportación ${x.exportacion_numero - 1}.` : ''));
  }
  function htmlExportar(C, prelim) {
    const post = C.avisos && C.avisos.cambio_posterior_procesado;
    if (C.estado === 'preliminar') return `<div class="inc-panel" id="inc-c-exportar" data-modo="preliminar"><b>Exportar</b>
      <p class="hint" id="inc-c-exp-b08">El periodo sigue en preparación. Puedes descargar el reporte preliminar, pero el Excel canónico oficial estará disponible cuando el periodo esté listo y tenga la firma de Nómina vigente.</p>
      <div class="inc-acciones"><button type="button" class="inc-sec" id="inc-c-exp-pre">Descargar reporte preliminar</button></div>
      <p class="inc-nota">El preliminar no está autorizado: sus datos pueden cambiar y lo por decidir va con el importe vacío.</p>
      <div class="inc-msg" id="inc-c-exp-msg"></div></div>`;
    if (C.estado === 'listo' || C.estado === 'procesado') return `<div class="inc-panel" id="inc-c-exportar" data-modo="oficial"><b>Exportar</b>
      ${post ? `<p class="hint" id="inc-c-exp-b07">El periodo se procesó y después cambió. La versión 1 no puede reproducir lo procesado, así que no hay exportación disponible.</p>`
        : `<p class="hint">Reproduce exactamente el concentrado firmado. Es el archivo válido para alimentar la nómina.</p>`}
      ${!post && prelim && C.huella && prelim.huella && prelim.huella.huella_concentrado === C.huella.total
        ? `<p class="inc-nota" id="inc-c-exp-sin-cambios">Sin cambios desde el preliminar del ${esc(fechaHora(prelim.creado_en))}</p>` : ''}
      <div class="inc-acciones"><button type="button" id="inc-c-exp-of"${post ? ' disabled' : ''}>Exportar Excel oficial</button></div>
      <div class="inc-msg" id="inc-c-exp-msg"></div></div>`;
    return '';
  }
  function conectarExportar(periodoId) {
    [['inc-c-exp-pre', 'preliminar'], ['inc-c-exp-of', 'oficial']].forEach(([id, m]) => { const b = $(id); if (!b) return;
      b.addEventListener('click', async () => { b.disabled = true; try { await exportarExcel(periodoId, m, 'inc-c-exp-msg'); }
        catch (e) { msg('inc-c-exp-msg', 'err', 'No se pudo generar el archivo: ' + (e && e.message || e)); } finally { b.disabled = false; } }); });
  }

  async function revConcentrado() {
    const cont = $('inc-vista'), periodoId = S.rev.periodoId;
    cont.innerHTML = '<div class="card"><p class="hint">Armando el concentrado del periodo…</p></div>';
    // Igual que el tablero: antes se sincronizan los descuentos de créditos del periodo (B5).
    const cred = window.credPanelPeriodo ? await sb.rpc('cred_descuentos_periodo', { p_periodo: periodoId }) : null;
    const cc = await sb.rpc('inc_concentrado_periodo', { p_periodo: periodoId });
    if (cc.error) { cont.innerHTML = `<div class="card"><button type="button" class="inc-volver" id="inc-r-volver">← Periodos</button>${errHtml(cc.error)}</div>`;
      $('inc-r-volver').addEventListener('click', () => { S.rev = {}; vistaRevision(); }); return; }
    const C = cc.data, pe = C.periodo;
    const [prm, hist, tb, prel] = await Promise.all([
      sb.from('inc_parametros').select('responsable_nomina_user').eq('empresa_id', pe.empresa_id).maybeSingle(),
      sb.from('inc_eventos').select('id, hoja_id, version_id, nombre, creado_en').eq('periodo_id', pe.id).eq('tipo', 'firma_nomina').order('creado_en', { ascending: false }),
      sb.rpc('inc_tablero_periodo', { p_periodo: pe.id }),
      // CA27: último reporte preliminar, para decir si nada cambió desde entonces (comparación de huellas, informativa).
      sb.from('inc_eventos').select('huella, creado_en').eq('periodo_id', pe.id).eq('tipo', 'exportacion')
        .eq('huella->>modalidad', 'preliminar').order('creado_en', { ascending: false }).limit(1)
    ]);
    const procesado = C.estado === 'procesado';
    const cobCoord = await coberturaCoordinador(pe);
    const faltan = C.faltantes || [];
    const bloquean = faltan.filter(bloqueaFirma), soloProcesar = faltan.filter(f => !bloqueaFirma(f));
    const conceptos = C.conceptos || [], kById = new Map(conceptos.map(k => [k.id, k]));
    const personas = C.personas || [], hojas = C.hojas || [];
    const rh = new Map(((tb && tb.data) || []).map(f => [f.hoja_id, f.firma_rh]));
    const firma = C.firma, post = C.avisos && C.avisos.cambio_posterior_procesado;
    const sinImporte = personas.reduce((a, x) => a + (x.importes || []).filter(i => i.estado === 'sin_importe').length, 0);
    const T = C.totales || {};

    // --- Resumen de cada sección de la huella (lo que cubre la firma) ---
    const suma = o => Object.values(o || {}).reduce((a, n) => a + Number(n || 0), 0);
    const cuenta = k => personas.reduce((a, x) => a + (x[k] || []).length, 0);
    const resumenSec = {
      hojas: plural(hojas.filter(h => !h.posterior).length, 'hoja incluida', 'hojas incluidas'),
      personas: `${plural(T.personas || 0, 'persona')} · ${T.con_incidencias || 0} con incidencias`,
      dias: plural(suma(T.dias), 'día con código', 'días con código'),
      cantidades: plural(cuenta('cantidades_detalle'), 'línea capturada', 'líneas capturadas'),
      importes: `${plural(personas.reduce((a, x) => a + (x.importes || []).filter(i => i.estado === 'decidido').length, 0), 'decidido', 'decididos')} · ${T.importes_por_decidir || 0} por decidir`,
      esquemas: plural(cuenta('esquemas'), 'esquema de pago', 'esquemas de pago'),
      descuentos: `${plural(cuenta('descuentos'), 'descuento')} · ${T.descuentos_por_decidir || 0} por decidir`,
      informativos: plural(T.informativos || 0, 'crédito informativo', 'créditos informativos'),
      movimientos: plural(suma(T.movimientos), 'movimiento')
    };
    const cambFirma = new Set(firma && firma.estado === 'invalidada' ? firma.secciones_cambiadas || [] : []);
    const cambPost = new Set(post ? post.secciones || [] : []);
    const estSec = s => cambPost.has(s) ? ['post', 'Cambió después de procesar', 'alerta']
      : (!firma || firma.estado === 'sin_firma') && procesado ? ['regla_anterior', 'Procesado con la regla anterior (firma por hoja)', '']
      : !firma || firma.estado === 'sin_firma' ? ['sin_firma', 'Sin firmar', '']
      : firma.estado === 'definicion_anterior' ? ['definicion_anterior', 'Firma con definición anterior', 'alerta']
      : cambFirma.has(s) ? ['cambio', 'Cambió después de firmar', 'alerta'] : ['igual', 'Sin cambios desde la firma', 'ok'];
    const abrirSec = cambFirma.size > 0 || cambPost.size > 0;
    const htmlSecciones = `<details class="inc-panel" id="inc-c-secciones"${abrirSec ? ' open' : ''}><summary><b>Qué cubre la firma</b> <span class="inc-nota">· 9 secciones del concentrado${abrirSec ? ' · hay cambios' : ''}</span></summary>
      <div class="inc-c-secs">${SECCIONES_ORDEN.map(s => { const [k, t, c] = estSec(s); return `<div class="inc-c-sec ${c}" data-seccion="${s}" data-sec-estado="${k}"><b>${esc(mayus(SECCION_HUELLA[s]))}</b><span>${esc(resumenSec[s])}</span><span class="inc-c-sec-est">${esc(t)}</span></div>`; }).join('')}</div></details>`;

    // --- Pendientes: bloqueantes, solo para procesar, y avisos que no bloquean ---
    // La base puede repetir el mismo texto (p. ej. un importe por decidir en dos esquemas de la misma persona): se agrupa con su número.
    const lista = (arr, attr) => { const g = new Map(); arr.forEach(f => { const k = f.tipo + '\u0001' + f.detalle; if (!g.has(k)) g.set(k, { tipo: f.tipo, detalle: f.detalle, n: 0 }); g.get(k).n++; });
      return `<ul>${[...g.values()].map(f => `<li data-tipo="${esc(f.tipo)}" data-detalle="${esc(f.detalle)}" data-n="${f.n}" ${attr}>${esc(f.detalle)}${f.n > 1 ? ` <b>× ${f.n}</b>${f.tipo === 'importe' ? ' <span class="inc-nota">(una línea por esquema de pago)</span>' : ''}` : ''}</li>`).join('')}</ul>`; };
    const avisos = [];
    if (sinImporte) avisos.push(`<li data-aviso="sin_importe">${plural(sinImporte, 'línea', 'líneas')} sin importe: solo cuenta la cantidad; no se decide ni se suma.</li>`);
    if (C.avisos && C.avisos.personas_sin_relacion) avisos.push(`<li data-aviso="sin_relacion">${plural(C.avisos.personas_sin_relacion, 'persona')} con captura pero sin relación laboral en el periodo.</li>`);
    if (C.avisos && C.avisos.complementos_posteriores) avisos.push(`<li data-aviso="complementos_posteriores">${plural(C.avisos.complementos_posteriores, 'complemento posterior', 'complementos posteriores')} al procesamiento: se muestran aparte y no suman al periodo.</li>`);
    const htmlPendientes = procesado ? '' : `<div class="inc-panel" id="inc-c-pendientes"><b>Pendientes</b>
      ${bloquean.length ? `<div class="inc-c-grupo alerta" id="inc-c-bloquean"><b>Impiden firmar y procesar (${bloquean.length})</b><p class="inc-nota">Nómina no puede firmar el periodo mientras existan.</p>${lista(bloquean, 'data-bloquea="firma"')}</div>` : ''}
      ${soloProcesar.length ? `<div class="inc-c-grupo" id="inc-c-solo-procesar"><b>Impiden solo procesar (${soloProcesar.length})</b><p class="inc-nota">Se resuelven con las firmas: RH firma cada hoja y Nómina firma el periodo.</p>${lista(soloProcesar, 'data-bloquea="procesar"')}</div>` : ''}
      ${!faltan.length ? '<div class="inc-msg ok" style="display:block" id="inc-c-sin-pendientes">Sin pendientes: el periodo se puede marcar como procesado en «Cierre del periodo», paso 3.</div>' : ''}
      ${avisos.length ? `<div class="inc-c-grupo info" id="inc-c-avisos"><b>Avisos que no bloquean</b><ul>${avisos.join('')}</ul></div>` : ''}</div>`;

    // --- Aviso de cambios después de procesar: informa, no reabre ---
    const htmlPost = post ? `<div class="inc-msg aviso" style="display:block" id="inc-c-post" data-secciones="${esc((post.secciones || []).join(','))}">
      <b>El concentrado cambió después de procesarse</b> (procesado el ${esc(fechaHora(post.procesado_en))}). Cambió: ${esc((post.secciones || []).map(s => SECCION_HUELLA[s] || s).join(', '))}.
      <br>El periodo sigue procesado: BeeHuman no lo reabre. Revisa si hay que reflejar estos cambios en NOI.</div>` : '';

    // --- Hojas incluidas ---
    const htmlHojas = `<details class="inc-panel" id="inc-c-hojas"><summary><b>Hojas incluidas (${hojas.length})</b>${(C.avisos.hojas_no_incluidas || []).length ? ` <span class="inc-chip alerta">${plural(C.avisos.hojas_no_incluidas.length, 'hoja no incluida', 'hojas no incluidas')}</span>` : ''}</summary>
      ${hojas.length ? `<div class="inc-tabla-wrap" style="max-height:none"><table class="inc-lista inc-c-resp"><thead><tr><th>Coordinador</th><th>Hoja</th><th>Versión</th><th>Enviada</th><th>Firma RH</th></tr></thead><tbody>${hojas.map(h => `<tr data-hoja="${esc(h.hoja_id)}"${h.posterior ? ' data-posterior' : ''}>
        <td data-l="Coordinador"><b>${esc(h.coordinador)}</b></td>
        <td data-l="Hoja">${h.tipo === 'complemento' ? 'Complemento' : 'Normal'}${h.posterior ? ' <span class="inc-aviso">posterior al procesamiento</span>' : ''}</td>
        <td data-l="Versión">v${esc(h.version)}</td><td data-l="Enviada">${h.enviada_en ? esc(fechaHora(h.enviada_en)) : '—'}</td>
        <td data-l="Firma RH">${rh.has(h.hoja_id) ? (rh.get(h.hoja_id) ? '✓ RH' : '— RH') : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">Ninguna hoja enviada todavía.</p>'}
      </details>`;
    const noIncl = C.avisos.hojas_no_incluidas || [];
    const htmlNoIncl = noIncl.length ? `<div class="inc-msg aviso" style="display:block" id="inc-c-no-incluidas"><b>${plural(noIncl.length, 'hoja no incluida', 'hojas no incluidas')} en estas cifras</b> (solo cuentan las enviadas):<ul style="margin:4px 0 0 18px;padding:0">${noIncl.map(h => `<li>${esc(h)}</li>`).join('')}</ul></div>` : '';

    // --- Totales (nunca se mezcla bruto con neto) ---
    const chips = (arr) => arr.filter(Boolean).join('');
    const impTot = T.importes || {};
    const htmlTotales = `<div class="inc-panel" id="inc-c-totales"><b>Totales del periodo</b>
      <div class="inc-chips">${chips([
        `<span class="inc-chip">${plural(T.personas || 0, 'persona')}</span>`, `<span class="inc-chip">${T.con_incidencias || 0} con incidencias</span>`,
        ...Object.entries(T.dias || {}).map(([c, n]) => `<span class="inc-chip inc-cod-${esc(c)}" data-tot-dia="${esc(c)}">${esc(NOMBRE_CODIGO[c] || c)}: ${n}</span>`)])}</div>
      ${Object.keys(T.cantidades || {}).length ? `<div class="inc-chips">${Object.entries(T.cantidades).map(([cid, n]) => { const k = kById.get(cid); return `<span class="inc-chip" data-tot-cant="${esc(cid)}">${esc(k ? k.nombre : cid)}: ${esc(cant(n, k))}</span>`; }).join('')}</div>` : ''}
      ${Object.keys(impTot).length || T.importes_por_decidir ? `<div class="inc-chips" id="inc-c-tot-imp">${Object.entries(impTot).map(([cid, mods]) => { const k = kById.get(cid);
          return Object.entries(mods).map(([m, t]) => `<span class="inc-chip" data-tot-imp="${esc(cid)}:${esc(m)}">${esc(k ? k.nombre : cid)} · <span class="inc-mod ${esc(m)}">${esc(MODALIDAD[m] || 'Sin modalidad')}</span> ${esc(dinero(t))}</span>`).join(''); }).join('')}
        ${T.importes_por_decidir ? `<span class="inc-chip alerta" data-tot-imp-pend>${plural(T.importes_por_decidir, 'importe')} por decidir (no se suma${T.importes_por_decidir === 1 ? '' : 'n'})</span>` : ''}</div>` : ''}
      ${Object.keys(T.descuentos || {}).length || T.descuentos_por_decidir ? `<div class="inc-chips">${Object.entries(T.descuentos || {}).map(([t, n]) => `<span class="inc-chip" data-tot-desc="${esc(t)}">Descuento ${esc(TIPO_CRED[t] || t)}: ${esc(dinero(n))}</span>`).join('')}
        ${T.descuentos_por_decidir ? `<span class="inc-chip alerta">${plural(T.descuentos_por_decidir, 'descuento')} por decidir</span>` : ''}</div>` : ''}
      ${T.informativos || Object.keys(T.movimientos || {}).length ? `<div class="inc-chips">${T.informativos ? `<span class="inc-chip">${plural(T.informativos, 'crédito informativo', 'créditos informativos')} (sin importe)</span>` : ''}
        ${Object.entries(T.movimientos || {}).map(([t, n]) => `<span class="inc-chip" data-tot-mov="${esc(t)}">${esc(TIPO_MOV[t] || t)}: ${n}</span>`).join('')}</div>` : ''}
      <p class="inc-nota">Importes estimados por BeeHuman, separados por esquema de pago (bruto, neto o manual); no son recibos de nómina.</p></div>`;

    // --- Tabla por persona ---
    const coordinadores = [...new Set(personas.flatMap(x => x.coordinadores || []))].sort();
    const F = S.conc && S.conc.periodoId === pe.id ? S.conc : (S.conc = { periodoId: pe.id, q: '', coord: '', inc: false, pend: false, mov: false, abiertas: new Set() });
    const filaPersona = x => {
      const dias = Object.entries(x.dias || {}).map(([c, n]) => `<span class="inc-aviso inc-cod-${esc(c)}">${esc(c)} ${n}</span>`).join(' ');
      const vig = x.alta || x.baja ? `<span class="inc-nota">${x.dias_vigentes} de ${pe.dias} días vigentes</span>` : '';
      const imp = Object.entries(x.importes_decididos || {}).map(([cid, mods]) => Object.entries(mods).map(([m, t]) =>
        `<div>${esc((kById.get(cid) || {}).abreviatura || '')} <span class="inc-mod ${esc(m)}">${esc(MODALIDAD[m] || 'Sin modalidad')}</span> ${esc(dinero(t))}</div>`).join('')).join('');
      const desc = (x.descuentos || []).length ? `${Number(x.descuentos_decididos) ? esc(dinero(x.descuentos_decididos)) : ''}${x.descuentos_por_decidir ? ` <span class="inc-dec pendiente">${x.descuentos_por_decidir} por decidir</span>` : ''}` : '';
      const movs = (x.movimientos || []).map(m => `<span class="inc-aviso" data-mov="${esc(m.tipo)}">${esc(TIPO_MOV[m.tipo] || m.tipo)} ${esc(fechaLarga(m.fecha).slice(0, 5))}</span>`).join(' ');
      const celda = (l, v, cls = '') => `<td data-l="${esc(l)}" class="${[cls, v ? '' : 'inc-c-vacia'].filter(Boolean).join(' ')}">${v || '—'}</td>`;
      return `<tr class="inc-c-fila" data-persona="${esc(x.personal_id)}">
        <td class="inc-c-nombre" data-l="Persona"><b>${esc(x.nombre_completo)}</b><small>${esc([x.empleado_id, x.numero_interno ? 'NOI ' + x.numero_interno : '', x.registro_patronal].filter(Boolean).join(' · '))}</small>
          ${x.sin_relacion ? '<span class="inc-chip alerta">Sin relación laboral</span>' : ''}</td>
        ${celda('Coordinador · proyecto', esc([(x.coordinadores || []).join(', '), x.proyecto].filter(Boolean).join(' · ')))}
        ${celda('Días', [dias, vig].filter(Boolean).join(' '))}
        ${conceptos.map(k => celda(k.nombre, x.cantidades && x.cantidades[k.id] != null ? esc(cant(x.cantidades[k.id], k)) : '', 'n')).join('')}
        ${celda('Importes decididos', imp + (x.importes_por_decidir ? `<span class="inc-dec pendiente" data-por-decidir="${x.importes_por_decidir}">por decidir (${x.importes_por_decidir})</span>` : ''))}
        ${celda('Descuentos', desc)}
        ${celda('Movimientos', movs)}
        <td class="inc-c-acc"><button type="button" class="inc-sec" data-c-det="${esc(x.personal_id)}" aria-expanded="${F.abiertas.has(x.personal_id)}">${F.abiertas.has(x.personal_id) ? 'Ocultar' : 'Detalle'}</button></td></tr>
        ${F.abiertas.has(x.personal_id) ? `<tr class="inc-c-det" data-detalle="${esc(x.personal_id)}"><td colspan="${7 + conceptos.length}">${detallePersona(x)}</td></tr>` : ''}`;
    };
    const detallePersona = x => {
      const post_ = o => o.posterior ? ' <span class="inc-aviso">posterior</span>' : '';
      const bloque = (t, arr, fn) => arr && arr.length ? `<div class="inc-c-detbloque"><b>${t}</b><ul>${arr.map(fn).join('')}</ul></div>` : '';
      return `<div class="inc-c-detalle">
        ${bloque('Días', x.celdas, c => `<li>${esc(fechaLarga(c.fecha))} · ${c.codigo ? esc(NOMBRE_CODIGO[c.codigo] || c.codigo) : 'Sin código'}${c.proyecto || c.centro_costo ? ' · ' + esc(c.proyecto || c.centro_costo) : ''}${post_(c)}</li>`)}
        ${bloque('Cantidades', x.cantidades_detalle, q => { const k = kById.get(q.concepto_id); return `<li>${esc(fechaLarga(q.fecha))} · ${esc(k ? k.nombre : '')}: ${esc(cant(q.cantidad, k))}${q.tipo_linea && q.tipo_linea !== 'captura' ? ' (' + esc(q.tipo_linea) + ')' : ''}${post_(q)}</li>`; })}
        ${bloque('Importes por esquema', x.importes, i => { const k = kById.get(i.concepto_id); return `<li data-imp-estado="${esc(i.estado)}">${esc(k ? k.nombre : '')} · ${esc(i.clasificacion || 'Sin esquema')} <span class="inc-mod ${esc(i.modalidad || 'tarifa')}">${esc(MODALIDAD[i.modalidad] || 'Sin modalidad')}</span>
          · cantidad ${esc(fmtN(i.cantidad))}${i.sugerido != null ? ' · sugerido ' + esc(dinero(i.sugerido)) : ''} · <span class="inc-dec ${esc(i.origen)}">${esc(DECISION[i.origen] || i.origen)}</span>${i.final != null ? ' ' + esc(dinero(i.final)) : ''}
          <span class="inc-nota">· ${esc(i.coordinador || '')} v${esc(i.version)}${i.complemento ? ' (complemento)' : ''}</span>${post_(i)}</li>`; })}
        ${bloque('Descuentos de créditos', x.descuentos, d => `<li>${esc(d.etiqueta || TIPO_CRED[d.tipo] || d.tipo)} · <span class="inc-dec ${esc(d.origen)}">${esc(DECISION[d.origen] || d.origen)}</span> ${d.final != null ? esc(dinero(d.final)) : '(sugerido ' + esc(dinero(d.sugerido)) + ')'}</li>`)}
        ${bloque('Créditos informativos (sin importe)', x.informativos, c => `<li>${esc(c.etiqueta || TIPO_CRED[c.tipo] || c.tipo)}${c.infonavit_tipo ? ' · ' + esc(c.infonavit_tipo) + ' ' + esc(fmtN(c.infonavit_valor)) : ''}${c.pension_forma ? ' · ' + esc(c.pension_forma) + ' ' + esc(fmtN(c.pension_valor)) : ''}</li>`)}
        ${bloque('Esquemas de pago', x.esquemas, e => `<li>${esc(e.clasificacion || '')} · <span class="inc-mod ${esc(e.modalidad || 'tarifa')}">${esc(MODALIDAD[e.modalidad] || 'Sin modalidad')}</span> ${esc(dinero(e.sueldo))} por ${esc(fmtN(e.dias_periodo))} días${e.activo ? '' : ' · inactivo'}</li>`)}
        ${bloque('Movimientos laborales', x.movimientos, m => `<li>${esc(TIPO_MOV[m.tipo] || m.tipo)} · ${esc(fechaLarga(m.fecha))}${m.causa ? ' · ' + esc(m.causa) : ''}</li>`)}
        ${bloque('Observaciones', x.observaciones, o => `<li>${esc(o.texto)} <span class="inc-nota">· ${esc(o.coordinador || '')}</span></li>`)}
        ${bloque('Hojas de origen', x.origen, h => `<li>${esc(h.coordinador)} · ${h.tipo === 'complemento' ? 'complemento' : 'hoja'} v${esc(h.version)}${post_(h)}</li>`)}
      </div>`;
    };
    const filtrar = () => personas.filter(x => {
      const q = F.q.trim().toLowerCase();
      if (q && ![x.nombre_completo, x.empleado_id, x.numero_interno].some(v => String(v || '').toLowerCase().includes(q))) return false;
      if (F.coord && !(x.coordinadores || []).includes(F.coord)) return false;
      if (F.inc && !x.con_incidencias) return false;
      if (F.pend && !(x.importes_por_decidir || x.descuentos_por_decidir)) return false;
      if (F.mov && !(x.movimientos || []).length) return false;
      return true;
    });
    const pintarTabla = () => {
      const filas = filtrar(), el = $('inc-c-tabla-cont'); if (!el) return;
      $('inc-c-cuenta').textContent = `${filas.length} de ${plural(personas.length, 'persona')}`;
      el.innerHTML = filas.length ? `<div class="inc-tabla-wrap" style="max-height:none"><table class="inc-lista inc-c-resp" id="inc-c-tabla"><thead><tr><th>Persona</th><th>Coordinador · proyecto</th><th>Días</th>${conceptos.map(k => `<th class="n" title="${esc(k.nombre)}">${esc(k.abreviatura)}</th>`).join('')}<th>Importes decididos</th><th>Descuentos</th><th>Movimientos</th><th></th></tr></thead>
        <tbody>${filas.map(filaPersona).join('')}</tbody></table></div>` : '<p class="hint" id="inc-c-vacio">Ninguna persona coincide con los filtros.</p>';
      el.querySelectorAll('[data-c-det]').forEach(b => b.addEventListener('click', () => { const id = b.dataset.cDet; F.abiertas.has(id) ? F.abiertas.delete(id) : F.abiertas.add(id); pintarTabla(); }));
    };
    // --- Cierre del periodo (decisión 3): firmar, exportar y procesar, en orden, con el motivo de cada bloqueo ---
    const fEstado = firma ? firma.estado : 'sin_firma';
    const respN = prm.data ? prm.data.responsable_nomina_user : null;
    const htmlCierre = `<div class="inc-panel" id="inc-c-cierre"><b>Cierre del periodo</b>
      <div class="inc-cierre">
        <div class="inc-paso${fEstado === 'vigente' || procesado ? ' hecho' : ''}" data-paso="firmar"><span class="inc-paso-t">Paso 1 · Firmar</span>
          <div id="inc-c-firma">${htmlFirmaPeriodo({ firmaEst: firma, hist: hist.data || [], procesado, resp: respN, bloquean: bloquean.length })}
          ${hist.error ? `<p class="inc-nota">No se pudo leer el historial de firmas: ${esc(limpiarError(hist.error))}</p>` : ''}</div></div>
        <div class="inc-paso" data-paso="exportar"><span class="inc-paso-t">Paso 2 · Exportar</span>
          ${htmlExportar(C, (prel && prel.data && prel.data[0]) || null) || '<p class="inc-nota">Sin exportación disponible para este estado.</p>'}
          ${!procesado ? '<span class="inc-nota">Exportar no es requisito para procesar.</span>' : ''}</div>
        <div class="inc-paso${procesado ? ' hecho' : ''}" data-paso="procesar"><span class="inc-paso-t">Paso 3 · Marcar como procesado</span>
          ${procesado ? `<span class="inc-chip ok" id="inc-c-procesado">✓ Periodo procesado${pe.procesado_en ? ' el ' + esc(fechaHora(pe.procesado_en)) : ''}</span><p class="inc-nota">Lo que llegue después entra como complemento.</p>`
            : `<div id="inc-r-proc-panel"><p class="inc-nota">Solo se procesa una prenómina completa: todas las hojas enviadas, todos los importes y descuentos decididos y las firmas requeridas.</p>
              <div class="inc-acciones"><button type="button" class="primary" id="inc-r-proc" ${faltan.length ? 'disabled' : ''}>Marcar como procesado</button></div>
              ${faltan.length ? `<span class="inc-razon" id="inc-r-proc-razon">Primero resuelve ${faltan.length === 1 ? 'el pendiente' : `los ${faltan.length} pendientes`} de la lista.</span>` : ''}</div>`}</div>
      </div></div>`;
    const est = ESTADO_CONC[C.estado] || [C.estado, '', ''];
    const R = resumenHojas((tb && tb.data) || [], faltan, procesado, !!(tb && tb.error));
    cont.innerHTML = `<div class="card" id="inc-c">
      <button type="button" class="inc-volver" id="inc-r-volver">← Periodos</button>
      <div class="inc-cab"><div><h2>${esc(pe.empresa || nombreEmpresa(pe.empresa_id))} · ${esc(fechaLarga(pe.inicio))} – ${esc(fechaLarga(pe.fin))}</h2>
        <p class="hint">Concentrado por persona: solo cuentan las hojas enviadas, en su versión vigente.${est[2] ? ' ' + esc(est[2]) : ''}</p></div>
        <div><span class="inc-estado ${est[1]}" id="inc-c-estado" data-estado="${esc(C.estado)}">${esc(est[0])}</span></div></div>
      ${htmlFranja({ R, firmaEst: firma, procesado, bloquean, soloProcesar, flError: '', listaId: 'inc-c-pendientes' })}
      ${htmlSinCoord(cobCoord, procesado)}
      ${pestanasPeriodo('concentrado')}
      ${cred && cred.error ? `<div class="inc-msg err" style="display:block">Descuentos de créditos: ${esc(limpiarError(cred.error))}</div>` : ''}
      ${htmlPost}
      ${htmlNoIncl}
      <div class="inc-msg" id="inc-r-msg"></div>
      ${htmlPendientes}
      ${htmlCierre}
      ${htmlTotales}
      ${htmlSecciones}
      ${htmlHojas}
      <div class="inc-c-filtros" id="inc-c-filtros">
        <input type="search" id="inc-c-q" placeholder="Buscar por nombre o número" value="${esc(F.q)}" aria-label="Buscar persona">
        ${coordinadores.length > 1 ? `<select id="inc-c-coord" aria-label="Coordinador"><option value="">Todos los coordinadores</option>${coordinadores.map(c => `<option${c === F.coord ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>` : ''}
        <label><input type="checkbox" id="inc-c-f-inc"${F.inc ? ' checked' : ''}> Solo con incidencias</label>
        <label><input type="checkbox" id="inc-c-f-pend"${F.pend ? ' checked' : ''}> Con pendientes por decidir</label>
        <label><input type="checkbox" id="inc-c-f-mov"${F.mov ? ' checked' : ''}> Con movimientos</label>
        <span class="inc-nota" id="inc-c-cuenta"></span></div>
      <div id="inc-c-tabla-cont"></div>
    </div>`;
    $('inc-r-volver').addEventListener('click', () => { S.rev = {}; vistaRevision(); });
    conectarPestanas(pe.id);
    conectarFranja(); conectarSinCoord();
    conectarFirmaPeriodo(pe.id, C.huella && C.huella.total, revConcentrado);
    conectarExportar(pe.id);
    // Misma RPC y misma condición que antes en «Hojas» (inc_marcar_procesado; la base exige cero faltantes).
    const bp = $('inc-r-proc');
    if (bp) bp.addEventListener('click', async () => {
      bp.disabled = true;
      const { data, error } = await sb.rpc('inc_marcar_procesado', { p_periodo: pe.id });
      if (error) { await revConcentrado(); return msg('inc-r-msg', 'err', limpiarError(error)); }
      await revConcentrado(); msg('inc-r-msg', 'ok', data || 'Periodo marcado como procesado.');
    });
    $('inc-c-q').addEventListener('input', e => { F.q = e.target.value; pintarTabla(); });
    if ($('inc-c-coord')) $('inc-c-coord').addEventListener('change', e => { F.coord = e.target.value; pintarTabla(); });
    [['inc-c-f-inc', 'inc'], ['inc-c-f-pend', 'pend'], ['inc-c-f-mov', 'mov']].forEach(([id, k]) => $(id).addEventListener('change', e => { F[k] = e.target.checked; pintarTabla(); }));
    pintarTabla();
  }

  // ---------- 3. Hoja enviada: captura e importes ----------
  async function revHoja() {
    const cont = $('inc-vista');
    cont.innerHTML = '<div class="card"><p class="hint">Cargando la hoja…</p></div>';
    const hojaId = S.rev.hojaId;
    const { data: h, error: e1 } = await sb.from('inc_hojas').select('*').eq('id', hojaId).maybeSingle();
    if (e1 || !h) { cont.innerHTML = `<div class="card">${errHtml(e1 || 'No se encontró la hoja.')}</div>`; return; }
    const [pe, ver, ev, comps, coord] = await Promise.all([
      sb.from('inc_periodos').select('*').eq('id', h.periodo_id).single(),
      sb.from('inc_versiones').select('*').eq('hoja_id', hojaId).eq('numero', h.version_actual).maybeSingle(),
      sb.from('inc_eventos').select('*').eq('hoja_id', hojaId).order('creado_en', { ascending: false }),
      sb.from('inc_hojas').select('id, tipo, estado, version_actual, creado_en').eq('hoja_raiz_id', h.hoja_raiz_id).order('creado_en'),
      sb.from('personal').select('id, nombre_completo').eq('id', h.coordinador_id).maybeSingle()
    ]);
    const err = pe.error || ver.error || ev.error || comps.error;
    if (err || !ver.data) { cont.innerHTML = `<div class="card">${errHtml(err || 'Esta hoja todavía no tiene una versión enviada.')}</div>`; return; }
    const periodo = pe.data, version = ver.data, datos = version.datos || {};
    const [imp, prm, man] = await Promise.all([
      sb.from('inc_importes').select('*').eq('version_id', version.id),
      sb.from('inc_parametros').select('responsable_nomina_user, responsable_rh_user, base_calculo').eq('empresa_id', periodo.empresa_id).maybeSingle(),
      sb.from('inc_sueldos_manuales').select('personal_id, sueldo_diario').eq('periodo_id', periodo.id)
    ]);
    if (imp.error) { cont.innerHTML = `<div class="card">${errHtml(imp.error)}</div>`; return; }
    const lineas = imp.data || [];
    const uniq = a => [...new Set(a.filter(Boolean))];
    const lineaIds = lineas.map(l => l.id);
    const conOpciones = lineas.some(l => l.origen === 'por_asignar' || (l.esquema_asignado_por && ['pendiente', 'aceptado'].includes(l.origen)));
    const [aj, asg] = await Promise.all([
      lineaIds.length ? sb.from('inc_importes_ajustes').select('*').in('importe_id', lineaIds).order('creado_en') : { data: [] },
      conOpciones && h.estado === 'enviada' ? sb.rpc('inc_esquemas_asignables', { p_version: version.id }) : { data: [] }
    ]);
    const ajustes = aj.data || [];
    const rpIds = uniq([...lineas.map(l => l.registro_pago_id), ...ajustes.map(a => a.esquema_anterior), ...ajustes.map(a => a.esquema_nuevo)]);
    const relIds = uniq(lineas.map(l => l.relacion_laboral_id));
    const pIds = uniq([...(datos.cantidades || []).map(q => q.personal_id), ...(datos.celdas || []).map(c => c.personal_id), ...(datos.observaciones || []).map(o => o.personal_id), ...lineas.map(l => l.personal_id)]);
    const [rps, rels, pers] = await Promise.all([
      rpIds.length ? sb.from('personal_registros_pago').select('id, clasificacion_id').in('id', rpIds) : { data: [] },
      relIds.length ? sb.from('relaciones_laborales').select('id, registro_patronal_id').in('id', relIds) : { data: [] },
      pIds.length ? sb.from('personal').select('id, nombre_completo, empleado_id').in('id', pIds) : { data: [] }
    ]);
    const clIds = uniq((rps.data || []).map(r => r.clasificacion_id)), patIds = uniq((rels.data || []).map(r => r.registro_patronal_id));
    const [cls, pats] = await Promise.all([
      clIds.length ? sb.from('clasificaciones_personal').select('id, nombre').in('id', clIds) : { data: [] },
      patIds.length ? sb.from('empresas_registros_patronales').select('id, registro_patronal').in('id', patIds) : { data: [] }
    ]);
    const porId = arr => new Map((arr || []).map(x => [x.id, x]));
    S.rev.H = {
      h, periodo, version, datos, lineas, eventos: ev.data || [], comps: comps.data || [], coord: coord.data,
      ajustes, opciones: (asg.data || []).reduce((m, o) => { (m[o.linea_id] = m[o.linea_id] || []).push(o); return m; }, {}),
      prm: prm.data || {}, manuales: new Map((man.data || []).map(m => [m.personal_id, m.sueldo_diario])),
      rps: porId(rps.data), rels: porId(rels.data), personas: porId(pers.data), cls: porId(cls.data), pats: porId(pats.data),
      conceptos: porId(datos.conceptos), verDescartadas: S.rev.H && S.rev.H.h.id === h.id ? S.rev.H.verDescartadas : false, devolviendo: false,
      bitacoraAbierta: !!(S.rev.H && S.rev.H.h.id === h.id && S.rev.H.bitacoraAbierta), capturaCerrada: !!(S.rev.H && S.rev.H.h.id === h.id && S.rev.H.capturaCerrada)
    };
    pintarRevHoja();
  }

  function categoria(l, H) {
    if (l.modalidad) return l.modalidad;
    const c = H.conceptos.get(l.concepto_id);
    if (c && c.tipo === 'descuento') return 'descuento';
    return l.usa_sueldo ? null : 'tarifa';
  }
  const importeDe = l => (['descartado', 'sin_importe', 'sin_sueldo'].includes(l.origen) && l.final == null) ? null : (l.final != null ? Number(l.final) : (l.sugerido != null ? Number(l.sugerido) : null));
  function sumarPorCategoria(lineas, H) {
    const t = {}; CATEGORIAS.forEach(([k]) => { t[k] = 0; });
    lineas.forEach(l => { const k = categoria(l, H), v = importeDe(l); if (k && v != null) t[k] += v; });
    return t;
  }
  const fmtN = n => String(Math.round(Number(n) * 100) / 100);
  function valorHoraHtml(l) {
    const d = l.detalle || {};
    if (d.valor_hora == null) return (d.horas_dobles != null || d.regla === 'horas_sueldo') && l.usa_sueldo && l.origen !== 'sin_sueldo' ? '<span class="inc-nota">Varía por fecha</span>' : '—';
    const o = d.origen_valor === 'tarifa' ? 'tarifa' : d.origen_valor === 'manual' ? 'sueldo manual' : 'sueldo' + (d.clasificacion ? ' de ' + d.clasificacion : '') + (d.jornada_horas ? ' ÷ ' + fmtN(d.jornada_horas) + ' h' : '');
    return `${esc(dinero(d.valor_hora))}<br><small class="inc-nota">${esc(o)}</small>`;
  }
  function calculoTxt(l) {
    const d = l.detalle || {}, vh = d.valor_hora != null ? dinero(d.valor_hora) : 'valor por hora';
    if (d.horas_dobles != null) {
      const p = [];
      if (Number(d.horas_dobles)) p.push(`${fmtN(d.horas_dobles)} h × ${vh} × ${fmtN(d.factor_doble)}`);
      if (Number(d.horas_triples)) p.push(`${fmtN(d.horas_triples)} h × ${vh} × ${fmtN(d.factor_triple)}`);
      return p.join(' + ') || '—';
    }
    if (d.regla === 'horas_sueldo') return `${fmtN(l.cantidad)} h × ${vh}` + (d.factor != null && Number(d.factor) !== 1 ? ' × ' + fmtN(d.factor) : '');
    if (d.tarifa != null) return `${fmtN(l.cantidad)} × ${dinero(d.tarifa)}`;
    if (d.regla === 'prima_dominical') return `${fmtN(l.cantidad)} × ${d.sueldo_diario != null ? dinero(d.sueldo_diario) : 'sueldo diario'} × ${fmtN(d.pct)} %`;
    if (d.regla === 'porcentaje_sueldo') return `${fmtN(l.cantidad)} × ${d.sueldo_diario != null ? dinero(d.sueldo_diario) : 'sueldo diario'}` + (d.factor != null && Number(d.factor) !== 1 ? ' × ' + fmtN(d.factor) : '');
    if (d.regla === 'descuento_operativo') return 'Importe capturado';
    return '—';
  }
  const etiquetaOpcion = o => `${o.clasificacion || 'Esquema'} · ${MODALIDAD[o.modalidad] || o.modalidad}${o.registro_patronal ? ' · RP ' + o.registro_patronal : ''}`;
  function nombreEsquema(id, H) {
    if (!id) return 'por asignar';
    const rp = H.rps.get(id), cl = rp ? H.cls.get(rp.clasificacion_id) : null;
    return cl ? cl.nombre : 'esquema';
  }
  function etiquetaEsquema(l, H) {
    const rel = H.rels.get(l.relacion_laboral_id);
    const pat = rel && rel.registro_patronal_id ? H.pats.get(rel.registro_patronal_id) : null;
    const relTxt = rel ? (pat ? 'RP ' + pat.registro_patronal : 'sin registro patronal') : '';
    const opciones = H.h.estado === 'enviada' ? (H.opciones[l.id] || []) : [];
    const selector = opciones.length ? `<br><select class="inc-esq" data-esq="${esc(l.id)}" aria-label="Esquema de pago"><option value="">Elige el esquema…</option>${opciones.map(o => `<option value="${esc(o.registro_pago_id)}" ${o.registro_pago_id === l.registro_pago_id ? 'selected' : ''}>${esc(etiquetaOpcion(o))}</option>`).join('')}</select><button type="button" class="inc-sec" data-asignar="${esc(l.id)}">${l.registro_pago_id ? 'Cambiar' : 'Asignar'}</button>` : '';
    if (l.origen === 'por_asignar') {
      return `<b>Esquema por asignar</b><span class="inc-motivo">${esc((l.detalle && l.detalle.motivo) || 'Nómina elige el esquema de pago.')}</span>${selector || (H.h.estado === 'enviada' ? '<span class="inc-motivo">Registra un esquema de pago vigente en la ficha de la persona.</span>' : '')}`;
    }
    if (l.registro_pago_id) {
      const rp = H.rps.get(l.registro_pago_id), cl = rp ? H.cls.get(rp.clasificacion_id) : null;
      const asig = l.detalle && l.detalle.asignacion === 'manual' ? 'asignado por Nómina' : l.detalle && l.detalle.asignacion === 'preferido' ? 'esquema preferido' : l.detalle && l.detalle.asignacion === 'unico' ? 'único esquema vigente' : '';
      return `<b>${esc(cl ? cl.nombre : 'Esquema')}</b>${relTxt || asig ? `<br><small class="inc-nota">${esc([relTxt, asig].filter(Boolean).join(' · '))}</small>` : ''}${selector}`;
    }
    if (l.modalidad === 'manual') return `Sueldo manual${relTxt ? `<br><small class="inc-nota">${esc(relTxt)}</small>` : ''}`;
    if (l.origen === 'sin_sueldo') return `<b>Sin esquema enlazado</b>${relTxt ? `<br><small class="inc-nota">${esc(relTxt)}</small>` : ''}`;
    return `No depende del sueldo${relTxt ? `<br><small class="inc-nota">${esc(relTxt)}</small>` : ''}`;
  }
  function badgeModalidad(l, H) {
    const k = categoria(l, H);
    if (k === 'bruto' || k === 'neto' || k === 'manual') return `<span class="inc-mod ${k}">${esc(MODALIDAD[k])}</span>`;
    if (k === 'tarifa') return '<span class="inc-mod tarifa">Tarifa</span>';
    if (k === 'descuento') return '<span class="inc-mod tarifa">Descuento</span>';
    return '—';
  }
  const resumenTotales = (t, id) => `<div class="inc-subtot" ${id ? `id="${id}"` : ''}>${CATEGORIAS.filter(([k]) => t[k]).map(([k, n]) => `<span data-cat="${k}">${esc(n)}: ${esc(dinero(t[k]))}</span>`).join('') || '<span>Sin importes</span>'}</div>`;

  function pintarRevHoja() {
    const H = S.rev.H, h = H.h, cont = $('inc-vista');
    const editable = h.estado === 'enviada';
    const yo = S.usuarioId;
    const firmas = H.eventos.filter(e => e.version_id === H.version.id && (e.tipo === 'firma_nomina' || e.tipo === 'firma_rh'));
    const firma = t => firmas.find(e => e.tipo === t);
    const envio = H.eventos.find(e => e.version_id === H.version.id && (e.tipo === 'envio' || e.tipo === 'complemento'));
    const devs = H.eventos.filter(e => e.tipo === 'devolucion');
    const puedeFirmar = (area, campo) => ['enviada', 'procesada'].includes(h.estado) && !firma('firma_' + area) && H.prm[campo] === yo;
    const bloqueFirma = (area, campo, nombre) => {
      const f = firma('firma_' + area);
      if (f) return `<span class="inc-chip ok">✓ ${nombre}: ${esc(f.nombre || '')} · ${esc(fechaHora(f.creado_en))}</span>`;
      if (puedeFirmar(area, campo)) return `<button type="button" class="inc-sec" data-firmar="${area}">Firmar como ${nombre}</button>`;
      return `<span class="inc-chip">${nombre}: sin firma${H.prm[campo] ? '' : ' (sin responsable designado)'}</span>`;
    };
    // --- captura (de la versión enviada; solo lectura) ---
    const dias = rango(H.periodo.inicio, H.periodo.fin);
    const conceptos = [...H.conceptos.values()].filter(c => (H.datos.cantidades || []).some(q => q.concepto_id === c.id));
    const celdas = new Map((H.datos.celdas || []).map(c => [c.personal_id + '|' + c.fecha, c]));
    const totCant = new Map(); (H.datos.cantidades || []).forEach(q => { const k = q.personal_id + '|' + q.concepto_id; totCant.set(k, (totCant.get(k) || 0) + num(q.cantidad)); });
    const obs = new Map((H.datos.observaciones || []).map(o => [o.personal_id, o.texto]));
    const idsCaptura = [...new Set([...(H.datos.celdas || []).map(c => c.personal_id), ...(H.datos.cantidades || []).map(q => q.personal_id), ...obs.keys()])];
    const nombreP = id => { const p = H.personas.get(id); return p ? p.nombre_completo : id; };
    idsCaptura.sort((a, b) => nombreP(a).localeCompare(nombreP(b), 'es'));
    const captura = idsCaptura.length ? `<div class="inc-tabla-wrap"><table class="inc-tabla" id="inc-r-captura"><thead><tr><th class="inc-col-persona">Persona</th>${dias.map(f => `<th>${esc(dia(f))}</th>`).join('')}${conceptos.map(c => `<th title="${esc(c.nombre)}">${esc(c.abreviatura)}</th>`).join('')}<th>Observación</th></tr></thead><tbody>${idsCaptura.map(pid => `<tr>
        <td class="inc-col-persona"><b>${esc(nombreP(pid))}</b></td>
        ${dias.map(f => { const c = celdas.get(pid + '|' + f), v = c && c.codigo, vac = c && c.origen === 'vacaciones'; return `<td class="${v ? 'inc-cod-' + esc(v) : ''}" title="${esc(vac ? 'De vacaciones autorizadas' : v ? NOMBRE_CODIGO[v] || v : 'Asistió')}">${esc(vac ? 'V·' : v || '·')}</td>`; }).join('')}
        ${conceptos.map(c => { const t = totCant.get(pid + '|' + c.id); return `<td class="inc-total">${t ? esc(String(Math.round(t * 100) / 100)) : ''}</td>`; }).join('')}
        <td style="text-align:left">${esc(obs.get(pid) || '')}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="hint">La hoja se envió sin incidencias: todos asistieron normalmente.</p>';
    // --- importes ---
    const visibles = H.lineas.filter(l => H.verDescartadas || l.origen !== 'descartado');
    const nDesc = H.lineas.filter(l => l.origen === 'descartado').length;
    const nPend = H.lineas.filter(l => l.origen === 'pendiente' && l.sugerido != null).length;
    const nSin = H.lineas.filter(l => l.origen === 'sin_sueldo').length;
    const nAsig = H.lineas.filter(l => l.origen === 'por_asignar').length;
    const totHoja = sumarPorCategoria(H.lineas.filter(l => l.origen !== 'descartado'), H);
    const porPersona = new Map(); visibles.forEach(l => { if (!porPersona.has(l.personal_id)) porPersona.set(l.personal_id, []); porPersona.get(l.personal_id).push(l); });
    const idsImp = [...porPersona.keys()].sort((a, b) => nombreP(a).localeCompare(nombreP(b), 'es'));
    const ordenCat = { bruto: 1, neto: 2, manual: 3, tarifa: 4, descuento: 5 };
    const filaLinea = l => {
      const c = H.conceptos.get(l.concepto_id) || {};
      const decide = editable && !['descartado', 'sin_importe', 'por_asignar'].includes(l.origen);
      const motivo = l.origen === 'sin_sueldo' ? `<span class="inc-motivo">${esc((l.detalle && l.detalle.motivo) || 'Sin sueldo para calcular este importe.')}</span>` : '';
      const nAj = H.ajustes.filter(a => a.importe_id === l.id && a.tipo === 'importe').length;
      const calc = calculoTxt(l);
      return `<tr data-linea="${esc(l.id)}" data-origen="${esc(l.origen)}" data-cat="${esc(categoria(l, H) || '')}" class="${l.origen === 'sin_sueldo' ? 'inc-sin-sueldo' : ''} ${l.origen === 'descartado' ? 'inc-descartada' : ''} ${l.origen === 'por_asignar' ? 'inc-por-asignar' : ''}">
        <td class="inc-imp-concepto"><b>${esc(c.abreviatura || '')}</b> <span class="inc-nota">${esc(c.nombre || '')}</span>${calc && calc !== '—' ? `<small class="inc-calc-l" data-calculo>${esc(calc)}</small>` : '<small class="inc-calc-l" data-calculo hidden>—</small>'}</td>
        <td>${badgeModalidad(l, H)} ${etiquetaEsquema(l, H)}</td>
        <td class="n">${esc(String(Number(l.cantidad)))} <small class="inc-nota">${esc(c.unidad || '')}</small></td>
        <td class="n" data-valor-hora>${valorHoraHtml(l)}</td>
        <td class="n">${l.sugerido != null ? esc(dinero(l.sugerido)) : '—'}</td>
        <td class="n">${decide ? `<input type="number" min="0" step="0.01" class="inc-final" data-final="${esc(l.id)}" value="${l.final != null ? esc(Number(l.final)) : ''}" placeholder="${l.sugerido != null ? esc(Number(l.sugerido)) : 'Importe'}" aria-label="Importe final"><br><input type="text" maxlength="200" class="inc-motivo-aj" data-motivo="${esc(l.id)}" placeholder="Motivo si cambias el importe" aria-label="Motivo del ajuste">` : (l.final != null ? esc(dinero(l.final)) : '—')}</td>
        <td><span class="inc-dec ${esc(l.origen)}">${esc(DECISION[l.origen] || l.origen)}</span>${l.origen === 'modificado' ? '<span class="inc-dec-nota">Motivo en la bitácora</span>' : ''}${nAj ? `<span class="inc-nota" style="display:block">${plural(nAj, 'ajuste')}</span>` : ''}${motivo}</td>
        <td>${decide ? `${l.origen === 'pendiente' && l.sugerido != null ? `<button type="button" class="inc-sec" data-aceptar="${esc(l.id)}">Aceptar</button>` : ''}<button type="button" class="inc-sec" data-guardar="${esc(l.id)}">Guardar</button>` : ''}</td></tr>`;
    };
    // Dentro de cada persona: primero lo que bloquea (sin sueldo, por asignar, por decidir) y después lo decidido.
    const rangoBloqueo = l => ['sin_sueldo', 'por_asignar'].includes(l.origen) ? 0 : l.origen === 'pendiente' ? 1 : 2;
    const insigniasPersona = ls => {
      const n = o => ls.filter(l => l.origen === o).length, b = [];
      if (n('sin_sueldo')) b.push(`<span class="inc-dec sin_sueldo">${plural(n('sin_sueldo'), 'sin sueldo', 'sin sueldo')}</span>`);
      if (n('por_asignar')) b.push(`<span class="inc-dec por_asignar">${n('por_asignar')} por asignar</span>`);
      if (n('pendiente')) b.push(`<span class="inc-dec pendiente">${n('pendiente')} por decidir</span>`);
      return b.length ? `<span class="inc-pers-badges">${b.join('')}</span>` : '';
    };
    const tablaImportes = idsImp.length ? `<div class="inc-tabla-wrap" style="max-height:none"><table class="inc-lista inc-imp" id="inc-r-importes"><thead><tr><th>Concepto</th><th>Esquema de pago</th><th class="n">Cantidad</th><th class="n">Valor por hora</th><th class="n">Sugerido</th><th class="n">Final</th><th>Estado</th><th>Acción</th></tr></thead><tbody>${idsImp.map(pid => {
      const ls = porPersona.get(pid).slice().sort((a, b) => rangoBloqueo(a) - rangoBloqueo(b) || (String((H.conceptos.get(a.concepto_id) || {}).orden || 0) + (ordenCat[categoria(a, H)] || 9)).localeCompare(String((H.conceptos.get(b.concepto_id) || {}).orden || 0) + (ordenCat[categoria(b, H)] || 9)));
      const sinS = ls.some(l => l.origen === 'sin_sueldo');
      const man = H.manuales.get(pid);
      return `<tr class="inc-persona" data-persona="${esc(pid)}"><td colspan="8">${esc(nombreP(pid))}${insigniasPersona(ls)} ${resumenTotales(sumarPorCategoria(ls.filter(l => l.origen !== 'descartado'), H))}
          ${editable && (sinS || man != null) ? `<div style="margin-top:6px;font-weight:400">${sinS ? '<span class="inc-motivo" style="display:inline">Sin sueldo en esta empresa: </span>' : ''}<input type="number" min="0.01" step="0.01" class="inc-manual" data-manual="${esc(pid)}" value="${man != null ? esc(Number(man)) : ''}" placeholder="Sueldo diario" aria-label="Sueldo diario manual de ${esc(nombreP(pid))}"><button type="button" class="inc-sec" data-manual-btn="${esc(pid)}">${man != null ? 'Actualizar sueldo manual' : 'Usar sueldo diario manual'}</button></div>` : (man != null ? `<div class="inc-nota" style="font-weight:400">Sueldo diario manual del periodo: ${esc(dinero(man))}</div>` : '')}
        </td></tr>${ls.map(filaLinea).join('')}`;
    }).join('')}</tbody></table></div>` : '<p class="hint">Esta versión no generó importes.</p>';

    const otrasHojas = H.comps.length > 1 ? `<div class="inc-chips">${H.comps.map((x, i) => `<button type="button" class="inc-sec" data-rev-hoja="${esc(x.id)}" ${x.id === h.id ? 'disabled' : ''}>${x.tipo === 'normal' ? 'Hoja' : 'Complemento ' + i} · ${esc(ESTADO_TAB[x.estado] || x.estado)}</button>`).join('')}</div>` : '';
    cont.innerHTML = `<div class="card">
      <button type="button" class="inc-volver" id="inc-r-volver">← Periodo ${esc(fechaLarga(H.periodo.inicio))} – ${esc(fechaLarga(H.periodo.fin))}</button>
      <div class="inc-cab"><div><h2>${esc(H.coord ? H.coord.nombre_completo : 'Coordinador')}${h.tipo === 'complemento' ? ' · complemento' : ''}</h2>
        <p class="hint">${esc(nombreEmpresa(H.periodo.empresa_id))} · versión ${H.version.numero}${envio ? ' enviada el ' + esc(fechaHora(envio.creado_en)) + (envio.nombre ? ' por ' + esc(envio.nombre) : '') : ''}</p></div>
        <div><span class="inc-estado ${esc(h.estado)}" id="inc-r-estado" data-hoja="${esc(h.id)}" data-version="${esc(H.version.numero)}">${esc(ESTADO_TAB[h.estado] || h.estado)}</span></div></div>
      ${otrasHojas}
      <div class="inc-chips" id="inc-r-firmas">${bloqueFirma('rh', 'responsable_rh_user', 'RH')}${firma('firma_nomina') ? `<span class="inc-chip" data-firma-hoja-antigua>Firma anterior de Nómina por hoja: ${esc(firma('firma_nomina').nombre || '')} · ${esc(fechaHora(firma('firma_nomina').creado_en))} (ya no autoriza el periodo)</span>` : ''}<span class="inc-nota">Nómina firma el periodo completo en la pestaña «Concentrado» del periodo.</span></div>
      ${H.datos.observacion_general ? `<div class="inc-panel"><b>Observación del coordinador</b><p style="margin:4px 0 0">${esc(H.datos.observacion_general)}</p></div>` : ''}
      ${h.estado === 'devuelta' && devs[0] ? `<div class="inc-msg err" style="display:block">Devuelta por ${esc(devs[0].nombre || '')}: ${esc(devs[0].motivo || '')}. El coordinador la corrige y la reenvía.</div>` : ''}
      ${h.estado === 'procesada' ? '<div class="inc-msg info" style="display:block">El periodo ya se procesó: esta hoja es de solo lectura. Las correcciones llegan como complemento.</div>' : ''}
      <div class="inc-msg" id="inc-r-msg"></div>

      <h3 style="margin:18px 0 6px">Importes</h3>
      <p class="inc-nota">Agrupados por persona; en cada una, primero lo que falta decidir. Una línea por esquema de pago: bruto y neto se muestran por separado y nunca se suman entre sí. Base de la empresa al enviar: ${esc(((H.datos.parametros || {}).base_calculo) || '—')}.</p>
      <div class="inc-chips" id="inc-r-totales">${CATEGORIAS.filter(([k]) => k === 'bruto' || k === 'neto' || totHoja[k]).map(([k, n]) =>`<span class="inc-chip" data-total="${k}">${esc(n)}: ${esc(dinero(totHoja[k]))}</span>`).join('')}
        ${nSin ? `<span class="inc-chip alerta" id="inc-r-sinsueldo">${plural(nSin, 'línea')} sin sueldo</span>` : ''}
        ${nAsig ? `<span class="inc-chip alerta" id="inc-r-porasignar">${plural(nAsig, 'línea')} con esquema por asignar</span>` : ''}
        ${nPend ? `<span class="inc-chip">${plural(nPend, 'importe')} por decidir</span>` : ''}</div>
      <div class="inc-acciones">
        ${editable && nPend ? `<button type="button" class="primary" id="inc-r-aceptar-todos">Aceptar los ${nPend} sugeridos pendientes</button>` : ''}
        ${nDesc ? `<button type="button" class="inc-sec" id="inc-r-descartadas">${H.verDescartadas ? 'Ocultar' : 'Mostrar'} ${plural(nDesc, 'línea descartada', 'líneas descartadas')}</button>` : ''}
      </div>
      ${tablaImportes}

      <details class="inc-plegable" id="inc-r-captura-sec"${H.capturaCerrada ? '' : ' open'}><summary>Captura enviada <span>Solo lectura: versión ${H.version.numero} tal como la envió el coordinador</span></summary>
      ${captura}</details>
      ${H.ajustes.length ? `<details class="inc-plegable" id="inc-r-ajustes-sec"${H.bitacoraAbierta ? ' open' : ''}><summary>Bitácora de ajustes <span>${plural(H.ajustes.length, 'cambio')} · no se editan ni se borran</span></summary>
      <p class="inc-nota">Cada cambio de importe o de esquema queda registrado y no se puede editar ni borrar. El sugerido original se conserva.</p>
      <div class="inc-tabla-wrap" style="max-height:none"><table class="inc-lista inc-imp" id="inc-r-ajustes"><thead><tr><th>Fecha</th><th>Persona</th><th>Concepto</th><th>Cambio</th><th>Motivo</th><th>Quién</th></tr></thead><tbody>${H.ajustes.slice().reverse().map(a => {
        const l = H.lineas.find(x => x.id === a.importe_id) || {}, c = H.conceptos.get(l.concepto_id) || {};
        const cambio = a.tipo === 'importe' ? `${dinero(a.anterior)} → ${dinero(a.nuevo)}` : `Esquema: ${nombreEsquema(a.esquema_anterior, H)} → ${nombreEsquema(a.esquema_nuevo, H)}`;
        return `<tr data-ajuste="${esc(a.tipo)}"><td>${esc(fechaHora(a.creado_en))}</td><td>${esc(nombreP(l.personal_id))}</td><td>${esc(c.abreviatura || '')}</td><td>${esc(cambio)}</td><td>${esc(a.motivo || '—')}</td><td>${esc(a.nombre || '')}</td></tr>`;
      }).join('')}</tbody></table></div></details>` : ''}

      ${editable ? `<div class="inc-peligro-zona" id="inc-r-devolver-panel"><small>Devolver al coordinador</small>
        ${H.devolviendo ? `<div class="inc-fila"><div><label for="inc-r-area">Quién devuelve</label><select id="inc-r-area"><option value="nomina">Nómina</option><option value="rh">RH</option></select></div></div>
          <label for="inc-r-motivo" class="inc-nota">Motivo (lo verá el coordinador)</label><textarea id="inc-r-motivo" placeholder="Qué debe corregir"></textarea>
          <div class="inc-acciones"><button type="button" class="inc-peligro" id="inc-r-devolver-ok">Devolver hoja</button><button type="button" class="inc-sec" id="inc-r-devolver-no">Cancelar</button></div>`
          : '<button type="button" class="inc-peligro" id="inc-r-devolver">Devolver al coordinador</button> <span class="inc-nota">La versión enviada se conserva; el coordinador corrige y al reenviar nace una versión nueva.</span>'}
      </div>` : ''}
    </div>`;

    $('inc-r-volver').addEventListener('click', () => { S.rev = { periodoId: H.periodo.id }; vistaRevision(); });
    // Los plegables conservan su estado entre repintados de la misma hoja.
    if ($('inc-r-ajustes-sec')) $('inc-r-ajustes-sec').addEventListener('toggle', e => { H.bitacoraAbierta = e.target.open; });
    if ($('inc-r-captura-sec')) $('inc-r-captura-sec').addEventListener('toggle', e => { H.capturaCerrada = !e.target.open; });
    cont.querySelectorAll('[data-rev-hoja]').forEach(b => b.addEventListener('click', () => { S.rev = { periodoId: H.periodo.id, hojaId: b.dataset.revHoja }; vistaRevision(); }));
    const accion = async (fn, okTxt) => {
      const { data, error } = await fn();
      if (error) { msg('inc-r-msg', 'err', limpiarError(error)); return false; }
      await revHoja(); msg('inc-r-msg', 'ok', typeof okTxt === 'function' ? okTxt(data) : okTxt); return true;
    };
    cont.querySelectorAll('[data-aceptar]').forEach(b => b.addEventListener('click', () => { b.disabled = true; accion(() => sb.rpc('inc_decidir_importe', { p_importe: b.dataset.aceptar, p_final: null }), 'Importe aceptado.'); }));
    cont.querySelectorAll('[data-guardar]').forEach(b => b.addEventListener('click', () => {
      const inp = cont.querySelector(`[data-final="${b.dataset.guardar}"]`);
      const v = inp && inp.value.trim();
      if (!v) return msg('inc-r-msg', 'err', 'Escribe el importe final o usa «Aceptar».');
      const l = H.lineas.find(x => x.id === b.dataset.guardar) || {};
      const mot = (cont.querySelector(`[data-motivo="${b.dataset.guardar}"]`) || {}).value || '';
      const cambia = l.sugerido == null || num(v) !== Number(l.sugerido) || l.origen === 'modificado';
      if (cambia && !mot.trim() && !(l.final != null && num(v) === Number(l.final))) return msg('inc-r-msg', 'err', 'Escribe el motivo del ajuste: queda en la bitácora.');
      b.disabled = true; accion(() => sb.rpc('inc_decidir_importe', { p_importe: b.dataset.guardar, p_final: num(v), p_motivo: mot.trim() || null }), 'Importe guardado.');
    }));
    cont.querySelectorAll('[data-manual-btn]').forEach(b => b.addEventListener('click', () => {
      const inp = cont.querySelector(`[data-manual="${b.dataset.manualBtn}"]`), v = num(inp && inp.value);
      if (!(v > 0)) return msg('inc-r-msg', 'err', 'Escribe un sueldo diario mayor a cero.');
      b.disabled = true; accion(() => sb.rpc('inc_capturar_sueldo_manual', { p_periodo: H.periodo.id, p_personal: b.dataset.manualBtn, p_sueldo: v }), 'Sueldo diario guardado y importes recalculados. Lo que ya modificaste no cambió.');
    }));
    cont.querySelectorAll('[data-asignar]').forEach(b => b.addEventListener('click', () => {
      const sel = cont.querySelector(`[data-esq="${b.dataset.asignar}"]`);
      if (!sel || !sel.value) return msg('inc-r-msg', 'err', 'Elige el esquema de pago de la línea.');
      b.disabled = true; accion(() => sb.rpc('inc_asignar_esquema', { p_importe: b.dataset.asignar, p_registro_pago: sel.value }), 'Esquema asignado. Ahora acepta o modifica el importe.');
    }));
    if ($('inc-r-aceptar-todos')) $('inc-r-aceptar-todos').addEventListener('click', () => { $('inc-r-aceptar-todos').disabled = true; accion(() => sb.rpc('inc_aceptar_sugeridos', { p_version: H.version.id }), n => `${plural(n || 0, 'importe aceptado', 'importes aceptados')}.`); });
    if ($('inc-r-descartadas')) $('inc-r-descartadas').addEventListener('click', () => { H.verDescartadas = !H.verDescartadas; pintarRevHoja(); });
    cont.querySelectorAll('[data-firmar]').forEach(b => b.addEventListener('click', () => { b.disabled = true; accion(() => sb.rpc('inc_firmar_hoja', { p_hoja: h.id, p_area: b.dataset.firmar }), 'Firma registrada sobre la versión ' + H.version.numero + '.'); }));
    if ($('inc-r-devolver')) $('inc-r-devolver').addEventListener('click', () => { H.devolviendo = true; pintarRevHoja(); });
    if ($('inc-r-devolver-no')) $('inc-r-devolver-no').addEventListener('click', () => { H.devolviendo = false; pintarRevHoja(); });
    if ($('inc-r-devolver-ok')) $('inc-r-devolver-ok').addEventListener('click', () => {
      const motivo = $('inc-r-motivo').value.trim();
      if (!motivo) return msg('inc-r-msg', 'err', 'Escribe el motivo de la devolución.');
      $('inc-r-devolver-ok').disabled = true;
      accion(() => sb.rpc('inc_devolver_hoja', { p_hoja: h.id, p_motivo: motivo, p_area: $('inc-r-area').value }), 'Hoja devuelta al coordinador.');
    });
  }

  // ---------- B6 · aviso persistente en el botón «Incidencias» ----------
  // Número de envíos nuevos y en revisión (inc_envios_pendientes). Se actualiza al entrar a la app, al abrir
  // Incidencias, al volver a la pestaña del navegador y cada 2 minutos mientras está visible. Sin realtime.
  async function actualizarAviso() {
    if (!['administrador', 'nomina'].includes(typeof rolActual !== 'undefined' ? rolActual : null) || !document.body.classList.contains('ola1-activa')) return;
    const { data, error } = await sb.rpc('inc_envios_pendientes');
    if (error) return;   // sin B6 en la base: no hay aviso
    S.pendientes = Number((data && data.total) || 0);
    document.querySelectorAll('nav.tabs button[data-tab="incidencias"]').forEach(b => {
      let a = b.querySelector('.inc-aviso');
      if (!a) { a = document.createElement('span'); a.className = 'inc-aviso'; b.appendChild(a); }
      a.textContent = S.pendientes > 99 ? '99+' : String(S.pendientes); a.hidden = !S.pendientes;
      a.title = S.pendientes ? `${plural(S.pendientes, 'envío espera', 'envíos esperan')} a Nómina` : '';
      a.setAttribute('aria-label', a.title);
    });
    const c = document.querySelector('#panel-incidencias [data-e-cuenta]');
    if (c) { if (S.pendientes) c.textContent = S.pendientes; else c.remove(); }
  }
  (function vigilarAviso() {
    let intentos = 0;
    const esperar = setInterval(() => {   // el rol se conoce después de iniciar sesión
      if (typeof rolActual !== 'undefined' && rolActual) { clearInterval(esperar); actualizarAviso(); }
      else if (++intentos > 120) clearInterval(esperar);
    }, 1000);
    setInterval(() => { if (document.visibilityState === 'visible') actualizarAviso(); }, 120000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') actualizarAviso(); });
  })();

  // ---------- conexión con el menú ----------
  const btn = document.querySelector('nav.tabs button[data-tab="incidencias"]');
  if (btn) btn.addEventListener('click', () => { if (typeof pestanaPermitida !== 'function' || pestanaPermitida('incidencias')) abrir(); });
  window.beehumanIncidencias = { abrir, actualizarAviso };
})();
