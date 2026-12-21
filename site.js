(function(){
var page=document.body.getAttribute("data-page")||""; 
/* data-root: path back to the site root for pages in a sub-folder (the simulator uses data-root="../") */
var P=document.body.getAttribute("data-root")||"";
function on(p){return p===page?' class="on"':''}
  
/* ===== Same Google login as the simulator (same client id + same storage key) ===== */
var GOOGLE_CLIENT_ID="67521400455-0bt9eptaruohutmhnmlo4mpbm4lj6dqt.apps.googleusercontent.com";
var STORAGE_KEY="ngspice_cvp_user";

document.getElementById("site-header").outerHTML='<header class="site"><div class="wrap nav"><a class="brand" href="'+P+'index.html" aria-label="Home"><svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#0f2740"/><path d="M4 16h5l2-6 4 12 3-9 2 3h8" fill="none" stroke="#4cc3ff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><div><b>NGSpice Realistic</b><span> Circuit Simulator</span></div></a>'+
'<nav class="links" id="menu" aria-label="Main"><a href="'+P+'index.html"'+on("home")+'>Home</a><a href="'+P+'docs.html"'+on("docs")+'>Docs</a><a href="'+P+'manual.html"'+on("manual")+'>User Manual</a><a href="'+P+'calc.html"'+on("calc")+'>Calculators</a><a href="/community"'+on("community")+'>Community</a><a href="'+P+'index.html#resistor">Resistor Game</a><a href="'+P+'index.html#about">About Me</a><a href="'+P+'index.html#contact">Contact Me</a><a href="/simulator" class="cta'+(page==="simulator"?' live':'')+'">'+(page==="simulator"?"NGSpice Simulator":"▶ Launch Simulator")+'</a></nav>'+
'<div id="auth-area"><button type="button" id="login-btn" title="Login with Google"><i class="fa-brands fa-google" aria-hidden="true"></i><span>Login</span></button>'+
'<div id="user-chip"><img id="user-avatar" src="" alt=""><span id="user-name"></span><button type="button" id="logout-btn" title="Logout"><i class="fa-solid fa-right-from-bracket" aria-hidden="true"></i></button></div></div>'+
'<button class="ib" id="theme" title="Switch light / dark theme" aria-label="Switch light or dark theme"><i class="fa-solid fa-moon th-moon"></i><i class="fa-solid fa-sun th-sun"></i></button><button class="ib" id="burger" aria-label="Menu"><i class="fa-solid fa-bars"></i></button></div></header>'+
'<div id="login-modal-overlay"><div id="login-modal"><button type="button" id="login-modal-close" title="Close">&times;</button><div class="login-modal-icon"><i class="fa-brands fa-google" aria-hidden="true"></i></div><h3>Sign in</h3><p id="login-modal-msg">Sign in with Google to unlock all NGSpice features in the simulator.</p><div id="g_id_signin_container"></div></div></div>';

document.getElementById("site-footer").outerHTML='<footer class="site"><div class="wrap"><div>&copy; 2026 Md. Anisur Rahman &middot; NGSpice Realistic Circuit Simulator</div><div><a href="/simulator">Simulator</a><a href="'+P+'calc.html">Calculators</a><a href="/community">Community</a><a href="'+P+'docs.html">Docs</a><a href="'+P+'manual.html">User Manual</a><a href="https://github.com/AnisurRahmanJU/NGSpice-Realistic-Circuit" target="_blank" rel="noopener noreferrer">GitHub ↗️</a><a href="mailto:poetanis@gmail.com">E-mail ↗️</a></div></div></footer>';

var root=document.documentElement,menu=document.getElementById("menu");
try{var t=localStorage.getItem("theme");if(t)root.setAttribute("data-theme",t)}catch(e){}
document.getElementById("theme").onclick=function(){var c=root.getAttribute("data-theme");var dark=c==="dark"||(!c&&matchMedia("(prefers-color-scheme:dark)").matches);var n=dark?"light":"dark";root.setAttribute("data-theme",n);try{localStorage.setItem("theme",n)}catch(e){}};
document.getElementById("burger").onclick=function(){menu.classList.toggle("open")};
menu.addEventListener("click",function(e){if(e.target.tagName==="A")menu.classList.remove("open")});

/* ===== Login logic ===== */
/* ===== Shared Google Users counter (online, same number in every browser) =====
   Uses the free Abacus counter API (https://abacus.jasoncameron.dev, no key). Each account gets its own anonymous key
   (a SHA-256 hash of its Google id, never the email), so one account is counted once everywhere; the first hit of that key adds 1 to "users". */
var STATS_API="https://abacus.jasoncameron.dev",STATS_NS="ngspice-realistic-circuit-simulator";
/* one hit on a shared counter; if the key does not exist yet, create it and hit again */
function ngspiceHit(key){
  var u=STATS_API+"/hit/"+STATS_NS+"/"+key;
  return fetch(u,{keepalive:true}).then(function(r){if(!r.ok)throw 0;return r.json()}).catch(function(){
    return fetch(STATS_API+"/create/"+STATS_NS+"/"+key+"?initializer=0").catch(function(){}).then(function(){
      return fetch(u,{keepalive:true}).then(function(r){if(!r.ok)throw 0;return r.json()})});
  });
}
window.ngspiceHit=ngspiceHit;
function countNewGoogleUser(p){
  var id=String(p&&(p.email||p.sub)||"").toLowerCase();if(!id||!window.fetch)return;
  function hex(buf){return Array.prototype.map.call(new Uint8Array(buf),function(b){return("0"+b.toString(16)).slice(-2)}).join("")}
  var h=window.crypto&&crypto.subtle?crypto.subtle.digest("SHA-256",new TextEncoder().encode("ngspice|"+id)).then(hex):Promise.resolve(id.replace(/[^a-z0-9]/gi,"").slice(0,40));
  h.then(function(k){
    var seenK="ngspice_counted_"+k.slice(0,16);try{if(localStorage.getItem(seenK))return}catch(e){}
    return ngspiceHit("acct_"+k.slice(0,32)).then(function(r){
      try{localStorage.setItem(seenK,"1")}catch(e){}
      if(+r.value===1)return ngspiceHit("users").then(function(){try{window.dispatchEvent(new Event("ngspice-users-changed"))}catch(e){}});
    });
  }).catch(function(){});
}

function getUser(){try{return JSON.parse(localStorage.getItem(STORAGE_KEY)||"null")}catch(e){return null}}
function setUser(u){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(u))}catch(e){}}
function clearUser(){try{localStorage.removeItem(STORAGE_KEY)}catch(e){}}
function parseJwt(token){
  try{
    var b64=token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");
    var json=decodeURIComponent(atob(b64).split("").map(function(c){return "%"+("00"+c.charCodeAt(0).toString(16)).slice(-2)}).join("")); 
    return JSON.parse(json);
  }catch(e){return null}
}
var loginBtn=document.getElementById("login-btn"),userChip=document.getElementById("user-chip"),
    overlay=document.getElementById("login-modal-overlay");

