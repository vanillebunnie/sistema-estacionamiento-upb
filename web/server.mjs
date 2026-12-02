import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { ParkingSensorSimulator } from '../simulator/src/simulator.js';
import { PLAN, project, configuredPlan, capacityOf, summarize } from './parking.mjs';
import { ParkingSettings } from './parking-settings.mjs';
import { Store } from './store.mjs';
import { Accounts } from './accounts.mjs';
for(const path of ['./.env','../simulator/.env']){try{process.loadEnvFile(fileURLToPath(new URL(path,import.meta.url)));}catch(e){if(e.code!=='ENOENT')throw e;}}
const host=process.env.WEB_HOST||'127.0.0.1',port=Number(process.env.WEB_PORT||8788),id=Number(process.env.NODE_DB_ID||1);
const adminEmail=(process.env.ADMIN_EMAIL||'').trim().toLowerCase(),adminPassword=process.env.ADMIN_PASSWORD||'';
let interval=Number(process.env.CAMERA_INTERVAL_MS||1000);
if(!Number.isInteger(port)||port<1||port>65535||!Number.isInteger(id)||id<1||!Number.isInteger(interval)||interval<1000||interval>300000)throw Error('Configuración inválida: intervalo de 1000 a 300000 ms');
if(adminPassword&&adminPassword.length<12)throw Error('ADMIN_PASSWORD debe tener al menos 12 caracteres');
const assets={ '/':['index.html','text/html; charset=utf-8'],'/index.html':['index.html','text/html; charset=utf-8'],'/admin':['admin.html','text/html; charset=utf-8'],'/upb.png':['upb.png','image/png']};
for(const a of Object.values(assets))a.push(await readFile(new URL('./public/'+a[0],import.meta.url)));
const store=new Store(process.env.DATABASE_URL||'',id);await store.connect();
const secure=process.env.COOKIE_SECURE==='1',adminOrigin=process.env.ADMIN_ORIGIN||'',trustProxy=process.env.TRUST_PROXY==='1';
if(adminOrigin&&(!secure||!trustProxy||!/^https:\/\/[^/]+$/.test(adminOrigin)))throw Error('ADMIN_ORIGIN requiere HTTPS, COOKIE_SECURE=1 y TRUST_PROXY=1');
const accounts=new Accounts(store,{file:process.env.AUTH_STATE_PATH||fileURLToPath(new URL('./.private/auth.json',import.meta.url)),email:adminEmail,password:adminPassword,name:(process.env.ADMIN_NAME||'Cuenta principal').trim().slice(0,120),secure});
await accounts.init();
const parking=new ParkingSettings(store,accounts.file+'.parking.json');await parking.init();
const simulator=new ParkingSensorSimulator({capacity:capacityOf(parking.value),nodeId:id,nodeCode:store.node?.codigo_identificador||process.env.NODE_CODE||'ESP32CAM-UPB-01',intervals:{vehicles:interval,confidence:Number(process.env.CONFIDENCE_INTERVAL_MS||1000),inference:Number(process.env.INFERENCE_INTERVAL_MS||1000),battery:Number(process.env.BATTERY_INTERVAL_MS||5000),wifi:Number(process.env.WIFI_INTERVAL_MS||2000),bluetooth:Number(process.env.BLUETOOTH_INTERVAL_MS||2000)}});
let state=null,lastRecord=null,mode=!parking.ready?'paused':store.node?.estado_operativo==='mantenimiento'?'maintenance':store.node?.estado_operativo==='inactivo'?'paused':'active',notice='',timer=null,queue=Promise.resolve(),pending=0,controlling=false;
let thresholds={battery:3.45,wifi:-78};const activeAlerts=new Set();let slotEvents=[];
function publish(r){if(mode!=='active')return;const previous=state;state=project(r,state,Math.random,interval,parking.value);lastRecord=r;if(previous)for(const s of state.slots){const p=previous.slots.find(x=>x.id===s.id);if(p&&p.enabled&&s.enabled&&p.occupied!==s.occupied)slotEvents.unshift({id:s.id,occupied:s.occupied,at:state.updatedAt});}slotEvents=slotEvents.slice(0,200);const alerts=[['bateria_baja',r.voltaje_bateria<=thresholds.battery,'Nivel bajo de batería'],['senal_debil',r.rssi_wifi<=thresholds.wifi,'Señal Wi-Fi débil']];if(pending<10){pending++;queue=queue.then(async()=>{await store.save(r);for(const [type,on,desc] of alerts){if(on&&!activeAlerts.has(type)){await store.alert(type,desc);activeAlerts.add(type);}if(!on)activeAlerts.delete(type);}}).catch(()=>{store.error='No se pudo registrar una incidencia';}).finally(()=>pending--);}else{store.error='Escrituras pendientes: se omitió una muestra';}}
simulator.on('record',publish);if(mode==='active')simulator.start();
// Hashes de los scripts exactos: sin unsafe-inline para JavaScript.
const scriptHashes=[...new Set(Object.values(assets).filter(a=>a[1].startsWith('text/html')).flatMap(a=>[...a[2].toString('utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>"'sha256-"+createHash('sha256').update(m[1]).digest('base64')+"'")))].join(' ');
const base={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'self'; script-src "+scriptHashes+"; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",...(adminOrigin?{'Strict-Transport-Security':'max-age=31536000'}:{})};
function adminTransport(req,ip){
  const loopback=ip==='127.0.0.1'||ip==='::1'||ip==='::ffff:127.0.0.1';
  if(!loopback)return false;
  const forwarded=req.headers['x-forwarded-proto'];
  const expected=adminOrigin||'http://'+req.headers.host;
  if(adminOrigin){if(!trustProxy||forwarded!=='https')return false;}
  else if(forwarded||req.headers['x-forwarded-host']||! /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host||''))return false;
  if(req.headers.origin&&req.headers.origin!==expected)return false;
  return req.headers['sec-fetch-site']!=='cross-site';
}
function json(res,status,data,extra={}){res.writeHead(status,{...base,'Content-Type':'application/json; charset=utf-8',...extra});res.end(JSON.stringify(data));}
function publicState(){const slots=configuredPlan(parking.value).map(s=>({...s,occupied:null}));const data=state||{...summarize(slots),slots,updatedAt:null};const live=mode==='active'&&state&&Date.now()-Date.parse(state.updatedAt)<=state.staleAfterMs;return {...data,...(!live?{available:null,occupied:null,change:null,slots:data.slots.map(s=>({...s,occupied:null}))}:{}),mode,notice:!parking.ready?'Configuración del estacionamiento no disponible.':mode==='maintenance'?'El sistema de monitoreo está en mantenimiento.':mode==='restarting'?'El sistema se está reiniciando.':mode==='paused'?'El monitoreo está temporalmente detenido.':notice};}
async function body(req){let s='';for await(const b of req){s+=b;if(s.length>16000)throw Error('Solicitud demasiado grande');}const value=JSON.parse(s||'{}');if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Solicitud inválida');return value;}
const date=v=>{if(!v)return null;const d=new Date(v);if(!Number.isFinite(+d))throw Error('Fecha inválida');return d.toISOString();};
async function control(b,u){if(!parking.ready)throw Error('Configuración de cajones no disponible');if(controlling||mode==='restarting')throw Error('Hay una operación en curso');controlling=true;try{const action=b.action;if(!['pause','resume','maintenance','restart','configure'].includes(action))throw Error('Acción inválida');const nextInterval=action==='configure'?Number(b.seconds)*1000:interval;if(!Number.isInteger(nextInterval)||nextInterval<1000||nextInterval>300000)throw Error('Frecuencia: 1 a 300 segundos');const next=action==='pause'?'paused':action==='maintenance'?'maintenance':action==='resume'?'active':action==='restart'?'restarting':mode;
  const wasActive=mode==='active';simulator.stop();await queue;try{await store.setNode(next==='active'?'activo':next==='maintenance'?'mantenimiento':'inactivo',nextInterval/1000);}catch(e){if(wasActive)simulator.start();throw e;}
  mode=next;interval=nextInterval;if(action==='configure'){thresholds={battery:Number(b.battery),wifi:Number(b.wifi)};notice=String(b.notice||'').trim().slice(0,160);simulator.configure({intervals:{vehicles:interval,confidence:Number(process.env.CONFIDENCE_INTERVAL_MS||1000),inference:Number(process.env.INFERENCE_INTERVAL_MS||1000),battery:Number(process.env.BATTERY_INTERVAL_MS||5000),wifi:Number(process.env.WIFI_INTERVAL_MS||2000),bluetooth:Number(process.env.BLUETOOTH_INTERVAL_MS||2000)}});}store.event(u.correo,action,action==='configure'?`Frecuencia ${interval/1000} s`:mode);
  if(action==='restart'){state=null;lastRecord=null;timer=setTimeout(async()=>{try{await store.setNode('activo',interval/1000);simulator.reset();mode='active';simulator.start();store.event(u.correo,'restart_complete');}catch{mode='paused';store.error='No se pudo completar el reinicio';}},2500);}else if(mode==='active')simulator.start();return publicState();
}finally{controlling=false;}}
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost'),path=url.pathname,method=req.method,ip=req.socket.remoteAddress||'127.0.0.1';if(['GET','HEAD'].includes(method)&&assets[path]){const a=assets[path];res.writeHead(200,{...base,'Content-Type':a[1]});return res.end(method==='HEAD'?undefined:a[2]);}if(method==='GET'&&path==='/api/availability')return json(res,200,publicState());if(!path.startsWith('/api/admin/'))return json(res,404,{error:'No encontrado'});
if(!adminTransport(req,ip))return json(res,403,{error:'La administración requiere acceso local o HTTPS configurado.'});
if(method==='POST'&&(req.headers['x-upb-request']!=='1'||!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')))return json(res,403,{error:'Solicitud no autorizada'});
const route=path.slice('/api/admin/'.length);
if(['login','mfa','recover','session','logout','account','account/mfa/start','account/mfa/confirm','account/mfa/disable','account/recovery'].includes(route)){
  const payload=method==='POST'?await body(req):{};
  const result=await accounts.exclusive(()=>accounts.route(route,method,req,payload,ip));
  return json(res,result.status,result.data,result.headers);
}
const u=await accounts.auth(req);if(!u)return json(res,401,{error:'Inicia sesión'});const admin=u.nombre_perfil==='Administrador';
if(method==='GET'&&path==='/api/admin/status')return json(res,200,{public:publicState(),record:lastRecord,interval:interval/1000,thresholds,notice,db:{mode:store.mode,error:store.error,saved:store.saved,lastSaved:store.lastSaved,node:store.node},slotEvents,events:store.events,alerts:await store.listAlerts(),nodeCode:simulator.options.nodeCode});
if(method==='GET'&&path==='/api/admin/history'){const from=date(url.searchParams.get('from')),to=date(url.searchParams.get('to'));if(from&&to&&from>to)return json(res,400,{error:'Periodo inválido'});return json(res,200,{rows:await store.history(from,to),mode:store.mode});}
if(method==='GET'&&path==='/api/admin/catalog')return json(res,200,{plan:publicState().slots,capacity:capacityOf(parking.value),configReady:parking.ready});
if(method==='POST'&&path==='/api/admin/ack'){if(store.mode==='error')return json(res,503,{error:'PostgreSQL no está conectado'});const b=await body(req);await store.acknowledge(b.id);store.event(u.correo,'alert_ack',String(b.id));return json(res,200,{ok:true});}
if(!admin)return json(res,403,{error:'Se requiere perfil Administrador'});
if(method==='POST'&&path==='/api/admin/parking'){
 const b=await body(req);
 if(!PLAN.some(s=>s.id===b.id&&s.kind!=='ramp')||!['general','reserved'].includes(b.kind)||typeof b.enabled!=='boolean')return json(res,400,{error:'Cajón o configuración inválidos. La rampa no se puede modificar.'});
 if(!parking.ready)return json(res,503,{error:'Configuración de cajones no disponible'});
 if(controlling||mode==='restarting')return json(res,409,{error:'Hay una operación en curso'});
 controlling=true;const wasActive=mode==='active';simulator.stop();
 try{
  await queue;
  // Revalidar identidad y permisos tras esperar operaciones pendientes.
  const current=await accounts.auth(req);if(current?.nombre_perfil!=='Administrador')return json(res,403,{error:'Se requiere perfil Administrador'});
  const next={...parking.value,[b.id]:{kind:b.kind,enabled:b.enabled}};
  await parking.save(next);
  simulator.configure({capacity:capacityOf(next)});
  if(lastRecord){state=project(simulator.snapshot(),state,Math.random,interval,next,true);lastRecord=simulator.snapshot();}
  store.event(current.correo,'parking_config',b.id+' · '+(b.kind==='general'?'General':'Administrativo')+' · '+(b.enabled?'Habilitado':'Deshabilitado'));
 }finally{controlling=false;if(wasActive)simulator.start();}
 return json(res,200,publicState());
}
if(method==='POST'&&path==='/api/admin/control'){const b=await body(req);if(b.action==='configure'&&(!Number.isFinite(Number(b.battery))||Number(b.battery)<0||Number(b.battery)>5||!Number.isFinite(Number(b.wifi))||Number(b.wifi)<-127||Number(b.wifi)>0))return json(res,400,{error:'Umbrales inválidos'});return json(res,200,await control(b,u));}
if(method==='GET'&&path==='/api/admin/users')return json(res,200,await store.listUsers());
if(method==='POST'&&path==='/api/admin/users'){if(store.mode==='error')return json(res,503,{error:'PostgreSQL no está conectado'});const b=await body(req);if(b.id!=null){if(String(b.id)===String(u.id_usuario))return json(res,400,{error:'No puedes desactivar tu propia cuenta'});await accounts.exclusive(async()=>{await store.setUser(b.id,b.active===true);if(store.mode==='memory')await accounts.save();});store.event(u.correo,'user_status',String(b.id));}else{const name=String(b.name||'').trim(),email=String(b.email||'').trim().toLowerCase(),password=String(b.password||'');if(!name||name.length>120||!/^\S+@\S+\.\S+$/.test(email)||email.length>100||password.length<12||password.length>128||!['Administrador','Operador','Consulta'].includes(b.role))return json(res,400,{error:'Revisa los datos; contraseña mínima de 12 caracteres'});await accounts.exclusive(async()=>{await store.createUser(name,email,password,b.role);if(store.mode==='memory')await accounts.save();});store.event(u.correo,'user_create',email);}return json(res,200,{ok:true});}
return json(res,404,{error:'No encontrado'});
}catch(e){console.error('[admin]',e.code||e.name);const known=['Hay una operación en curso','Acción inválida','Frecuencia: 1 a 300 segundos','PostgreSQL no está conectado','Fecha inválida','Solicitud inválida','Solicitud demasiado grande','Correo ya registrado','Perfil inexistente'];return json(res,400,{error:known.includes(e.message)?e.message:'No se pudo completar la operación.'});}});
server.requestTimeout=15000;server.headersTimeout=10000;server.maxHeadersCount=80;
server.listen(port,host,()=>console.log(`UPB: http://${host}:${port} | Administración: /admin | Base: ${store.mode}`));
// Puerto opcional de consulta exclusivamente pública: nunca comparte rutas de administración.
const publicHost=(process.env.WEB_PUBLIC_HOST||'').trim(),publicPort=Number(process.env.WEB_PUBLIC_PORT||8790);
let publicServer=null;
if(publicHost){
 if(!Number.isInteger(publicPort)||publicPort<1||publicPort>65535||publicPort===port)throw Error('WEB_PUBLIC_PORT debe ser un puerto válido distinto de WEB_PORT');
 const publicPaths=new Set(['/','/index.html','/upb.png']);
 publicServer=http.createServer((req,res)=>{
  const path=(req.url||'').split('?')[0],method=req.method;
  if((method==='GET'||method==='HEAD')&&publicPaths.has(path)){
   const a=assets[path];res.writeHead(200,{...base,'Content-Type':a[1]});return res.end(method==='HEAD'?undefined:a[2]);
  }
  if(method==='GET'&&path==='/api/availability')return json(res,200,publicState());
  return json(res,404,{error:'No encontrado'});
 });
 publicServer.requestTimeout=15000;publicServer.headersTimeout=10000;publicServer.maxHeadersCount=80;
 publicServer.on('error',e=>console.error('[public] No se pudo abrir la consulta pública:',e.code||e.name));
 publicServer.listen(publicPort,publicHost,()=>console.log('Consulta pública: http://'+publicHost+':'+publicPort));
}

for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{clearTimeout(timer);simulator.stop();publicServer?.close();await queue;await store.close();server.close(()=>process.exit(0));});
