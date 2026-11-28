// Supabase bilgilerini buraya ekle: Project URL ve anon/public key.
const SUPABASE_URL = "https://ihdnvvrlaoucpdcxivll.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImloZG52dnJsYW91Y3BkY3hpdmxsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3NTQ0NzIsImV4cCI6MjExMTMzMDQ3Mn0.VA0g-tXZqGInsGwODU9jxxFdnLysNPTFKcOCo6hO0_8";
const configured = SUPABASE_URL.startsWith("https://") && SUPABASE_ANON_KEY.startsWith("ey");
const db = configured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

const $ = (id) => document.getElementById(id);
let mode = "login", currentUser = null, currentProfile = null, currentPage = "overview";
const POSITIONS=[{v:"GK",n:"Kaleci"},{v:"CB",n:"Stoper"},{v:"LB",n:"Sol bek"},{v:"RB",n:"Sağ bek"},{v:"CDM",n:"Ön libero"},{v:"CM",n:"Merkez orta saha"},{v:"CAM",n:"Ofansif orta saha"},{v:"LM",n:"Sol orta saha"},{v:"RM",n:"Sağ orta saha"},{v:"LW",n:"Sol kanat"},{v:"RW",n:"Sağ kanat"},{v:"ST",n:"Forvet"}];
function positionOptions(selected=""){return `<option value="">Seç</option>${POSITIONS.map(p=>`<option value="${p.v}" ${p.v===selected?"selected":""}>${p.n} (${p.v})</option>`).join("")}`}
document.querySelectorAll("[data-position-select]").forEach(s=>s.innerHTML=positionOptions());

function toast(msg){const el=$("toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
function show(id){["auth-screen","pending-screen","dashboard-screen"].forEach(x=>$(x).classList.toggle("hidden",x!==id))}
function setMode(next){mode=next;document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode));document.querySelectorAll(".signup-only").forEach(el=>el.classList.toggle("hidden",mode!=="signup"));$("first-position").required=mode==="signup";$("auth-submit").textContent=mode==="signup"?"Kayıt ol":"Giriş yap";$("auth-message").textContent=""}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.mode)));

$("auth-form").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!db){$("auth-message").textContent="Önce README dosyasındaki Supabase kurulumunu tamamlamalısın.";return}
  const rawIdentifier=$("username").value.trim(), password=$("password").value, name=$("player-name").value.trim();
  const identity=rawIdentifier.includes("@")?rawIdentifier.toLowerCase():normalizeUsername(rawIdentifier);
  if(mode==="signup" && rawIdentifier.includes("@")){$("auth-message").textContent="Kayıt için e-posta değil kullanıcı adı yazmalısın.";return}
  if(!identity.includes("@") && !/^[a-z0-9_]{3,24}$/.test(identity)){$("auth-message").textContent="Kullanıcı adı 3–24 karakter olmalı; harf, rakam ve _ kullanabilirsin.";return}
  const email=identity.includes("@")?identity:`${identity}@fc27.invalid`;
  const preferredPositions=[$("first-position").value,$("second-position").value,$("third-position").value].filter(Boolean);
  if(mode==="signup" && preferredPositions.length!==new Set(preferredPositions).size){$("auth-message").textContent="Üç mevki tercihi birbirinden farklı olmalı.";return}
  $("auth-submit").disabled=true;
  try{
    if(mode==="signup"){
      if(!name) throw new Error("Oyuncu adını yazmalısın.");
      const {data,error}=await db.auth.signUp({email,password,options:{data:{display_name:name,username:rawIdentifier.trim(),first_position:$("first-position").value,second_position:$("second-position").value,third_position:$("third-position").value}}});
      if(error) throw error;
      if(data.session){await loadUser()}
      else $("auth-message").textContent="Kayıt tamamlanmadı. Supabase Email sağlayıcısının açık ve Confirm email ayarının kapalı olduğunu kontrol et.";
    }else{
      const {error}=await db.auth.signInWithPassword({email,password});if(error)throw error;await loadUser();
    }
  }catch(err){$("auth-message").textContent=err.message}
  finally{$("auth-submit").disabled=false}
});

async function loadUser(){
  const {data:{user},error}=await db.auth.getUser();if(error||!user){show("auth-screen");return}
  currentUser=user;
  const {data:profile,error:profileError}=await db.from("profiles").select("*").eq("id",user.id).maybeSingle();
  if(profileError) throw profileError;
  if(!profile){show("pending-screen");return}
  currentProfile=profile;
  if(profile.status!=="approved"){show("pending-screen");return}
  $("user-role").textContent=profile.role==="captain"?"KAPTAN":profile.role==="assistant"?"YARDIMCI KAPTAN":"OYUNCU";
  document.querySelectorAll(".admin-only").forEach(el=>el.classList.toggle("hidden",!["captain","assistant"].includes(profile.role)));
  $("today").textContent=new Intl.DateTimeFormat("tr-TR",{day:"numeric",month:"long",year:"numeric"}).format(new Date());
  $("welcome-text").textContent=`Hoş geldin ${profile.display_name||user.email}`;
  await loadBranding();show("dashboard-screen");await renderPage("overview");await refreshPendingCount();
}
async function logout(){if(db)await db.auth.signOut();currentUser=null;currentProfile=null;show("auth-screen")}
$("logout").addEventListener("click",logout);$("pending-logout").addEventListener("click",logout);