function updateAuthUI(){
  var u=getUser();
  if(u){
    loginBtn.style.display="none";userChip.style.display="flex";
    document.getElementById("user-avatar").src=u.picture||"";
    document.getElementById("user-name").textContent=u.name||u.email||"Signed in";
  }else{
    loginBtn.style.display="inline-flex";userChip.style.display="none";
  }
  /* lets a page (the simulator) react to login / logout */
  try{window.dispatchEvent(new CustomEvent("ngspice-auth",{detail:{user:u}}))}catch(e){}
}
function registerStored(){var u=getUser();if(u)countNewGoogleUser(u)}
function googleReady(){return window.google&&google.accounts&&google.accounts.id}
function handleCredentialResponse(resp){
  var p=parseJwt(resp.credential);if(!p)return;
  setUser({name:p.name,email:p.email,picture:p.picture});
  /* Google Users counter (shared by ALL browsers through a free online counter): +1 only the first time a new account signs in */
  countNewGoogleUser(p);
  updateAuthUI();closeModal();
}
function initGoogle(retries){
  if(googleReady()){
    google.accounts.id.initialize({client_id:GOOGLE_CLIENT_ID,callback:handleCredentialResponse,auto_select:false,cancel_on_tap_outside:true});
    return;
  }
  if(retries>0)setTimeout(function(){initGoogle(retries-1)},150);
}
function openModal(msg){
  if(msg)document.getElementById("login-modal-msg").textContent=msg;
  overlay.style.display="flex";
  try{
    if(googleReady()){
      var c=document.getElementById("g_id_signin_container");c.innerHTML="";
      google.accounts.id.renderButton(c,{theme:"outline",size:"large",type:"standard",shape:"pill"});
      google.accounts.id.prompt();
    }
  }catch(e){}
}
function closeModal(){overlay.style.display="none"}
  
/* load Google Identity Services */
var gs=document.createElement("script");gs.src="https://accounts.google.com/gsi/client";gs.async=true;gs.defer=true;
document.head.appendChild(gs);

loginBtn.addEventListener("click",function(){openModal("Sign in with Google to unlock all NGSpice features.")});
document.getElementById("logout-btn").addEventListener("click",function(){
  if(!confirm("Do you want to logout?"))return;
  clearUser();updateAuthUI();
  if(googleReady())google.accounts.id.disableAutoSelect();
});
document.getElementById("login-modal-close").addEventListener("click",closeModal);
overlay.addEventListener("click",function(e){if(e.target===overlay)closeModal()});
document.addEventListener("keydown",function(e){if(e.key==="Escape")closeModal()});
window.addEventListener("storage",function(e){if(e.key===STORAGE_KEY)updateAuthUI()});

updateAuthUI();registerStored();initGoogle(40);
})();
/* clean links: loads link.js from the same folder (no index.html, no .html where the host allows) */
(function(){var s=document.createElement("script");s.src="link.js";document.head.appendChild(s)})();

