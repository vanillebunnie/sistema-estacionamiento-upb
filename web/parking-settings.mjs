import {readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {validateSettings} from './parking.mjs';
export class ParkingSettings{
 constructor(store,file){this.store=store;this.file=file;this.value={};this.ready=false;}
 async init(){
  if(this.store.mode==='error')return;
  try{
   if(this.store.mode==='postgres'){
    const r=await this.store.pool.query('SELECT configuracion FROM web_parking_settings WHERE id_nodo=$1',[this.store.id]);this.value=validateSettings(r.rows[0]?.configuracion??{});
   }else{try{this.value=validateSettings(JSON.parse(readFileSync(this.file,'utf8')));}catch(e){if(e.code!=='ENOENT')throw e;}}
   this.ready=true;
  }catch(e){console.error('[parking] Configuración no disponible:',e.code||e.message);}
 }
 async save(next){
  validateSettings(next);if(!this.ready)throw Error('Configuración de cajones no disponible');
  if(this.store.mode==='postgres')await this.store.pool.query('INSERT INTO web_parking_settings(id_nodo,configuracion) VALUES ($1,$2::jsonb) ON CONFLICT(id_nodo) DO UPDATE SET configuracion=EXCLUDED.configuracion',[this.store.id,JSON.stringify(next)]);
  else{mkdirSync(dirname(this.file),{recursive:true,mode:0o700});const tmp=this.file+'.'+randomUUID();writeFileSync(tmp,JSON.stringify(next),{mode:0o600,flag:'wx'});renameSync(tmp,this.file);}
  this.value=next;
 }
}
