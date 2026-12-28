// BeeHuman · Ejercicio · Ajustes a la importación de personal (26-dic): NSS/CP con ceros, proyecto tolerante, salario diario → SDI de ley, fecha de ingreso pendiente en carga inicial.
// Uso: NODE_PATH=<node_modules con jsdom> node prueba_importacion_personal_ajustes.js  (datos ficticios)
const {JSDOM}=require('jsdom'); const fs=require('fs'); const s=fs.readFileSync(''+require('path').join(__dirname,'../../../app/index.html')+'','utf8');
const cut=(a,b)=>{const i=s.indexOf(a); const j=s.indexOf(b,i+1); if(i<0||j<0) throw a; return s.slice(i,j);};
let code='';
code+=cut('function personaEnBaja(p)','\n',)+'\n';
code+=cut('function normalizarBusqueda(t){','\nfunction ')+'\n';
code+=cut('function fechaLocalHoy(){','\nfunction ')+'\n';
code+=cut('function normalizarExterior(valor){','function validarCPFiscal(valorCrudo){'); code+=cut('function validarCPFiscal(valorCrudo){','\n}\n')+'\n}\n';
code+=cut('const IMP_MAX_FILAS','function impLeerCSV(texto){');
code+=cut('function impFecha(valor){','async function impRpc(');
const dom=new JSDOM('<body><input type="radio" name="imp-tipo-carga" value="carga_inicial" checked><input type="radio" name="imp-tipo-carga" value="altas_nuevas"><div id="imp-toast"></div></body>',{runScripts:'outside-only'}); const w=dom.window;
w.crypto.randomUUID=()=>Math.random().toString(36).slice(2);
w.eval(`var personal=[]; var empresas=[{id:'G',nombre:'GEMSA'}]; var proyectos=['01. OPERACIÓN','02. EVENTOS ESPECIALES','05. SOLDADORES','10. OPERADORES NUBA'].map((n,i)=>({id:'p'+i,nombre:n,clave:null}));
var catalogosData={puestos:[],areas:[],departamentos:[],localidades:[],centros_costo:[]}; var registrosPatronales=[{id:'rp',empresa_id:'G',registro_patronal:'Y6663490107',activo:true}]; var clasificaciones=[]; var periodicidades=[];
`+code+`; impNodos=[{id:'n12',clave:'1.2',nombre:'CDMX',proyecto_id:'p0'},{id:'n51',clave:'5.1',nombre:'SOLDADORES',proyecto_id:'p2'},{id:'n105',clave:'10.1',nombre:'GRUA',proyecto_id:'p3'}]; window.impValidar=impValidar; window.impFactorIntegracion=impFactorIntegracion;`);
const H=['Nombres','Primer apellido','Empresa','Proyecto','Nivel de estructura','NSS','CP fiscal','Registro patronal','Fecha de ingreso','Salario diario','SDI','Tipo de trabajador','Tipo de salario','Jornada IMSS'];
const filas=[H,
 ['ANA','UNO','GEMSA','operacion','1.2','1234567890','9750','Y6663490107','','400','','1','0','0'],  // sin ingreso, NSS 10 dígitos
 ['BETO','DOS','GEMSA','1','01.2 CDMX','12345678901','09750','Y6663490107','01/01/2020','400','','1','0','0'], // SD → SDI
 ['CARLA','TRES','GEMSA','Eventos','','','','','','','','','',''],
 ['DAN','CUATRO','GEMSA','','GRUA','','','','','','','','',''],
 ['EVA','CINCO','GEMSA','0','9.9','','','','','','','','','']];
const r=w.impValidar(filas);
r.filas.forEach(f=>console.log('fila',f.linea,'| err:',f.errores.map(e=>e.msg).join(' / ')||'—','| adv:',f.advertencias.join(' / ').slice(0,300)));
console.log('NSS fila2:', r.filas[0].payload.persona.nss, 'CP:', r.filas[0].payload.persona.cp_fiscal, '| proyecto fila2:', r.filas[0].payload.persona.proyecto_id, '| SDI fila3:', r.filas[1].payload.relacion && r.filas[1].payload.relacion.sdi);
console.log('niveles:', r.filas.map(f=>f.nodoId).join(','), '| DAN toma proyecto del nivel:', r.filas[3].payload.persona.proyecto_id==='p3');
console.log('factor 0 años', JSON.stringify(w.impFactorIntegracion(null)), '6 años', JSON.stringify(w.impFactorIntegracion('2020-01-01')));
w.document.querySelector('[value="altas_nuevas"]').checked=true; const r2=w.impValidar(filas); console.log('altas nuevas sin ingreso → error:', r2.filas[0].errores.some(e=>/Altas nuevas/.test(e.msg)));
