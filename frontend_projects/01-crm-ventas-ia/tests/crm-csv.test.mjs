import test from "node:test";
import assert from "node:assert/strict";
import {csvCell, leadsToCSV, parseCSVRows, parseLeadsCSV} from "../app/lib/csv.ts";

test("formula prefixes, whitespace, control characters and fullwidth equivalents are neutralized",()=>{
  for (const raw of ["=1+1","+cmd","-1+2","@SUM(1)","  =x"," \t+1","\rhello","\tname","\nname","  \rname","\uFEFF=x","＝x"]) {
    const rows=parseCSVRows(csvCell(raw));
    assert.equal(rows[0][0],"'"+raw);
  }
  for (const raw of ["normal","a=b","A-B","abc@domain","  name","'literal"]) assert.equal(parseCSVRows(csvCell(raw))[0][0],raw);
});
test("real numeric values stay numeric, including negative numbers",()=>{
  assert.equal(csvCell(1234.5),"1234.5");
  assert.equal(csvCell(-10),"-10");
  assert.equal(csvCell(0),"0");
  assert.equal(csvCell(Infinity),'""');
  assert.equal(csvCell("-10"),"\"'-10\"");
});
test("quotes, embedded commas, multiline CRLF and empty trailing cells round-trip",()=>{
  const rows=[["Acme, S.A.","Ana \"CEO\"","línea 1\r\nlínea 2",""],["n","x","y","z"]];
  const csv=rows.map(row=>row.map(csvCell).join(",")).join("\r\n");
  assert.deepEqual(parseCSVRows(csv),rows);
  assert.deepEqual(parseCSVRows("a,b,\r\n1,2,\r\n"),[["a","b",""],["1","2",""]]);
  assert.deepEqual(parseCSVRows("\uFEFFa,b\n1,2"),[["a","b"],["1","2"]]);
});
test("export protects every text field and does not mutate lead or tags",()=>{
  const lead={id:"=id",company:'Acme, "CEO"',name:"@person",email:"test@example.com",phone:"+57 123",value:-10,status:"open",stageId:"stage",ownerId:"owner",expectedClose:"2027-01-01",source:"\t=bad",tags:["=tag","x,y"]};
  const before=structuredClone(lead);
  const csv=leadsToCSV([lead]);const rows=parseCSVRows(csv);
  assert.deepEqual(lead,before);assert.equal(rows[0].length,12);assert.equal(rows[1].length,12);
  assert.deepEqual(rows[1],["'=id",'Acme, "CEO"',"'@person","test@example.com","'+57 123","-10","open","stage","owner","2027-01-01","'\t=bad","'=tag|x,y"]);
  const restored=parseLeadsCSV(csv);assert.deepEqual(restored,[{company:'Acme, "CEO"',name:"'@person",email:"test@example.com",value:-10}]);
});
test("parser rejects broken quoting and does not accidentally shift fields",()=>{
  for (const raw of ['a,"unfinished','a,b"c','a,"quoted"x']) assert.throws(()=>parseCSVRows(raw),/CSV inválido/);
  assert.deepEqual(parseLeadsCSV('id,company,contact,email,phone,value\n1,"Company, Inc.","Ana ""A""",ana@example.com,123,42\n2,X,Y,z,123,Infinity'),[
    {company:"Company, Inc.",name:'Ana "A"',email:"ana@example.com",value:42},
    {company:"X",name:"Y",email:"z",value:0}
  ]);
});
