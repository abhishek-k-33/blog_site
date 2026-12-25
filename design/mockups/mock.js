// Mockup helper only: theme from ?theme=dark, icon set, shared header and footer.
const q=new URLSearchParams(location.search);
if(q.get('theme')=='dark')document.documentElement.dataset.theme='dark';
const P={
search:'<path d="M10.4 3.6c4-.2 6.9 2.700 6.800 6.600-.1 4-3 6.900-6.900 6.800-3.900 0-6.700-3-6.600-6.900.1-3.700 2.900-6.400 6.700-6.500Z"/><path d="M15.700 15.500 20.500 20.600"/>',
moon:'<path d="M19.800 14.600C18.500 18.400 15 20.600 11 20.200 6.500 19.700 3.300 16 3.600 11.500 3.900 7.500 6.700 4.300 10.500 3.600 8.700 7 9 10.600 11.600 13 13.900 15.200 16.900 15.700 19.800 14.600Z"/>',
sun:'<path d="M12.100 7.700c2.600 0 4.300 1.900 4.200 4.400 0 2.500-1.900 4.200-4.400 4.200-2.500-.1-4.300-1.900-4.200-4.400.1-2.400 1.900-4.200 4.400-4.200Z"/><path d="M12 2.200v2.200M12 19.700v2.100M2.300 12.100h2.100M19.600 12h2.200M5 5.200l1.600 1.500M17.400 17.500l1.600 1.500M19 5l-1.600 1.600M6.600 17.400 5 19"/>',
pen:'<path d="M4 20.200 5.100 15.500 15.800 4.700c1.100-1 2.500-.9 3.500.1s1 2.400 0 3.400L8.600 19Z"/><path d="M13.700 7 17 10.300"/>',
save:'<path d="M4.200 3.800 19.900 3.600 20.100 13.600 13.500 20.300 4 20.400Z"/><path d="M20.100 13.600 13.700 13.800 13.500 20.300"/>',
clap:'<g transform="translate(6.700 11.600) rotate(14) scale(1.06)"><path d="M-3.200 9.800-3.300 4.600C-5.300 4-5.200.300-3.100.200-3.500-2.900.100-3.600.900-1.500 2.600-2.800 4.700-.900 3.900 1.300 5 2.400 4.400 4.500 3.300 4.900L3.200 9.800"/></g><g transform="translate(17.300 11.600) rotate(-14) scale(-1.06 1.06)"><path d="M-3.200 9.800-3.300 4.600C-5.300 4-5.200.300-3.100.200-3.500-2.900.100-3.600.900-1.500 2.600-2.800 4.700-.900 3.900 1.300 5 2.400 4.400 4.500 3.300 4.900L3.200 9.800"/></g><path fill="none" d="M12 1.800V4.200M8.200 2.300 9.200 4.300M15.800 2.300 14.800 4.300"/>',
list:'<path d="M9 6.100 20 5.900M9 12.100 20.100 12M9 18 20 18.200M4.200 6h.1M4.200 12h.1M4.200 18h.1"/>',
quote:'<path d="M4.200 4.300V19.800M9 7.100 19.800 7M9 12.100 20 12M9 17 16 17.100"/>',
link:'<path d="M10 13.800c1.500 1.600 3.700 1.500 5.100.1l3.500-3.500c1.500-1.600 1.400-3.800 0-5.200s-3.700-1.400-5.100 0l-1.300 1.300M14 10.200c-1.500-1.600-3.700-1.500-5.100-.1l-3.500 3.500c-1.500 1.600-1.400 3.800 0 5.200s3.700 1.400 5.100 0l1.300-1.300"/>',
image:'<path d="M3.800 4.900 20.100 4.700 20.300 19.200 3.900 19.300Z"/><path d="M4 16.500 9 11.500 13 15.500 15.500 13 20 17M15 8.600h.1"/>',
close:'<path d="M6 6.200 18 17.900M18 6 6.100 18"/>',
talk:'<path d="M4.200 4.300 19.700 4 20.100 15.800 11.600 16.100 7.200 20.300 7 16.200 3.900 16Z"/>',
share:'<path d="M12.100 15V3.700M7.800 7.700 12.100 3.500 16.300 7.800"/><path d="M7.200 11.400 4.500 11.500 4.300 20.400 19.700 20.200 19.600 11.300 16.900 11.400"/>',
back:'<path d="M20 12.100 4.200 12M10.300 5.700 4 12 10.500 18.200"/>'};
const icon=n=>`<svg class="i i-${n}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
// Mero's head: paths unchanged from ../mero/MeroAvatar.reference.tsx (open eyes). Cropped to her face, amber ring added.
const FACE='<path d="M7.5 37 C6 30 6.5 24 9 20.5 L8.2 10.5 L14.2 15.4 C17.2 14.4 20.8 14.4 23.8 15.4 L29.8 10.5 L29 20.5 C31.5 24 32 30 30.5 37 Z" fill="#3A3A3A" stroke="#1E1813" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 13.6l1.6 2M28 13.6l-1.6 2" stroke="#5A5A5E" stroke-width="1" stroke-linecap="round"/><path d="M29.6 12.5 L29 20.5 C31 23.5 31.6 27 31.2 31" fill="none" stroke="#F6C566" stroke-opacity=".6" stroke-width="1" stroke-linecap="round"/><ellipse cx="14.6" cy="24.6" rx="3.1" ry="3.4" fill="#F2C15A" stroke="#1E1813" stroke-width="1"/><ellipse cx="23.4" cy="24.6" rx="3.1" ry="3.4" fill="#F2C15A" stroke="#1E1813" stroke-width="1"/><ellipse cx="14.8" cy="24.8" rx="1" ry="2.5" fill="#1E1813"/><ellipse cx="23.6" cy="24.8" rx="1" ry="2.5" fill="#1E1813"/><circle cx="15.8" cy="23.4" r=".7" fill="#F7F1E3"/><circle cx="24.6" cy="23.4" r=".7" fill="#F7F1E3"/><path d="M18.2 28.6h1.6l-.8.9z" fill="#1E1813"/>';
const HEAD='M7.5 37 C6 30 6.5 24 9 20.5 L8.2 10.5 L14.2 15.4 C17.2 14.4 20.8 14.4 23.8 15.4 L29.8 10.5 L29 20.5 C31.5 24 32 30 30.5 37 Z';
let n=0;
// normal: ears pop out of the ring. small (tab icon, under 24px): tighter crop, no navy behind the head
const mero=small=>{const id='m'+(++n);return small?
`<svg viewBox="4.600 7.600 28.800 28.800" aria-hidden="true"><defs><clipPath id="${id}"><circle cx="19" cy="23" r="11.400"/><path d="M0 0H38V19H0Z"/></clipPath><clipPath id="${id}t"><path d="M0 0H38V19H0Z"/></clipPath></defs><path d="${HEAD}" clip-path="url(#${id}t)" fill="#F2C15A" stroke="#F2C15A" stroke-width="4.500" stroke-linejoin="round"/><circle cx="19" cy="23" r="11.800" fill="#3A3A3A" stroke="#F2C15A" stroke-width="2.200"/><g clip-path="url(#${id})">${FACE}</g></svg>`:
`<svg viewBox="4.500 7.500 29 29" aria-hidden="true"><defs><clipPath id="${id}"><circle cx="19" cy="23" r="12.200"/><path d="M0 0H38V19H0Z"/></clipPath><clipPath id="${id}t"><path d="M0 0H38V19H0Z"/></clipPath></defs><path d="${HEAD}" clip-path="url(#${id}t)" fill="#F2C15A" stroke="#F2C15A" stroke-width="4" stroke-linejoin="round"/><circle cx="19" cy="23" r="12.500" fill="#151E38" stroke="#F2C15A" stroke-width="1.700"/><g clip-path="url(#${id})">${FACE}</g></svg>`};
document.addEventListener('DOMContentLoaded',()=>{
  const B=document.body,dark=document.documentElement.dataset.theme=='dark',who=q.get('user')||B.dataset.user||'in',kind=q.get('kind')||'page';
  B.dataset.user=who;
  const theme=`<button class="icon-btn" aria-label="${dark?'Use light theme':'Use dark theme'}">${icon(dark?'sun':'moon')}</button>`;
  const search=`<label class="search">${icon('search')}<span class="sr">Search posts</span><input class="input" placeholder="Search posts" value="${q.get('q')||''}"></label><button class="icon-btn only-s" aria-label="Search">${icon('search')}</button>`;
  const me=`<a class="avatar" href="profile.html?own=1" aria-label="Your page">M</a>`,write=`<a class="btn strong pen" href="write.html" aria-label="Write">${icon('pen')}<b>Write</b></a>`;
  const right={out:search+theme+`<a class="btn" href="login.html">Sign in</a>`+write,in:search+theme+me+write,login:theme+`<a class="btn" href="home.html">Just read</a>`,
    edit:`<span class="meta" role="status">Draft saved</span><span class="hide-s">${theme}</span><button class="btn">Preview</button><button class="btn strong">Publish</button>`,
    admin:theme+me+`<a class="btn" href="home.html?user=in">Back to site</a>`}[who];
  if(who!='none'){B.insertAdjacentHTML('afterbegin',`<header class="top"><div class="wrap"><a class="logo" href="home.html" aria-label="miniblogs, home">${mero()}<span>miniblogs</span></a>${right}</div></header>`);
  if(who!='edit')B.insertAdjacentHTML('beforeend',`<footer class="bottom"><div class="wrap"><a href="#">miniblogs</a><a href="#">About</a><a href="#">Privacy</a></div></footer>`)}
  document.querySelectorAll('[data-mero]').forEach(e=>e.innerHTML=mero(e.dataset.mero=='s'));
  document.querySelectorAll('[data-i]').forEach(e=>e.insertAdjacentHTML('afterbegin',icon(e.dataset.i)));
  document.querySelectorAll('[data-kind]').forEach(e=>e.hidden=!e.dataset.kind.split(' ').includes(kind));
  document.querySelectorAll('[data-who]').forEach(e=>e.hidden=e.dataset.who!=who);
  document.querySelectorAll('[data-own]').forEach(e=>e.hidden=(e.dataset.own=='1')!=(q.get('own')=='1'));
  if(who=='out')document.querySelectorAll('.saved').forEach(e=>e.classList.remove('saved'));
});
