import test from 'node:test';
import assert from 'node:assert/strict';
import {PLAN,CAPACITY,project,configuredPlan,capacityOf,validateSettings} from './parking.mjs';
const record=n=>({vehiculos_detectados:n,fecha_captura:new Date().toISOString()});
test('35 posiciones, 34 utilizables, 28 generales, 6 reservadas y una rampa',()=>{assert.equal(PLAN.length,35);assert.equal(CAPACITY,34);assert.equal(PLAN.filter(s=>s.side==='left').length,19);assert.equal(PLAN.filter(s=>s.side==='right').length,16);assert.deepEqual(PLAN.filter(s=>s.kind==='reserved').map(s=>s.id),['L06','L05','L04','L03','L02','L01']);assert.equal(PLAN.find(s=>s.kind==='ramp').id,'R01');});
test('el conteo coincide y excluye reservas y rampa',()=>{let prev=null;for(const n of [...Array.from({length:35},(_,i)=>i),...Array.from({length:34},(_,i)=>33-i)]){const s=project(record(n),prev);assert.equal(s.slots.filter(x=>x.occupied).length,n);assert.equal(s.slots.find(x=>x.kind==='ramp').occupied,false);assert.equal(s.total,28);assert.equal(s.available+s.occupied,28);assert.equal(s.occupied,s.slots.filter(x=>x.kind==='general'&&x.occupied).length);if(prev)assert.equal(s.slots.filter((x,i)=>x.occupied!==prev.slots[i].occupied).length,1);prev=s;}});
test('una ocupación reservada no reduce disponibilidad general',()=>{const s=project(record(1),null,()=>13/34+.001);assert.equal(s.available,28);assert.equal(s.slots.find(x=>x.id==='L06').occupied,true);const t=project(record(2),s,()=>0);assert.equal(t.available,27);assert.equal(t.change.delta,1);});

test('cambiar uso y cerrar cajones modifica solo las capacidades correspondientes',()=>{
 const settings={L01:{kind:'general',enabled:true},L19:{kind:'reserved',enabled:true},L18:{kind:'general',enabled:false}};
 const s=project(record(34),null,Math.random,1000,settings);
 assert.equal(s.total,27);assert.equal(s.reserved,6);assert.equal(s.disabled,1);assert.equal(s.unavailable,2);assert.equal(s.capacity,33);assert.equal(s.occupied,27);assert.equal(s.available,0);
 assert.equal(s.slots.find(x=>x.id==='L18').occupied,false);
 assert.equal(s.slots.find(x=>x.id==='L01').kind,'general');
});
test('rampa protegida, validación de tipos y cierre total',()=>{
 assert.throws(()=>validateSettings({R01:{kind:'general',enabled:true}}));
 assert.throws(()=>validateSettings({L01:{kind:'general',enabled:'false'}}));
 assert.throws(()=>validateSettings({X01:{kind:'general',enabled:true}}));
 const settings=Object.fromEntries(PLAN.filter(s=>s.kind!=='ramp').map(s=>[s.id,{kind:s.kind,enabled:false}]));
 const s=project(record(20),null,Math.random,1000,settings);
 assert.equal(capacityOf(settings),0);assert.equal(s.total,0);assert.equal(s.available,0);assert.equal(s.unavailable,35);assert.equal(s.slots.filter(x=>x.occupied).length,0);
});
