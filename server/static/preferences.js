'use strict';
/* Device-local appearance preferences, shared by the website and launcher pages. */
(() => {
  const key = 'magma.appearance.v1';
  const defaults = {style:'modern', mode:'dark', accent:'magma', density:'comfortable', text:'normal', contrast:'normal', effects:false, intensity:'medium', motion:'system', cards:'medium', corners:'rounded', sidebar:'wide', background:'artwork', hero:'large', layout:'grid', descriptions:true, dates:true, platforms:true, glow:true, particles:true, startup:'home', sort:'latest'};
  const choices = {style:['modern','classic','glass'],mode:['dark','light','system'],accent:['magma','violet','ocean','forest'],density:['comfortable','compact'],text:['small','normal','large'],contrast:['normal','high'],effects:[true,false],intensity:['low','medium','high'],motion:['system','reduced'],cards:['small','medium','large'],corners:['rounded','square','soft'],sidebar:['wide','compact'],background:['artwork','plain'],hero:['large','compact'],layout:['grid','list'],descriptions:[true,false],dates:[true,false],platforms:[true,false],glow:[true,false],particles:[true,false],startup:['home','store','library','wishlist'],sort:['latest','name','oldest']};
  let pref = {...defaults};
  try { const saved=JSON.parse(localStorage.getItem(key)||'{}'); for(const name in choices) if(choices[name].includes(saved?.[name])) pref[name]=saved[name]; } catch {}
  const root=document.documentElement, dark=matchMedia('(prefers-color-scheme: dark)'), reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let canvas, ctx, raf=0, particles=[], last=0, w=0,h=0,scale=1;
  const colors=['#ff7848','#ffac64','#f54839','#ffcf85'];
  const count=()=>({low:16,medium:32,high:55}[pref.intensity]);
  function enabled(){return pref.effects && pref.motion!=='reduced' && !reduced.matches}
  function resize(){if(!canvas)return;w=innerWidth;h=innerHeight;scale=Math.min(devicePixelRatio||1,1.5);canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);ctx.setTransform(scale,0,0,scale,0,0)}
  function particle(initial=false){return {x:Math.random()*w,y:initial?Math.random()*h:h+12+Math.random()*100,r:.8+Math.random()*2.2,speed:14+Math.random()*36,drift:(Math.random()-.5)*12,phase:Math.random()*6.28,color:colors[Math.floor(Math.random()*colors.length)]}}
  function tick(t){raf=0;if(!enabled()||!pref.particles||document.hidden||!ctx)return;const dt=Math.min(.05,(t-(last||t))/1000);last=t;ctx.clearRect(0,0,w,h);while(particles.length<count())particles.push(particle(true));particles.length=count();
    for(let i=0;i<particles.length;i++){let p=particles[i];p.y-=p.speed*dt;p.x+=Math.sin(t/1400+p.phase)*p.drift*dt;if(p.y< -15||p.x< -20||p.x>w+20){particles[i]=particle();continue}ctx.globalAlpha=(pref.mode==='light'?.27:.64)*(0.55+.45*Math.sin(t/850+p.phase)**2);ctx.fillStyle=p.color;ctx.shadowColor=p.color;ctx.shadowBlur=8;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;ctx.shadowBlur=0;raf=requestAnimationFrame(tick)}
  function stop(){if(raf)cancelAnimationFrame(raf);raf=0;last=0;if(ctx)ctx.clearRect(0,0,w,h);particles=[]}
  function start(){if(!document.body||!enabled()||!pref.particles||document.hidden)return;if(!canvas){canvas=document.createElement('canvas');canvas.className='lava-particles';canvas.setAttribute('aria-hidden','true');document.body.prepend(canvas);ctx=canvas.getContext('2d');if(!ctx){canvas.remove();canvas=null;return}resize()}if(!raf)raf=requestAnimationFrame(tick)}
  function apply(){for(const [k,v] of Object.entries(pref))root.dataset[k]=String(v);root.dataset.color= pref.mode==='system'?(dark.matches?'dark':'light'):pref.mode;root.dataset.animated=String(enabled());root.dataset.reduceMotion=String(pref.motion==='reduced'||reduced.matches);if(enabled()&&pref.particles)start();else stop()}
  function save(){try{localStorage.setItem(key,JSON.stringify(pref))}catch{}apply()}
  window.MagmaPreferences={get:()=>({...pref}),set:(name,value)=>{if(choices[name]?.includes(value)){pref[name]=value;save()}},reset:()=>{pref={...defaults};save()}};
  addEventListener('pointermove',e=>{if(enabled()&&pref.glow){root.style.setProperty('--pointer-x',e.clientX+'px');root.style.setProperty('--pointer-y',e.clientY+'px')}},{passive:true});
  addEventListener('resize',resize,{passive:true});document.addEventListener('visibilitychange',()=>document.hidden?stop():start());dark.addEventListener('change',apply);reduced.addEventListener('change',apply);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply,{once:true});apply();
})();
