'use strict';
(() => {
 let timer=0,checking=null,visible=false,posted=false;
 function show(reason,clearSession=true){
  if(visible)return;visible=true;clearTimeout(timer);
  for(const d of document.querySelectorAll('dialog[open]'))d.close();
  const el=document.createElement('section');el.id='account-block-screen';el.setAttribute('role','alertdialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-labelledby','block-title');
  const content=document.createElement('div');content.className='block-content';
  const logo=document.createElement('img');logo.src='/icon.png';logo.alt='MAGMA-GAMES';logo.className='block-logo';
  const title=document.createElement('h1');title.id='block-title';title.textContent='Du wurdest gesperrt';
  const label=document.createElement('h2');label.textContent='Grund:';
  const why=document.createElement('p');why.className='block-reason';why.textContent=reason||'Durch die Administration gesperrt.';
  const other=document.createElement('button');other.type='button';other.textContent='Anderes Konto auswählen';
  other.onclick=async()=>{if(posted)return;posted=true;other.disabled=true;if(clearSession){try{await fetch('/api/logout',{method:'POST',credentials:'same-origin'})}catch{}}location.replace('/launcher.html')};
  content.append(logo,title,label,why,other);el.append(content);
  for(const item of document.body.children){if(item.id!=='magma-windowbar')item.inert=true}
  document.body.append(el);other.focus();
 }
 async function check(){if(visible)return true;if(checking)return checking;checking=(async()=>{try{const r=await fetch('/api/session-state',{credentials:'same-origin',cache:'no-store'});if(!r.ok)return false;const state=await r.json();if(state.blocked){show(state.reason,true);return true}if(state.active){clearTimeout(timer);timer=setTimeout(check,2000)}return false}catch{clearTimeout(timer);timer=setTimeout(check,2500);return false}finally{checking=null}})();return checking}
 window.MagmaSession={show,check,watch:()=>{clearTimeout(timer);check()}};
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',check,{once:true});else check();
})();
