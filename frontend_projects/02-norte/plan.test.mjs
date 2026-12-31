import test from "node:test";
import assert from "node:assert/strict";
import { plan, apply, balance, shortage } from "./src/plan.ts";
import seed from "./src/seed.json" with { type: "json" };

test("zero capacity and uneconomical travel", () => {
  assert.equal(plan(seed, 100, 0).total, 0);
  const expensive = { ...seed, cost: seed.cost.map((r) => r.map(() => 9000)) };
  assert.equal(plan(expensive, 100, 120).gain, 0);
});
test("conservation, capacity, shortage and monotonicity across 527 scenarios", () => {
  for (let demand = 70; demand <= 150; demand += 5) {
    let prev = 0;
    for (let limit = 0; limit <= 150; limit += 5) {
      const p = plan(seed, demand, limit);
      const next = apply(
        { ...seed, history: [], revision: 0 },
        { ...p, limit, demand },
      );
      assert(p.gain >= prev && p.total <= limit);
      assert.equal(shortage(balance(next, demand).flat()), p.missing - p.total);
      for (const [i, item] of next.items.entries()) {
        assert(item.stock.every((u) => u >= 0));
        const sum = (row) => row.reduce((x, y) => x + y, 0);
        assert.equal(sum(item.stock), sum(seed.items[i].stock));
      }
      prev = p.gain;
    }
  }
});
test("compare optimal value with exhaustive search on a small network", () => {
  const tiny = {
    ...seed,
    items: [
      { stock: [4, 0, 0], demand: [1, 2, 2], margin: 2000 },
      { stock: [0, 3, 3], demand: [3, 1, 1], margin: 1700 },
    ],
  };
  for (let cap = 0; cap <= 7; cap++) {
    let best = 0;
    for (let a = 0; a <= 2; a++)
      for (let b = 0; b <= 2; b++)
        for (let c = 0; c <= 2; c++)
          for (let d = 0; d <= 2; d++)
            if (a + b <= 3 && c + d <= 3 && a + b + c + d <= cap)
              best = Math.max(best, a * 1250 + b * 900 + c * 950 + d * 600);
    assert.equal(plan(tiny, 100, cap).gain, best);
  }
});
test("raising local demand protects stock at that branch", () => {
  const changes = [40, 40, 0];
  const p = plan(seed, 100, 150, changes);
  assert.equal(
    p.moves
      .filter((m) => m.origin === 0 && m.sku === 0)
      .reduce((a, m) => a + m.units, 0),
    17,
  );
});

import { template, parseInventory } from "./src/inventory.ts";
test("reimport exact warehouse snapshot, reject duplicate or malformed SKU", () => {
  const rows = template(seed);
  const parse = (s) => parseInventory(s, seed.stores, seed.cost);
  assert.deepEqual(parse(rows), seed);
  assert.throws(() => parse(rows + "\n" + rows.split("\r\n")[1]));
  assert.throws(() => parse(rows.replace("Café", "=1+1")));
  assert.throws(() => parseInventory(rows, ["A", "a", "C"], seed.cost));
});

test("transaction rejects modified plans, stale revisions and duplicate IDs", () => {
  const snapshot = { ...seed, history: [], revision: 0 };
  const result = plan(snapshot, 100, 65);
  const entry = { id: "transfer-1", factors: [0,0,0], time: "2026-12-30T00:00:00Z",
    demand: 100, limit: 65, expectedRevision: 0, ...result };
  const first = apply(snapshot, entry);
  assert.equal(first.revision, 1);
  assert.equal(snapshot.revision, 0);
  assert.deepEqual(snapshot.items, seed.items);
  assert.throws(() => apply(first, entry), /ya fue confirmado/);
  assert.throws(() => apply(snapshot, {...entry, expectedRevision: 1}), /cambió/);
  assert.throws(() => apply(snapshot, {...entry, gain: entry.gain + 1}), /coincide/);
  assert.throws(() => apply(snapshot, {...entry, moves: [{...entry.moves[0], units: -1}, ...entry.moves.slice(1)]}), /coincide/);
  assert.throws(() => plan(snapshot, 100, -1));
});

