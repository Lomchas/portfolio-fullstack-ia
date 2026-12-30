import test from "node:test";
import assert from "node:assert/strict";
import { calendar, validateHolidays } from "../public/lab/orbita/calendar.mjs";
import { schedule } from "../public/lab/orbita/engine.mjs";
test("custom nonworking days affect dates, not dependency float", () => {
 const plan=schedule([{id:1,name:"A",owner:"Ana",days:2,after:[]},{id:2,name:"B",owner:"Ana",days:1,after:[1]}]);
 const rows=calendar(plan,"2027-01-01",true,["2027-01-01","2027-01-04"]);
 assert.equal(rows[0].first,"2027-01-05"); assert.equal(rows[0].last,"2027-01-06"); assert.equal(rows[1].first,"2027-01-07"); assert.equal(rows[0].slack,0);
 assert.throws(()=>validateHolidays(["2027-02-30"]));
 assert.deepEqual(validateHolidays(["2027-01-05","2027-01-01","2027-01-05"]),["2027-01-01","2027-01-05"]);
});
test("weekend inclusion still respects custom blocks", () => {
 const plan=schedule([{id:1,name:"A",days:1,after:[]}]);
 assert.equal(calendar(plan,"2027-01-02",false,["2027-01-02"])[0].first,"2027-01-03");
});
