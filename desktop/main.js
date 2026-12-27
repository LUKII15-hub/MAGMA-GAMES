'use strict';
const {app,BrowserWindow,dialog,ipcMain,Menu,shell,net,safeStorage}=require('electron');
const fs=require('node:fs/promises'), path=require('node:path'), crypto=require('node:crypto'), {createReadStream}=require('node:fs'), {pathToFileURL}=require('node:url');
let win, origin=null;const DEFAULT_SERVER='https://games.red-gaming.net';const setup=pathToFileURL(path.join(__dirname,'setup.html')).href;
const config=()=>path.join(app.getPath('userData'),'config.json');
const games=()=>path.join(app.getPath('userData'),'downloads');
const savedFile=()=>path.join(app.getPath('userData'),'remembered-sessions.bin');
let sessionQueue=Promise.resolve();
function serialized(fn){const job=sessionQueue.then(fn);sessionQueue=job.catch(()=>{});return job}
function trusted(event,local=false){return event.sender===win?.webContents&&event.senderFrame===win.webContents.mainFrame&&(local&&event.senderFrame.url===setup||origin&&new URL(event.senderFrame.url).origin===origin)}
function validAccountName(n){return typeof n==='string'&&/^[A-Za-z0-9_.-]{3,32}$/.test(n)}
async function encryptionAvailable(){return process.platform==='win32'&&await safeStorage.isAsyncEncryptionAvailable()}
async function getSaved(){if(!await encryptionAvailable())return [];try{const e=await fs.readFile(savedFile());const {result}=await safeStorage.decryptStringAsync(e);const data=JSON.parse(result);return Array.isArray(data)?data.filter(x=>x&&validAccountName(x.name)&&typeof x.origin==='string'&&typeof x.token==='string'&&Number.isFinite(x.expires)&&x.expires>Date.now()/1000).slice(0,30):[]}catch{return []}}
async function setSaved(entries){if(!await encryptionAvailable())return false;const encrypted=await safeStorage.encryptStringAsync(JSON.stringify(entries.slice(0,30)));const temp=savedFile()+'.tmp';await fs.writeFile(temp,encrypted,{mode:0o600});await fs.rename(temp,savedFile());return true}
async function currentAccount(){const r=await win.webContents.session.fetch(origin+'/api/me',{credentials:'include',redirect:'error',cache:'no-store'});if(!r.ok)throw Error('Sitzung nicht verfügbar');return r.json()}
async function sessionCookie(){const cookies=await win.webContents.session.cookies.get({url:origin,name:'magma_session'});return cookies[0]||null}
async function applyCookie(token,expires){await win.webContents.session.cookies.set({url:origin,name:'magma_session',value:token,path:'/',secure:true,httpOnly:true,sameSite:'strict',expirationDate:expires})}
async function removeCookie(){await win.webContents.session.cookies.remove(origin,'magma_session')}
ipcMain.handle('magma:remember-account',(event,name)=>{if(!trusted(event)||!validAccountName(name))throw Error('Unzulässige Anfrage');return serialized(async()=>{if(!await encryptionAvailable())return false;const account=await currentAccount(),cookie=await sessionCookie();if(!account||account.name.toLowerCase()!==name.toLowerCase()||account.must_change_password||!cookie?.expirationDate)return false;const list=await getSaved();return setSaved([{name:account.name,origin,token:cookie.value,expires:cookie.expirationDate},...list.filter(x=>!(x.origin===origin&&x.name.toLowerCase()===name.toLowerCase()))])})});
ipcMain.handle('magma:saved-accounts',event=>{if(!trusted(event))throw Error('Unzulässige Anfrage');return serialized(async()=>(await getSaved()).filter(x=>x.origin===origin).map(x=>x.name))});
ipcMain.handle('magma:restore-account',(event,name)=>{if(!trusted(event)||!validAccountName(name))throw Error('Unzulässige Anfrage');return serialized(async()=>{const list=await getSaved(),entry=list.find(x=>x.origin===origin&&x.name.toLowerCase()===name.toLowerCase());if(!entry)return false;const previous=await sessionCookie();let block=null;try{await applyCookie(entry.token,entry.expires);const account=await currentAccount();if(account&&account.name.toLowerCase()===name.toLowerCase()&&!account.must_change_password)return true;if(!account){const response=await win.webContents.session.fetch(origin+'/api/session-state',{credentials:'include',redirect:'error',cache:'no-store'});if(response.ok){const state=await response.json();if(state.blocked)block={blocked:true,reason:state.reason}}}await setSaved(list.filter(x=>x!==entry));}catch{}await removeCookie();if(previous?.expirationDate&&previous.expirationDate>Date.now()/1000)await applyCookie(previous.value,previous.expirationDate);return block||false})});
ipcMain.handle('magma:forget-account',(event,name)=>{if(!trusted(event)||!validAccountName(name))throw Error('Unzulässige Anfrage');return serialized(async()=>{const list=await getSaved();return setSaved(list.filter(x=>!(x.origin===origin&&x.name.toLowerCase()===name.toLowerCase())))})});
ipcMain.handle('magma:window',(event,action)=>{if(!trusted(event,true))throw Error('Unzulässige Anfrage');if(action==='minimize')win.minimize();else if(action==='toggle'){if(win.isMaximized())win.unmaximize();else win.maximize()}else if(action==='close')win.close();else if(action!=='state')throw Error('Unzulässige Fensteraktion');return !win.isDestroyed()&&win.isMaximized()});

