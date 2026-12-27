'use strict';
const {contextBridge,ipcRenderer,webFrame}=require('electron');
if(location.protocol==='file:') contextBridge.exposeInMainWorld('magma',{connect:url=>ipcRenderer.invoke('magma:connect',url)});
if(location.protocol==='https:') contextBridge.exposeInMainWorld('magmaDesktop',{
 openDownloads:()=>ipcRenderer.invoke('magma:open-downloads'),
 listDownloads:()=>ipcRenderer.invoke('magma:downloads'),
 showDownload:id=>ipcRenderer.invoke('magma:show-download',id),
 rememberAccount:name=>ipcRenderer.invoke('magma:remember-account',name),
 savedAccounts:()=>ipcRenderer.invoke('magma:saved-accounts'),
 restoreAccount:name=>ipcRenderer.invoke('magma:restore-account',name),
 forgetAccount:name=>ipcRenderer.invoke('magma:forget-account',name)
});
/* Local launcher chrome, also available when the server is temporarily unreachable. */
if(process.platform==='win32'){
 const css=`
 html.magma-custom-frame body{padding-top:46px}
 html.magma-custom-frame body.profile-shell{padding-top:70px!important}
 html.magma-custom-frame .sidebar{top:46px!important}
 html.magma-custom-frame header:not(#magma-windowbar){top:46px!important}
 #magma-windowbar{position:fixed;inset:0 0 auto;height:46px;z-index:2147483646;display:flex;align-items:center;justify-content:space-between;padding:0 9px 0 14px;gap:12px;background:var(--surface,#18171d);color:var(--text,#f4f1f6);border-bottom:1px solid var(--border,#37303c);-webkit-app-region:drag;app-region:drag;font:600 12px system-ui;box-sizing:border-box}
 #magma-windowbar .magma-window-brand{display:flex;align-items:center;gap:8px;letter-spacing:.055em;user-select:none;pointer-events:none}
 #magma-windowbar .magma-window-brand img{width:24px;height:24px;object-fit:contain;border-radius:6px}
 #magma-windowbar .magma-window-actions{display:flex;gap:5px;-webkit-app-region:no-drag;app-region:no-drag}
 #magma-windowbar button{position:relative;display:grid;place-items:center;min-height:0;width:37px;height:30px;margin:0;padding:0;border:1px solid transparent;border-radius:8px;background:transparent;color:inherit;box-shadow:none;transform:none;filter:none;cursor:pointer;-webkit-app-region:no-drag;app-region:no-drag}
 #magma-windowbar button:hover{background:var(--accent-soft,#3b2937);border-color:var(--border,#51424e);transform:none;box-shadow:none}
 #magma-windowbar button[data-action="close"]:hover{background:#bd343c;color:white;border-color:#dc4c50}
 #magma-windowbar button:focus-visible{outline:2px solid var(--ring,#ff957e);outline-offset:1px}
 #magma-windowbar button::before,#magma-windowbar button::after{content:"";position:absolute;box-sizing:border-box;pointer-events:none}
 #magma-windowbar button[data-action="minimize"]::before{width:12px;height:1.5px;background:currentColor}
 #magma-windowbar button[data-action="toggle"]::before{width:11px;height:11px;border:1.5px solid currentColor;border-radius:2px}
 #magma-windowbar button[data-action="toggle"][data-maximized="true"]::before{transform:translate(-1px,1px)}
 #magma-windowbar button[data-action="toggle"][data-maximized="true"]::after{width:10px;height:10px;border-top:1.5px solid currentColor;border-right:1.5px solid currentColor;border-radius:1px;transform:translate(2px,-2px)}
 #magma-windowbar button[data-action="close"]::before,#magma-windowbar button[data-action="close"]::after{width:13px;height:1.5px;background:currentColor;transform:rotate(45deg)}
 #magma-windowbar button[data-action="close"]::after{transform:rotate(-45deg)}
 `;
 function mount(){if(document.getElementById('magma-windowbar'))return;document.documentElement.classList.add('magma-custom-frame');webFrame.insertCSS(css).catch(()=>{});
 const bar=document.createElement('div');bar.id='magma-windowbar';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','Fenstersteuerung');
 const brand=document.createElement('div');brand.className='magma-window-brand';const img=document.createElement('img');img.src=location.protocol==='file:'?'icon.png':'/icon.png';img.alt='';brand.append(img,document.createTextNode('MAGMA-GAMES'));
 const actions=document.createElement('div');actions.className='magma-window-actions';let maxButton;
 const update=maximized=>{if(maxButton){maxButton.dataset.maximized=String(!!maximized);maxButton.title=maximized?'Wiederherstellen':'Maximieren';maxButton.setAttribute('aria-label',maxButton.title)}};
 for(const [action,label] of [['minimize','Minimieren'],['toggle','Maximieren'],['close','Schließen']]){const b=document.createElement('button');b.type='button';b.dataset.action=action;b.title=label;b.setAttribute('aria-label',label);if(action==='toggle')maxButton=b;b.addEventListener('click',()=>ipcRenderer.invoke('magma:window',action).then(update).catch(()=>{}));actions.append(b)}
 bar.append(brand,actions);document.body.prepend(bar);ipcRenderer.on('magma:window-state',(_e,v)=>update(v));ipcRenderer.invoke('magma:window','state').then(update).catch(()=>{});
 }
 addEventListener('DOMContentLoaded',mount,{once:true});
}
