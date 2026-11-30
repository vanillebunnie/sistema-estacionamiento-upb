import { randomBytes, randomUUID, createHash, createHmac, timingSafeEqual, createCipheriv, createDecipheriv } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { hashPassword, verifyPassword } from './store.mjs';

const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes){let bits=0,v=0,out='';for(const b of bytes){v=(v<<8)|b;bits+=8;while(bits>=5){bits-=5;out+=alphabet[(v>>>bits)&31];}}if(bits)out+=alphabet[(v<<(5-bits))&31];return out;}
function decode32(s){let bits=0,v=0,out=[];for(const c of s){const n=alphabet.indexOf(c);if(n<0)throw Error('Clave inválida');v=(v<<5)|n;bits+=5;if(bits>=8){bits-=8;out.push((v>>>bits)&255);}}return Buffer.from(out);}
export function totp(secret,step=Math.floor(Date.now()/30000)){const buf=Buffer.alloc(8);buf.writeBigUInt64BE(BigInt(step));const h=createHmac('sha1',decode32(secret)).update(buf).digest(),o=h[19]&15;return String((h.readUInt32BE(o)&0x7fffffff)%1000000).padStart(6,'0');}
export function matchTotp(secret,code,last=-1,now=Date.now()){if(!/^\d{6}$/.test(code))return null;const step=Math.floor(now/30000);for(const n of [step,step-1,step+1])if(n>=0&&n>last&&timingSafeEqual(Buffer.from(code),Buffer.from(totp(secret,n))))return n;return null;}
const hash=s=>createHash('sha256').update(s).digest('hex');
const recoveryHash=s=>hash(String(s).replace(/[\s-]/g,'').toUpperCase());
const validEmail=s=>s.length<=100&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const validPassword=s=>s.length>=12&&s.length<=128;
const cleanEmail=s=>String(s||'').trim().toLowerCase();
const safe=u=>({id_usuario:u.id_usuario,correo:u.correo,nombre_completo:u.nombre_completo,nombre_perfil:u.nombre_perfil});
const allowed=u=>u?.activo&&['Administrador','Operador'].includes(u.nombre_perfil);
const TOKEN='upb_admin', SESSION_MS=8*3600000, IDLE_MS=30*60000;
const response=(status,data,headers={})=>({status,data,headers});
const deny=()=>response(401,{error:'Credenciales o código incorrectos'});
const bad=error=>response(400,{error});
const initial=()=>({initialized:false,accounts:{},users:[]});