function verifyOrigin(value){const u=new URL(String(value));if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('Eine HTTPS-Serveradresse ohne Pfad ist erforderlich.');return u.origin}
async function connect(value){const candidate=verifyOrigin(value);const res=await net.fetch(candidate+'/api/catalog',{redirect:'error'});if(!res.ok||!Array.isArray(await res.json()))throw Error('Kein erreichbarer MAGMA-GAMES-Server.');origin=candidate;await fs.writeFile(config(),JSON.stringify({origin}));await win.loadURL(origin+'/launcher.html')}
async function digest(file){return await new Promise((resolve,reject)=>{let h=crypto.createHash('sha256');let stream=createReadStream(file);stream.on('data',x=>h.update(x));stream.on('error',reject);stream.on('end',()=>resolve(h.digest('hex')))})}
let downloadHistory=[], historyQueue=Promise.resolve();
const historyFile=()=>path.join(app.getPath('userData'),'download-history.json');
const safeFilename=name=>typeof name==='string'&&/^[A-Za-z0-9][A-Za-z0-9._ -]{0,159}$/.test(name)&&!name.endsWith('.')&&!name.endsWith(' ');
async function loadHistory(){try{const data=JSON.parse(await fs.readFile(historyFile(),'utf8'));downloadHistory=Array.isArray(data)?data.filter(r=>r&&typeof r.id==='string'&&/^[a-f0-9]{32}$/.test(r.rid)&&safeFilename(r.filename)&&validAccountName(r.owner)&&typeof r.origin==='string').slice(0,200).map(r=>({...r,status:['downloading','verifying'].includes(r.status)?'interrupted':r.status})):[]}catch{downloadHistory=[]}}
function persistHistory(){const saved=downloadHistory.filter(r=>r.owner).slice(0,200);historyQueue=historyQueue.catch(()=>{}).then(async()=>{const tmp=historyFile()+'.tmp';await fs.writeFile(tmp,JSON.stringify(saved),{mode:0o600});await fs.rename(tmp,historyFile())});historyQueue.catch(()=>{});}
ipcMain.handle('magma:downloads',async event=>{if(!trusted(event))throw Error('Unzulässige Anfrage');const account=await currentAccount();if(!account)return [];return downloadHistory.filter(r=>r.origin===origin&&r.owner?.toLowerCase()===account.name.toLowerCase()).map(({id,filename,status,received,total,time,error})=>({id,filename,status,received,total,time,error}))});
ipcMain.handle('magma:show-download',async(event,id)=>{if(!trusted(event)||typeof id!=='string')throw Error('Unzulässige Anfrage');const account=await currentAccount();const r=downloadHistory.find(x=>x.id===id&&x.origin===origin&&x.owner?.toLowerCase()===account?.name.toLowerCase()&&x.status==='completed');if(!r)throw Error('Download nicht verfügbar');const file=path.join(games(),r.rid,r.filename);if(!(await fs.stat(file)).isFile())throw Error('Datei nicht gefunden');shell.showItemInFolder(file);return true});
function attachDownloads(){win.webContents.session.on('will-download',(event,item,contents)=>{
 let url;try{url=new URL(item.getURL());if(contents!==win.webContents||url.origin!==origin||!/^\/api\/download\/[a-f0-9]{32}$/.test(url.pathname))throw Error()}catch{event.preventDefault();return}
 const rid=url.pathname.split('/').pop(),filename=item.getFilename();if(!safeFilename(filename)){event.preventDefault();return}
 if(downloadHistory.some(r=>r.rid===rid&&r.origin===origin&&['downloading','verifying'].includes(r.status))){event.preventDefault();return}
 const dir=path.join(games(),rid),file=path.join(dir,filename);
 require('node:fs').mkdirSync(dir,{recursive:true});item.setSavePath(file);
 const record={id:crypto.randomUUID(),rid,filename,origin,owner:null,status:'downloading',received:0,total:item.getTotalBytes(),time:Date.now(),error:''};
 downloadHistory.unshift(record);if(downloadHistory.length>200)downloadHistory.length=200;
 const ownerPromise=currentAccount().then(a=>{if(a)record.owner=a.name;persistHistory()}).catch(()=>{});
 item.on('updated',(_ev,state)=>{record.received=item.getReceivedBytes();record.total=item.getTotalBytes();if(state==='interrupted')record.status='interrupted';else record.status='downloading'});
 item.once('done',async(_ev,status)=>{record.received=item.getReceivedBytes();record.total=item.getTotalBytes();await ownerPromise;if(status!=='completed'){record.status=status==='cancelled'?'cancelled':'interrupted';persistHistory();return}
 record.status='verifying';try{const response=await net.fetch(record.origin+'/api/artifact/'+rid,{redirect:'error'});if(!response.ok)throw Error('Release nicht mehr verfügbar');const meta=await response.json();if(meta.filename!==filename||!(/^[a-f0-9]{64}$/.test(meta.sha256))||await digest(file)!==meta.sha256)throw Error('SHA-256 stimmt nicht überein');record.status='completed'}catch(e){record.status='failed';record.error=e.message;await fs.unlink(file).catch(()=>{})}finally{persistHistory()}});
})}
function create(){win=new BrowserWindow({width:1280,height:820,minWidth:750,minHeight:550,backgroundColor:'#100e13',autoHideMenuBar:true,frame:process.platform!=='win32',title:'MAGMA-GAMES',icon:path.join(__dirname,process.platform==='win32'?'icon.ico':'icon.png'),webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,sandbox:true,nodeIntegration:false,webSecurity:true,allowRunningInsecureContent:false}});win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',(e,url)=>{try{if(url!==setup&&new URL(url).origin!==origin)e.preventDefault()}catch{e.preventDefault()}});win.webContents.on('will-redirect',(e,url)=>{try{if(new URL(url).origin!==origin)e.preventDefault()}catch{e.preventDefault()}});win.webContents.session.setPermissionRequestHandler((_w,_p,callback)=>callback(false));win.webContents.session.setPermissionCheckHandler(()=>false);attachDownloads();for(const kind of ['maximize','unmaximize'])win.on(kind,()=>{if(!win.isDestroyed())win.webContents.send('magma:window-state',win.isMaximized())});Menu.setApplicationMenu(null);win.setMenuBarVisibility(false);fs.readFile(config(),'utf8').then(s=>connect(JSON.parse(s).origin)).catch(()=>connect(DEFAULT_SERVER)).catch(()=>win.loadFile('setup.html'))}
ipcMain.handle('magma:connect',async(event,url)=>{if(event.sender!==win.webContents||event.senderFrame.url!==setup)throw Error('Unzulässige Anfrage');return connect(url)});
ipcMain.handle('magma:open-downloads',async event=>{if(event.sender!==win.webContents||!origin||new URL(event.senderFrame.url).origin!==origin)throw Error('Unzulässige Anfrage');await fs.mkdir(games(),{recursive:true});const error=await shell.openPath(games());if(error)throw Error(error);return true});
app.on('web-contents-created',(_e,c)=>c.on('will-attach-webview',e=>e.preventDefault()));
// A portable launcher has no installer: create/update only our own Desktop shortcut.
async function ensureDesktopShortcut(){
 if(process.platform!=='win32'||!app.isPackaged)return false;
 const target=process.env.PORTABLE_EXECUTABLE_FILE;
 if(!target||!path.isAbsolute(target)||path.extname(target).toLowerCase()!=='.exe')return false;
 try{
  if(!(await fs.stat(target)).isFile())return false;
  const shortcut=path.join(app.getPath('desktop'),'MAGMA-GAMES.lnk'),description='MAGMA-GAMES Launcher';
  let exists=false;try{await fs.access(shortcut);exists=true}catch{}
  if(exists){let previous;try{previous=shell.readShortcutLink(shortcut)}catch{return false}if(previous.description!==description)return false;}
  return shell.writeShortcutLink(shortcut,exists?'update':'create',{target,cwd:path.dirname(target),description,icon:target,iconIndex:0,appUserModelId:'net.magmagames.launcher'});
 }catch{return false}
}
if(process.platform==='win32')app.setAppUserModelId('net.magmagames.launcher');
if(!app.requestSingleInstanceLock())app.quit();else{app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}});app.whenReady().then(async()=>{await loadHistory();create();ensureDesktopShortcut().catch(()=>{})})};app.on('window-all-closed',()=>app.quit());
