'use strict';
const $=s=>document.querySelector(s), main=$('#main'), dlg=$('#dialog'), modal=$('#modal');
let account=null, page='home', catalog=[], owned=[], library=[], refreshTimer,studioMode='choose';
let storeQuery='',storePlatform='all',storeSort=null,featuredIndex=0;
let platformConfig={max_upload:268435456,platform_max_upload:100000000000,payments_available:false};
const stateNames={awaiting:'Upload ausstehend',uploading:'Wird hochgeladen',queued:'Prüfung geplant',scanning:'Sicherheitsprüfung läuft',ready:'Bereit zum Veröffentlichen',blocked:'Datei gesperrt',published:'Veröffentlicht',revoked:'Zurückgezogen'};
const platforms={windows:'Windows',linux:'Linux',macos:'macOS',android:'Android',ios:'iOS',other:'Sonstige'};
function elem(tag,attrs={},children=[]){let e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(v!==null&&v!==undefined)e.setAttribute(k,v)}for(const c of children){if(c!==null&&c!==undefined)e.append(typeof c==='string'?document.createTextNode(c):c)}return e}
const btn=(text,fn,cls='')=>elem('button',{text,onclick:fn,class:cls,type:'button'});
const message=(text)=>{let t=$('#toast');t.textContent=text;t.classList.add('show');clearTimeout(t._timer);t._timer=setTimeout(()=>t.classList.remove('show'),4000)};
async function api(url,method='GET',body){let o={method,credentials:'same-origin'};if(body!==undefined){if(body instanceof Blob)o.body=body;else{o.headers={'Content-Type':'application/json'};o.body=JSON.stringify(body)}}let r=await fetch('/api'+url,o);if(!r.ok){let raw=await r.text(),msg;try{msg=JSON.parse(raw).detail}catch{msg=raw}if(msg?.code==='ACCOUNT_BLOCKED')window.MagmaSession?.show(msg.reason,false);if(r.status===401)window.MagmaSession?.check();throw Error(typeof msg==='string'?msg:'Anfrage fehlgeschlagen: '+r.status)}return r.json()}
function error(e){message(e.message||'Fehler')}
function fmt(s){return new Date(s+'T12:00:00').toLocaleDateString('de-DE',{day:'numeric',month:'long',year:'numeric'})}
function size(n){return n>=1e9?(n/1e9).toFixed(2)+' GB':n>=1e6?(n/1e6).toFixed(1)+' MB':(n/1000).toFixed(1)+' KB'}
function image(url,cls=''){return url?elem('img',{src:url,alt:'',class:cls}):null}
function titleBar(t,action){return elem('div',{class:'section-head'},[elem('h2',{text:t}),action])}
function price(g){return g.price_cents?new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(g.price_cents/100):'Kostenlos'}
function card(g,lib=false){
 const art=elem('div',{class:'game-art'+(g.banner?'':' brand-art')},[image(g.banner),(g.banner?null:elem('span',{class:'mark',text:'M'})),image(g.logo,'game-logo')]);
 return elem('article',{class:'game'},[art,elem('div',{class:'game-body'},[
  elem('div',{class:'game-heading'},[elem('h3',{text:g.title}),elem('span',{class:'game-price',text:price(g)})]),
  elem('div',{class:'muted tiny game-date',text:'Release: '+fmt(g.release_date)}),
  elem('p',{class:'muted game-description',text:g.description.slice(0,120)+(g.description.length>120?'…':'')}),
  elem('div',{class:'game-platforms'},[...new Set(g.releases.map(r=>r.platform))].map(x=>elem('span',{class:'pill',text:platforms[x]||x}))),
  elem('div',{class:'actions'},[btn('Zum Spiel',()=>showGame(g)),lib?btn('Entfernen',async()=>{try{await api('/library/'+g.id,'DELETE');await render()}catch(e){error(e)}},'ghost small'):null])
 ])]);
}
function listing(games,lib=false,emptyText=null){return games.length?elem('div',{class:'grid'},games.map(g=>card(g,lib))):elem('div',{class:'empty empty-store'},[elem('img',{src:'/icon.png',alt:'',class:'empty-icon'}),elem('p',{text:emptyText||(lib?'Deine Bibliothek ist leer. Füge Spiele aus dem Store hinzu.':'Noch keine veröffentlichten Spiele. Im Developer Studio kannst du dein erstes Spiel einreichen.')}),lib?btn('Store entdecken',()=>go('store'),'outline'):null])}
function hero(g){return elem('section',{class:'hero'+(g?.banner?'':' brand-hero')},[g?image(g.banner,'cover'):null,elem('div',{class:'hero-content'},[g?image(g.logo,'logo-img'):null,elem('span',{class:'eyebrow',text:g?'Im Rampenlicht · '+fmt(g.release_date):'Dein Gaming-Zuhause'}),elem('h1',{text:g?g.title:'MAGMA GAMES'}),elem('p',{text:g?g.description.slice(0,250):'Entdecke neue Spiele, erweitere deine Bibliothek oder veröffentliche dein eigenes Spiel.'}),elem('div',{class:'actions'},[btn(g?'Spiel ansehen':'Store entdecken',()=>g?showGame(g):go('store')),btn('Developer Studio',()=>go('studio'),'outline')])])])}
function renderHome(){
 const featured=catalog.slice(0,5), wrap=elem('div',{class:'featured-wrap'});
 const draw=()=>{const g=featured[featuredIndex%Math.max(1,featured.length)],h=hero(g);if(featured.length>1){let prev=btn('‹',()=>{featuredIndex=(featuredIndex+featured.length-1)%featured.length;draw()},'outline small'),next=btn('›',()=>{featuredIndex=(featuredIndex+1)%featured.length;draw()},'outline small');prev.setAttribute('aria-label','Vorheriges Spiel');next.setAttribute('aria-label','Nächstes Spiel');h.append(elem('div',{class:'featured-controls'},[prev,elem('span',{text:(featuredIndex%featured.length+1)+' / '+featured.length}),next]))}wrap.replaceChildren(h)};draw();
 main.replaceChildren(wrap,titleBar('Neu im Store',btn('Alle Spiele',()=>go('store'),'outline small')),listing(catalog));
}
function renderStore(){
 const select=(name,options,value)=>{let e=elem('select',{'aria-label':name},options.map(([value,text])=>elem('option',{value,text})));e.value=value;return e};
 const ps=select('Plattform filtern',[['all','Alle Plattformen'],...Object.entries(platforms)],storePlatform),ss=select('Spiele sortieren',[['latest','Neueste zuerst'],['name','Name A–Z'],['oldest','Älteste zuerst']],storeSort||MagmaPreferences.get().sort);
 const count=elem('h2'),out=elem('div');const draw=()=>{let games=catalog.filter(g=>(g.title+' '+g.description).toLowerCase().includes(storeQuery.trim().toLowerCase())&&(storePlatform==='all'||g.releases.some(r=>r.platform===storePlatform)));if(ss.value==='name')games.sort((a,b)=>a.title.localeCompare(b.title,'de'));else if(ss.value==='oldest')games.sort((a,b)=>a.release_date.localeCompare(b.release_date));else games.sort((a,b)=>b.release_date.localeCompare(a.release_date));count.textContent=games.length+' '+(games.length===1?'Spiel':'Spiele');out.replaceChildren(listing(games,false,catalog.length?'Keine Spiele entsprechen deiner Suche.':null))};
 ps.onchange=()=>{storePlatform=ps.value;draw()};ss.onchange=()=>{storeSort=ss.value;draw()};
 main.replaceChildren(elem('h1',{text:'Store'}),elem('div',{class:'store-toolbar'},[count,elem('div',{class:'store-filters'},[ps,ss,btn('Filter zurücksetzen',()=>{storeQuery='';$('#global-query').value='';storePlatform='all';storeSort=null;ps.value='all';ss.value=MagmaPreferences.get().sort;draw()},'outline small')])]),out);draw();
}
function showGame(g){
  const files=g.releases.map(r=>elem('div',{class:'file'},[
    elem('div',{},[
      elem('strong',{text:r.filename}),
      elem('div',{class:'muted tiny',text:(platforms[r.platform]||r.platform)+' · '+r.version+' · '+size(r.size)}),
      elem('code',{text:'SHA-256: '+r.sha256})
    ]),
    elem('a',{href:'/api/download/'+r.id,class:'button',text:'Download',download:r.filename,onclick:()=>{if(window.magmaDesktop?.listDownloads)setTimeout(()=>{if(dlg.open)dlg.close();go('downloads')},200)}})
  ]));
  modal.replaceChildren(...[
    elem('div',{class:'detail-heading'},[image(g.logo,'mod-game-logo'),elem('h2',{text:g.title}),elem('span',{class:'game-price',text:price(g)})]),image(g.banner,'detail-banner'),
    elem('p',{class:'muted',text:'Release: '+fmt(g.release_date)}),
    elem('p',{text:g.description}),
    btn('Zur Bibliothek hinzufügen',async()=>{try{if(!account){showLogin();return}await api('/library/'+g.id,'POST');message('Zur Bibliothek hinzugefügt')}catch(e){error(e)}},'ghost'),
    btn('♡ Zur Wunschliste hinzufügen',async()=>{try{if(!account){showLogin();return}await api('/wishlist/'+g.id,'POST');message('Zur Wunschliste hinzugefügt')}catch(e){error(e)}},'ghost'),
    elem('h3',{text:'Downloads'}),elem('div',{class:'files'},files)
  ].filter(Boolean));if(!dlg.open)dlg.showModal();
}
function showLogin(register=false){const n=elem('input',{required:'',autocomplete:'username',minlength:3,maxlength:32}), p=elem('input',{required:'',type:'password',minlength:register?10:1,maxlength:128,autocomplete:register?'new-password':'current-password'});const f=elem('form',{},[elem('label',{},['Benutzername',n]),elem('label',{},['Passwort',p]),elem('button',{type:'submit',text:register?'Registrieren':'Anmelden'}),btn(register?'Bereits ein Konto?':'Konto erstellen',()=>showLogin(!register),'ghost')]);f.addEventListener('submit',async e=>{e.preventDefault();try{account=await api(register?'/register':'/login','POST',{name:n.value,password:p.value});window.MagmaSession?.watch();dlg.close();await render()}catch(e){error(e)}});modal.replaceChildren(elem('h2',{text:register?'Konto erstellen':'Anmelden'}),f);if(!dlg.open)dlg.showModal()}
$('#account').onclick=()=>{if(!account){showLogin();return}modal.replaceChildren(elem('h2',{text:account.name}),elem('p',{text:account.admin?'Administrator':'Benutzerkonto',class:'muted'}),...(window.magmaDesktop?[btn('Konto wechseln',()=>location.assign('/launcher.html'),'outline')]:[]),btn('Abmelden',async()=>{try{const name=account.name;await api('/logout','POST');await window.magmaDesktop?.forgetAccount?.(name).catch(()=>{});account=null;dlg.close();if(window.magmaDesktop)location.assign('/launcher.html');else go('home')}catch(e){error(e)}}));dlg.showModal()}
function input(label,attrs,cls=''){const e=elem(attrs.type==='textarea'?'textarea':attrs.tag||'input',Object.fromEntries(Object.entries(attrs).filter(([k,v])=>k!=='tag'&&v!=='textarea')));return [elem('label',{class:cls},[label,e]),e]}
function priceFields(g=null){
 const [typeLabel,type]=input('Verkaufsmodell',{tag:'select'});type.append(elem('option',{value:'free',text:'Kostenlos'}),elem('option',{value:'paid',text:'Kostenpflichtig'}));
 const [priceLabel,price]=input('Preis in Euro',{type:'number',min:'0.01',max:'10000',step:'0.01',placeholder:'4.99'});
 const notice=elem('p',{class:'muted tiny wide',text:'Für kostenpflichtige Spiele ist ein verbundenes Händlerkonto (z. B. PayPal) nötig. Zahlungsabwicklung noch nicht eingerichtet; Veröffentlichung bleibt bis dahin gesperrt.'});
 type.value=g?.price_cents?'paid':'free';if(g?.price_cents)price.value=(g.price_cents/100).toFixed(2);
 const change=()=>{priceLabel.hidden=type.value!=='paid';price.required=type.value==='paid';notice.hidden=type.value!=='paid'};
 type.onchange=change;change();return {nodes:[typeLabel,priceLabel,notice],value:()=>type.value==='paid'?Math.round(Number(price.value)*100):0};
}
function gameFields(g=null){
 const [lt,t]=input('Spielname',{required:'',maxlength:100,placeholder:'Name deines Spiels'}),[ld,d]=input('Beschreibung',{type:'textarea',maxlength:4000},'wide'),[lr,r]=input('Veröffentlichungsdatum',{type:'date',required:''}),[ll,l]=input('Logo (PNG/JPG/WEBP)',{type:'file',accept:'image/png,image/jpeg,image/webp'}),[lb,b]=input('Banner (PNG/JPG/WEBP)',{type:'file',accept:'image/png,image/jpeg,image/webp'});
 if(g){t.value=g.title;d.value=g.description;r.value=g.release_date;if(g.logo)ll.append(elem('img',{src:g.logo,class:'mod-game-logo',alt:'Aktuelles Logo'}));if(g.banner)lb.append(elem('img',{src:g.banner,class:'detail-banner',alt:'Aktuelles Banner'}))}else r.value=new Date().toISOString().slice(0,10);
 const pricing=priceFields(g);
 return {nodes:[lt,lr,ld,ll,lb,...pricing.nodes],value:()=>({title:t.value,description:d.value,release_date:r.value,price_cents:pricing.value()}),images:[['logo',l],['banner',b]]};
}
function releaseFields(forced=null){
 const [lv,v]=input('Version',{required:'',placeholder:'1.0.0',maxlength:40,value:'1.0.0'});
 const ps=elem('select',{},Object.entries(platforms).map(([k,val])=>elem('option',{value:k,text:val})));ps.value='windows';
 const target=elem('select',{},[elem('option',{value:'original',text:'Vorhandene Datei veröffentlichen'}),elem('option',{value:'exe',text:'Windows-ZIP → EXE-Installer'})]);
 const [lf,f]=input('Spieldatei',{type:'file',required:'',accept:'.exe,.msi,.zip,.apk,.ipa,.deb,.rpm,.appimage,.dmg,.pkg'},'wide');
 const [le,en]=input('EXE-Startdatei in der ZIP',{placeholder:'Game.exe',maxlength:200},'wide');
 const platformLabel=elem('label',{},['Plattform',ps]),targetLabel=elem('label',{},['Dateityp / Builder',target]);
 if(forced) {target.value=forced;targetLabel.hidden=true}
 const refresh=()=>{const builder=target.value==='exe';le.hidden=!builder;en.required=builder;ps.disabled=builder;if(builder)ps.value='windows';f.accept=builder?'.zip':'.exe,.msi,.zip,.apk,.ipa,.deb,.rpm,.appimage,.dmg,.pkg';lf.firstChild.textContent=builder?'Windows-Spiel als ZIP':'Spieldatei (z. B. EXE, APK, IPA oder DEB)'};
 target.onchange=refresh;refresh();
 return {nodes:[lv,platformLabel,targetLabel,lf,le,elem('p',{class:'muted tiny wide',text:'Aktuelles Upload- und Prüfmaximum: '+size(platformConfig.max_upload)+'. Jede Version wird geprüft, bevor sie veröffentlicht werden kann.'})],file:f,meta:()=>({version:v.value,platform:ps.value,filename:f.files[0]?.name||'',target:target.value,entry:en.value})};
}
function validateUpload(file){if(!file||!file.size)throw Error('Bitte eine nicht leere Datei auswählen.');if(file.size>platformConfig.max_upload)throw Error('Die Datei überschreitet das aktuelle Limit von '+size(platformConfig.max_upload)+'.');if(!/^[A-Za-z0-9][A-Za-z0-9._ -]{0,159}$/.test(file.name))throw Error('Bitte einen Dateinamen ohne Sonderzeichen verwenden.')}
async function uploadRelease(gid,fields){let file=fields.file.files[0];validateUpload(file);const r=await api('/games/'+gid+'/releases','POST',fields.meta());await api('/releases/'+r.id+'/upload','PUT',file)}
function gameForm(g=null,mode='publish'){
 const fields=gameFields(g), release=(!g?releaseFields(mode==='builder'?'exe':'original'):null), submit=elem('button',{type:'submit',text:g?'Änderungen speichern':mode==='builder'?'ZIP hochladen & EXE bauen':'Spiel hochladen & automatisch prüfen'});
 const form=elem('form',{class:'form-grid'},[...fields.nodes,...(release?[elem('h2',{class:'wide',text:mode==='builder'?'Windows-EXE erstellen':'Erste Spielversion'}),...release.nodes]:[]),elem('div',{class:'wide'},[submit])]);
 let gid=g?.id||null;
 form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;const original=submit.textContent;submit.textContent='Wird gespeichert…';try{
   if(release)validateUpload(release.file.files[0]);const data=fields.value();
   if(gid)await api('/games/'+gid,'PUT',data);else gid=(await api('/games','POST',data)).id;
   for(const [kind,field] of fields.images)if(field.files[0])await api('/games/'+gid+'/image/'+kind,'PUT',field.files[0]);
   if(release){submit.textContent='Datei wird hochgeladen…';await uploadRelease(gid,release)}
   message(release?'Upload abgeschlossen – Prüfung geplant.':'Spiel gespeichert.');if(dlg.open)dlg.close();studioMode='choose';if(page==='studio')await render();
 }catch(err){if(!g&&gid){message('Spielentwurf gespeichert. '+err.message+' – Du kannst den Upload unter Veröffentlichungen fortsetzen.');studioMode='choose';if(page==='studio')await render();}else error(err)}finally{submit.disabled=false;submit.textContent=original}};
 return form;
}
function releaseForm(g,mode=null){
 const fields=releaseFields(mode),submit=elem('button',{type:'submit',text:mode==='exe'?'EXE bauen & prüfen':'Upload & automatisch prüfen'}),form=elem('form',{class:'form-grid'},[...fields.nodes,elem('div',{class:'wide'},[submit])]);
 form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{submit.textContent='Upload läuft…';await uploadRelease(g.id,fields);message('Upload abgeschlossen – Prüfung geplant.');await render()}catch(err){error(err);await render()}finally{submit.disabled=false;submit.textContent='Upload & automatisch prüfen'}};return form;
}
function retryUpload(r){
 const [label,file]=input('Datei erneut auswählen: '+r.filename,{type:'file',required:'',accept:'.'+r.filename.split('.').pop()}),submit=elem('button',{type:'submit',text:'Upload fortsetzen'}),form=elem('form',{class:'retry-upload'},[label,submit]);
 form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{const f=file.files[0];validateUpload(f);if(f.name!==r.filename)throw Error('Bitte die Datei mit dem ursprünglichen Dateinamen auswählen.');await api('/releases/'+r.id+'/upload','PUT',f);message('Upload abgeschlossen – Prüfung geplant.');await render()}catch(err){error(err)}finally{submit.disabled=false}};return form;
}
function releaseRow(r,g){
 const available=r.state==='ready'&&!g?.blocked&&!g?.price_cents;
 return elem('div',{class:'release'},[
   elem('div',{class:'release-head'},[elem('strong',{text:r.filename+' · '+r.version+' · '+(platforms[r.platform]||r.platform)}),elem('span',{class:'status '+r.state,text:stateNames[r.state]||r.state})]),
   ['queued','scanning'].includes(r.state)?elem('div',{class:'scan-progress',role:'status'},[elem('span'),elem('span',{class:'muted tiny',text:r.state==='queued'?'In der Warteschlange':'Dateien und Archive werden auf Schadsoftware geprüft …'})]):null,
   ...r.findings.map(x=>elem('div',{class:'report'},[elem('strong',{text:'Betroffene Datei: '+x.file}),elem('p',{text:'Grund: '+x.reason})])),
   r.ai_summary?elem('p',{class:'muted tiny',text:'Prüf-Assistent: '+r.ai_summary}):null,r.sha?elem('code',{text:'SHA-256: '+r.sha}):null,
   r.state==='awaiting'?retryUpload(r):null,
   r.state==='ready'&&g?.price_cents?elem('p',{class:'muted tiny',text:'Veröffentlichung wartet auf Zahlungsanbindung.'}):null,
   elem('div',{class:'actions'},[available?btn('Veröffentlichen',async()=>{try{await api('/releases/'+r.id+'/publish','POST');if(dlg.open)dlg.close();await render();message('Veröffentlicht')}catch(e){error(e)}}):null,['ready','published'].includes(r.state)?btn('Zurückziehen',async()=>{try{await api('/releases/'+r.id+'/revoke','POST');if(dlg.open)dlg.close();await render()}catch(e){error(e)}},'ghost small'):null])
 ]);
}
function confirmDeleteGame(g){
 modal.replaceChildren(elem('h2',{text:g.title+' löschen?'}),elem('p',{class:'muted',text:'Alle Versionen werden sofort vom Store und von den Download-Endpunkten entfernt.'}),btn('Spiel endgültig entfernen',async()=>{try{await api('/games/'+g.id,'DELETE');dlg.close();message('Spiel entfernt.');await render()}catch(e){error(e)}},'danger'),btn('Abbrechen',()=>dlg.close(),'outline'));if(!dlg.open)dlg.showModal()
}
function blockGame(g){
 const reason=elem('textarea',{required:'',placeholder:'Sperrgrund',maxlength:300});
 const submit=elem('button',{type:'submit',class:'danger',text:'Spiel sperren'});
 const form=elem('form',{},[elem('label',{},['Sperrgrund',reason]),submit]);form.onsubmit=async e=>{e.preventDefault();if(!reason.value.trim())return;try{await api('/admin/games/'+g.id+'/block','POST',{reason:reason.value});dlg.close();message('Spiel gesperrt.');await render()}catch(err){error(err)}};
 modal.replaceChildren(elem('h2',{text:g.title+' sperren?'}),elem('p',{class:'muted',text:'Das Spiel verschwindet aus dem Store. Bestehende Downloadlinks werden gesperrt.'}),form);if(!dlg.open)dlg.showModal();
}
async function reviewGame(g){
 try{const detail=await api('/admin/games/'+g.id+'/releases');modal.replaceChildren(elem('h2',{text:detail.title+' · Versionen'}),...detail.releases.map(r=>releaseRow(r,detail)),...(!detail.releases.length?[elem('p',{class:'muted',text:'Noch keine Versionen vorhanden.'})]:[]));if(!dlg.open)dlg.showModal()}catch(e){error(e)}
}
async function renderGameAdmin(){
 if(!account?.admin){main.replaceChildren(elem('div',{class:'empty',text:'Nur Administratoren.'}));return}
 const games=await api('/admin/games');if(page!=='game-admin')return;
 const q=elem('input',{class:'search',placeholder:'Spiel oder Besitzer suchen…','aria-label':'Spiele suchen'}),list=elem('div',{class:'users-list'});
 function draw(){const filtered=games.filter(g=>(g.title+' '+g.owner_name).toLowerCase().includes(q.value.toLowerCase()));list.replaceChildren(...filtered.map(g=>elem('div',{class:'user-row'},[g.logo?elem('img',{class:'mod-game-logo',src:g.logo,alt:''}):elem('span',{class:'avatar',text:g.title[0]||'M'}),elem('div',{class:'user-meta'},[elem('strong',{text:g.title}),elem('div',{class:'muted tiny',text:'Besitzer: '+g.owner_name+' · '+g.published_count+' veröffentlichte Version(en)'}),g.blocked?elem('div',{class:'muted tiny',text:'Sperrgrund: '+g.block_reason}):null]),elem('span',{class:'status '+(g.blocked?'blocked':'ready'),text:g.blocked?'Gesperrt':'Aktiv'}),btn('Versionen',()=>reviewGame(g),'outline small'),g.blocked?btn('Entsperren',async()=>{try{await api('/admin/games/'+g.id+'/unblock','POST');message('Spiel entsperrt.');await render()}catch(e){error(e)}},'ghost small'):btn('Sperren',()=>blockGame(g),'outline small'),btn('Löschen',()=>confirmDeleteGame(g),'danger small')])));if(!filtered.length)list.append(elem('div',{class:'empty',text:'Keine Spiele gefunden.'}))}
 q.oninput=draw;main.replaceChildren(elem('h1',{text:'Game-Admin'}),titleBar(games.length+' Spiele',q),list);draw();
}
function studioTile(title,description,icon,mode){
 const b=elem('button',{type:'button',class:'studio-action'},[elem('span',{class:'option-icon','aria-hidden':'true',text:icon}),elem('strong',{text:title}),elem('span',{class:'muted',text:description})]);b.onclick=()=>{studioMode=mode;render()};return b;
}
async function renderStudio(){
 const [games,config]=await Promise.all([api('/studio'),api('/config')]);if(page!=='studio')return;owned=games;platformConfig=config;
 const selection=studioMode==='choose';
 const nodes=[elem('h1',{text:'Developer Studio'})];
 if(selection){nodes.push(elem('div',{class:'section-head'},[elem('h2',{text:'Was möchtest du machen?'})]),elem('div',{class:'studio-options'},[studioTile('EXE-BUILDER','Windows-Spiel als ZIP hochladen und einen EXE-Installer erstellen.','EXE','builder'),studioTile('SPIEL VERÖFFENTLICHEN','Vorhandene EXE oder andere Spieldatei hochladen und zur Freigabe einreichen.','↑','publish')]))}
 else{nodes.push(elem('div',{class:'section-head'},[elem('h2',{text:studioMode==='builder'?'EXE-Builder':'Spiel veröffentlichen'}),btn('← Zurück',()=>{studioMode='choose';render()},'outline small')]),elem('div',{class:'panel'},[elem('h2',{text:studioMode==='builder'?'Neues Spiel aus ZIP erstellen':'Neues Spiel und erste Version'}),studioMode==='builder'?elem('p',{class:'muted',text:'Die ZIP muss ein bereits fertiges Windows-Spiel mit EXE-Startdatei enthalten. Der Builder erstellt einen Installer, keine Portierung.'}):null,gameForm(null,studioMode)]))}
 nodes.push(titleBar('Deine Veröffentlichungen',btn('Status aktualisieren',render,'outline small')));
 if(!owned.length)nodes.push(elem('div',{class:'empty',text:'Noch keine Spielentwürfe vorhanden.'}));
 for(const g of owned)nodes.push(elem('section',{class:'panel'},[
   elem('div',{class:'release-head'},[elem('div',{class:'row'},[g.logo?elem('img',{class:'mod-game-logo',src:g.logo,alt:''}):null,elem('h2',{text:g.title})]),elem('div',{class:'actions'},[btn('Bearbeiten',()=>{modal.replaceChildren(elem('h2',{text:'Spiel bearbeiten'}),gameForm(g));dlg.showModal()},'ghost small'),btn('Löschen',()=>confirmDeleteGame(g),'danger small')])]),
   g.banner?elem('img',{class:'detail-banner',src:g.banner,alt:'Spielbanner'}):null,
   elem('div',{class:'muted tiny',text:'Release: '+fmt(g.release_date)+' · '+(g.price_cents?(g.price_cents/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'}):'Kostenlos')}),
   g.blocked?elem('div',{class:'report'},[elem('strong',{text:'Spiel gesperrt'}),elem('p',{text:'Grund: '+(g.block_reason||'Administration')})]):null,
   ...g.releases.map(r=>releaseRow(r,g)),elem('details',{},[elem('summary',{text:studioMode==='builder'?'EXE für dieses Spiel bauen':'Neue Version oder Datei hochladen'}),releaseForm(g,studioMode==='builder'?'exe':null)])
 ]));
 main.replaceChildren(...nodes);
 if(selection&&owned.some(g=>g.releases.some(r=>['queued','scanning'].includes(r.state)))){const refresh=()=>{if(page!=='studio'||studioMode!=='choose')return;if(dlg.open||main.querySelector('input:focus,textarea:focus,select:focus')||main.querySelector('details[open]'))refreshTimer=setTimeout(refresh,1000);else render()};refreshTimer=setTimeout(refresh,1000)}
}
function adminCreateForm(){
 const name=elem('input',{required:'',minlength:'3',maxlength:'32',autocomplete:'off',placeholder:'ADMINNAME'});
 const password=elem('input',{required:'',type:'password',minlength:'12',maxlength:'128',autocomplete:'new-password',placeholder:'Temporäres Adminpasswort'});
 const confirm=elem('input',{required:'',type:'password',minlength:'12',maxlength:'128',autocomplete:'new-password'});
 const submit=elem('button',{type:'submit',text:'Admin erstellen'});
 const form=elem('form',{},[elem('label',{},['Adminname',name]),elem('label',{},['Temporäres Passwort (mindestens 12 Zeichen)',password]),elem('label',{},['Passwort bestätigen',confirm]),elem('p',{class:'muted tiny',text:'Der neue Admin muss das temporäre Passwort bei der ersten Anmeldung ändern. Teile es nur über einen sicheren Kanal.'}),submit]);
 form.onsubmit=async e=>{e.preventDefault();if(password.value!==confirm.value){message('Passwörter stimmen nicht überein.');return}submit.disabled=true;try{const result=await api('/admin/users/create-admin','POST',{name:name.value,password:password.value});password.value=confirm.value='';dlg.close();message('Admin '+result.name+' erstellt');await render()}catch(e){error(e)}finally{submit.disabled=false}};
 modal.replaceChildren(elem('h2',{text:'Administrator hinzufügen'}),form);dlg.showModal();
}
function appearancePanel(){
 const prefs=window.MagmaPreferences, values=prefs.get();
 const sel=(key,title,opts)=>{const control=elem('select',{'aria-label':title},opts.map(([val,label])=>elem('option',{value:val,text:label})));control.value=values[key];control.onchange=()=>{prefs.set(key,control.value);if(key==='sort')storeSort=null};return elem('label',{},[title,control])};
 const toggle=(key,title,desc)=>{const control=elem('input',{type:'checkbox','aria-label':title});control.checked=values[key];control.onchange=()=>prefs.set(key,control.checked);return elem('label',{class:'setting-check'},[elem('span',{},[elem('strong',{text:title}),elem('span',{class:'muted tiny',text:desc})]),control])};
 const group=(title,controls,toggles=[])=>elem('section',{class:'settings-group'},[elem('h3',{text:title}),elem('div',{class:'settings-grid'},controls),...toggles]);
 const options=(...items)=>items;
 return elem('section',{class:'panel settings-panel'},[elem('h2',{text:'Aussehen und Anzeige'}),
 group('Design',[
 sel('style','Design',options(['modern','Modern'],['classic','Classic'],['glass','Glass'])),
 sel('mode','Farbmodus',options(['dark','Dark Mode'],['light','Light Mode'],['system','Systemeinstellung'])),
 sel('accent','Akzentfarbe',options(['magma','Magma Rot'],['violet','Violett'],['ocean','Ocean Blau'],['forest','Forest Grün'])),
 sel('corners','Ecken',options(['rounded','Abgerundet'],['square','Eckig'],['soft','Extra weich'])),
 sel('text','Schriftgröße',options(['small','Klein'],['normal','Normal'],['large','Groß'])),
 sel('contrast','Kontrast',options(['normal','Normal'],['high','Hoch'])),
 sel('density','Menü- und Buttonabstand',options(['comfortable','Komfortabel'],['compact','Kompakt'])),
 sel('sidebar','Seitenmenü',options(['wide','Mit Text'],['compact','Nur Symbole']))]),
 group('Store und Bibliothek',[
 sel('cards','Größe der Spielekarten',options(['small','Klein'],['medium','Mittel'],['large','Groß'])),
 sel('layout','Spieleansicht',options(['grid','Karten'],['list','Liste'])),
 sel('hero','Home-Banner',options(['large','Groß'],['compact','Kompakt'])),
 sel('sort','Standard-Sortierung',options(['latest','Neueste zuerst'],['name','Name A–Z'],['oldest','Älteste zuerst'])),
 sel('startup','Startseite nach Anmeldung',options(['home','Home'],['store','Store'],['library','Bibliothek'],['wishlist','Wunschliste']))],[
 toggle('descriptions','Spielbeschreibungen anzeigen','Kurze Beschreibung auf jeder Spielekarte.'),
 toggle('dates','Release-Datum anzeigen','Veröffentlichungsdatum auf Spielekarten.'),
 toggle('platforms','Plattformen anzeigen','Windows, Linux und weitere Systeme auf Spielekarten.')]),
 group('Hintergrund und Leistung',[
 sel('background','Hintergrundmotiv',options(['artwork','Magma-Landschaft'],['plain','Schlicht'])),
 sel('intensity','Lava-Partikelstärke',options(['low','Niedrig'],['medium','Mittel'],['high','Hoch'])),
 sel('motion','Animationen',options(['system','Systemeinstellung beachten'],['reduced','Bewegungen reduzieren']))],[
 toggle('effects','Animierter Hintergrund','Animiertes Licht und Lava-Partikel aktivieren.'),
 toggle('glow','Mausbeleuchtung','Licht folgt dem Mauszeiger bei aktiviertem Hintergrund.'),
 toggle('particles','Lava-Partikel','Aufsteigende Glut bei aktiviertem Hintergrund.')]),
 elem('p',{class:'muted tiny',text:'Alle Anzeigeoptionen werden auf diesem Gerät gespeichert. Bei reduzierter Bewegung bleiben Effekte ausgeschaltet.'}),btn('Design zurücksetzen',()=>{prefs.reset();storeSort=null;render()},'outline small')]);
}
async function renderSettings(){
 const current=elem('input',{type:'password',required:'',autocomplete:'current-password',maxlength:'128'});
 const next=elem('input',{type:'password',required:'',autocomplete:'new-password',minlength:'12',maxlength:'128'});
 const confirm=elem('input',{type:'password',required:'',autocomplete:'new-password',minlength:'12',maxlength:'128'});
 const submit=elem('button',{type:'submit',text:'Passwort ändern'});
 const form=elem('form',{class:'settings-form'},[elem('label',{},['Aktuelles Passwort',current]),elem('label',{},['Neues Passwort (mindestens 12 Zeichen)',next]),elem('label',{},['Neues Passwort wiederholen',confirm]),submit]);
 form.onsubmit=async e=>{e.preventDefault();if(next.value!==confirm.value){message('Passwörter stimmen nicht überein.');return}submit.disabled=true;try{await api('/account/password','POST',{current_password:current.value,new_password:next.value});await window.magmaDesktop?.forgetAccount?.(account.name).catch(()=>{});current.value=next.value=confirm.value='';account=null;message('Passwort geändert. Bitte erneut anmelden.');if(window.magmaDesktop)location.replace('/launcher.html');else{go('home');showLogin()}}catch(e){current.value=next.value=confirm.value='';error(e)}finally{submit.disabled=false}};
 main.replaceChildren(elem('h1',{text:'Einstellungen'}),...(!account.must_change_password?[appearancePanel()]:[]),elem('div',{class:'panel'},[elem('h2',{text:account.must_change_password?'Temporäres Passwort ändern':'Passwort ändern'}),elem('p',{class:'muted',text:account.must_change_password?'Du musst zuerst dein temporäres Passwort ändern, bevor du dein Konto verwenden kannst.':'Nach der Änderung werden alle aktiven Sitzungen beendet.'}),form]));
}
async function renderAdmin(){
 if(!account?.admin){main.replaceChildren(elem('div',{class:'empty',text:'Nur Administratoren.'}));return}
 const users=await api('/admin/users');
 const list=elem('div',{class:'users-list'}),q=elem('input',{class:'search',placeholder:'Benutzer suchen…','aria-label':'Benutzer suchen'});
 const draw=()=>{const filtered=users.filter(u=>u.name.toLowerCase().includes(q.value.toLowerCase()));list.replaceChildren(...filtered.map(u=>{
   const action=u.admin?null:u.blocked?btn('Entsperren',async()=>{try{await api('/admin/users/'+u.id+'/unblock','POST');message('Konto entsperrt');await render()}catch(e){error(e)}},'ghost small'):btn('Sperren',()=>{
      const reason=elem('textarea',{placeholder:'Grund der Sperrung',maxlength:'300'});const confirm=btn('Konto sperren',async()=>{try{await api('/admin/users/'+u.id+'/block','POST',{reason:reason.value});dlg.close();message('Konto gesperrt');await render()}catch(e){error(e)}},'danger');
      modal.replaceChildren(elem('h2',{text:u.name+' sperren?'}),elem('p',{class:'muted',text:'Aktive Sitzungen werden beendet. Der Nutzer kann sich bis zur Entsperrung nicht mehr anmelden.'}),elem('label',{},['Grund',reason]),confirm);dlg.showModal();
   },'danger small');
   return elem('div',{class:'user-row'},[elem('span',{class:'avatar',text:u.name[0].toUpperCase()}),elem('div',{class:'user-meta'},[elem('strong',{text:u.name}),u.blocked?elem('div',{class:'user-block-status'},[elem('span',{class:'status blocked',text:'Gesperrt'}),elem('div',{class:'muted tiny',text:'Grund: '+(u.block_reason||'Durch die Administration gesperrt.')})]):elem('div',{class:'muted tiny',text:u.admin?(u.must_change_password?'Administrator · temporäres Passwort':'Administrator'):'Benutzer'})]),!u.blocked?elem('span',{class:'status ready',text:u.admin?'Admin':'Aktiv'}):null,action])
 }));if(!filtered.length)list.append(elem('div',{class:'empty',text:'Keine Benutzer gefunden.'}))};
 q.oninput=draw;main.replaceChildren(elem('h1',{text:'Benutzerverwaltung'}),titleBar(users.length+' Konten',elem('div',{class:'row'},[q,btn('Admin hinzufügen',adminCreateForm)])),list);draw();
}
async function renderWishlist(){
 const g=await api('/wishlist');
 main.replaceChildren(elem('h1',{text:'Meine Wunschliste'}),titleBar(g.length+' Spiele'),g.length?elem('div',{class:'grid'},g.map(game=>{
    const c=card(game);c.querySelector('.actions').append(btn('Entfernen',async()=>{try{await api('/wishlist/'+game.id,'DELETE');await render()}catch(e){error(e)}},'ghost small'));return c;
 })):elem('div',{class:'empty',text:'Noch keine Spiele auf deiner Wunschliste. Füge Spiele aus dem Store hinzu.'}));
}
async function renderDownloads(){
 if(!window.magmaDesktop?.listDownloads){main.replaceChildren(elem('h1',{text:'Downloads'}),elem('div',{class:'empty',text:'Bitte aktualisiere den Windows-Launcher, um deinen Downloadverlauf zu sehen.'}));return}
 const list=await window.magmaDesktop.listDownloads();if(page!=='downloads')return;
 const labels={downloading:'Wird heruntergeladen',verifying:'Prüfsumme wird kontrolliert',completed:'Abgeschlossen',failed:'Datei gesperrt',cancelled:'Abgebrochen',interrupted:'Unterbrochen'};
 main.replaceChildren(elem('h1',{text:'Downloads'}),titleBar(list.length+' Downloads'),...(!list.length?[elem('div',{class:'empty',text:'Noch keine Downloads von diesem Konto auf diesem Gerät.'})]:list.map(r=>elem('article',{class:'panel download-row'},[
   elem('div',{class:'release-head'},[elem('strong',{text:r.filename}),elem('span',{class:'status '+(r.status==='completed'?'ready':r.status==='failed'?'blocked':'queued'),text:labels[r.status]||r.status})]),
   elem('div',{class:'muted tiny',text:new Date(r.time).toLocaleString('de-DE')+' · '+size(r.received||0)+(r.total>0?' / '+size(r.total):'')}),
   r.status==='downloading'?elem('progress',{class:'progress',max:r.total>0?r.total:1,...(r.total>0?{value:r.received}:{}),'aria-label':'Download-Fortschritt'}):null,
   r.error?elem('p',{class:'report',text:r.error}):null,
   r.status==='completed'?btn('Im Ordner anzeigen',()=>window.magmaDesktop.showDownload(r.id).catch(error),'outline small'):null
 ]))));
 refreshTimer=setTimeout(()=>{if(page==='downloads'&&!dlg.open)render()},1200);
}
async function render(){clearTimeout(refreshTimer);if(account?.must_change_password&&page!=='settings'){page='settings';location.hash='settings'}document.querySelectorAll('nav button[data-page]').forEach(b=>{b.classList.toggle('active',b.dataset.page===page);if(b.dataset.page===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});document.querySelector('[data-page=admin]').hidden=!account?.admin||account.must_change_password;document.querySelector('[data-page=game-admin]').hidden=!account?.admin||account.must_change_password;$('#account-name').textContent=account?account.name:'Anmelden';$('#account').title=account?account.name:'Anmelden';try{if(page==='home'||page==='store'){const requested=page;catalog=await api('/catalog');if(page!==requested)return;if(page==='home')renderHome();else renderStore()}else if(!account&&page==='settings'){main.replaceChildren(elem('h1',{text:'Einstellungen'}),appearancePanel())}else if(!account){main.replaceChildren(elem('div',{class:'empty'},[elem('h2',{text:'Anmelden erforderlich'}),elem('p',{text:'Melde dich an, um diesen Bereich zu nutzen.'}),btn('Anmelden',()=>showLogin())]))}else if(page==='downloads'){await renderDownloads()}else if(page==='settings'){await renderSettings()}else if(page==='admin'){await renderAdmin()}else if(page==='wishlist'){await renderWishlist()}else if(page==='library'){library=await api('/library');main.replaceChildren(elem('h1',{text:'Meine Bibliothek'}),titleBar(library.length+' Spiele'),listing(library,true))}else if(page==='game-admin'){await renderGameAdmin()}else if(page==='studio'){await renderStudio()}}catch(e){main.replaceChildren(elem('div',{class:'empty',text:e.message}));error(e)}}
function go(p){if(account?.must_change_password)p='settings';if(!['home','store','library','wishlist','studio','admin','settings','game-admin','downloads'].includes(p))p='home';if(p==='studio')studioMode='choose';page=p;location.hash=p;render()}
$('#global-search').onsubmit=e=>{e.preventDefault();if(account?.must_change_password)return;storeQuery=$('#global-query').value;go('store')};
$('#theme-toggle').onclick=()=>MagmaPreferences.set('mode',document.documentElement.dataset.color==='light'?'dark':'light');
addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!dlg.open&&!document.getElementById('account-block-screen')&&!account?.must_change_password){e.preventDefault();$('#global-query').focus()}});
document.querySelectorAll('nav button[data-page]').forEach(b=>{b.title=b.getAttribute('aria-label');b.onclick=()=>go(b.dataset.page)});window.addEventListener('hashchange',()=>{let p=location.hash.slice(1)||'home';if(p!==page)go(p)});(async()=>{try{account=await api('/me')}catch{}if(window.magmaDesktop&&!account){if(!await window.MagmaSession?.check())location.replace('/launcher.html');return}go(location.hash.slice(1)||window.MagmaPreferences.get().startup)})();

if(window.magmaDesktop){
  const download=document.getElementById('desktop-downloads');download.hidden=false;download.onclick=()=>go('downloads');
  document.getElementById('web-download').hidden=true;
  window.MagmaSession?.watch();
}
