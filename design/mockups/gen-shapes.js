// Draws the wobbly paper shapes as 9-slice SVGs (used with CSS border-image). Run: node gen-shapes.js
const fs=require('fs'),path=require('path');
const OUT=path.join(__dirname,'shapes');
let s=7; const rnd=()=>{s=(s*16807)%2147483647;return s/2147483647*2-1};
const f=n=>+n.toFixed(2);
// one hand-drawn edge from a to b, wobbling sideways by up to amp
function edge(a,b,n,amp){
  const dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy),nx=-dy/L,ny=dx/L,p=[a];
  for(let i=1;i<n;i++){const t=i/n,w=rnd()*amp;p.push([a[0]+dx*t+nx*w,a[1]+dy*t+ny*w])}
  p.push(b);let d='';
  for(let i=0;i<p.length-1;i++){const q=p[i-1]||p[i],r=p[i],u=p[i+1],v=p[i+2]||u;
    d+=`C${f(r[0]+(u[0]-q[0])/6)} ${f(r[1]+(u[1]-q[1])/6)} ${f(u[0]-(v[0]-r[0])/6)} ${f(u[1]-(v[1]-r[1])/6)} ${f(u[0])} ${f(u[1])}`}
  return d}
function shape({w,h,fold=0,r=5,sw=2.4,amp=1.2,fill,line,flap,n=5,seed=7,dash}){
  s=seed;const m=sw/2+1.4,R=w-m,B=h-m;let d=`M${m+r} ${m}`;
  d+=edge([m+r,m],[R-r,m+.4],n,amp)+`Q${R} ${m} ${R} ${m+r}`;
  if(fold){
    d+=edge([R,m+r],[R-.3,B-fold],n,amp)+`L${f(R-fold)} ${B}`+edge([R-fold,B],[m+r,B-.3],n,amp);
  }else d+=edge([R,m+r],[R-.3,B-r],n,amp)+`Q${R} ${B} ${R-r} ${B}`+edge([R-r,B],[m+r,B-.3],n,amp);
  d+=`Q${m} ${B} ${m} ${B-r}`+edge([m,B-r],[m,m+r],n,amp)+`Q${m} ${m} ${m+r} ${m}Z`;
  let g=`<path d="${d}" fill="${fill}" stroke="${line}" stroke-width="${sw}" stroke-linejoin="round"${dash?` stroke-dasharray="${dash}"`:""}/>`;
  if(fold){const x=R-fold,y=B-fold,k=fold*.16,b=fold*.05; // the flap: corner turned up and inward, edges bow a little
    g+=`<path d="M${f(R-.3)} ${f(y)}Q${f(x+fold*.5)} ${f(y+b*1.8)} ${f(x+k)} ${f(y+b*.6)}Q${f(x)} ${f(y)} ${f(x+b*.6)} ${f(y+k)}Q${f(x+b*1.8)} ${f(y+fold*.5)} ${f(x)} ${f(B)}Z" fill="${flap}" stroke="${line}" stroke-width="${sw}" stroke-linejoin="round"/>`}
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${g}</svg>`}
const ink='#1E1813',amber='#F2C15A',amberSoft='#FBE3AB';
const T={light:{paper:'#FCFDFE',line:ink,flap:'#CBD7E4',field:'#FCFDFE',off:'#DDE6EF',offLine:'#8D99A8',err:'#A3271E',hover:'#EAF0F6'},
         dark:{paper:'#212D51',line:'#B4C1E0',flap:'#3A497A',field:'#1A2442',off:'#151E38',offLine:'#5E6E9C',err:'#FF9E8C',hover:'#2B3963'}};
const W=(n,o)=>fs.writeFileSync(path.join(OUT,n+'.svg'),shape(o));
const sheet={w:260,h:260,fold:34},big={...sheet,fold:46},small={w:140,h:48,r:4,sw:2.2,amp:.8,n:4};
for(const [t,c] of Object.entries(T)){
  W(`sheet-${t}`,{...sheet,fill:c.paper,line:c.line,flap:c.flap});
  W(`sheet-b-${t}`,{...sheet,fill:c.paper,line:c.line,flap:c.flap,seed:101});
  W(`sheet-lift-${t}`,{...big,fill:c.paper,line:c.line,flap:c.flap});
  W(`sheet-saved-${t}`,{...sheet,fill:c.paper,line:c.line,flap:amber});
  W(`sheet-lift-saved-${t}`,{...big,fill:c.paper,line:c.line,flap:amber});
  W(`danger-${t}`,{...small,fill:c.paper,line:c.err,seed:31});
  W(`danger-hover-${t}`,{...small,fill:c.hover,line:c.err,seed:31});
  W(`off-${t}`,{...small,fill:c.off,line:c.offLine});
  W(`drop-${t}`,{...small,fill:'none',line:c.line,dash:'7 6',seed:31});
  W(`under-${t}`,{...sheet,fold:0,fill:c.flap,line:c.line,seed:23});
  W(`quiet-${t}`,{...small,fill:c.paper,line:c.line});
  W(`quiet-hover-${t}`,{...small,fill:c.hover,line:c.line});
  W(`field-${t}`,{...small,fill:c.field,line:c.line,seed:31});
  W(`field-error-${t}`,{...small,fill:c.field,line:c.err,seed:31});
}
W('sheet-amber',{...sheet,fill:amber,line:ink,flap:amberSoft,seed:11});
W('strong',{...small,fold:12,fill:amber,line:ink,flap:amberSoft});
W('strong-hover',{...small,fold:15,fill:'#F8D27F',line:ink,flap:'#FCFDFE'});
// drawn line (header edge, dividers) and marker underline
for(const [n,c,sw,h] of [['line-light',ink,2.4,8],['line-dark','#B4C1E0',2.4,8],['marker',amber,5,10]]){
  s=5;const d=`M${n=='marker'?sw/2:-3} ${h/2}`+edge([n=='marker'?sw/2:-3,h/2],[n=='marker'?600-sw/2:603,h/2],n=='marker'?4:14,n=='marker'?1.6:1.1);
  fs.writeFileSync(path.join(OUT,n+'.svg'),`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="${h}" viewBox="0 0 600 ${h}" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round"/></svg>`)}
fs.writeFileSync(path.join(OUT,'tick.svg'),shape({w:28,h:28,r:4,sw:2.2,amp:.5,n:3,fill:amber,line:ink}).replace('</svg>',`<path d="M8 14.500 12.300 18.800 20.300 9.300" fill="none" stroke="${ink}" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round"/></svg>`));
