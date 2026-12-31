import test from 'node:test';import assert from 'node:assert/strict';
import {createEnvelope} from '../public/lab/ops-envelope.mjs';
import {emptyWorkPlan,previewWorkOrders,editWorkTask,inspectWorkPlan,completeWorkTask,confirmReady,dispatchEnvelope,startWorkPlan} from '../public/lab/orbita/work-orders.mjs';
const fixture=(q,more={})=>({id:'work:'+q,quoteId:q,acceptedDate:'2027-01-04',dueDate:'2027-01-08',stopId:'stop:'+q,stopName:'Demo parada '+q,lat:6.2,lon:-75.5,units:12,windowStart:'08:00',windowEnd:'12:00',serviceMinutes:15,...more});
const wrap=records=>createEnvelope({kind:'work-orders',source:'crm',id:'fixture',createdAt:'2026-12-30T10:00:00Z',records});
test('preview is atomic; identical replay preserves task state; conflicts reject whole package',()=>{
 const initial=emptyWorkPlan(),a=fixture('Q1'),r=previewWorkOrders(initial,wrap([a]));assert.equal(initial.orders.length,0);assert.equal(r.added,1);assert.deepEqual(r.state.tasks.map(t=>t.id),[1,2,3]);
 let s=editWorkTask(r.state,1,{owner:'Equipo 1',days:1});s=completeWorkTask(s,1);const repeated=previewWorkOrders(s,wrap([a]));assert.equal(repeated.added,0);assert.equal(repeated.state.tasks[0].done,true);
 assert.throws(()=>previewWorkOrders(s,wrap([fixture('Q2'),{...a,units:13}])));assert.equal(s.orders.length,1);assert.throws(()=>previewWorkOrders(s,wrap([fixture('Q2',{dueDate:'2027-01-09'})])));
 assert.throws(()=>previewWorkOrders(initial,wrap([fixture('Q3',{stopName:'Private address'})])));
});
test('actual schedule checks shared-resource conflict, predecessor, due date, manual ready and dispatch',()=>{
 let s=previewWorkOrders(emptyWorkPlan(),wrap([fixture('A'),fixture('B')])).state;
 for(let id=1;id<=6;id++)s=editWorkTask(s,id,{owner:'Equipo '+(id%3),days:1});assert.equal(inspectWorkPlan(s).orders[0].conflict,true);assert.throws(()=>completeWorkTask(s,1));
 for(let id=4;id<=6;id++)s=editWorkTask(s,id,{owner:'Segundo '+id,days:1});assert.equal(inspectWorkPlan(s).orders[0].conflict,false);assert.throws(()=>completeWorkTask(s,2));assert.throws(()=>confirmReady(s,'work:A'));assert.throws(()=>dispatchEnvelope(s,['work:A'],'2027-01-07T12:00:00Z'));
 for(let id=1;id<=3;id++)s=completeWorkTask(s,id);s=confirmReady(s,'work:A');const out=dispatchEnvelope(s,['work:A'],'2027-01-07T12:00:00Z');assert.equal(out.source,'orbita');assert.deepEqual(out.records[0],{id:'dispatch:A',workOrderId:'work:A',stopId:'stop:A',stopName:'Demo parada A',lat:6.2,lon:-75.5,date:'2027-01-08',windowStart:'08:00',windowEnd:'12:00',serviceMinutes:15,units:12});
 assert.throws(()=>dispatchEnvelope(s,['work:A','work:B'],'2027-01-07T12:00:00Z'));s=startWorkPlan(s,'2027-01-08');assert.equal(inspectWorkPlan(s).orders[0].late,true);assert.equal(s.ready.length,0);assert.ok(s.tasks.every(t=>!t.done));
 const invalid=structuredClone(s);invalid.tasks[1].done=true;assert.throws(()=>inspectWorkPlan(invalid));
});

test('CRM boundary parity and cross-envelope normalized label duplicates reject atomically',()=>{
 const good=fixture('X'.repeat(74),{stopName:'dEMo parada '+ 'A'.repeat(20),windowStart:'07:00',windowEnd:'19:00',serviceMinutes:720,units:1e6});
 const r=previewWorkOrders(emptyWorkPlan(),wrap([good]));assert.equal(r.added,1);
 for(const bad of [fixture('X'.repeat(75)),fixture('Q1',{stopName:'Demo parada '+ 'A'.repeat(21)}),fixture('Q2',{stopName:'Demo parada A B'}),fixture('Q3',{stopName:'Demo parada A '}),fixture('Q4',{serviceMinutes:721,windowStart:'00:00',windowEnd:'23:59'}),fixture('Q5',{serviceMinutes:241}),fixture('Q6',{units:1000001}),fixture('Q7',{acceptedDate:'1999-12-31'})])assert.throws(()=>previewWorkOrders(emptyWorkPlan(),wrap([bad])));
 const duplicate=fixture('other',{stopName:good.stopName.toUpperCase()});assert.throws(()=>previewWorkOrders(r.state,wrap([duplicate])));assert.equal(r.state.orders.length,1);
 assert.throws(()=>previewWorkOrders(emptyWorkPlan(),wrap([])));
 const badSaved=structuredClone(r.state);badSaved.orders.push(duplicate);assert.throws(()=>inspectWorkPlan(badSaved));
});
