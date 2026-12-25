// Takes every mockup picture in one browser. Run: node shoot.js [name filter]
const {chromium}=require(process.env.PW||"/home/minimystical/Development/Visual regression testing/Visual Regression Testing Project/node_modules/playwright");
(async()=>{const b=await chromium.launch();const only=process.argv[2]||'';
const pages=[['home','home.html?'],['home-signedin','home.html?user=in&'],['post','post.html?'],['shortpost','post.html?kind=note&'],['login','login.html?'],['write','write.html?'],['published','published.html?'],['delete-confirm','post.html?kind=own&'],['profile','profile.html?'],['profile-own','profile.html?own=1&'],['settings','settings.html?'],['empty','empty.html?'],['notfound','notfound.html?'],['admin-overview','admin-overview.html?'],['admin-posts','admin-posts.html?']];
const jobs=[];for(const w of [1440,375])for(const t of ['light','dark'])for(const [n,u] of pages)jobs.push([`${n}-${t}-${w}`,u+'theme='+t,w]);
jobs.push(['states','states.html',1600],['logo-sheet','logo-sheet.html',1040]);
if(process.env.TABLET)for(const w of [320,600,601,768,900,901,1000,1001,1219,1220])for(const [n,u] of pages)jobs.push([`w${w}-${n}`,u,w]);
for(const [n,u,w] of jobs){if(!new RegExp(only).test(n))continue;
 const p=await b.newPage({viewport:{width:w,height:w==375?812:w==1600||w==1040?400:900}});const bad=[];
 p.on('requestfailed',r=>bad.push(r.url()));p.on('pageerror',e=>bad.push(e.message));p.on('console',m=>m.type()=='error'&&bad.push(m.text()));
 await p.goto('file://'+__dirname+'/'+u);await p.evaluate(()=>document.fonts.ready);
 const r=await p.evaluate(()=>({sw:document.documentElement.scrollWidth,cw:innerWidth,h:document.documentElement.scrollHeight,fonts:[...document.fonts].map(f=>f.family.split(' ')[0]+':'+f.status),
  small:[...document.querySelectorAll('a,button,input')].filter(e=>{const b=e.getBoundingClientRect();return b.width&&(b.height<44||b.width<44)&&!e.classList.contains('link')&&!e.closest('footer')}).map(e=>(e.className||e.tagName)+Math.round(e.getBoundingClientRect().width)+'x'+Math.round(e.getBoundingClientRect().height)),
  sizes:[...new Set([...document.querySelectorAll('body *')].filter(e=>[...e.childNodes].some(c=>c.nodeType==3&&c.data.trim())&&e.getClientRects().length).map(e=>getComputedStyle(e).fontSize))].join(' ')}));
 await p.screenshot({path:`${process.env.OUT||__dirname+'/png'}/${n}.png`,fullPage:!n.startsWith('delete')});
 if(process.env.TABLET?r.sw>r.cw:1)console.log(n,r.sw>r.cw?'OVERFLOW '+r.sw:'fits',`h=${r.h}`,r.fonts.join(),'small:',r.small.join('|')||'none','| sizes',r.sizes,bad.length?'ERR '+bad:'');await p.close()}
if(!only){const p=await b.newPage({viewport:{width:1600,height:900}});const f=require('fs');
 const im=(n,h)=>`<div style="height:${h}px;overflow:hidden"><img style="width:760px;display:block" src="data:image/png;base64,${f.readFileSync(__dirname+'/png/'+n+'-1440.png','base64')}"></div>`;
 await p.goto('file://'+__dirname+'/login.html');
 await p.evaluate(h=>{document.body.style.background='#8794A6';document.body.innerHTML=h},'<div style="display:grid;grid-template-columns:760px 760px;gap:12px 24px;padding:24px 28px 36px;color:#1E1813">'+[['home','Home, signed out',900],['home-signedin','Home, signed in',560],['post','Long post',705],['shortpost','One-line post',430],['write','Write',475],['published','Published',330],['delete-confirm','Delete a post',475],['profile','Profile',560],['profile-own','Your drafts',400],['settings','Settings',760],['login','Sign in',475],['empty','Nothing found',400],['notfound','Page not found',330],['admin-overview','Admin overview',520],['admin-posts','Admin posts',475]].map(([n,l,h])=>['light','dark'].map(t=>`<h2 style="font-size:24px;margin-top:14px">${l}, ${t}</h2>`).join('')+im(n+'-light',h)+im(n+'-dark',h)).join('')+'</div>');
 await p.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
 await p.screenshot({path:__dirname+'/png/overview.png',fullPage:true});await p.close()}
await b.close()})();
