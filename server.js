// Luna & Andgel — blind relay. Encrypted payloads are stored, never decrypted here.
// Start: npm install ws && node server.js
'use strict';
const http=require('http'),https=require('https'),fs=require('fs'),path=require('path'),crypto=require('crypto'),{WebSocketServer}=require('ws'),pushConfig=require('./notification-config.js');
const dataDir=process.env.DATA_DIR||__dirname,queueFile=path.join(dataDir,'pending-messages.json'),pubFile=path.join(dataDir,'public-keys.json'),scheduleFile=path.join(dataDir,'scheduled-messages.json');
fs.mkdirSync(dataDir,{recursive:true});
function readJSON(file,fallback){try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch(error){if(error.code==='ENOENT')return fallback;console.error(`Impossible de lire ${file}:`,error.message);throw error}}
function writeJSON(file,data){const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(data));fs.renameSync(tmp,file)}
const pushFile=path.join(dataDir,'push-tokens.json'),pushTokens=readJSON(pushFile,{andgel:[],luna:[]});
let firebaseAdmin=null;
if(process.env.GOOGLE_APPLICATION_CREDENTIALS){
 try{const serviceAccount=JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS,'utf8'));if(!serviceAccount.project_id||!serviceAccount.client_email||!serviceAccount.private_key)throw new Error('Invalid Firebase service-account file');const admin=require('firebase-admin');admin.initializeApp({credential:admin.credential.cert(serviceAccount)});firebaseAdmin=admin}
 catch(error){console.error('[relay] Push notifications disabled:',error.message)}
}
const pushCategories=new Set(Object.keys(pushConfig.categories));
function notifyProfile(who,category){
 const payload=pushConfig.pushPayload(category);
 if(!firebaseAdmin||!payload)return;
 const devices=(pushTokens[who]||[]).filter(device=>device.preferences?.[category]!==false);
 if(!devices.length)return;
 void firebaseAdmin.messaging().sendEachForMulticast({
  tokens:devices.map(device=>device.token),
  ...payload
 }).then(result=>{
  const invalid=new Set();
  result.responses.forEach((response,index)=>{
   if(!response.success&&['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(response.error?.code))invalid.add(devices[index].token);
   else if(!response.success)console.error('[relay] Push delivery failed:',response.error?.message||'unknown error');
  });
  if(invalid.size){pushTokens[who]=devices.filter(device=>!invalid.has(device.token));writeJSON(pushFile,pushTokens)}
 }).catch(error=>console.error('[relay] Push delivery failed:',error.message));
}
const on={},pubs=readJSON(pubFile,{}),queue=readJSON(queueFile,{andgel:[],luna:[]}),schedules=readJSON(scheduleFile,[]);
const authAttempts=new Map();
for(const who of ['andgel','luna'])if(!Array.isArray(queue[who]))queue[who]=[];
const other=w=>w==='andgel'?'luna':'andgel';const isOpen=ws=>Boolean(ws&&ws.readyState===1);
function safeSend(ws,obj){if(isOpen(ws))try{ws.send(JSON.stringify(obj))}catch{}}
function persistQueue(){writeJSON(queueFile,queue)}
function persistSchedules(){writeJSON(scheduleFile,schedules)}
function deliverPending(who){const socket=on[who];if(!isOpen(socket))return;for(const item of queue[who])safeSend(socket,{t:'msg',id:item.id,d:item.d})}
const requestHandler=(req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/'){res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end('Relais Luna & Andgel actif. Utilisez l’application Android pour la messagerie.')}
 if(pathname==='/health'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({ok:true,connected:{andgel:Boolean(isOpen(on.andgel)),luna:Boolean(isOpen(on.luna))},pending:{andgel:queue.andgel.length,luna:queue.luna.length},scheduled:schedules.length,pushConfigured:Boolean(firebaseAdmin),registeredPushDevices:{andgel:(pushTokens.andgel||[]).length,luna:(pushTokens.luna||[]).length}}))}
 res.writeHead(404,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end('Messaging is available in the Android app only.')
};
const tlsKey=process.env.TLS_KEY_FILE,tlsCert=process.env.TLS_CERT_FILE;
if(Boolean(tlsKey)!==Boolean(tlsCert)){console.error('Définis TLS_KEY_FILE et TLS_CERT_FILE ensemble');process.exit(1)}
const srv=tlsKey
 ?https.createServer({key:fs.readFileSync(tlsKey),cert:fs.readFileSync(tlsCert)},requestHandler)
 :http.createServer(requestHandler);
const wss=new WebSocketServer({server:srv,path:'/api/ws',maxPayload:12*1024*1024});
function enqueue(recipient,item){if(queue[recipient].length>=500)return false;queue[recipient].push(item);persistQueue();return true}
function deliverScheduled(){const now=Date.now();for(let i=schedules.length-1;i>=0;i--){const item=schedules[i];if(item.deliverAt>now)continue;
 if(queue[item.recipient].length>=500){item.deliverAt=now+30000;safeSend(on[item.sender],{t:'scheduleDelayed',clientId:item.clientId});continue}
 const message={id:crypto.randomBytes(12).toString('hex'),d:item.d,clientId:item.clientId,scheduled:1};queue[item.recipient].push(message);persistQueue();if(isOpen(on[item.recipient]))safeSend(on[item.recipient],{t:'msg',id:message.id,d:message.d});notifyProfile(item.recipient,'message');safeSend(on[item.sender],{t:'scheduleFired',clientId:item.clientId,deliverAt:item.deliverAt});schedules.splice(i,1);persistSchedules();
 }}
const scheduleTicker=setInterval(deliverScheduled,1000);scheduleTicker.unref?.();
wss.on('connection',ws=>{
 const handshakeTimeout=setTimeout(()=>{if(!ws.who)ws.close(1008,'Profile required')},10000);handshakeTimeout.unref?.();
 ws.on('message',raw=>{let m;try{m=JSON.parse(raw)}catch{return}
 if(m.t==='hi'){
  const address=ws._socket?.remoteAddress||'unknown',attempt=authAttempts.get(address)||{count:0,since:Date.now()};
  if(Date.now()-attempt.since>60000){attempt.count=0;attempt.since=Date.now()}
  attempt.count++;authAttempts.set(address,attempt);
  if(attempt.count>12||!['andgel','luna'].includes(m.who)||typeof m.pub!=='string'||!m.pub||m.pub.length>2048){safeSend(ws,{t:'bad'});ws.close(1008,'Invalid profile');return}
  authAttempts.delete(address);clearTimeout(handshakeTimeout);
  if(ws.who)return;ws.who=m.who;pubs[m.who]=String(m.pub||'');writeJSON(pubFile,pubs);
  if(on[m.who]&&on[m.who]!==ws)on[m.who].close();on[m.who]=ws;const peer=other(m.who);
  safeSend(ws,{t:'peer',pub:pubs[peer]||null,online:isOpen(on[peer]),pushAvailable:Boolean(firebaseAdmin)});if(isOpen(on[peer]))safeSend(on[peer],{t:'presence',online:true});deliverPending(m.who);
 }else if(m.t==='pushRegister'&&ws.who){
  if(typeof m.token!=='string'||m.token.length<32||m.token.length>4096)return;
  const preferences=Object.fromEntries([...pushCategories].map(category=>[category,m.preferences?.[category]!==false]));
  const entries=(pushTokens[ws.who]||[]).filter(device=>device.token!==m.token);
  entries.push({token:m.token,preferences});pushTokens[ws.who]=entries.slice(-3);writeJSON(pushFile,pushTokens);safeSend(ws,{t:'pushRegistered',available:Boolean(firebaseAdmin)});
 }else if(m.t==='pushUnregister'&&ws.who&&typeof m.token==='string'){
  pushTokens[ws.who]=(pushTokens[ws.who]||[]).filter(device=>device.token!==m.token);writeJSON(pushFile,pushTokens);
 }else if(m.t==='msg'&&ws.who){const recipient=other(ws.who),entry={id:crypto.randomBytes(12).toString('hex'),d:String(m.d||''),clientId:String(m.clientId||'')};if(!enqueue(recipient,entry)){safeSend(ws,{t:'queuefull',clientId:entry.clientId});return}safeSend(ws,{t:'accepted',clientId:entry.clientId});if(isOpen(on[recipient]))safeSend(on[recipient],{t:'msg',id:entry.id,d:entry.d});if(pushCategories.has(m.category))notifyProfile(recipient,m.category);
 }else if(m.t==='schedule'&&ws.who){const deliverAt=Number(m.deliverAt),clientId=String(m.clientId||''),d=String(m.d||'');if(!clientId||!d||!Number.isFinite(deliverAt)||deliverAt<Date.now()+5000||deliverAt>Date.now()+30*86400000||schedules.length>=200){safeSend(ws,{t:'scheduleRejected',clientId,reason:'invalid'});return}if(schedules.some(x=>x.sender===ws.who&&x.clientId===clientId)){safeSend(ws,{t:'scheduleAccepted',clientId});return}schedules.push({sender:ws.who,recipient:other(ws.who),clientId,d,deliverAt});persistSchedules();safeSend(ws,{t:'scheduleAccepted',clientId});
 }else if(m.t==='cancelSchedule'&&ws.who){const clientId=String(m.clientId||''),idx=schedules.findIndex(x=>x.sender===ws.who&&x.clientId===clientId);if(idx>=0){schedules.splice(idx,1);persistSchedules();safeSend(ws,{t:'scheduleCanceled',clientId})}
 }else if(m.t==='ack'&&ws.who&&m.id){const who=ws.who,old=queue[who].length;queue[who]=queue[who].filter(x=>x.id!==String(m.id));if(queue[who].length!==old)persistQueue();
 }
 });
 ws.on('close',()=>{clearTimeout(handshakeTimeout);if(ws.who&&on[ws.who]===ws){delete on[ws.who];const peer=other(ws.who);safeSend(on[peer],{t:'presence',online:false})}});
 ws.on('error',err=>console.error('WebSocket client error:',err.message));
});
const port=Number(process.env.PORT)||3000,host='127.0.0.1';
srv.listen(port,host,()=>console.log(`Relais Luna & Andgel prêt sur http://${host}:${port}`));
