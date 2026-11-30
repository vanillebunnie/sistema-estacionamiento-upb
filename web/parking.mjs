// Schematic plan: numbering starts at the cafeteria end on each side.
export const PLAN = Object.freeze([
  ...Array.from({length:19}, (_,i) => Object.freeze({id:'L'+String(19-i).padStart(2,'0'),side:'left',kind:19-i<=6?'reserved':'general'})),
  ...Array.from({length:16}, (_,i) => Object.freeze({id:'R'+String(16-i).padStart(2,'0'),side:'right',kind:16-i===1?'ramp':'general'}))
]);
export const CAPACITY = PLAN.filter(s=>s.kind!=='ramp').length;
export function project(record, previous=null, random=Math.random, interval=1000) {
  const target=Math.max(0,Math.min(CAPACITY,Math.trunc(record.vehiculos_detectados)));
  const prior=new Map(previous?.slots.map(s=>[s.id,s.occupied])||[]);
  const slots=PLAN.map(s=>({...s,occupied:s.kind!=='ramp'&&prior.get(s.id)===true}));
  let count=slots.filter(s=>s.occupied).length;
  while(count!==target){
    const candidates=slots.filter(s=>s.kind!=='ramp'&&s.occupied===(count>target));
    candidates[Math.floor(random()*candidates.length)].occupied=count<target;
    count+=count<target?1:-1;
  }
  const general=slots.filter(s=>s.kind==='general');
  const occupied=general.filter(s=>s.occupied).length;
  const delta=previous?occupied-previous.occupied:0;
  return {zone:'Estacionamiento interno',total:general.length,occupied,available:general.length-occupied,reserved:6,unavailable:1,slots,updatedAt:record.fecha_captura,change:delta?{delta,at:record.fecha_captura}:previous?.change||null,source:'simulator',slotMode:'illustrative',staleAfterMs:Math.max(10000,interval*3)};
}
