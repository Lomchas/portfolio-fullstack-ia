// Demonstration guide only: values are reproducible synthetic test fixtures,
// not telemetry from the browser or the enterprise pilot.
const github="https://github.com/Lomchas/portfolio-fullstack-ia";
const repo=github+"/blob/main/";
const suite="frontend_projects/01-crm-ventas-ia/";
export const modules=[
 {id:"crm",name:"CRM",href:"/",role:"Ventas y cotizaciones"},
 {id:"campo",name:"Campo",href:"/lab/campo/index.html",role:"Inspección local"},
 {id:"conteo",name:"Conteo",href:"/lab/conteo/index.html",role:"Inventario físico"},
 {id:"norte",name:"Norte",href:"/lab/norte/index.html",role:"Inventario multisede"},
 {id:"abasto",name:"Abasto",href:"/lab/abasto/index.html",role:"Reposición"},
 {id:"guardia",name:"Guardia",href:"/lab/guardia/index.html",role:"Entrega de turno"},
 {id:"reconix",name:"Reconix",href:"/lab/reconix/index.html",role:"Revisión de cobros y Caja"},
 {id:"orbita",name:"Órbita",href:"/lab/orbita/index.html",role:"Planeación"},
 {id:"ruta",name:"Ruta",href:"/lab/ruta/index.html",role:"Despacho"},
];
export const moduleById=id=>modules.find(m=>m.id===id);
const fixture=(version)=>({path:suite+"tests/"+version+"-vertical.test.mjs",url:repo+suite+"tests/"+version+"-vertical.test.mjs",command:"node --test "+suite+"tests/"+version+"-vertical.test.mjs"});
export const resources={
 repository:github,
 cases:repo+"docs/CASOS.md",
 validation:repo+"docs/VALIDACION_LOCAL.md",
 pilot:repo+"enterprise_platform/README.md",
 portfolio:"https://portfolio-daniellosada.vercel.app/web-portfolio",
};
export const figures={
 inventory:{received:30,defective:3,counted:27,need:3,pack:2,budget:200,unitPrice:100,proposed:2,remaining:1,fullBudget:400,fullProposed:4,fullRemaining:0},
 collections:{commercial:1190000,reviewed:357000,pending:833000,obligations:4,auto:1,manual:1},
 dispatch:{units:7,stops:3,capacity:5,tripUnits:[5,2],tripKm:[30,16],waitMinutes:[0,12,13],returnTimes:["09:57","12:29"]},
};
const cop=n=>"$"+new Intl.NumberFormat("es-CO").format(n)+" COP";
const int=n=>new Intl.NumberFormat("es-CO").format(n);
export const journeys=[
 {
  id:"recepcion",number:"01",theme:"mint",title:"De la recepción a la reposición",label:"Operaciones · inventario · calidad",
  description:"Un lote llega con 30 unidades de café. Tres tienen el sello roto: se separan, se confirma el conteo y se decide la reposición sin gastar de más.",
  evidence:fixture("v3"),
  metrics:[{value:"30 → 27",label:"Unidades disponibles tras conteo"},{value:"3",label:"Necesidad residual"},{value:"2 / 3",label:"Reposición propuesta con "+cop(200)}],
  setup:"Usa sede Bodega norte, SKU 77001, producto Café de origen; 30 unidades esperadas, 27 disponibles. Un hallazgo sobre tres unidades defectuosas es un caso, no tres incidencias.",
  steps:[
   {module:"campo",title:"Registrar y exportar un hallazgo",instruction:"Documenta una inspección ficticia del lote con 3 unidades separadas. Exporta incidencias abiertas JSON; conserva localmente el respaldo.",expected:"Un caso identificado por ID, categoría Calidad, prioridad y antigüedad. No sale foto, nombre, lote ni observación privada."},
   {module:"guardia",title:"Importar sin duplicar",instruction:"Previsualiza el JSON de Campo y confirma la importación. Repite el mismo archivo; vuelve a exportar con mayor antigüedad si deseas comprobar actualización.",expected:"Un caso nuevo, reimportación idéntica omitida. No duplica asignación; no cierra Campo automáticamente."},
   {module:"conteo",title:"Cerrar el corte físico",instruction:"Importa catálogo de la sede con 77001/Café de origen/30, cuenta 27, revisa y cierra. Exporta propuesta de ajuste JSON del corte cerrado.",expected:"Esperadas 30, contadas 27, diferencia −3. La propuesta no modifica inventario."},
   {module:"norte",title:"Aplicar sólo el ajuste revisado",instruction:"Prepara inventario de tres sedes, con 30 en Bodega norte y 0 en las otras dos; demanda 30/0/0. Importa ajuste, comprueba stock esperado y confirma explícitamente. Exporta necesidades residuales.",expected:"Stock 27, revisión incrementada, residual 3 con SKU y sede. Repetir el ajuste no lo aplica otra vez."},
   {module:"abasto",title:"Revisar el escenario de compra",instruction:"Usa un catálogo ficticio con SKU 77001, stock 27, tránsito 0, plazo 3, empaque 2, siete ventas diarias de 10, precio 100 COP. Importa el residual de Norte y revisa con presupuesto 200 COP.",expected:"Un empaque de 2, costo 200 COP, brecha 1. Si apruebas presupuesto de 400 COP, dos empaques (4 unidades) cubren el objetivo. No se realiza pedido."}
  ],
  limit:"Los archivos se transfieren voluntariamente; las apps no sincronizan inventarios reales. La reposición es propuesta, no compra, y los precios son ficticios. Usa un perfil de prueba y conserva respaldos.",
 },
 {
  id:"cobros",number:"02",theme:"amber",title:"De la venta al control de cobros",label:"Comercial · caja · conciliación",
  description:"Cuatro cotizaciones aprobadas en COP generan obligaciones distintas. Se revisan cruces, duplicados y montos parciales sin afirmar pagos reales.",
  evidence:fixture("v4"),
  metrics:[{value:cop(figures.collections.commercial),label:"Obligaciones comerciales demo"},{value:cop(figures.collections.reviewed),label:"Revisión confirmada, no pago"},{value:cop(figures.collections.pending),label:"Sin revisión confirmada"}],
  setup:"Usa cotización COP de ejemplo (119.000) y tres variantes ficticias de 238.000, 357.000 y 476.000 COP. El banco de prueba contiene un cruce único, dos candidatos idénticos del segundo, un parcial y un movimiento fuera de fecha.",
  steps:[
   {module:"crm",title:"Crear obligaciones desde cotizaciones aprobadas",instruction:"Confirma por separado cada obligación en COP; exporta el JSON de obligaciones. No conviertas USD ni uses contactos reales.",expected:"4 obligaciones, total 1.190.000 COP; sólo IDs, referencia interna, fecha, monto y moneda. Ninguna prueba de pago."},
   {module:"reconix",title:"Revisar antes de confirmar",instruction:"Carga banco sintético y previsualiza las obligaciones. Confirma el reemplazo del libro; elige un candidato del segundo cruce con motivo ficticio documentado. Rechaza el parcial como cruce exacto.",expected:"1 cruce automático y 1 manual justificado. El segundo candidato bancario queda ocupado; el parcial y el movimiento fuera de tolerancia quedan sin confirmar."},
   {module:"reconix",title:"Revisar el resumen Caja",instruction:"Exporta revisión JSON y consulta Caja dentro de Reconix. Comprueba totales frente a las obligaciones comerciales y exporta el resumen agregado.",expected:"1.190.000 COP = 357.000 revisión confirmada + 833.000 sin revisión confirmada. No hay doble asignación ni conversión de moneda."}
  ],
  limit:"No se consulta banco real, no se certifican pagos ni se escriben asientos en Siigo. Las cifras son obligaciones y clasificación de revisión, no saldo de efectivo.",
 },
 {
  id:"despacho",number:"03",theme:"blue",title:"Del pedido aprobado al despacho planificado",label:"Comercial · planificación · logística",
  description:"Tres órdenes operativas suman 7 bultos. La preparación comparte recursos y un vehículo sólo puede llevar 5: el usuario resuelve y divide el plan.",
  evidence:fixture("v5"),
  metrics:[{value:"7 = 5 + 2",label:"Bultos en dos viajes elegidos"},{value:"30 + 16 km",label:"Distancias de matriz sintética"},{value:"3 de 3",label:"Paradas únicas del escenario"}],
  setup:"Crea tres cotizaciones aprobadas y órdenes separadas. Aceptación 2027-01-04, entrega 2027-01-08. Demo parada A/B/C: 2/3/2 bultos, ventanas 09–10 / 09:30–11 / 12–13, servicio 10/15/20 min. Matriz dirigida de ejemplo (orden base, A, B, C): 0,10,12,7 / 15,0,8,4 / 12,20,0,6 / 9,5,11,0.",
  steps:[
   {module:"crm",title:"Confirmar órdenes operativas",instruction:"Desde cada cotización aprobada, crea una orden operativa con etiqueta Demo parada A/B/C, coordenadas ficticias, unidades y ventanas. Exporta las tres órdenes de la misma fecha.",expected:"Tres IDs de trabajo estables; no se crea obligación de cobro ni se marca entregada o pagada."},
   {module:"orbita",title:"Resolver y confirmar preparación",instruction:"Importa órdenes, asigna mismo recurso a tareas de etapa equivalente y revisa conflicto. Reasigna recursos diferentes, confirma predecesoras en orden y marca las tres órdenes listas.",expected:"9 tareas (3 por orden), conflicto inicial en las 3 órdenes; cero conflictos tras decisión humana. Sólo las confirmadas listas pueden exportarse."},
   {module:"ruta",title:"Planificar sin violar capacidad",instruction:"Previsualiza manifiesto, capacidad 5 para 7 bultos completos: se rechaza. Selecciona manualmente A+B y C en Órbita para dos exportaciones. En Ruta usa las respectivas submatrices dirigidas y salidas 08:50 y 11:40 a 60 km/h.",expected:"Viajes de 5 y 2 unidades; 30 km regreso 09:57 y 16 km regreso 12:29. Esperas 0/12/13 min. Tres paradas una sola vez; no planificación automática de flota."}
  ],
  limit:"Matriz y ventanas son ejercicios, no datos de tráfico real ni garantía de llegada. La capacidad es declarada por el usuario. Planificar no significa entregar; no hay geolocalización de personas ni mapas de pago.",
 }
];
export function progress(journey,done){
 const count=journey.steps.reduce((n,_,i)=>n+Number(done.has(journey.id+":"+i)),0);
 return {done:count,total:journey.steps.length,label:int(count)+" de "+int(journey.steps.length)+" pasos que marcaste"};
}
