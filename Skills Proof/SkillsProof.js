(function(){
var $=function(s){return document.querySelector(s)};
var mem={};
function load(k,d){try{var v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return mem[k]!==undefined?mem[k]:d}}
function save(k,v){mem[k]=v;try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function validLink(u){try{return new URL(u).protocol==="https:"}catch(e){return false}}

var data=load("sp_data",{name:"",headline:"",items:[]});
function persist(){save("sp_data",data)}

/* fingerprint: SHA-256 of the entry's key fields, first 16 hex characters */
async function fp(e){
  if(!(window.crypto&&crypto.subtle))return "unavailable";
  var s=JSON.stringify([e.type,e.name,e.issuer,e.skill,e.date,e.proof]);
  var b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b)).map(function(x){return x.toString(16).padStart(2,"0")}).join("").slice(0,16);
}
async function status(e){
  var now=await fp(e);
  if(now==="unavailable")return "na";
  return now===e.fp?"ok":"bad";
}
function badge(st,e){
  if(st==="ok")return '<span class="ok">🔒 Fingerprint matches ('+esc(e.fp.slice(0,8))+')</span>';
  if(st==="bad")return '<span class="bad">⚠️ Edited after it was created</span>';
  return '<span class="muted">Fingerprint check unavailable</span>';
}
function cardHtml(e,st,del,i){
  return '<div class="proof"><span class="chip">'+esc(e.type)+'</span><span class="chip sk">'+esc(e.skill)+'</span><br>'+
   '<b>'+esc(e.name)+'</b><br><span class="muted">'+esc(e.issuer)+(e.date?' · '+esc(e.date):'')+'</span><br>'+
   (validLink(e.proof)?'<a href="'+esc(e.proof)+'" target="_blank" rel="noopener noreferrer">Open proof ↗</a>':'<span class="bad">No valid proof link</span>')+
   '<br>'+badge(st,e)+(del?'<br><button class="ghost" data-del="'+i+'" style="margin-top:6px">Delete</button>':'')+'</div>';
}

/* routing */
var VIEWS=["wall","add","share","check"];
function route(){
  var h=location.hash.slice(1);var v=VIEWS.indexOf(h)>-1?h:"wall";
  document.querySelectorAll("[data-view]").forEach(function(s){s.hidden=s.getAttribute("data-view")!==v});
  document.querySelectorAll("nav a").forEach(function(a){a.classList.toggle("on",a.getAttribute("href")==="#"+v)});
  if(v==="wall")renderWall();
  if(v==="share")renderShare();
}
addEventListener("hashchange",route);

/* wall */
$("#pname").addEventListener("input",function(){data.name=this.value;persist()});
$("#pline").addEventListener("input",function(){data.headline=this.value;persist()});
$("#skillFilter").addEventListener("change",renderWall);
async function renderWall(){
  $("#pname").value=data.name;$("#pline").value=data.headline;
  var sel=$("#skillFilter"),cur=sel.value;
  var skills=[];data.items.forEach(function(e){if(skills.indexOf(e.skill)<0)skills.push(e.skill)});
  sel.innerHTML='<option value="">All skills</option>'+skills.map(function(s){return '<option'+(s===cur?' selected':'')+' value="'+esc(s)+'">'+esc(s)+'</option>'}).join("");
  var list=data.items.map(function(e,i){return{e:e,i:i}}).filter(function(x){return !sel.value||x.e.skill===sel.value});
  var sts=await Promise.all(data.items.map(status));
  var intact=sts.filter(function(s){return s==="ok"}).length;
  $("#stats").innerHTML=[[data.items.length,"Proofs"],[skills.length,"Skills"],[intact,"Intact"]].map(function(x){return '<div class="stat"><b>'+x[0]+'</b><span>'+x[1]+'</span></div>'}).join("");
  $("#wallList").innerHTML=list.length?list.map(function(x){return cardHtml(x.e,sts[x.i],true,x.i)}).join(""):'<p class="muted">No proofs yet. Add your first one.</p>';
}
$("#wallList").addEventListener("click",function(e){
  var d=e.target.getAttribute("data-del");
  if(d!==null){data.items.splice(+d,1);persist();renderWall()}
});

/* add */
$("#addBtn").onclick=async function(){
  var e={type:$("#type").value,name:$("#name").value.trim(),issuer:$("#issuer").value.trim(),skill:$("#skill").value.trim(),date:$("#date").value,proof:$("#proof").value.trim()};
  var msg=$("#addMsg");
  if(!e.name||!e.issuer||!e.skill){msg.textContent="Please fill in the title, issuer and skill.";return}
  if(!validLink(e.proof)){msg.textContent="The proof link must start with https://";return}
  e.fp=await fp(e);
  data.items.unshift(e);persist();
  ["#name","#issuer","#skill","#date","#proof"].forEach(function(s){$(s).value=""});
  msg.textContent="Added ✓ See it on My proofs.";
};

/* share */
function encode(o){return btoa(unescape(encodeURIComponent(JSON.stringify(o))))}
function decode(c){return JSON.parse(decodeURIComponent(escape(atob(c.replace(/\s+/g,"")))))}
function renderShare(){$("#shareCode").value=data.items.length?encode(data):""}
$("#copyCode").onclick=function(){
  var t=$("#shareCode");t.select();
  try{navigator.clipboard.writeText(t.value);this.textContent="Copied ✓"}catch(e){this.textContent="Select and copy manually"}
};

/* check */
$("#checkBtn").onclick=async function(){
  var out=$("#checkOut");out.hidden=false;
  var o;
  try{
    o=decode($("#codeIn").value);
    if(!o||!Array.isArray(o.items))throw 0;
    o.items=o.items.slice(0,200).map(function(e){var r={};["type","name","issuer","skill","date","proof","fp"].forEach(function(k){r[k]=String(e[k]==null?"":e[k]).slice(0,300)});return r});
  }catch(err){out.innerHTML='<p class="bad">That code could not be read. Ask the sender for a fresh one.</p>';return}
  var sts=await Promise.all(o.items.map(status));
  var bad=sts.filter(function(s){return s==="bad"}).length;
  out.innerHTML='<h2>'+esc(o.name||"Unnamed profile")+'</h2><p class="muted">'+esc(o.headline||"")+'</p>'+
   (bad?'<p class="bad">⚠️ '+bad+' of '+o.items.length+' entries were edited after creation.</p>':'<p class="ok">All '+o.items.length+' fingerprints match.</p>')+
   o.items.map(function(e,i){return cardHtml(e,sts[i],false,i)}).join("");
};

route();
})();