document.querySelectorAll("[data-page]").forEach(b=>b.addEventListener("click",()=>renderPage(b.dataset.page)));
function timeUntil(date){const ms=new Date(date)-new Date();if(ms<=0)return "Başladı";const m=Math.floor(ms/60000),d=Math.floor(m/1440),h=Math.floor(m%1440/60),mi=m%60;return d?`${d} gün ${h} sa`:h?`${h} sa ${mi} dk`:`${mi} dk`}
function leaderRows(rows,fmt=v=>v){const max=rows.length?rows[0].v:0;return rows.length?rows.map((r,i)=>`<div class="leader-row"><span class="leader-rank">${i+1}</span><div class="leader-main"><div class="leader-top"><b>${escapeHtml(r.name)}</b><span>${fmt(r.v)}</span></div><div class="leader-bar"><i style="width:${max?Math.max(6,r.v/max*100):0}%"></i></div></div></div>`).join(""):'<div class="empty">Henüz veri yok.</div>'}
async function renderOverview(){
  const content=$("page-content"),T={league:"Lig",tournament:"Turnuva",training:"Antrenman"};
  const [pl,mt,st,orgRes]=await Promise.all([db.from("profiles").select("id,display_name,username").eq("status","approved"),db.from("matches").select("id,competition_id,opponent,match_type,match_date,competition,goals_for,goals_against").order("match_date",{ascending:true}),db.from("player_stats").select("player_id,match_id,goals,assists,rating,played"),db.from("team_competitions").select("id,event_type,title,starts_at,status").order("starts_at",{ascending:false})]);
  const err=pl.error||mt.error||st.error||orgRes.error;if(err){content.innerHTML=`<div class="empty">${escapeHtml(err.message)}</div>`;return}
  const players=pl.data||[],matches=mt.data||[],organizations=orgRes.data||[],now=new Date(),nameOf=id=>{const x=players.find(p=>p.id===id);return x?(x.display_name||x.username||"Oyuncu"):null};
  const upcoming=matches.filter(m=>new Date(m.match_date)>=now),played=matches.filter(m=>m.goals_for!==null&&m.goals_against!==null).reverse(),official=played.filter(m=>m.match_type!=="training");
  const res=m=>m.goals_for>m.goals_against?"w":m.goals_for<m.goals_against?"l":"d",letter={w:"G",d:"B",l:"M"};
  const rec={w:0,d:0,l:0},gf=official.reduce((a,m)=>a+m.goals_for,0),ga=official.reduce((a,m)=>a+m.goals_against,0);official.forEach(m=>rec[res(m)]++);
  const tot=new Map();for(const r of st.data||[]){if(r.played===false)continue;const t=tot.get(r.player_id)||{g:0,a:0,r:[]};t.g+=r.goals||0;t.a+=r.assists||0;if(r.rating!==null)t.r.push(Number(r.rating));tot.set(r.player_id,t)}
  const board=f=>[...tot.entries()].map(([id,t])=>({name:nameOf(id),v:f(t)})).filter(x=>x.name&&x.v>0).sort((a,b)=>b.v-a.v).slice(0,5);
  const goals=board(t=>t.g),assists=board(t=>t.a),ratings=board(t=>t.r.length?t.r.reduce((a,b)=>a+b,0)/t.r.length:0).map(x=>({...x,v:Number(x.v.toFixed(1))}));
  const next=upcoming[0],later=upcoming.slice(1,4),last5=official.slice(0,5);
  const card=(l,v,n)=>`<div class="stat-card"><div class="stat-label">${l}</div><div class="stat-value">${v}</div><div class="stat-note">${n}</div></div>`;
  content.innerHTML=`<div class="grid-cards">${card("Kayıtlı oyuncu",players.length,"Onaylı takım üyesi")}${card("Oynanan maç",played.length,`${matches.length-played.length} maç bekliyor`)}${card("G – B – M",`${rec.w}–${rec.d}–${rec.l}`,"Lig ve turnuva maçları")}${card("Atılan / yenen",`${gf} / ${ga}`,`Averaj ${gf-ga>0?"+":""}${gf-ga}`)}</div>
  <div class="section-grid ov-row"><div class="panel ov-hero"><p class="eyebrow">SIRADAKİ MAÇ</p>${next?`<div class="ov-next"><div><span class="event-type event-${(T[next.match_type]||"Lig").toLowerCase()==="lig"?"lig":(T[next.match_type]||"").toLowerCase()}">${T[next.match_type]||"Maç"}</span><h3>${escapeHtml(next.opponent)}</h3><p>${displayDateTime(next.match_date)}${next.competition?` · ${escapeHtml(next.competition)}`:""}</p></div><div class="ov-count"><small>KALAN</small><strong>${timeUntil(next.match_date)}</strong></div></div>${later.length?`<div class="ov-later">${later.map(m=>`<div><span>${displayDateTime(m.match_date)}</span><b>${escapeHtml(m.opponent)}</b><em>${T[m.match_type]||""}</em></div>`).join("")}</div>`:""}`:'<div class="empty">Planlı maç yok. Maçlar bölümünden organizasyon açıp maç ekleyebilirsin.</div>'}</div>
  <div class="panel"><h3>Son sonuçlar</h3>${last5.length?`<div class="form-strip">${last5.slice().reverse().map(m=>`<span class="form-chip ${res(m)}" title="${escapeHtml(m.opponent)} ${m.goals_for}-${m.goals_against}">${letter[res(m)]}</span>`).join("")}</div><div class="result-list">${last5.map(m=>`<div class="result-row"><span class="form-chip sm ${res(m)}">${letter[res(m)]}</span><b>${escapeHtml(m.opponent)}</b><span class="result-score">${m.goals_for} – ${m.goals_against}</span></div>`).join("")}</div>`:'<div class="empty">Skoru girilmiş lig/turnuva maçı yok.</div>'}</div></div>
  <div class="panel home-organizations"><div class="row-between"><h3>Organizasyonlar</h3><button class="action-btn" id="home-open-organizations">Hepsini gör</button></div>${organizations.length?organizations.slice(0,4).map(c=>{const ms=matches.filter(m=>String(m.competition_id)===String(c.id)&&m.goals_for!==null&&m.goals_against!==null);const w=ms.filter(m=>Number(m.goals_for)>Number(m.goals_against)).length,d=ms.filter(m=>Number(m.goals_for)===Number(m.goals_against)).length,l=ms.length-w-d;return `<div class="home-org-row"><div><b>${escapeHtml(c.title)}</b><small>${c.status==="completed"?"Tamamlandı":"Devam ediyor"} · ${ms.length} maç</small></div><strong>W ${w} · D ${d} · L ${l}</strong></div>`}).join(""):'<div class="empty">Henüz organizasyon oluşturulmadı.</div>'}</div>\n  <div class="ov-three"><div class="panel"><h3>⚽ Gol krallığı</h3>${leaderRows(goals)}</div><div class="panel"><h3>🎯 Asist krallığı</h3>${leaderRows(assists)}</div><div class="panel"><h3>⭐ Rating ortalaması</h3>${leaderRows(ratings,v=>v.toFixed(1))}</div></div>`;\n  $("home-open-organizations")?.addEventListener("click",()=>renderPage("matches"));
}
let teamBrand={name:"",accent:"",logo:""};
const HEX=/^#[0-9a-f]{6}$/i,ACCENTS=["#a7f36b","#6bc4ff","#ffb35c","#ff8fc2","#c9a3ff","#ffe066"];
const TIERS={gold:["#f7e08a","#b88a25","#2a2007"],silver:["#eef2f5","#8996a1","#1b242b"],bronze:["#e6b184","#8a5632","#2a170a"],none:["#41545f","#1b2932","#f3f7f8"]};
function applyBranding(){
  const r=document.documentElement.style,a=HEX.test(teamBrand.accent||"")?teamBrand.accent:"";
  if(a){r.setProperty("--green",a);r.setProperty("--green2",`color-mix(in srgb, ${a} 78%, #000)`)}else{r.removeProperty("--green");r.removeProperty("--green2")}
  document.querySelectorAll(".brand-mark").forEach(el=>{
    if((teamBrand.logo||"").startsWith("data:image/")){const img=new Image();img.alt="";img.src=teamBrand.logo;el.classList.add("has-logo");el.replaceChildren(img)}
    else{el.classList.remove("has-logo");el.textContent="27"}
  });
  const s=document.querySelector(".brand.compact strong");if(s)s.textContent=(teamBrand.name||"FC 27 MANAGER").toUpperCase();
}
async function loadBranding(){const {data}=await db.from("team_settings").select("team_name,accent,logo").eq("id",true).maybeSingle();teamBrand={name:data?.team_name||"",accent:data?.accent||"",logo:data?.logo||""};applyBranding()}
function resizeLogo(file){return new Promise((res,rej)=>{
  if(file.size>5e6){rej(new Error("Logo 5 MB'tan küçük olmalı."));return}
  const url=URL.createObjectURL(file),img=new Image();
  img.onload=()=>{const c=document.createElement("canvas"),S=192;c.width=c.height=S;const x=c.getContext("2d"),m=Math.min(img.width,img.height);x.drawImage(img,(img.width-m)/2,(img.height-m)/2,m,m,0,0,S,S);URL.revokeObjectURL(url);res(c.toDataURL("image/png"))};
  img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error("Görsel okunamadı."))};img.src=url;
})}
function brandPanelHtml(){
  const a=HEX.test(teamBrand.accent||"")?teamBrand.accent:"#a7f36b";
  return `<div class="panel brand-panel"><p class="eyebrow">TAKIM KİMLİĞİ</p><h3>İsim, renk ve logo</h3><form id="brand-form"><div class="brand-fields"><label>Takım adı<input id="brand-name" maxlength="30" value="${escapeHtml(teamBrand.name)}" placeholder="Takımının adı"/></label><label>Logo (kare görsel önerilir)<input id="brand-logo" type="file" accept="image/*"/></label></div><div class="brand-colors"><span>Ana renk</span>${ACCENTS.map(c=>`<button type="button" class="swatch ${c===a?"on":""}" data-accent="${c}" style="background:${c}" aria-label="${c}"></button>`).join("")}<input type="color" id="brand-accent" value="${a}"/></div><div class="brand-actions"><button class="action-btn green">Kaydet</button><button type="button" class="action-btn" id="brand-reset">Varsayılana dön</button></div></form></div>`;
}
function initBrandForm(){
  let accent=HEX.test(teamBrand.accent||"")?teamBrand.accent:"",logo=teamBrand.logo||"";
  const form=$("brand-form"),picker=$("brand-accent");
  const setAccent=c=>{accent=c;picker.value=c;form.querySelectorAll(".swatch").forEach(b=>b.classList.toggle("on",b.dataset.accent===c));teamBrand={...teamBrand,accent:c};applyBranding()};
  form.querySelectorAll(".swatch").forEach(b=>b.addEventListener("click",()=>setAccent(b.dataset.accent)));
  picker.addEventListener("input",()=>setAccent(picker.value));
  $("brand-logo").addEventListener("change",async e=>{const f=e.target.files[0];if(!f)return;try{logo=await resizeLogo(f);teamBrand={...teamBrand,logo};applyBranding();toast("Logo hazır; Kaydet'e bas.")}catch(err){toast(err.message)}});
  $("brand-reset").addEventListener("click",()=>{accent="";logo="";teamBrand={...teamBrand,accent:"",logo:""};applyBranding();toast("Varsayılana dönüldü; onaylamak için Kaydet'e bas.")});
  form.addEventListener("submit",async e=>{
    e.preventDefault();const name=$("brand-name").value.trim();
    const {error}=await db.from("team_settings").upsert({id:true,team_name:name||null,accent:accent||null,logo:logo||null,updated_by:currentUser.id,updated_at:new Date().toISOString()},{onConflict:"id"});
    if(error){toast(error.message+" — team_branding_migration.sql çalıştırıldı mı?");return}
    teamBrand={name,accent,logo};applyBranding();toast("Takım kimliği kaydedildi.");
  });
}
function loadImage(src){return new Promise(res=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>res(null);i.src=src})}
async function sharePng(blob,filename,text){const file=new File([blob],filename,{type:"image/png"});if(navigator.share&&navigator.canShare?.({files:[file]})){try{await navigator.share({title:text,text,files:[file]})}catch(err){if(err.name!=="AbortError")throw err}return}downloadBlob(blob,filename);toast("Görsel indirildi.")}
const blobOf=cv=>new Promise((res,rej)=>cv.toBlob(b=>b?res(b):rej(new Error("Görsel oluşturulamadı.")),"image/png"));
function playerAggregates(rows){const m=new Map();for(const r of rows){if(r.played===false)continue;const t=m.get(r.player_id)||{m:new Set(),g:0,a:0,r:[]};if(r.match_id!==null)t.m.add(r.match_id);t.g+=r.goals||0;t.a+=r.assists||0;if(r.rating!==null)t.r.push(Number(r.rating));m.set(r.player_id,t)}return m}
const ovrOf=t=>t&&t.r.length?Math.round(t.r.reduce((a,b)=>a+b,0)/t.r.length*10):null;
const tierOf=o=>o===null?"none":o>=75?"gold":o>=65?"silver":"bronze";
function playerCardsHtml(list,agg,manager){
  return `<div class="panel players-panel"><div class="row-between"><h3>Takım oyuncuları</h3><span class="muted small">${list.length} oyuncu</span></div><div class="pcard-grid">${list.map(p=>{
    const t=agg.get(p.id),ovr=ovrOf(t),pos=p.first_position||p.position||"—",prefs=[p.first_position||p.position,p.second_position,p.third_position].filter(Boolean).join(" · ")||"Mevki yok";
    return `<article class="pcard tier-${tierOf(ovr)}">${p.role!=="player"?`<span class="pcard-role">${p.role==="captain"?"KAPTAN":"YRD. KAPTAN"}</span>`:""}<div class="pcard-top"><div class="pcard-ovr"><b>${ovr??"—"}</b><span>${escapeHtml(pos)}</span></div><div class="pcard-avatar">${escapeHtml(playerInitials(p))}${p.shirt_number!=null?`<i>#${escapeHtml(p.shirt_number)}</i>`:""}</div></div><h4>${escapeHtml(p.display_name||"Oyuncu")}</h4><p class="pcard-user">${p.username?"@"+escapeHtml(p.username):"—"}</p><p class="pcard-prefs">${escapeHtml(prefs)}</p><div class="pcard-stats"><div><b>${t?t.m.size:0}</b><span>MAÇ</span></div><div><b>${t?t.g:0}</b><span>GOL</span></div><div><b>${t?t.a:0}</b><span>AST</span></div></div><div class="pcard-actions"><button class="action-btn" data-card-png="${p.id}">Kart indir</button>${manager?`<button class="action-btn" data-edit-player="${p.id}">Düzenle</button><button class="delete-btn" data-delete-player="${p.id}">Hesabı sil</button>`:""}</div></article>`;
  }).join("")}</div><p class="muted small" style="margin:14px 0 0">OVR = ortalama rating × 10 (rating girilmemişse “—”). 75+ altın, 65+ gümüş, altı bronz.</p></div>`;
}
async function createPlayerCardPng(p,t){
  const ovr=ovrOf(t),[c1,c2,ink]=TIERS[tierOf(ovr)],cv=document.createElement("canvas");cv.width=640;cv.height=940;const x=cv.getContext("2d");
  const g=x.createLinearGradient(0,0,640,940);g.addColorStop(0,c1);g.addColorStop(1,c2);roundRect(x,0,0,640,940,46,g);
  x.lineWidth=3;roundRect(x,18,18,604,904,32,null,ink+"55");
  x.fillStyle=ink;x.textAlign="left";x.font="800 120px Arial";x.fillText(ovr??"—",64,190);x.font="800 44px Arial";x.fillText(p.first_position||p.position||"—",68,246);
  const logo=teamBrand.logo?await loadImage(teamBrand.logo):null;
  if(logo){x.save();x.beginPath();x.arc(106,326,42,0,Math.PI*2);x.clip();x.drawImage(logo,64,284,84,84);x.restore()}
  x.beginPath();x.arc(410,300,150,0,Math.PI*2);x.fillStyle=ink+"22";x.fill();
  x.fillStyle=ink;x.textAlign="center";x.font="800 130px Arial";x.fillText(playerInitials(p),410,345);
  if(p.shirt_number!=null){x.font="800 36px Arial";x.fillText("#"+p.shirt_number,410,425)}
  x.font="800 56px Arial";x.fillText(fitCanvasText(x,p.display_name||"Oyuncu",560),320,630);
  x.globalAlpha=.75;x.font="600 24px Arial";x.fillText(p.username?"@"+p.username:"",320,674);
  x.font="600 22px Arial";x.fillText([p.first_position||p.position,p.second_position,p.third_position].filter(Boolean).join("  ·  "),320,714);x.globalAlpha=1;
  x.strokeStyle=ink+"44";x.lineWidth=2;x.beginPath();x.moveTo(80,750);x.lineTo(560,750);x.stroke();
  [[t?t.m.size:0,"MAÇ",160],[t?t.g:0,"GOL",320],[t?t.a:0,"ASİST",480]].forEach(([v,l,cx])=>{x.font="800 62px Arial";x.fillText(v,cx,830);x.globalAlpha=.75;x.font="700 22px Arial";x.fillText(l,cx,870);x.globalAlpha=1});
  x.globalAlpha=.7;x.font="700 18px Arial";x.fillText((teamBrand.name||"FC 27 PRO CLUB").toUpperCase(),320,908);x.globalAlpha=1;
  return blobOf(cv);
}
async function createCompetitionPosterPng(comp,matches,roster,statRows,mvp,mvpRank){
  const played=(matches||[]).filter(m=>m.goals_for!==null&&m.goals_against!==null);
  const wins=played.filter(m=>Number(m.goals_for)>Number(m.goals_against)).length;
  const draws=played.filter(m=>Number(m.goals_for)===Number(m.goals_against)).length;
  const losses=played.length-wins-draws;
  const gf=played.reduce((n,m)=>n+Number(m.goals_for||0),0),ga=played.reduce((n,m)=>n+Number(m.goals_against||0),0);
  const nameOf=id=>{const p=(roster||[]).find(v=>v.id===id);return p?(p.display_name||p.username||"Oyuncu"):"Oyuncu"};
  const rows=played.map(m=>{
    const stats=(statRows||[]).filter(v=>String(v.match_id)===String(m.id)&&v.played!==false);
    const scorers=stats.filter(v=>Number(v.goals||0)>0).sort((a,b)=>Number(b.goals||0)-Number(a.goals||0));
    const rated=stats.filter(v=>v.rating!==null&&v.rating!==undefined).sort((a,b)=>Number(b.rating)-Number(a.rating));
    return {match:m,scorers,best:rated[0]||null,height:Math.max(154,122+Math.max(scorers.length,1)*27)};
  });
  const height=580+rows.reduce((n,r)=>n+r.height+16,0)+90;
  const cv=document.createElement("canvas");cv.width=1080;cv.height=height;
  const x=cv.getContext("2d"),accent=HEX.test(teamBrand.accent||"")?teamBrand.accent:"#a7f36b";
  const bg=x.createLinearGradient(0,0,1080,height);bg.addColorStop(0,"#07111c");bg.addColorStop(.55,"#102633");bg.addColorStop(1,"#08131e");x.fillStyle=bg;x.fillRect(0,0,1080,height);
  x.fillStyle=accent;x.fillRect(0,0,1080,12);
  const logo=teamBrand.logo?await loadImage(teamBrand.logo):null;
  if(logo){x.save();x.beginPath();x.arc(105,92,42,0,Math.PI*2);x.clip();x.drawImage(logo,63,50,84,84);x.restore()}
  x.textAlign="left";x.fillStyle="#f4f7f8";x.font="800 31px Arial";x.fillText(fitCanvasText(x,(teamBrand.name||"FC 27 PRO CLUB").toUpperCase(),780),180,83);
  x.fillStyle="#9eb2bb";x.font="600 18px Arial";x.fillText("ORGANİZASYON SONUÇLARI",180,119);
  x.fillStyle="#fff";x.font="800 52px Arial";x.fillText(fitCanvasText(x,comp.title||"Organizasyon",950),64,205);
  x.fillStyle="#a9bbc2";x.font="700 17px Arial";x.fillText(`${played.length} MAÇ   ·   ${wins} GALİBİYET   ·   ${draws} BERABERLİK   ·   ${losses} MAĞLUBİYET   ·   ${gf} ATILAN / ${ga} YENİLEN GOL`,66,247);
  roundRect(x,64,280,952,190,24,"#1b3540","#49616b");
  x.fillStyle=accent;x.font="800 18px Arial";x.textAlign="left";x.fillText("🏆 ORGANİZASYON MVP",96,105+280);
  x.fillStyle="#fff";x.font="800 38px Arial";x.fillText(fitCanvasText(x,mvp?(mvp.display_name||mvp.username||"Oyuncu"):"MVP BELİRLENMEDİ",820),96,145+280);
  x.fillStyle="#a9bbc2";x.font="700 17px Arial";x.fillText("Rating ortalaması",96,177+280);
  x.fillStyle=accent;x.font="800 26px Arial";x.fillText(mvpRank&&Number.isFinite(Number(mvpRank.avg))?Number(mvpRank.avg).toFixed(2):"—",300,177+280);
  let y=490;
  rows.forEach(({match,scorers,best,height:cardH})=>{
    roundRect(x,y,952,cardH,18,"#142e3a","#35515d");
    const won=Number(match.goals_for)>Number(match.goals_against),draw=Number(match.goals_for)===Number(match.goals_against);
    x.textAlign="left";x.fillStyle="#9eb2bb";x.font="700 15px Arial";x.fillText(displayDateTime(match.match_date),88,y+30);
    x.fillStyle="#f5f8f8";x.font="800 25px Arial";x.fillText(fitCanvasText(x,match.opponent||"Rakip",500),88,y+66);
    x.textAlign="right";x.fillStyle=won?accent:draw?"#ffd27a":"#ff9999";x.font="800 36px Arial";x.fillText(`${match.goals_for} – ${match.goals_against}`,990,y+59);
    x.strokeStyle="#35515d";x.beginPath();x.moveTo(88,y+86);x.lineTo(992,y+86);x.stroke();
    const base=y+116;
    x.textAlign="left";x.fillStyle=accent;x.font="800 17px Arial";x.fillText("⚽ GOL ATANLAR",88,base);
    x.fillText("🏅 MAÇIN MVP'Sİ",600,base);
    if(scorers.length){scorers.forEach((st,i)=>{const yy=base+32+i*32;x.fillStyle="#f5f8f8";x.font="700 17px Arial";x.textAlign="left";x.fillText(fitCanvasText(x,nameOf(st.player_id),320),88,yy);x.textAlign="right";x.fillStyle=accent;x.fillText(`${Number(st.goals)} gol`,500,yy)})}
    else{x.fillStyle="#8fa6af";x.font="600 16px Arial";x.fillText("Gol kaydı yok",88,base+34)}
    if(best){x.textAlign="left";x.fillStyle="#fff";x.font="800 21px Arial";x.fillText(fitCanvasText(x,nameOf(best.player_id),350),600,base+36);x.fillStyle=accent;x.font="800 19px Arial";x.fillText(`Rating ${Number(best.rating).toFixed(1)}`,600,base+67)}
    else{x.textAlign="left";x.fillStyle="#8fa6af";x.font="600 16px Arial";x.fillText("Rating girilmedi",600,base+35)}
    y+=cardH+16;
  });
  if(!rows.length){x.textAlign="center";x.fillStyle="#9eb2bb";x.font="600 20px Arial";x.fillText("Henüz tamamlanmış maç yok.",540,y+45)}
  x.textAlign="center";x.fillStyle="#8299a3";x.font="600 16px Arial";x.fillText((teamBrand.name||"FC 27 PRO CLUB").toUpperCase()+"  •  BİRLİKTE DAHA GÜÇLÜ",540,height-32);
  return blobOf(cv);
}
async function createResultPosterPng(match,roster,statRows){
  const cv=document.createElement("canvas");cv.width=1080;cv.height=1350;const x=cv.getContext("2d"),accent=HEX.test(teamBrand.accent||"")?teamBrand.accent:"#a7f36b",gf=match.goals_for,ga=match.goals_against;
  const typeNames={league:"LİG",tournament:"TURNUVA",training:"ANTRENMAN"},word=gf>ga?"GALİBİYET":gf<ga?"MAĞLUBİYET":"BERABERLİK",wc=gf>ga?accent:gf<ga?"#ff8f8f":"#ffd27a",nameOf=id=>{const p=roster.find(r=>r.id===id);return p?(p.display_name||p.username||"Oyuncu"):"Oyuncu"};
  const bg=x.createLinearGradient(0,0,1080,1350);bg.addColorStop(0,"#0b1621");bg.addColorStop(.55,"#152b37");bg.addColorStop(1,"#0d1b27");x.fillStyle=bg;x.fillRect(0,0,1080,1350);
  const glow=x.createRadialGradient(540,330,10,540,330,520);glow.addColorStop(0,accent+"44");glow.addColorStop(1,accent+"00");x.fillStyle=glow;x.fillRect(0,0,1080,900);
  const logo=teamBrand.logo?await loadImage(teamBrand.logo):null;let tx=64;
  if(logo){x.save();x.beginPath();x.arc(106,98,42,0,Math.PI*2);x.clip();x.drawImage(logo,64,56,84,84);x.restore();tx=168}
  x.textAlign="left";x.fillStyle="#f5f8f6";x.font="800 34px Arial";x.fillText(fitCanvasText(x,(teamBrand.name||"FC 27 PRO CLUB").toUpperCase(),560),tx,110);
  roundRect(x,786,64,230,46,18,"#233b45");x.fillStyle=accent;x.font="800 17px Arial";x.textAlign="center";x.fillText(typeNames[match.match_type]||"MAÇ",901,93);
  x.fillStyle=accent;x.font="800 26px Arial";x.fillText("MAÇ SONUCU",540,290);x.fillStyle=wc;x.font="800 62px Arial";x.fillText(word,540,360);
  x.fillStyle="#fff";x.font="800 230px Arial";x.fillText(`${gf} – ${ga}`,540,610);
  x.font="700 34px Arial";x.fillStyle="#f5f8f6";x.fillText(fitCanvasText(x,(teamBrand.name||"TAKIMIMIZ").toUpperCase(),400),300,700);x.fillText(fitCanvasText(x,String(match.opponent||"Rakip").toUpperCase(),400),780,700);
  x.fillStyle="#a8b8bf";x.font="600 24px Arial";x.fillText(`${displayDateTime(match.match_date)}${match.competition?"   ·   "+match.competition:""}`,540,760);
  roundRect(x,64,820,952,430,28,"#1b303a","#35515d");
  const played=(statRows||[]).filter(r=>r.played!==false),goals=played.filter(r=>r.goals>0).sort((a,b)=>b.goals-a.goals).slice(0,4),assists=played.filter(r=>r.assists>0).sort((a,b)=>b.assists-a.assists).slice(0,4),rated=played.filter(r=>r.rating!==null).sort((a,b)=>b.rating-a.rating)[0];
  const col=(title,rows,key,left,right,unit)=>{x.textAlign="left";x.fillStyle=accent;x.font="800 22px Arial";x.fillText(title,left,876);x.font="700 26px Arial";if(!rows.length){x.fillStyle="#6f8189";x.fillText("—",left,930)}rows.forEach((r,i)=>{const y=930+i*52;x.fillStyle="#f5f8f6";x.textAlign="left";x.fillText(fitCanvasText(x,nameOf(r.player_id),right-left-110),left,y);x.fillStyle=accent;x.textAlign="right";x.fillText(`${r[key]} ${unit}`,right,y)})};
  col("GOLLER",goals,"goals",96,500,"gol");col("ASİSTLER",assists,"assists",580,984,"ast");
  if(rated){x.strokeStyle="#35515d";x.lineWidth=2;x.beginPath();x.moveTo(96,1170);x.lineTo(984,1170);x.stroke();x.textAlign="left";x.fillStyle="#a8b8bf";x.font="700 20px Arial";x.fillText("MAÇIN EN YÜKSEK RATİNGİ",96,1214);x.fillStyle="#f5f8f6";x.font="800 28px Arial";x.textAlign="right";x.fillText(`${nameOf(rated.player_id)}   ${Number(rated.rating).toFixed(1)}`,984,1214)}
  x.textAlign="center";x.fillStyle="#91a7af";x.font="600 16px Arial";x.fillText((teamBrand.name||"FC 27 PRO CLUB").toUpperCase()+"  ·  MAÇ AFİŞİ",540,1306);
  return blobOf(cv);
}
async function renderPage(page){
  currentPage=page;
  document.querySelectorAll("[data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
  const titles={overview:"Genel Bakış",players:"Oyuncular",squad:"Maç Kadroları",matches:"Maçlar & Kadrolar",calendar:"Takvim",stats:"İstatistikler",approvals:"Üye Onayları",tracker:"Tracker Takım Ayarları",daySquad:"Günün Kadrosu"};
  $("page-title").textContent=titles[page]||"Takım";
  if(page==="approvals"){await renderApprovals();return}
  if(page==="tracker"){await renderTrackerSettings();return}
  if(page==="squad"){await renderSquad();return}
  if(page==="daySquad"){await renderDaySquad();return}
  if(page==="matches"){await renderMatches();return}
  if(page==="calendar"){await renderCalendar();return}
  if(page==="stats"){await renderStats();return}
  if(page==="overview"){await renderOverview();return}
  const content=$("page-content");
  if(page==="overview"){
    const [players,matches,pending]=await Promise.all([
      db.from("profiles").select("id",{count:"exact",head:true}).eq("status","approved"),
      db.from("matches").select("id",{count:"exact",head:true}),
      db.from("profiles").select("id",{count:"exact",head:true}).eq("status","pending")
    ]);
    content.innerHTML=`<div class="grid-cards">
      <div class="stat-card"><div class="stat-label">Kayıtlı oyuncu</div><div class="stat-value">${players.count??0}</div><div class="stat-note">Onaylı takım üyesi</div></div>
      <div class="stat-card"><div class="stat-label">Toplam maç</div><div class="stat-value">${matches.count??0}</div><div class="stat-note">Sezon kayıtları</div></div>
      <div class="stat-card"><div class="stat-label">Onay bekleyen</div><div class="stat-value">${pending.count??0}</div><div class="stat-note">Üyelik talepleri</div></div>
      <div class="stat-card"><div class="stat-label">Takım durumu</div><div class="stat-value">ONLINE</div><div class="stat-note">Veriler eşitleniyor</div></div>
    </div><div class="section-grid"><div class="panel"><h3>Yaklaşan maçlar</h3><div class="empty">Henüz maç eklenmedi. Maçlar bölümünden ilk maçını oluşturabilirsin.</div></div><div class="panel"><h3>Takım duyurusu</h3><div class="empty">Duyurular burada görüntülenecek.</div></div></div>`;
  }else if(page==="players"){await renderPlayers();return;
  }else{
    const copy={squad:["Kadro ve formasyon","Bir sonraki geliştirme adımında sahaya oyuncu yerleştirme ve formasyon editörünü ekleyeceğiz."],matches:["Maçlar ve katılım","Maç oluşturma, katılıyorum / katılamıyorum cevapları burada olacak."],calendar:["İzin takvimi","Oyuncuların izin ve müsaitlik günlerini burada yöneteceğiz."],stats:["İstatistikler","Gol, asist, maç sayısı ve performans puanları burada tutulacak."]};
    const [title,desc]=copy[page]||["Takım",""];
    content.innerHTML=`<div class="panel"><h3>${title}</h3><div class="empty">${desc}</div></div>`;
  }
}
const FORMATIONS={
  "4-3-3":[["LW","ST","RW"],["CM","CM","CM"],["LB","CB","CB","RB"],["GK"]],
  "4-2-3-1":[["ST"],["LW","CAM","RW"],["CDM","CDM"],["LB","CB","CB","RB"],["GK"]],
  "4-4-2":[["ST","ST"],["LM","CM","CM","RM"],["LB","CB","CB","RB"],["GK"]],
  "3-5-2":[["ST","ST"],["LM","CM","CDM","CM","RM"],["CB","CB","CB"],["GK"]]
};

const POSITION_ORDER={GK:0,CB:1,LB:2,RB:3,CDM:4,CM:5,CAM:6,LM:7,RM:8,LW:9,RW:10,ST:11};
function sortPlayersByPosition(players){return [...players].sort((a,b)=>{const ap=a.first_position||a.position||a.second_position||a.third_position||"",bp=b.first_position||b.position||b.second_position||b.third_position||"";return (POSITION_ORDER[ap]??99)-(POSITION_ORDER[bp]??99)||String(a.display_name||a.username||"").localeCompare(String(b.display_name||b.username||""),"tr")})}
const POSITION_NAMES=Object.fromEntries(POSITIONS.map(p=>[p.v,p.n]));
const POSITION_GROUPS={GK:"Kaleci",CB:"Defans",LB:"Defans",RB:"Defans",CDM:"Orta saha",CM:"Orta saha",CAM:"Orta saha",LM:"Orta saha",RM:"Orta saha",LW:"Forvet",RW:"Forvet",ST:"Forvet",Kaleci:"Kaleci",Defans:"Defans","Orta saha":"Orta saha",Forvet:"Forvet"};
function playerGroups(player){return new Set([player.first_position,player.second_position,player.third_position,player.position].filter(Boolean).map(pos=>POSITION_GROUPS[pos]).filter(Boolean))}
const EVENT_TYPES={leave:"İzin",league:"Lig",tournament:"Turnuva",training:"Antrenman"};
function localDateTimeInput(value){const d=value?new Date(value):new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
function displayDateTime(value){return new Date(value).toLocaleString("tr-TR",{dateStyle:"medium",timeStyle:"short"})}
function positionSelectHtml(id,selected="",required=false){return `<select id="${id}" ${required?"required":""}>${positionOptions(selected)}</select>`}
function openPositionEditor(player){
  const overlay=document.createElement("div");overlay.className="picker-overlay";
  const cur=[player.first_position||player.position||"",player.second_position||"",player.third_position||""];
  overlay.innerHTML=`<div class="picker-sheet" role="dialog" aria-modal="true"><div class="picker-head"><div><p class="eyebrow">MEVKİ DÜZENLE</p><h3>${escapeHtml(player.display_name||player.username||"Oyuncu")}</h3></div><button type="button" class="icon-btn" data-close aria-label="Kapat">✕</button></div><label>1. mevki<select id="pe-1">${positionOptions(cur[0])}</select></label><label>2. mevki<select id="pe-2">${positionOptions(cur[1])}</select></label><label>3. mevki<select id="pe-3">${positionOptions(cur[2])}</select></label><button type="button" class="action-btn green picker-clear" id="pe-save">Kaydet</button></div>`;
  const onKey=e=>{if(e.key==="Escape")close()};
  function close(){overlay.remove();document.removeEventListener("keydown",onKey)}
  overlay.addEventListener("click",e=>{if(e.target===overlay||e.target.closest("[data-close]"))close()});
  overlay.querySelector("#pe-save").addEventListener("click",async()=>{
    const first=overlay.querySelector("#pe-1").value,second=overlay.querySelector("#pe-2").value||null,third=overlay.querySelector("#pe-3").value||null,chosen=[first,second,third].filter(Boolean);
    if(!first||new Set(chosen).size!==chosen.length){toast("1. mevkiyi seç; mevkiler birbirinden farklı olsun.");return}
    const {data,error}=await db.from("profiles").update({first_position:first,second_position:second,third_position:third}).eq("id",player.id).select("id");
    if(error){toast(error.message);return}
    if(!data||!data.length){toast("Güncellenemedi: yetkini kontrol et.");return}
    if(player.id===currentProfile.id){currentProfile.first_position=first;currentProfile.second_position=second;currentProfile.third_position=third}
    close();toast("Mevkiler güncellendi.");await renderPlayers();
  });
  document.addEventListener("keydown",onKey);document.body.appendChild(overlay);
}

async function openPlayerAdminEditor(player){
  const overlay=document.createElement("div");overlay.className="picker-overlay";
  overlay.innerHTML=`<div class="picker-sheet" role="dialog" aria-modal="true"><div class="picker-head"><div><p class="eyebrow">OYUNCU DÜZENLE</p><h3>${escapeHtml(player.display_name||player.username)}</h3></div><button type="button" class="icon-btn" data-close>✕</button></div>
  <label>Oyuncu adı<input id="adm-name" maxlength="60" value="${escapeHtml(player.display_name||"")}"/></label><label>Kullanıcı adı<input id="adm-user" maxlength="24" value="${escapeHtml(player.username||"")}"/></label>
  <label>Forma numarası<input id="adm-shirt" type="number" min="0" max="99" value="${player.shirt_number??""}"/></label>
  <label>1. mevki<select id="adm-p1">${positionOptions(player.first_position||player.position||"")}</select></label><label>2. mevki<select id="adm-p2">${positionOptions(player.second_position||"")}</select></label><label>3. mevki<select id="adm-p3">${positionOptions(player.third_position||"")}</select></label><button class="action-btn green" id="adm-save">Kaydet</button></div>`;
  const close=()=>overlay.remove();overlay.addEventListener("click",e=>{if(e.target===overlay||e.target.closest("[data-close]"))close()});
  overlay.querySelector("#adm-save").addEventListener("click",async()=>{
    const display_name=overlay.querySelector("#adm-name").value.trim(),username=normalizeUsername(overlay.querySelector("#adm-user").value),shirt=overlay.querySelector("#adm-shirt").value;
    const first_position=overlay.querySelector("#adm-p1").value,second_position=overlay.querySelector("#adm-p2").value||null,third_position=overlay.querySelector("#adm-p3").value||null,chosen=[first_position,second_position,third_position].filter(Boolean);
    const shirt_number=shirt===""?null:Number(shirt);
    if(!display_name||!/^[a-z0-9_]{3,24}$/.test(username)||!first_position||new Set(chosen).size!==chosen.length||shirt_number!==null&&(!Number.isInteger(shirt_number)||shirt_number<0||shirt_number>99)){toast("Bilgileri kontrol et; kullanıcı adı 3–24 karakter, forma numarası 0–99 olmalı.");return}
    const btn=overlay.querySelector("#adm-save");btn.disabled=true;
    try{const {data:{session}}=await db.auth.getSession();const r=await fetch("/api/manage-player",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action:"edit",playerId:player.id,display_name,username,shirt_number,first_position,second_position,third_position})});const out=await r.json();if(!r.ok)throw Error([out.error,out.detail,out.supabase_status?`HTTP ${out.supabase_status}`:""].filter(Boolean).join(" — ")||"Güncellenemedi");close();toast("Oyuncu bilgileri güncellendi.");await renderPlayers()}catch(e){btn.disabled=false;toast(e.message)}
  });document.body.appendChild(overlay);
}
async function deletePlayerAccount(player){
  if(!player||player.role==="captain"){toast("Kaptan hesabı bu ekrandan silinemez.");return}
  if(!confirm(`${player.display_name||player.username} hesabı kalıcı olarak silinecek. Oyuncu istatistikleri de silinecek. Devam edilsin mi?`))return;
  const check=prompt(`Onaylamak için kullanıcı adını yaz: ${player.username}`);if(check===null||normalizeUsername(check)!==normalizeUsername(player.username||"")){toast("Onay eşleşmedi; işlem iptal edildi.");return}
  try{const {data:{session}}=await db.auth.getSession();const r=await fetch("/api/manage-player",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action:"delete",playerId:player.id})});const out=await r.json();if(!r.ok)throw Error([out.error,out.detail,out.supabase_status?`HTTP ${out.supabase_status}`:""].filter(Boolean).join(" — ")||"Silinemedi");toast("Oyuncu hesabı tamamen silindi.");await renderPlayers()}catch(e){toast(e.message)}
}
async function renderPlayers(){
  // Oyuncu sayfasındaki yönetim işlemleri yalnızca kaptana açık.
  const manager=currentProfile?.role==="captain";
  const content=$("page-content");
  const {data,error}=await db.from("profiles").select("id,username,display_name,first_position,second_position,third_position,position,shirt_number,role").eq("status","approved");
  if(error){content.innerHTML=`<div class="empty">${escapeHtml(error.message)}</div>`;return}
  const players=sortPlayersByPosition(data||[]),statsRes=await db.from("player_stats").select("player_id,match_id,goals,assists,rating,played");
  const agg=playerAggregates(statsRes.data||[]);
  const grouped=new Map();
  for(const p of players){
    const primary=p.first_position||p.position||"";
    const key=primary||"UNASSIGNED";
    if(!grouped.has(key))grouped.set(key,[]);
    grouped.get(key).push(p);
  }
  const orderedKeys=[...grouped.keys()].sort((a,b)=>(POSITION_ORDER[a]??99)-(POSITION_ORDER[b]??99));
  const listHtml=orderedKeys.map(key=>{
    const label=key==="UNASSIGNED"?"Mevki belirtilmemiş":(POSITION_NAMES[key]||key);
    const rows=grouped.get(key).map(p=>{
      const t=agg.get(p.id),ovr=ovrOf(t),prefs=[p.first_position||p.position,p.second_position,p.third_position].filter(Boolean).map(x=>POSITION_NAMES[x]||x).join(" · ")||"Mevki yok";
      return `<article class="player-list-row" style="display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--line,#263944);flex-wrap:wrap">
        <div class="pcard-avatar" style="flex:0 0 42px;width:42px;height:42px">${escapeHtml(playerInitials(p))}${p.shirt_number!=null?`<i>#${escapeHtml(p.shirt_number)}</i>`:""}</div>
        <div style="flex:1 1 150px;min-width:130px"><strong>${escapeHtml(p.display_name||"Oyuncu")}</strong><div class="muted small">${p.username?"@"+escapeHtml(p.username):"—"} · ${escapeHtml(prefs)}</div></div>
        <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;font-size:13px">
          <span><b>${ovr??"—"}</b> <span class="muted">OVR</span></span>
          <span><b>${t?t.m.size:0}</b> <span class="muted">Maç</span></span>
          <span><b>${t?t.g:0}</b> <span class="muted">Gol</span></span>
          <span><b>${t?t.a:0}</b> <span class="muted">Asist</span></span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="action-btn" data-card-png="${p.id}">Kart</button>
          ${manager?`<button class="action-btn" data-edit-player="${p.id}">Düzenle</button><button class="delete-btn" data-delete-player="${p.id}">Hesabı sil</button>`:""}
        </div>
      </article>`;
    }).join("");
    return `<section style="padding:4px 0 14px"><div class="row-between" style="padding:10px 0"><h3 style="margin:0">${escapeHtml(label)}</h3><span class="muted small">${grouped.get(key).length} oyuncu</span></div>${rows}</section>`;
  }).join("");
  content.innerHTML=`${manager?brandPanelHtml():""}<div class="panel"><h3>Mevki tercihlerim</h3><form id="my-positions-form" class="position-form"><label>1. mevki${positionSelectHtml("my-position-1",currentProfile.first_position||currentProfile.position||"",true)}</label><label>2. mevki${positionSelectHtml("my-position-2",currentProfile.second_position||"")}</label><label>3. mevki${positionSelectHtml("my-position-3",currentProfile.third_position||"")}</label><button class="action-btn green">Kaydet</button></form></div><div class="panel"><div class="row-between"><h3>Takım oyuncuları</h3><span class="muted small">${players.length} oyuncu · Birincil mevkiye göre</span></div>${listHtml||'<div class="empty">Henüz onaylı oyuncu yok.</div>'}</div>`;
  if(manager)initBrandForm();
  content.querySelectorAll("[data-card-png]").forEach(b=>b.addEventListener("click",async()=>{const pl=players.find(x=>x.id===b.dataset.cardPng);try{downloadBlob(await createPlayerCardPng(pl,agg.get(pl.id)),`kart-${normalizeUsername(pl.display_name||pl.username||"oyuncu")||"oyuncu"}.png`);toast("Oyuncu kartı indirildi.")}catch(err){toast(err.message)}}));
  if(manager)content.querySelectorAll("[data-edit-player]").forEach(b=>b.addEventListener("click",()=>openPlayerAdminEditor(players.find(p=>p.id===b.dataset.editPlayer))));
  if(manager)content.querySelectorAll("[data-delete-player]").forEach(b=>b.addEventListener("click",()=>deletePlayerAccount(players.find(p=>p.id===b.dataset.deletePlayer))));
  $("my-positions-form").addEventListener("submit",async e=>{
    e.preventDefault();const first=$("my-position-1").value,second=$("my-position-2").value||null,third=$("my-position-3").value||null;
    const chosen=[first,second,third].filter(Boolean);if(!first||new Set(chosen).size!==chosen.length){toast("1. mevkiyi seç; tercihler farklı olsun.");return}
    const {error}=await db.rpc("set_my_positions",{p_first:first,p_second:second,p_third:third});if(error){toast(error.message);return}
    currentProfile.first_position=first;currentProfile.second_position=second;currentProfile.third_position=third;toast("Mevkiler güncellendi.");await renderPlayers();
  });
}
function lineupFromPitch(rootId="formation-pitch"){return Array.from($(rootId).querySelectorAll("[data-lineup-slot]")).map(el=>({slot_id:el.dataset.slotId,position:el.dataset.position,player_id:el.value||null}))}
function syncLineupOptions(rootId="formation-pitch"){
  const selects=Array.from($(rootId).querySelectorAll("[data-lineup-slot]")),used=new Set();
  selects.forEach(select=>{if(select.value&&used.has(select.value))select.value="";if(select.value)used.add(select.value)});
  selects.forEach(select=>Array.from(select.options).forEach(option=>{if(option.value)option.disabled=used.has(option.value)&&option.value!==select.value}));
}
function playerInitials(p){return (p?.display_name||p?.username||"?").split(/\s+/).map(x=>x[0]).join("").slice(0,2).toUpperCase()}
function playerPrefsText(p){return [p.first_position||p.position,p.second_position,p.third_position].filter(Boolean).map(x=>POSITION_NAMES[x]||x).join(" / ")||"Mevki girilmemiş"}
function openPlayerPicker({pos,players,usedIds,currentId,onPick}){
  const group=POSITION_GROUPS[pos],overlay=document.createElement("div");overlay.className="picker-overlay";
  overlay.innerHTML=`<div class="picker-sheet" role="dialog" aria-modal="true"><div class="picker-head"><div><p class="eyebrow">${escapeHtml(POSITION_NAMES[pos]||pos)} (${pos})</p><h3>Oyuncu seç</h3></div><button type="button" class="icon-btn" data-picker-close aria-label="Kapat">✕</button></div><input class="picker-search" type="search" placeholder="Oyuncu ara…"/><div class="picker-list"></div>${currentId?'<button type="button" class="delete-btn picker-clear" data-picker-clear>Bu mevkiyi boşalt</button>':""}</div>`;
  const list=overlay.querySelector(".picker-list"),search=overlay.querySelector(".picker-search");
  const onKey=e=>{if(e.key==="Escape")close()};
  function close(){overlay.remove();document.removeEventListener("keydown",onKey)}
  const sorted=sortPlayersByPosition(players).sort((a,b)=>(playerGroups(b).has(group)-playerGroups(a).has(group)));
  const renderList=()=>{
    const q=search.value.trim().toLocaleLowerCase("tr-TR");
    list.innerHTML=sorted.filter(p=>!q||(p.display_name||p.username||"").toLocaleLowerCase("tr-TR").includes(q)).map(p=>{
      const fit=playerGroups(p).has(group),taken=usedIds.has(p.id)&&p.id!==currentId;
      return `<button type="button" class="picker-item ${p.id===currentId?"current":""}" data-pick="${p.id}" ${taken?"disabled":""}><span class="player-avatar">${escapeHtml(playerInitials(p))}</span><span class="picker-info"><b>${escapeHtml(p.display_name||p.username||"Oyuncu")}</b><small>${escapeHtml(playerPrefsText(p))}</small></span>${taken?'<span class="picker-tag">Kadroda</span>':fit?'<span class="picker-tag fit">Uygun</span>':""}</button>`;
    }).join("")||'<div class="empty">Oyuncu bulunamadı.</div>';
  };
  renderList();search.addEventListener("input",renderList);
  list.addEventListener("click",e=>{const b=e.target.closest("[data-pick]");if(b&&!b.disabled){onPick(b.dataset.pick);close()}});
  overlay.addEventListener("click",e=>{if(e.target===overlay||e.target.closest("[data-picker-close]"))close();if(e.target.closest("[data-picker-clear]")){onPick("");close()}});
  document.addEventListener("keydown",onKey);document.body.appendChild(overlay);
}
function drawMatchFormation(rootId,formation,players,lineup,editable){
  const pitch=$(rootId),saved=Object.fromEntries((lineup||[]).map(x=>[x.slot_id,x.player_id||""])),counts={},hidden=[];
  const lines='<svg class="fm-lines" viewBox="0 0 100 124" aria-hidden="true"><rect x="3" y="3" width="94" height="118" rx="1.5"/><line x1="3" y1="62" x2="97" y2="62"/><circle cx="50" cy="62" r="11"/><circle class="dot" cx="50" cy="62" r="0.9"/><rect x="24" y="3" width="52" height="19"/><rect x="37" y="3" width="26" height="7"/><rect x="24" y="102" width="52" height="19"/><rect x="37" y="114" width="26" height="7"/><path d="M41 22a10 10 0 0 0 18 0"/><path d="M41 102a10 10 0 0 1 18 0"/></svg>';
  const rows=FORMATIONS[formation].map(row=>`<div class="fm-row">${row.map(pos=>{
    counts[pos]=(counts[pos]||0)+1;
    const slotId=`${pos}-${counts[pos]}`,id=saved[slotId]||"",player=players.find(p=>p.id===id);
    hidden.push(`<input type="hidden" data-lineup-slot data-slot-id="${slotId}" data-position="${pos}" value="${escapeHtml(id)}">`);
    const token=player?(player.shirt_number!=null?escapeHtml(player.shirt_number):escapeHtml(playerInitials(player))):"+";
    return `<button type="button" class="fm-slot ${player?"filled":"empty"}" data-fm-slot="${slotId}" data-pos="${pos}" ${editable?"":"disabled"}><span class="fm-token">${token}<i class="fm-pos">${pos}</i></span><span class="fm-name">${escapeHtml(player?(player.display_name||player.username||"Oyuncu"):"Seç")}</span></button>`;
  }).join("")}</div>`).join("");
  pitch.innerHTML=`${lines}<div class="fm-rows">${rows}</div><div hidden>${hidden.join("")}</div>`;
  if(editable)pitch.querySelectorAll("[data-fm-slot]").forEach(btn=>btn.addEventListener("click",()=>{
    const slotId=btn.dataset.fmSlot,current=lineupFromPitch(rootId),used=new Set(current.map(x=>x.player_id).filter(Boolean)),currentId=(current.find(x=>x.slot_id===slotId)||{}).player_id||"";
    openPlayerPicker({pos:btn.dataset.pos,players,usedIds:used,currentId,onPick:id=>drawMatchFormation(rootId,formation,players,current.map(x=>x.slot_id===slotId?{...x,player_id:id||null}:x),true)});
  }));
}
function drawFormation(formation,players,lineup,editable){
  const pitch=$("formation-pitch"),saved=Object.fromEntries((lineup||[]).map(x=>[x.slot_id,x.player_id||""])),counts={};
  pitch.innerHTML=FORMATIONS[formation].map(row=>`<div class="pitch-row">${row.map(pos=>{counts[pos]=(counts[pos]||0)+1;const slotId=`${pos}-${counts[pos]}`,selected=saved[slotId]||"",roleName=POSITION_NAMES[pos]||pos;if(editable)return `<div class="pitch-slot"><div class="slot-top"><span class="slot-badge">${pos}</span><span class="slot-role">${roleName}</span></div><select aria-label="${roleName} oyuncusu" data-lineup-slot data-slot-id="${slotId}" data-position="${pos}"><option value="">Oyuncu seç</option>${players.map(p=>`<option value="${p.id}" ${selected===p.id?"selected":""}>${escapeHtml(p.display_name||p.username||"Oyuncu")}</option>`).join("")}</select></div>`;const player=players.find(p=>p.id===selected),initials=(player?.display_name||player?.username||"?").split(/\s+/).map(x=>x[0]).join("").slice(0,2).toUpperCase();return `<div class="pitch-player"><span class="player-avatar">${escapeHtml(initials||"?")}</span><span class="slot-role">${roleName}</span><b>${escapeHtml(player?.display_name||"Boş")}</b></div>`}).join("")}</div>`).join("");
  if(editable){pitch.querySelectorAll("[data-lineup-slot]").forEach(select=>select.addEventListener("change",syncLineupOptions));syncLineupOptions()}
}function roundRect(ctx,x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}}
function fitCanvasText(ctx,text,maxWidth){let value=String(text||"");while(value.length&&ctx.measureText(value).width>maxWidth)value=value.slice(0,-1);return value===text?value:value.slice(0,Math.max(0,value.length-1))+"…"}
function lineupShareText(formation,players,lineup,squadDate){const saved=Object.fromEntries((lineup||[]).map(x=>[x.slot_id,x.player_id]));const counts={};return [`FC 27 PRO CLUB — KADRO ${formation}`,squadDate?`Kadro günü: ${displayDateTime(squadDate)}`:"Kadro günü belirtilmedi",...FORMATIONS[formation].flatMap(row=>row.map(pos=>{counts[pos]=(counts[pos]||0)+1;const player=players.find(p=>p.id===saved[`${pos}-${counts[pos]}`]);return `${pos}: ${player?.display_name||player?.username||"Boş"}`}))].join("\n")}
async function createLineupPng(formation,players,lineup,squadDate,match=null){
  const canvas=document.createElement("canvas");canvas.width=1080;canvas.height=1350;const ctx=canvas.getContext("2d");
  const bg=ctx.createLinearGradient(0,0,1080,1350);bg.addColorStop(0,"#0b1621");bg.addColorStop(.52,"#152b37");bg.addColorStop(1,"#0d1b27");ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1350);
  ctx.fillStyle="#a7f36b";ctx.font="800 22px Arial";ctx.fillText("FC 27  /  PRO CLUB",64,68);
  const typeNames={league:"LİG",tournament:"TURNUVA",training:"ANTRENMAN"};
  roundRect(ctx,786,42,230,46,18,"#233b45");ctx.fillStyle="#a7f36b";ctx.font="800 17px Arial";ctx.textAlign="center";ctx.fillText(match?(typeNames[match.match_type]||"MAÇ").toUpperCase():"TAKIM KADROSU",901,71);ctx.textAlign="left";
  ctx.fillStyle="#f5f8f6";ctx.font="800 42px Arial";ctx.fillText(fitCanvasText(ctx,match?.opponent||"TAKIM KADROSU",820),64,133);
  ctx.fillStyle="#a8b8bf";ctx.font="600 19px Arial";ctx.fillText(`${displayDateTime(squadDate)}${match?.competition?`   ·   ${match.competition}`:""}`,64,171);
  roundRect(ctx,64,198,952,104,22,"#1b303a","#35515d");ctx.fillStyle="#a7f36b";ctx.font="800 30px Arial";ctx.fillText("İLK 11",90,244);ctx.fillStyle="#a8b8bf";ctx.font="600 17px Arial";ctx.fillText("MAÇ KADROSU",90,273);ctx.fillStyle="#fff";ctx.font="800 36px Arial";ctx.textAlign="right";ctx.fillText(match&&match.goals_for!==null&&match.goals_against!==null?`${match.goals_for}  –  ${match.goals_against}`:formation,985,257);ctx.textAlign="left";
  const px=64,py=328,pw=952,ph=900;roundRect(ctx,px,py,pw,ph,28,"#14523a","#89cf75");
  for(let i=0;i<12;i++){ctx.fillStyle=i%2===0?"#ffffff09":"#001a100a";ctx.fillRect(px,py+i*ph/12,pw,ph/12)}
  ctx.strokeStyle="#e6ffe355";ctx.lineWidth=3;ctx.strokeRect(px+18,py+18,pw-36,ph-36);ctx.beginPath();ctx.moveTo(px+18,py+ph/2);ctx.lineTo(px+pw-18,py+ph/2);ctx.stroke();ctx.beginPath();ctx.arc(540,py+ph/2,98,0,Math.PI*2);ctx.stroke();ctx.strokeRect(294,py+18,492,116);ctx.strokeRect(294,py+ph-134,492,116);ctx.strokeRect(416,py+18,248,56);ctx.strokeRect(416,py+ph-74,248,56);
  const saved=Object.fromEntries((lineup||[]).map(x=>[x.slot_id,x.player_id])),counts={};
  FORMATIONS[formation].forEach((row,rowIndex)=>{const y=py+ph*(0.12+(row.length?rowIndex/(Math.max(1,FORMATIONS[formation].length-1))*0.76:0));const cardW=Math.min(188,(pw-44)/row.length-10),cardH=110,total=row.length*cardW+(row.length-1)*12,startX=px+(pw-total)/2;row.forEach((pos,index)=>{counts[pos]=(counts[pos]||0)+1;const player=players.find(p=>p.id===saved[`${pos}-${counts[pos]}`]),x=startX+index*(cardW+12),cy=y-cardH/2;roundRect(ctx,x,cy,cardW,cardH,18,"#10232bf2","#a7f36b");ctx.beginPath();ctx.arc(x+34,cy+34,21,0,Math.PI*2);ctx.fillStyle="#a7f36b";ctx.fill();ctx.fillStyle="#102019";ctx.font="800 14px Arial";ctx.textAlign="center";ctx.fillText(pos,x+34,cy+39);ctx.textAlign="left";ctx.fillStyle="#c4d1d2";ctx.font="700 12px Arial";ctx.fillText(POSITION_GROUPS[pos]||"",x+63,cy+39);ctx.fillStyle="#fff";ctx.font="800 17px Arial";ctx.fillText(fitCanvasText(ctx,player?.display_name||player?.username||"Boş",cardW-24),x+12,cy+76);ctx.fillStyle=player?"#a7f36b":"#9aabae";ctx.font="600 12px Arial";ctx.fillText(player?(player.shirt_number?`#${player.shirt_number}`:"KADRODA"):"SEÇİLMEDİ",x+12,cy+97)})});
  ctx.fillStyle="#91a7af";ctx.font="600 16px Arial";ctx.textAlign="center";ctx.fillText("FC 27 PRO CLUB  ·  TAKIM KADROSU",540,1294);ctx.textAlign="left";
  return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("Kadro görseli oluşturulamadı.")),"image/png"));
}
function downloadBlob(blob,filename){const link=document.createElement("a"),url=URL.createObjectURL(blob);link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}
async function renderSquad(){
  const content=$("page-content"),manager=["captain","assistant"].includes(currentProfile.role);
  const [rosterRes,settingsRes]=await Promise.all([db.from("profiles").select("id,username,display_name,shirt_number,first_position,second_position,third_position").eq("status","approved").order("display_name"),db.from("team_settings").select("formation,lineup,squad_date").eq("id",true).maybeSingle()]);
  if(rosterRes.error||settingsRes.error){content.innerHTML=`<div class="empty">${escapeHtml((rosterRes.error||settingsRes.error).message)}<br>Supabase’te username_migration.sql dosyasını çalıştır.</div>`;return}
  const players=sortPlayersByPosition(rosterRes.data||[]),saved=settingsRes.data?.lineup||[],formation=settingsRes.data?.formation||"4-3-3",squadDate=settingsRes.data?.squad_date||null;
  content.innerHTML=`<div class="panel squad-panel"><div class="squad-toolbar"><div><p class="eyebrow">TAKTİK PANOSU</p><h3>İlk 11</h3></div>${manager?`<div class="squad-controls"><label class="formation-choice">Formasyon<select id="formation-select">${Object.keys(FORMATIONS).map(f=>`<option value="${f}" ${f===formation?"selected":""}>${f}</option>`).join("")}</select></label><label class="formation-choice">Kadro günü<input id="squad-date" type="datetime-local" value="${localDateTimeInput(squadDate||new Date())}" required></label></div>`:`<div class="squad-view-meta"><span class="formation-pill">${formation}</span><span>${squadDate?displayDateTime(squadDate):"Kadro günü belirlenmedi"}</span></div>`}</div><div class="pitch-shell"><div class="pitch-goal goal-top"></div><div id="formation-pitch" class="pitch"></div><div class="pitch-goal goal-bottom"></div></div><div class="squad-actions"><button id="share-lineup" class="action-btn green">WhatsApp’ta paylaş</button><button id="download-lineup" class="action-btn">PNG indir</button>${manager?'<button id="save-lineup" class="action-btn">Kadroyu kaydet</button>':'<span class="muted small">Kadro düzenlemesini kaptan veya yardımcı kaptan yapabilir.</span>'}</div></div>`;
  drawFormation(formation,players,saved,manager);
  const selectedLineup=()=>manager?lineupFromPitch():saved;
  $("download-lineup").addEventListener("click",async()=>{try{const blob=await createLineupPng(manager?$("formation-select").value:formation,players,selectedLineup(),manager?$("squad-date").value:squadDate);downloadBlob(blob,"fc27-kadro.png");toast("Kadro görseli indirildi.")}catch(err){toast(err.message)}});
  $("share-lineup").addEventListener("click",async()=>{
  const activeFormation=manager?$("formation-select").value:formation,activeDate=manager?$("squad-date").value:squadDate,message=lineupShareText(activeFormation,players,selectedLineup(),activeDate);
  let fileShareAvailable=false,whatsappTab=null;
  try{
    if(navigator.share&&navigator.canShare&&typeof File!=="undefined")fileShareAvailable=navigator.canShare({files:[new File([""],"fc27-kadro.png",{type:"image/png"})]});
    if(!fileShareAvailable){whatsappTab=window.open(`https://wa.me/?text=${encodeURIComponent(message)}`,"_blank");if(whatsappTab)whatsappTab.opener=null}
    const blob=await createLineupPng(activeFormation,players,selectedLineup(),activeDate),file=new File([blob],"fc27-kadro.png",{type:"image/png"});
    if(fileShareAvailable&&navigator.canShare({files:[file]})){await navigator.share({title:"FC 27 takım kadrosu",text:message,files:[file]});return}
    downloadBlob(blob,"fc27-kadro.png");toast("Kadro görseli indirildi; WhatsApp mesajına görseli ekleyebilirsin.");
  }catch(err){if(err.name!=="AbortError")toast(err.message||"Paylaşım açılamadı.")}
});
  if(manager){
    $("formation-select").addEventListener("change",e=>{const next=e.target.value,previous=lineupFromPitch();drawFormation(next,players,previous,true)});
    $("save-lineup").addEventListener("click",async()=>{const lineup=lineupFromPitch(),ids=lineup.map(x=>x.player_id).filter(Boolean);if(!$("squad-date").value){toast("Kadro günü ve saatini seç.");return}if(new Set(ids).size!==ids.length){toast("Aynı oyuncuyu kadroda iki kez seçemezsin.");return}const {error}=await db.from("team_settings").upsert({id:true,formation:$("formation-select").value,lineup,squad_date:new Date($("squad-date").value).toISOString(),updated_by:currentUser.id,updated_at:new Date().toISOString()},{onConflict:"id"});if(error){toast(error.message);return}toast("Kadro ve formasyon kaydedildi.")});
  }
}
async function renderDaySquad(){
 const content=$("page-content"),manager=["captain","assistant"].includes(currentProfile.role);
 const [rosterRes,compRes,matchRes]=await Promise.all([db.from("profiles").select("id,username,display_name,shirt_number,first_position,second_position,third_position").eq("status","approved").order("display_name"),db.from("team_competitions").select("id,event_type,title,starts_at").order("starts_at",{ascending:false}),db.from("matches").select("id,competition_id,opponent,match_type,match_date,competition,formation,lineup,goals_for,goals_against").not("competition_id","is",null).order("match_date",{ascending:false})]);
 const error=rosterRes.error||compRes.error||matchRes.error;if(error){content.innerHTML='<div class="panel"><div class="empty">'+escapeHtml(error.message)+'</div></div>';return}
 const players=sortPlayersByPosition(rosterRes.data||[]),comps=compRes.data||[],matches=matchRes.data||[];
 content.innerHTML='<div class="panel day-squad-panel"><p class="eyebrow">MAÇ GÜNÜ TAKTİĞİ</p><h3>Günün Kadrosu</h3><div class="day-squad-selects"><label>Organizasyon<select id="day-squad-competition"><option value="">Organizasyon seç</option>'+comps.map(c=>'<option value="'+c.id+'">'+escapeHtml(c.title)+'</option>').join("")+'</select></label><label>Maç<select id="day-squad-match" disabled><option value="">Önce organizasyon seç</option></select></label><label>Formasyon<select id="day-squad-formation" disabled>'+Object.keys(FORMATIONS).map(f=>'<option value="'+f+'">'+f+'</option>').join("")+'</select></label></div><div id="day-squad-editor"><div class="empty">Kadro hazırlamak için organizasyon ve maç seç.</div></div></div>';
 const compSelect=$("day-squad-competition"),matchSelect=$("day-squad-match"),formationSelect=$("day-squad-formation"),editor=$("day-squad-editor");
 function drawSelectedMatch(){
  const match=matches.find(m=>String(m.id)===String(matchSelect.value));if(!match){editor.innerHTML='<div class="empty">Bu organizasyonda maç bulunamadı.</div>';formationSelect.disabled=true;return}
  const formation=match.formation||"4-3-3",lineup=match.lineup||[];formationSelect.disabled=!manager;formationSelect.value=formation;
  editor.innerHTML='<div class="squad-toolbar"><div><span class="formation-pill">'+escapeHtml(match.opponent)+'</span><p class="muted small">'+displayDateTime(match.match_date)+'</p></div></div><div class="pitch-shell"><div class="pitch-goal goal-top"></div><div id="formation-pitch" class="pitch"></div><div class="pitch-goal goal-bottom"></div></div><div class="squad-actions"><button id="day-share-lineup" class="action-btn green">WhatsApp\'ta paylaş</button><button id="day-download-lineup" class="action-btn">PNG indir</button>'+(manager?'<button id="day-save-lineup" class="action-btn">Kadroyu maça kaydet</button>':'<span class="muted small">Kadro düzenleme yetkisi kaptan ve yardımcı kaptandadır.</span>')+'</div>';
  drawFormation(formation,players,lineup,manager);const currentLineup=()=>manager?lineupFromPitch():lineup;
  $("day-download-lineup").addEventListener("click",async()=>{try{const blob=await createLineupPng(manager?formationSelect.value:formation,players,currentLineup(),match.match_date,match);downloadBlob(blob,"gunun-kadrosu.png");toast("Kadro afişi indirildi.")}catch(err){toast(err.message)}});
  $("day-share-lineup").addEventListener("click",async()=>{try{const blob=await createLineupPng(manager?formationSelect.value:formation,players,currentLineup(),match.match_date,match);await sharePng(blob,"gunun-kadrosu.png",match.opponent+" kadrosu")}catch(err){toast(err.message)}});
  if(manager){formationSelect.onchange=()=>drawFormation(formationSelect.value,players,currentLineup(),true);$("day-save-lineup").addEventListener("click",async()=>{const selected=lineupFromPitch(),ids=selected.map(x=>x.player_id).filter(Boolean);if(new Set(ids).size!==ids.length){toast("Aynı oyuncuyu iki kez seçemezsin.");return}const {error}=await db.from("matches").update({formation:formationSelect.value,lineup:selected}).eq("id",match.id);if(error){toast(error.message);return}toast("Günün kadrosu maça kaydedildi.")})}
 }
 compSelect.addEventListener("change",()=>{const list=matches.filter(m=>String(m.competition_id)===String(compSelect.value));matchSelect.innerHTML='<option value="">Maç seç</option>'+list.map(m=>'<option value="'+m.id+'">'+escapeHtml(m.opponent)+' · '+displayDateTime(m.match_date)+'</option>').join("");matchSelect.disabled=!list.length;formationSelect.disabled=true;editor.innerHTML=list.length?'<div class="empty">Şimdi maç seç.</div>':'<div class="empty">Bu organizasyonda maç yok.</div>'});
 matchSelect.addEventListener("change",drawSelectedMatch);
}
async function renderMatches(){
  const content=$("page-content"),manager=["captain","assistant"].includes(currentProfile.role),[compsRes,matchesRes]=await Promise.all([db.from("team_competitions").select("id,event_type,title,starts_at,location,note,status").order("starts_at",{ascending:false}),db.from("matches").select("id,competition_id,opponent,match_type,match_date,competition,location,home_away,goals_for,goals_against,formation,lineup").order("match_date",{ascending:false})]);
  const error=compsRes.error||matchesRes.error;if(error){content.innerHTML=`<div class="empty">${escapeHtml(error.message)}<br>Güncel username_migration.sql dosyasını Supabase’te çalıştır.</div>`;return}
  const typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"},matches=matchesRes.data||[],counts=new Map(),records=new Map();matches.forEach(m=>{counts.set(m.competition_id,(counts.get(m.competition_id)||0)+1);if(m.goals_for!==null&&m.goals_against!==null){const r=records.get(m.competition_id)||{w:0,d:0,l:0};if(Number(m.goals_for)>Number(m.goals_against))r.w++;else if(Number(m.goals_for)===Number(m.goals_against))r.d++;else r.l++;records.set(m.competition_id,r)}});
  content.innerHTML=`${manager?`<div class="panel create-season-panel"><p class="eyebrow">YENİ ORGANİZASYON</p><h3>Lig / turnuva / antrenman oluştur</h3><form id="competition-form" class="match-form"><label>Tür<select id="competition-type"><option value="league">Lig</option><option value="tournament">Turnuva</option><option value="training">Antrenman</option></select></label><label>Ad<input id="competition-title" required maxlength="100" placeholder="Örn. Yaz Kupası"/></label><label>Başlangıç tarihi ve saati<input id="competition-date" type="datetime-local" required/></label><label>Yer<input id="competition-location" maxlength="100" placeholder="İsteğe bağlı"/></label><label>Not<input id="competition-note" maxlength="250" placeholder="Sezon / grup bilgisi"/></label><button class="action-btn green">Organizasyonu oluştur</button></form></div>`:""}<div class="panel"><div class="row-between"><h3>Organizasyonlar</h3><span class="muted small">${compsRes.data.length}</span></div>${compsRes.data.length?`<div class="competition-list">${compsRes.data.map(c=>`<article class="competition-list-row"><button class="competition-row-open" data-open-competition="${c.id}"><span class="competition-row-kind event-type event-${typeNames[c.event_type]?.toLowerCase()||"lig"}">${typeNames[c.event_type]||"Etkinlik"}</span><span class="competition-row-main"><strong>${escapeHtml(c.title)}</strong><small>${displayDateTime(c.starts_at)}${c.location?` · ${escapeHtml(c.location)}`:""}</small></span><span class="competition-row-side"><b>${counts.get(c.id)||0} maç · W ${records.get(c.id)?.w||0} / D ${records.get(c.id)?.d||0} / L ${records.get(c.id)?.l||0}</b><em class="${c.status==="completed"?"is-completed":"is-active"}">${c.status==="completed"?"Tamamlandı":"Devam ediyor"}</em></span><span class="competition-row-arrow">›</span></button>${manager?`<button class="delete-btn" title="Organizasyonu ve içindeki maçları sil" data-delete-competition="${c.id}">Sil</button>`:""}</article>`).join("")}</div>`:'<div class="empty">Henüz lig, turnuva veya antrenman kaydı yok.</div>'}</div>${matches.some(m=>!m.competition_id)?`<div class="panel"><h3>Organizasyona bağlı olmayan eski maçlar</h3><div class="competition-list">${matches.filter(m=>!m.competition_id).map(m=>`<article class="competition-card legacy-match-card"><button class="competition-open" data-stats-match="${m.id}"><span class="event-type">Eski maç</span><strong>${escapeHtml(m.opponent)}</strong><span class="competition-meta">${displayDateTime(m.match_date)} · ${m.goals_for===null?"Skor yok":`${m.goals_for}–${m.goals_against}`}</span></button>${manager?`<button class="delete-btn" data-delete-match="${m.id}">Sil</button>`:""}</article>`).join("")}</div></div>`:""}<div id="competition-detail"></div><div id="match-stats-panel"></div>`;
  if(manager){$("competition-form").addEventListener("submit",async e=>{e.preventDefault();const {error}=await db.from("team_competitions").insert({event_type:$("competition-type").value,title:$("competition-title").value.trim(),starts_at:new Date($("competition-date").value).toISOString(),location:$("competition-location").value.trim()||null,note:$("competition-note").value.trim()||null,created_by:currentUser.id});if(error){toast(error.message);return}toast("Organizasyon oluşturuldu. İçinden maç ekleyebilirsin.");await renderMatches()})}
  content.querySelectorAll("[data-open-competition]").forEach(b=>b.addEventListener("click",()=>renderCompetition(b.dataset.openCompetition)));
  content.querySelectorAll("[data-stats-match]").forEach(b=>b.addEventListener("click",()=>renderMatchStats(b.dataset.statsMatch)));
  if(manager)content.querySelectorAll("[data-delete-competition]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Bu organizasyon ve içindeki tüm maçlar, kadrolar ve istatistikler silinsin mi?"))return;const {error}=await db.from("team_competitions").delete().eq("id",b.dataset.deleteCompetition);if(error){toast(error.message);return}toast("Organizasyon ve içeriği silindi.");await renderMatches()}));
  if(manager)content.querySelectorAll("[data-delete-match]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Bu maçı, kadrosunu ve istatistiklerini silmek istiyor musun?"))return;const {error}=await db.from("matches").delete().eq("id",b.dataset.deleteMatch);if(error){toast(error.message);return}toast("Maç silindi.");await renderMatches()}));
}
async function renderCompetition(competitionId){
  const panel=$("competition-detail");panel.innerHTML='<div class="panel"><div class="empty">Organizasyon yükleniyor…</div></div>';
  const manager=["captain","assistant"].includes(currentProfile.role),[compRes,matchesRes,statsRes]=await Promise.all([db.from("team_competitions").select("id,event_type,title,starts_at,location,note,status,ended_at,mvp_player_id").eq("id",competitionId).single(),db.from("matches").select("id,competition_id,opponent,match_type,match_date,competition,location,home_away,goals_for,goals_against,formation,lineup").eq("competition_id",competitionId).order("match_date"),db.from("player_stats").select("player_id,rating,goals,assists,played,match_id")]);
  const error=compRes.error||matchesRes.error||statsRes.error;if(error){panel.innerHTML=`<div class="panel"><div class="empty">${escapeHtml(error.message)}</div></div>`;return}
  const c=compRes.data,typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"},matches=matchesRes.data||[],rosterRes=await db.from("profiles").select("id,display_name,username").eq("status","approved"),roster=rosterRes.data||[];
  const allMatchStats=(statsRes.data||[]).filter(x=>x.played!==false&&matches.some(m=>String(m.id)===String(x.match_id)));const statRows=allMatchStats.filter(x=>x.rating!==null);
  const byPlayer=new Map();statRows.forEach(x=>{const v=byPlayer.get(x.player_id)||{sum:0,count:0};v.sum+=Number(x.rating);v.count++;byPlayer.set(x.player_id,v)});
  const ranking=[...byPlayer.entries()].map(([id,v])=>({id,avg:v.sum/v.count,count:v.count})).sort((a,b)=>b.avg-a.avg||b.count-a.count);
  const computedMvp=ranking[0]||null,mvpId=c.mvp_player_id||computedMvp?.id||null,mvpRank=(c.mvp_player_id?ranking.find(r=>r.id===c.mvp_player_id):null)||computedMvp,mvp=roster.find(p=>p.id===mvpId)||roster.find(p=>p.id===computedMvp?.id)||null,closed=c.status==="completed";
  const perMatchMvp=new Map();
  statRows.forEach(st=>{
    const old=perMatchMvp.get(String(st.match_id));
    if(!old||Number(st.rating)>Number(old.rating))perMatchMvp.set(String(st.match_id),st);
  });
  const playerName=id=>{const p=roster.find(x=>x.id===id);return p?(p.display_name||p.username||"Oyuncu"):"Oyuncu"};
  const renderMatchHighlights=m=>{const rows=allMatchStats.filter(st=>String(st.match_id)===String(m.id));const scorers=rows.filter(st=>Number(st.goals||0)>0).sort((a,b)=>Number(b.goals||0)-Number(a.goals||0));const best=perMatchMvp.get(String(m.id));return '<div class="match-highlights"><div class="match-scorers"><b>⚽ GOL ATANLAR</b><span>'+(scorers.length?scorers.map(st=>escapeHtml(playerName(st.player_id))+' <strong>'+Number(st.goals)+'G</strong>').join(' · '):'Gol kaydı yok')+'</span></div><div class="match-best"><b>🏅 MAÇIN MVP’Sİ</b><span>'+(best?escapeHtml(playerName(best.player_id))+' <strong>★ '+Number(best.rating).toFixed(1)+'</strong>':'Rating girilmedi')+'</span></div></div>'};
  panel.innerHTML=`<section class="competition-detail panel"><div class="competition-detail-head"><button class="action-btn" id="back-competitions">← Organizasyonlar</button><span class="event-type event-${typeNames[c.event_type]?.toLowerCase()||"lig"}">${typeNames[c.event_type]}</span><h3>${escapeHtml(c.title)}</h3><p>${displayDateTime(c.starts_at)}${c.location?` · ${escapeHtml(c.location)}`:""}${c.note?` · ${escapeHtml(c.note)}`:""}</p>${closed?`<span class="event-type">TAMAMLANDI</span>`:""}${mvp?`<div class="competition-mvp"><span>🏆 ORGANİZASYON MVP</span><strong>${escapeHtml(mvp.display_name||mvp.username||"Oyuncu")}</strong><small>Rating ortalaması ${computedMvp?computedMvp.avg.toFixed(2):"—"} · ${computedMvp?.count||0} maç</small></div>`:""}${manager?`${!closed?`<button class="action-btn green" id="finish-current-competition">Organizasyonu Bitir</button>`:`<button class="action-btn" id="reopen-current-competition">Organizasyonu Yeniden Aç</button>`}<button class="delete-btn" id="delete-current-competition">Organizasyonu ve tüm maçları sil</button>`:""}</div><div class="row-between"><h4>Maçlar</h4><span class="muted small">${matches.length} maç</span></div>${matches.length?`<div class="match-card-list">${matches.map(m=>`<article class="match-card"><div class="match-card-top"><span class="event-type event-${typeNames[m.match_type]?.toLowerCase()||"lig"}">${typeNames[m.match_type]||typeNames[c.event_type]}</span><span class="match-date-label">${displayDateTime(m.match_date)}</span><button type="button" class="action-btn green match-lineup-toggle" data-report-match="${m.id}">Kadroyu Gör</button><button type="button" class="action-btn match-poster-button" data-match-poster="${m.id}">Maç Afişi</button></div><div class="match-card-main"><div><h4>${escapeHtml(m.opponent)}</h4><p>${escapeHtml(m.competition||"")}${m.competition?" · ":""}${escapeHtml(m.location||"")}${m.location?" · ":""}${m.home_away==="away"?"Deplasman":"İç saha"} · ${m.formation||"4-3-3"}</p></div><div class="match-score">${m.goals_for===null||m.goals_against===null?"VS":`${m.goals_for} – ${m.goals_against}`}</div></div>${manager?`<form class="score-form match-score-edit" data-score-form data-match-id="${m.id}"><input aria-label="Bizim gol" type="number" min="0" value="${m.goals_for??""}" placeholder="Biz"/><span>–</span><input aria-label="Rakip gol" type="number" min="0" value="${m.goals_against??""}" placeholder="Rakip"/><button class="action-btn">Skoru kaydet</button></form>`:""}${renderMatchHighlights(m)}<div class="match-card-actions">${manager?`<button class="delete-btn" data-delete-child-match="${m.id}">Maçı sil</button>`:""}</div></article>`).join("")}</div>`:' <div class="empty">Bu organizasyonda henüz maç bulunmuyor.</div>'}${closed?`<div class="match-lineup-tools"><button class="action-btn green" id="competition-result-poster">Organizasyon sonuç afişi</button></div>`:""}<div id="match-stats-panel"></div></section>`;
  $("back-competitions").addEventListener("click",renderMatches);
  if(closed&&$("competition-result-poster"))$("competition-result-poster").addEventListener("click",async()=>{try{const blob=await createCompetitionPosterPng(c,matches,roster,allMatchStats,mvp,computedMvp);await sharePng(blob,`fc27-${c.title.replace(/[^a-z0-9]+/gi,"-")}-sonuc.png`,c.title+" organizasyon sonuçları")}catch(err){toast(err.message)}});
  if(manager&&$("finish-current-competition"))$("finish-current-competition").addEventListener("click",async()=>{
    if(!matches.length){toast("Organizasyonu bitirmek için en az bir maç eklemelisin.");return}
    if(matches.some(m=>m.goals_for===null||m.goals_against===null)){toast("Önce tüm maçların skorlarını tamamla.");return}
    if(!computedMvp){toast("MVP belirlemek için maçlara rating girilmesi gerekiyor.");return}
    if(!confirm(`Organizasyon tamamlanacak. MVP: ${mvp?.display_name||mvp?.username||"Oyuncu"} (ortalama ${computedMvp.avg.toFixed(2)}). Onaylıyor musun?`))return;
    const {error}=await db.from("team_competitions").update({status:"completed",ended_at:new Date().toISOString(),mvp_player_id:computedMvp.id}).eq("id",competitionId);
    if(error){toast(error.message);return}toast("Organizasyon tamamlandı, MVP belirlendi.");await renderCompetition(competitionId)
  });
  if(manager&&$("reopen-current-competition"))$("reopen-current-competition").addEventListener("click",async()=>{if(!confirm("Organizasyon yeniden açılsın mı?"))return;const {error}=await db.from("team_competitions").update({status:"active",ended_at:null,mvp_player_id:null}).eq("id",competitionId);if(error){toast(error.message);return}toast("Organizasyon yeniden açıldı.");await renderCompetition(competitionId)});
  if(manager){$("delete-current-competition").addEventListener("click",async()=>{if(!confirm("Bu organizasyon ve içindeki tüm maçlar, kadrolar ve istatistikler silinsin mi?"))return;const {error}=await db.from("team_competitions").delete().eq("id",competitionId);if(error){toast(error.message);return}toast("Organizasyon silindi.");await renderMatches()});}
  panel.querySelectorAll("[data-match-poster]").forEach(b=>b.addEventListener("click",async()=>{const m=matches.find(x=>String(x.id)===String(b.dataset.matchPoster));if(!m){toast("Maç bulunamadı.");return}try{const matchStats=allMatchStats.filter(st=>String(st.match_id)===String(m.id));const blob=await createResultPosterPng(m,roster,matchStats);await sharePng(blob,`fc27-${String(m.opponent||"mac").replace(/[^a-z0-9]+/gi,"-")}-sonuc.png`,(m.opponent||"Maç")+" maç sonucu")}catch(err){toast(err.message)}}));
  panel.querySelectorAll("[data-report-match]").forEach(b=>b.addEventListener("click",async()=>{const card=b.closest(".match-card"),statsPanel=$("match-stats-panel");if(statsPanel.parentElement===card&&statsPanel.dataset.matchId===b.dataset.reportMatch){panel.querySelector(".competition-detail").append(statsPanel);statsPanel.innerHTML="";statsPanel.dataset.matchId="";b.textContent="Kadroyu Gör";return}panel.querySelectorAll("[data-report-match]").forEach(x=>x.textContent="Kadroyu Gör");card.append(statsPanel);statsPanel.dataset.matchId=b.dataset.reportMatch;b.textContent="Kadroyu Gizle";await renderMatchStats(b.dataset.reportMatch)}));
  if(manager){panel.querySelectorAll("[data-score-form]").forEach(form=>form.addEventListener("submit",async e=>{e.preventDefault();const [gf,ga]=Array.from(form.querySelectorAll("input"),i=>i.value);if((gf==="")!==(ga==="")){toast("Skoru gireceksen iki gol alanını da doldur.");return}const {error}=await db.from("matches").update({goals_for:gf===""?null:Number(gf),goals_against:ga===""?null:Number(ga)}).eq("id",form.dataset.matchId);if(error){toast(error.message);return}await renderCompetition(competitionId)}));panel.querySelectorAll("[data-delete-child-match]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Bu maçı, kadrosunu ve istatistiklerini silmek istiyor musun?"))return;const {error}=await db.from("matches").delete().eq("id",b.dataset.deleteChildMatch);if(error){toast(error.message);return}toast("Maç silindi.");await renderCompetition(competitionId)}))}
}
async function renderMatchStats(matchId){
  const panel=$("match-stats-panel");panel.innerHTML='<div class="panel"><div class="empty">İstatistikler yükleniyor…</div></div>';
  const manager=["captain","assistant"].includes(currentProfile.role),[matchRes,rosterRes,statsRes]=await Promise.all([db.from("matches").select("id,opponent,match_type,match_date,competition,goals_for,goals_against,formation,lineup").eq("id",matchId).single(),db.from("profiles").select("id,display_name,username,position,first_position,second_position,third_position,shirt_number").eq("status","approved"),db.from("player_stats").select("player_id,goals,assists,rating,played").eq("match_id",matchId)]);
  const error=matchRes.error||rosterRes.error||statsRes.error;if(error){panel.innerHTML=`<div class="panel"><div class="empty">${escapeHtml(error.message)}</div></div>`;return}
  const roster=sortPlayersByPosition(rosterRes.data||[]),match=matchRes.data,stats=Object.fromEntries((statsRes.data||[]).map(s=>[s.player_id,s])),typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"},formation=match.formation||"4-3-3",lineup=match.lineup||[];
  const lineupSlots=Object.fromEntries(lineup.map(x=>[x.slot_id,x.player_id])),selectedPlayers=new Set(Object.values(lineupSlots).filter(Boolean));
  const lineupNames=Object.entries(lineupSlots).map(([slot,id])=>({slot,player:rosterRes.data.find(p=>p.id===id)})).filter(x=>x.player);
  panel.innerHTML=`<div class="panel match-stats-panel"><div class="match-report-header"><div><p class="eyebrow">${typeNames[match.match_type]||"MAÇ"} RAPORU · ${displayDateTime(match.match_date)}</p><h3>${escapeHtml(match.opponent)}</h3><p class="muted">${escapeHtml(match.competition||"Kadro, sonuç ve oyuncu performansı")}</p></div><div class="match-score large">${match.goals_for===null||match.goals_against===null?"VS":`${match.goals_for} – ${match.goals_against}`}</div></div>${manager?`<div class="match-lineup-tools"><label>Formasyon<select id="match-formation">${Object.keys(FORMATIONS).map(f=>`<option value="${f}" ${f===formation?"selected":""}>${f}</option>`).join("")}</select></label><button id="save-match-lineup" class="action-btn green">Maç kadrosunu kaydet</button><button id="download-match-lineup" class="action-btn">Görsel indir</button><button id="share-match-lineup" class="action-btn">Paylaş</button><button id="match-poster" class="action-btn green">Skor afişi</button></div>`:`<div class="match-lineup-tools"><span class="formation-pill">${formation}</span><button id="download-match-lineup" class="action-btn">Görsel indir</button><button id="share-match-lineup" class="action-btn">Paylaş</button><button id="match-poster" class="action-btn green">Skor afişi</button></div>`}<div class="pitch-shell"><div id="match-formation-pitch" class="fm-pitch"></div></div><div class="lineup-summary">${lineupNames.length?lineupNames.map(x=>`<span><b>${escapeHtml(x.slot.split("-")[0])}</b> ${escapeHtml(x.player.display_name||x.player.username)}</span>`).join(""):'<span class="muted">Bu maç için henüz kadro kaydedilmedi.</span>'}</div><div class="row-between match-stats-heading"><h3>Oyuncu performansı</h3><span class="muted small">Sadece kadrodaki oyuncular · Rating 0–10</span></div><div class="table-wrap"><table><thead><tr><th>OYUNCU</th><th>GOL</th><th>ASİST</th><th>RATING</th></tr></thead><tbody>${roster.filter(p=>selectedPlayers.has(p.id)).map(p=>{const st=stats[p.id];return `<tr data-stat-player="${p.id}"><td>${escapeHtml(p.display_name||p.username||"Oyuncu")}</td><td>${manager?`<input data-stat-field="goals" type="number" min="0" value="${st?.goals??0}"/>`:st?.goals??0}</td><td>${manager?`<input data-stat-field="assists" type="number" min="0" value="${st?.assists??0}"/>`:st?.assists??0}</td><td>${manager?`<input data-stat-field="rating" type="number" min="0" max="10" step="0.1" value="${st?.rating??""}" placeholder="—"/>`:st?.rating??"—"}</td></tr>`}).join("")||`<tr><td colspan="4" class="muted">Önce maç kadrosunu seçip kaydedin; seçilen oyuncular burada listelenir.</td></tr>`}</tbody></table></div>${manager&&selectedPlayers.size?`<div class="stats-save-bar"><button id="save-all-stats" class="action-btn green">Tüm istatistikleri kaydet</button></div>`:""}</div>`;
  drawMatchFormation("match-formation-pitch",formation,roster,lineup,manager);
  if(manager){$("match-formation").addEventListener("change",e=>drawMatchFormation("match-formation-pitch",e.target.value,roster,lineupFromPitch("match-formation-pitch"),true));$("save-match-lineup").addEventListener("click",async()=>{const nextLineup=lineupFromPitch("match-formation-pitch"),ids=nextLineup.map(x=>x.player_id).filter(Boolean);if(new Set(ids).size!==ids.length){toast("Aynı oyuncu bu maç kadrosunda iki kez seçilemez.");return}const {error}=await db.from("matches").update({formation:$("match-formation").value,lineup:nextLineup}).eq("id",matchId);if(error){toast(error.message);return}toast("Maç kadrosu kaydedildi.");await renderMatchStats(matchId)});}
  const getMatchPng=()=>createLineupPng(manager?$("match-formation").value:formation,roster,manager?lineupFromPitch("match-formation-pitch"):lineup,match.match_date,match),filename=`fc27-${match.match_type}-kadro.png`;
  $("download-match-lineup").addEventListener("click",async()=>{try{downloadBlob(await getMatchPng(),filename);toast("Maç kadrosu görseli indirildi.")}catch(err){toast(err.message)}});
  $("match-poster").addEventListener("click",async()=>{if(match.goals_for===null||match.goals_against===null){toast("Önce maç skorunu gir.");return}try{await sharePng(await createResultPosterPng(match,rosterRes.data,statsRes.data),`fc27-skor-${match.id}.png`,`${match.opponent} maç sonucu`)}catch(err){toast(err.message)}});
  $("share-match-lineup").addEventListener("click",async()=>{try{const blob=await getMatchPng(),file=new File([blob],filename,{type:"image/png"}),message=`${typeNames[match.match_type]} · ${match.opponent} · ${displayDateTime(match.match_date)}`;if(navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({title:"Maç kadrosu",text:message,files:[file]});return}downloadBlob(blob,filename);window.open(`https://wa.me/?text=${encodeURIComponent(message)}`,"_blank","noopener");toast("Görsel indirildi; WhatsApp mesajına ekleyebilirsin.")}catch(err){if(err.name!=="AbortError")toast(err.message)}});
  if(manager&&$("save-all-stats"))$("save-all-stats").addEventListener("click",async()=>{
    const rows=Array.from(panel.querySelectorAll("[data-stat-player]")),payload=[];
    for(const row of rows){
      const val=f=>row.querySelector(`[data-stat-field="${f}"]`).value,goals=Number(val("goals")||0),assists=Number(val("assists")||0),ratingText=val("rating"),rating=ratingText===""?null:Number(ratingText);
      if(goals<0||assists<0||!Number.isInteger(goals)||!Number.isInteger(assists)){toast("Gol ve asist 0 veya daha büyük tam sayı olmalı.");return}
      if(rating!==null&&(rating<0||rating>10)){toast("Rating 0 ile 10 arasında olmalı.");return}
      payload.push({match_id:Number(matchId),player_id:row.dataset.statPlayer,played:true,goals,assists,rating});
    }
    const btn=$("save-all-stats");btn.disabled=true;
    const {error}=await db.from("player_stats").upsert(payload,{onConflict:"match_id,player_id"});
    if(error){btn.disabled=false;toast(error.message);return}
    const stale=(statsRes.data||[]).map(x=>x.player_id).filter(id=>!selectedPlayers.has(id));
    if(stale.length){const {error:delError}=await db.from("player_stats").delete().eq("match_id",matchId).in("player_id",stale);if(delError){btn.disabled=false;toast(delError.message);return}}
    btn.disabled=false;toast("Tüm oyuncu istatistikleri kaydedildi.");
  });
}
let calMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),calDay=null;
function dayKey(d){const x=new Date(d);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}-${String(x.getDate()).padStart(2,"0")}`}
function calendarGridHtml(entries){
  const y=calMonth.getFullYear(),m=calMonth.getMonth(),offset=(new Date(y,m,1).getDay()+6)%7,days=new Date(y,m+1,0).getDate(),todayKey=dayKey(new Date()),byDay={};
  entries.forEach(e=>{(byDay[dayKey(e.date)]=byDay[dayKey(e.date)]||[]).push(e.type)});
  const cells=[];for(let i=0;i<offset;i++)cells.push('<span class="cal-cell blank"></span>');
  for(let d=1;d<=days;d++){const k=`${y}-${String(m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`,types=[...new Set(byDay[k]||[])];cells.push(`<button type="button" class="cal-cell ${k===todayKey?"today":""} ${k===calDay?"selected":""}" data-cal-day="${k}"><b>${d}</b><span class="cal-dots">${types.map(t=>`<i class="cal-dot dot-${t==="İzin"?"leave":t.toLowerCase()}"></i>`).join("")}</span></button>`)}
  return `<div class="panel cal-panel"><div class="row-between cal-head"><button type="button" class="action-btn" data-cal-nav="-1">‹</button><h3>${escapeHtml(calMonth.toLocaleDateString("tr-TR",{month:"long",year:"numeric"}))}</h3><button type="button" class="action-btn" data-cal-nav="1">›</button></div><div class="cal-grid">${["Pzt","Sal","Çar","Per","Cum","Cmt","Paz"].map(n=>`<span class="cal-dow">${n}</span>`).join("")}${cells.join("")}</div><div class="cal-legend"><span><i class="cal-dot dot-maç"></i>Maç</span><span><i class="cal-dot dot-lig"></i>Lig</span><span><i class="cal-dot dot-turnuva"></i>Turnuva</span><span><i class="cal-dot dot-antrenman"></i>Antrenman</span><span><i class="cal-dot dot-leave"></i>İzin</span></div>${calDay?`<div class="cal-filter">Seçili gün: <b>${new Date(calDay+"T12:00").toLocaleDateString("tr-TR",{day:"numeric",month:"long",year:"numeric"})}</b> <button type="button" class="action-btn" data-cal-clear>Tümünü göster</button></div>`:""}</div>`;
}
async function renderCalendar(){
  const content=$("page-content"),manager=["captain","assistant"].includes(currentProfile.role);
  const [eventsRes,matchesRes,playersRes,compsRes]=await Promise.all([db.from("team_events").select("id,event_type,title,player_id,starts_at,ends_at,location,note").order("starts_at",{ascending:true}),db.from("matches").select("id,opponent,match_type,match_date,competition,location,home_away,goals_for,goals_against").order("match_date",{ascending:true}),db.from("profiles").select("id,display_name,username").eq("status","approved").order("display_name"),db.from("team_competitions").select("id,event_type,title,starts_at,location,note").order("starts_at",{ascending:true})]);
  const error=eventsRes.error||matchesRes.error||playersRes.error||compsRes.error;if(error){content.innerHTML=`<div class="empty">${escapeHtml(error.message)}<br>Supabase’te güncel username_migration.sql dosyasını çalıştır.</div>`;return}
  const typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"},players=playersRes.data||[],entries=[...(eventsRes.data||[]).map(e=>({id:`event-${e.id}`,date:e.starts_at,ends:e.ends_at,type:EVENT_TYPES[e.event_type]||"Etkinlik",title:e.title,player:players.find(p=>p.id===e.player_id),location:e.location,note:e.note})),...(compsRes.data||[]).map(c=>({id:`competition-${c.id}`,date:c.starts_at,type:typeNames[c.event_type],title:c.title,location:c.location,note:c.note})),...(matchesRes.data||[]).map(m=>({id:`match-${m.id}`,date:m.match_date,type:typeNames[m.match_type]||"Maç",title:m.opponent,location:m.location,note:m.competition,score:m.goals_for===null||m.goals_against===null?"":"Skor: "+m.goals_for+" - "+m.goals_against}))].sort((a,b)=>new Date(a.date)-new Date(b.date));
  content.innerHTML=`${manager?`<div class="panel"><h3>Takvim kaydı ekle</h3><form id="event-form" class="match-form"><label>Kayıt türü<select id="event-type">${Object.entries(EVENT_TYPES).map(([v,n])=>`<option value="${v}">${n}</option>`).join("")}</select></label><label>Başlık<input id="event-title" required maxlength="100" placeholder="Örn. Yaz Kupası / haftalık antrenman"/></label><label id="event-player-wrap" class="hidden">İzinli oyuncu<select id="event-player">${players.map(p=>`<option value="${p.id}">${escapeHtml(p.display_name||p.username||"Oyuncu")}</option>`).join("")}</select></label><label>Başlangıç<input id="event-start" type="datetime-local" required/></label><label>Bitiş (isteğe bağlı)<input id="event-end" type="datetime-local"/></label><label>Yer<input id="event-location" maxlength="100" placeholder="Saha / salon"/></label><label class="event-note-label">Not<input id="event-note" maxlength="300" placeholder="Ek bilgi"/></label><button class="action-btn green">Takvime ekle</button></form><p class="muted small">Lig, turnuva ve antrenman kayıtları organizasyon olarak açılır; içlerine maçları Maçlar & Kadrolar bölümünden eklersin.</p></div>`:''}${calendarGridHtml(entries)}<div class="panel"><div class="row-between"><h3>Takım takvimi</h3><span class="muted small">${entries.length} kayıt</span></div>${entries.some(e=>!calDay||dayKey(e.date)===calDay)?`<div class="calendar-list">${entries.filter(e=>!calDay||dayKey(e.date)===calDay).map(e=>`<article class="calendar-event"><div class="calendar-event-date">${displayDateTime(e.date)}${e.ends?`<span>Bitiş ${displayDateTime(e.ends)}</span>`:""}</div><span class="event-type event-${e.type===`İzin`?`leave`:e.type.toLowerCase()}">${escapeHtml(e.type)}</span><div class="calendar-event-main"><strong>${escapeHtml(e.title)}</strong><span>${e.player?`İzinli: ${escapeHtml(e.player.display_name||e.player.username)}`:""}${e.location?` · ${escapeHtml(e.location)}`:""}${e.note?` · ${escapeHtml(e.note)}`:""}${e.score?` · ${e.score}`:""}</span></div>${manager?`<button class="delete-btn" data-delete-calendar-event="${e.id}">Sil</button>`:""}</article>`).join("")}</div>`:'<div class="empty">Bu seçimde takvim kaydı yok.</div>'}</div>`;
  if(manager){const type=$("event-type"),playerWrap=$("event-player-wrap"),playerSelect=$("event-player");const toggleLeave=()=>{const leave=type.value==="leave";playerWrap.classList.toggle("hidden",!leave);playerSelect.required=leave};type.addEventListener("change",toggleLeave);toggleLeave();$("event-form").addEventListener("submit",async e=>{e.preventDefault();const start=$("event-start").value,end=$("event-end").value;if(end&&new Date(end)<new Date(start)){toast("Bitiş zamanı başlangıçtan önce olamaz.");return}const title=$("event-title").value.trim(),location=$("event-location").value.trim()||null,note=$("event-note").value.trim()||null;let result;if(type.value==="leave"){result=await db.from("team_events").insert({event_type:"leave",title,player_id:playerSelect.value,starts_at:new Date(start).toISOString(),ends_at:end?new Date(end).toISOString():null,location,note,created_by:currentUser.id})}else{result=await db.from("team_competitions").insert({event_type:type.value,title,starts_at:new Date(start).toISOString(),location,note,created_by:currentUser.id})}if(result.error){toast(result.error.message);return}toast(type.value==="leave"?"İzin takvime eklendi.":"Organizasyon takvime eklendi; içine maçları ekleyebilirsin.");await renderCalendar()})}
  content.querySelectorAll("[data-cal-nav]").forEach(b=>b.addEventListener("click",()=>{calMonth=new Date(calMonth.getFullYear(),calMonth.getMonth()+Number(b.dataset.calNav),1);calDay=null;renderCalendar()}));
  content.querySelectorAll("[data-cal-day]").forEach(b=>b.addEventListener("click",()=>{calDay=calDay===b.dataset.calDay?null:b.dataset.calDay;renderCalendar()}));
  content.querySelectorAll("[data-cal-clear]").forEach(b=>b.addEventListener("click",()=>{calDay=null;renderCalendar()}));
  if(manager)content.querySelectorAll("[data-delete-calendar-event]").forEach(button=>button.addEventListener("click",async()=>{
    const [kind,rawId]=button.dataset.deleteCalendarEvent.split(/-(.+)/),map={event:["team_events","Bu takvim kaydını silmek istiyor musun?"],competition:["team_competitions","Bu organizasyon ve içindeki tüm maçlar, kadrolar ve istatistikler silinsin mi?"],match:["matches","Bu maçı, kadrosunu ve istatistiklerini silmek istiyor musun?"]},[table,question]=map[kind]||[];
    if(!table||!confirm(question))return;
    const {error}=await db.from(table).delete().eq("id",rawId);if(error){toast(error.message);return}
    toast("Kayıt silindi.");await renderCalendar();
  }));
}
async function renderStats(){
  const content=$("page-content"),[playersRes,statsRes]=await Promise.all([db.from("profiles").select("id,display_name,username").eq("status","approved").order("display_name"),db.from("player_stats").select("player_id,match_id,goals,assists,rating,played")]);
  const error=playersRes.error||statsRes.error;if(error){content.innerHTML=`<div class="empty">${escapeHtml(error.message)}</div>`;return}
  const totals=new Map();for(const row of statsRes.data||[]){if(row.played===false)continue;const t=totals.get(row.player_id)||{goals:0,assists:0,matches:new Set(),ratings:[]};t.goals+=row.goals||0;t.assists+=row.assists||0;if(row.match_id!==null)t.matches.add(row.match_id);if(row.rating!==null)t.ratings.push(Number(row.rating));totals.set(row.player_id,t)}
  content.innerHTML=`<div class="panel"><div class="row-between"><h3>Oyuncu istatistikleri</h3><span class="muted small">Rating ortalaması · 0–10</span></div><div class="table-wrap"><table><thead><tr><th>OYUNCU</th><th>MAÇ</th><th>GOL</th><th>ASİST</th><th>ORT. RATING</th></tr></thead><tbody>${playersRes.data.map(p=>{const t=totals.get(p.id)||{goals:0,assists:0,matches:new Set(),ratings:[]},avg=t.ratings.length?(t.ratings.reduce((a,b)=>a+b,0)/t.ratings.length).toFixed(1):"—";return `<tr><td>${escapeHtml(p.display_name||p.username||"Oyuncu")}</td><td>${t.matches.size}</td><td>${t.goals}</td><td>${t.assists}</td><td>${avg}</td></tr>`}).join("")}</tbody></table></div></div>`;
}function normalizeUsername(value){return value.toLocaleLowerCase("tr-TR").replace(/[ıİ]/g,"i").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9_]/g,"")}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function refreshPendingCount(){
  if(!["captain","assistant"].includes(currentProfile?.role))return;
  const {count}=await db.from("profiles").select("id",{count:"exact",head:true}).eq("status","pending");
  $("pending-count").textContent=count??0;const mb=$("pending-count-m");if(mb){mb.textContent=count??0;mb.classList.toggle("zero",!count)}
}
async function renderApprovals(){
  const content=$("page-content");
  const {data,error}=await db.from("profiles").select("id,display_name,created_at").eq("status","pending").order("created_at");
  if(error){content.innerHTML=`<div class="empty">${error.message}</div>`;return}
  content.innerHTML=`<div class="panel"><h3>Onay bekleyen üyeler</h3>${data.length?`<div class="table-wrap"><table><thead><tr><th>OYUNCU</th><th>KAYIT TARİHİ</th><th>İŞLEM</th></tr></thead><tbody>${data.map(p=>`<tr><td>${escapeHtml(p.display_name||"Oyuncu")}</td><td>${new Date(p.created_at).toLocaleDateString("tr-TR")}</td><td><button class="action-btn green" data-approve="${p.id}">Onayla</button> <button class="action-btn" data-reject="${p.id}">Reddet</button></td></tr>`).join("")}</tbody></table></div>`:`<div class="empty">Bekleyen üyelik başvurusu yok.</div>`}</div>`;
  content.querySelectorAll("[data-approve]").forEach(b=>b.addEventListener("click",()=>setApproval(b.dataset.approve,"approved")));
  content.querySelectorAll("[data-reject]").forEach(b=>b.addEventListener("click",()=>setApproval(b.dataset.reject,"rejected")));
}
async function setApproval(id,status){
  const {error}=await db.from("profiles").update({status}).eq("id",id);
  if(error){toast(error.message);return}
  toast(status==="approved"?"Üyelik onaylandı.":"Başvuru reddedildi.");await renderApprovals();await refreshPendingCount();
}

async function renderTrackerSettings(){
  const content=$("page-content");
  if(!["captain","assistant"].includes(currentProfile?.role)){content.innerHTML='<div class="panel"><div class="empty">Bu alan yalnızca takım yöneticilerine açıktır.</div></div>';return}
  const [{data,error},{data:competitions, error:competitionsError}]=await Promise.all([
    db.from("tracker_teams").select("id,team_name,club_id,platform,division,tracker_url,is_active,created_at").order("created_at",{ascending:false}),
    db.from("team_competitions").select("id,event_type,title,starts_at").order("starts_at",{ascending:false})
  ]);
  if(error||competitionsError){content.innerHTML=`<div class="panel"><div class="empty">${escapeHtml((error||competitionsError).message)}<br>Supabase'te tracker_migration.sql dosyasını çalıştırdığını kontrol et.</div></div>`;return}
  let teams=data||[];
  if(!teams.length){
    const {data:created,error:createError}=await db.from("tracker_teams").insert({team_name:"SUVARILER",club_id:"178739",platform:"common-gen5",division:7,tracker_url:"https://proclubstracker.com/club/178739?platform=common-gen5&div=7",is_active:true,created_by:currentUser.id}).select().single();
    if(createError){content.innerHTML=`<div class="panel"><div class="empty">${escapeHtml(createError.message)}</div></div>`;return}
    teams=[created];
  }
  const active=teams.find(t=>t.is_active);
  const competitionList=competitions||[];
  const typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"};
  const competitionOptions=selected=>'<option value="">Organizasyon seç</option>'+competitionList.map(c=>`<option value="${c.id}" ${String(c.id)===String(selected||"")?"selected":""}>${escapeHtml(typeNames[c.event_type]||"Organizasyon")} · ${escapeHtml(c.title)}</option>`).join("");
  const [rosterRes,mappingRes]=active?await Promise.all([
    db.from("profiles").select("id,username,display_name,position,first_position,second_position,third_position,shirt_number").eq("status","approved"),
    db.from("tracker_player_mappings").select("tracker_player_id,tracker_player_name,player_id").eq("tracker_team_id",active.id)
  ]):[{data:[],error:null},{data:[],error:null}];
  if(rosterRes.error||mappingRes.error){content.innerHTML=`<div class="panel"><div class="empty">${escapeHtml((rosterRes.error||mappingRes.error).message)}<br>Supabase'te güncel tracker_migration.sql dosyasını çalıştır.</div></div>`;return}
  const roster=rosterRes.data||[],savedMappings=mappingRes.data||[];
  const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g,"");
  const findAuto=p=>{
    const saved=savedMappings.find(x=>x.tracker_player_id===String(p.id)&&x.player_id&&roster.some(r=>r.id===x.player_id));
    if(saved)return saved.player_id;
    const key=norm(p.name);
    const matches=roster.filter(r=>[r.username,r.display_name].some(n=>norm(n)===key));
    return matches.length===1?matches[0].id:"";
  };
  content.innerHTML=`
    <div class="panel"><p class="eyebrow">PRO CLUBS TRACKER</p><h3>Aktif Tracker takımı</h3>
      ${active?`<div class="grid-cards"><div class="stat-card"><div class="stat-label">Takım</div><div class="stat-value" style="font-size:22px">${escapeHtml(active.team_name)}</div><div class="stat-note">Şu anda bağlı takım</div></div><div class="stat-card"><div class="stat-label">Club ID</div><div class="stat-value" style="font-size:22px">${escapeHtml(active.club_id)}</div><div class="stat-note">${escapeHtml(active.platform)}</div></div><div class="stat-card"><div class="stat-label">Division</div><div class="stat-value">${active.division??"—"}</div><div class="stat-note">Tracker lig seviyesi</div></div></div><p class="muted small"><a href="${escapeHtml(active.tracker_url||"#")}" target="_blank" rel="noopener">Tracker takım sayfasını aç ↗</a></p>`:'<div class="empty">Henüz aktif Tracker takımı yok.</div>'}
      <p class="muted small">Takım değiştirdiğinde eski bağlantı ve geçmiş kayıtlar korunur.</p>
    </div>
    <div class="panel"><p class="eyebrow">YENİ TAKIM BAĞLA</p><h3>Tracker takımını değiştir</h3>
      <form id="tracker-team-form" class="match-form"><label>Yeni takım adı<input id="tracker-team-name" required maxlength="80" placeholder="Takım adı"/></label><label>Pro Clubs Tracker takım bağlantısı<input id="tracker-team-url" type="url" required placeholder="https://proclubstracker.com/club/123456?platform=common-gen5&div=7"/></label><button class="action-btn green" id="tracker-save">Takımı bağla</button></form>
      <p class="muted small">Tracker takım sayfasının bağlantısını yapıştır. Club ID, platform ve division otomatik okunur.</p>
    </div>
    <div class="panel"><h3>Önceki takım bağlantıları</h3>
      ${teams.length?`<div class="table-wrap"><table><thead><tr><th>TAKIM</th><th>CLUB ID</th><th>PLATFORM</th><th>DURUM</th><th>İŞLEM</th></tr></thead><tbody>${teams.map(t=>`<tr><td>${escapeHtml(t.team_name)}</td><td>${escapeHtml(t.club_id)}</td><td>${escapeHtml(t.platform)}</td><td>${t.is_active?'<span class="event-type event-lig">AKTİF</span>':'Pasif'}</td><td>${t.is_active?'<span class="muted small">Kullanımda</span>':`<button class="action-btn" data-activate-tracker="${t.id}">Yeniden etkinleştir</button>`}</td></tr>`).join("")}</tbody></table></div>`:'<div class="empty">Kayıt yok.</div>'}
    </div>
    <div class="panel"><div class="row-between"><div><p class="eyebrow">EA FC 27 VERİLERİ</p><h3>Son maçları Tracker'dan getir</h3></div><button class="action-btn green" id="tracker-fetch-matches" ${active?"":"disabled"}>Maçları Getir</button></div>
      <label style="margin:12px 0">Maçları hangi organizasyona ekleyelim?<select id="tracker-target-competition">${competitionOptions("")}</select></label>
      <p class="muted small">Önce bir lig / turnuva / antrenman seç. Yeni aktaracağın maçlar bu organizasyona bağlanacak. Oyuncu eşleştirmeleri ve performansları korunur.</p><div id="tracker-match-preview"><div class="empty">Maçları görmek için “Maçları Getir” düğmesine bas.</div></div>
    </div>
    <div class="panel"><h3>Daha önce aktarılan Tracker maçları</h3><p class="muted small">Organizasyona bağlı olmayan maçları buradan seçtiğin organizasyona taşıyabilirsin.</p><label>Hedef organizasyon<select id="tracker-move-competition">${competitionOptions("")}</select></label><div id="tracker-existing-matches"><div class="empty">Kayıtlı Tracker maçları yükleniyor…</div></div></div>
    </div>`;
  let fetchedMatches=[];
  const preview=$("tracker-match-preview");
  const playerOptions=(selected)=>'<option value="">Eşleştirme yok / takım dışı</option>'+roster.map(p=>`<option value="${p.id}" ${p.id===selected?"selected":""}>${escapeHtml(p.display_name||p.username||"Oyuncu")}${p.username?" (@"+escapeHtml(p.username)+")":""}</option>`).join("");
  const drawPreview=()=>{
    if(!fetchedMatches.length){preview.innerHTML='<div class="empty">Tracker şu anda maç kaydı döndürmedi.</div>';return}
    preview.innerHTML=`<div class="row-between"><span class="muted small">${fetchedMatches.length} maç bulundu</span><span class="muted small">Yeşil otomatik eşleşmeler kayıtlı adla bulundu</span></div><div class="match-card-list">${fetchedMatches.map((m,i)=>`<article class="match-card">
      <div class="match-card-top"><span class="event-type">${escapeHtml(m.sourceLabel)}</span><span class="match-date-label">${displayDateTime(m.matchDate)}</span></div>
      <div class="match-card-main"><div><h4>${escapeHtml(m.opponent)}</h4><p>${m.players.length} oyuncu verisi · ${m.playerGoals} gol · ${m.playerAssists} asist</p></div><div class="match-score">${m.goalsFor} – ${m.goalsAgainst}</div></div>
      <div class="table-wrap"><table><thead><tr><th>TRACKER OYUNCUSU</th><th>GOL</th><th>ASİST</th><th>RATING</th><th>TAKIM OYUNCUSU</th></tr></thead><tbody>${m.players.map((p,j)=>`<tr><td>${escapeHtml(p.name)}</td><td>${p.goals}</td><td>${p.assists}</td><td>${p.rating===null?"—":p.rating}</td><td><select data-map-match="${i}" data-map-player="${j}" aria-label="Eşleştir ${escapeHtml(p.name)}">${playerOptions(p.mappedPlayerId)}</select></td></tr>`).join("")||'<tr><td colspan="5">Oyuncu verisi yok</td></tr>'}</tbody></table></div>
      <div class="panel" style="margin-top:12px"><div class="row-between"><h4>Maç kadrosu</h4><label>Formasyon<select data-lineup-formation="${i}">${Object.keys(FORMATIONS).map(f=>`<option value="${f}" ${f==="4-3-3"?"selected":""}>${f}</option>`).join("")}</select></label></div><div class="pitch-shell"><div id="tracker-lineup-${i}" class="fm-pitch"></div></div><p class="muted small">Formasyonu seç, sahadaki boş pozisyonlara dokunarak ilk 11’i belirle.</p></div><div class="row-between" style="margin-top:12px"><button class="action-btn green" data-import-tracker-match="${i}" ${m.alreadyImported?"disabled":""}>${m.alreadyImported?"Zaten aktarıldı":"Kadro ile onayla ve aktar"}</button></div>
      <p class="muted small">Eşleştirilmeyen oyuncuların istatistikleri aktarılmaz. Maçın kendisi yine kaydedilir.</p>
    </article>`).join("")}</div>`;
    preview.querySelectorAll("[data-map-player]").forEach(sel=>sel.addEventListener("change",()=>{const m=fetchedMatches[Number(sel.dataset.mapMatch)],p=m.players[Number(sel.dataset.mapPlayer)];p.mappedPlayerId=sel.value||"";}));
    fetchedMatches.forEach((m,i)=>{m.selectedFormation=m.selectedFormation||"4-3-3";m.selectedLineup=m.selectedLineup||[];drawMatchFormation("tracker-lineup-"+i,m.selectedFormation,roster,m.selectedLineup,true);preview.querySelector(`[data-lineup-formation="${i}"]`).addEventListener("change",e=>{m.selectedFormation=e.target.value;m.selectedLineup=[];drawMatchFormation("tracker-lineup-"+i,m.selectedFormation,roster,m.selectedLineup,true);});});
    preview.querySelectorAll("[data-import-tracker-match]").forEach(btn=>btn.addEventListener("click",async()=>{
      const i=Number(btn.dataset.importTrackerMatch),m=fetchedMatches[i],selectedCompetition=$("tracker-target-competition").value;
      if(!m||m.alreadyImported)return;
      if(!selectedCompetition){toast("Önce maçların ekleneceği organizasyonu seç.");return}
      const targetCompetition=competitionList.find(c=>String(c.id)===String(selectedCompetition));
      if(!targetCompetition){toast("Seçilen organizasyon bulunamadı.");return}
      const type=targetCompetition.event_type;
      m.selectedFormation=preview.querySelector(`[data-lineup-formation="${i}"]`).value;
      m.selectedLineup=lineupFromPitch("tracker-lineup-"+i);
      const selectedIds=m.selectedLineup.map(x=>x.player_id).filter(Boolean);
      if(!selectedIds.length){toast("Önce formasyonu seçip ilk 11’i belirle.");return}
      if(new Set(selectedIds).size!==selectedIds.length){toast("Bir oyuncuyu kadroya iki kez ekleyemezsin.");return}
      const chosen=m.players.filter(p=>p.mappedPlayerId);
      const duplicateIds=chosen.map(p=>p.mappedPlayerId);
      if(new Set(duplicateIds).size!==duplicateIds.length){toast("Aynı takım oyuncusu maçta birden fazla Tracker oyuncusuna eşleştirilemez.");return}
      if(!confirm(`${m.opponent} maçı ${m.selectedFormation} formasyonuyla ve seçtiğin kadroyla aktarılsın mı?`))return;
      btn.disabled=true;btn.textContent="Aktarılıyor…";
      const {data:match,error:insertError}=await db.from("matches").insert({
        competition_id:Number(targetCompetition.id),opponent:m.opponent,match_type:type,match_date:m.matchDate,competition:targetCompetition.title,
        home_away:null,goals_for:m.goalsFor,goals_against:m.goalsAgainst,formation:m.selectedFormation,lineup:m.selectedLineup,
        created_by:currentUser.id,source:"tracker",tracker_team_id:active.id,tracker_match_id:m.matchId,
        review_status:"approved",reviewed_by:currentUser.id,reviewed_at:new Date().toISOString(),
        raw_payload:m.raw,imported_at:new Date().toISOString()
      }).select("id").single();
      if(insertError){btn.disabled=false;btn.textContent="Tekrar dene";toast(insertError.message);return}
      const mappingRows=m.players.filter(p=>p.mappedPlayerId).map(p=>({tracker_team_id:active.id,tracker_player_id:String(p.id),tracker_player_name:p.name,player_id:p.mappedPlayerId,updated_by:currentUser.id,updated_at:new Date().toISOString()}));
      if(mappingRows.length){
        const {error:mappingError}=await db.from("tracker_player_mappings").upsert(mappingRows,{onConflict:"tracker_team_id,tracker_player_id"});
        if(mappingError){await db.from("matches").delete().eq("id",match.id);btn.disabled=false;btn.textContent="Tekrar dene";toast("Oyuncu eşleştirmeleri kaydedilemedi: "+mappingError.message);return}
        const statsRows=chosen.map(p=>({match_id:match.id,player_id:p.mappedPlayerId,played:true,goals:Number(p.goals||0),assists:Number(p.assists||0),rating:p.rating===null?null:Number(p.rating)}));
        const {error:statsError}=await db.from("player_stats").upsert(statsRows,{onConflict:"match_id,player_id"});
        if(statsError){await db.from("matches").delete().eq("id",match.id);btn.disabled=false;btn.textContent="Tekrar dene";toast("Maç istatistikleri kaydedilemedi: "+statsError.message);return}
      }
      fetchedMatches[i].alreadyImported=true;drawPreview();toast(`Maç ${targetCompetition.title} organizasyonuna eklendi. ${chosen.length} oyuncunun istatistikleri aktarıldı.`);
      await loadExistingTrackerMatches();
    }));
  };
  async function loadExistingTrackerMatches(){
    const box=$("tracker-existing-matches");if(!box)return;
    const {data:rows,error:rowsError}=await db.from("matches").select("id,competition_id,opponent,match_type,match_date,competition,goals_for,goals_against").eq("source","tracker").eq("tracker_team_id",active?.id||"").order("match_date",{ascending:false});
    if(rowsError){box.innerHTML=`<div class="empty">${escapeHtml(rowsError.message)}</div>`;return}
    const unassigned=(rows||[]).filter(m=>!m.competition_id);
    box.innerHTML=unassigned.length?`<div class="match-card-list">${unassigned.map(m=>`<article class="match-card"><div class="match-card-main"><div><h4>${escapeHtml(m.opponent)}</h4><p>${displayDateTime(m.match_date)} · ${m.goals_for??0}–${m.goals_against??0}</p></div></div><button class="action-btn green" data-move-tracker-match="${m.id}">Seçilen organizasyona taşı</button></article>`).join("")}</div>`:'<div class="empty">Organizasyona taşınmayı bekleyen Tracker maçı yok.</div>';
    box.querySelectorAll("[data-move-tracker-match]").forEach(button=>button.addEventListener("click",async()=>{
      const competitionId=$("tracker-move-competition").value;
      const target=competitionList.find(c=>String(c.id)===String(competitionId));
      if(!target){toast("Önce hedef organizasyonu seç.");return}
      const id=button.dataset.moveTrackerMatch;
      const {data:statRows,error:statError}=await db.from("player_stats").select("player_id").eq("match_id",id);
      if(statError){toast(statError.message);return}
      const ids=(statRows||[]).map(x=>x.player_id),playersForLineup=roster.filter(p=>ids.includes(p.id)),remaining=[...playersForLineup],counts={};
      const lineup=FORMATIONS["4-3-3"].flatMap(row=>row.map(pos=>{
        counts[pos]=(counts[pos]||0)+1;let index=remaining.findIndex(p=>(p.first_position||p.position)===pos);
        if(index<0)index=remaining.findIndex(p=>[p.second_position,p.third_position].includes(pos));
        if(index<0)index=0;const player=remaining.length?remaining.splice(index,1)[0]:null;
        return {slot_id:`${pos}-${counts[pos]}`,position:pos,player_id:player?.id||null};
      }));
      const {error:updateError}=await db.from("matches").update({competition_id:Number(target.id),match_type:target.event_type,competition:target.title,lineup}).eq("id",id);
      if(updateError){toast(updateError.message);return}
      toast("Maç organizasyona taşındı; kadro eşleşmeleri de eklendi.");await loadExistingTrackerMatches();
    }));
  }
  await loadExistingTrackerMatches();
  if(active)$("tracker-fetch-matches").addEventListener("click",async()=>{
    const btn=$("tracker-fetch-matches");btn.disabled=true;btn.textContent="Getiriliyor…";preview.innerHTML='<div class="empty">EA sunucusundan maçlar ve oyuncu performansları alınıyor…</div>';
    try{
      const response=await fetch(`/api/tracker-matches?clubId=${encodeURIComponent(active.club_id)}&platform=${encodeURIComponent(active.platform)}`);
      const body=await response.json();if(!response.ok)throw new Error(body.error||"Tracker verileri alınamadı.");
      const {data:existing,error:existingError}=await db.from("matches").select("tracker_match_id").eq("tracker_team_id",active.id).eq("source","tracker");
      if(existingError)throw existingError;
      const known=new Set((existing||[]).map(x=>x.tracker_match_id));
      fetchedMatches=(body.matches||[]).map(m=>({...m,alreadyImported:known.has(m.matchId),players:(m.players||[]).map(p=>({...p,mappedPlayerId:findAuto(p)}))}));
      if(!fetchedMatches.length)preview.innerHTML='<div class="empty">EA bu takım için şu anda maç döndürmedi.</div>';else drawPreview();
      toast(`${fetchedMatches.length} maç bulundu.`);
    }catch(err){preview.innerHTML=`<div class="empty">${escapeHtml(err.message)}</div>`;toast("Tracker bağlantısında hata oluştu.");}
    finally{btn.disabled=false;btn.textContent="Maçları Getir"}
  });
  $("tracker-team-form").addEventListener("submit",async e=>{
    e.preventDefault();const name=$("tracker-team-name").value.trim(),raw=$("tracker-team-url").value.trim();let url;try{url=new URL(raw)}catch{toast("Geçerli bir Tracker bağlantısı gir.");return}
    const match=url.pathname.match(/\/club\/(\d+)/),platform=url.searchParams.get("platform")||"common-gen5",divisionRaw=url.searchParams.get("div");
    if(!match){toast("Bağlantıda /club/TAKIM_ID bulunamadı.");return}
    if(!["common-gen5","current-gen","old-gen"].includes(platform)){toast("Platform bilgisi tanınmadı. Tracker bağlantısını kontrol et.");return}
    const division=divisionRaw&&/^\d+$/.test(divisionRaw)?Number(divisionRaw):null,btn=$("tracker-save");btn.disabled=true;
    const {error:deactivateError}=await db.from("tracker_teams").update({is_active:false,updated_at:new Date().toISOString()}).eq("is_active",true);
    if(deactivateError){btn.disabled=false;toast(deactivateError.message);return}
    const {error:insertError}=await db.from("tracker_teams").insert({team_name:name,club_id:match[1],platform,division,tracker_url:url.toString(),is_active:true,created_by:currentUser.id});
    if(insertError){btn.disabled=false;toast(insertError.message);return}
    toast("Yeni Tracker takımı bağlandı.");await renderTrackerSettings();
  });
  content.querySelectorAll("[data-activate-tracker]").forEach(btn=>btn.addEventListener("click",async()=>{
    if(!confirm("Bu eski Tracker takımını yeniden aktif etmek istiyor musun?"))return;
    const {error:offError}=await db.from("tracker_teams").update({is_active:false,updated_at:new Date().toISOString()}).eq("is_active",true);
    if(offError){toast(offError.message);return}
    const {error:onError}=await db.from("tracker_teams").update({is_active:true,updated_at:new Date().toISOString()}).eq("id",btn.dataset.activateTracker);
    if(onError){toast(onError.message);return}
    toast("Tracker takımı değiştirildi.");await renderTrackerSettings();
  }));
}
if(configured){
  db.auth.onAuthStateChange((_event,session)=>{if(session&&!currentUser){setTimeout(()=>loadUser().catch(e=>toast(e.message)),0)}});
  db.auth.getSession().then(({data})=>{if(data.session)loadUser().catch(e=>toast(e.message))});
}else{
  $("auth-message").textContent="Kurulum için proje klasöründeki README dosyasını takip et.";
let teamBrand={name:"",accent:"",logo:""};
const HEX=/^#[0-9a-f]{6}$/i,ACCENTS=["#a7f36b","#6bc4ff","#ffb35c","#ff8fc2","#c9a3ff","#ffe066"];
const TIERS={gold:["#f7e08a","#b88a25","#2a2007"],silver:["#eef2f5","#8996a1","#1b242b"],bronze:["#e6b184","#8a5632","#2a170a"],none:["#41545f","#1b2932","#f3f7f8"]};
function applyBranding(){
  const r=document.documentElement.style,a=HEX.test(teamBrand.accent||"")?teamBrand.accent:"";
  if(a){r.setProperty("--green",a);r.setProperty("--green2",`color-mix(in srgb, ${a} 78%, #000)`)}else{r.removeProperty("--green");r.removeProperty("--green2")}
  document.querySelectorAll(".brand-mark").forEach(el=>{
    if((teamBrand.logo||"").startsWith("data:image/")){const img=new Image();img.alt="";img.src=teamBrand.logo;el.classList.add("has-logo");el.replaceChildren(img)}
    else{el.classList.remove("has-logo");el.textContent="27"}
  });
  const s=document.querySelector(".brand.compact strong");if(s)s.textContent=(teamBrand.name||"FC 27 MANAGER").toUpperCase();
}
async function loadBranding(){const {data}=await db.from("team_settings").select("team_name,accent,logo").eq("id",true).maybeSingle();teamBrand={name:data?.team_name||"",accent:data?.accent||"",logo:data?.logo||""};applyBranding()}
function resizeLogo(file){return new Promise((res,rej)=>{
  if(file.size>5e6){rej(new Error("Logo 5 MB'tan küçük olmalı."));return}
  const url=URL.createObjectURL(file),img=new Image();
  img.onload=()=>{const c=document.createElement("canvas"),S=192;c.width=c.height=S;const x=c.getContext("2d"),m=Math.min(img.width,img.height);x.drawImage(img,(img.width-m)/2,(img.height-m)/2,m,m,0,0,S,S);URL.revokeObjectURL(url);res(c.toDataURL("image/png"))};
  img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error("Görsel okunamadı."))};img.src=url;
})}
function brandPanelHtml(){
  const a=HEX.test(teamBrand.accent||"")?teamBrand.accent:"#a7f36b";
  return `<div class="panel brand-panel"><p class="eyebrow">TAKIM KİMLİĞİ</p><h3>İsim, renk ve logo</h3><form id="brand-form"><div class="brand-fields"><label>Takım adı<input id="brand-name" maxlength="30" value="${escapeHtml(teamBrand.name)}" placeholder="Takımının adı"/></label><label>Logo (kare görsel önerilir)<input id="brand-logo" type="file" accept="image/*"/></label></div><div class="brand-colors"><span>Ana renk</span>${ACCENTS.map(c=>`<button type="button" class="swatch ${c===a?"on":""}" data-accent="${c}" style="background:${c}" aria-label="${c}"></button>`).join("")}<input type="color" id="brand-accent" value="${a}"/></div><div class="brand-actions"><button class="action-btn green">Kaydet</button><button type="button" class="action-btn" id="brand-reset">Varsayılana dön</button></div></form></div>`;
}
function initBrandForm(){
  let accent=HEX.test(teamBrand.accent||"")?teamBrand.accent:"",logo=teamBrand.logo||"";
  const form=$("brand-form"),picker=$("brand-accent");
  const setAccent=c=>{accent=c;picker.value=c;form.querySelectorAll(".swatch").forEach(b=>b.classList.toggle("on",b.dataset.accent===c));teamBrand={...teamBrand,accent:c};applyBranding()};
  form.querySelectorAll(".swatch").forEach(b=>b.addEventListener("click",()=>setAccent(b.dataset.accent)));
  picker.addEventListener("input",()=>setAccent(picker.value));
  $("brand-logo").addEventListener("change",async e=>{const f=e.target.files[0];if(!f)return;try{logo=await resizeLogo(f);teamBrand={...teamBrand,logo};applyBranding();toast("Logo hazır; Kaydet'e bas.")}catch(err){toast(err.message)}});
  $("brand-reset").addEventListener("click",()=>{accent="";logo="";teamBrand={...teamBrand,accent:"",logo:""};applyBranding();toast("Varsayılana dönüldü; onaylamak için Kaydet'e bas.")});
  form.addEventListener("submit",async e=>{
    e.preventDefault();const name=$("brand-name").value.trim();
    const {error}=await db.from("team_settings").upsert({id:true,team_name:name||null,accent:accent||null,logo:logo||null,updated_by:currentUser.id,updated_at:new Date().toISOString()},{onConflict:"id"});
    if(error){toast(error.message+" — team_branding_migration.sql çalıştırıldı mı?");return}
    teamBrand={name,accent,logo};applyBranding();toast("Takım kimliği kaydedildi.");
  });
}
function loadImage(src){return new Promise(res=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>res(null);i.src=src})}
async function sharePng(blob,filename,text){const file=new File([blob],filename,{type:"image/png"});if(navigator.share&&navigator.canShare?.({files:[file]})){try{await navigator.share({title:text,text,files:[file]})}catch(err){if(err.name!=="AbortError")throw err}return}downloadBlob(blob,filename);toast("Görsel indirildi.")}
const blobOf=cv=>new Promise((res,rej)=>cv.toBlob(b=>b?res(b):rej(new Error("Görsel oluşturulamadı.")),"image/png"));
function playerAggregates(rows){const m=new Map();for(const r of rows){if(r.played===false)continue;const t=m.get(r.player_id)||{m:new Set(),g:0,a:0,r:[]};if(r.match_id!==null)t.m.add(r.match_id);t.g+=r.goals||0;t.a+=r.assists||0;if(r.rating!==null)t.r.push(Number(r.rating));m.set(r.player_id,t)}return m}
const ovrOf=t=>t&&t.r.length?Math.round(t.r.reduce((a,b)=>a+b,0)/t.r.length*10):null;
const tierOf=o=>o===null?"none":o>=75?"gold":o>=65?"silver":"bronze";
function playerCardsHtml(list,agg,manager){
  return `<div class="panel players-panel"><div class="row-between"><h3>Takım oyuncuları</h3><span class="muted small">${list.length} oyuncu</span></div><div class="pcard-grid">${list.map(p=>{
    const t=agg.get(p.id),ovr=ovrOf(t),pos=p.first_position||p.position||"—",prefs=[p.first_position||p.position,p.second_position,p.third_position].filter(Boolean).join(" · ")||"Mevki yok";
    return `<article class="pcard tier-${tierOf(ovr)}">${p.role!=="player"?`<span class="pcard-role">${p.role==="captain"?"KAPTAN":"YRD. KAPTAN"}</span>`:""}<div class="pcard-top"><div class="pcard-ovr"><b>${ovr??"—"}</b><span>${escapeHtml(pos)}</span></div><div class="pcard-avatar">${escapeHtml(playerInitials(p))}${p.shirt_number!=null?`<i>#${escapeHtml(p.shirt_number)}</i>`:""}</div></div><h4>${escapeHtml(p.display_name||"Oyuncu")}</h4><p class="pcard-user">${p.username?"@"+escapeHtml(p.username):"—"}</p><p class="pcard-prefs">${escapeHtml(prefs)}</p><div class="pcard-stats"><div><b>${t?t.m.size:0}</b><span>MAÇ</span></div><div><b>${t?t.g:0}</b><span>GOL</span></div><div><b>${t?t.a:0}</b><span>AST</span></div></div><div class="pcard-actions"><button class="action-btn" data-card-png="${p.id}">Kart indir</button>${manager?`<button class="action-btn" data-edit-player="${p.id}">Düzenle</button><button class="delete-btn" data-delete-player="${p.id}">Hesabı sil</button>`:""}</div></article>`;
  }).join("")}</div><p class="muted small" style="margin:14px 0 0">OVR = ortalama rating × 10 (rating girilmemişse “—”). 75+ altın, 65+ gümüş, altı bronz.</p></div>`;
}
async function createPlayerCardPng(p,t){
  const ovr=ovrOf(t),[c1,c2,ink]=TIERS[tierOf(ovr)],cv=document.createElement("canvas");cv.width=640;cv.height=940;const x=cv.getContext("2d");
  const g=x.createLinearGradient(0,0,640,940);g.addColorStop(0,c1);g.addColorStop(1,c2);roundRect(x,0,0,640,940,46,g);
  x.lineWidth=3;roundRect(x,18,18,604,904,32,null,ink+"55");
  x.fillStyle=ink;x.textAlign="left";x.font="800 120px Arial";x.fillText(ovr??"—",64,190);x.font="800 44px Arial";x.fillText(p.first_position||p.position||"—",68,246);
  const logo=teamBrand.logo?await loadImage(teamBrand.logo):null;
  if(logo){x.save();x.beginPath();x.arc(106,326,42,0,Math.PI*2);x.clip();x.drawImage(logo,64,284,84,84);x.restore()}
  x.beginPath();x.arc(410,300,150,0,Math.PI*2);x.fillStyle=ink+"22";x.fill();
  x.fillStyle=ink;x.textAlign="center";x.font="800 130px Arial";x.fillText(playerInitials(p),410,345);
  if(p.shirt_number!=null){x.font="800 36px Arial";x.fillText("#"+p.shirt_number,410,425)}
  x.font="800 56px Arial";x.fillText(fitCanvasText(x,p.display_name||"Oyuncu",560),320,630);
  x.globalAlpha=.75;x.font="600 24px Arial";x.fillText(p.username?"@"+p.username:"",320,674);
  x.font="600 22px Arial";x.fillText([p.first_position||p.position,p.second_position,p.third_position].filter(Boolean).join("  ·  "),320,714);x.globalAlpha=1;
  x.strokeStyle=ink+"44";x.lineWidth=2;x.beginPath();x.moveTo(80,750);x.lineTo(560,750);x.stroke();
  [[t?t.m.size:0,"MAÇ",160],[t?t.g:0,"GOL",320],[t?t.a:0,"ASİST",480]].forEach(([v,l,cx])=>{x.font="800 62px Arial";x.fillText(v,cx,830);x.globalAlpha=.75;x.font="700 22px Arial";x.fillText(l,cx,870);x.globalAlpha=1});
  x.globalAlpha=.7;x.font="700 18px Arial";x.fillText((teamBrand.name||"FC 27 PRO CLUB").toUpperCase(),320,908);x.globalAlpha=1;
  return blobOf(cv);
}
async function createCompetitionPosterPng(comp,matches,roster,statRows,mvp,mvpRank){
  const played=(matches||[]).filter(m=>m.goals_for!==null&&m.goals_against!==null);
  const wins=played.filter(m=>Number(m.goals_for)>Number(m.goals_against)).length;
  const draws=played.filter(m=>Number(m.goals_for)===Number(m.goals_against)).length;
  const losses=played.length-wins-draws;
  const gf=played.reduce((n,m)=>n+Number(m.goals_for||0),0),ga=played.reduce((n,m)=>n+Number(m.goals_against||0),0);
  const nameOf=id=>{const p=(roster||[]).find(v=>v.id===id);return p?(p.display_name||p.username||"Oyuncu"):"Oyuncu"};
  const rows=played.map(m=>{
    const stats=(statRows||[]).filter(v=>String(v.match_id)===String(m.id)&&v.played!==false);
    const scorers=stats.filter(v=>Number(v.goals||0)>0).sort((a,b)=>Number(b.goals||0)-Number(a.goals||0));
    const rated=stats.filter(v=>v.rating!==null&&v.rating!==undefined).sort((a,b)=>Number(b.rating)-Number(a.rating));
    return {match:m,scorers,best:rated[0]||null,height:Math.max(154,122+Math.max(scorers.length,1)*27)};
  });
  const height=580+rows.reduce((n,r)=>n+r.height+16,0)+90;
  const cv=document.createElement("canvas");cv.width=1080;cv.height=height;
  const x=cv.getContext("2d"),accent=HEX.test(teamBrand.accent||"")?teamBrand.accent:"#a7f36b";
  const bg=x.createLinearGradient(0,0,1080,height);bg.addColorStop(0,"#07111c");bg.addColorStop(.55,"#102633");bg.addColorStop(1,"#08131e");x.fillStyle=bg;x.fillRect(0,0,1080,height);
  x.fillStyle=accent;x.fillRect(0,0,1080,12);
  const logo=teamBrand.logo?await loadImage(teamBrand.logo):null;
  if(logo){x.save();x.beginPath();x.arc(105,92,42,0,Math.PI*2);x.clip();x.drawImage(logo,63,50,84,84);x.restore()}
  x.textAlign="left";x.fillStyle="#f4f7f8";x.font="800 31px Arial";x.fillText(fitCanvasText(x,(teamBrand.name||"FC 27 PRO CLUB").toUpperCase(),780),180,83);
  x.fillStyle="#9eb2bb";x.font="600 18px Arial";x.fillText("ORGANİZASYON SONUÇLARI",180,119);
  x.fillStyle="#fff";x.font="800 52px Arial";x.fillText(fitCanvasText(x,comp.title||"Organizasyon",950),64,205);
  x.fillStyle="#a9bbc2";x.font="700 17px Arial";x.fillText(`${played.length} MAÇ   ·   ${wins} GALİBİYET   ·   ${draws} BERABERLİK   ·   ${losses} MAĞLUBİYET   ·   ${gf} ATILAN / ${ga} YENİLEN GOL`,66,247);
  roundRect(x,64,280,952,190,24,"#1b3540","#49616b");
  x.fillStyle=accent;x.font="800 18px Arial";x.textAlign="left";x.fillText("🏆 ORGANİZASYON MVP",96,105+280);
  x.fillStyle="#fff";x.font="800 38px Arial";x.fillText(fitCanvasText(x,mvp?(mvp.display_name||mvp.username||"Oyuncu"):"MVP BELİRLENMEDİ",820),96,145+280);
  x.fillStyle="#a9bbc2";x.font="700 17px Arial";x.fillText("Rating ortalaması",96,177+280);
  x.fillStyle=accent;x.font="800 26px Arial";x.fillText(mvpRank&&Number.isFinite(Number(mvpRank.avg))?Number(mvpRank.avg).toFixed(2):"—",300,177+280);
  let y=490;
  rows.forEach(({match,scorers,best,height:cardH})=>{
    roundRect(x,y,952,cardH,18,"#142e3a","#35515d");
    const won=Number(match.goals_for)>Number(match.goals_against),draw=Number(match.goals_for)===Number(match.goals_against);
    x.textAlign="left";x.fillStyle="#9eb2bb";x.font="700 15px Arial";x.fillText(displayDateTime(match.match_date),88,y+30);
    x.fillStyle="#f5f8f8";x.font="800 25px Arial";x.fillText(fitCanvasText(x,match.opponent||"Rakip",500),88,y+66);
    x.textAlign="right";x.fillStyle=won?accent:draw?"#ffd27a":"#ff9999";x.font="800 36px Arial";x.fillText(`${match.goals_for} – ${match.goals_against}`,990,y+59);
    x.strokeStyle="#35515d";x.beginPath();x.moveTo(88,y+86);x.lineTo(992,y+86);x.stroke();
    const base=y+116;
    x.textAlign="left";x.fillStyle=accent;x.font="800 17px Arial";x.fillText("⚽ GOL ATANLAR",88,base);
    x.fillText("🏅 MAÇIN MVP'Sİ",600,base);
    if(scorers.length){scorers.forEach((st,i)=>{const yy=base+32+i*32;x.fillStyle="#f5f8f8";x.font="700 17px Arial";x.textAlign="left";x.fillText(fitCanvasText(x,nameOf(st.player_id),320),88,yy);x.textAlign="right";x.fillStyle=accent;x.fillText(`${Number(st.goals)} gol`,500,yy)})}
    else{x.fillStyle="#8fa6af";x.font="600 16px Arial";x.fillText("Gol kaydı yok",88,base+34)}
    if(best){x.textAlign="left";x.fillStyle="#fff";x.font="800 21px Arial";x.fillText(fitCanvasText(x,nameOf(best.player_id),350),600,base+36);x.fillStyle=accent;x.font="800 19px Arial";x.fillText(`Rating ${Number(best.rating).toFixed(1)}`,600,base+67)}
    else{x.textAlign="left";x.fillStyle="#8fa6af";x.font="600 16px Arial";x.fillText("Rating girilmedi",600,base+35)}
    y+=cardH+16;
  });
  if(!rows.length){x.textAlign="center";x.fillStyle="#9eb2bb";x.font="600 20px Arial";x.fillText("Henüz tamamlanmış maç yok.",540,y+45)}
  x.textAlign="center";x.fillStyle="#8299a3";x.font="600 16px Arial";x.fillText((teamBrand.name||"FC 27 PRO CLUB").toUpperCase()+"  •  BİRLİKTE DAHA GÜÇLÜ",540,height-32);
  return blobOf(cv);
}
async function createResultPosterPng(match,roster,statRows){
  const cv=document.createElement("canvas");cv.width=1080;cv.height=1350;const x=cv.getContext("2d"),accent=HEX.test(teamBrand.accent||"")?teamBrand.accent:"#a7f36b",gf=match.goals_for,ga=match.goals_against;
  const typeNames={league:"LİG",tournament:"TURNUVA",training:"ANTRENMAN"},word=gf>ga?"GALİBİYET":gf<ga?"MAĞLUBİYET":"BERABERLİK",wc=gf>ga?accent:gf<ga?"#ff8f8f":"#ffd27a",nameOf=id=>{const p=roster.find(r=>r.id===id);return p?(p.display_name||p.username||"Oyuncu"):"Oyuncu"};
  const bg=x.createLinearGradient(0,0,1080,1350);bg.addColorStop(0,"#0b1621");bg.addColorStop(.55,"#152b37");bg.addColorStop(1,"#0d1b27");x.fillStyle=bg;x.fillRect(0,0,1080,1350);
  const glow=x.createRadialGradient(540,330,10,540,330,520);glow.addColorStop(0,accent+"44");glow.addColorStop(1,accent+"00");x.fillStyle=glow;x.fillRect(0,0,1080,900);
  const logo=teamBrand.logo?await loadImage(teamBrand.logo):null;let tx=64;
  if(logo){x.save();x.beginPath();x.arc(106,98,42,0,Math.PI*2);x.clip();x.drawImage(logo,64,56,84,84);x.restore();tx=168}
  x.textAlign="left";x.fillStyle="#f5f8f6";x.font="800 34px Arial";x.fillText(fitCanvasText(x,(teamBrand.name||"FC 27 PRO CLUB").toUpperCase(),560),tx,110);
  roundRect(x,786,64,230,46,18,"#233b45");x.fillStyle=accent;x.font="800 17px Arial";x.textAlign="center";x.fillText(typeNames[match.match_type]||"MAÇ",901,93);
  x.fillStyle=accent;x.font="800 26px Arial";x.fillText("MAÇ SONUCU",540,290);x.fillStyle=wc;x.font="800 62px Arial";x.fillText(word,540,360);
  x.fillStyle="#fff";x.font="800 230px Arial";x.fillText(`${gf} – ${ga}`,540,610);
  x.font="700 34px Arial";x.fillStyle="#f5f8f6";x.fillText(fitCanvasText(x,(teamBrand.name||"TAKIMIMIZ").toUpperCase(),400),300,700);x.fillText(fitCanvasText(x,String(match.opponent||"Rakip").toUpperCase(),400),780,700);
  x.fillStyle="#a8b8bf";x.font="600 24px Arial";x.fillText(`${displayDateTime(match.match_date)}${match.competition?"   ·   "+match.competition:""}`,540,760);
  roundRect(x,64,820,952,430,28,"#1b303a","#35515d");
  const played=(statRows||[]).filter(r=>r.played!==false),goals=played.filter(r=>r.goals>0).sort((a,b)=>b.goals-a.goals).slice(0,4),assists=played.filter(r=>r.assists>0).sort((a,b)=>b.assists-a.assists).slice(0,4),rated=played.filter(r=>r.rating!==null).sort((a,b)=>b.rating-a.rating)[0];
  const col=(title,rows,key,left,right,unit)=>{x.textAlign="left";x.fillStyle=accent;x.font="800 22px Arial";x.fillText(title,left,876);x.font="700 26px Arial";if(!rows.length){x.fillStyle="#6f8189";x.fillText("—",left,930)}rows.forEach((r,i)=>{const y=930+i*52;x.fillStyle="#f5f8f6";x.textAlign="left";x.fillText(fitCanvasText(x,nameOf(r.player_id),right-left-110),left,y);x.fillStyle=accent;x.textAlign="right";x.fillText(`${r[key]} ${unit}`,right,y)})};
  col("GOLLER",goals,"goals",96,500,"gol");col("ASİSTLER",assists,"assists",580,984,"ast");
  if(rated){x.strokeStyle="#35515d";x.lineWidth=2;x.beginPath();x.moveTo(96,1170);x.lineTo(984,1170);x.stroke();x.textAlign="left";x.fillStyle="#a8b8bf";x.font="700 20px Arial";x.fillText("MAÇIN EN YÜKSEK RATİNGİ",96,1214);x.fillStyle="#f5f8f6";x.font="800 28px Arial";x.textAlign="right";x.fillText(`${nameOf(rated.player_id)}   ${Number(rated.rating).toFixed(1)}`,984,1214)}
  x.textAlign="center";x.fillStyle="#91a7af";x.font="600 16px Arial";x.fillText((teamBrand.name||"FC 27 PRO CLUB").toUpperCase()+"  ·  MAÇ AFİŞİ",540,1306);
  return blobOf(cv);
}
async function renderPage(page){
  currentPage=page;
  document.querySelectorAll("[data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
  const titles={overview:"Genel Bakış",players:"Oyuncular",squad:"Maç Kadroları",matches:"Maçlar & Kadrolar",calendar:"Takvim",stats:"İstatistikler",approvals:"Üye Onayları",tracker:"Tracker Takım Ayarları",daySquad:"Günün Kadrosu"};
  $("page-title").textContent=titles[page]||"Takım";
  if(page==="approvals"){await renderApprovals();return}
  if(page==="tracker"){await renderTrackerSettings();return}
  if(page==="squad"){await renderSquad();return}
  if(page==="daySquad"){await renderDaySquad();return}
  if(page==="matches"){await renderMatches();return}
  if(page==="calendar"){await renderCalendar();return}
  if(page==="stats"){await renderStats();return}
  if(page==="overview"){await renderOverview();return}
  const content=$("page-content");
  if(page==="overview"){
    const [players,matches,pending]=await Promise.all([
      db.from("profiles").select("id",{count:"exact",head:true}).eq("status","approved"),
      db.from("matches").select("id",{count:"exact",head:true}),
      db.from("profiles").select("id",{count:"exact",head:true}).eq("status","pending")
    ]);
    content.innerHTML=`<div class="grid-cards">
      <div class="stat-card"><div class="stat-label">Kayıtlı oyuncu</div><div class="stat-value">${players.count??0}</div><div class="stat-note">Onaylı takım üyesi</div></div>
      <div class="stat-card"><div class="stat-label">Toplam maç</div><div class="stat-value">${matches.count??0}</div><div class="stat-note">Sezon kayıtları</div></div>
      <div class="stat-card"><div class="stat-label">Onay bekleyen</div><div class="stat-value">${pending.count??0}</div><div class="stat-note">Üyelik talepleri</div></div>
      <div class="stat-card"><div class="stat-label">Takım durumu</div><div class="stat-value">ONLINE</div><div class="stat-note">Veriler eşitleniyor</div></div>
    </div><div class="section-grid"><div class="panel"><h3>Yaklaşan maçlar</h3><div class="empty">Henüz maç eklenmedi. Maçlar bölümünden ilk maçını oluşturabilirsin.</div></div><div class="panel"><h3>Takım duyurusu</h3><div class="empty">Duyurular burada görüntülenecek.</div></div></div>`;
  }else if(page==="players"){await renderPlayers();return;
  }else{
    const copy={squad:["Kadro ve formasyon","Bir sonraki geliştirme adımında sahaya oyuncu yerleştirme ve formasyon editörünü ekleyeceğiz."],matches:["Maçlar ve katılım","Maç oluşturma, katılıyorum / katılamıyorum cevapları burada olacak."],calendar:["İzin takvimi","Oyuncuların izin ve müsaitlik günlerini burada yöneteceğiz."],stats:["İstatistikler","Gol, asist, maç sayısı ve performans puanları burada tutulacak."]};
    const [title,desc]=copy[page]||["Takım",""];
    content.innerHTML=`<div class="panel"><h3>${title}</h3><div class="empty">${desc}</div></div>`;
  }
}
const FORMATIONS={
  "4-3-3":[["LW","ST","RW"],["CM","CM","CM"],["LB","CB","CB","RB"],["GK"]],
  "4-2-3-1":[["ST"],["LW","CAM","RW"],["CDM","CDM"],["LB","CB","CB","RB"],["GK"]],
  "4-4-2":[["ST","ST"],["LM","CM","CM","RM"],["LB","CB","CB","RB"],["GK"]],
  "3-5-2":[["ST","ST"],["LM","CM","CDM","CM","RM"],["CB","CB","CB"],["GK"]]
};

const POSITION_ORDER={GK:0,CB:1,LB:2,RB:3,CDM:4,CM:5,CAM:6,LM:7,RM:8,LW:9,RW:10,ST:11};
function sortPlayersByPosition(players){return [...players].sort((a,b)=>{const ap=a.first_position||a.position||a.second_position||a.third_position||"",bp=b.first_position||b.position||b.second_position||b.third_position||"";return (POSITION_ORDER[ap]??99)-(POSITION_ORDER[bp]??99)||String(a.display_name||a.username||"").localeCompare(String(b.display_name||b.username||""),"tr")})}
const POSITION_NAMES=Object.fromEntries(POSITIONS.map(p=>[p.v,p.n]));
const POSITION_GROUPS={GK:"Kaleci",CB:"Defans",LB:"Defans",RB:"Defans",CDM:"Orta saha",CM:"Orta saha",CAM:"Orta saha",LM:"Orta saha",RM:"Orta saha",LW:"Forvet",RW:"Forvet",ST:"Forvet",Kaleci:"Kaleci",Defans:"Defans","Orta saha":"Orta saha",Forvet:"Forvet"};
function playerGroups(player){return new Set([player.first_position,player.second_position,player.third_position,player.position].filter(Boolean).map(pos=>POSITION_GROUPS[pos]).filter(Boolean))}
const EVENT_TYPES={leave:"İzin",league:"Lig",tournament:"Turnuva",training:"Antrenman"};
function localDateTimeInput(value){const d=value?new Date(value):new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
function displayDateTime(value){return new Date(value).toLocaleString("tr-TR",{dateStyle:"medium",timeStyle:"short"})}
function positionSelectHtml(id,selected="",required=false){return `<select id="${id}" ${required?"required":""}>${positionOptions(selected)}</select>`}
function openPositionEditor(player){
  const overlay=document.createElement("div");overlay.className="picker-overlay";
  const cur=[player.first_position||player.position||"",player.second_position||"",player.third_position||""];
  overlay.innerHTML=`<div class="picker-sheet" role="dialog" aria-modal="true"><div class="picker-head"><div><p class="eyebrow">MEVKİ DÜZENLE</p><h3>${escapeHtml(player.display_name||player.username||"Oyuncu")}</h3></div><button type="button" class="icon-btn" data-close aria-label="Kapat">✕</button></div><label>1. mevki<select id="pe-1">${positionOptions(cur[0])}</select></label><label>2. mevki<select id="pe-2">${positionOptions(cur[1])}</select></label><label>3. mevki<select id="pe-3">${positionOptions(cur[2])}</select></label><button type="button" class="action-btn green picker-clear" id="pe-save">Kaydet</button></div>`;
  const onKey=e=>{if(e.key==="Escape")close()};
  function close(){overlay.remove();document.removeEventListener("keydown",onKey)}
  overlay.addEventListener("click",e=>{if(e.target===overlay||e.target.closest("[data-close]"))close()});
  overlay.querySelector("#pe-save").addEventListener("click",async()=>{
    const first=overlay.querySelector("#pe-1").value,second=overlay.querySelector("#pe-2").value||null,third=overlay.querySelector("#pe-3").value||null,chosen=[first,second,third].filter(Boolean);
    if(!first||new Set(chosen).size!==chosen.length){toast("1. mevkiyi seç; mevkiler birbirinden farklı olsun.");return}
    const {data,error}=await db.from("profiles").update({first_position:first,second_position:second,third_position:third}).eq("id",player.id).select("id");
    if(error){toast(error.message);return}
    if(!data||!data.length){toast("Güncellenemedi: yetkini kontrol et.");return}
    if(player.id===currentProfile.id){currentProfile.first_position=first;currentProfile.second_position=second;currentProfile.third_position=third}
    close();toast("Mevkiler güncellendi.");await renderPlayers();
  });
  document.addEventListener("keydown",onKey);document.body.appendChild(overlay);
}

async function openPlayerAdminEditor(player){
  const overlay=document.createElement("div");overlay.className="picker-overlay";
  overlay.innerHTML=`<div class="picker-sheet" role="dialog" aria-modal="true"><div class="picker-head"><div><p class="eyebrow">OYUNCU DÜZENLE</p><h3>${escapeHtml(player.display_name||player.username)}</h3></div><button type="button" class="icon-btn" data-close>✕</button></div>
  <label>Oyuncu adı<input id="adm-name" maxlength="60" value="${escapeHtml(player.display_name||"")}"/></label><label>Kullanıcı adı<input id="adm-user" maxlength="24" value="${escapeHtml(player.username||"")}"/></label>
  <label>Forma numarası<input id="adm-shirt" type="number" min="0" max="99" value="${player.shirt_number??""}"/></label>
  <label>1. mevki<select id="adm-p1">${positionOptions(player.first_position||player.position||"")}</select></label><label>2. mevki<select id="adm-p2">${positionOptions(player.second_position||"")}</select></label><label>3. mevki<select id="adm-p3">${positionOptions(player.third_position||"")}</select></label><button class="action-btn green" id="adm-save">Kaydet</button></div>`;
  const close=()=>overlay.remove();overlay.addEventListener("click",e=>{if(e.target===overlay||e.target.closest("[data-close]"))close()});
  overlay.querySelector("#adm-save").addEventListener("click",async()=>{
    const display_name=overlay.querySelector("#adm-name").value.trim(),username=normalizeUsername(overlay.querySelector("#adm-user").value),shirt=overlay.querySelector("#adm-shirt").value;
    const first_position=overlay.querySelector("#adm-p1").value,second_position=overlay.querySelector("#adm-p2").value||null,third_position=overlay.querySelector("#adm-p3").value||null,chosen=[first_position,second_position,third_position].filter(Boolean);
    const shirt_number=shirt===""?null:Number(shirt);
    if(!display_name||!/^[a-z0-9_]{3,24}$/.test(username)||!first_position||new Set(chosen).size!==chosen.length||shirt_number!==null&&(!Number.isInteger(shirt_number)||shirt_number<0||shirt_number>99)){toast("Bilgileri kontrol et; kullanıcı adı 3–24 karakter, forma numarası 0–99 olmalı.");return}
    const btn=overlay.querySelector("#adm-save");btn.disabled=true;
    try{const {data:{session}}=await db.auth.getSession();const r=await fetch("/api/manage-player",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action:"edit",playerId:player.id,display_name,username,shirt_number,first_position,second_position,third_position})});const out=await r.json();if(!r.ok)throw Error([out.error,out.detail,out.supabase_status?`HTTP ${out.supabase_status}`:""].filter(Boolean).join(" — ")||"Güncellenemedi");close();toast("Oyuncu bilgileri güncellendi.");await renderPlayers()}catch(e){btn.disabled=false;toast(e.message)}
  });document.body.appendChild(overlay);
}
async function deletePlayerAccount(player){
  if(!player||player.role==="captain"){toast("Kaptan hesabı bu ekrandan silinemez.");return}
  if(!confirm(`${player.display_name||player.username} hesabı kalıcı olarak silinecek. Oyuncu istatistikleri de silinecek. Devam edilsin mi?`))return;
  const check=prompt(`Onaylamak için kullanıcı adını yaz: ${player.username}`);if(check===null||normalizeUsername(check)!==normalizeUsername(player.username||"")){toast("Onay eşleşmedi; işlem iptal edildi.");return}
  try{const {data:{session}}=await db.auth.getSession();const r=await fetch("/api/manage-player",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action:"delete",playerId:player.id})});const out=await r.json();if(!r.ok)throw Error([out.error,out.detail,out.supabase_status?`HTTP ${out.supabase_status}`:""].filter(Boolean).join(" — ")||"Silinemedi");toast("Oyuncu hesabı tamamen silindi.");await renderPlayers()}catch(e){toast(e.message)}
}
async function renderPlayers(){
  // Oyuncu sayfasındaki yönetim işlemleri yalnızca kaptana açık.
  const manager=currentProfile?.role==="captain";
  const content=$("page-content");
  const {data,error}=await db.from("profiles").select("id,username,display_name,first_position,second_position,third_position,position,shirt_number,role").eq("status","approved");
  if(error){content.innerHTML=`<div class="empty">${escapeHtml(error.message)}</div>`;return}
  const players=sortPlayersByPosition(data||[]),statsRes=await db.from("player_stats").select("player_id,match_id,goals,assists,rating,played");
  const agg=playerAggregates(statsRes.data||[]);
  const grouped=new Map();
  for(const p of players){
    const primary=p.first_position||p.position||"";
    const key=primary||"UNASSIGNED";
    if(!grouped.has(key))grouped.set(key,[]);
    grouped.get(key).push(p);
  }
  const orderedKeys=[...grouped.keys()].sort((a,b)=>(POSITION_ORDER[a]??99)-(POSITION_ORDER[b]??99));
  const listHtml=orderedKeys.map(key=>{
    const label=key==="UNASSIGNED"?"Mevki belirtilmemiş":(POSITION_NAMES[key]||key);
    const rows=grouped.get(key).map(p=>{
      const t=agg.get(p.id),ovr=ovrOf(t),prefs=[p.first_position||p.position,p.second_position,p.third_position].filter(Boolean).map(x=>POSITION_NAMES[x]||x).join(" · ")||"Mevki yok";
      return `<article class="player-list-row" style="display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--line,#263944);flex-wrap:wrap">
        <div class="pcard-avatar" style="flex:0 0 42px;width:42px;height:42px">${escapeHtml(playerInitials(p))}${p.shirt_number!=null?`<i>#${escapeHtml(p.shirt_number)}</i>`:""}</div>
        <div style="flex:1 1 150px;min-width:130px"><strong>${escapeHtml(p.display_name||"Oyuncu")}</strong><div class="muted small">${p.username?"@"+escapeHtml(p.username):"—"} · ${escapeHtml(prefs)}</div></div>
        <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;font-size:13px">
          <span><b>${ovr??"—"}</b> <span class="muted">OVR</span></span>
          <span><b>${t?t.m.size:0}</b> <span class="muted">Maç</span></span>
          <span><b>${t?t.g:0}</b> <span class="muted">Gol</span></span>
          <span><b>${t?t.a:0}</b> <span class="muted">Asist</span></span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="action-btn" data-card-png="${p.id}">Kart</button>
          ${manager?`<button class="action-btn" data-edit-player="${p.id}">Düzenle</button><button class="delete-btn" data-delete-player="${p.id}">Hesabı sil</button>`:""}
        </div>
      </article>`;
    }).join("");
    return `<section style="padding:4px 0 14px"><div class="row-between" style="padding:10px 0"><h3 style="margin:0">${escapeHtml(label)}</h3><span class="muted small">${grouped.get(key).length} oyuncu</span></div>${rows}</section>`;
  }).join("");
  content.innerHTML=`${manager?brandPanelHtml():""}<div class="panel"><h3>Mevki tercihlerim</h3><form id="my-positions-form" class="position-form"><label>1. mevki${positionSelectHtml("my-position-1",currentProfile.first_position||currentProfile.position||"",true)}</label><label>2. mevki${positionSelectHtml("my-position-2",currentProfile.second_position||"")}</label><label>3. mevki${positionSelectHtml("my-position-3",currentProfile.third_position||"")}</label><button class="action-btn green">Kaydet</button></form></div><div class="panel"><div class="row-between"><h3>Takım oyuncuları</h3><span class="muted small">${players.length} oyuncu · Birincil mevkiye göre</span></div>${listHtml||'<div class="empty">Henüz onaylı oyuncu yok.</div>'}</div>`;
  if(manager)initBrandForm();
  content.querySelectorAll("[data-card-png]").forEach(b=>b.addEventListener("click",async()=>{const pl=players.find(x=>x.id===b.dataset.cardPng);try{downloadBlob(await createPlayerCardPng(pl,agg.get(pl.id)),`kart-${normalizeUsername(pl.display_name||pl.username||"oyuncu")||"oyuncu"}.png`);toast("Oyuncu kartı indirildi.")}catch(err){toast(err.message)}}));
  if(manager)content.querySelectorAll("[data-edit-player]").forEach(b=>b.addEventListener("click",()=>openPlayerAdminEditor(players.find(p=>p.id===b.dataset.editPlayer))));
  if(manager)content.querySelectorAll("[data-delete-player]").forEach(b=>b.addEventListener("click",()=>deletePlayerAccount(players.find(p=>p.id===b.dataset.deletePlayer))));
  $("my-positions-form").addEventListener("submit",async e=>{
    e.preventDefault();const first=$("my-position-1").value,second=$("my-position-2").value||null,third=$("my-position-3").value||null;
    const chosen=[first,second,third].filter(Boolean);if(!first||new Set(chosen).size!==chosen.length){toast("1. mevkiyi seç; tercihler farklı olsun.");return}
    const {error}=await db.rpc("set_my_positions",{p_first:first,p_second:second,p_third:third});if(error){toast(error.message);return}
    currentProfile.first_position=first;currentProfile.second_position=second;currentProfile.third_position=third;toast("Mevkiler güncellendi.");await renderPlayers();
  });
}
function lineupFromPitch(rootId="formation-pitch"){return Array.from($(rootId).querySelectorAll("[data-lineup-slot]")).map(el=>({slot_id:el.dataset.slotId,position:el.dataset.position,player_id:el.value||null}))}
function syncLineupOptions(rootId="formation-pitch"){
  const selects=Array.from($(rootId).querySelectorAll("[data-lineup-slot]")),used=new Set();
  selects.forEach(select=>{if(select.value&&used.has(select.value))select.value="";if(select.value)used.add(select.value)});
  selects.forEach(select=>Array.from(select.options).forEach(option=>{if(option.value)option.disabled=used.has(option.value)&&option.value!==select.value}));
}
function playerInitials(p){return (p?.display_name||p?.username||"?").split(/\s+/).map(x=>x[0]).join("").slice(0,2).toUpperCase()}
function playerPrefsText(p){return [p.first_position||p.position,p.second_position,p.third_position].filter(Boolean).map(x=>POSITION_NAMES[x]||x).join(" / ")||"Mevki girilmemiş"}
function openPlayerPicker({pos,players,usedIds,currentId,onPick}){
  const group=POSITION_GROUPS[pos],overlay=document.createElement("div");overlay.className="picker-overlay";
  overlay.innerHTML=`<div class="picker-sheet" role="dialog" aria-modal="true"><div class="picker-head"><div><p class="eyebrow">${escapeHtml(POSITION_NAMES[pos]||pos)} (${pos})</p><h3>Oyuncu seç</h3></div><button type="button" class="icon-btn" data-picker-close aria-label="Kapat">✕</button></div><input class="picker-search" type="search" placeholder="Oyuncu ara…"/><div class="picker-list"></div>${currentId?'<button type="button" class="delete-btn picker-clear" data-picker-clear>Bu mevkiyi boşalt</button>':""}</div>`;
  const list=overlay.querySelector(".picker-list"),search=overlay.querySelector(".picker-search");
  const onKey=e=>{if(e.key==="Escape")close()};
  function close(){overlay.remove();document.removeEventListener("keydown",onKey)}
  const sorted=sortPlayersByPosition(players).sort((a,b)=>(playerGroups(b).has(group)-playerGroups(a).has(group)));
  const renderList=()=>{
    const q=search.value.trim().toLocaleLowerCase("tr-TR");
    list.innerHTML=sorted.filter(p=>!q||(p.display_name||p.username||"").toLocaleLowerCase("tr-TR").includes(q)).map(p=>{
      const fit=playerGroups(p).has(group),taken=usedIds.has(p.id)&&p.id!==currentId;
      return `<button type="button" class="picker-item ${p.id===currentId?"current":""}" data-pick="${p.id}" ${taken?"disabled":""}><span class="player-avatar">${escapeHtml(playerInitials(p))}</span><span class="picker-info"><b>${escapeHtml(p.display_name||p.username||"Oyuncu")}</b><small>${escapeHtml(playerPrefsText(p))}</small></span>${taken?'<span class="picker-tag">Kadroda</span>':fit?'<span class="picker-tag fit">Uygun</span>':""}</button>`;
    }).join("")||'<div class="empty">Oyuncu bulunamadı.</div>';
  };
  renderList();search.addEventListener("input",renderList);
  list.addEventListener("click",e=>{const b=e.target.closest("[data-pick]");if(b&&!b.disabled){onPick(b.dataset.pick);close()}});
  overlay.addEventListener("click",e=>{if(e.target===overlay||e.target.closest("[data-picker-close]"))close();if(e.target.closest("[data-picker-clear]")){onPick("");close()}});
  document.addEventListener("keydown",onKey);document.body.appendChild(overlay);
}
function drawMatchFormation(rootId,formation,players,lineup,editable){
  const pitch=$(rootId),saved=Object.fromEntries((lineup||[]).map(x=>[x.slot_id,x.player_id||""])),counts={},hidden=[];
  const lines='<svg class="fm-lines" viewBox="0 0 100 124" aria-hidden="true"><rect x="3" y="3" width="94" height="118" rx="1.5"/><line x1="3" y1="62" x2="97" y2="62"/><circle cx="50" cy="62" r="11"/><circle class="dot" cx="50" cy="62" r="0.9"/><rect x="24" y="3" width="52" height="19"/><rect x="37" y="3" width="26" height="7"/><rect x="24" y="102" width="52" height="19"/><rect x="37" y="114" width="26" height="7"/><path d="M41 22a10 10 0 0 0 18 0"/><path d="M41 102a10 10 0 0 1 18 0"/></svg>';
  const rows=FORMATIONS[formation].map(row=>`<div class="fm-row">${row.map(pos=>{
    counts[pos]=(counts[pos]||0)+1;
    const slotId=`${pos}-${counts[pos]}`,id=saved[slotId]||"",player=players.find(p=>p.id===id);
    hidden.push(`<input type="hidden" data-lineup-slot data-slot-id="${slotId}" data-position="${pos}" value="${escapeHtml(id)}">`);
    const token=player?(player.shirt_number!=null?escapeHtml(player.shirt_number):escapeHtml(playerInitials(player))):"+";
    return `<button type="button" class="fm-slot ${player?"filled":"empty"}" data-fm-slot="${slotId}" data-pos="${pos}" ${editable?"":"disabled"}><span class="fm-token">${token}<i class="fm-pos">${pos}</i></span><span class="fm-name">${escapeHtml(player?(player.display_name||player.username||"Oyuncu"):"Seç")}</span></button>`;
  }).join("")}</div>`).join("");
  pitch.innerHTML=`${lines}<div class="fm-rows">${rows}</div><div hidden>${hidden.join("")}</div>`;
  if(editable)pitch.querySelectorAll("[data-fm-slot]").forEach(btn=>btn.addEventListener("click",()=>{
    const slotId=btn.dataset.fmSlot,current=lineupFromPitch(rootId),used=new Set(current.map(x=>x.player_id).filter(Boolean)),currentId=(current.find(x=>x.slot_id===slotId)||{}).player_id||"";
    openPlayerPicker({pos:btn.dataset.pos,players,usedIds:used,currentId,onPick:id=>drawMatchFormation(rootId,formation,players,current.map(x=>x.slot_id===slotId?{...x,player_id:id||null}:x),true)});
  }));
}
function drawFormation(formation,players,lineup,editable){
  const pitch=$("formation-pitch"),saved=Object.fromEntries((lineup||[]).map(x=>[x.slot_id,x.player_id||""])),counts={};
  pitch.innerHTML=FORMATIONS[formation].map(row=>`<div class="pitch-row">${row.map(pos=>{counts[pos]=(counts[pos]||0)+1;const slotId=`${pos}-${counts[pos]}`,selected=saved[slotId]||"",roleName=POSITION_NAMES[pos]||pos;if(editable)return `<div class="pitch-slot"><div class="slot-top"><span class="slot-badge">${pos}</span><span class="slot-role">${roleName}</span></div><select aria-label="${roleName} oyuncusu" data-lineup-slot data-slot-id="${slotId}" data-position="${pos}"><option value="">Oyuncu seç</option>${players.map(p=>`<option value="${p.id}" ${selected===p.id?"selected":""}>${escapeHtml(p.display_name||p.username||"Oyuncu")}</option>`).join("")}</select></div>`;const player=players.find(p=>p.id===selected),initials=(player?.display_name||player?.username||"?").split(/\s+/).map(x=>x[0]).join("").slice(0,2).toUpperCase();return `<div class="pitch-player"><span class="player-avatar">${escapeHtml(initials||"?")}</span><span class="slot-role">${roleName}</span><b>${escapeHtml(player?.display_name||"Boş")}</b></div>`}).join("")}</div>`).join("");
  if(editable){pitch.querySelectorAll("[data-lineup-slot]").forEach(select=>select.addEventListener("change",syncLineupOptions));syncLineupOptions()}
}function roundRect(ctx,x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}}
function fitCanvasText(ctx,text,maxWidth){let value=String(text||"");while(value.length&&ctx.measureText(value).width>maxWidth)value=value.slice(0,-1);return value===text?value:value.slice(0,Math.max(0,value.length-1))+"…"}
function lineupShareText(formation,players,lineup,squadDate){const saved=Object.fromEntries((lineup||[]).map(x=>[x.slot_id,x.player_id]));const counts={};return [`FC 27 PRO CLUB — KADRO ${formation}`,squadDate?`Kadro günü: ${displayDateTime(squadDate)}`:"Kadro günü belirtilmedi",...FORMATIONS[formation].flatMap(row=>row.map(pos=>{counts[pos]=(counts[pos]||0)+1;const player=players.find(p=>p.id===saved[`${pos}-${counts[pos]}`]);return `${pos}: ${player?.display_name||player?.username||"Boş"}`}))].join("\n")}
async function createLineupPng(formation,players,lineup,squadDate,match=null){
  const canvas=document.createElement("canvas");canvas.width=1080;canvas.height=1350;const ctx=canvas.getContext("2d");
  const bg=ctx.createLinearGradient(0,0,1080,1350);bg.addColorStop(0,"#0b1621");bg.addColorStop(.52,"#152b37");bg.addColorStop(1,"#0d1b27");ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1350);
  ctx.fillStyle="#a7f36b";ctx.font="800 22px Arial";ctx.fillText("FC 27  /  PRO CLUB",64,68);
  const typeNames={league:"LİG",tournament:"TURNUVA",training:"ANTRENMAN"};
  roundRect(ctx,786,42,230,46,18,"#233b45");ctx.fillStyle="#a7f36b";ctx.font="800 17px Arial";ctx.textAlign="center";ctx.fillText(match?(typeNames[match.match_type]||"MAÇ").toUpperCase():"TAKIM KADROSU",901,71);ctx.textAlign="left";
  ctx.fillStyle="#f5f8f6";ctx.font="800 42px Arial";ctx.fillText(fitCanvasText(ctx,match?.opponent||"TAKIM KADROSU",820),64,133);
  ctx.fillStyle="#a8b8bf";ctx.font="600 19px Arial";ctx.fillText(`${displayDateTime(squadDate)}${match?.competition?`   ·   ${match.competition}`:""}`,64,171);
  roundRect(ctx,64,198,952,104,22,"#1b303a","#35515d");ctx.fillStyle="#a7f36b";ctx.font="800 30px Arial";ctx.fillText("İLK 11",90,244);ctx.fillStyle="#a8b8bf";ctx.font="600 17px Arial";ctx.fillText("MAÇ KADROSU",90,273);ctx.fillStyle="#fff";ctx.font="800 36px Arial";ctx.textAlign="right";ctx.fillText(match&&match.goals_for!==null&&match.goals_against!==null?`${match.goals_for}  –  ${match.goals_against}`:formation,985,257);ctx.textAlign="left";
  const px=64,py=328,pw=952,ph=900;roundRect(ctx,px,py,pw,ph,28,"#14523a","#89cf75");
  for(let i=0;i<12;i++){ctx.fillStyle=i%2===0?"#ffffff09":"#001a100a";ctx.fillRect(px,py+i*ph/12,pw,ph/12)}
  ctx.strokeStyle="#e6ffe355";ctx.lineWidth=3;ctx.strokeRect(px+18,py+18,pw-36,ph-36);ctx.beginPath();ctx.moveTo(px+18,py+ph/2);ctx.lineTo(px+pw-18,py+ph/2);ctx.stroke();ctx.beginPath();ctx.arc(540,py+ph/2,98,0,Math.PI*2);ctx.stroke();ctx.strokeRect(294,py+18,492,116);ctx.strokeRect(294,py+ph-134,492,116);ctx.strokeRect(416,py+18,248,56);ctx.strokeRect(416,py+ph-74,248,56);
  const saved=Object.fromEntries((lineup||[]).map(x=>[x.slot_id,x.player_id])),counts={};
  FORMATIONS[formation].forEach((row,rowIndex)=>{const y=py+ph*(0.12+(row.length?rowIndex/(Math.max(1,FORMATIONS[formation].length-1))*0.76:0));const cardW=Math.min(188,(pw-44)/row.length-10),cardH=110,total=row.length*cardW+(row.length-1)*12,startX=px+(pw-total)/2;row.forEach((pos,index)=>{counts[pos]=(counts[pos]||0)+1;const player=players.find(p=>p.id===saved[`${pos}-${counts[pos]}`]),x=startX+index*(cardW+12),cy=y-cardH/2;roundRect(ctx,x,cy,cardW,cardH,18,"#10232bf2","#a7f36b");ctx.beginPath();ctx.arc(x+34,cy+34,21,0,Math.PI*2);ctx.fillStyle="#a7f36b";ctx.fill();ctx.fillStyle="#102019";ctx.font="800 14px Arial";ctx.textAlign="center";ctx.fillText(pos,x+34,cy+39);ctx.textAlign="left";ctx.fillStyle="#c4d1d2";ctx.font="700 12px Arial";ctx.fillText(POSITION_GROUPS[pos]||"",x+63,cy+39);ctx.fillStyle="#fff";ctx.font="800 17px Arial";ctx.fillText(fitCanvasText(ctx,player?.display_name||player?.username||"Boş",cardW-24),x+12,cy+76);ctx.fillStyle=player?"#a7f36b":"#9aabae";ctx.font="600 12px Arial";ctx.fillText(player?(player.shirt_number?`#${player.shirt_number}`:"KADRODA"):"SEÇİLMEDİ",x+12,cy+97)})});
  ctx.fillStyle="#91a7af";ctx.font="600 16px Arial";ctx.textAlign="center";ctx.fillText("FC 27 PRO CLUB  ·  TAKIM KADROSU",540,1294);ctx.textAlign="left";
  return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("Kadro görseli oluşturulamadı.")),"image/png"));
}
function downloadBlob(blob,filename){const link=document.createElement("a"),url=URL.createObjectURL(blob);link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}
async function renderSquad(){
  const content=$("page-content"),manager=["captain","assistant"].includes(currentProfile.role);
  const [rosterRes,settingsRes]=await Promise.all([db.from("profiles").select("id,username,display_name,shirt_number,first_position,second_position,third_position").eq("status","approved").order("display_name"),db.from("team_settings").select("formation,lineup,squad_date").eq("id",true).maybeSingle()]);
  if(rosterRes.error||settingsRes.error){content.innerHTML=`<div class="empty">${escapeHtml((rosterRes.error||settingsRes.error).message)}<br>Supabase’te username_migration.sql dosyasını çalıştır.</div>`;return}
  const players=sortPlayersByPosition(rosterRes.data||[]),saved=settingsRes.data?.lineup||[],formation=settingsRes.data?.formation||"4-3-3",squadDate=settingsRes.data?.squad_date||null;
  content.innerHTML=`<div class="panel squad-panel"><div class="squad-toolbar"><div><p class="eyebrow">TAKTİK PANOSU</p><h3>İlk 11</h3></div>${manager?`<div class="squad-controls"><label class="formation-choice">Formasyon<select id="formation-select">${Object.keys(FORMATIONS).map(f=>`<option value="${f}" ${f===formation?"selected":""}>${f}</option>`).join("")}</select></label><label class="formation-choice">Kadro günü<input id="squad-date" type="datetime-local" value="${localDateTimeInput(squadDate||new Date())}" required></label></div>`:`<div class="squad-view-meta"><span class="formation-pill">${formation}</span><span>${squadDate?displayDateTime(squadDate):"Kadro günü belirlenmedi"}</span></div>`}</div><div class="pitch-shell"><div class="pitch-goal goal-top"></div><div id="formation-pitch" class="pitch"></div><div class="pitch-goal goal-bottom"></div></div><div class="squad-actions"><button id="share-lineup" class="action-btn green">WhatsApp’ta paylaş</button><button id="download-lineup" class="action-btn">PNG indir</button>${manager?'<button id="save-lineup" class="action-btn">Kadroyu kaydet</button>':'<span class="muted small">Kadro düzenlemesini kaptan veya yardımcı kaptan yapabilir.</span>'}</div></div>`;
  drawFormation(formation,players,saved,manager);
  const selectedLineup=()=>manager?lineupFromPitch():saved;
  $("download-lineup").addEventListener("click",async()=>{try{const blob=await createLineupPng(manager?$("formation-select").value:formation,players,selectedLineup(),manager?$("squad-date").value:squadDate);downloadBlob(blob,"fc27-kadro.png");toast("Kadro görseli indirildi.")}catch(err){toast(err.message)}});
  $("share-lineup").addEventListener("click",async()=>{
  const activeFormation=manager?$("formation-select").value:formation,activeDate=manager?$("squad-date").value:squadDate,message=lineupShareText(activeFormation,players,selectedLineup(),activeDate);
  let fileShareAvailable=false,whatsappTab=null;
  try{
    if(navigator.share&&navigator.canShare&&typeof File!=="undefined")fileShareAvailable=navigator.canShare({files:[new File([""],"fc27-kadro.png",{type:"image/png"})]});
    if(!fileShareAvailable){whatsappTab=window.open(`https://wa.me/?text=${encodeURIComponent(message)}`,"_blank");if(whatsappTab)whatsappTab.opener=null}
    const blob=await createLineupPng(activeFormation,players,selectedLineup(),activeDate),file=new File([blob],"fc27-kadro.png",{type:"image/png"});
    if(fileShareAvailable&&navigator.canShare({files:[file]})){await navigator.share({title:"FC 27 takım kadrosu",text:message,files:[file]});return}
    downloadBlob(blob,"fc27-kadro.png");toast("Kadro görseli indirildi; WhatsApp mesajına görseli ekleyebilirsin.");
  }catch(err){if(err.name!=="AbortError")toast(err.message||"Paylaşım açılamadı.")}
});
  if(manager){
    $("formation-select").addEventListener("change",e=>{const next=e.target.value,previous=lineupFromPitch();drawFormation(next,players,previous,true)});
    $("save-lineup").addEventListener("click",async()=>{const lineup=lineupFromPitch(),ids=lineup.map(x=>x.player_id).filter(Boolean);if(!$("squad-date").value){toast("Kadro günü ve saatini seç.");return}if(new Set(ids).size!==ids.length){toast("Aynı oyuncuyu kadroda iki kez seçemezsin.");return}const {error}=await db.from("team_settings").upsert({id:true,formation:$("formation-select").value,lineup,squad_date:new Date($("squad-date").value).toISOString(),updated_by:currentUser.id,updated_at:new Date().toISOString()},{onConflict:"id"});if(error){toast(error.message);return}toast("Kadro ve formasyon kaydedildi.")});
  }
}
async function renderDaySquad(){
 const content=$("page-content"),manager=["captain","assistant"].includes(currentProfile.role);
 const [rosterRes,compRes,matchRes]=await Promise.all([db.from("profiles").select("id,username,display_name,shirt_number,first_position,second_position,third_position").eq("status","approved").order("display_name"),db.from("team_competitions").select("id,event_type,title,starts_at").order("starts_at",{ascending:false}),db.from("matches").select("id,competition_id,opponent,match_type,match_date,competition,formation,lineup,goals_for,goals_against").not("competition_id","is",null).order("match_date",{ascending:false})]);
 const error=rosterRes.error||compRes.error||matchRes.error;if(error){content.innerHTML='<div class="panel"><div class="empty">'+escapeHtml(error.message)+'</div></div>';return}
 const players=sortPlayersByPosition(rosterRes.data||[]),comps=compRes.data||[],matches=matchRes.data||[];
 content.innerHTML='<div class="panel day-squad-panel"><p class="eyebrow">MAÇ GÜNÜ TAKTİĞİ</p><h3>Günün Kadrosu</h3><div class="day-squad-selects"><label>Organizasyon<select id="day-squad-competition"><option value="">Organizasyon seç</option>'+comps.map(c=>'<option value="'+c.id+'">'+escapeHtml(c.title)+'</option>').join("")+'</select></label><label>Maç<select id="day-squad-match" disabled><option value="">Önce organizasyon seç</option></select></label><label>Formasyon<select id="day-squad-formation" disabled>'+Object.keys(FORMATIONS).map(f=>'<option value="'+f+'">'+f+'</option>').join("")+'</select></label></div><div id="day-squad-editor"><div class="empty">Kadro hazırlamak için organizasyon ve maç seç.</div></div></div>';
 const compSelect=$("day-squad-competition"),matchSelect=$("day-squad-match"),formationSelect=$("day-squad-formation"),editor=$("day-squad-editor");
 function drawSelectedMatch(){
  const match=matches.find(m=>String(m.id)===String(matchSelect.value));if(!match){editor.innerHTML='<div class="empty">Bu organizasyonda maç bulunamadı.</div>';formationSelect.disabled=true;return}
  const formation=match.formation||"4-3-3",lineup=match.lineup||[];formationSelect.disabled=!manager;formationSelect.value=formation;
  editor.innerHTML='<div class="squad-toolbar"><div><span class="formation-pill">'+escapeHtml(match.opponent)+'</span><p class="muted small">'+displayDateTime(match.match_date)+'</p></div></div><div class="pitch-shell"><div class="pitch-goal goal-top"></div><div id="formation-pitch" class="pitch"></div><div class="pitch-goal goal-bottom"></div></div><div class="squad-actions"><button id="day-share-lineup" class="action-btn green">WhatsApp\'ta paylaş</button><button id="day-download-lineup" class="action-btn">PNG indir</button>'+(manager?'<button id="day-save-lineup" class="action-btn">Kadroyu maça kaydet</button>':'<span class="muted small">Kadro düzenleme yetkisi kaptan ve yardımcı kaptandadır.</span>')+'</div>';
  drawFormation(formation,players,lineup,manager);const currentLineup=()=>manager?lineupFromPitch():lineup;
  $("day-download-lineup").addEventListener("click",async()=>{try{const blob=await createLineupPng(manager?formationSelect.value:formation,players,currentLineup(),match.match_date,match);downloadBlob(blob,"gunun-kadrosu.png");toast("Kadro afişi indirildi.")}catch(err){toast(err.message)}});
  $("day-share-lineup").addEventListener("click",async()=>{try{const blob=await createLineupPng(manager?formationSelect.value:formation,players,currentLineup(),match.match_date,match);await sharePng(blob,"gunun-kadrosu.png",match.opponent+" kadrosu")}catch(err){toast(err.message)}});
  if(manager){formationSelect.onchange=()=>drawFormation(formationSelect.value,players,currentLineup(),true);$("day-save-lineup").addEventListener("click",async()=>{const selected=lineupFromPitch(),ids=selected.map(x=>x.player_id).filter(Boolean);if(new Set(ids).size!==ids.length){toast("Aynı oyuncuyu iki kez seçemezsin.");return}const {error}=await db.from("matches").update({formation:formationSelect.value,lineup:selected}).eq("id",match.id);if(error){toast(error.message);return}toast("Günün kadrosu maça kaydedildi.")})}
 }
 compSelect.addEventListener("change",()=>{const list=matches.filter(m=>String(m.competition_id)===String(compSelect.value));matchSelect.innerHTML='<option value="">Maç seç</option>'+list.map(m=>'<option value="'+m.id+'">'+escapeHtml(m.opponent)+' · '+displayDateTime(m.match_date)+'</option>').join("");matchSelect.disabled=!list.length;formationSelect.disabled=true;editor.innerHTML=list.length?'<div class="empty">Şimdi maç seç.</div>':'<div class="empty">Bu organizasyonda maç yok.</div>'});
 matchSelect.addEventListener("change",drawSelectedMatch);
}
async function renderMatches(){
  const content=$("page-content"),manager=["captain","assistant"].includes(currentProfile.role),[compsRes,matchesRes]=await Promise.all([db.from("team_competitions").select("id,event_type,title,starts_at,location,note,status").order("starts_at",{ascending:false}),db.from("matches").select("id,competition_id,opponent,match_type,match_date,competition,location,home_away,goals_for,goals_against,formation,lineup").order("match_date",{ascending:false})]);
  const error=compsRes.error||matchesRes.error;if(error){content.innerHTML=`<div class="empty">${escapeHtml(error.message)}<br>Güncel username_migration.sql dosyasını Supabase’te çalıştır.</div>`;return}
  const typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"},matches=matchesRes.data||[],counts=new Map(),records=new Map();matches.forEach(m=>{counts.set(m.competition_id,(counts.get(m.competition_id)||0)+1);if(m.goals_for!==null&&m.goals_against!==null){const r=records.get(m.competition_id)||{w:0,d:0,l:0};if(Number(m.goals_for)>Number(m.goals_against))r.w++;else if(Number(m.goals_for)===Number(m.goals_against))r.d++;else r.l++;records.set(m.competition_id,r)}});
  content.innerHTML=`${manager?`<div class="panel create-season-panel"><p class="eyebrow">YENİ ORGANİZASYON</p><h3>Lig / turnuva / antrenman oluştur</h3><form id="competition-form" class="match-form"><label>Tür<select id="competition-type"><option value="league">Lig</option><option value="tournament">Turnuva</option><option value="training">Antrenman</option></select></label><label>Ad<input id="competition-title" required maxlength="100" placeholder="Örn. Yaz Kupası"/></label><label>Başlangıç tarihi ve saati<input id="competition-date" type="datetime-local" required/></label><label>Yer<input id="competition-location" maxlength="100" placeholder="İsteğe bağlı"/></label><label>Not<input id="competition-note" maxlength="250" placeholder="Sezon / grup bilgisi"/></label><button class="action-btn green">Organizasyonu oluştur</button></form></div>`:""}<div class="panel"><div class="row-between"><h3>Organizasyonlar</h3><span class="muted small">${compsRes.data.length}</span></div>${compsRes.data.length?`<div class="competition-list">${compsRes.data.map(c=>`<article class="competition-list-row"><button class="competition-row-open" data-open-competition="${c.id}"><span class="competition-row-kind event-type event-${typeNames[c.event_type]?.toLowerCase()||"lig"}">${typeNames[c.event_type]||"Etkinlik"}</span><span class="competition-row-main"><strong>${escapeHtml(c.title)}</strong><small>${displayDateTime(c.starts_at)}${c.location?` · ${escapeHtml(c.location)}`:""}</small></span><span class="competition-row-side"><b>${counts.get(c.id)||0} maç · W ${records.get(c.id)?.w||0} / D ${records.get(c.id)?.d||0} / L ${records.get(c.id)?.l||0}</b><em class="${c.status==="completed"?"is-completed":"is-active"}">${c.status==="completed"?"Tamamlandı":"Devam ediyor"}</em></span><span class="competition-row-arrow">›</span></button>${manager?`<button class="delete-btn" title="Organizasyonu ve içindeki maçları sil" data-delete-competition="${c.id}">Sil</button>`:""}</article>`).join("")}</div>`:'<div class="empty">Henüz lig, turnuva veya antrenman kaydı yok.</div>'}</div>${matches.some(m=>!m.competition_id)?`<div class="panel"><h3>Organizasyona bağlı olmayan eski maçlar</h3><div class="competition-list">${matches.filter(m=>!m.competition_id).map(m=>`<article class="competition-card legacy-match-card"><button class="competition-open" data-stats-match="${m.id}"><span class="event-type">Eski maç</span><strong>${escapeHtml(m.opponent)}</strong><span class="competition-meta">${displayDateTime(m.match_date)} · ${m.goals_for===null?"Skor yok":`${m.goals_for}–${m.goals_against}`}</span></button>${manager?`<button class="delete-btn" data-delete-match="${m.id}">Sil</button>`:""}</article>`).join("")}</div></div>`:""}<div id="competition-detail"></div><div id="match-stats-panel"></div>`;
  if(manager){$("competition-form").addEventListener("submit",async e=>{e.preventDefault();const {error}=await db.from("team_competitions").insert({event_type:$("competition-type").value,title:$("competition-title").value.trim(),starts_at:new Date($("competition-date").value).toISOString(),location:$("competition-location").value.trim()||null,note:$("competition-note").value.trim()||null,created_by:currentUser.id});if(error){toast(error.message);return}toast("Organizasyon oluşturuldu. İçinden maç ekleyebilirsin.");await renderMatches()})}
  content.querySelectorAll("[data-open-competition]").forEach(b=>b.addEventListener("click",()=>renderCompetition(b.dataset.openCompetition)));
  content.querySelectorAll("[data-stats-match]").forEach(b=>b.addEventListener("click",()=>renderMatchStats(b.dataset.statsMatch)));
  if(manager)content.querySelectorAll("[data-delete-competition]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Bu organizasyon ve içindeki tüm maçlar, kadrolar ve istatistikler silinsin mi?"))return;const {error}=await db.from("team_competitions").delete().eq("id",b.dataset.deleteCompetition);if(error){toast(error.message);return}toast("Organizasyon ve içeriği silindi.");await renderMatches()}));
  if(manager)content.querySelectorAll("[data-delete-match]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Bu maçı, kadrosunu ve istatistiklerini silmek istiyor musun?"))return;const {error}=await db.from("matches").delete().eq("id",b.dataset.deleteMatch);if(error){toast(error.message);return}toast("Maç silindi.");await renderMatches()}));
}
async function renderCompetition(competitionId){
  const panel=$("competition-detail");panel.innerHTML='<div class="panel"><div class="empty">Organizasyon yükleniyor…</div></div>';
  const manager=["captain","assistant"].includes(currentProfile.role),[compRes,matchesRes,statsRes]=await Promise.all([db.from("team_competitions").select("id,event_type,title,starts_at,location,note,status,ended_at,mvp_player_id").eq("id",competitionId).single(),db.from("matches").select("id,competition_id,opponent,match_type,match_date,competition,location,home_away,goals_for,goals_against,formation,lineup").eq("competition_id",competitionId).order("match_date"),db.from("player_stats").select("player_id,rating,goals,assists,played,match_id")]);
  const error=compRes.error||matchesRes.error||statsRes.error;if(error){panel.innerHTML=`<div class="panel"><div class="empty">${escapeHtml(error.message)}</div></div>`;return}
  const c=compRes.data,typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"},matches=matchesRes.data||[],rosterRes=await db.from("profiles").select("id,display_name,username").eq("status","approved"),roster=rosterRes.data||[];
  const allMatchStats=(statsRes.data||[]).filter(x=>x.played!==false&&matches.some(m=>String(m.id)===String(x.match_id)));const statRows=allMatchStats.filter(x=>x.rating!==null);
  const byPlayer=new Map();statRows.forEach(x=>{const v=byPlayer.get(x.player_id)||{sum:0,count:0};v.sum+=Number(x.rating);v.count++;byPlayer.set(x.player_id,v)});
  const ranking=[...byPlayer.entries()].map(([id,v])=>({id,avg:v.sum/v.count,count:v.count})).sort((a,b)=>b.avg-a.avg||b.count-a.count);
  const computedMvp=ranking[0]||null,mvpId=c.mvp_player_id||computedMvp?.id||null,mvpRank=(c.mvp_player_id?ranking.find(r=>r.id===c.mvp_player_id):null)||computedMvp,mvp=roster.find(p=>p.id===mvpId)||roster.find(p=>p.id===computedMvp?.id)||null,closed=c.status==="completed";
  const perMatchMvp=new Map();
  statRows.forEach(st=>{
    const old=perMatchMvp.get(String(st.match_id));
    if(!old||Number(st.rating)>Number(old.rating))perMatchMvp.set(String(st.match_id),st);
  });
  const playerName=id=>{const p=roster.find(x=>x.id===id);return p?(p.display_name||p.username||"Oyuncu"):"Oyuncu"};
  const renderMatchHighlights=m=>{const rows=allMatchStats.filter(st=>String(st.match_id)===String(m.id));const scorers=rows.filter(st=>Number(st.goals||0)>0).sort((a,b)=>Number(b.goals||0)-Number(a.goals||0));const best=perMatchMvp.get(String(m.id));return '<div class="match-highlights"><div class="match-scorers"><b>⚽ GOL ATANLAR</b><span>'+(scorers.length?scorers.map(st=>escapeHtml(playerName(st.player_id))+' <strong>'+Number(st.goals)+'G</strong>').join(' · '):'Gol kaydı yok')+'</span></div><div class="match-best"><b>🏅 MAÇIN MVP’Sİ</b><span>'+(best?escapeHtml(playerName(best.player_id))+' <strong>★ '+Number(best.rating).toFixed(1)+'</strong>':'Rating girilmedi')+'</span></div></div>'};
  panel.innerHTML=`<section class="competition-detail panel"><div class="competition-detail-head"><button class="action-btn" id="back-competitions">← Organizasyonlar</button><span class="event-type event-${typeNames[c.event_type]?.toLowerCase()||"lig"}">${typeNames[c.event_type]}</span><h3>${escapeHtml(c.title)}</h3><p>${displayDateTime(c.starts_at)}${c.location?` · ${escapeHtml(c.location)}`:""}${c.note?` · ${escapeHtml(c.note)}`:""}</p>${closed?`<span class="event-type">TAMAMLANDI</span>`:""}${mvp?`<div class="competition-mvp"><span>🏆 ORGANİZASYON MVP</span><strong>${escapeHtml(mvp.display_name||mvp.username||"Oyuncu")}</strong><small>Rating ortalaması ${computedMvp?computedMvp.avg.toFixed(2):"—"} · ${computedMvp?.count||0} maç</small></div>`:""}${manager?`${!closed?`<button class="action-btn green" id="finish-current-competition">Organizasyonu Bitir</button>`:`<button class="action-btn" id="reopen-current-competition">Organizasyonu Yeniden Aç</button>`}<button class="delete-btn" id="delete-current-competition">Organizasyonu ve tüm maçları sil</button>`:""}</div><div class="row-between"><h4>Maçlar</h4><span class="muted small">${matches.length} maç</span></div>${matches.length?`<div class="match-card-list">${matches.map(m=>`<article class="match-card"><div class="match-card-top"><span class="event-type event-${typeNames[m.match_type]?.toLowerCase()||"lig"}">${typeNames[m.match_type]||typeNames[c.event_type]}</span><span class="match-date-label">${displayDateTime(m.match_date)}</span><button type="button" class="action-btn green match-lineup-toggle" data-report-match="${m.id}">Kadroyu Gör</button><button type="button" class="action-btn match-poster-button" data-match-poster="${m.id}">Maç Afişi</button></div><div class="match-card-main"><div><h4>${escapeHtml(m.opponent)}</h4><p>${escapeHtml(m.competition||"")}${m.competition?" · ":""}${escapeHtml(m.location||"")}${m.location?" · ":""}${m.home_away==="away"?"Deplasman":"İç saha"} · ${m.formation||"4-3-3"}</p></div><div class="match-score">${m.goals_for===null||m.goals_against===null?"VS":`${m.goals_for} – ${m.goals_against}`}</div></div>${manager?`<form class="score-form match-score-edit" data-score-form data-match-id="${m.id}"><input aria-label="Bizim gol" type="number" min="0" value="${m.goals_for??""}" placeholder="Biz"/><span>–</span><input aria-label="Rakip gol" type="number" min="0" value="${m.goals_against??""}" placeholder="Rakip"/><button class="action-btn">Skoru kaydet</button></form>`:""}${renderMatchHighlights(m)}<div class="match-card-actions">${manager?`<button class="delete-btn" data-delete-child-match="${m.id}">Maçı sil</button>`:""}</div></article>`).join("")}</div>`:' <div class="empty">Bu organizasyonda henüz maç bulunmuyor.</div>'}${closed?`<div class="match-lineup-tools"><button class="action-btn green" id="competition-result-poster">Organizasyon sonuç afişi</button></div>`:""}<div id="match-stats-panel"></div></section>`;
  $("back-competitions").addEventListener("click",renderMatches);
  if(closed&&$("competition-result-poster"))$("competition-result-poster").addEventListener("click",async()=>{try{const blob=await createCompetitionPosterPng(c,matches,roster,allMatchStats,mvp,computedMvp);await sharePng(blob,`fc27-${c.title.replace(/[^a-z0-9]+/gi,"-")}-sonuc.png`,c.title+" organizasyon sonuçları")}catch(err){toast(err.message)}});
  if(manager&&$("finish-current-competition"))$("finish-current-competition").addEventListener("click",async()=>{
    if(!matches.length){toast("Organizasyonu bitirmek için en az bir maç eklemelisin.");return}
    if(matches.some(m=>m.goals_for===null||m.goals_against===null)){toast("Önce tüm maçların skorlarını tamamla.");return}
    if(!computedMvp){toast("MVP belirlemek için maçlara rating girilmesi gerekiyor.");return}
    if(!confirm(`Organizasyon tamamlanacak. MVP: ${mvp?.display_name||mvp?.username||"Oyuncu"} (ortalama ${computedMvp.avg.toFixed(2)}). Onaylıyor musun?`))return;
    const {error}=await db.from("team_competitions").update({status:"completed",ended_at:new Date().toISOString(),mvp_player_id:computedMvp.id}).eq("id",competitionId);
    if(error){toast(error.message);return}toast("Organizasyon tamamlandı, MVP belirlendi.");await renderCompetition(competitionId)
  });
  if(manager&&$("reopen-current-competition"))$("reopen-current-competition").addEventListener("click",async()=>{if(!confirm("Organizasyon yeniden açılsın mı?"))return;const {error}=await db.from("team_competitions").update({status:"active",ended_at:null,mvp_player_id:null}).eq("id",competitionId);if(error){toast(error.message);return}toast("Organizasyon yeniden açıldı.");await renderCompetition(competitionId)});
  if(manager){$("delete-current-competition").addEventListener("click",async()=>{if(!confirm("Bu organizasyon ve içindeki tüm maçlar, kadrolar ve istatistikler silinsin mi?"))return;const {error}=await db.from("team_competitions").delete().eq("id",competitionId);if(error){toast(error.message);return}toast("Organizasyon silindi.");await renderMatches()});}
  panel.querySelectorAll("[data-match-poster]").forEach(b=>b.addEventListener("click",async()=>{const m=matches.find(x=>String(x.id)===String(b.dataset.matchPoster));if(!m){toast("Maç bulunamadı.");return}try{const matchStats=allMatchStats.filter(st=>String(st.match_id)===String(m.id));const blob=await createResultPosterPng(m,roster,matchStats);await sharePng(blob,`fc27-${String(m.opponent||"mac").replace(/[^a-z0-9]+/gi,"-")}-sonuc.png`,(m.opponent||"Maç")+" maç sonucu")}catch(err){toast(err.message)}}));
  panel.querySelectorAll("[data-report-match]").forEach(b=>b.addEventListener("click",async()=>{const card=b.closest(".match-card"),statsPanel=$("match-stats-panel");if(statsPanel.parentElement===card&&statsPanel.dataset.matchId===b.dataset.reportMatch){panel.querySelector(".competition-detail").append(statsPanel);statsPanel.innerHTML="";statsPanel.dataset.matchId="";b.textContent="Kadroyu Gör";return}panel.querySelectorAll("[data-report-match]").forEach(x=>x.textContent="Kadroyu Gör");card.append(statsPanel);statsPanel.dataset.matchId=b.dataset.reportMatch;b.textContent="Kadroyu Gizle";await renderMatchStats(b.dataset.reportMatch)}));
  if(manager){panel.querySelectorAll("[data-score-form]").forEach(form=>form.addEventListener("submit",async e=>{e.preventDefault();const [gf,ga]=Array.from(form.querySelectorAll("input"),i=>i.value);if((gf==="")!==(ga==="")){toast("Skoru gireceksen iki gol alanını da doldur.");return}const {error}=await db.from("matches").update({goals_for:gf===""?null:Number(gf),goals_against:ga===""?null:Number(ga)}).eq("id",form.dataset.matchId);if(error){toast(error.message);return}await renderCompetition(competitionId)}));panel.querySelectorAll("[data-delete-child-match]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Bu maçı, kadrosunu ve istatistiklerini silmek istiyor musun?"))return;const {error}=await db.from("matches").delete().eq("id",b.dataset.deleteChildMatch);if(error){toast(error.message);return}toast("Maç silindi.");await renderCompetition(competitionId)}))}
}
async function renderMatchStats(matchId){
  const panel=$("match-stats-panel");panel.innerHTML='<div class="panel"><div class="empty">İstatistikler yükleniyor…</div></div>';
  const manager=["captain","assistant"].includes(currentProfile.role),[matchRes,rosterRes,statsRes]=await Promise.all([db.from("matches").select("id,opponent,match_type,match_date,competition,goals_for,goals_against,formation,lineup").eq("id",matchId).single(),db.from("profiles").select("id,display_name,username,position,first_position,second_position,third_position,shirt_number").eq("status","approved"),db.from("player_stats").select("player_id,goals,assists,rating,played").eq("match_id",matchId)]);
  const error=matchRes.error||rosterRes.error||statsRes.error;if(error){panel.innerHTML=`<div class="panel"><div class="empty">${escapeHtml(error.message)}</div></div>`;return}
  const roster=sortPlayersByPosition(rosterRes.data||[]),match=matchRes.data,stats=Object.fromEntries((statsRes.data||[]).map(s=>[s.player_id,s])),typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"},formation=match.formation||"4-3-3",lineup=match.lineup||[];
  const lineupSlots=Object.fromEntries(lineup.map(x=>[x.slot_id,x.player_id])),selectedPlayers=new Set(Object.values(lineupSlots).filter(Boolean));
  const lineupNames=Object.entries(lineupSlots).map(([slot,id])=>({slot,player:rosterRes.data.find(p=>p.id===id)})).filter(x=>x.player);
  panel.innerHTML=`<div class="panel match-stats-panel"><div class="match-report-header"><div><p class="eyebrow">${typeNames[match.match_type]||"MAÇ"} RAPORU · ${displayDateTime(match.match_date)}</p><h3>${escapeHtml(match.opponent)}</h3><p class="muted">${escapeHtml(match.competition||"Kadro, sonuç ve oyuncu performansı")}</p></div><div class="match-score large">${match.goals_for===null||match.goals_against===null?"VS":`${match.goals_for} – ${match.goals_against}`}</div></div>${manager?`<div class="match-lineup-tools"><label>Formasyon<select id="match-formation">${Object.keys(FORMATIONS).map(f=>`<option value="${f}" ${f===formation?"selected":""}>${f}</option>`).join("")}</select></label><button id="save-match-lineup" class="action-btn green">Maç kadrosunu kaydet</button><button id="download-match-lineup" class="action-btn">Görsel indir</button><button id="share-match-lineup" class="action-btn">Paylaş</button><button id="match-poster" class="action-btn green">Skor afişi</button></div>`:`<div class="match-lineup-tools"><span class="formation-pill">${formation}</span><button id="download-match-lineup" class="action-btn">Görsel indir</button><button id="share-match-lineup" class="action-btn">Paylaş</button><button id="match-poster" class="action-btn green">Skor afişi</button></div>`}<div class="pitch-shell"><div id="match-formation-pitch" class="fm-pitch"></div></div><div class="lineup-summary">${lineupNames.length?lineupNames.map(x=>`<span><b>${escapeHtml(x.slot.split("-")[0])}</b> ${escapeHtml(x.player.display_name||x.player.username)}</span>`).join(""):'<span class="muted">Bu maç için henüz kadro kaydedilmedi.</span>'}</div><div class="row-between match-stats-heading"><h3>Oyuncu performansı</h3><span class="muted small">Sadece kadrodaki oyuncular · Rating 0–10</span></div><div class="table-wrap"><table><thead><tr><th>OYUNCU</th><th>GOL</th><th>ASİST</th><th>RATING</th></tr></thead><tbody>${roster.filter(p=>selectedPlayers.has(p.id)).map(p=>{const st=stats[p.id];return `<tr data-stat-player="${p.id}"><td>${escapeHtml(p.display_name||p.username||"Oyuncu")}</td><td>${manager?`<input data-stat-field="goals" type="number" min="0" value="${st?.goals??0}"/>`:st?.goals??0}</td><td>${manager?`<input data-stat-field="assists" type="number" min="0" value="${st?.assists??0}"/>`:st?.assists??0}</td><td>${manager?`<input data-stat-field="rating" type="number" min="0" max="10" step="0.1" value="${st?.rating??""}" placeholder="—"/>`:st?.rating??"—"}</td></tr>`}).join("")||`<tr><td colspan="4" class="muted">Önce maç kadrosunu seçip kaydedin; seçilen oyuncular burada listelenir.</td></tr>`}</tbody></table></div>${manager&&selectedPlayers.size?`<div class="stats-save-bar"><button id="save-all-stats" class="action-btn green">Tüm istatistikleri kaydet</button></div>`:""}</div>`;
  drawMatchFormation("match-formation-pitch",formation,roster,lineup,manager);
  if(manager){$("match-formation").addEventListener("change",e=>drawMatchFormation("match-formation-pitch",e.target.value,roster,lineupFromPitch("match-formation-pitch"),true));$("save-match-lineup").addEventListener("click",async()=>{const nextLineup=lineupFromPitch("match-formation-pitch"),ids=nextLineup.map(x=>x.player_id).filter(Boolean);if(new Set(ids).size!==ids.length){toast("Aynı oyuncu bu maç kadrosunda iki kez seçilemez.");return}const {error}=await db.from("matches").update({formation:$("match-formation").value,lineup:nextLineup}).eq("id",matchId);if(error){toast(error.message);return}toast("Maç kadrosu kaydedildi.");await renderMatchStats(matchId)});}
  const getMatchPng=()=>createLineupPng(manager?$("match-formation").value:formation,roster,manager?lineupFromPitch("match-formation-pitch"):lineup,match.match_date,match),filename=`fc27-${match.match_type}-kadro.png`;
  $("download-match-lineup").addEventListener("click",async()=>{try{downloadBlob(await getMatchPng(),filename);toast("Maç kadrosu görseli indirildi.")}catch(err){toast(err.message)}});
  $("match-poster").addEventListener("click",async()=>{if(match.goals_for===null||match.goals_against===null){toast("Önce maç skorunu gir.");return}try{await sharePng(await createResultPosterPng(match,rosterRes.data,statsRes.data),`fc27-skor-${match.id}.png`,`${match.opponent} maç sonucu`)}catch(err){toast(err.message)}});
  $("share-match-lineup").addEventListener("click",async()=>{try{const blob=await getMatchPng(),file=new File([blob],filename,{type:"image/png"}),message=`${typeNames[match.match_type]} · ${match.opponent} · ${displayDateTime(match.match_date)}`;if(navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({title:"Maç kadrosu",text:message,files:[file]});return}downloadBlob(blob,filename);window.open(`https://wa.me/?text=${encodeURIComponent(message)}`,"_blank","noopener");toast("Görsel indirildi; WhatsApp mesajına ekleyebilirsin.")}catch(err){if(err.name!=="AbortError")toast(err.message)}});
  if(manager&&$("save-all-stats"))$("save-all-stats").addEventListener("click",async()=>{
    const rows=Array.from(panel.querySelectorAll("[data-stat-player]")),payload=[];
    for(const row of rows){
      const val=f=>row.querySelector(`[data-stat-field="${f}"]`).value,goals=Number(val("goals")||0),assists=Number(val("assists")||0),ratingText=val("rating"),rating=ratingText===""?null:Number(ratingText);
      if(goals<0||assists<0||!Number.isInteger(goals)||!Number.isInteger(assists)){toast("Gol ve asist 0 veya daha büyük tam sayı olmalı.");return}
      if(rating!==null&&(rating<0||rating>10)){toast("Rating 0 ile 10 arasında olmalı.");return}
      payload.push({match_id:Number(matchId),player_id:row.dataset.statPlayer,played:true,goals,assists,rating});
    }
    const btn=$("save-all-stats");btn.disabled=true;
    const {error}=await db.from("player_stats").upsert(payload,{onConflict:"match_id,player_id"});
    if(error){btn.disabled=false;toast(error.message);return}
    const stale=(statsRes.data||[]).map(x=>x.player_id).filter(id=>!selectedPlayers.has(id));
    if(stale.length){const {error:delError}=await db.from("player_stats").delete().eq("match_id",matchId).in("player_id",stale);if(delError){btn.disabled=false;toast(delError.message);return}}
    btn.disabled=false;toast("Tüm oyuncu istatistikleri kaydedildi.");
  });
}
let calMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1),calDay=null;
function dayKey(d){const x=new Date(d);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}-${String(x.getDate()).padStart(2,"0")}`}
function calendarGridHtml(entries){
  const y=calMonth.getFullYear(),m=calMonth.getMonth(),offset=(new Date(y,m,1).getDay()+6)%7,days=new Date(y,m+1,0).getDate(),todayKey=dayKey(new Date()),byDay={};
  entries.forEach(e=>{(byDay[dayKey(e.date)]=byDay[dayKey(e.date)]||[]).push(e.type)});
  const cells=[];for(let i=0;i<offset;i++)cells.push('<span class="cal-cell blank"></span>');
  for(let d=1;d<=days;d++){const k=`${y}-${String(m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`,types=[...new Set(byDay[k]||[])];cells.push(`<button type="button" class="cal-cell ${k===todayKey?"today":""} ${k===calDay?"selected":""}" data-cal-day="${k}"><b>${d}</b><span class="cal-dots">${types.map(t=>`<i class="cal-dot dot-${t==="İzin"?"leave":t.toLowerCase()}"></i>`).join("")}</span></button>`)}
  return `<div class="panel cal-panel"><div class="row-between cal-head"><button type="button" class="action-btn" data-cal-nav="-1">‹</button><h3>${escapeHtml(calMonth.toLocaleDateString("tr-TR",{month:"long",year:"numeric"}))}</h3><button type="button" class="action-btn" data-cal-nav="1">›</button></div><div class="cal-grid">${["Pzt","Sal","Çar","Per","Cum","Cmt","Paz"].map(n=>`<span class="cal-dow">${n}</span>`).join("")}${cells.join("")}</div><div class="cal-legend"><span><i class="cal-dot dot-maç"></i>Maç</span><span><i class="cal-dot dot-lig"></i>Lig</span><span><i class="cal-dot dot-turnuva"></i>Turnuva</span><span><i class="cal-dot dot-antrenman"></i>Antrenman</span><span><i class="cal-dot dot-leave"></i>İzin</span></div>${calDay?`<div class="cal-filter">Seçili gün: <b>${new Date(calDay+"T12:00").toLocaleDateString("tr-TR",{day:"numeric",month:"long",year:"numeric"})}</b> <button type="button" class="action-btn" data-cal-clear>Tümünü göster</button></div>`:""}</div>`;
}
async function renderCalendar(){
  const content=$("page-content"),manager=["captain","assistant"].includes(currentProfile.role);
  const [eventsRes,matchesRes,playersRes,compsRes]=await Promise.all([db.from("team_events").select("id,event_type,title,player_id,starts_at,ends_at,location,note").order("starts_at",{ascending:true}),db.from("matches").select("id,opponent,match_type,match_date,competition,location,home_away,goals_for,goals_against").order("match_date",{ascending:true}),db.from("profiles").select("id,display_name,username").eq("status","approved").order("display_name"),db.from("team_competitions").select("id,event_type,title,starts_at,location,note").order("starts_at",{ascending:true})]);
  const error=eventsRes.error||matchesRes.error||playersRes.error||compsRes.error;if(error){content.innerHTML=`<div class="empty">${escapeHtml(error.message)}<br>Supabase’te güncel username_migration.sql dosyasını çalıştır.</div>`;return}
  const typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"},players=playersRes.data||[],entries=[...(eventsRes.data||[]).map(e=>({id:`event-${e.id}`,date:e.starts_at,ends:e.ends_at,type:EVENT_TYPES[e.event_type]||"Etkinlik",title:e.title,player:players.find(p=>p.id===e.player_id),location:e.location,note:e.note})),...(compsRes.data||[]).map(c=>({id:`competition-${c.id}`,date:c.starts_at,type:typeNames[c.event_type],title:c.title,location:c.location,note:c.note})),...(matchesRes.data||[]).map(m=>({id:`match-${m.id}`,date:m.match_date,type:typeNames[m.match_type]||"Maç",title:m.opponent,location:m.location,note:m.competition,score:m.goals_for===null||m.goals_against===null?"":"Skor: "+m.goals_for+" - "+m.goals_against}))].sort((a,b)=>new Date(a.date)-new Date(b.date));
  content.innerHTML=`${manager?`<div class="panel"><h3>Takvim kaydı ekle</h3><form id="event-form" class="match-form"><label>Kayıt türü<select id="event-type">${Object.entries(EVENT_TYPES).map(([v,n])=>`<option value="${v}">${n}</option>`).join("")}</select></label><label>Başlık<input id="event-title" required maxlength="100" placeholder="Örn. Yaz Kupası / haftalık antrenman"/></label><label id="event-player-wrap" class="hidden">İzinli oyuncu<select id="event-player">${players.map(p=>`<option value="${p.id}">${escapeHtml(p.display_name||p.username||"Oyuncu")}</option>`).join("")}</select></label><label>Başlangıç<input id="event-start" type="datetime-local" required/></label><label>Bitiş (isteğe bağlı)<input id="event-end" type="datetime-local"/></label><label>Yer<input id="event-location" maxlength="100" placeholder="Saha / salon"/></label><label class="event-note-label">Not<input id="event-note" maxlength="300" placeholder="Ek bilgi"/></label><button class="action-btn green">Takvime ekle</button></form><p class="muted small">Lig, turnuva ve antrenman kayıtları organizasyon olarak açılır; içlerine maçları Maçlar & Kadrolar bölümünden eklersin.</p></div>`:''}${calendarGridHtml(entries)}<div class="panel"><div class="row-between"><h3>Takım takvimi</h3><span class="muted small">${entries.length} kayıt</span></div>${entries.some(e=>!calDay||dayKey(e.date)===calDay)?`<div class="calendar-list">${entries.filter(e=>!calDay||dayKey(e.date)===calDay).map(e=>`<article class="calendar-event"><div class="calendar-event-date">${displayDateTime(e.date)}${e.ends?`<span>Bitiş ${displayDateTime(e.ends)}</span>`:""}</div><span class="event-type event-${e.type===`İzin`?`leave`:e.type.toLowerCase()}">${escapeHtml(e.type)}</span><div class="calendar-event-main"><strong>${escapeHtml(e.title)}</strong><span>${e.player?`İzinli: ${escapeHtml(e.player.display_name||e.player.username)}`:""}${e.location?` · ${escapeHtml(e.location)}`:""}${e.note?` · ${escapeHtml(e.note)}`:""}${e.score?` · ${e.score}`:""}</span></div>${manager?`<button class="delete-btn" data-delete-calendar-event="${e.id}">Sil</button>`:""}</article>`).join("")}</div>`:'<div class="empty">Bu seçimde takvim kaydı yok.</div>'}</div>`;
  if(manager){const type=$("event-type"),playerWrap=$("event-player-wrap"),playerSelect=$("event-player");const toggleLeave=()=>{const leave=type.value==="leave";playerWrap.classList.toggle("hidden",!leave);playerSelect.required=leave};type.addEventListener("change",toggleLeave);toggleLeave();$("event-form").addEventListener("submit",async e=>{e.preventDefault();const start=$("event-start").value,end=$("event-end").value;if(end&&new Date(end)<new Date(start)){toast("Bitiş zamanı başlangıçtan önce olamaz.");return}const title=$("event-title").value.trim(),location=$("event-location").value.trim()||null,note=$("event-note").value.trim()||null;let result;if(type.value==="leave"){result=await db.from("team_events").insert({event_type:"leave",title,player_id:playerSelect.value,starts_at:new Date(start).toISOString(),ends_at:end?new Date(end).toISOString():null,location,note,created_by:currentUser.id})}else{result=await db.from("team_competitions").insert({event_type:type.value,title,starts_at:new Date(start).toISOString(),location,note,created_by:currentUser.id})}if(result.error){toast(result.error.message);return}toast(type.value==="leave"?"İzin takvime eklendi.":"Organizasyon takvime eklendi; içine maçları ekleyebilirsin.");await renderCalendar()})}
  content.querySelectorAll("[data-cal-nav]").forEach(b=>b.addEventListener("click",()=>{calMonth=new Date(calMonth.getFullYear(),calMonth.getMonth()+Number(b.dataset.calNav),1);calDay=null;renderCalendar()}));
  content.querySelectorAll("[data-cal-day]").forEach(b=>b.addEventListener("click",()=>{calDay=calDay===b.dataset.calDay?null:b.dataset.calDay;renderCalendar()}));
  content.querySelectorAll("[data-cal-clear]").forEach(b=>b.addEventListener("click",()=>{calDay=null;renderCalendar()}));
  if(manager)content.querySelectorAll("[data-delete-calendar-event]").forEach(button=>button.addEventListener("click",async()=>{
    const [kind,rawId]=button.dataset.deleteCalendarEvent.split(/-(.+)/),map={event:["team_events","Bu takvim kaydını silmek istiyor musun?"],competition:["team_competitions","Bu organizasyon ve içindeki tüm maçlar, kadrolar ve istatistikler silinsin mi?"],match:["matches","Bu maçı, kadrosunu ve istatistiklerini silmek istiyor musun?"]},[table,question]=map[kind]||[];
    if(!table||!confirm(question))return;
    const {error}=await db.from(table).delete().eq("id",rawId);if(error){toast(error.message);return}
    toast("Kayıt silindi.");await renderCalendar();
  }));
}
async function renderStats(){
  const content=$("page-content"),[playersRes,statsRes]=await Promise.all([db.from("profiles").select("id,display_name,username").eq("status","approved").order("display_name"),db.from("player_stats").select("player_id,match_id,goals,assists,rating,played")]);
  const error=playersRes.error||statsRes.error;if(error){content.innerHTML=`<div class="empty">${escapeHtml(error.message)}</div>`;return}
  const totals=new Map();for(const row of statsRes.data||[]){if(row.played===false)continue;const t=totals.get(row.player_id)||{goals:0,assists:0,matches:new Set(),ratings:[]};t.goals+=row.goals||0;t.assists+=row.assists||0;if(row.match_id!==null)t.matches.add(row.match_id);if(row.rating!==null)t.ratings.push(Number(row.rating));totals.set(row.player_id,t)}
  content.innerHTML=`<div class="panel"><div class="row-between"><h3>Oyuncu istatistikleri</h3><span class="muted small">Rating ortalaması · 0–10</span></div><div class="table-wrap"><table><thead><tr><th>OYUNCU</th><th>MAÇ</th><th>GOL</th><th>ASİST</th><th>ORT. RATING</th></tr></thead><tbody>${playersRes.data.map(p=>{const t=totals.get(p.id)||{goals:0,assists:0,matches:new Set(),ratings:[]},avg=t.ratings.length?(t.ratings.reduce((a,b)=>a+b,0)/t.ratings.length).toFixed(1):"—";return `<tr><td>${escapeHtml(p.display_name||p.username||"Oyuncu")}</td><td>${t.matches.size}</td><td>${t.goals}</td><td>${t.assists}</td><td>${avg}</td></tr>`}).join("")}</tbody></table></div></div>`;
}function normalizeUsername(value){return value.toLocaleLowerCase("tr-TR").replace(/[ıİ]/g,"i").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9_]/g,"")}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function refreshPendingCount(){
  if(!["captain","assistant"].includes(currentProfile?.role))return;
  const {count}=await db.from("profiles").select("id",{count:"exact",head:true}).eq("status","pending");
  $("pending-count").textContent=count??0;const mb=$("pending-count-m");if(mb){mb.textContent=count??0;mb.classList.toggle("zero",!count)}
}
async function renderApprovals(){
  const content=$("page-content");
  const {data,error}=await db.from("profiles").select("id,display_name,created_at").eq("status","pending").order("created_at");
  if(error){content.innerHTML=`<div class="empty">${error.message}</div>`;return}
  content.innerHTML=`<div class="panel"><h3>Onay bekleyen üyeler</h3>${data.length?`<div class="table-wrap"><table><thead><tr><th>OYUNCU</th><th>KAYIT TARİHİ</th><th>İŞLEM</th></tr></thead><tbody>${data.map(p=>`<tr><td>${escapeHtml(p.display_name||"Oyuncu")}</td><td>${new Date(p.created_at).toLocaleDateString("tr-TR")}</td><td><button class="action-btn green" data-approve="${p.id}">Onayla</button> <button class="action-btn" data-reject="${p.id}">Reddet</button></td></tr>`).join("")}</tbody></table></div>`:`<div class="empty">Bekleyen üyelik başvurusu yok.</div>`}</div>`;
  content.querySelectorAll("[data-approve]").forEach(b=>b.addEventListener("click",()=>setApproval(b.dataset.approve,"approved")));
  content.querySelectorAll("[data-reject]").forEach(b=>b.addEventListener("click",()=>setApproval(b.dataset.reject,"rejected")));
}
async function setApproval(id,status){
  const {error}=await db.from("profiles").update({status}).eq("id",id);
  if(error){toast(error.message);return}
  toast(status==="approved"?"Üyelik onaylandı.":"Başvuru reddedildi.");await renderApprovals();await refreshPendingCount();
}

async function renderTrackerSettings(){
  const content=$("page-content");
  if(!["captain","assistant"].includes(currentProfile?.role)){content.innerHTML='<div class="panel"><div class="empty">Bu alan yalnızca takım yöneticilerine açıktır.</div></div>';return}
  const [{data,error},{data:competitions, error:competitionsError}]=await Promise.all([
    db.from("tracker_teams").select("id,team_name,club_id,platform,division,tracker_url,is_active,created_at").order("created_at",{ascending:false}),
    db.from("team_competitions").select("id,event_type,title,starts_at").order("starts_at",{ascending:false})
  ]);
  if(error||competitionsError){content.innerHTML=`<div class="panel"><div class="empty">${escapeHtml((error||competitionsError).message)}<br>Supabase'te tracker_migration.sql dosyasını çalıştırdığını kontrol et.</div></div>`;return}
  let teams=data||[];
  if(!teams.length){
    const {data:created,error:createError}=await db.from("tracker_teams").insert({team_name:"SUVARILER",club_id:"178739",platform:"common-gen5",division:7,tracker_url:"https://proclubstracker.com/club/178739?platform=common-gen5&div=7",is_active:true,created_by:currentUser.id}).select().single();
    if(createError){content.innerHTML=`<div class="panel"><div class="empty">${escapeHtml(createError.message)}</div></div>`;return}
    teams=[created];
  }
  const active=teams.find(t=>t.is_active);
  const competitionList=competitions||[];
  const typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"};
  const competitionOptions=selected=>'<option value="">Organizasyon seç</option>'+competitionList.map(c=>`<option value="${c.id}" ${String(c.id)===String(selected||"")?"selected":""}>${escapeHtml(typeNames[c.event_type]||"Organizasyon")} · ${escapeHtml(c.title)}</option>`).join("");
  const [rosterRes,mappingRes]=active?await Promise.all([
    db.from("profiles").select("id,username,display_name,position,first_position,second_position,third_position,shirt_number").eq("status","approved"),
    db.from("tracker_player_mappings").select("tracker_player_id,tracker_player_name,player_id").eq("tracker_team_id",active.id)
  ]):[{data:[],error:null},{data:[],error:null}];
  if(rosterRes.error||mappingRes.error){content.innerHTML=`<div class="panel"><div class="empty">${escapeHtml((rosterRes.error||mappingRes.error).message)}<br>Supabase'te güncel tracker_migration.sql dosyasını çalıştır.</div></div>`;return}
  const roster=rosterRes.data||[],savedMappings=mappingRes.data||[];
  const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g,"");
  const findAuto=p=>{
    const saved=savedMappings.find(x=>x.tracker_player_id===String(p.id)&&x.player_id&&roster.some(r=>r.id===x.player_id));
    if(saved)return saved.player_id;
    const key=norm(p.name);
    const matches=roster.filter(r=>[r.username,r.display_name].some(n=>norm(n)===key));
    return matches.length===1?matches[0].id:"";
  };
  content.innerHTML=`
    <div class="panel"><p class="eyebrow">PRO CLUBS TRACKER</p><h3>Aktif Tracker takımı</h3>
      ${active?`<div class="grid-cards"><div class="stat-card"><div class="stat-label">Takım</div><div class="stat-value" style="font-size:22px">${escapeHtml(active.team_name)}</div><div class="stat-note">Şu anda bağlı takım</div></div><div class="stat-card"><div class="stat-label">Club ID</div><div class="stat-value" style="font-size:22px">${escapeHtml(active.club_id)}</div><div class="stat-note">${escapeHtml(active.platform)}</div></div><div class="stat-card"><div class="stat-label">Division</div><div class="stat-value">${active.division??"—"}</div><div class="stat-note">Tracker lig seviyesi</div></div></div><p class="muted small"><a href="${escapeHtml(active.tracker_url||"#")}" target="_blank" rel="noopener">Tracker takım sayfasını aç ↗</a></p>`:'<div class="empty">Henüz aktif Tracker takımı yok.</div>'}
      <p class="muted small">Takım değiştirdiğinde eski bağlantı ve geçmiş kayıtlar korunur.</p>
    </div>
    <div class="panel"><p class="eyebrow">YENİ TAKIM BAĞLA</p><h3>Tracker takımını değiştir</h3>
      <form id="tracker-team-form" class="match-form"><label>Yeni takım adı<input id="tracker-team-name" required maxlength="80" placeholder="Takım adı"/></label><label>Pro Clubs Tracker takım bağlantısı<input id="tracker-team-url" type="url" required placeholder="https://proclubstracker.com/club/123456?platform=common-gen5&div=7"/></label><button class="action-btn green" id="tracker-save">Takımı bağla</button></form>
      <p class="muted small">Tracker takım sayfasının bağlantısını yapıştır. Club ID, platform ve division otomatik okunur.</p>
    </div>
    <div class="panel"><h3>Önceki takım bağlantıları</h3>
      ${teams.length?`<div class="table-wrap"><table><thead><tr><th>TAKIM</th><th>CLUB ID</th><th>PLATFORM</th><th>DURUM</th><th>İŞLEM</th></tr></thead><tbody>${teams.map(t=>`<tr><td>${escapeHtml(t.team_name)}</td><td>${escapeHtml(t.club_id)}</td><td>${escapeHtml(t.platform)}</td><td>${t.is_active?'<span class="event-type event-lig">AKTİF</span>':'Pasif'}</td><td>${t.is_active?'<span class="muted small">Kullanımda</span>':`<button class="action-btn" data-activate-tracker="${t.id}">Yeniden etkinleştir</button>`}</td></tr>`).join("")}</tbody></table></div>`:'<div class="empty">Kayıt yok.</div>'}
    </div>
    <div class="panel"><div class="row-between"><div><p class="eyebrow">EA FC 27 VERİLERİ</p><h3>Son maçları Tracker'dan getir</h3></div><button class="action-btn green" id="tracker-fetch-matches" ${active?"":"disabled"}>Maçları Getir</button></div>
      <label style="margin:12px 0">Maçları hangi organizasyona ekleyelim?<select id="tracker-target-competition">${competitionOptions("")}</select></label>
      <p class="muted small">Önce bir lig / turnuva / antrenman seç. Yeni aktaracağın maçlar bu organizasyona bağlanacak. Oyuncu eşleştirmeleri ve performansları korunur.</p><div id="tracker-match-preview"><div class="empty">Maçları görmek için “Maçları Getir” düğmesine bas.</div></div>
    </div>
    <div class="panel"><h3>Daha önce aktarılan Tracker maçları</h3><p class="muted small">Organizasyona bağlı olmayan maçları buradan seçtiğin organizasyona taşıyabilirsin.</p><label>Hedef organizasyon<select id="tracker-move-competition">${competitionOptions("")}</select></label><div id="tracker-existing-matches"><div class="empty">Kayıtlı Tracker maçları yükleniyor…</div></div></div>
    </div>`;
  let fetchedMatches=[];
  const preview=$("tracker-match-preview");
  const playerOptions=(selected)=>'<option value="">Eşleştirme yok / takım dışı</option>'+roster.map(p=>`<option value="${p.id}" ${p.id===selected?"selected":""}>${escapeHtml(p.display_name||p.username||"Oyuncu")}${p.username?" (@"+escapeHtml(p.username)+")":""}</option>`).join("");
  const drawPreview=()=>{
    if(!fetchedMatches.length){preview.innerHTML='<div class="empty">Tracker şu anda maç kaydı döndürmedi.</div>';return}
    preview.innerHTML=`<div class="row-between"><span class="muted small">${fetchedMatches.length} maç bulundu</span><span class="muted small">Yeşil otomatik eşleşmeler kayıtlı adla bulundu</span></div><div class="match-card-list">${fetchedMatches.map((m,i)=>`<article class="match-card">
      <div class="match-card-top"><span class="event-type">${escapeHtml(m.sourceLabel)}</span><span class="match-date-label">${displayDateTime(m.matchDate)}</span></div>
      <div class="match-card-main"><div><h4>${escapeHtml(m.opponent)}</h4><p>${m.players.length} oyuncu verisi · ${m.playerGoals} gol · ${m.playerAssists} asist</p></div><div class="match-score">${m.goalsFor} – ${m.goalsAgainst}</div></div>
      <div class="table-wrap"><table><thead><tr><th>TRACKER OYUNCUSU</th><th>GOL</th><th>ASİST</th><th>RATING</th><th>TAKIM OYUNCUSU</th></tr></thead><tbody>${m.players.map((p,j)=>`<tr><td>${escapeHtml(p.name)}</td><td>${p.goals}</td><td>${p.assists}</td><td>${p.rating===null?"—":p.rating}</td><td><select data-map-match="${i}" data-map-player="${j}" aria-label="Eşleştir ${escapeHtml(p.name)}">${playerOptions(p.mappedPlayerId)}</select></td></tr>`).join("")||'<tr><td colspan="5">Oyuncu verisi yok</td></tr>'}</tbody></table></div>
      <div class="panel" style="margin-top:12px"><div class="row-between"><h4>Maç kadrosu</h4><label>Formasyon<select data-lineup-formation="${i}">${Object.keys(FORMATIONS).map(f=>`<option value="${f}" ${f==="4-3-3"?"selected":""}>${f}</option>`).join("")}</select></label></div><div class="pitch-shell"><div id="tracker-lineup-${i}" class="fm-pitch"></div></div><p class="muted small">Formasyonu seç, sahadaki boş pozisyonlara dokunarak ilk 11’i belirle.</p></div><div class="row-between" style="margin-top:12px"><button class="action-btn green" data-import-tracker-match="${i}" ${m.alreadyImported?"disabled":""}>${m.alreadyImported?"Zaten aktarıldı":"Kadro ile onayla ve aktar"}</button></div>
      <p class="muted small">Eşleştirilmeyen oyuncuların istatistikleri aktarılmaz. Maçın kendisi yine kaydedilir.</p>
    </article>`).join("")}</div>`;
    preview.querySelectorAll("[data-map-player]").forEach(sel=>sel.addEventListener("change",()=>{const m=fetchedMatches[Number(sel.dataset.mapMatch)],p=m.players[Number(sel.dataset.mapPlayer)];p.mappedPlayerId=sel.value||"";}));
    fetchedMatches.forEach((m,i)=>{m.selectedFormation=m.selectedFormation||"4-3-3";m.selectedLineup=m.selectedLineup||[];drawMatchFormation("tracker-lineup-"+i,m.selectedFormation,roster,m.selectedLineup,true);preview.querySelector(`[data-lineup-formation="${i}"]`).addEventListener("change",e=>{m.selectedFormation=e.target.value;m.selectedLineup=[];drawMatchFormation("tracker-lineup-"+i,m.selectedFormation,roster,m.selectedLineup,true);});});
    preview.querySelectorAll("[data-import-tracker-match]").forEach(btn=>btn.addEventListener("click",async()=>{
      const i=Number(btn.dataset.importTrackerMatch),m=fetchedMatches[i],selectedCompetition=$("tracker-target-competition").value;
      if(!m||m.alreadyImported)return;
      if(!selectedCompetition){toast("Önce maçların ekleneceği organizasyonu seç.");return}
      const targetCompetition=competitionList.find(c=>String(c.id)===String(selectedCompetition));
      if(!targetCompetition){toast("Seçilen organizasyon bulunamadı.");return}
      const type=targetCompetition.event_type;
      m.selectedFormation=preview.querySelector(`[data-lineup-formation="${i}"]`).value;
      m.selectedLineup=lineupFromPitch("tracker-lineup-"+i);
      const selectedIds=m.selectedLineup.map(x=>x.player_id).filter(Boolean);
      if(!selectedIds.length){toast("Önce formasyonu seçip ilk 11’i belirle.");return}
      if(new Set(selectedIds).size!==selectedIds.length){toast("Bir oyuncuyu kadroya iki kez ekleyemezsin.");return}
      const chosen=m.players.filter(p=>p.mappedPlayerId);
      const duplicateIds=chosen.map(p=>p.mappedPlayerId);
      if(new Set(duplicateIds).size!==duplicateIds.length){toast("Aynı takım oyuncusu maçta birden fazla Tracker oyuncusuna eşleştirilemez.");return}
      if(!confirm(`${m.opponent} maçı ${m.selectedFormation} formasyonuyla ve seçtiğin kadroyla aktarılsın mı?`))return;
      btn.disabled=true;btn.textContent="Aktarılıyor…";
      const {data:match,error:insertError}=await db.from("matches").insert({
        competition_id:Number(targetCompetition.id),opponent:m.opponent,match_type:type,match_date:m.matchDate,competition:targetCompetition.title,
        home_away:null,goals_for:m.goalsFor,goals_against:m.goalsAgainst,formation:m.selectedFormation,lineup:m.selectedLineup,
        created_by:currentUser.id,source:"tracker",tracker_team_id:active.id,tracker_match_id:m.matchId,
        review_status:"approved",reviewed_by:currentUser.id,reviewed_at:new Date().toISOString(),
        raw_payload:m.raw,imported_at:new Date().toISOString()
      }).select("id").single();
      if(insertError){btn.disabled=false;btn.textContent="Tekrar dene";toast(insertError.message);return}
      const mappingRows=m.players.filter(p=>p.mappedPlayerId).map(p=>({tracker_team_id:active.id,tracker_player_id:String(p.id),tracker_player_name:p.name,player_id:p.mappedPlayerId,updated_by:currentUser.id,updated_at:new Date().toISOString()}));
      if(mappingRows.length){
        const {error:mappingError}=await db.from("tracker_player_mappings").upsert(mappingRows,{onConflict:"tracker_team_id,tracker_player_id"});
        if(mappingError){await db.from("matches").delete().eq("id",match.id);btn.disabled=false;btn.textContent="Tekrar dene";toast("Oyuncu eşleştirmeleri kaydedilemedi: "+mappingError.message);return}
        const statsRows=chosen.map(p=>({match_id:match.id,player_id:p.mappedPlayerId,played:true,goals:Number(p.goals||0),assists:Number(p.assists||0),rating:p.rating===null?null:Number(p.rating)}));
        const {error:statsError}=await db.from("player_stats").upsert(statsRows,{onConflict:"match_id,player_id"});
        if(statsError){await db.from("matches").delete().eq("id",match.id);btn.disabled=false;btn.textContent="Tekrar dene";toast("Maç istatistikleri kaydedilemedi: "+statsError.message);return}
      }
      fetchedMatches[i].alreadyImported=true;drawPreview();toast(`Maç ${targetCompetition.title} organizasyonuna eklendi. ${chosen.length} oyuncunun istatistikleri aktarıldı.`);
      await loadExistingTrackerMatches();
    }));
  };
  async function loadExistingTrackerMatches(){
    const box=$("tracker-existing-matches");if(!box)return;
    const {data:rows,error:rowsError}=await db.from("matches").select("id,competition_id,opponent,match_type,match_date,competition,goals_for,goals_against").eq("source","tracker").eq("tracker_team_id",active?.id||"").order("match_date",{ascending:false});
    if(rowsError){box.innerHTML=`<div class="empty">${escapeHtml(rowsError.message)}</div>`;return}
    const unassigned=(rows||[]).filter(m=>!m.competition_id);
    box.innerHTML=unassigned.length?`<div class="match-card-list">${unassigned.map(m=>`<article class="match-card"><div class="match-card-main"><div><h4>${escapeHtml(m.opponent)}</h4><p>${displayDateTime(m.match_date)} · ${m.goals_for??0}–${m.goals_against??0}</p></div></div><button class="action-btn green" data-move-tracker-match="${m.id}">Seçilen organizasyona taşı</button></article>`).join("")}</div>`:'<div class="empty">Organizasyona taşınmayı bekleyen Tracker maçı yok.</div>';
    box.querySelectorAll("[data-move-tracker-match]").forEach(button=>button.addEventListener("click",async()=>{
      const competitionId=$("tracker-move-competition").value;
      const target=competitionList.find(c=>String(c.id)===String(competitionId));
      if(!target){toast("Önce hedef organizasyonu seç.");return}
      const id=button.dataset.moveTrackerMatch;
      const {data:statRows,error:statError}=await db.from("player_stats").select("player_id").eq("match_id",id);
      if(statError){toast(statError.message);return}
      const ids=(statRows||[]).map(x=>x.player_id),playersForLineup=roster.filter(p=>ids.includes(p.id)),remaining=[...playersForLineup],counts={};
      const lineup=FORMATIONS["4-3-3"].flatMap(row=>row.map(pos=>{
        counts[pos]=(counts[pos]||0)+1;let index=remaining.findIndex(p=>(p.first_position||p.position)===pos);
        if(index<0)index=remaining.findIndex(p=>[p.second_position,p.third_position].includes(pos));
        if(index<0)index=0;const player=remaining.length?remaining.splice(index,1)[0]:null;
        return {slot_id:`${pos}-${counts[pos]}`,position:pos,player_id:player?.id||null};
      }));
      const {error:updateError}=await db.from("matches").update({competition_id:Number(target.id),match_type:target.event_type,competition:target.title,lineup}).eq("id",id);
      if(updateError){toast(updateError.message);return}
      toast("Maç organizasyona taşındı; kadro eşleşmeleri de eklendi.");await loadExistingTrackerMatches();
    }));
  }
  await loadExistingTrackerMatches();
  if(active)$("tracker-fetch-matches").addEventListener("click",async()=>{
    const btn=$("tracker-fetch-matches");btn.disabled=true;btn.textContent="Getiriliyor…";preview.innerHTML='<div class="empty">EA sunucusundan maçlar ve oyuncu performansları alınıyor…</div>';
    try{
      const response=await fetch(`/api/tracker-matches?clubId=${encodeURIComponent(active.club_id)}&platform=${encodeURIComponent(active.platform)}`);
      const body=await response.json();if(!response.ok)throw new Error(body.error||"Tracker verileri alınamadı.");
      const {data:existing,error:existingError}=await db.from("matches").select("tracker_match_id").eq("tracker_team_id",active.id).eq("source","tracker");
      if(existingError)throw existingError;
      const known=new Set((existing||[]).map(x=>x.tracker_match_id));
      fetchedMatches=(body.matches||[]).map(m=>({...m,alreadyImported:known.has(m.matchId),players:(m.players||[]).map(p=>({...p,mappedPlayerId:findAuto(p)}))}));
      if(!fetchedMatches.length)preview.innerHTML='<div class="empty">EA bu takım için şu anda maç döndürmedi.</div>';else drawPreview();
      toast(`${fetchedMatches.length} maç bulundu.`);
    }catch(err){preview.innerHTML=`<div class="empty">${escapeHtml(err.message)}</div>`;toast("Tracker bağlantısında hata oluştu.");}
    finally{btn.disabled=false;btn.textContent="Maçları Getir"}
  });
  $("tracker-team-form").addEventListener("submit",async e=>{
    e.preventDefault();const name=$("tracker-team-name").value.trim(),raw=$("tracker-team-url").value.trim();let url;try{url=new URL(raw)}catch{toast("Geçerli bir Tracker bağlantısı gir.");return}
    const match=url.pathname.match(/\/club\/(\d+)/),platform=url.searchParams.get("platform")||"common-gen5",divisionRaw=url.searchParams.get("div");
    if(!match){toast("Bağlantıda /club/TAKIM_ID bulunamadı.");return}
    if(!["common-gen5","current-gen","old-gen"].includes(platform)){toast("Platform bilgisi tanınmadı. Tracker bağlantısını kontrol et.");return}
    const division=divisionRaw&&/^\d+$/.test(divisionRaw)?Number(divisionRaw):null,btn=$("tracker-save");btn.disabled=true;
    const {error:deactivateError}=await db.from("tracker_teams").update({is_active:false,updated_at:new Date().toISOString()}).eq("is_active",true);
    if(deactivateError){btn.disabled=false;toast(deactivateError.message);return}
    const {error:insertError}=await db.from("tracker_teams").insert({team_name:name,club_id:match[1],platform,division,tracker_url:url.toString(),is_active:true,created_by:currentUser.id});
    if(insertError){btn.disabled=false;toast(insertError.message);return}
    toast("Yeni Tracker takımı bağlandı.");await renderTrackerSettings();
  });
  content.querySelectorAll("[data-activate-tracker]").forEach(btn=>btn.addEventListener("click",async()=>{
    if(!confirm("Bu eski Tracker takımını yeniden aktif etmek istiyor musun?"))return;
    const {error:offError}=await db.from("tracker_teams").update({is_active:false,updated_at:new Date().toISOString()}).eq("is_active",true);
    if(offError){toast(offError.message);return}
    const {error:onError}=await db.from("tracker_teams").update({is_active:true,updated_at:new Date().toISOString()}).eq("id",btn.dataset.activateTracker);
    if(onError){toast(onError.message);return}
    toast("Tracker takımı değiştirildi.");await renderTrackerSettings();
  }));
}
if(configured){
  db.auth.onAuthStateChange((_event,session)=>{if(session&&!currentUser){setTimeout(()=>loadUser().catch(e=>toast(e.message)),0)}});
  db.auth.getSession().then(({data})=>{if(data.session)loadUser().catch(e=>toast(e.message))});
}else{
  $("auth-message").textContent="Kurulum için proje klasöründeki README dosyasını takip et.";
}