import { readBackup } from "./src/backup.ts";
test("respaldo completo conserva historial y rechaza datos malformados",()=>{
 const snapshot={...structuredClone(seed),history:[],revision:0};
 const p=plan(snapshot,100,65);
 const next=apply(snapshot,{...p,id:"test",factors:[0,0,0],time:"2027-01-01T00:00:00Z",demand:100,limit:65});
 const backup={next,custom:true};
 assert.deepEqual(readBackup(JSON.stringify(backup)),backup);
 assert.throws(()=>readBackup("{"));
 assert.throws(()=>readBackup(JSON.stringify({...backup,next:{...next,revision:5}})));
 const altered=structuredClone(backup);altered.next.history[0].moves[0].units=99999999;
 assert.throws(()=>readBackup(JSON.stringify(altered)));
});

import {parseAdjustments,reviewAdjustments,applyAdjustments,residualEnvelope} from "./src/ops.ts";
const stamp="2027-01-01T00:00:00Z";
const proposal=(records)=>parseAdjustments(JSON.stringify({schemaVersion:1,kind:"inventory-adjustments",source:"conteo",id:"env-1",createdAt:stamp,records}));
const change={id:"close-1:sku-1",closureId:"close-1",siteId:"Laureles",sku:"sku-1",product:"Café de origen",expected:48,counted:43,delta:-5};
test("adjustments are explicit, versioned, idempotent, and preserve untouched stock",()=>{
 const s={...structuredClone(seed),history:[],revision:0},e=proposal([change]);
 assert.equal(reviewAdjustments(s,e)[0].status,"ready");assert.equal(s.items[0].stock[0],48);
 assert.throws(()=>applyAdjustments(s,e,[change.id],1,stamp));
 const next=applyAdjustments(s,e,[change.id],0,stamp);
 assert.equal(next.items[0].stock[0],43);assert.equal(s.items[0].stock[0],48);
 assert.equal(next.revision,1);assert.equal(next.adjustments[0].closureId,"close-1");
 assert.equal(reviewAdjustments(next,e)[0].status,"duplicate");
 assert.throws(()=>applyAdjustments(next,e,[change.id],1,stamp));
 assert.equal(reviewAdjustments(next,proposal([{...change,counted:42,delta:-6}]))[0].status,"conflict");
 assert.deepEqual(readBackup(JSON.stringify({next,custom:true})).next,next);
 const p=plan(next,100,65), moved=apply(next,{...p,id:"transfer-after-adjustment",factors:[0,0,0],time:stamp,demand:100,limit:65,expectedRevision:1});
 assert.deepEqual(readBackup(JSON.stringify({next:moved,custom:true})).next,moved);
});
test("expected stock conflict, unmatched products and invalid or contradictory envelopes are rejected",()=>{
 const s={...structuredClone(seed),history:[],revision:0};
 assert.equal(reviewAdjustments(s,proposal([{...change,expected:49,delta:-6}]))[0].status,"conflict");
 assert.equal(reviewAdjustments(s,proposal([{...change,product:"unknown"}]))[0].status,"unknown");
 assert.throws(()=>proposal([{...change,delta:0}]));
 assert.throws(()=>proposal([change,{...change,counted:40,delta:-8}]));
 assert.throws(()=>proposal([change,{...change,id:"another"}]));
 assert.equal(proposal([change,change]).records.length,1);
});
test("residual identifies actual unfilled needs without reserving or applying planned moves",async()=>{
 const s={...structuredClone(seed),history:[],revision:0},before=structuredClone(s);
 const a=await residualEnvelope(s,100,[0,0,0],"out-1",stamp),b=await residualEnvelope(s,100,[0,0,0],"out-2",stamp);
 assert.equal(a.kind,"replenishment-needs");assert.equal(a.records.reduce((sum,x)=>sum+x.units,0),shortage(balance(s,100).flat()));
 assert.deepEqual(a.records,b.records);assert.deepEqual(s,before);
 assert(a.records.every(x=>x.units===x.demand-x.stock&&x.id.startsWith("norte:")));
});
