// Numeración desde el edificio de la cafetería.
export const PLAN=Object.freeze([
 ...Array.from({length:19},(_,i)=>Object.freeze({id:'L'+String(19-i).padStart(2,'0'),side:'left',kind:19-i<=6?'reserved':'general'})),
 ...Array.from({length:16},(_,i)=>Object.freeze({id:'R'+String(16-i).padStart(2,'0'),side:'right',kind:16-i===1?'ramp':'general'}))
]);
export const CAPACITY=34;
export function validateSettings(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Configuración de cajones inválida');
 for(const [id,v] of Object.entries(value)){if(!PLAN.some(s=>s.id===id&&s.kind!=='ramp')||!v||!['general','reserved'].includes(v.kind)||typeof v.enabled!=='boolean')throw Error('Configuración de cajones inválida');}
 return value;
}
export function configuredPlan(settings={}){
 validateSettings(settings);
 return PLAN.map(s=>({...s,kind:settings[s.id]?.kind??s.kind,enabled:s.kind!=='ramp'&&(settings[s.id]?.enabled??true)}));
}
export function capacityOf(settings={}){return configuredPlan(settings).filter(s=>s.enabled).length;}
export function summarize(slots){
 const general=slots.filter(s=>s.enabled&&s.kind==='general'),occupied=general.filter(s=>s.occupied===true).length;
 return {total:general.length,occupied,available:general.length-occupied,reserved:slots.filter(s=>s.enabled&&s.kind==='reserved').length,disabled:slots.filter(s=>!s.enabled&&s.kind!=='ramp').length,unavailable:slots.filter(s=>!s.enabled).length,capacity:slots.filter(s=>s.enabled).length};
}
export function project(record,previous=null,random=Math.random,interval=1000,settings={},configuration=false){
 const plan=configuredPlan(settings),target=Math.max(0,Math.min(plan.filter(s=>s.enabled).length,Math.trunc(record.vehiculos_detectados)));
 const prior=new Map(previous?.slots.map(s=>[s.id,s.occupied])||[]);
 const slots=plan.map(s=>({...s,occupied:s.enabled&&prior.get(s.id)===true}));
 let count=slots.filter(s=>s.occupied).length;
 while(count!==target){const candidates=slots.filter(s=>s.enabled&&s.occupied===(count>target));candidates[Math.floor(random()*candidates.length)].occupied=count<target;count+=count<target?1:-1;}
 const totals=summarize(slots),delta=previous?totals.occupied-previous.occupied:0;
 return {zone:'Estacionamiento interno',...totals,slots,updatedAt:record.fecha_captura,change:configuration?{type:'configuration',at:new Date().toISOString()}:delta?{delta,at:record.fecha_captura}:previous?.change||null,source:'simulator',slotMode:'illustrative',staleAfterMs:Math.max(10000,interval*3)};
}
