// Exact constrained single-vehicle planning: bounded DFS, no partial output.
const ID=/^[A-Za-z0-9:_.-]{1,128}$/;
function check(ok,msg){if(!ok)throw new RangeError(msg);}
export function sameDayMinute(value){
  check(typeof value==="string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) && value.length===5,"Hora inválida (HH:mm)");
  const [h,m]=value.split(":").map(Number);
  return h*60+m;
}
export function validDate(value){
  return typeof value==="string" && /^20\d{2}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
}
const round=v=>+v.toFixed(3);
export function solveConstrained(body,dist){
  const {stops,roundTrip=true,schedule,constraints:c}=body;
  check(c && typeof c==="object" && !Array.isArray(c),"Restricciones inválidas");
  check(Object.keys(c).every(k=>["date","vehicleCapacity","returnDeadline"].includes(k)),"Restricción desconocida");
  check(stops.length<=10,"Modo exacto: máximo 9 entregas por viaje");
  check(validDate(c.date),"Fecha de despacho inválida");
  check(Number.isInteger(c.vehicleCapacity)&&c.vehicleCapacity>=1&&c.vehicleCapacity<=9000000,"Capacidad debe ser 1 a 9.000.000 unidades enteras");
  check(schedule,"El modo restringido requiere horario");
  const start=sameDayMinute(schedule.departure), speed=schedule.speedKmh;
  check(c.returnDeadline===undefined||roundTrip,"Plazo de regreso exige retornar a base");
  const limit=c.returnDeadline===undefined?1439:sameDayMinute(c.returnDeadline);
  const ids=new Set();
  const destinations=stops.slice(1).map((s,i)=>{
    check(typeof s.id==="string"&&ID.test(s.id)&&!/[^A-Za-z0-9:_.-]/.test(s.id)&&!ids.has(s.id),"ID de entrega inválido o repetido");
    ids.add(s.id);
    const lo=sameDayMinute(s.windowStart),hi=sameDayMinute(s.windowEnd);
    check(lo<hi,"Ventana debe iniciar antes de terminar");
    check(Number.isInteger(s.serviceMinutes)&&s.serviceMinutes>=0&&s.serviceMinutes<=720&&lo+s.serviceMinutes<=hi,"Servicio no cabe en ventana");
    check(Number.isInteger(s.units)&&s.units>=1&&s.units<=1000000,"Unidades por entrega: 1 a 1.000.000");
    return {index:i+1,id:s.id,lo,hi,service:s.serviceMinutes,units:s.units};
  }).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const requiredUnits=destinations.reduce((sum,s)=>sum+s.units,0);
  const common={basis:body.matrixKm!==undefined?"matrixKm":"geodesic",algorithm:"exact-dfs",date:c.date,requiredUnits,vehicleCapacity:c.vehicleCapacity};
  if(requiredUnits>c.vehicleCapacity)return {...common,feasible:false,reason:"capacity"};
  const travel=(i,j)=>Math.ceil(dist[i][j]*60/speed);
  let best=null;
  const advance=(last,stop,minute)=>{
    const travelMinutes=travel(last,stop.index);
    const arrivalMinute=minute+travelMinutes;
    const serviceStartMinute=Math.max(arrivalMinute,stop.lo);
    const departureMinute=serviceStartMinute+stop.service;
    if(departureMinute>stop.hi)return null;
    return {stopIndex:stop.index,stopId:stop.id,travelMinutes,arrivalMinute,serviceStartMinute,waitMinutes:serviceStartMinute-arrivalMinute,serviceMinutes:stop.service,departureMinute,units:stop.units,windowStartMinute:stop.lo,windowEndMinute:stop.hi};
  };
  function search(last,used,minute,cost,path,visits){
    if(best&&cost>best.cost)return;
    if(used.size===destinations.length){
      let finish=minute,total=cost,finalPath=path,finalVisits=visits;
      if(roundTrip){
        const travelMinutes=travel(last,0);
        finish+=travelMinutes;total+=dist[last][0];
        if(finish>limit)return;
        finalPath=[...path,0];
        finalVisits=[...visits,{stopIndex:0,travelMinutes,arrivalMinute:finish,serviceStartMinute:finish,waitMinutes:0,serviceMinutes:0,departureMinute:finish,units:0}];
      }
      if(!best||total<best.cost||(total===best.cost&&finish<best.finish)){
        best={cost:total,finish,path:finalPath,visits:finalVisits};
      }
      // DFS iterates sorted stable IDs, so exact distance/finish tie retains first.
      return;
    }
    for(const stop of destinations){
      if(used.has(stop.index))continue;
      const visit=advance(last,stop,minute);
      if(!visit)continue;
      used.add(stop.index);
      search(stop.index,used,visit.departureMinute,cost+dist[last][stop.index],[...path,stop.index],[...visits,visit]);
      used.delete(stop.index);
    }
  }
  search(0,new Set(),start,0,[0],[]);
  if(!best)return {...common,feasible:false,reason:"windows"};
  const initial=stops.slice(1).reduce((s,_,i)=>s+dist[i][i+1],roundTrip?dist[stops.length-1][0]:0);
  const legs=best.path.slice(1).map((j,i)=>({from:stops[best.path[i]].name,to:stops[j].name,km:round(dist[best.path[i]][j])}));
  return {...common,feasible:true,optimalKm:round(best.cost),initialKm:round(initial),path:best.path,legs,
    itinerary:{startMinute:start,endMinute:best.finish,elapsedMinutes:best.finish-start,visits:best.visits}};
}
