import test from "node:test";
import assert from "node:assert/strict";
import { encodeBackup, decodeBackup } from "../public/lab/mobile-backup.mjs";
const id = n => "00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const inspection = { id:id(1), created:"2026-12-30T12:00:00.000Z",site:"Muelle norte", lot:"LT-1",owner:"Ana",values:["Hallazgo","Conforme","Conforme","Conforme","Conforme"],failed:true,notes:"Empaque abierto",action:"Aislar",assignee:"Juan",priority:"alta", image:"data:image/jpeg;base64,AAAA",closed:{reviewer:"Ana",proof:"Cambio revisado",date:"2026-12-30T13:00:00.000Z"} };
const movement=(n,kind,v)=>({id:id(n),time:1000+n,kind,...v});
const history = [movement(1,"catalog",{site:"Bodega",items:[["A","Café",10],["B","Té",0]]}),movement(2,"add",{code:"A",qty:6}),movement(3,"add",{code:"A",qty:4}),movement(4,"add",{code:"B",qty:0}),movement(5,"add",{code:"A",qty:-1,type:"recount"}),movement(6,"close",{site:"Bodega",owner:"Ana",note:"Falta 1",rows:[["A","Café",10,9,-1],["B","Té",0,0,0]]})];
const json = (app,records) => JSON.stringify({version:1,app,records});
test("Campo preserva fotos y cierre en respaldo",()=>assert.deepEqual(decodeBackup(encodeBackup("campo",[inspection]),"campo"),[inspection]));
test("Campo rechaza hallazgo ambiguo, foto peligrosa, ID duplicado",()=>{
  assert.throws(()=>decodeBackup(json("campo",[{...inspection,failed:false}]),"campo"),/inconsistente/);
  assert.throws(()=>decodeBackup(json("campo",[{...inspection,image:"javascript:alert(1)"}]),"campo"),/evidencia/);
  assert.throws(()=>decodeBackup(json("campo",[inspection,inspection]),"campo"),/IDs/);
});
test("Campo exige comprobación de cierre",()=>assert.throws(()=>decodeBackup(json("campo",[{...inspection,closed:{...inspection.closed,proof:"  "}}]),"campo"),/Verificación/));
test("No mezcla aplicaciones ni versiones",()=>{
  assert.throws(()=>decodeBackup(json("campo",[inspection]),"conteo"),/Formato/);
  assert.throws(()=>decodeBackup(JSON.stringify({version:2,app:"campo",records:[]}),"campo"),/Formato/);
});
test("Conteo restaura movimientos, reconteo negativo y cierre exacto",()=>assert.deepEqual(decodeBackup(encodeBackup("conteo",history),"conteo"),history));
test("Conteo impide cierres falsos y cantidades debajo de cero",()=>{
  assert.throws(()=>decodeBackup(json("conteo",[...history.slice(0,4),movement(5,"add",{code:"A",qty:-11,type:"recount"})]),"conteo"),/Movimiento/);
  assert.throws(()=>decodeBackup(json("conteo",[...history.slice(0,5),{...history[5],rows:[["A","Café",10,10,0],["B","Té",0,0,0]]}]),"conteo"),/Totales/);
});
test("Conteo no reemplaza catálogo durante conteo ni admite códigos desconocidos",()=>{
  assert.throws(()=>decodeBackup(json("conteo",[...history.slice(0,2),movement(3,"catalog",{site:"Otra",items:[["X","X",2]]})]),"conteo"),/Catálogo/);
  assert.throws(()=>decodeBackup(json("conteo",[history[0],movement(2,"add",{code:"X",qty:1})]),"conteo"),/Movimiento/);
});
test("Respaldo vacío válido y payload nulo rechazado",()=>{
  assert.deepEqual(decodeBackup(json("campo",[]),"campo"),[]);
  assert.throws(()=>decodeBackup(json("campo",[null]),"campo"),/Formato/);
});