export class Accounts{
  constructor(store,{file,email,password,name,secure}){Object.assign(this,{store,file,email,password,name,secure});this.data=initial();this.sessions=new Map();this.challenges=new Map();this.enrollment=new Map();this.attempts=new Map();this.tail=Promise.resolve();this.dummy=hashPassword(randomBytes(32).toString('hex'));this.ready=false;}
  initKey(){
    const path=this.file+'.key';mkdirSync(dirname(path),{recursive:true,mode:0o700});
    try{this.key=readFileSync(path);chmodSync(path,0o600);}catch(e){if(e.code!=='ENOENT')throw e;this.key=randomBytes(32);try{writeFileSync(path,this.key,{mode:0o600,flag:'wx'});}catch(err){if(err.code!=='EEXIST')throw err;this.key=readFileSync(path);}}
    if(this.key.length!==32)throw Error('Clave local de seguridad inválida');
  }
  encryptSecret(secret){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',this.key,iv);const value=Buffer.concat([c.update(secret,'utf8'),c.final()]);return [iv,c.getAuthTag(),value].map(v=>v.toString('hex')).join(':');}
  decryptSecret(value){const [iv,tag,data]=value.split(':').map(v=>Buffer.from(v,'hex')),d=createDecipheriv('aes-256-gcm',this.key,iv);d.setAuthTag(tag);return Buffer.concat([d.update(data),d.final()]).toString('utf8');}
  async init(){
    if(this.store.mode==='error')return;
    try{this.initKey();
      if(this.store.mode==='postgres'){
        const r=await this.store.pool.query('SELECT estado FROM web_auth_state WHERE id=1');
        if(!r.rows.length)throw Error('Ejecuta database/03_web_auth.sql');
        this.data=r.rows[0].estado;
      }else{
        try{this.data=JSON.parse(readFileSync(this.file,'utf8'));chmodSync(this.file,0o600);}catch(e){if(e.code!=='ENOENT')throw e;}
        this.store.users=this.data.users;
      }
      if(typeof this.data.initialized!=='boolean'||!this.data.accounts||Array.isArray(this.data.accounts)||!Array.isArray(this.data.users))throw Error('Estado de seguridad inválido');
      if(!this.data.initialized){
        if(!this.email||!this.password){console.warn('[auth] Configura ADMIN_EMAIL y ADMIN_PASSWORD para inicializar la cuenta.');return;}
        if(!validEmail(this.email)||!validPassword(this.password))throw Error('Credenciales iniciales inválidas');
        const existing=await this.store.findUser(this.email);
        if(existing){if(!allowed(existing)||existing.nombre_perfil!=='Administrador'||!verifyPassword(this.password,existing.password_hash))throw Error('La cuenta inicial existe y no coincide; no se sobrescribió.');}
        else await this.store.createUser(this.name,this.email,this.password,'Administrador');
        this.data.initialized=true;await this.save();
        console.log('[auth] Cuenta inicial preparada. ADMIN_PASSWORD ya no es una vía alternativa de acceso.');
      }
      this.ready=true;
    }catch(e){this.ready=false;console.error('[auth] Administración bloqueada:',e.code||e.message);}
  }
  async save(){try{if(this.store.mode==='postgres'){const r=await this.store.pool.query('UPDATE web_auth_state SET estado=$1::jsonb WHERE id=1',[JSON.stringify({...this.data,users:[]})]);if(r.rowCount!==1)throw Error('Estado de seguridad no disponible');}else{mkdirSync(dirname(this.file),{recursive:true,mode:0o700});const tmp=this.file+'.'+randomUUID();writeFileSync(tmp,JSON.stringify(this.data),{mode:0o600,flag:'wx'});renameSync(tmp,this.file);chmodSync(this.file,0o600);}}catch(e){this.ready=false;this.sessions.clear();throw Error('No se pudo guardar el estado de seguridad');}}
  exclusive(fn){const p=this.tail.then(fn);this.tail=p.catch(()=>{});return p;}
  cookie(req){return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(TOKEN+'='))?.slice(TOKEN.length+1)||'';}
  cookieHeader(token,age){return TOKEN+'='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age+(this.secure?'; Secure':'');}
  prune(map){const now=Date.now();for(const [k,v] of map)if(v.expires<=now||v.idle<=now)map.delete(k);}
  guard(ip,key){this.prune(this.attempts);const keys=['ip:'+ip,'account:'+key];if(this.attempts.size>5000)return false;for(const k of keys){const old=this.attempts.get(k);if(old&&old.n>=(k.startsWith('ip:')?20:8))return false;}for(const k of keys){const a=this.attempts.get(k)||{n:0,expires:Date.now()+60000};a.n++;this.attempts.set(k,a);}return true;}
  meta(u){return this.data.accounts[String(u.id_usuario)]||{secret:null,lastStep:-1,recovery:[]};}
  async storeMeta(u,m){this.data.accounts[String(u.id_usuario)]=m;await this.save();}
  revoke(u,except=''){for(const [k,s] of this.sessions)if(String(s.user.id_usuario)===String(u.id_usuario)&&k!==except)this.sessions.delete(k);for(const [k,s] of this.challenges)if(String(s.user.id_usuario)===String(u.id_usuario))this.challenges.delete(k);}
  async auth(req){if(!this.ready)return null;const token=this.cookie(req),s=this.sessions.get(token),now=Date.now();if(!s||s.expires<=now||s.idle<=now){this.sessions.delete(token);return null;}const u=await this.store.findUser(s.user.correo);if(!allowed(u)||String(u.id_usuario)!==String(s.user.id_usuario)||hash(u.password_hash)!==s.fingerprint||Boolean(this.meta(u).secret)!==s.mfa){this.sessions.delete(token);return null;}s.user=safe(u);s.idle=now+IDLE_MS;return s.user;}
  async issue(req,u){this.prune(this.sessions);if(this.sessions.size>=200)return response(503,{error:'Demasiadas sesiones'});this.sessions.delete(this.cookie(req));const token=randomBytes(32).toString('hex'),now=Date.now();this.sessions.set(token,{user:safe(u),fingerprint:hash(u.password_hash),mfa:Boolean(this.meta(u).secret),expires:now+SESSION_MS,idle:now+IDLE_MS});this.store.event(u.correo,'login');return response(200,safe(u),{'Set-Cookie':this.cookieHeader(token,SESSION_MS/1000)});}
  async factor(u,code){const m=this.meta(u);if(!m.secret)return true;let step=null;try{step=matchTotp(this.decryptSecret(m.secret),String(code||''),m.lastStep??-1);}catch{}if(step!==null){await this.storeMeta(u,{...m,lastStep:step});return true;}return this.consumeRecovery(u,code);}
  async consumeRecovery(u,code){const m=this.meta(u),h=recoveryHash(code),i=m.recovery.indexOf(h);if(i<0)return false;await this.storeMeta(u,{...m,recovery:m.recovery.filter((_,n)=>n!==i)});return true;}
  async codes(u,meta=this.meta(u)){const codes=Array.from({length:8},()=>randomBytes(16).toString('hex').toUpperCase().match(/.{4}/g).join('-'));await this.storeMeta(u,{...meta,recovery:codes.map(recoveryHash)});return codes;}
  async reauth(u,b,ip){if(!this.guard(ip,'sensitive:'+u.correo))return false;const password=String(b.currentPassword||'');return password.length<=128&&verifyPassword(password,u.password_hash)&&await this.factor(u,b.code);}
  async route(path,method,req,b,ip){
    if(!this.ready)return response(503,{error:'Administración no disponible; revisa la configuración de seguridad del servidor.'});
    if(method==='POST'&&path==='login'){
      const email=cleanEmail(b.email),password=String(b.password||'');if(!this.guard(ip,'login:'+email))return response(429,{error:'Demasiados intentos. Intenta en un minuto.'});
      if(!validEmail(email)||password.length>128)return deny();const u=await this.store.findUser(email),ok=verifyPassword(password,u?.password_hash||this.dummy)&&allowed(u);if(!ok){await this.store.access(u,ip,false);this.store.event(email,'login_failed');return deny();}
      if(this.meta(u).secret){this.prune(this.challenges);if(this.challenges.size>=200)return response(503,{error:'Intenta más tarde'});const token=randomBytes(32).toString('hex');this.challenges.set(token,{user:safe(u),fingerprint:hash(u.password_hash),ip,expires:Date.now()+300000,tries:0});return response(200,{requires2fa:true,challenge:token});}
      await this.store.access(u,ip,true);return this.issue(req,u);
    }
    if(method==='POST'&&path==='mfa'){
      const token=String(b.challenge||''),c=this.challenges.get(token);
      if(!c||c.expires<=Date.now()||c.ip!==ip||c.tries>=5){this.challenges.delete(token);return deny();}
      if(!this.guard(ip,'mfa:'+c.user.correo))return response(429,{error:'Demasiados intentos'});c.tries++;
      const u=await this.store.findUser(c.user.correo);
      if(!allowed(u)||hash(u.password_hash)!==c.fingerprint||!this.meta(u).secret){this.challenges.delete(token);return deny();}
      if(!await this.factor(u,b.code)){await this.store.access(u,ip,false);return deny();}
      this.challenges.delete(token);await this.store.access(u,ip,true);return this.issue(req,u);
    }
    if(method==='POST'&&path==='recover'){
      const email=cleanEmail(b.email),password=String(b.password||'');if(!this.guard(ip,'recover:'+email))return response(429,{error:'Demasiados intentos'});
      if(!validEmail(email)||!validPassword(password))return bad('Revisa el correo y la contraseña nueva (12 a 128 caracteres).');
      const u=await this.store.findUser(email);if(!allowed(u)||!await this.consumeRecovery(u,b.code))return deny();
      await this.store.updateAccount(u.id_usuario,u.nombre_completo,u.correo,password);await this.save();this.revoke(u);this.store.event(u.correo,'password_recovered');
      return response(200,{ok:true});
    }
    const session=await this.auth(req);if(!session)return response(401,{error:'Inicia sesión'});const u=await this.store.findUser(session.correo),m=this.meta(u);
    if(method==='GET'&&path==='session')return response(200,safe(u));
    if(method==='POST'&&path==='logout'){this.sessions.delete(this.cookie(req));this.store.event(u.correo,'logout');return response(200,{ok:true},{'Set-Cookie':this.cookieHeader('',0)});}
    if(method==='GET'&&path==='account')return response(200,{...safe(u),mfaEnabled:Boolean(m.secret),recoveryCount:m.recovery.length});
    if(method!=='POST')return response(404,{error:'No encontrado'});
    if(path==='account'){const name=String(b.name||'').trim(),email=cleanEmail(b.email),password=String(b.password||'');if(!name||name.length>120||!validEmail(email)||(password&&!validPassword(password)))return bad('Revisa nombre, correo y contraseña (12 a 128 caracteres).');if(!await this.reauth(u,b,ip))return bad('Contraseña actual o código incorrectos, o demasiados intentos.');const existing=await this.store.findUser(email);if(existing&&String(existing.id_usuario)!==String(u.id_usuario))return bad('El correo ya está en uso.');await this.store.updateAccount(u.id_usuario,name,email,password||null);await this.save();this.revoke(u);this.store.event(u.correo,'account_updated');return response(200,{ok:true},{'Set-Cookie':this.cookieHeader('',0)});}
    if(path==='account/mfa/start'){if(m.secret)return bad('La verificación ya está activa.');if(!await this.reauth(u,b,ip))return bad('Contraseña actual incorrecta o demasiados intentos.');const secret=base32(randomBytes(20));this.enrollment.set(String(u.id_usuario),{secret,expires:Date.now()+300000});return response(200,{secret});}
    if(path==='account/mfa/confirm'){if(m.secret)return bad('La verificación ya está activa.');if(!await this.reauth(u,b,ip))return bad('Contraseña actual incorrecta o demasiados intentos.');const pending=this.enrollment.get(String(u.id_usuario));if(!pending||pending.expires<=Date.now())return bad('La clave expiró. Inicia nuevamente.');const step=matchTotp(pending.secret,String(b.code||''));if(step===null)return bad('Código incorrecto.');const codes=await this.codes(u,{secret:this.encryptSecret(pending.secret),lastStep:step});this.enrollment.delete(String(u.id_usuario));const token=this.cookie(req);this.revoke(u,token);const s=this.sessions.get(token);if(s)s.mfa=true;this.store.event(u.correo,'mfa_enabled');return response(200,{codes});}
    if(path==='account/mfa/disable'){if(!m.secret)return bad('La verificación no está activa.');if(!await this.reauth(u,b,ip))return bad('Contraseña o código incorrectos, o demasiados intentos.');await this.storeMeta(u,{...this.meta(u),secret:null,lastStep:-1});this.revoke(u,this.cookie(req));const s=this.sessions.get(this.cookie(req));if(s)s.mfa=false;this.store.event(u.correo,'mfa_disabled');return response(200,{ok:true});}
    if(path==='account/recovery'){if(!await this.reauth(u,b,ip))return bad('Contraseña o código incorrectos, o demasiados intentos.');const codes=await this.codes(u);this.store.event(u.correo,'recovery_rotated');return response(200,{codes});}
    return response(404,{error:'No encontrado'});
  }
}
