'use strict';
const container=document.getElementById('profile-content'),errorEl=document.getElementById('profile-error'),key='magma.launcher.profiles.v1';
let current=null, profiles=[],saved=[];
function element(tag,attrs={},children=[]){const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='text')e.textContent=v;else if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else e.setAttribute(k,v)}for(const child of children)e.append(typeof child==='string'?document.createTextNode(child):child);return e}
function button(text,fn,cls=''){return element('button',{type:'button',text,onclick:fn,class:cls})}
function readProfiles(){try{const p=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(p)?p.filter(n=>typeof n==='string'&&/^[A-Za-z0-9_.-]{3,32}$/.test(n)).slice(0,12):[]}catch{return[]}}
function remember(name){profiles=[name,...profiles.filter(n=>n.toLowerCase()!==name.toLowerCase())].slice(0,12);try{localStorage.setItem(key,JSON.stringify(profiles))}catch{}}
async function request(path,body){const options={credentials:'same-origin',cache:'no-store'};if(body){options.method='POST';options.headers={'Content-Type':'application/json'};options.body=JSON.stringify(body)}const r=await fetch('/api'+path,options);const raw=await r.text();let data;try{data=JSON.parse(raw)}catch{data=null}if(!r.ok){if(data?.detail?.code==='ACCOUNT_BLOCKED')window.MagmaSession?.show(data.detail.reason,false);throw Error(typeof data?.detail==='string'?data.detail:'Anmeldung fehlgeschlagen ('+r.status+')')}return data}
function clearError(){errorEl.textContent=''}
function enter(){location.replace(current?.must_change_password?'/#settings':'/#'+(window.MagmaPreferences?.get().startup||'home'))}
async function selectAccount(name){
 if(current&&current.name.toLowerCase()===name.toLowerCase()){enter();return}
 clearError();
 if(window.magmaDesktop?.restoreAccount&&saved.some(n=>n.toLowerCase()===name.toLowerCase())){
   try{const restored=await window.magmaDesktop.restoreAccount(name);if(restored?.blocked){window.MagmaSession?.show(restored.reason,false);return}if(restored){current=await request('/me');if(current&&current.name.toLowerCase()===name.toLowerCase()){remember(current.name);enter();return}}}catch{}
 }
 loginForm(false,name);
}
function chooser(){clearError();const items=profiles.map(name=>{const active=current&&current.name.toLowerCase()===name.toLowerCase(),stored=saved.some(n=>n.toLowerCase()===name.toLowerCase());return element('button',{type:'button',class:'profile-tile',onclick:()=>selectAccount(name)},[element('span',{class:'profile-initial',text:name[0].toUpperCase()}),element('strong',{text:name}),element('span',{class:'tiny muted',text:active?'Sitzung aktiv':stored?'Gespeichert':'Anmelden'})])});items.push(element('button',{type:'button',class:'profile-tile add',onclick:()=>loginForm(false)},[element('span',{class:'profile-initial',text:'+'}),element('strong',{text:'Konto hinzufügen'})]));container.replaceChildren(element('h1',{text:'Mit welchem Nutzer möchtest du dich anmelden?'}),element('div',{class:'profiles-grid'},items))}
function loginForm(register=false,prefill=''){clearError();const n=element('input',{name:'name',autocomplete:'username',required:'',minlength:'3',maxlength:'32',placeholder:'NAME'});n.value=prefill;
 const p=element('input',{name:'password',type:'password',autocomplete:register?'new-password':'current-password',required:'',minlength:register?'10':'1',maxlength:'128',placeholder:'PASSWORT'});
 const submit=element('button',{type:'submit',text:register?'Konto erstellen':'Anmelden'});
 const alternate=button(register?'Anmelden':'Konto erstellen',()=>loginForm(!register,n.value),'ghost');
 const form=element('form',{},[element('label',{},['Name',n]),element('label',{},['Passwort',p]),element('div',{class:'actions'},[alternate,submit])]);
 form.onsubmit=async e=>{e.preventDefault();clearError();submit.disabled=true;alternate.disabled=true;try{current=await request(register?'/register':'/login',{name:n.value,password:p.value});remember(current.name);p.value='';try{await window.magmaDesktop?.rememberAccount?.(current.name)}catch{}enter()}catch(err){p.value='';errorEl.textContent=err.message;submit.disabled=false;alternate.disabled=false}};
 container.replaceChildren(element('h1',{text:register?'Konto erstellen':'Anmelden'}),form,...(profiles.length?[button('Zurück zur Kontoauswahl',chooser,'outline small')]:[]));if(prefill)p.focus();else n.focus();
}
(async()=>{profiles=readProfiles();try{saved=await window.magmaDesktop?.savedAccounts?.()||[];for(const name of saved)remember(name)}catch{}try{current=await request('/me');if(current){remember(current.name);try{await window.magmaDesktop?.rememberAccount?.(current.name)}catch{}}}catch{}if(await window.MagmaSession?.check())return;if(profiles.length)chooser();else loginForm()})();
