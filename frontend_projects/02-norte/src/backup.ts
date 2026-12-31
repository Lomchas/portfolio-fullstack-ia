import type { Snapshot } from "./plan";
export type Backup = { next: Snapshot; custom: boolean };
const int = (x: unknown,max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(x)&&Number(x)>=0&&Number(x)<=max;
const triple=(x:unknown,max:number)=>Array.isArray(x)&&x.length===3&&x.every(v=>int(v,max));
const safeName=(x:unknown)=>typeof x==="string"&&!!x.trim()&&x.length<=48&&!/^\s*[=+@-]|[;"\r\n\t]/.test(x);
function fail(): never { throw Error("Copia de Norte inválida. No se reemplazó el inventario."); }
export function readBackup(raw:string): Backup {
  const b:Backup=JSON.parse(raw), s=b?.next;
  if(!s||typeof b.custom!=="boolean"||!Array.isArray(s.stores)||s.stores.length!==3||!s.stores.every(safeName)||new Set(s.stores.map(x=>x.toLowerCase())).size!==3||
    !Array.isArray(s.cost)||s.cost.length!==3||!s.cost.every(x=>triple(x,1e7))||s.cost.some((row,i)=>row[i]!==0||row.some((x,j)=>x!==s.cost[j][i]))||
    !Array.isArray(s.items)||s.items.length<1||s.items.length>500||
    !s.items.every(x=>x&&safeName(x.name)&&int(x.margin,99999999)&&triple(x.demand,99999999)&&triple(x.stock,299999997))||
    new Set(s.items.map(x=>x.name.toLowerCase())).size!==s.items.length||!int(s.revision)||!Array.isArray(s.history)||s.history.length!==s.revision)fail();
  const ids=new Set<string>();
  const stocks=s.items.map(x=>[...x.stock]);
  for(const e of s.history){
    if(!e||typeof e.id!=="string"||!e.id||ids.has(e.id)||typeof e.time!=="string"||!Number.isFinite(Date.parse(e.time))||
     !int(e.limit,100000000)||!int(e.gain)||!Number.isFinite(e.demand)||!Array.isArray(e.factors)||e.factors.length!==3||
     e.factors.some(f=>!Number.isFinite(f)||e.demand+f<0||e.demand+f>500)||!Array.isArray(e.moves)||!e.moves.length)fail();
    ids.add(e.id);let units=0,gain=0;
    for(const m of [...e.moves].reverse()){
      if(!m||!int(m.sku,s.items.length-1)||!int(m.origin,2)||!int(m.dest,2)||m.origin===m.dest||!int(m.units,e.limit)||!m.units)fail();
      const row=stocks[m.sku], value=s.items[m.sku].margin-s.cost[m.origin][m.dest];
      if(row[m.dest]<m.units||value<=0)fail();
      row[m.dest]-=m.units;row[m.origin]+=m.units;units+=m.units;gain+=m.units*value;
    }
    if(units>e.limit||gain!==e.gain)fail();
  }
  return b;
}