/* footer: centered on mobile, default (left / right) on desktop */
(function(){var st=document.createElement("style");st.textContent="@media(max-width:700px){footer.site .wrap{justify-content:center;text-align:center}footer.site .wrap>div{width:100%}footer.site a{margin:0 8px}}";document.head.appendChild(st)})();

/* header: keep logo, nav links, Launch Simulator, user chip and theme icon from overlapping */
(function(){var st=document.createElement("style");st.textContent="header.site .nav{flex-wrap:nowrap!important;gap:10px}header.site .brand{flex:0 0 auto!important}header.site .links a{white-space:nowrap}header.site .links a.cta{flex:0 0 auto}header.site #auth-area,header.site .ib{flex:0 0 auto!important}header.site #user-name{max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}@media(min-width:901px){header.site .links{min-width:0!important;flex:1 1 0!important;flex-wrap:wrap!important;justify-content:flex-end!important;margin-left:auto!important;row-gap:0}}@media(min-width:901px) and (max-width:1900px){header.site #user-name,header.site #login-btn span{display:none}}@media(min-width:901px) and (max-width:1900px){header.site .links{gap:0!important}header.site .links a{padding-left:9px;padding-right:9px;font-size:14px}}@media(min-width:901px) and (max-width:1300px){header.site .links a{padding-left:6px;padding-right:6px;font-size:13px}header.site .brand{font-size:14px}}@media(min-width:901px) and (max-width:1100px){header.site .brand span{display:none}}";document.head.appendChild(st)})();

/* home page: highlight Resistor Game / About Me / Contact Me (same gray as the other menu links) while their section is shown or clicked */
(function(){
  if((document.body.getAttribute("data-page")||"")!=="home")return;
  var ids=["resistor","about","contact"],links={},home=null;
  var all=document.querySelectorAll("header.site nav.links a");
  for(var i=0;i<all.length;i++){
    var h=all[i].getAttribute("href")||"";
    ids.forEach(function(id){if(h.slice(-(id.length+1))==="#"+id)links[id]=all[i]});
    if(all[i].classList.contains("on"))home=all[i];
  }
  /* browser tab title follows the section: "Resistor Game - NGSpice Realistic Circuit Simulator", "About Me - ...", "Contact Me - ..."; back at the top it returns to the page's own title */
  var names={resistor:"Resistor Game",about:"About Me",contact:"Contact Me"},baseTitle=document.title,SUF=" - NGSpice Realistic Circuit Simulator";
  function set(id){
    if(home)home.classList.toggle("on",!id);
    ids.forEach(function(k){if(links[k])links[k].classList.toggle("on",k===id)});
    var nt=id?names[id]+SUF:baseTitle;
    if(document.title!==nt)document.title=nt;
  }
  ids.forEach(function(k){if(links[k])links[k].addEventListener("click",function(){set(k)})});
  function current(){
    var cur=null,y=110;
    ids.forEach(function(k){var el=document.getElementById(k);if(el&&el.getBoundingClientRect().top<=y)cur=k});
    var last=document.documentElement;
    if(window.innerHeight+window.pageYOffset>=last.scrollHeight-4){var c=document.getElementById("contact");if(c)cur="contact"}
    return cur;
  }
  function sync(){set(current())}
  window.addEventListener("scroll",sync,{passive:true});
  window.addEventListener("hashchange",function(){setTimeout(sync,60)});
  window.addEventListener("load",sync);
  sync();
})();

/* new tabs: footer links open in a new tab on every page; on the simulator the header links do too (so an open circuit is never lost) */
(function(){
  function blank(a){if(a.classList.contains("live"))return;var h=a.getAttribute("href")||"";if(!h||h.charAt(0)==="#"||/^mailto:|^tel:|^javascript:/i.test(h))return;a.target="_blank";a.rel="noopener noreferrer"}
  var sim=!!document.body.getAttribute("data-root");
  var sel="footer.site a"+(sim?",header.site nav.links a,header.site a.brand":"");
  [].forEach.call(document.querySelectorAll(sel),blank);
})();

/* ===== Simulated-circuit counter (shared by ALL browsers through the online counter; index.html shows it) =====
   +1 only on the simulator: when /simulator (or /simulator/) opens, when an example (1-200) is loaded
   (topic / example list / search) or when a new circuit is created. docs.html and calc.html are not counted by themselves.
   The live demo on index.html is the simulator inside an iframe and is not counted either. */
(function(){
  var KEY="ngspice_stats_v1";
  var framed=false;try{framed=window.self!==window.top}catch(e){framed=true}
  var sim=!!document.body.getAttribute("data-root");
  function bump(n){if(framed||!sim)return;try{if(window.ngspiceHit)window.ngspiceHit("circuits").catch(function(){})}catch(e){}}
  window.ngspiceCount=bump;
  if(!sim)return;
  bump();
  document.addEventListener("click",function(e){var t=e.target;if(t&&t.closest&&t.closest("#bNew"))bump()},true);
  document.addEventListener("change",function(e){var i=e.target&&e.target.id;if(i==="topic"||i==="exsel")bump()},true);
})();
