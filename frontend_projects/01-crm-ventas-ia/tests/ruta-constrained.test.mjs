import test from "node:test";
import assert from "node:assert/strict";
import {solveRoute} from "../public/lab/ruta/engine.mjs";
import {prepareDispatch} from "../public/lab/ruta/dispatch.mjs";
import {createEnvelope} from "../public/lab/ops-envelope.mjs";
import {restoreRoute} from "../public/lab/backend-session.mjs";
import {endpoint} from "../lib/services/http.mjs";
const date="2026-12-31";
const base={name:"Demo base",lat:6.25,lon:-75.6};
const stop=(id,extra={})=>({id:"stop:"+id,name:"Demo "+id,lat:6.2,lon:-75.5,windowStart:"08:00",windowEnd:"18:00",serviceMinutes:10,units:2,...extra});
const plan=(stops,matrixKm,extra={})=>({stops:[base,...stops],matrixKm,roundTrip:true,schedule:{departure:"08:00",speedKmh:60,serviceMinutes:0},constraints:{date,vehicleCapacity:10},...extra});
test("exact directed route agrees with independent permutation oracle incl windows",()=>{
 const stops=[stop("C",{windowStart:"08:20",windowEnd:"09:30"}),stop("A",{windowEnd:"08:35"}),stop("B",{windowEnd:"09:00"})];
 const matrix=[[0,1,8,3],[4,0,1,2],[9,4,0,2],[2,1,5,0]];
 const body=plan(stops,matrix);
 const permutations=[[1,2,3],[1,3,2],[2,1,3],[2,3,1],[3,1,2],[3,2,1]];
 const minute=s=>Number(s.slice(0,2))*60+Number(s.slice(3));
 let best=Infinity;
 for(const order of permutations){
  let t=480,d=0,last=0,valid=true;
  for(const i of order){d+=matrix[last][i];t=Math.max(t+Math.ceil(matrix[last][i]),minute(stops[i-1].windowStart))+stops[i-1].serviceMinutes;if(t>minute(stops[i-1].windowEnd))valid=false;last=i;}
  if(valid)best=Math.min(best,d+matrix[last][0]);
 }
 const r=solveRoute(body);assert.equal(r.feasible,true);assert.equal(r.optimalKm,best);
 assert.deepEqual(solveRoute(body),r);
 assert.deepEqual(restoreRoute(body).result,r);
 assert.equal(r.requiredUnits,6);
});
test("wait and service completion inclusive, asymmetric return deadline",()=>{
 const body=plan([stop("A",{windowStart:"08:10",windowEnd:"08:20",serviceMinutes:10})],[[0,2],[7,0]],{constraints:{date,vehicleCapacity:2,returnDeadline:"08:27"}});
 const r=solveRoute(body);
 assert.equal(r.feasible,true);assert.equal(r.optimalKm,9);assert.equal(r.itinerary.visits[0].waitMinutes,8);
 assert.equal(r.itinerary.visits[0].departureMinute,500);assert.equal(r.itinerary.endMinute,507);
 const bad=solveRoute({...body,constraints:{...body.constraints,returnDeadline:"08:26"}});
 assert.equal(bad.feasible,false);assert.equal(bad.reason,"windows");assert.ok(!("path" in bad));
 const open=solveRoute({...body,roundTrip:false,constraints:{date,vehicleCapacity:2}});assert.equal(open.optimalKm,2);assert.equal(open.itinerary.endMinute,500);
});
test("capacity rejects full manifest without partial path; window misses and invalid limits",()=>{
 const body=plan([stop("A"),stop("B")],[[0,1,2],[1,0,1],[2,1,0]],{constraints:{date,vehicleCapacity:3}});
 const cap=solveRoute(body);assert.equal(cap.reason,"capacity");assert.equal(cap.requiredUnits,4);assert.ok(!("legs" in cap));
 const late=solveRoute({...body,constraints:{date,vehicleCapacity:4},schedule:{departure:"17:59",speedKmh:60,serviceMinutes:0}});
 assert.equal(late.feasible,false);assert.equal(late.reason,"windows");
 assert.throws(()=>solveRoute({...body,constraints:{date,vehicleCapacity:0}}));
 assert.throws(()=>solveRoute({...body,constraints:{date:"2026-02-30",vehicleCapacity:4}}));
 assert.throws(()=>solveRoute(plan([stop("A",{units:0})],[[0,1],[1,0]])));
 assert.throws(()=>solveRoute(plan([stop("A",{windowStart:"08:00",windowEnd:"08:05",serviceMinutes:6})],[[0,1],[1,0]])));
});
test("equal distance/finish uses stable ID tie; nine exact limit, ten constrained rejected",()=>{
 const sts=Array.from({length:9},(_,i)=>stop(String(9-i),{serviceMinutes:0,units:1}));
 const matrix=Array.from({length:10},()=>Array(10).fill(0));
 const b=plan(sts,matrix),r=solveRoute(b);
 assert.equal(r.feasible,true);assert.deepEqual(r.path,[0,9,8,7,6,5,4,3,2,1,0]);
 const ten=[...sts,stop("10")];
 const m=Array.from({length:11},()=>Array(11).fill(0));
 assert.throws(()=>solveRoute(plan(ten,m)),/máximo 9/);
 assert.ok(solveRoute({stops:[base,...ten],matrixKm:m}).optimalKm===0);
});
const dispatch=(id,extra={})=>({id:"dispatch:"+id,workOrderId:"work:"+id,stopId:"stop:"+id,stopName:"Demo parada "+id,lat:6.2,lon:-75.5,date,windowStart:"08:00",windowEnd:"10:00",serviceMinutes:20,units:3,...extra});
const env=records=>createEnvelope({kind:"dispatch-ready",source:"orbita",id:"dispatch-set",createdAt:"2026-12-31T00:00:00Z",records});
test("dispatch validation and preview do not mutate base; exact duplicate dedup; malformed rejection",()=>{
 const copy=structuredClone(base);
 const result=prepareDispatch(env([dispatch("q1"),dispatch("q1"),dispatch("q2")]),base);
 assert.deepEqual(base,copy);assert.equal(result.stops.length,3);assert.equal(result.requiredUnits,6);assert.equal(result.date,date);
 for(const bad of [{...dispatch("q1"),workOrderId:"work:other"},{...dispatch("q1"),stopId:"stop:other"},{...dispatch("q1"),units:0},{...dispatch("q1"),stopName:"Real street"},{...dispatch("q1"),lat:99},{...dispatch("q1"),windowEnd:"08:01"}])assert.throws(()=>prepareDispatch(env([bad]),base));
 assert.throws(()=>prepareDispatch(env([dispatch("q1"),dispatch("q2",{date:"2027-01-01"})]),base));
 assert.throws(()=>prepareDispatch(env([dispatch("q1"),dispatch("q2",{stopName:"DEMO PARADA Q1"})]),base));
 assert.deepEqual(base,copy);
 const lower=prepareDispatch(env([dispatch("q1",{stopName:"demo parada code"})]),base);
 assert.equal(lower.stops[1].name,"demo parada code");
 assert.throws(()=>prepareDispatch(env([dispatch("q1",{stopName:"demo parada code"}),dispatch("q2",{stopName:"DEMO PARADA CODE"})]),base),/repetida/);
 assert.throws(()=>prepareDispatch(env([dispatch("q1",{date:"1999-12-31"})]),base),/Fecha/);
 assert.throws(()=>prepareDispatch(env([dispatch("q1",{date:"2100-01-01"})]),base),/Fecha/);
 assert.throws(()=>prepareDispatch(env([dispatch("q1",{stopName:"Demo other"})]),base),/etiqueta/);
});
test("HTTP adapter returns explicit infeasible result, rejects malformed constraints",async()=>{
 const body=plan([stop("A")],[[0,1],[1,0]],{constraints:{date,vehicleCapacity:1}});
 const post=endpoint(solveRoute);
 const request=data=>new Request("http://local/api/v1/ruta",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(data)});
 const r=await post(request(body));assert.equal(r.status,200);assert.equal((await r.json()).reason,"capacity");
 assert.equal((await post(request({...body,constraints:{date,vehicleCapacity:-1}}))).status,422);
});
