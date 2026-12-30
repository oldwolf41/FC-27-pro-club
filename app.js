// Supabase bilgilerini buraya ekle: Project URL ve anon/public key.
const SUPABASE_URL = "https://ihdnvvrlaoucpdcxivll.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImloZG52dnJsYW91Y3BkY3hpdmxsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3NTQ0NzIsImV4cCI6MjExMTMzMDQ3Mn0.VA0g-tXZqGInsGwODU9jxxFdnLysNPTFKcOCo6hO0_8";
const configured = SUPABASE_URL.startsWith("https://") && SUPABASE_ANON_KEY.startsWith("ey");
const supabaseSdkReady = !!window.supabase?.createClient;
const db = configured && supabaseSdkReady ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

const $ = (id) => document.getElementById(id);
let mode = "login", currentUser = null, currentProfile = null, currentPage = "overview";
const HEX=/^#[0-9a-fA-F]{6}$/;
const ACCENTS=["#b58cff","#895bd4","#38bdf8","#22c55e","#f59e0b","#ef4444"];
const POSITIONS=[{v:"GK",n:"Kaleci"},{v:"CB",n:"Stoper"},{v:"LB",n:"Sol bek"},{v:"RB",n:"Sağ bek"},{v:"CDM",n:"Ön libero"},{v:"CM",n:"Merkez orta saha"},{v:"CAM",n:"Ofansif orta saha"},{v:"LM",n:"Sol orta saha"},{v:"RM",n:"Sağ orta saha"},{v:"LW",n:"Sol kanat"},{v:"RW",n:"Sağ kanat"},{v:"ST",n:"Forvet"}];
function positionOptions(selected=""){return `<option value="">Seç</option>${POSITIONS.map(p=>`<option value="${p.v}" ${p.v===selected?"selected":""}>${p.n} (${p.v})</option>`).join("")}`}
document.querySelectorAll("[data-position-select]").forEach(s=>s.innerHTML=positionOptions());

function toast(msg){const el=$("toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
function show(id){["auth-screen","pending-screen","dashboard-screen"].forEach(x=>$(x).classList.toggle("hidden",x!==id))}
function setMode(next){mode=next;document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode));document.querySelectorAll(".signup-only").forEach(el=>el.classList.toggle("hidden",mode!=="signup"));$("first-position").required=mode==="signup";$("auth-submit").textContent=mode==="signup"?"Kayıt ol":"Giriş yap";$("auth-message").textContent=""}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.mode)));

$("auth-form").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!db){$("auth-message").textContent=!supabaseSdkReady?"Giriş servisi yüklenemedi. İnternet bağlantısını kontrol edip sayfayı yenile.":"Supabase bağlantı ayarları eksik.";return}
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
      $("auth-message").textContent="Giriş bilgileri doğrulanıyor…";
      const {data,error}=await Promise.race([
        db.auth.signInWithPassword({email,password}),
        new Promise((_,reject)=>setTimeout(()=>reject(new Error("Giriş sunucusu 15 saniye içinde yanıt vermedi. İnternet bağlantısını kontrol edip tekrar dene.")),15000))
      ]);
      if(error)throw error;
      if(!data?.session || !data?.user)throw new Error("Giriş doğrulandı ancak oturum bilgisi alınamadı.");
      $("auth-message").textContent="Hesap bulundu. VENOM FC üyelik kaydı kontrol ediliyor…";
      await loadUser(data.user);
    }
  }catch(err){console.error("Giriş akışı hatası:",err);$("auth-message").textContent=err?.message||"Giriş sırasında bilinmeyen bir hata oluştu."}
  finally{$("auth-submit").disabled=false}
});
$("auth-form").dataset.authHandlerReady="true";

let loadUserPromise=null;
async function loadUser(userHint=null){
  if(loadUserPromise)return loadUserPromise;
  loadUserPromise=(async()=>{
    let user=userHint;
    if(!user){
      const {data:{user:sessionUser},error}=await db.auth.getUser();
      if(error)throw new Error("Oturum doğrulanamadı: "+error.message);
      user=sessionUser;
    }
    if(!user){currentUser=null;currentProfile=null;show("auth-screen");throw new Error("Giriş sonrası oturum bulunamadı. Tarayıcı oturumu kaydedemedi.");}
    $("auth-message").textContent="Üyelik bilgileri okunuyor…";
    const {data:profile,error:profileError}=await Promise.race([
      db.from("profiles").select("*").eq("id",user.id).maybeSingle(),
      new Promise((_,reject)=>setTimeout(()=>reject(new Error("Giriş başarılı ancak VENOM FC üyelik sorgusu 15 saniyede yanıt vermedi. Bu bir profil/veritabanı bağlantı sorunu.")),15000))
    ]);
    if(profileError)throw new Error("Giriş başarılı ancak VENOM FC üyelik kaydı okunamadı: "+profileError.message);
    currentUser=user;
    if(!profile){currentProfile=null;show("pending-screen");return}
    currentProfile=profile;
    if(profile.status!=="approved"){show("pending-screen");return}
    $("user-role").textContent=profile.role==="captain"?"KAPTAN":profile.role==="assistant"?"YARDIMCI KAPTAN":"OYUNCU";
    document.querySelectorAll(".admin-only").forEach(el=>el.classList.toggle("hidden",profile.role!=="captain"));
    $("quick-tracker-refresh")?.classList.toggle("hidden",!["captain","assistant"].includes(profile.role));
    $("today").textContent=new Intl.DateTimeFormat("tr-TR",{day:"numeric",month:"long",year:"numeric"}).format(new Date());
    $("welcome-text").textContent=`Hoş geldin ${profile.display_name||user.email}`;
    // Oturum ve onaylı profil doğrulandı: menüyü bekletmeden aç.
    // Marka/ana sayfa verilerindeki bir hata giriş ekranında takılı kalmaya neden olmamalı.
    show("dashboard-screen");
    try{await loadBranding()}catch(err){console.error("Marka bilgileri yüklenemedi:",err);toast("Menü açıldı; takım görünümü yüklenirken sorun oluştu: "+err.message)}
    try{await renderPage("overview")}catch(err){console.error("Ana sayfa yüklenemedi:",err);toast("Menü açıldı; ana sayfa verileri yüklenemedi: "+err.message)}
    try{await refreshPendingCount()}catch(err){console.error("Bekleyen kullanıcı sayısı alınamadı:",err)}
  })();
  try{return await loadUserPromise}finally{loadUserPromise=null}
}
async function logout(){if(db)await db.auth.signOut();currentUser=null;currentProfile=null;show("auth-screen")}
$("logout").addEventListener("click",logout);$("pending-logout").addEventListener("click",logout);

document.querySelectorAll("[data-page]").forEach(b=>b.addEventListener("click",()=>renderPage(b.dataset.page)));
document.querySelectorAll("[data-mobile-nav]").forEach(b=>b.addEventListener("click",()=>renderPage(b.dataset.mobileNav)));
function closeMobileMoreMenu(){const backdrop=$("mobile-menu-backdrop"),sheet=$("mobile-more-menu");backdrop?.classList.remove("show","more-open");sheet?.classList.remove("show");}
function openMobileMoreMenu(){
 const sidebar=document.querySelector(".sidebar"),backdrop=$("mobile-menu-backdrop"),sheet=$("mobile-more-menu"),content=$("mobile-more-content");
 if(!sidebar||!sheet||!content)return;
 const items=[...sidebar.querySelectorAll(".nav-item[data-page]")].filter(item=>!item.classList.contains("hidden")&&!["overview","players","matches","analytics","calendar"].includes(item.dataset.page));
 content.innerHTML='<div class="simple-tools-list">'+items.map(item=>{
  const icon=item.firstChild?.textContent?.trim()||"•";
  const label=item.querySelector("span")?.textContent?.trim()||item.textContent.trim();
  return '<button type="button" class="more-menu-link" data-page="'+item.dataset.page+'"><span class="more-menu-link-icon">'+icon+'</span><span>'+label+'</span><span class="more-menu-arrow">›</span></button>';
 }).join("")+'</div>';
 sheet.classList.add("show");backdrop?.classList.add("show","more-open");
}
$("mobile-menu-backdrop")?.addEventListener("click",()=>{if($("mobile-more-menu")?.classList.contains("show"))closeMobileMoreMenu()});
$("mobile-menu-backdrop")?.addEventListener("click",()=>document.querySelector(".sidebar")?.classList.remove("mobile-open"));
document.querySelector("[data-mobile-menu]")?.addEventListener("click",openMobileMoreMenu);
$("mobile-more-close")?.addEventListener("click",closeMobileMoreMenu);
$("mobile-more-content")?.addEventListener("click",e=>{
 const tab=e.target.closest("[data-menu-tab]");
 if(tab){
   const content=$("mobile-more-content"),index=tab.dataset.menuTab;
   content.querySelectorAll("[data-menu-tab]").forEach(el=>{const active=el===tab;el.classList.toggle("active",active);el.setAttribute("aria-selected",String(active))});
   content.querySelectorAll("[data-menu-panel]").forEach(panel=>{const active=panel.dataset.menuPanel===index;panel.hidden=!active;panel.classList.toggle("active",active)});
   return;
 }
 const item=e.target.closest("[data-page]");if(!item)return;closeMobileMoreMenu();renderPage(item.dataset.page)
});
async function refreshTrackerFromTopbar(){
  if(!["captain","assistant"].includes(currentProfile?.role)){toast("Tracker yenileme yalnızca takım yöneticilerine açık.");return}
  const btn=$("quick-tracker-refresh");if(!btn)return;
  btn.disabled=true;btn.classList.add("is-loading");
  try{
    await renderPage("tracker");
    const fetchBtn=$("tracker-fetch-matches");
    if(!fetchBtn)throw new Error("Aktif Tracker takımı bulunamadı.");
    fetchBtn.click();
  }catch(err){toast(err.message||"Tracker yenilenemedi.");}
  finally{btn.disabled=false;btn.classList.remove("is-loading")}
}
async function updateAppFromTopbar(){
  const btn=$("quick-app-update");if(!btn)return;
  btn.disabled=true;btn.classList.add("is-loading");
  try{
    if(!("serviceWorker" in navigator)){toast("Bu tarayıcı uygulama güncellemesini desteklemiyor.");return}
    const reg=await navigator.serviceWorker.getRegistration("./");
    if(!reg){toast("Uygulama güncelleme servisi bulunamadı.");return}
    await reg.update();
    if(reg.waiting){reg.waiting.postMessage({type:"SKIP_WAITING"});toast("Yeni sürüm yükleniyor…");return}
    if(reg.installing){
      toast("Yeni sürüm kontrol ediliyor…");
      const installingWorker=reg.installing;
      installingWorker.addEventListener("statechange",()=>{
        if(installingWorker.state==="installed"&&navigator.serviceWorker.controller)reg.waiting?.postMessage({type:"SKIP_WAITING"});
      });
      return;
    }
    toast("Uygulama zaten güncel.");
  }catch(err){console.error(err);toast("Güncelleme kontrol edilemedi. İnternet bağlantını kontrol et.");}
  finally{btn.disabled=false;btn.classList.remove("is-loading")}
}
$("quick-tracker-refresh")?.addEventListener("click",refreshTrackerFromTopbar);
$("quick-app-update")?.addEventListener("click",updateAppFromTopbar);

function timeUntil(date){const ms=new Date(date)-new Date();if(ms<=0)return "Başladı";const m=Math.floor(ms/60000),d=Math.floor(m/1440),h=Math.floor(m%1440/60),mi=m%60;return d?`${d} gün ${h} sa`:h?`${h} sa ${mi} dk`:`${mi} dk`}
function leaderRows(rows,fmt=v=>v){const max=rows.length?rows[0].v:0;return rows.length?rows.map((r,i)=>`<div class="leader-row"><span class="leader-rank">${i+1}</span><div class="leader-main"><div class="leader-top"><b>${escapeHtml(r.name)}</b><span>${fmt(r.v)}</span></div><div class="leader-bar"><i style="width:${max?Math.max(6,r.v/max*100):0}%"></i></div></div></div>`).join(""):'<div class="empty">Henüz veri yok.</div>'}
async function renderOverview(){
 const root=$("page-content");root.innerHTML='<div class="empty">Kulüp özeti hazırlanıyor…</div>';
 try{
  const [playersRes,matchesRes,statsRes,orgRes]=await Promise.all([
   db.from("profiles").select("id,display_name,username").eq("status","approved"),
   db.from("matches").select("id,competition_id,opponent,match_type,match_date,goals_for,goals_against").order("match_date",{ascending:false}),
   db.from("player_stats").select("player_id,match_id,goals,assists,rating,played"),
   db.from("team_competitions").select("id,title,event_type,starts_at,status").order("starts_at",{ascending:true})
  ]);
  const err=playersRes.error||matchesRes.error||statsRes.error||orgRes.error;if(err)throw err;
  const players=playersRes.data||[],matches=matchesRes.data||[],stats=statsRes.data||[],orgs=(orgRes.data||[]).filter(x=>(x.status||"active")==="active");
  const completed=matches.filter(m=>m.goals_for!==null&&m.goals_against!==null&&m.match_type!=="training");
  const wins=completed.filter(m=>Number(m.goals_for)>Number(m.goals_against)).length,draws=completed.filter(m=>Number(m.goals_for)===Number(m.goals_against)).length,losses=completed.length-wins-draws;
  const rated=stats.filter(x=>x.played!==false&&x.rating!==null&&Number.isFinite(Number(x.rating)));
  const rating=rated.length?rated.reduce((n,x)=>n+Number(x.rating),0)/rated.length:null;
  const last=completed[0]||null,next=matches.filter(m=>m.goals_for===null||m.goals_against===null).sort((a,b)=>new Date(a.match_date)-new Date(b.match_date))[0];
  const nextOrg=orgs.find(o=>new Date(o.starts_at||0)>=new Date())||orgs[0]||null;
  const nextTitle=next?.opponent||nextOrg?.title||"Planlanmadı";
  const nextDate=next?.match_date?displayDateTime(next.match_date):nextOrg?.starts_at?displayDateTime(nextOrg.starts_at):"Fikstür bekleniyor";
  const goalsFor=completed.reduce((n,m)=>n+Number(m.goals_for||0),0),goalsAgainst=completed.reduce((n,m)=>n+Number(m.goals_against||0),0);
  const insight=!completed.length?"Maç verisi bekleniyor":goalsAgainst>goalsFor?"Öncelik: savunma dengesi":wins/Math.max(1,completed.length)<.45?"Öncelik: maç sonucu istikrarı":rating!==null&&rating<6.8?"Öncelik: oyuncu performansı":"Öncelik: mevcut formu koru";
  const card=(label,value,note,icon,page,extra="")=>'<button class="simple-dash-card" data-open-page="'+page+'"><span class="simple-dash-icon">'+icon+'</span><small>'+label+'</small><strong>'+value+'</strong><span>'+note+'</span>'+(extra?'<em>'+extra+'</em>':'')+'</button>';
  root.innerHTML='<section class="simple-dashboard"><div class="simple-dashboard-head"><div><p class="eyebrow">VENOM FC · KULÜP ÖZETİ</p><h3>Takımın durumu</h3><p>Maç, performans ve öneriler tek ekranda.</p></div><span class="simple-live-dot">GÜNCEL</span></div><div class="simple-dash-grid">'+
   card("SIRADAKİ ORGANİZASYON",nextTitle,nextDate,"◷","matches")+
   card("TAKIM PERFORMANSI",rating===null?"—":rating.toFixed(2)+"/10",wins+"G · "+draws+"B · "+losses+"M","★","analytics",completed.length+" tamamlanan maç")+
   card("SON MAÇ",last?last.goals_for+" – "+last.goals_against:"Henüz yok",last?last.opponent||"Rakip":"Tracker’dan maç aktar","⚽","matchAnalysis",last?.match_date?new Date(last.match_date).toLocaleDateString("tr-TR"):"")+
   card("TAKIMIN GELİŞİM ALANI",insight,"Detaylı öneriler için analiz merkezini aç","✦","analytics")+
  '</div></section>';
  root.querySelectorAll("[data-open-page]").forEach(el=>el.addEventListener("click",()=>renderPage(el.dataset.openPage)));
 }catch(e){root.innerHTML='<div class="empty">'+escapeHtml(e.message||"Dashboard yüklenemedi.")+'</div>'}
}
async function loadBranding(){const {data}=await db.from("team_settings").select("team_name,accent,logo").eq("id",true).maybeSingle();teamBrand={name:data?.team_name||"",accent:data?.accent||"",logo:data?.logo||""};applyBranding()}
function resizeLogo(file){return new Promise((res,rej)=>{
  if(file.size>5e6){rej(new Error("Logo 5 MB'tan küçük olmalı."));return}
  const url=URL.createObjectURL(file),img=new Image();
  img.onload=()=>{const c=document.createElement("canvas"),S=192;c.width=c.height=S;const x=c.getContext("2d"),m=Math.min(img.width,img.height);x.drawImage(img,(img.width-m)/2,(img.height-m)/2,m,m,0,0,S,S);URL.revokeObjectURL(url);res(c.toDataURL("image/png"))};
  img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error("Görsel okunamadı."))};img.src=url;
})}
function brandPanelHtml(){
  const a=HEX.test(teamBrand.accent||"")?(teamBrand.accent.toLowerCase()==="#a7f36b"?"#b58cff":teamBrand.accent):"#b58cff";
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
const jpegBlobOf=cv=>new Promise((res,rej)=>cv.toBlob(b=>b?res(b):rej(new Error("JPEG görsel oluşturulamadı.")),"image/jpeg",.94));
async function shareJpeg(blob,filename,title){
 const file=new File([blob],filename,{type:"image/jpeg"});
 if(navigator.share&&navigator.canShare?.({files:[file]})){try{await navigator.share({title,text:title,files:[file]})}catch(err){if(err.name!=="AbortError")throw err}return}
 downloadBlob(blob,filename);toast("JPEG görsel indirildi.");
}
function shareWhatsAppText(message){const text=String(message||"").trim();if(!text){toast("Paylaşılacak veri bulunamadı.");return}const url="https://wa.me/?text="+encodeURIComponent(text);const win=window.open(url,"_blank");if(win)win.opener=null;else window.location.href=url}
async function createTournamentStagePosterJpeg(comp,matches,roster,statRows,mvp,mvpRank){
 // The stage poster action must use the selected tournament result design, not the generic stage-plan report.
 return createCompetitionPosterPng(comp,matches,roster,statRows,mvp,mvpRank);
}

function drawPositionFootballer(ctx,cx,cy,position,accent){
 const p=String(position||"").toUpperCase(),g=p==="GK",d=["CB","LB","RB"].includes(p),m=["CDM","CM","CAM","LM","RM"].includes(p);
 const kit=g?"#e8b64c":d?"#36aaa0":m?"#7489e8":"#c04d7c",dark="#07131e",light="#e7edf0";
 const glow=ctx.createRadialGradient(cx,cy,8,cx,cy,185);glow.addColorStop(0,accent+"66");glow.addColorStop(1,"#08152100");ctx.fillStyle=glow;ctx.beginPath();ctx.ellipse(cx,cy,180,205,0,0,Math.PI*2);ctx.fill();
 ctx.save();ctx.translate(cx,cy);ctx.lineCap="round";ctx.lineJoin="round";
 const limb=(pts,color,w)=>{ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(...pts[0]);pts.slice(1).forEach(q=>ctx.lineTo(...q));ctx.stroke()};
 if(g){limb([[-15,35],[-65,92],[-110,115]],dark,31);limb([[15,35],[60,83],[108,89]],dark,31);limb([[-110,115],[-140,120]],light,13);limb([[108,89],[142,91]],light,13);limb([[-48,-48],[-94,-8],[-126,-48]],kit,28);limb([[48,-48],[96,-4],[132,-42]],kit,28);limb([[-126,-48],[-146,-64]],light,19);limb([[132,-42],[151,-60]],light,19)}
 else if(d){limb([[-15,35],[-44,83],[-36,133]],dark,32);limb([[15,35],[50,82],[65,132]],dark,32);limb([[-36,133],[-62,143]],light,13);limb([[65,132],[92,143]],light,13);limb([[-48,-48],[-76,-7],[-103,19]],kit,29);limb([[48,-48],[76,-9],[106,13]],kit,29)}
 else if(m){limb([[-15,35],[-61,76],[-103,119]],dark,31);limb([[15,35],[54,78],[97,112]],dark,31);limb([[-103,119],[-132,132]],light,13);limb([[97,112],[125,128]],light,13);limb([[-47,-48],[-91,-8],[-75,29]],kit,27);limb([[47,-48],[90,-20],[119,-49]],kit,27)}
 else{limb([[-15,35],[-62,70],[-111,91]],dark,31);limb([[15,35],[61,72],[82,126]],dark,31);limb([[-111,91],[-140,96]],light,13);limb([[82,126],[111,140]],light,13);limb([[-47,-48],[-87,-4],[-118,-34]],kit,27);limb([[47,-48],[91,-15],[112,27]],kit,27)}
 ctx.fillStyle=kit;ctx.beginPath();ctx.moveTo(-28,-78);ctx.lineTo(-58,-60);ctx.lineTo(-51,-4);ctx.lineTo(-35,45);ctx.lineTo(35,45);ctx.lineTo(51,-4);ctx.lineTo(58,-60);ctx.lineTo(28,-78);ctx.lineTo(14,-66);ctx.lineTo(-14,-66);ctx.closePath();ctx.fill();ctx.fillStyle="#ffffff24";ctx.fillRect(-5,-68,10,103);ctx.fillStyle=dark;ctx.fillRect(-37,34,74,20);
 // Featureless dark head: no eyes, nose, mouth or identity.
 ctx.fillStyle=dark;ctx.beginPath();ctx.ellipse(0,-116,28,35,-.08,0,Math.PI*2);ctx.fill();ctx.fillStyle="#172535";ctx.beginPath();ctx.ellipse(-3,-139,27,13,-.1,Math.PI,Math.PI*2);ctx.fill();
 const ball=g?[-149,2]:d?[130,32]:m?[132,77]:[-145,101];ctx.fillStyle="#f4f6f7";ctx.beginPath();ctx.arc(ball[0],ball[1],17,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#263645";ctx.lineWidth=2;ctx.stroke();ctx.fillStyle="#263645";ctx.beginPath();ctx.arc(ball[0],ball[1],6,0,Math.PI*2);ctx.fill();ctx.restore();
}
function drawPositionPhoto(ctx,img,x,y,w,h,position){
 if(!img)return;
 const p=String(position||"").toUpperCase();
 const index=p==="GK"?0:/^(CB|LB|RB|LWB|RWB|SW|DEF)$/.test(p)?1:/^(CDM|DM|CM|CAM|LM|RM|MID)$/.test(p)?2:3;
 const sx=(index%2)*128,sy=Math.floor(index/2)*140;
 ctx.save();ctx.beginPath();ctx.roundRect(x,y,w,h,18);ctx.clip();
 ctx.drawImage(img,sx,sy,128,140,x,y,w,h);
 const shade=ctx.createLinearGradient(x,y,x+w,y+h);shade.addColorStop(0,"#100b20aa");shade.addColorStop(.45,"#160d26aa");shade.addColorStop(1,"#080814dd");ctx.fillStyle=shade;ctx.fillRect(x,y,w,h);
 const glow=ctx.createRadialGradient(x+w*.55,y+h*.35,8,x+w*.55,y+h*.35,w*.7);glow.addColorStop(0,"#bd8aff44");glow.addColorStop(1,"#9a4fff00");ctx.fillStyle=glow;ctx.fillRect(x,y,w,h);
 ctx.restore();
}
async function createPortraitReportJpeg({title,subtitle,metrics=[],charts=[],notes=[],heroPlayer=null,eyebrow="VENOM FC · PERFORMANS RAPORU"}){
 const W=1024,H=1600,cv=document.createElement("canvas");cv.width=W;cv.height=H;
 const c=cv.getContext("2d"),purple="#bd65ff",edge="#8c4bc2",muted="#d9c9e9";
 const posterBg=await loadImage("/venom-player-poster-bg.svg").catch(()=>null);
 const logo=teamBrand.logo?await loadImage(teamBrand.logo).catch(()=>null):null;
 const round=(x,y,w,h,r,fill,stroke)=>roundRect(c,x,y,w,h,r,fill,stroke);
 const txt=(s,x,y,font="600 18px Arial",color="#fff",align="left")=>{c.font=font;c.fillStyle=color;c.textAlign=align;c.fillText(fitCanvasText(c,String(s??""),Math.max(20,align==="center"?W-2*x:W-x-24)),x,y);};
 const wrap=(value,x,y,maxWidth,lineHeight,maxLines,font="600 19px Arial",color="#f2eafa")=>{c.font=font;c.fillStyle=color;c.textAlign="left";let line="",count=0;for(const word of String(value||"").replace(/\s+/g," ").split(" ")){const test=line?line+" "+word:word;if(c.measureText(test).width>maxWidth&&line){c.fillText(line,x,y);line=word;y+=lineHeight;count++;if(count>=maxLines)return y;}else line=test;}if(line&&count<maxLines)c.fillText(fitCanvasText(c,line,maxWidth),x,y);return y+lineHeight;};
 const cover=(img,x,y,w,h)=>{if(!img)return;const sw=img.naturalWidth||img.width,sh=img.naturalHeight||img.height,scale=Math.max(w/sw,h/sh),dw=sw*scale,dh=sh*scale;c.save();c.beginPath();c.rect(x,y,w,h);c.clip();c.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);c.restore();};
 const drawPanel=(x,y,w,h)=>round(x,y,w,h,22,"#0b0716eF",edge);
 const value=(label)=>metrics.find(m=>String(m.label||"").toLocaleUpperCase("tr-TR")===label)?.value??"—";
 c.fillStyle="#05030c";c.fillRect(0,0,W,H);cover(posterBg,0,0,W,700);
 const shade=c.createLinearGradient(0,0,W,0);shade.addColorStop(0,"#05030cf2");shade.addColorStop(.36,"#080511b8");shade.addColorStop(.72,"#08051155");shade.addColorStop(1,"#08051122");c.fillStyle=shade;c.fillRect(0,0,W,590);
 const fade=c.createLinearGradient(0,430,0,610);fade.addColorStop(0,"#05030c00");fade.addColorStop(1,"#05030c");c.fillStyle=fade;c.fillRect(0,420,W,190);c.fillStyle=purple;c.fillRect(0,0,W,10);
 if(logo){c.save();c.beginPath();c.arc(91,88,49,0,Math.PI*2);c.clip();c.drawImage(logo,42,39,98,98);c.restore();}
 txt((teamBrand.name||"VENOM FC").toUpperCase(),164,77,"900 40px Arial");txt(eyebrow,166,112,"700 17px Arial","#dfc3ff");
 if(heroPlayer){
  txt(title||"OYUNCU",48,282,"italic 900 66px Arial");
  txt(subtitle||"",50,370,"700 24px Arial","#d9a8ff");
  const statsY=470,cardW=294,cardH=94,gap=18,startX=42;
  const statCards=[["⚽","MAÇ","MAÇ"],["▣","GOL","GOL"],["🏆","ASİST","ASİST"],["✋","CLEAN SHEET","CLEAN SHEET"],["★","ORT. RATING","ORT. RATING"],["☆","MVP","MVP"]];
  statCards.forEach((it,i)=>{const col=i%3,row=Math.floor(i/3),xx=startX+col*(cardW+gap),yy=statsY+row*(cardH+12);round(xx,yy,cardW,cardH,22,"#090512eF","#8c4bc2");txt(it[0],xx+25,yy+57,"900 40px Arial",purple);txt(it[1],xx+76,yy+35,"800 16px Arial",muted);txt(value(it[2]),xx+76,yy+75,"900 34px Arial","#fff");});
  const infoY=690,infoH=318,leftX=42,leftW=400,rightX=462,rightW=520;drawPanel(leftX,infoY,leftW,infoH);drawPanel(rightX,infoY,rightW,infoH);
  txt("MEVKİ YOĞUNLUĞU",leftX+28,infoY+42,"900 23px Arial",purple);
  const fx=leftX+22,fy=infoY+62,fw=leftW-44,fh=220;round(fx,fy,fw,fh,16,"#06362d","#42a98a");
  c.strokeStyle="#b5ecd477";c.lineWidth=2;c.strokeRect(fx+12,fy+10,fw-24,fh-20);c.beginPath();c.moveTo(fx+12,fy+fh/2);c.lineTo(fx+fw-12,fy+fh/2);c.stroke();c.beginPath();c.arc(fx+fw/2,fy+fh/2,29,0,Math.PI*2);c.stroke();c.strokeRect(fx+fw*.28,fy+10,fw*.44,fh*.19);c.strokeRect(fx+fw*.28,fy+fh*.81,fw*.44,fh*.19);
  const dots={"GK":[.5,.9],"CB":[.38,.75],"LCB":[.32,.75],"RCB":[.66,.75],"LB":[.13,.69],"RB":[.87,.69],"LWB":[.12,.59],"RWB":[.88,.59],"CDM":[.5,.59],"DM":[.5,.59],"CM":[.5,.48],"LCM":[.34,.48],"RCM":[.66,.48],"LM":[.14,.43],"RM":[.86,.43],"CAM":[.5,.34],"LW":[.16,.2],"RW":[.84,.2],"ST":[.5,.12],"CF":[.5,.23],"LF":[.32,.2],"RF":[.68,.2]};
  (heroPlayer.positions||[]).forEach((it,i)=>{const code=String(it.code||"").toUpperCase(),pt=dots[code];if(!pt)return;const xx=fx+pt[0]*fw,yy=fy+pt[1]*fh,rad=[17,13,10][i]||8;c.save();c.globalAlpha=[1,.78,.58][i]||.4;c.fillStyle=purple;c.shadowColor=purple;c.shadowBlur=i?12:25;c.beginPath();c.arc(xx,yy,rad,0,Math.PI*2);c.fill();c.shadowBlur=0;c.fillStyle="#160b22";c.font="900 10px Arial";c.textAlign="center";c.fillText(code,xx,yy+4);c.restore();});
  txt("✦  TEKNİK DEĞERLENDİRME",rightX+26,infoY+44,"900 23px Arial",purple);c.strokeStyle="#9b56d8aa";c.lineWidth=2;c.beginPath();c.moveTo(rightX+26,infoY+62);c.lineTo(rightX+rightW-26,infoY+62);c.stroke();const rawTechnical=String(heroPlayer.technicalReview||"Bu oyuncu için henüz yapay zekâ değerlendirmesi oluşturulmadı.").replace(/VENOM FC performans analizi:?/ig,"").replace(/\s+/g," ").trim();
  // Keep the complete short AI summary; do not cut it at an arbitrary word count.
  wrap(rawTechnical,rightX+28,infoY+101,rightW-56,23,8,"600 16px Arial","#f1eafa");
  const contribY=1032,contribH=292;drawPanel(42,contribY,W-84,contribH);txt("MEVKİYE GÖRE PERFORMANS",82,contribY+48,"900 25px Arial","#f5eaff");
  const played=Math.max(0,Number(value("MAÇ"))||Number(heroPlayer.played)||0);
  const goals=Math.max(0,Number(value("GOL"))||0),assists=Math.max(0,Number(value("ASİST"))||0),cleanSheets=Math.max(0,Number(value("CLEAN SHEET"))||0),mvp=Math.max(0,Number(value("MVP"))||0);
  const bench=heroPlayer.performanceBenchmarks||{},teamTotal=Math.max(1,Number(heroPlayer.teamSummary?.totalMatches)||played);
  const isGK=String(heroPlayer.position||"").toUpperCase()==="GK";
  const attackRate=played?(goals+assists)/played:0,cleanRate=played?cleanSheets/played*100:0,mvpPerTen=played?mvp/played*10:0,participation=played/teamTotal*100;
  const cards=[
   {label:"HÜCUM ETKİSİ",value:attackRate.toFixed(2),unit:"katkı / maç",detail:goals+" gol  •  "+assists+" asist",benchmark:Number(bench.attackRate)||0,benchmarkText:"Takım ort. "+(Number(bench.attackRate)||0).toFixed(2)+" / maç",ratio:attackRate/Math.max(.01,Number(bench.attackRate)||attackRate||.01)},
   {label:"CLEAN SHEET ORANI",value:Math.round(cleanRate)+"%",unit:"gol yemeden tamamlanan maç",detail:cleanSheets+" temiz maç / "+played+" maç",benchmark:Number(bench.cleanRate)||0,benchmarkText:"Takım ort. "+Math.round(Number(bench.cleanRate)||0)+"%",ratio:cleanRate/Math.max(1,Number(bench.cleanRate)||cleanRate||1)},
   {label:"MVP ETKİSİ",value:mvpPerTen.toFixed(2),unit:"MVP / 10 maç",detail:mvp+" MVP ödülü",benchmark:Number(bench.mvpPerTen)||0,benchmarkText:"Takım ort. "+(Number(bench.mvpPerTen)||0).toFixed(2)+" / 10 maç",ratio:mvpPerTen/Math.max(.01,Number(bench.mvpPerTen)||mvpPerTen||.01)}
  ];
  cards.forEach((it,i)=>{
   const x=71+i*314,y=contribY+72,w=294,h=190;
   round(x,y,w,h,20,"#10091bea","#7540a0");
   txt(it.label,x+18,y+30,"800 15px Arial",muted);
   txt(it.value,x+18,y+83,"900 39px Arial","#fff");
   txt(it.unit,x+18,y+108,"600 13px Arial","#d8c5e8");
   txt(it.detail,x+18,y+135,"700 15px Arial","#f1eafa");
   round(x+18,y+151,w-36,9,5,"#30203e","#30203e");
   const fill=Math.max(0,Math.min(w-36,(Number(it.ratio)||0)/1.5*(w-36)));
   if(fill)round(x+18,y+151,fill,9,5,purple,purple);
   txt(it.benchmarkText,x+18,y+178,"600 12px Arial",purple);
  });
  const footerY=1360;c.strokeStyle="#8c4bc2aa";c.lineWidth=2;c.beginPath();c.moveTo(0,footerY);c.lineTo(W,footerY);c.stroke();const team=heroPlayer.teamSummary||{};
  txt("OYUNCU G - B - M",205,footerY+48,"800 18px Arial",muted,"center");txt([team.wins??0,team.draws??0,team.losses??0].join(" - "),205,footerY+91,"900 31px Arial","#fff","center");
  c.strokeStyle="#b58cff88";c.beginPath();c.moveTo(360,footerY+20);c.lineTo(360,footerY+130);c.stroke();txt("TAKIM ORT. RATING",512,footerY+48,"700 19px Arial",muted,"center");txt(team.teamRating===null||team.teamRating===undefined?"—":Number(team.teamRating).toFixed(2),512,footerY+96,"900 44px Arial",purple,"center");
  c.strokeStyle="#b58cff88";c.beginPath();c.moveTo(666,footerY+20);c.lineTo(666,footerY+130);c.stroke();txt((teamBrand.name||"VENOM FC").toUpperCase(),832,footerY+68,"900 28px Arial",purple,"center");txt("PLAY  •  FIGHT  •  WIN",832,footerY+100,"700 14px Arial",muted,"center");

 }else{
  const chart=charts[0]||{},series=chart.series||[],labels=chart.labels||[];
  txt(title||"OYUNCU KARŞILAŞTIRMASI",48,205,"900 48px Arial");
  txt(subtitle||"",50,248,"600 21px Arial","#f1e8ff");
  const cardsY=315,cardH=390,cardW=445;
  const drawPlayerCard=(x,s,index)=>{
   const accent=index===0?purple:"#55c9e8";
   drawPanel(x,cardsY,cardW,cardH);
   round(x+12,cardsY+12,cardW-24,cardH-24,18,"#10091de8",accent);
   txt(s.name||("OYUNCU "+(index+1)),x+28,cardsY+52,"900 27px Arial");
   txt(s.position||"PERFORMANS ÖZETİ",x+28,cardsY+80,"700 15px Arial",accent);
   labels.slice(0,6).forEach((lab,i)=>{
    const yy=cardsY+126+i*43;txt(lab,x+28,yy,"600 17px Arial",muted);
    const val=s.values?.[i]??"—";
    txt(typeof val==="number"&&String(lab).toLowerCase().includes("rating")?val.toFixed(2):val,x+cardW-30,yy,"900 19px Arial","#fff","right");
    if(i<5){c.strokeStyle="#ffffff20";c.beginPath();c.moveTo(x+28,yy+13);c.lineTo(x+cardW-28,yy+13);c.stroke();}
   });
   const rating=Number(s.values?.[0]);txt("ORTALAMA RATING",x+28,cardsY+354,"800 14px Arial",accent);
   txt(Number.isFinite(rating)?rating.toFixed(2):"—",x+cardW-30,cardsY+359,"900 27px Arial",accent,"right");
   round(x+22,cardsY+370,cardW-44,6,3,"#30203e","#30203e");
   round(x+22,cardsY+370,Math.max(5,Math.min(cardW-44,(Number.isFinite(rating)?rating:0)/10*(cardW-44))),6,3,accent,accent);
  };
  drawPlayerCard(42,series[0]||{},0);drawPlayerCard(537,series[1]||{},1);
  txt("VS",512,cardsY+210,"italic 900 42px Arial",purple,"center");
  const graphY=745;txt("İSTATİSTİK KARŞILAŞTIRMASI",42,graphY,"900 24px Arial");
  labels.slice(0,6).forEach((lab,i)=>{
   const yy=graphY+48+i*91;txt(lab,42,yy+5,"800 16px Arial",muted);
   const max=Number(chart.maxValues?.[i])||Math.max(1,...series.map(z=>Number(z.values?.[i])||0))*1.08;
   series.slice(0,2).forEach((sr,j)=>{
    const x=245,y=yy+j*30,w=520,val=Math.max(0,Number(sr.values?.[i])||0),bar=Math.max(val>0?4:0,Math.min(w,val/max*w)),col=j===0?purple:"#55c9e8";
    round(x,y,w,15,8,"#2c2038","#2c2038");if(bar)round(x,y,bar,15,8,col,col);
    txt(String(sr.values?.[i]??"—"),x+w+28,y+13,"800 15px Arial",col);
   });
  });
  if(notes.length){drawPanel(42,1375,W-84,112);txt("TEKNİK DEĞERLENDİRME",64,1410,"900 18px Arial",purple);wrap(notes[0],64,1444,W-128,22,2,"600 16px Arial","#f1eafa");}
 }
 txt((teamBrand.name||"VENOM FC").toUpperCase()+"  ·  FC 27 MANAGER",W/2,H-28,"700 16px Arial","#c6b0dd","center");
 return jpegBlobOf(cv);
}
async function createVenomPlayerPerformancePoster({title,subtitle,metrics=[],heroPlayer={},eyebrow="FC 27 PRO CLUB"}){
 const W=1024,H=1600,cv=document.createElement("canvas");cv.width=W;cv.height=H;const c=cv.getContext("2d"),purple="#c05cff",light="#e8d7ff",muted="#d8c5e8";
 const bg=await loadImage("/venom-player-poster-bg.svg").catch(()=>null),logo=teamBrand.logo?await loadImage(teamBrand.logo).catch(()=>null):null;
 const cover=(img,x,y,w,h)=>{if(!img)return;const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height,scale=Math.max(w/iw,h/ih),dw=iw*scale,dh=ih*scale;c.save();c.beginPath();c.rect(x,y,w,h);c.clip();c.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);c.restore();};
 const panel=(x,y,w,h)=>roundRect(c,x,y,w,h,24,"#090511eF","#8c4bc2");
 const text=(v,x,y,font="700 22px Arial",color="#fff",align="left",max=900)=>{c.font=font;c.fillStyle=color;c.textAlign=align;c.fillText(fitCanvasText(c,String(v??""),max),x,y);};
 const wrap=(v,x,y,w,lh,ml,font="600 22px Arial",color="#f1eafa")=>{c.font=font;c.fillStyle=color;c.textAlign="left";const words=String(v||"").replace(/\s+/g," ").trim().split(" ");let line="",lines=0;for(const word of words){const test=line?line+" "+word:word;if(c.measureText(test).width>w&&line){c.fillText(line,x,y);line=word;y+=lh;if(++lines>=ml)return;}else line=test;}if(line&&lines<ml)c.fillText(fitCanvasText(c,line,w),x,y);};
 const value=label=>metrics.find(m=>String(m.label||"").toLocaleUpperCase("tr-TR")===label)?.value??"—";
 c.fillStyle="#05020b";c.fillRect(0,0,W,H);cover(bg,0,0,W,720);
 const shade=c.createLinearGradient(0,0,W,0);shade.addColorStop(0,"#05020df7");shade.addColorStop(.38,"#070411d9");shade.addColorStop(.72,"#08051166");shade.addColorStop(1,"#08051122");c.fillStyle=shade;c.fillRect(0,0,W,700);
 const fade=c.createLinearGradient(0,550,0,740);fade.addColorStop(0,"#05020b00");fade.addColorStop(1,"#05020b");c.fillStyle=fade;c.fillRect(0,550,W,190);c.fillStyle=purple;c.fillRect(0,0,W,10);
 if(logo){c.save();c.beginPath();c.arc(88,88,48,0,Math.PI*2);c.clip();c.drawImage(logo,40,40,96,96);c.restore();}
 text((teamBrand.name||"VENOM FC").toUpperCase(),158,76,"900 39px Arial");text(eyebrow,160,112,"700 17px Arial",light);
 text(title||"OYUNCU",48,268,"italic 900 70px Arial","#fff","left",700);text(subtitle||"",50,326,"700 25px Arial","#d7a5ff","left",800);
 const statCards=[["⚽","MAÇ","MAÇ"],["🥅","GOL","GOL"],["👟","ASİST","ASİST"],["✋","CLEAN SHEET","CLEAN SHEET"],["★","ORT. RATING","ORT. RATING"],["☆","MVP","MVP"]],sy=388,cw=294,ch=96,gap=22,sx=42;
 statCards.forEach((it,i)=>{const xx=sx+(i%3)*(cw+gap),yy=sy+Math.floor(i/3)*(ch+12);roundRect(c,xx,yy,cw,ch,22,"#090511eF","#8c4bc2");text(it[0],xx+25,yy+60,"900 38px Arial",purple);text(it[1],xx+82,yy+34,"800 15px Arial",muted);text(value(it[2]),xx+82,yy+75,"900 34px Arial","#fff");});
 const iy=620,ih=348,leftX=42,leftW=400,rightX=462,rightW=520;panel(leftX,iy,leftW,ih);panel(rightX,iy,rightW,ih);text("MEVKİ YOĞUNLUĞU",leftX+26,iy+42,"900 23px Arial",purple);
 const fx=leftX+24,fy=iy+60,fw=leftW-48,fh=244;roundRect(c,fx,fy,fw,fh,14,"#06362d","#42a98a");c.strokeStyle="#b5ecd477";c.lineWidth=2;c.strokeRect(fx+12,fy+10,fw-24,fh-20);c.beginPath();c.moveTo(fx+12,fy+fh/2);c.lineTo(fx+fw-12,fy+fh/2);c.stroke();c.beginPath();c.arc(fx+fw/2,fy+fh/2,27,0,Math.PI*2);c.stroke();c.strokeRect(fx+fw*.28,fy+10,fw*.44,fh*.19);c.strokeRect(fx+fw*.28,fy+fh*.81,fw*.44,fh*.19);
 const dots={"GK":[.5,.9],"CB":[.38,.76],"LCB":[.31,.76],"RCB":[.66,.76],"LB":[.13,.69],"RB":[.87,.69],"LWB":[.12,.59],"RWB":[.88,.59],"CDM":[.5,.59],"DM":[.5,.59],"CM":[.5,.48],"LCM":[.34,.48],"RCM":[.66,.48],"LM":[.14,.43],"RM":[.86,.43],"CAM":[.5,.34],"LW":[.16,.2],"RW":[.84,.2],"ST":[.5,.12],"CF":[.5,.23],"LF":[.32,.2],"RF":[.68,.2]};
 const positions=(heroPlayer.positions||[]).filter(v=>dots[String(v.code||"").toUpperCase()]).sort((a,b)=>(b.count||0)-(a.count||0)).slice(0,4),maxPos=Math.max(1,...positions.map(v=>Number(v.count)||0));
 positions.forEach(item=>{const code=String(item.code).toUpperCase(),pt=dots[code],xx=fx+pt[0]*fw,yy=fy+pt[1]*fh,count=Number(item.count)||0,rad=10+Math.round(count/maxPos*7);c.save();c.globalAlpha=.52+count/maxPos*.48;c.fillStyle=purple;c.shadowColor=purple;c.shadowBlur=22;c.beginPath();c.arc(xx,yy,rad,0,Math.PI*2);c.fill();c.shadowBlur=0;c.fillStyle="#160b22";c.font="900 11px Arial";c.textAlign="center";c.fillText(code,xx,yy+4);c.restore();});
 text("✦  TEKNİK DEĞERLENDİRME",rightX+26,iy+43,"900 23px Arial",purple);c.strokeStyle="#9b56d8aa";c.lineWidth=2;c.beginPath();c.moveTo(rightX+26,iy+62);c.lineTo(rightX+rightW-26,iy+62);c.stroke();wrap(heroPlayer.technicalReview||"Bu oyuncu için henüz teknik değerlendirme bulunmuyor.",rightX+28,iy+108,rightW-56,35,5,"600 22px Arial","#f1eafa");
 const contribY=996,contribH=328;panel(42,contribY,W-84,contribH);text("OYUNCU ETKİ ANALİZİ",82,contribY+48,"900 25px Arial","#f5eaff");
 const played=Math.max(0,Number(value("MAÇ"))||Number(heroPlayer.played)||0);
 const goals=Math.max(0,Number(value("GOL"))||0),assists=Math.max(0,Number(value("ASİST"))||0),cleanSheets=Math.max(0,Number(value("CLEAN SHEET"))||0),mvp=Math.max(0,Number(value("MVP"))||0);
 const rating=Number(value("ORT. RATING")),teamRating=Number(heroPlayer.teamSummary?.teamRating);
 const perTen=n=>played>0?n/played*10:0,pct=n=>played>0?n/played*100:0;
 const isGK=String(heroPlayer.position||heroPlayer.primaryPosition||"").toUpperCase()==="GK";
 const impact=[
  {label:"HÜCUM KATKISI / 10 MAÇ",display:perTen(goals+assists).toFixed(2),detail:goals+" gol  ·  "+assists+" asist",ratio:Math.min(1,perTen(goals+assists)/5),icon:"⚽"},
  {label:"CLEAN SHEET ORANI",display:Math.round(pct(cleanSheets))+"%",detail:cleanSheets+" maçta gol yemeden",ratio:Math.min(1,pct(cleanSheets)/100),icon:"◈"},
  {label:"MVP / 10 MAÇ",display:perTen(mvp).toFixed(2),detail:mvp+" MVP  ·  "+played+" maç",ratio:Math.min(1,perTen(mvp)/3),icon:"★"},
  {label:"TAKIM RATING FARKI",display:Number.isFinite(rating)&&Number.isFinite(teamRating)?((rating-teamRating>0?"+":"")+(rating-teamRating).toFixed(2)):"—",detail:"Oyuncu "+(Number.isFinite(rating)?rating.toFixed(2):"—")+"  ·  Takım "+(Number.isFinite(teamRating)?teamRating.toFixed(2):"—"),ratio:Number.isFinite(rating)&&Number.isFinite(teamRating)?Math.min(1,Math.abs(rating-teamRating)):.0,diff:Number.isFinite(rating)&&Number.isFinite(teamRating)?rating-teamRating:null,icon:"✦"}
 ];
 const tileW=420,tileH=94,tileXs=[70,534],tileYs=[contribY+68,contribY+176];
 impact.forEach((it,i)=>{
  const xx=tileXs[i%2],yy=tileYs[Math.floor(i/2)];
  roundRect(c,xx,yy,tileW,tileH,16,"#10091c","#68418b");
  text(it.icon,xx+20,yy+35,"900 25px Arial",purple);
  text(it.label,xx+58,yy+27,"800 14px Arial",muted,"left",tileW-80);
  text(it.display,xx+tileW-18,yy+36,"900 25px Arial","#fff","right",tileW-20);
  text(it.detail,xx+58,yy+54,"600 13px Arial","#c9b5dc","left",tileW-90);
  const bx=xx+58,by=yy+68,bw=tileW-82,bh=9;
  roundRect(c,bx,by,bw,bh,5,"#30213f","#30213f");
  if(it.diff!==undefined&&it.diff!==null){
   const mid=bx+bw/2;c.strokeStyle="#b99acb";c.lineWidth=1;c.beginPath();c.moveTo(mid,by-3);c.lineTo(mid,by+bh+3);c.stroke();
   const len=Math.max(3,Math.min(bw/2,it.ratio*bw/2));roundRect(c,it.diff>=0?mid:mid-len,by,len,bh,5,it.diff>=0?purple:"#55c9e8",it.diff>=0?purple:"#55c9e8");
  }else if(it.ratio>0)roundRect(c,bx,by,Math.max(5,bw*it.ratio),bh,5,purple,purple);
 });
 const footerY=1380,team=heroPlayer.teamSummary||{};c.strokeStyle="#8c4bc2aa";c.lineWidth=2;c.beginPath();c.moveTo(0,footerY);c.lineTo(W,footerY);c.stroke();text("OYUNCU G - B - M",190,footerY+46,"800 18px Arial",muted,"center");text([team.wins??0,team.draws??0,team.losses??0].join(" - "),190,footerY+92,"900 31px Arial","#fff","center");
 c.strokeStyle="#b58cff88";c.beginPath();c.moveTo(360,footerY+18);c.lineTo(360,footerY+130);c.stroke();text("TAKIM ORT. RATING",512,footerY+46,"700 18px Arial",muted,"center");text(team.teamRating==null?"—":Number(team.teamRating).toFixed(2),512,footerY+96,"900 43px Arial",purple,"center");
 c.strokeStyle="#b58cff88";c.beginPath();c.moveTo(666,footerY+18);c.lineTo(666,footerY+130);c.stroke();text((teamBrand.name||"VENOM FC").toUpperCase(),832,footerY+68,"900 27px Arial",purple,"center");text("PLAY  •  FIGHT  •  WIN",832,footerY+101,"700 14px Arial",muted,"center");text("FC 27 MANAGER",W/2,1570,"700 14px Arial","#9d8bac","center");return jpegBlobOf(cv);
}


async function createVenomHeadToHeadPoster({a,b,category,review}){
 const W=1024,H=1600,cv=document.createElement("canvas");cv.width=W;cv.height=H;
 const c=cv.getContext("2d"),purple="#c16cff",cyan="#49d9f2",white="#f7f5ff",muted="#c7c4d8";
 const rr=(x,y,w,h,r,fill,stroke)=>roundRect(c,x,y,w,h,r,fill,stroke);
 const text=(v,x,y,font,color,align="left")=>{c.font=font;c.fillStyle=color;c.textAlign=align;c.fillText(fitCanvasText(c,String(v??"—"),Math.max(20,align==="center"?W-2*x:W-x-22)),x,y)};
 const wrap=(value,x,y,maxWidth,lineHeight,maxLines,font="600 19px Arial",color=white)=>{c.font=font;c.fillStyle=color;c.textAlign="left";let line="",n=0;for(const word of String(value||"").replace(/\*\*/g,"").replace(/\s+/g," ").split(" ")){const test=line?line+" "+word:word;if(c.measureText(test).width>maxWidth&&line){c.fillText(line,x,y);line=word;y+=lineHeight;n++;if(n>=maxLines)return;}else line=test;}if(line&&n<maxLines)c.fillText(fitCanvasText(c,line,maxWidth),x,y)};
 const name=p=>p.p.display_name||p.p.username||"Oyuncu";
 const pos=p=>String(p.p.first_position||p.p.position||"OYUNCU").toUpperCase();
 const val=(n,d=0)=>n===null||n===undefined?"—":Number(n).toFixed(d);
 const metrics=[["RATING",a.rating,b.rating,2],["GOL",a.goals,b.goals,0],["ASİST",a.assists,b.assists,0],["CLEAN SHEET",a.cleanSheets,b.cleanSheets,0],["MAÇ",a.played,b.played,0],["MVP",a.mvp||0,b.mvp||0,0]];
 const maxes=metrics.map(m=>Math.max(1,Number(m[1])||0,Number(m[2])||0));
 const bg=c.createLinearGradient(0,0,W,H);bg.addColorStop(0,"#100b25");bg.addColorStop(.45,"#071629");bg.addColorStop(1,"#07101d");c.fillStyle=bg;c.fillRect(0,0,W,H);
 const glow=c.createRadialGradient(510,490,40,510,490,690);glow.addColorStop(0,"#7650b455");glow.addColorStop(1,"#06101a00");c.fillStyle=glow;c.fillRect(0,0,W,1000);
 for(let side=0;side<2;side++){const sx=side?W-70:70;c.save();c.translate(sx,120);c.rotate(side?-.45:.45);const beam=c.createLinearGradient(0,0,0,610);beam.addColorStop(0,"#e9f7ff22");beam.addColorStop(1,"#e9f7ff00");c.fillStyle=beam;c.fillRect(-75,0,150,610);c.fillStyle="#dceeff";for(let j=0;j<9;j++){c.shadowColor="#b9d9ff";c.shadowBlur=18;c.beginPath();c.arc(-54+j*14,0,4,0,Math.PI*2);c.fill()}c.restore()}
 c.fillStyle="#071d26";c.fillRect(0,720,W,300);c.strokeStyle="#6fb6a355";c.lineWidth=3;c.strokeRect(24,748,W-48,240);c.beginPath();c.moveTo(W/2,748);c.lineTo(W/2,988);c.stroke();c.beginPath();c.arc(W/2,868,66,0,Math.PI*2);c.stroke();
 for(let i=0;i<130;i++){const xx=(i*83)%W,yy=610+(i*47)%170;c.fillStyle=i%4===0?"#b77aff88":i%3===0?"#5de5ff66":"#dbe7ff33";c.fillRect(xx,yy,3,3)}
 c.fillStyle=purple;c.fillRect(0,0,W,10);
 const logo=teamBrand.logo?await loadImage(teamBrand.logo).catch(()=>null):null;if(logo){c.save();c.beginPath();c.arc(105,92,48,0,Math.PI*2);c.clip();c.drawImage(logo,57,44,96,96);c.restore()}
 text((teamBrand.name||"VENOM FC").toUpperCase(),174,88,"900 42px Arial",white);text("HEAD TO HEAD · MATCHDAY ANALYSIS",176,119,"700 16px Arial","#d9c9ee");
 text("BİREBİR REKABET",W/2,210,"900 58px Arial",white,"center");text((category||"GENEL").toLocaleUpperCase("tr-TR")+" · İKİ OYUNCUNUN PERFORMANS KARŞILAŞTIRMASI",W/2,254,"600 20px Arial",muted,"center");
 rr(390,274,244,42,18,"#171b35","#7856a8");text("STATS LAB",W/2,302,"800 19px Arial",white,"center");
 const drawShield=(p,x,y,w,h,color,dark)=>{
  c.save();c.shadowColor=color;c.shadowBlur=22;c.strokeStyle=color;c.lineWidth=5;c.beginPath();c.moveTo(x+22,y);c.lineTo(x+w-22,y);c.lineTo(x+w-8,y+24);c.lineTo(x+w-16,y+h*.76);c.lineTo(x+w/2,y+h);c.lineTo(x+16,y+h*.76);c.lineTo(x+8,y+24);c.closePath();c.fillStyle=dark;c.fill();c.stroke();c.shadowBlur=0;
  c.fillStyle=color+"33";c.strokeStyle=color;c.lineWidth=3;c.beginPath();c.moveTo(x+w*.36,y+78);c.lineTo(x+w*.25,y+92);c.lineTo(x+w*.16,y+125);c.lineTo(x+w*.27,y+139);c.lineTo(x+w*.32,y+127);c.lineTo(x+w*.32,y+205);c.lineTo(x+w*.68,y+205);c.lineTo(x+w*.68,y+127);c.lineTo(x+w*.73,y+139);c.lineTo(x+w*.84,y+125);c.lineTo(x+w*.75,y+92);c.lineTo(x+w*.64,y+78);c.lineTo(x+w*.58,y+88);c.lineTo(x+w*.42,y+88);c.closePath();c.fill();c.stroke();
  rr(x+w*.68,y+62,74,62,12,dark,color);text(pos(p),x+w*.715,y+87,"900 20px Arial",white);text("MEVKİ",x+w*.715,y+105,"600 10px Arial",muted);
  text(name(p).toLocaleUpperCase("tr-TR"),x+w/2,y+255,"900 31px Arial",white,"center");text("PERFORMANS ÖZETİ",x+w/2,y+282,"600 15px Arial",color,"center");
  const stats=[["Rating",val(p.rating,2)],["Gol",p.goals],["Asist",p.assists],["Clean Sheet",p.cleanSheets],["Maç",p.played],["MVP",p.mvp||0]];
  stats.forEach((it,i)=>{const yy=y+319+i*30;text(it[0],x+28,yy,"600 16px Arial",muted);rr(x+118,yy-13,112,11,6,"#344056");const n=Number(it[1])||0,other=Number(p===a?metrics[i][2]:metrics[i][1])||0,mx=Math.max(1,n,other);rr(x+118,yy-13,112*n/mx,11,6,color);text(it[1],x+w-24,yy,"800 19px Arial",white,"right")});
  c.strokeStyle=color;c.lineWidth=3;c.beginPath();c.moveTo(x+25,y+h-64);c.lineTo(x+w-25,y+h-64);c.stroke();text("ORTALAMA RATING",x+25,y+h-35,"600 14px Arial",muted);text(val(p.rating,2),x+w-25,y+h-25,"900 30px Arial",color,"right");c.restore();
 };
 const cardY=320,cardW=360,cardH=560;drawShield(a,58,cardY,cardW,cardH,purple,"#130d2b");drawShield(b,606,cardY,cardW,cardH,cyan,"#082337");
 c.save();c.shadowColor="#c38cff";c.shadowBlur=24;c.fillStyle="#11152a";c.strokeStyle="#b56dff";c.lineWidth=5;c.beginPath();c.arc(W/2,cardY+240,54,0,Math.PI*2);c.fill();c.stroke();c.shadowBlur=0;text("VS",W/2,cardY+256,"italic 900 48px Arial",white,"center");c.restore();
 rr(48,920,928,380,26,"#0b1729ee","#42627c");rr(265,900,494,62,18,"#19253b","#a66cff");text("İSTATİSTİK KARŞILAŞTIRMASI",W/2,941,"900 27px Arial",white,"center");
 metrics.forEach((m,i)=>{const yy=978+i*48,va=Number(m[1])||0,vb=Number(m[2])||0,mx=maxes[i],track=350;text(val(m[1],m[3]),128,yy+8,"800 22px Arial",white,"right");rr(150,yy-12,track,17,9,"#26354b");rr(150,yy-12,track*va/mx,17,9,purple);rr(524,yy-12,track,17,9,"#26354b");rr(524,yy-12,track*vb/mx,17,9,cyan);text(val(m[2],m[3]),896,yy+8,"800 22px Arial",white,"left");text(m[0],W/2,yy+9,"700 16px Arial",muted,"center")});
 rr(54,1340,916,174,24,"#10162bee","#7c62a6");rr(700,1321,230,42,16,"#31204c","#b56dff");text("✺ AI ANALİZ",815,1349,"800 17px Arial",white,"center");text("TEKNİK DEĞERLENDİRME",88,1390,"900 25px Arial",white);
 wrap(review||"AI değerlendirmesi henüz oluşturulmadı.",88,1430,840,27,3,"600 18px Arial","#e2e8f4");
 text((teamBrand.name||"VENOM FC").toUpperCase()+"  ·  FC 27 MANAGER",W/2,1564,"700 17px Arial","#c3b1db","center");
 return await new Promise((resolve,reject)=>cv.toBlob(blob=>blob?resolve(blob):reject(new Error("Afiş görseli oluşturulamadı")),"image/jpeg",.94));
}

async function createReportJpeg({title,subtitle,players=[],metrics=[],charts=[],notes=[],heroPlayer=null,eyebrow="OYUNCU PERFORMANS RAPORU",portrait=false}){
 if(heroPlayer)return createVenomPlayerPerformancePoster({title,subtitle,metrics,heroPlayer,eyebrow});
 if(portrait)return createPortraitReportJpeg({title,subtitle,metrics,charts,notes,heroPlayer,eyebrow});
 const width=1600,pad=88,metricHeight=124,top=heroPlayer?430:350;
 const chartHeight=charts.reduce((n,c)=>n+(c.type==="groupedBar"?130+(c.labels||[]).length*(48+(c.series||[]).length*25):340),0);
 const height=top+Math.ceil(metrics.length/3)*metricHeight+chartHeight+players.length*68+notes.length*44+(heroPlayer?310:0)+130;
 const cv=document.createElement("canvas");cv.width=width;cv.height=height;
 const x=cv.getContext("2d"),accent=HEX.test(teamBrand.accent||"")?teamBrand.accent:"#a7f36b";
 const posCode=String(heroPlayer?.position||"").toUpperCase();
 const rolePalette=posCode==="GK"?["#8c70e8","#211a4a"]:/^(DEF|CB|LB|RB|LWB|RWB|SW)$/.test(posCode)?["#27c5a0","#092e32"]:/^(MID|CDM|CM|CAM|LM|RM|DM)$/.test(posCode)?["#5a9cff","#10264b"]:["#ff9b52","#492018"];
 const heroAccent=heroPlayer?rolePalette[0]:accent;
 const bg=x.createLinearGradient(0,0,width,height);bg.addColorStop(0,"#07111c");bg.addColorStop(.48,heroPlayer?rolePalette[1]:"#102633");bg.addColorStop(1,"#08131e");x.fillStyle=bg;x.fillRect(0,0,width,height);
 if(heroPlayer){const glow=x.createRadialGradient(1260,240,20,1260,240,650);glow.addColorStop(0,heroAccent+"55");glow.addColorStop(1,heroAccent+"00");x.fillStyle=glow;x.fillRect(760,0,840,720);x.strokeStyle=heroAccent+"20";x.lineWidth=3;for(let j=0;j<7;j++){x.beginPath();x.moveTo(850+j*125,0);x.lineTo(450+j*125,600);x.stroke();}}
 x.fillStyle=heroAccent;x.fillRect(0,0,width,14);
 const logo=teamBrand.logo?await loadImage(teamBrand.logo):null;if(logo){x.save();x.beginPath();x.arc(126,112,54,0,Math.PI*2);x.clip();x.drawImage(logo,72,58,108,108);x.restore()}
 x.textAlign="left";x.fillStyle="#f4f7f8";x.font="800 42px Arial";x.fillText(fitCanvasText(x,(teamBrand.name||"FC 27 PRO CLUB").toUpperCase(),1100),220,100);
 x.fillStyle="#9eb2bb";x.font="700 23px Arial";x.fillText(fitCanvasText(x,eyebrow,1100),220,145);x.fillStyle="#fff";x.font="800 62px Arial";x.fillText(fitCanvasText(x,title,heroPlayer?1030:1400),pad,245);
 x.fillStyle="#a9bbc2";x.font="600 27px Arial";x.fillText(fitCanvasText(x,subtitle||"",heroPlayer?1030:1400),pad,292);if(heroPlayer){drawPositionFootballer(x,1370,205,heroPlayer.position,heroAccent);x.fillStyle=heroAccent;x.font="800 21px Arial";x.textAlign="center";x.fillText(fitCanvasText(x,heroPlayer.position||"OYUNCU",190),1370,370)}let y=top;
 if(metrics.length){x.fillStyle="#f4f7f8";x.font="800 29px Arial";x.fillText("GENEL PERFORMANS",pad,y-22);metrics.forEach((m,i)=>{const col=i%3,row=Math.floor(i/3),xx=pad+col*475,yy=y+row*metricHeight;roundRect(x,xx,yy,440,100,18,"#17313d","#35515d");x.fillStyle="#a9bbc2";x.font="700 19px Arial";x.textAlign="left";x.fillText(String(m.label||"").toUpperCase(),xx+24,yy+36);x.fillStyle=m.color||heroAccent;x.font="800 42px Arial";x.fillText(fitCanvasText(x,String(m.value??"—"),390),xx+24,yy+80)});y+=Math.ceil(metrics.length/3)*metricHeight+30;}
 if(heroPlayer){
  const px=pad,py=y+4,pw=370,ph=252,rx=px+pw+28,rw=width-pad-rx;
  roundRect(x,px,py,pw,ph,22,"#102a36cc",heroAccent+"66");
  x.fillStyle="#f4f7f8";x.font="800 22px Arial";x.textAlign="left";x.fillText("MEVKİ YOĞUNLUĞU",px+24,py+34);
  const fieldX=px+24,fieldY=py+52,fieldW=pw-48,fieldH=ph-72;
  roundRect(x,fieldX,fieldY,fieldW,fieldH,12,"#0b463b","#7bd9a355");
  x.strokeStyle="#bcebd255";x.lineWidth=2;x.strokeRect(fieldX+10,fieldY+10,fieldW-20,fieldH-20);
  x.beginPath();x.moveTo(fieldX+10,fieldY+fieldH/2);x.lineTo(fieldX+fieldW-10,fieldY+fieldH/2);x.stroke();
  x.beginPath();x.arc(fieldX+fieldW/2,fieldY+fieldH/2,24,0,Math.PI*2);x.stroke();
  x.strokeRect(fieldX+fieldW*.28,fieldY+10,fieldW*.44,fieldH*.2);x.strokeRect(fieldX+fieldW*.28,fieldY+fieldH*.8,fieldW*.44,fieldH*.2);
  const dots={"GK":[.5,.91],"DEF":[.5,.73],"MID":[.5,.48],"FWD":[.5,.12],"CB":[.38,.76],"LCB":[.34,.76],"RCB":[.66,.76],"LB":[.14,.70],"RB":[.86,.70],"LWB":[.12,.60],"RWB":[.88,.60],"CDM":[.5,.59],"DM":[.5,.59],"CM":[.5,.48],"LCM":[.34,.48],"RCM":[.66,.48],"LM":[.14,.43],"RM":[.86,.43],"CAM":[.5,.34],"LW":[.16,.19],"RW":[.84,.19],"ST":[.5,.12],"CF":[.5,.23],"LF":[.32,.19],"RF":[.68,.19]};
  (heroPlayer.positions||[]).forEach((item,index)=>{const code=String(item.code||"").toUpperCase(),pt=dots[code];if(!pt)return;const xx=fieldX+pt[0]*fieldW,yy=fieldY+pt[1]*fieldH,rad=index===0?13:index===1?10:8;x.save();x.globalAlpha=index===0?1:index===1?.78:.56;x.fillStyle=heroAccent;x.shadowColor=heroAccent;x.shadowBlur=index===0?18:8;x.beginPath();x.arc(xx,yy,rad,0,Math.PI*2);x.fill();x.shadowBlur=0;x.fillStyle="#08131e";x.font="800 10px Arial";x.textAlign="center";x.fillText(code,xx,yy+3);x.restore();});
  x.fillStyle="#9eb2bb";x.font="600 12px Arial";x.textAlign="left";x.fillText("Kayıtlı mevki sırası · 1. / 2. / 3.",px+24,py+ph-9);
  roundRect(x,rx,py,rw,ph,22,"#102a36cc",heroAccent+"66");
  x.fillStyle=heroAccent;x.font="900 22px Arial";x.textAlign="left";x.fillText("TEKNİK DEĞERLENDİRME",rx+28,py+38);
  x.fillStyle="#dbe5e9";x.font="600 23px Arial";const words=String(heroPlayer.technicalReview||"Henüz yapay zekâ değerlendirmesi oluşturulmadı.").replace(/\*\*/g,"").split(/\s+/);let line="",ty=py+82,lines=0;
  for(const word of words){const test=line?line+" "+word:word;if(x.measureText(test).width>rw-56&&line){x.fillText(line,rx+28,ty);line=word;ty+=34;lines++;if(lines>=4)break;}else line=test;}
  if(lines<5&&line)x.fillText(fitCanvasText(x,line,rw-56),rx+28,ty);
  y+=ph+34;
 }
 charts.forEach(chart=>{x.textAlign="left";x.fillStyle="#f4f7f8";x.font="800 30px Arial";x.fillText(fitCanvasText(x,chart.title||"Performans grafiği",1400),pad,y+30);y+=58;const series=chart.series||[],labels=chart.labels||[];
 if(chart.type==="groupedBar"){const plotX=390,plotW=1040,rowH=48+series.length*25;labels.forEach((label,i)=>{const yy=y+i*rowH;x.fillStyle="#dbe5e9";x.font="700 21px Arial";x.textAlign="right";x.fillText(fitCanvasText(x,label,270),plotX-28,yy+27);series.forEach((s,j)=>{const val=Math.max(0,Number(s.values?.[i])||0),max=Number(chart.scaleMax)||Number(chart.maxValues?.[i])||Math.max(1,...series.map(z=>Number(z.values?.[i])||0)),trackW=plotW*.84,w=val>0?Math.max(4,Math.min(trackW,val/max*trackW)):0,by=yy+j*25;roundRect(x,plotX,by,trackW,16,8,"#263b46","#263b46");if(w)roundRect(x,plotX,by,w,16,8,s.color||accent,s.color||accent);x.fillStyle="#f4f7f8";x.textAlign="left";x.font="700 18px Arial";x.fillText(val.toFixed(chart.digits??0),plotX+trackW+18,by+15)})});y+=labels.length*rowH+24;
 }else{const left=150,right=1435,topY=y+12,bottom=y+245,plotH=bottom-topY,plotW=right-left;[0,2.5,5,7.5,10].forEach(v=>{const yy=bottom-v/10*plotH;x.strokeStyle="#29414d";x.lineWidth=2;x.beginPath();x.moveTo(left,yy);x.lineTo(right,yy);x.stroke();x.fillStyle="#9eb2bb";x.font="600 16px Arial";x.textAlign="right";x.fillText(v.toFixed(1),left-18,yy+6)});series.forEach(s=>{const vals=s.values||[];x.strokeStyle=s.color||accent;x.lineWidth=7;x.lineJoin="round";x.lineCap="round";x.beginPath();vals.forEach((v,i)=>{const xx=left+(labels.length<2?0:i*plotW/(labels.length-1)),yy=bottom-Math.max(0,Math.min(10,Number(v)||0))/10*plotH;i?x.lineTo(xx,yy):x.moveTo(xx,yy)});x.stroke();vals.forEach((v,i)=>{const xx=left+(labels.length<2?0:i*plotW/(labels.length-1)),yy=bottom-Math.max(0,Math.min(10,Number(v)||0))/10*plotH;x.fillStyle=s.color||accent;x.beginPath();x.arc(xx,yy,9,0,Math.PI*2);x.fill();x.fillStyle="#f4f7f8";x.font="700 17px Arial";x.textAlign="center";x.fillText(Number(v).toFixed(1),xx,yy-18)})});labels.forEach((label,i)=>{const xx=left+(labels.length<2?0:i*plotW/(labels.length-1));x.fillStyle="#c0cdd2";x.font="600 16px Arial";x.textAlign="center";x.fillText(fitCanvasText(x,label,110),xx,bottom+30)});y+=300;}
 let lx=pad;series.forEach(s=>{x.fillStyle=s.color||accent;x.fillRect(lx,y,18,18);x.fillStyle="#dbe5e9";x.textAlign="left";x.font="600 18px Arial";x.fillText(fitCanvasText(x,s.name||"Seri",300),lx+28,y+16);lx+=Math.min(470,x.measureText(s.name||"Seri").width+90)});y+=48;});
 players.forEach(p=>{roundRect(x,pad,y,width-pad*2,58,14,"#142e3a","#35515d");x.fillStyle="#fff";x.textAlign="left";x.font="700 23px Arial";x.fillText(fitCanvasText(x,p.name||"",900),pad+28,y+38);x.fillStyle=p.color||accent;x.textAlign="right";x.font="700 22px Arial";x.fillText(fitCanvasText(x,p.value||"",400),width-pad-28,y+38);y+=68});
 notes.forEach(note=>{x.textAlign="left";x.fillStyle="#a9bbc2";x.font="600 19px Arial";x.fillText(fitCanvasText(x,note,1400),pad,y+24);y+=44});
 x.textAlign="center";x.fillStyle="#8299a3";x.font="600 18px Arial";x.fillText((teamBrand.name||"FC 27 PRO CLUB").toUpperCase()+"  •  FC 27 MANAGER",width/2,height-32);return jpegBlobOf(cv);
}
function heroAccentForPoster(position){const p=String(position||"").toUpperCase();return p==="GK"?"#8c70e8":/^(DEF|CB|LB|RB|LWB|RWB|SW)$/.test(p)?"#27c5a0":/^(MID|CDM|CM|CAM|LM|RM|DM)$/.test(p)?"#5a9cff":"#ff9b52"}
function playerAggregates(rows){const m=new Map();for(const r of rows){if(r.played===false)continue;const t=m.get(r.player_id)||{m:new Set(),g:0,a:0,r:[]};if(r.match_id!==null)t.m.add(r.match_id);t.g+=r.goals||0;t.a+=r.assists||0;if(r.rating!==null)t.r.push(Number(r.rating));m.set(r.player_id,t)}return m}
const ovrOf=t=>t&&t.r.length?Math.round(t.r.reduce((a,b)=>a+b,0)/t.r.length*10):null;
const tierOf=o=>o===null?"none":o>=75?"gold":o>=65?"silver":"bronze";
function playerCardsHtml(list,agg,manager){
  return `<div class="panel players-panel"><div class="row-between"><h3>Takım oyuncuları</h3><span class="muted small">${list.length} oyuncu</span></div><div class="pcard-grid">${list.map(p=>{
    const t=agg.get(p.id),ovr=ovrOf(t),pos=p.first_position||p.position||"—",prefs=[p.first_position||p.position,p.second_position,p.third_position].filter(Boolean).join(" · ")||"Mevki yok";
    return `<article class="pcard tier-${tierOf(ovr)}">${p.role!=="player"?`<span class="pcard-role">${p.role==="captain"?"KAPTAN":"YRD. KAPTAN"}</span>`:""}<div class="pcard-top"><div class="pcard-ovr"><b>${ovr??"—"}</b><span>${escapeHtml(pos)}</span></div><div class="pcard-avatar">${escapeHtml(playerInitials(p))}${p.shirt_number!=null?`<i>#${escapeHtml(p.shirt_number)}</i>`:""}</div></div><h4>${escapeHtml(p.display_name||"Oyuncu")}</h4><p class="pcard-user">${p.username?"@"+escapeHtml(p.username):"—"}</p><p class="pcard-prefs">${escapeHtml(prefs)}</p><div class="pcard-stats"><div><b>${t?t.m.size:0}</b><span>MAÇ</span></div><div><b>${t?t.g:0}</b><span>GOL</span></div><div><b>${t?t.a:0}</b><span>AST</span></div></div><div class="pcard-actions"><button class="action-btn" data-card-png="${p.id}">Kart indir</button>${manager?`<button class="action-btn" data-edit-player="${p.id}">Düzenle</button><button type="button" class="action-btn" data-license-player="${p.id}">Lisans</button><button class="delete-btn" data-delete-player="${p.id}">Hesabı sil</button>`:""}</div></article>`;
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
  const savedResult=tournamentResult(comp.note);
  const result=savedResult||{code:comp.status==="completed"?"participated":"group_stage",label:comp.status==="completed"?"TURNUVA TAMAMLANDI":"GRUP AŞAMASI"};
  const stage=result.code||"group_stage";
  const stageNames={group_stage:"GRUP AŞAMASI",round16:"SON 16",quarter_final:"ÇEYREK FİNAL",semi_final:"YARI FİNAL",final:"FİNAL",finalist:"FİNALİST",runner_up:"İKİNCİ",champion:"ŞAMPİYON",participated:"TURNUVA TAMAMLANDI"};
  const title=stageNames[stage]||String(result.label||"TURNUVA").toLocaleUpperCase("tr-TR");
  const sub={group_stage:"YOLCULUK DEVAM EDİYOR",round16:"ELEME TURU",quarter_final:"SON 8",semi_final:"SON 4",final:"BÜYÜK FİNAL",finalist:"FİNAL SAHNESİ",runner_up:"KÜRSÜDE",champion:"ZAFER VENOM FC'NİN",participated:"TURNUVA YOLCULUĞU"}[stage]||"VENOM FC · TURNUVA";
  const champion=stage==="champion",accent=champion?"#d9b66f":"#b77be8",accent2=champion?"#f1d99c":"#e0c3f6";
  const allMatches=(matches||[]).slice().sort((a,b)=>new Date(a.match_date||0)-new Date(b.match_date||0));
  const played=allMatches.filter(m=>m.goals_for!==null&&m.goals_for!==undefined&&m.goals_against!==null&&m.goals_against!==undefined);
  const wins=played.filter(m=>Number(m.goals_for)>Number(m.goals_against)).length;
  const draws=played.filter(m=>Number(m.goals_for)===Number(m.goals_against)).length;
  const losses=played.length-wins-draws;
  const gf=played.reduce((n,m)=>n+Number(m.goals_for||0),0),ga=played.reduce((n,m)=>n+Number(m.goals_against||0),0),gd=gf-ga,pts=wins*3+draws;
  const W=1080,rowH=150,matchTop=790,footerTop=matchTop+Math.max(1,allMatches.length)*rowH+34,H=footerTop+220;
  const playerLabel=id=>{const p=(roster||[]).find(r=>String(r.id)===String(id));return p?(p.display_name||p.username||"Oyuncu"):"Oyuncu"};
  const statsForMatch=m=>(statRows||[]).filter(st=>String(st.match_id)===String(m.id));
  const matchMvp=m=>statsForMatch(m).filter(st=>st.rating!==null&&st.rating!==undefined).sort((a,b)=>Number(b.rating)-Number(a.rating))[0]||null;
  const cv=document.createElement("canvas");cv.width=W;cv.height=H;const x=cv.getContext("2d");
  const bg=x.createLinearGradient(0,0,W,H);bg.addColorStop(0,"#07070d");bg.addColorStop(.42,"#171020");bg.addColorStop(1,"#05060a");x.fillStyle=bg;x.fillRect(0,0,W,H);
  const glow=x.createRadialGradient(540,370,15,540,370,650);glow.addColorStop(0,"#8d4ac044");glow.addColorStop(.65,"#4d286522");glow.addColorStop(1,"#08070d00");x.fillStyle=glow;x.fillRect(0,0,W,Math.min(H,1000));
  for(let side=0;side<2;side++){const sx=side?1000:80,g=x.createRadialGradient(sx,150,4,sx,150,290);g.addColorStop(0,"#f5eaff55");g.addColorStop(1,"#b78bd000");x.fillStyle=g;x.fillRect(sx-280,0,560,650)}
  x.fillStyle=accent;x.fillRect(0,0,W,8);x.fillRect(0,H-8,W,8);x.strokeStyle="#d9c9e333";x.lineWidth=2;x.strokeRect(32,32,W-64,H-64);
  const logo=teamBrand.logo?await loadImage(teamBrand.logo):null;
  if(logo){x.save();x.shadowColor=accent+"88";x.shadowBlur=22;x.beginPath();x.arc(112,112,55,0,Math.PI*2);x.fillStyle="#110d18";x.fill();x.lineWidth=3;x.strokeStyle=accent;x.stroke();x.beginPath();x.arc(112,112,49,0,Math.PI*2);x.clip();x.drawImage(logo,63,63,98,98);x.restore()}
  x.textAlign="left";x.fillStyle="#fbf8ff";x.font="900 40px Arial";x.fillText(fitCanvasText(x,(teamBrand.name||"VENOM FC").toUpperCase(),620),190,105);
  x.fillStyle="#a99daf";x.font="700 17px Arial";x.fillText("OFFICIAL CLUB  /  TOURNAMENT",192,137);
  x.textAlign="right";x.fillStyle="#c7b5d4";x.font="700 16px Arial";x.fillText("TOURNAMENT ARCHIVE",1000,100);
  if(logo){x.save();x.globalAlpha=.075;x.translate(540,385);x.drawImage(logo,-250,-250,500,500);x.restore()}
  x.textAlign="center";x.fillStyle=accent;x.font="800 22px Arial";x.fillText(sub,540,245);
  x.fillStyle="#fff";x.shadowColor=accent+"aa";x.shadowBlur=24;x.font="900 78px Arial";x.fillText(fitCanvasText(x,title,960),540,355);x.shadowBlur=0;
  x.fillStyle="#d8cddd";x.font="700 28px Arial";x.fillText(fitCanvasText(x,comp.title||"TURNUVA",900),540,414);
  const startDate=comp.starts_at?new Date(comp.starts_at):null,endDate=comp.ended_at?new Date(comp.ended_at):null;
  const fmtDate=d=>d&&Number.isFinite(d.getTime())?d.toLocaleDateString("tr-TR",{day:"2-digit",month:"long",year:"numeric"}):"";
  const dateText=startDate?(fmtDate(startDate)+(endDate&&fmtDate(endDate)!==fmtDate(startDate)?"  —  "+fmtDate(endDate):"")):"TARİH BELİRLENMEDİ";
  roundRect(x,455,330,560,48,16,"#ffffff12",accent+"77");x.fillStyle="#eadcf4";x.font="800 19px Arial";x.fillText("◷  "+dateText,540,486);
  // Classic tournament table: played, wins, draws, losses.
  roundRect(x,64,535,952,190,22,"#100e17","#735687");
  x.textAlign="left";x.fillStyle=accent2;x.font="800 20px Arial";x.fillText("VENOM FC  ·  TURNUVA ÖZETİ",96,575);
  const summaryCols=[["O",played.length],["G",wins],["B",draws],["M",losses]];
  summaryCols.forEach(([label,value],i)=>{
    const cx=205+i*223;
    if(i>0){x.strokeStyle="#ffffff20";x.lineWidth=1;x.beginPath();x.moveTo(94+i*223,600);x.lineTo(94+i*223,704);x.stroke()}
    x.textAlign="center";x.fillStyle=accent;x.font="900 23px Arial";x.fillText(label,cx,632);
    x.fillStyle="#fff";x.font="900 54px Arial";x.fillText(String(value),cx,696);
  });
  x.textAlign="left";x.fillStyle=accent2;x.font="900 21px Arial";x.fillText("TURNUVA MAÇLARI",72,760);
  x.textAlign="right";x.fillStyle="#9f94a8";x.font="700 14px Arial";x.fillText(allMatches.length+" MAÇIN TAMAMI",1008,760);
  if(!allMatches.length){roundRect(x,64,matchTop,952,66,12,"#ffffff08","#ffffff1c");x.textAlign="center";x.fillStyle="#c7b5d4";x.font="700 20px Arial";x.fillText("Bu organizasyona henüz maç eklenmemiş.",540,matchTop+42)}
  allMatches.forEach((m,i)=>{
    const y=matchTop+i*rowH,hasScore=m.goals_for!==null&&m.goals_for!==undefined&&m.goals_against!==null&&m.goals_against!==undefined;
    const rows=statsForMatch(m),scorers=rows.filter(st=>Number(st.goals||0)>0).sort((a,b)=>Number(b.goals||0)-Number(a.goals||0)),assisters=rows.filter(st=>Number(st.assists||0)>0).sort((a,b)=>Number(b.assists||0)-Number(a.assists||0)),best=matchMvp(m);
    roundRect(x,64,y,952,138,14,i%2?"#ffffff08":"#ffffff0d","#ffffff28");
    x.textAlign="left";x.fillStyle=accent;x.font="900 16px Arial";x.fillText("MAÇ "+String(i+1).padStart(2,"0"),88,y+27);
    x.fillStyle="#f8f5fb";x.font="900 25px Arial";x.fillText(fitCanvasText(x,m.opponent||"Rakip belirtilmedi",455),88,y+59);
    x.fillStyle="#bfb2c9";x.font="700 16px Arial";const d=m.match_date?new Date(m.match_date):null;x.fillText(d&&Number.isFinite(d.getTime())?d.toLocaleDateString("tr-TR",{day:"2-digit",month:"short",year:"numeric"}):"Tarih yok",590,y+27);
    x.textAlign="right";x.fillStyle=hasScore?"#fff":"#bca8ca";x.font="900 32px Arial";x.fillText(hasScore?String(m.goals_for)+" – "+String(m.goals_against):"VS",984,y+59);
    const names=(list,kind)=>list.length?list.map(st=>playerLabel(st.player_id)+" "+Number(st[kind]||0)+(kind==="goals"?"G":"A")).join(", "):"—";
    x.textAlign="left";x.font="800 16px Arial";x.fillStyle="#e2cef2";x.fillText("GOL: "+fitCanvasText(x,names(scorers,"goals"),890),88,y+91);
    x.fillStyle="#cbb8dc";x.fillText("ASİST: "+fitCanvasText(x,names(assisters,"assists"),890),88,y+116);
    x.textAlign="right";x.fillStyle=accent2;x.font="900 16px Arial";x.fillText("MVP: "+fitCanvasText(x,best?playerLabel(best.player_id)+" · "+Number(best.rating).toFixed(1):"—",890),984,y+116);
  });
  roundRect(x,64,footerTop,952,140,18,"#171020",accent+"88");
  x.textAlign="left";x.fillStyle=accent2;x.font="800 17px Arial";x.fillText("🏆 TURNUVA MVP",92,footerTop+39);
  x.fillStyle="#fff";x.font="900 29px Arial";x.fillText(fitCanvasText(x,mvp?(mvp.display_name||mvp.username||"Oyuncu"):"MVP BELİRLENMEDİ",600),92,footerTop+83);
  x.textAlign="right";x.fillStyle=accent2;x.font="900 35px Arial";x.fillText(mvpRank&&Number.isFinite(Number(mvpRank.avg))?Number(mvpRank.avg).toFixed(2):"—",984,footerTop+78);
  x.fillStyle="#a99daf";x.font="700 13px Arial";x.fillText("ORT. RATING  ·  "+(mvpRank?.count||0)+" MAÇ",984,footerTop+105);
  x.textAlign="center";x.fillStyle="#a99daf";x.font="700 14px Arial";x.fillText("VENOM FC  /  OFFICIAL TOURNAMENT RECORD",540,H-42);
  return blobOf(cv);
}

async function createResultPosterPng(match,roster,statRows){
  const cv=document.createElement("canvas");cv.width=1080;cv.height=1350;const x=cv.getContext("2d"),accent="#c026ff",gf=match.goals_for,ga=match.goals_against;
  const typeNames={league:"LİG",tournament:"TURNUVA",training:"ANTRENMAN"},word=gf>ga?"GALİBİYET":gf<ga?"MAĞLUBİYET":"BERABERLİK",wc=gf>ga?"#e9baff":gf<ga?"#ff8f8f":"#ffd27a",nameOf=id=>{const p=roster.find(r=>r.id===id);return p?(p.display_name||p.username||"Oyuncu"):"Oyuncu"};
  const bg=x.createLinearGradient(0,0,1080,1350);bg.addColorStop(0,"#090611");bg.addColorStop(.55,"#21152f");bg.addColorStop(1,"#0b0712");x.fillStyle=bg;x.fillRect(0,0,1080,1350);
  const glow=x.createRadialGradient(540,330,10,540,330,520);glow.addColorStop(0,accent+"44");glow.addColorStop(1,accent+"00");x.fillStyle=glow;x.fillRect(0,0,1080,900);
  const logo=teamBrand.logo?await loadImage(teamBrand.logo):null;let tx=64;
  if(logo){x.save();x.beginPath();x.arc(106,98,42,0,Math.PI*2);x.clip();x.drawImage(logo,64,56,84,84);x.restore();tx=168}
  x.textAlign="left";x.fillStyle="#f5f8f6";x.font="800 34px Arial";x.fillText(fitCanvasText(x,(teamBrand.name||"FC 27 PRO CLUB").toUpperCase(),560),tx,110);
  roundRect(x,786,64,230,46,18,"#30203e");x.fillStyle="#e9baff";x.font="800 20px Arial";x.textAlign="center";x.fillText(typeNames[match.match_type]||"MAÇ",901,93);
  x.fillStyle="#e9baff";x.font="800 26px Arial";x.fillText("MAÇ SONUCU",540,290);x.fillStyle=wc;x.font="800 62px Arial";x.fillText(word,540,360);
  x.fillStyle="#fff";x.font="800 230px Arial";x.fillText(`${gf} – ${ga}`,540,610);
  x.font="700 34px Arial";x.fillStyle="#f5f8f6";x.fillText(fitCanvasText(x,(teamBrand.name||"TAKIMIMIZ").toUpperCase(),400),300,700);x.fillText(fitCanvasText(x,String(match.opponent||"Rakip").toUpperCase(),400),780,700);
  x.fillStyle="#f1e8ff";x.font="600 24px Arial";x.fillText(`${displayDateTime(match.match_date)}${match.competition?"   ·   "+match.competition:""}`,540,760);
  roundRect(x,64,820,952,430,28,"#241831","#49345d");
  const played=(statRows||[]).filter(r=>r.played!==false),goals=played.filter(r=>r.goals>0).sort((a,b)=>b.goals-a.goals).slice(0,4),assists=played.filter(r=>r.assists>0).sort((a,b)=>b.assists-a.assists).slice(0,4),rated=played.filter(r=>r.rating!==null).sort((a,b)=>b.rating-a.rating)[0];
  const col=(title,rows,key,left,right,unit)=>{x.textAlign="left";x.fillStyle="#e9baff";x.font="800 22px Arial";x.fillText(title,left,876);x.font="700 26px Arial";if(!rows.length){x.fillStyle="#e4d9f2";x.fillText("—",left,930)}rows.forEach((r,i)=>{const y=930+i*52;x.fillStyle="#f5f8f6";x.textAlign="left";x.fillText(fitCanvasText(x,nameOf(r.player_id),right-left-110),left,y);x.fillStyle="#e9baff";x.textAlign="right";x.fillText(`${r[key]} ${unit}`,right,y)})};
  col("GOLLER",goals,"goals",96,500,"gol");col("ASİSTLER",assists,"assists",580,984,"ast");
  if(rated){x.strokeStyle="#49345d";x.lineWidth=2;x.beginPath();x.moveTo(96,1170);x.lineTo(984,1170);x.stroke();x.textAlign="left";x.fillStyle="#f1e8ff";x.font="700 20px Arial";x.fillText("MAÇIN EN YÜKSEK RATİNGİ",96,1214);x.fillStyle="#f5f8f6";x.font="800 28px Arial";x.textAlign="right";x.fillText(`${nameOf(rated.player_id)}   ${Number(rated.rating).toFixed(1)}`,984,1214)}
  x.textAlign="center";x.fillStyle="#eee5ff";x.font="700 19px Arial";x.fillText((teamBrand.name||"FC 27 PRO CLUB").toUpperCase()+"  ·  MAÇ AFİŞİ",540,1306);
  return blobOf(cv);
}

let tacticsBoardState={id:null,title:"Yeni Taktik",category:"Hücum",formation:"4-2-3-1",players:[],arrows:[]};
let tacticsBoardMembers=[];
let tacticsBoardCanEdit=false;
let tacticsArrowMode=false;
let tacticsDrag=null;
function tacticsEscape(v){return String(v??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));}
function tacticsBoardHtml(){
 const p=tacticsBoardState.players||[],ar=tacticsBoardState.arrows||[];
 const pitchLines='<svg class="tactics-pitch-markings" viewBox="0 0 100 160" preserveAspectRatio="none" aria-hidden="true"><rect x="2" y="2" width="96" height="156"/><line x1="2" y1="80" x2="98" y2="80"/><circle cx="50" cy="80" r="12"/><circle cx="50" cy="80" r="1"/><rect x="20" y="2" width="60" height="22"/><rect x="36" y="2" width="28" height="8"/><path d="M39 24 Q50 34 61 24"/><rect x="20" y="136" width="60" height="22"/><rect x="36" y="150" width="28" height="8"/><path d="M39 136 Q50 126 61 136"/></svg>';
 return `<div class="panel tactics-board-panel">
 <div class="tactics-board-toolbar"><div><p class="eyebrow">VENOM FC · ORGANİZASYON PLANI</p><h3>Taktik Tahtası</h3><p class="muted small">Oyuncuları sahaya sürükle, koşu ve pas yollarını çiz.</p></div>
 <div class="tactics-board-actions"><button class="action-btn green" id="tactics-share">WhatsApp / Paylaş</button><button class="action-btn" id="tactics-download">PNG indir</button>${tacticsBoardCanEdit?`<button class="action-btn" id="tactics-new">＋ Yeni</button><button class="action-btn green" id="tactics-save">Kaydet</button>`:""}</div></div>
 <div class="tactics-board-controls"><label>Taktik seç<select id="tactics-load"><option value="">Kayıtlı taktik seç</option></select></label><label>Taktik adı<input id="tactics-title" maxlength="60" value="${tacticsEscape(tacticsBoardState.title)}" ${tacticsBoardCanEdit?"":"disabled"}></label><label>Organizasyon türü<select id="tactics-category" ${tacticsBoardCanEdit?"":"disabled"}>${["Hücum","Savunma","Korner hücum","Korner savunma","Serbest vuruş","Taç","Özel","Kadro"].map(x=>`<option ${x===tacticsBoardState.category?"selected":""}>${x}</option>`).join("")}</select></label></div>
 <div class="tactics-add-player">${tacticsBoardCanEdit?`<label>Takım oyuncusu<select id="tactics-member"><option value="">Oyuncu seç</option>${tacticsBoardMembers.map(x=>`<option value="${x.id}">${tacticsEscape(x.display_name||x.username||"Oyuncu")}</option>`).join("")}</select></label><button class="action-btn" id="tactics-add">＋ Sahaya ekle</button><span class="muted small">Oyuncuyu basılı tutup sürükle.</span>`:'<span class="muted small">Görüntüleme modu · Taktikleri yalnızca takım yöneticileri düzenleyebilir.</span>'}</div>
 <div class="tactics-field-wrap"><div class="tactics-field" id="tactics-field">${pitchLines}<svg class="tactics-arrows" id="tactics-arrows" viewBox="0 0 1000 1600" preserveAspectRatio="none"><defs><marker id="tactics-arrowhead" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="#ffe18a"/></marker></defs>${ar.map(v=>`<line x1="${v.x1*10}" y1="${v.y1*16}" x2="${v.x2*10}" y2="${v.y2*16}" marker-end="url(#tactics-arrowhead)" class="tactics-arrow-line"/>`).join("")}</svg>
 ${p.map((v,i)=>`<div class="tactics-token ${v.team==="opponent"?"opponent":""}" data-index="${i}" style="left:${v.x}%;top:${v.y}%"><span>${v.team==="opponent"?"R":i+1}</span><b>${tacticsEscape(v.name)}</b>${tacticsBoardCanEdit?`<button type="button" class="tactics-token-remove" data-remove="${i}" aria-label="Oyuncuyu kaldır">×</button>`:""}</div>`).join("")}
 </div></div>
 <div class="tactics-drawing-tools">${tacticsBoardCanEdit?`<button class="action-btn" id="tactics-arrow-toggle">${tacticsArrowMode?"✓ Ok çizimini bitir":"↗ Ok / koşu yolu çiz"}</button><button class="action-btn" id="tactics-clear-arrows">Çizgileri temizle</button><button class="action-btn" id="tactics-add-opponent">＋ Rakip oyuncu ekle</button>`:'<span class="muted small">Çizim araçları yalnızca yöneticilere açıktır.</span>'}</div>
 <div class="tactics-board-footer"><span>${p.filter(v=>v.team!=="opponent").length} takım · ${p.filter(v=>v.team==="opponent").length} rakip · ${ar.length} çizim</span><span>${tacticsBoardCanEdit?"Değişikliklerden sonra Kaydet'e bas.":"Salt okunur"}</span></div></div>
 <div class="panel tactics-saved-panel"><div class="row-between"><h3>Kayıtlı organizasyonlar</h3><span class="muted small">Kadro Hazırla kayıtları da burada görünür</span></div><div id="tactics-saved-list" class="tactics-saved-list">Yükleniyor…</div></div>`;
}
async function renderTacticsBoard(){
 const content=$("page-content");tacticsBoardCanEdit=["captain","assistant"].includes(currentProfile?.role);
 const [membersRes,tacticsRes]=await Promise.all([
 db.from("profiles").select("id,display_name,username").eq("status","approved").order("display_name",{ascending:true}),
 db.from("team_tactics").select("id,title,category,formation,players,arrows,updated_at").order("updated_at",{ascending:false})
 ]);
 if(membersRes.error){content.innerHTML=`<div class="empty">${tacticsEscape(membersRes.error.message)}</div>`;return}
 if(tacticsRes.error){content.innerHTML=`<div class="panel"><h3>Taktik tahtası kurulumu gerekiyor</h3><p class="muted">Taktiklerin takım genelinde kaydedilebilmesi için Supabase SQL migration dosyasını çalıştırmalısın.</p><p class="small muted">${tacticsEscape(tacticsRes.error.message)}</p></div>`;return}
 tacticsBoardMembers=membersRes.data||[];
 const saved=tacticsRes.data||[];
 if(!tacticsBoardState.id&&saved.length){const first=saved[0];tacticsBoardState={id:first.id,title:first.title,category:first.category||"Hücum",formation:first.formation||"Serbest",players:first.players||[],arrows:first.arrows||[]};}
 content.innerHTML=tacticsBoardHtml();
 const load=$("tactics-load");saved.forEach(t=>{const o=document.createElement("option");o.value=t.id;o.textContent=(t.category||"Taktik")+" · "+t.title;load.append(o)});load.value=tacticsBoardState.id||"";

 async function tacticsCreateShareImage(){
  const W=1200,H=1920,cv=document.createElement("canvas");cv.width=W;cv.height=H;const ctx=cv.getContext("2d");
  ctx.fillStyle="#101a22";ctx.fillRect(0,0,W,H);ctx.fillStyle="#d6ffad";ctx.font="bold 38px Arial";ctx.fillText("VENOM FC",64,85);
  ctx.fillStyle="#fff";ctx.font="bold 58px Arial";ctx.fillText((tacticsBoardState.title||"Taktik").slice(0,30),64,165);
  ctx.fillStyle="#a9b8b1";ctx.font="30px Arial";ctx.fillText((tacticsBoardState.category||"Taktik")+" · "+(tacticsBoardState.players||[]).length+" oyuncu",64,220);
  const x=70,y=285,w=1060,h=1500,g=ctx.createLinearGradient(x,y,x+w,y+h);g.addColorStop(0,"#286b48");g.addColorStop(1,"#17452f");ctx.fillStyle=g;ctx.fillRect(x,y,w,h);
  ctx.strokeStyle="#d5f0d477";ctx.lineWidth=5;ctx.strokeRect(x+25,y+25,w-50,h-50);ctx.beginPath();ctx.moveTo(W/2,y+25);ctx.lineTo(W/2,y+h-25);ctx.stroke();ctx.beginPath();ctx.arc(W/2,y+h/2,145,0,Math.PI*2);ctx.stroke();ctx.strokeRect(x+280,y+25,500,210);ctx.strokeRect(x+280,y+h-235,500,210);
  (tacticsBoardState.arrows||[]).forEach(v=>{const sx=x+v.x1/100*w,sy=y+v.y1/100*h,ex=x+v.x2/100*w,ey=y+v.y2/100*h,ang=Math.atan2(ey-sy,ex-sx);ctx.strokeStyle="#ffe18a";ctx.fillStyle="#ffe18a";ctx.lineWidth=9;ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(ex,ey);ctx.stroke();ctx.beginPath();ctx.moveTo(ex,ey);ctx.lineTo(ex-30*Math.cos(ang-.45),ey-30*Math.sin(ang-.45));ctx.lineTo(ex-30*Math.cos(ang+.45),ey-30*Math.sin(ang+.45));ctx.closePath();ctx.fill()});
  (tacticsBoardState.players||[]).forEach((p,i)=>{const px=x+p.x/100*w,py=y+p.y/100*h;ctx.shadowColor="#0009";ctx.shadowBlur=15;ctx.fillStyle="#10251f";ctx.beginPath();ctx.arc(px,py,48,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle="#d6ffad";ctx.lineWidth=5;ctx.stroke();ctx.fillStyle="#d6ffad";ctx.font="bold 34px Arial";ctx.textAlign="center";ctx.fillText(String(i+1),px,py+12);ctx.fillStyle="#fff";ctx.font="bold 25px Arial";ctx.fillText(String(p.name||"Oyuncu").slice(0,17),px,py+83)});
  ctx.textAlign="left";ctx.fillStyle="#a9b8b1";ctx.font="24px Arial";ctx.fillText("FC 27 PRO CLUB · TAKTİK TAHTASI",64,1850);return await new Promise(resolve=>cv.toBlob(resolve,"image/png"));
 }
 $("tactics-download").addEventListener("click",async()=>{try{const blob=await tacticsCreateShareImage();if(!blob)throw Error("Görsel oluşturulamadı");const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=(tacticsBoardState.title||"venom-taktik").replace(/[^a-z0-9-_]/gi,"-")+".png";link.click();setTimeout(()=>URL.revokeObjectURL(url),1500);toast("Taktik görseli indirildi.");}catch(e){toast("Görsel oluşturulamadı: "+e.message)}});
 $("tactics-share").addEventListener("click",async()=>{try{const blob=await tacticsCreateShareImage();if(!blob)throw Error("Görsel oluşturulamadı");const file=new File([blob],(tacticsBoardState.title||"venom-taktik")+".png",{type:"image/png"});if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]})))await navigator.share({files:[file],title:tacticsBoardState.title||"Venom FC taktiği",text:(tacticsBoardState.category||"Taktik")+" · Venom FC"});else{const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download="venom-taktik.png";link.click();setTimeout(()=>URL.revokeObjectURL(url),1500);toast("Paylaşım desteklenmiyor; PNG indirildi. WhatsApp'a ekleyebilirsin.");}}catch(e){if(e.name!=="AbortError")toast("Paylaşım açılamadı: "+e.message)}});
 $("tactics-saved-list").innerHTML=saved.length?saved.map(t=>`<button class="tactics-saved-item" data-open-tactic="${t.id}"><span><b>${tacticsEscape(t.title)}</b><small>${tacticsEscape(t.category||"Taktik")} · ${(t.players||[]).length} oyuncu</small></span><span>›</span></button>`).join(""):'<div class="empty">Henüz kaydedilmiş taktik yok.</div>';
 load.addEventListener("change",()=>{const t=saved.find(x=>x.id===load.value);if(!t)return;tacticsBoardState={id:t.id,title:t.title,category:t.category||"Hücum",formation:t.formation||"Serbest",players:t.players||[],arrows:t.arrows||[]};tacticsArrowMode=false;renderTacticsBoard()});
 document.querySelectorAll("[data-open-tactic]").forEach(b=>b.addEventListener("click",()=>{const t=saved.find(x=>x.id===b.dataset.openTactic);if(!t)return;tacticsBoardState={id:t.id,title:t.title,category:t.category||"Hücum",formation:t.formation||"Serbest",players:t.players||[],arrows:t.arrows||[]};renderTacticsBoard()}));
 if(!tacticsBoardCanEdit)return;
 $("tactics-title").addEventListener("input",e=>tacticsBoardState.title=e.target.value);
 $("tactics-category").addEventListener("change",e=>tacticsBoardState.category=e.target.value);
 $("tactics-new").addEventListener("click",()=>{tacticsBoardState={id:null,title:"Yeni Taktik",category:"Hücum",formation:"Serbest",players:[],arrows:[]};tacticsArrowMode=false;renderTacticsBoard()});
 $("tactics-add").addEventListener("click",()=>{const id=$("tactics-member").value,member=tacticsBoardMembers.find(x=>x.id===id);if(!member)return toast("Önce oyuncu seç.");if(tacticsBoardState.players.some(p=>p.id===id))return toast("Bu oyuncu zaten sahada.");tacticsBoardState.players.push({id,name:member.display_name||member.username||"Oyuncu",x:50,y:Math.min(90,15+tacticsBoardState.players.length*6)});renderTacticsBoard()});
 $("tactics-add-opponent").addEventListener("click",()=>{const n=tacticsBoardState.players.filter(p=>p.team==="opponent").length+1;tacticsBoardState.players.push({id:"opponent-"+Date.now()+"-"+n,name:"Rakip "+n,team:"opponent",x:50,y:Math.max(8,Math.min(92,25+n*7))});renderTacticsBoard()});
 
 $("tactics-arrow-toggle").addEventListener("click",()=>{tacticsArrowMode=!tacticsArrowMode;const field=$("tactics-field");field.classList.toggle("drawing",tacticsArrowMode);$("tactics-arrow-toggle").textContent=tacticsArrowMode?"✓ Ok çiziliyor":"↗ Ok çiz";});
 $("tactics-clear-arrows").addEventListener("click",()=>{tacticsBoardState.arrows=[];renderTacticsBoard()});
 document.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",e=>{e.stopPropagation();tacticsBoardState.players.splice(Number(b.dataset.remove),1);renderTacticsBoard()}));
 const field=$("tactics-field"),svg=$("tactics-arrows");
 const coords=e=>{const r=field.getBoundingClientRect();return{x:Math.max(0,Math.min(100,(e.clientX-r.left)/r.width*100)),y:Math.max(0,Math.min(100,(e.clientY-r.top)/r.height*100))}};
 field.addEventListener("pointerdown",e=>{const token=e.target.closest(".tactics-token");if(!token||tacticsArrowMode||e.target.closest(".tactics-token-remove"))return;e.preventDefault();const idx=Number(token.dataset.index);tacticsDrag={idx,pointer:e.pointerId};try{field.setPointerCapture(e.pointerId)}catch(_){}});
 field.addEventListener("pointermove",e=>{if(!tacticsDrag||tacticsDrag.pointer!==e.pointerId)return;const p=coords(e);tacticsBoardState.players[tacticsDrag.idx].x=p.x;tacticsBoardState.players[tacticsDrag.idx].y=p.y;const el=field.querySelector(`[data-index="${tacticsDrag.idx}"]`);if(el){el.style.left=p.x+"%";el.style.top=p.y+"%"}});
 field.addEventListener("pointerup",e=>{if(tacticsDrag&&tacticsDrag.pointer===e.pointerId)tacticsDrag=null});field.addEventListener("pointercancel",()=>{tacticsDrag=null});
 let arrowStart=null;
 field.addEventListener("pointerdown",e=>{if(!tacticsArrowMode||e.target.closest(".tactics-token"))return;arrowStart=coords(e);});
 field.addEventListener("pointerup",e=>{if(!tacticsArrowMode||!arrowStart)return;const end=coords(e);if(Math.hypot(end.x-arrowStart.x,end.y-arrowStart.y)>3){tacticsBoardState.arrows.push({x1:arrowStart.x,y1:arrowStart.y,x2:end.x,y2:end.y});svg.innerHTML=`<defs><marker id="tactics-arrowhead" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="#ffe18a"/></marker></defs>`+tacticsBoardState.arrows.map(v=>`<line x1="${v.x1*10}" y1="${v.y1*16}" x2="${v.x2*10}" y2="${v.y2*16}" marker-end="url(#tactics-arrowhead)" class="tactics-arrow-line"/>`).join("")}arrowStart=null});
 $("tactics-save").addEventListener("click",async()=>{const title=$("tactics-title").value.trim();if(!title)return toast("Taktiğe bir isim ver.");const payload={title,category:$("tactics-category").value,formation:"Serbest",players:tacticsBoardState.players,arrows:tacticsBoardState.arrows,updated_by:currentUser.id,updated_at:new Date().toISOString()};const q=tacticsBoardState.id?db.from("team_tactics").update(payload).eq("id",tacticsBoardState.id):db.from("team_tactics").insert(payload).select("id").single();const {data,error}=await q;if(error){toast("Kaydedilemedi: "+error.message);return}if(data?.id)tacticsBoardState.id=data.id;toast("Taktik takım genelinde kaydedildi.");await renderTacticsBoard()});
}


async function loadClubAnalytics(){
 const [p,m,s,c]=await Promise.all([
  db.from("profiles").select("id,display_name,username,first_position,second_position,third_position,position,shirt_number").eq("status","approved"),
  db.from("matches").select("id,competition_id,opponent,match_type,match_date,competition,goals_for,goals_against,lineup").order("match_date",{ascending:false}),
  db.from("player_stats").select("player_id,match_id,goals,assists,rating,played"),
  db.from("team_competitions").select("id,event_type,title,starts_at,status")
 ]);
 const err=p.error||m.error||s.error||c.error;if(err)throw err;
 return {players:p.data||[],matches:m.data||[],stats:s.data||[],comps:c.data||[]};
}
async function renderMatchAnalysis(){
 const root=$("page-content");root.innerHTML='<div class="empty">Maç verileri analiz ediliyor…</div>';
 try{
  const d=await loadClubAnalytics(),cm=new Map(d.comps.map(x=>[String(x.id),x]));
  const played=d.matches.filter(m=>m.goals_for!==null&&m.goals_against!==null);
  if(!played.length){root.innerHTML='<div class="panel empty">Henüz skoru kaydedilmiş maç yok. Maç sonuçları girildiğinde detaylı analiz burada oluşacak.</div>';return}
  const options=played.map(m=>'<option value="'+m.id+'">'+escapeHtml(m.opponent||"Rakip")+' · '+(m.match_date?new Date(m.match_date).toLocaleDateString("tr-TR"):"Tarih yok")+' · '+m.goals_for+'-'+m.goals_against+'</option>').join("");
  root.innerHTML='<div class="panel"><div class="row-between"><div><p class="eyebrow">MAÇ RAPORU</p><h3>Maç seç ve analiz et</h3></div><select id="match-analysis-select">'+options+'</select></div><div id="match-analysis-body"></div></div>';
  const render=()=>{
   const m=played.find(x=>String(x.id)===$("match-analysis-select").value);if(!m)return;
   const rows=d.stats.filter(x=>String(x.match_id)===String(m.id)&&x.played!==false),pmap=new Map(d.players.map(x=>[x.id,x]));
   const sorted=rows.slice().sort((a,b)=>(Number(b.rating)||0)-(Number(a.rating)||0));
   const rated=rows.filter(x=>x.rating!==null&&Number.isFinite(Number(x.rating))),avg=rated.length?rated.reduce((n,x)=>n+Number(x.rating),0)/rated.length:null;
   const cat=matchCategory(m,cm.get(String(m.competition_id)));
   const label={next:"NEX Süper Lig",eml:"EML Lig",otherLeague:"Lig",tournament:"Turnuva",training:"Antrenman",other:"Diğer"}[cat];
   $("match-analysis-body").innerHTML='<div class="analysis-score"><div><small>VENOM FC</small><strong>'+m.goals_for+'</strong></div><span>—</span><div><small>'+escapeHtml(m.opponent||"Rakip")+'</small><strong>'+m.goals_against+'</strong></div></div><div class="analysis-kpis"><div><b>'+rows.length+'</b><small>Oyuncu kaydı</small></div><div><b>'+(avg===null?"—":avg.toFixed(2))+'</b><small>Takım rating</small></div><div><b>'+rows.reduce((n,x)=>n+(Number(x.goals)||0),0)+'</b><small>Gol</small></div><div><b>'+rows.reduce((n,x)=>n+(Number(x.assists)||0),0)+'</b><small>Asist</small></div></div><p class="muted small">'+escapeHtml(label)+' · '+(m.match_date?displayDateTime(m.match_date):"Tarih yok")+'</p><h4>Oyuncu performans sıralaması</h4><div class="analysis-player-list">'+sorted.map((x,i)=>'<div class="analysis-player-row"><span class="analysis-rank">'+(i+1)+'</span><b>'+escapeHtml(pmap.get(x.player_id)?.display_name||pmap.get(x.player_id)?.username||"Oyuncu")+'</b><span>⚽ '+(Number(x.goals)||0)+'</span><span>🎯 '+(Number(x.assists)||0)+'</span><strong>'+(x.rating===null?"—":Number(x.rating).toFixed(1))+'</strong></div>').join("")+'</div><div class="profile-export-row"><button class="action-btn green" id="match-analysis-jpeg">Maç raporunu JPEG paylaş</button><button type="button" class="whatsapp-share-btn" id="match-analysis-whatsapp">WhatsApp metin özeti</button></div>';
   $("match-analysis-whatsapp").onclick=()=>shareWhatsAppText("VENOM FC · MAÇ RAPORU\\nRakip: "+(m.opponent||"Rakip")+"\\nSkor: "+m.goals_for+" - "+m.goals_against+"\\nTarih: "+(m.match_date?displayDateTime(m.match_date):"—")+"\\nRating: "+(avg===null?"—":avg.toFixed(2))+"\\nGol: "+rows.reduce((n,x)=>n+(Number(x.goals)||0),0)+" · Asist: "+rows.reduce((n,x)=>n+(Number(x.assists)||0),0));
   $("match-analysis-jpeg").onclick=async()=>{try{const blob=await createReportJpeg({title:"Maç Analizi",subtitle:"VENOM FC · "+(m.opponent||"Rakip")+" · "+(m.match_date?displayDateTime(m.match_date):""),eyebrow:"MAÇ PERFORMANS RAPORU",metrics:[{label:"SKOR",value:m.goals_for+" - "+m.goals_against},{label:"TAKIM RATING",value:avg===null?"—":avg.toFixed(2)},{label:"OYUNCU",value:rows.length},{label:"GOL",value:rows.reduce((n,x)=>n+(Number(x.goals)||0),0)},{label:"ASİST",value:rows.reduce((n,x)=>n+(Number(x.assists)||0),0)}],players:sorted.map(x=>({name:pmap.get(x.player_id)?.display_name||"Oyuncu",value:"Rating "+(x.rating===null?"—":Number(x.rating).toFixed(1))+" · "+(Number(x.goals)||0)+" gol · "+(Number(x.assists)||0)+" asist"})),charts:[]});await shareJpeg(blob,"venom-fc-mac-analizi.jpg","VENOM FC maç analizi")}catch(e){toast(e.message||"Rapor oluşturulamadı")}};
  };
  $("match-analysis-select").addEventListener("change",render);render();
 }catch(e){root.innerHTML='<div class="empty">'+escapeHtml(e.message)+'</div>'}
}
async function renderClubStrength(){
 const root=$("page-content");root.innerHTML='<div class="empty">Kulüp kadrosu analiz ediliyor…</div>';
 try{
  const d=await loadClubAnalytics(),totals=new Map();
  d.stats.filter(r=>r.played!==false).forEach(r=>{const t=totals.get(r.player_id)||{matches:new Set(),ratings:[],goals:0,assists:0};if(r.match_id)t.matches.add(String(r.match_id));if(r.rating!==null&&Number.isFinite(Number(r.rating)))t.ratings.push(Number(r.rating));t.goals+=Number(r.goals)||0;t.assists+=Number(r.assists)||0;totals.set(r.player_id,t)});
  const groups=[["Kaleci",["GK"]],["Defans",["CB","LB","RB"]],["Orta saha",["CDM","CM","CAM","LM","RM"]],["Hücum",["LW","RW","ST"]]];
  const rows=groups.map(([name,positions])=>{const ps=d.players.filter(p=>positions.includes(p.first_position||p.position||""));const rated=ps.flatMap(p=>totals.get(p.id)?.ratings||[]);return {name,count:ps.length,avg:rated.length?rated.reduce((a,b)=>a+b,0)/rated.length:null,goals:ps.reduce((n,p)=>n+(totals.get(p.id)?.goals||0),0),assists:ps.reduce((n,p)=>n+(totals.get(p.id)?.assists||0),0),top:ps.map(p=>({p,t:totals.get(p.id)})).filter(x=>x.t?.ratings.length).sort((a,b)=>b.t.ratings.reduce((x,y)=>x+y,0)/b.t.ratings.length-a.t.ratings.reduce((x,y)=>x+y,0)/a.t.ratings.length)[0]||null}});
  const overallRatings=[...totals.values()].flatMap(t=>t.ratings),overall=overallRatings.length?overallRatings.reduce((a,b)=>a+b,0)/overallRatings.length:null;
  root.innerHTML='<div class="analysis-kpis"><div><b>'+d.players.length+'</b><small>Aktif oyuncu</small></div><div><b>'+d.matches.filter(m=>m.goals_for!==null&&m.goals_against!==null).length+'</b><small>Tamamlanan maç</small></div><div><b>'+(overall===null?"—":overall.toFixed(2))+'</b><small>Genel rating</small></div><div><b>'+d.players.filter(p=>!p.first_position&&!p.position).length+'</b><small>Mevki eksik</small></div></div><div class="panel"><p class="eyebrow">MEVKİ BAZLI KADRO ANALİZİ</p><h3>Kulüp güç haritası</h3><div class="strength-grid">'+rows.map(r=>'<article class="strength-card"><div class="row-between"><h4>'+r.name+'</h4><b>'+(r.avg===null?"—":r.avg.toFixed(2)+'/10')+'</b></div><div class="strength-track"><i style="width:'+Math.max(0,Math.min(100,(r.avg||0)*10))+'%"></i></div><div class="strength-meta"><span>'+r.count+' oyuncu</span><span>⚽ '+r.goals+' · 🎯 '+r.assists+'</span></div><small>'+(r.top?'En yüksek rating: '+escapeHtml(r.top.p.display_name||r.top.p.username||"Oyuncu")+' · '+(r.top.t.ratings.reduce((a,b)=>a+b,0)/r.top.t.ratings.length).toFixed(2):"Rating verisi yok")+'</small></article>').join("")+'</div><p class="muted small">Mevki gücü, oyuncuların kayıtlı rating ortalamalarıyla hesaplanır. Mevki ataması olmayan oyuncular gruplara dahil edilmez.</p></div>';
 }catch(e){root.innerHTML='<div class="empty">'+escapeHtml(e.message)+'</div>'}
}
async function renderOrganizationPerformance(){
 const root=$("page-content");root.innerHTML='<div class="empty">Organizasyon verileri hesaplanıyor…</div>';
 try{
  const d=await loadClubAnalytics(),cm=new Map(d.comps.map(x=>[String(x.id),x]));
  const done=d.matches.filter(m=>m.goals_for!==null&&m.goals_against!==null);
  const categories=[["next","NEX Süper Lig"],["eml","EML Lig"],["otherLeague","Diğer lig"],["tournament","Turnuva"],["training","Antrenman"],["other","Diğer"]];
  const stats=categories.map(([key,label])=>{const ms=done.filter(m=>matchCategory(m,cm.get(String(m.competition_id)))===key),wins=ms.filter(m=>Number(m.goals_for)>Number(m.goals_against)).length,draws=ms.filter(m=>Number(m.goals_for)===Number(m.goals_against)).length,losses=ms.length-wins-draws;const ids=new Set(ms.map(m=>String(m.id))),ps=d.stats.filter(r=>ids.has(String(r.match_id))&&r.played!==false),ratings=ps.filter(r=>r.rating!==null).map(r=>Number(r.rating));return {label,matches:ms.length,wins,draws,losses,gf:ms.reduce((n,m)=>n+Number(m.goals_for||0),0),ga:ms.reduce((n,m)=>n+Number(m.goals_against||0),0),avg:ratings.length?ratings.reduce((a,b)=>a+b,0)/ratings.length:null}}).filter(x=>x.matches);
  root.innerHTML='<div class="panel"><p class="eyebrow">SEZON RAPORU</p><h3>Organizasyon performansı</h3><div class="org-performance-list">'+(stats.length?stats.map(x=>'<article class="org-performance-card"><div class="row-between"><h4>'+x.label+'</h4><strong>'+x.matches+' maç</strong></div><div class="org-result-bars"><span class="win" style="flex:'+x.wins+'"></span><span class="draw" style="flex:'+x.draws+'"></span><span class="loss" style="flex:'+x.losses+'"></span></div><div class="org-performance-meta"><span>G '+x.wins+' · B '+x.draws+' · M '+x.losses+'</span><span>Gol '+x.gf+':'+x.ga+'</span><b>Rating '+(x.avg===null?"—":x.avg.toFixed(2))+'</b></div></article>').join(""):'<div class="empty">Henüz tamamlanmış organizasyon maçı yok.</div>')+'</div><div class="muted small">Antrenmanlar sonuç ve skor analizinden ayrı kategori olarak gösterilir.</div></div>';
 }catch(e){root.innerHTML='<div class="empty">'+escapeHtml(e.message)+'</div>'}
}


async function requestClubAI(category,data,mode="team"){
 let sessionResult=await db.auth.getSession(),session=sessionResult.data?.session;
 if(!session?.access_token){const refreshed=await db.auth.refreshSession();session=refreshed.data?.session;if(refreshed.error||!session?.access_token)throw new Error("Oturum bulunamadı. Çıkış yapıp tekrar giriş yap.");}
 const send=token=>fetch("/api/ai-analysis",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({category,mode,data})});
 let response=await send(session.access_token);
 if(response.status===401){const refreshed=await db.auth.refreshSession();session=refreshed.data?.session;if(session?.access_token)response=await send(session.access_token);}
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result.error||"Yapay zekâ analizi alınamadı.");
 return result.analysis||"Yapay zekâ boş yanıt döndürdü.";
}
async function renderAnalyticsCenter(){
 const root=$("page-content");root.innerHTML='<div class="empty">Performans merkezi hazırlanıyor…</div>';
 try{
  const d=await loadClubAnalytics(),compMap=new Map(d.comps.map(c=>[String(c.id),c]));
  const esc=escapeHtml,avg=a=>a.length?a.reduce((n,v)=>n+v,0)/a.length:null;
  const filters=[["all","Genel"],["next","NEX"],["eml","EML"],["tournament","Turnuva"],["training","Antrenman"]];
  let selected="all",selectedOrgId="",selectedWeek="all",compareA="",compareB="",selectedPlayerId="",playerAiComment="",compareAiComment="";
  const categoryName=()=>filters.find(x=>x[0]===selected)?.[1]||"Genel";
  const dateOnly=value=>{const dt=new Date(value);return Number.isFinite(dt.getTime())?new Date(dt.getFullYear(),dt.getMonth(),dt.getDate()):null};
  const weekStart=value=>{const dt=dateOnly(value);if(!dt)return null;dt.setDate(dt.getDate()-(dt.getDay()+6)%7);return dt};
  const weekKey=value=>{const dt=weekStart(value);return dt?dt.toISOString().slice(0,10):""};
  const weekLabel=key=>{const start=new Date(key+"T12:00:00"),end=new Date(start);end.setDate(end.getDate()+6);return start.toLocaleDateString("tr-TR",{day:"2-digit",month:"short"})+" – "+end.toLocaleDateString("tr-TR",{day:"2-digit",month:"short",year:"numeric"})};
  const baseMatches=()=>d.matches.filter(m=>(!selectedOrgId||String(m.competition_id)===String(selectedOrgId))&&(selected==="all"||matchCategory(m,compMap.get(String(m.competition_id)))===selected));
  const weekChoices=()=>[...new Set(baseMatches().map(m=>weekKey(m.match_date)).filter(Boolean))].sort((a,b)=>b.localeCompare(a));
  const matches=()=>baseMatches().filter(m=>selectedWeek==="all"||weekKey(m.match_date)===selectedWeek);
  const stats=()=>{const ids=new Set(matches().map(m=>String(m.id)));return d.stats.filter(r=>ids.has(String(r.match_id))&&r.played!==false)};
  const playerRows=()=>{
   const rows=stats(),matchMap=new Map(matches().map(m=>[String(m.id),m]));
   return d.players.map(p=>{
    const pr=rows.filter(r=>String(r.player_id)===String(p.id)),played=new Set(pr.map(r=>String(r.match_id)).filter(Boolean)).size;
    const ratings=pr.filter(r=>r.rating!==null&&Number.isFinite(Number(r.rating))).map(r=>Number(r.rating));
    // Player W-D-L uses only completed matches this player actually appeared in.
    const playerResults=pr.map(row=>matchMap.get(String(row.match_id))).filter(match=>match&&match.goals_for!==null&&match.goals_against!==null&&match.goals_for!==undefined&&match.goals_against!==undefined);
    const playerWins=playerResults.filter(match=>Number(match.goals_for)>Number(match.goals_against)).length;
    const playerDraws=playerResults.filter(match=>Number(match.goals_for)===Number(match.goals_against)).length;
    const playerLosses=playerResults.length-playerWins-playerDraws;
    // Clean sheet is credited to every player who appeared in a completed match where the team conceded zero, including the goalkeeper.
    const cleanSheets=new Set(playerResults.filter(match=>Number(match.goals_against)===0).map(match=>String(match.id))).size;
    const positionCounts=new Map();
    pr.forEach(r=>{const match=matchMap.get(String(r.match_id));if(!match)return;const lineup=Array.isArray(match.lineup)?match.lineup:[];const slot=lineup.find(item=>String(item.player_id||"")===String(p.id));const code=String(slot?.position||(!lineup.length?(p.first_position||p.position||""):"")).toUpperCase();if(code)positionCounts.set(code,(positionCounts.get(code)||0)+1);});
    const playedPositions=[...positionCounts.entries()].map(([code,count])=>({code,count})).sort((a,b)=>b.count-a.count||a.code.localeCompare(b.code)).slice(0,4);
    return {p,played,playerWins,playerDraws,playerLosses,playerResultMatches:playerResults.length,goals:pr.reduce((n,r)=>n+(Number(r.goals)||0),0),assists:pr.reduce((n,r)=>n+(Number(r.assists)||0),0),cleanSheets,rating:avg(ratings),ratings,positions:playedPositions};
   }).filter(x=>x.played>=3).sort((a,b)=>(b.rating??-1)-(a.rating??-1));
  };
  const evaluate=()=>{
   const ms=matches(),done=ms.filter(m=>m.goals_for!==null&&m.goals_against!==null),st=stats(),ps=playerRows();
   const qualifiedIds=new Set(ps.map(p=>String(p.p.id))),qualifiedStats=st.filter(r=>qualifiedIds.has(String(r.player_id)));
   const ratings=st.filter(r=>r.rating!==null&&Number.isFinite(Number(r.rating))).map(r=>Number(r.rating)),teamRating=avg(ratings);
   const wins=done.filter(m=>Number(m.goals_for)>Number(m.goals_against)).length,draws=done.filter(m=>Number(m.goals_for)===Number(m.goals_against)).length,losses=done.length-wins-draws;
   const gf=done.reduce((n,m)=>n+Number(m.goals_for||0),0),ga=done.reduce((n,m)=>n+Number(m.goals_against||0),0);
   const scorer=ps.slice().sort((a,b)=>b.goals-a.goals)[0],assister=ps.slice().sort((a,b)=>b.assists-a.assists)[0];
   const cleanSheetLeader=ps.slice().sort((a,b)=>b.cleanSheets-a.cleanSheets)[0];
   const top=ps.filter(x=>x.rating!==null).sort((a,b)=>b.rating-a.rating)[0],low=ps.filter(x=>x.rating!==null).sort((a,b)=>a.rating-b.rating)[0];
   const mvpCounts=new Map(),byMatch=new Map();
   qualifiedStats.filter(r=>r.rating!==null&&Number.isFinite(Number(r.rating))).forEach(r=>{const key=String(r.match_id),list=byMatch.get(key)||[];list.push(r);byMatch.set(key,list)});
   for(const list of byMatch.values()){const max=Math.max(...list.map(r=>Number(r.rating)));list.filter(r=>Number(r.rating)===max).forEach(r=>mvpCounts.set(String(r.player_id),(mvpCounts.get(String(r.player_id))||0)+1))}
   ps.forEach(p=>p.mvp=mvpCounts.get(String(p.p.id))||0);
   const mvpLeader=ps.slice().sort((a,b)=>b.mvp-a.mvp||((b.rating??0)-(a.rating??0)))[0];
   const groups=[["Kaleci",["GK"]],["Defans",["CB","LB","RB"]],["Orta saha",["CDM","CM","CAM","LM","RM"]],["Forvet",["LW","RW","ST"]]];
   const positions=groups.map(([name,codes])=>{
    const members=d.players.filter(p=>codes.includes(p.first_position||p.position||""));
    const eligibleMembers=members.filter(p=>ps.some(x=>String(x.p.id)===String(p.id))),memberIds=new Set(eligibleMembers.map(p=>String(p.id))),rows=qualifiedStats.filter(r=>memberIds.has(String(r.player_id)));
    const vals=rows.filter(r=>r.rating!==null&&Number.isFinite(Number(r.rating))).map(r=>Number(r.rating));
    return {name,members:eligibleMembers,avg:avg(vals),depth:eligibleMembers.length};
   });
   const insights=[];
   if(!ms.length)insights.push({tone:"info",title:"Henüz maç kaydı yok",body:"Seçilen organizasyon veya kategoride analiz edilecek maç bulunamadı."});
   else if(done.length>=3){
    const rate=wins/done.length*100;
    insights.push({tone:rate>=60?"good":rate<40?"warn":"info",title:"Maç sonucu değerlendirmesi",body:done.length+" tamamlanmış maçta "+wins+" galibiyet, "+draws+" beraberlik ve "+losses+" mağlubiyet var. Galibiyet oranı %"+Math.round(rate)+"."});
    if(ga>gf)insights.push({tone:"warn",title:"Savunma önceliği",body:"Maç başına "+(ga/done.length).toFixed(2)+" gol yenmiş, "+(gf/done.length).toFixed(2)+" gol atılmış. Kaleci ve defans uyumunu incele."});
    else if(gf>ga)insights.push({tone:"good",title:"Hücum verimliliği",body:"Atılan gol toplamı yenilen golden "+(gf-ga)+" fazla. Üretken hücum düzenini koru."});
   }else insights.push({tone:"info",title:"Sonuç verisi sınırlı",body:done.length+" maçta skor kaydı var. Sonuç odaklı yorum için daha fazla maç önerilir."});
   if(teamRating!==null)insights.push({tone:teamRating>=7.5?"good":teamRating<6.8?"warn":"info",title:"Takım rating seviyesi",body:"Takım ortalama ratingi "+teamRating.toFixed(2)+". "+(top?"Rating lideri "+(top.p.display_name||top.p.username)+" ("+top.rating.toFixed(2)+").":"Yeterli rating verisi yok.")});
   const weakest=positions.filter(x=>x.avg!==null).sort((a,b)=>a.avg-b.avg)[0];
   if(weakest)insights.push({tone:weakest.depth<2?"warn":"info",title:weakest.name+" mevki değerlendirmesi",body:weakest.name+" grubu ortalama "+weakest.avg.toFixed(2)+" rating ve "+weakest.depth+" uygun oyuncuyla temsil ediliyor. Alternatif mevki rotasyonunu değerlendir."});
   return {ms,done,st:qualifiedStats,ps,ratings,teamRating,wins,draws,losses,gf,ga,scorer,assister,cleanSheetLeader,top,mvpLeader,positions,insights};
  };
  const render=()=>{
   const x=evaluate(),name=p=>esc(p.display_name||p.username||"Oyuncu"),username=p=>p.username?'<small class="pm-username">@'+esc(p.username)+'</small>':"";
   const filterHtml=filters.map(([key,label])=>'<button type="button" class="pm-filter '+(selected===key?"active":"")+'" data-pm-filter="'+key+'">'+label+'</button>').join("");
   const rating=x.teamRating===null?"—":x.teamRating.toFixed(2);
   const topPlayers=x.ps.slice(0,6).map((p,i)=>'<div class="pm-player-row"><span class="pm-rank">'+(i+1)+'</span><div class="pm-player-name"><strong>'+name(p.p)+'</strong>'+username(p.p)+'<small>'+(p.p.first_position||p.p.position||"Mevki belirtilmemiş")+' · '+p.played+' maç</small></div><b class="pm-player-rating">'+(p.rating===null?"—":p.rating.toFixed(2))+'</b><span class="pm-player-contrib">'+p.goals+' G · '+p.assists+' A · '+p.cleanSheets+' CS</span></div>').join("");
   const positions=x.positions.map(g=>'<div class="pm-position-row"><div><strong>'+g.name+'</strong><small>'+g.depth+' uygun oyuncu · min. 3 maç</small></div><div class="pm-position-meter"><i style="width:'+(g.avg===null?0:Math.max(0,Math.min(100,g.avg*10)))+'%"></i></div><b>'+(g.avg===null?"—":g.avg.toFixed(2))+'</b></div>').join("");
   const insights=x.insights.slice(0,5).map(v=>'<article class="pm-insight '+v.tone+'"><b>'+esc(v.title)+'</b><p>'+esc(v.body)+'</p></article>').join("");
   const playerOptions=x.ps.map(p=>'<option value="'+p.p.id+'" '+(String(selectedPlayerId)===String(p.p.id)?"selected":"")+'>'+name(p.p)+(p.p.username?" (@"+esc(p.p.username)+")":"")+'</option>').join("");
   const selectedPlayer=()=>x.ps.find(p=>String(p.p.id)===String(selectedPlayerId))||null;
   const playerPanel=()=>{const p=selectedPlayer();if(!p)return '<p class="muted small">İstatistiklerini incelemek için oyuncu seç.</p>';return '<div class="pm-player-detail"><div class="pm-player-detail-head"><div><b>'+name(p.p)+'</b>'+username(p.p)+'<small>'+esc(p.p.first_position||p.p.position||"Mevki belirtilmemiş")+' · '+p.played+' maç</small></div><strong>'+(p.rating===null?"—":p.rating.toFixed(2))+'</strong></div><div class="pm-player-detail-grid"><span><b>'+p.goals+'</b>Gol</span><span><b>'+p.assists+'</b>Asist</span><span><b>'+p.cleanSheets+'</b>Clean Sheet</span><span><b>'+p.mvp+'</b>MVP</span></div><button type="button" class="pm-llm-btn" id="pm-player-ai">Oyuncuyu yapay zekâya değerlendir</button><button type="button" class="whatsapp-share-btn" id="pm-player-poster">Oyuncu afişi oluştur</button><div class="pm-llm-result" id="pm-player-ai-result" '+(playerAiComment?'':'hidden')+'>'+esc(playerAiComment)+'</div></div>'};
   const compare=()=>{
    const a=x.ps.find(p=>String(p.p.id)===String(compareA)),b=x.ps.find(p=>String(p.p.id)===String(compareB));
    if(!a||!b||a===b)return '<p class="muted small">İki farklı oyuncu seçerek karşılaştırmayı görüntüle.</p>';
    const metrics=[["Rating",a.rating||0,b.rating||0,10],["Gol",a.goals,b.goals,Math.max(1,a.goals,b.goals)],["Asist",a.assists,b.assists,Math.max(1,a.assists,b.assists)],["Clean Sheet",a.cleanSheets,b.cleanSheets,Math.max(1,a.cleanSheets,b.cleanSheets)],["Maç",a.played,b.played,Math.max(1,a.played,b.played)],["MVP",a.mvp||0,b.mvp||0,Math.max(1,a.mvp||0,b.mvp||0)]];
    return '<div class="pm-compare-result"><div><small>'+name(a.p)+'</small><b>'+(a.rating===null?"—":a.rating.toFixed(2))+'</b><span>'+a.goals+' gol · '+a.assists+' asist · '+a.played+' maç</span></div><strong>VS</strong><div><small>'+name(b.p)+'</small><b>'+(b.rating===null?"—":b.rating.toFixed(2))+'</b><span>'+b.goals+' gol · '+b.assists+' asist · '+b.played+' maç</span></div></div><div class="pm-compare-chart">'+metrics.map(([label,av,bv,max])=>'<div class="pm-chart-row"><small>'+label+'</small><div class="pm-chart-side"><i style="width:'+Math.max(2,av/max*100)+'%"></i><b>'+(label==="Rating"?av.toFixed(2):av)+'</b></div><div class="pm-chart-side right"><i style="width:'+Math.max(2,bv/max*100)+'%"></i><b>'+(label==="Rating"?bv.toFixed(2):bv)+'</b></div></div>').join("")+'</div>';
   };
   root.innerHTML='<section class="pm-header"><div><p class="eyebrow">VENOM FC · PERFORMANS MERKEZİ</p><h3>Analiz & İstatistikler</h3><p>Organizasyonunu seç; takım ve oyuncu performansını incele.</p></div><button type="button" class="whatsapp-share-btn" id="pm-share">Paylaş</button></section>'+
    '<section class="pm-filter-wrap"><div class="pm-filter-label">ANALİZ KATEGORİSİ</div><div class="pm-filters">'+filterHtml+'</div><label class="pm-week-filter">HAFTA RAPORU<select id="pm-week-select"><option value="all">Tüm haftalar · Genel görünüm</option>'+weekChoices().map(key=>'<option value="'+key+'" '+(selectedWeek===key?"selected":"")+'>'+weekLabel(key)+'</option>').join("")+'</select></label><p class="pm-note">'+(selectedWeek==="all"?"Genel dönem verileri gösteriliyor.": "Seçilen hafta: "+weekLabel(selectedWeek)+". Oyuncu istatistikleri, karşılaştırma ve yapay zekâ değerlendirmeleri yalnızca bu haftayı kapsar.")+'</p></section>'+
    '<section class="pm-kpis"><article><small>MAÇ</small><b>'+x.ms.length+'</b><span>'+x.done.length+' skorlu</span></article><article><small>G · B · M</small><b>'+x.wins+' / '+x.draws+' / '+x.losses+'</b><span>Sonuç kaydı</span></article><article><small>GOL</small><b>'+x.gf+' - '+x.ga+'</b><span>Atılan - yenilen</span></article><article><small>ORT. RATING</small><b>'+rating+'</b><span>'+x.ratings.length+' rating kaydı</span></article></section>'+
    '<details class="pm-detail pm-ai-panel"><summary><span>✦ Yapay zekâ takım değerlendirmesi</span><small>'+categoryName()+' · aç / kapa</small></summary><div class="pm-detail-body"><p class="pm-ai-caption">Takımın güçlü ve gelişime açık yönleri ile uygulanabilir önerileri.</p><div class="pm-insights">'+(insights||'<p class="muted">Analiz için yeterli veri bulunamadı.</p>')+'</div><button type="button" class="pm-llm-btn" id="pm-llm-run">✦ Takımı yapay zekâya değerlendir</button><div id="pm-llm-result" class="pm-llm-result" hidden></div></div></details>'+
    '<details class="pm-detail pm-toplist"><summary><span>Top List</span><small>'+(selectedOrgId?esc(compMap.get(String(selectedOrgId))?.title||"Seçili organizasyon"):categoryName())+'</small></summary><div class="pm-detail-body"><div class="pm-leaders"><div><small>TOP GOL</small><b>'+(x.scorer?name(x.scorer.p):"—")+'</b><span>'+(x.scorer?x.scorer.goals+" gol":"Yeterli veri yok")+'</span></div><div><small>TOP ASİST</small><b>'+(x.assister?name(x.assister.p):"—")+'</b><span>'+(x.assister?x.assister.assists+" asist":"Yeterli veri yok")+'</span></div><div><small>TOP MVP</small><b>'+(x.mvpLeader&&x.mvpLeader.mvp>0?name(x.mvpLeader.p):"—")+'</b><span>'+(x.mvpLeader&&x.mvpLeader.mvp>0?x.mvpLeader.mvp+" MVP":"Yeterli veri yok")+'</span><button type="button" id="pm-share-mvp">MVP paylaş</button></div><div><small>TOP CLEAN SHEET</small><b>'+(x.cleanSheetLeader&&x.cleanSheetLeader.cleanSheets>0?name(x.cleanSheetLeader.p):"—")+'</b><span>'+(x.cleanSheetLeader&&x.cleanSheetLeader.cleanSheets>0?x.cleanSheetLeader.cleanSheets+" maç":"Henüz clean sheet yok")+'</span></div></div><button type="button" class="whatsapp-share-btn" id="pm-share-toplist">Top List afişini paylaş</button></div></details>'+
    '<details class="pm-detail"><summary><span>Oyuncu performansı</span><small>'+x.ps.length+' oyuncu · min. 3 maç</small></summary><div class="pm-detail-body">'+(topPlayers||'<p class="muted small">En az 3 maç oynayan oyuncu yok.</p>')+'<p class="pm-note">Az maçlı oyuncular sıralama ve değerlendirmelere dahil edilmez.</p></div></details>'+
    '<details class="pm-detail"><summary><span>Mevki dengesi</span><small>Paylaşılabilir</small></summary><div class="pm-detail-body"><div class="pm-position-list">'+positions+'</div><button type="button" class="whatsapp-share-btn" id="pm-share-positions">Mevki dengesini paylaş</button></div></details>'+
    '<details class="pm-detail"><summary><span>Oyuncu istatistikleri</span><small>Detay · AI · afiş</small></summary><div class="pm-detail-body"><label class="pm-player-select">Oyuncu seç<select id="pm-player-select"><option value="">Oyuncu seç</option>'+playerOptions+'</select></label><div id="pm-player-panel">'+playerPanel()+'</div></div></details>'+
    '<details class="pm-detail"><summary><span>Oyuncu karşılaştır</span><small>Grafik · AI · afiş</small></summary><div class="pm-detail-body"><div class="pm-compare-selects"><label>1. oyuncu<select id="pm-compare-a"><option value="">Oyuncu seç</option>'+playerOptions+'</select></label><label>2. oyuncu<select id="pm-compare-b"><option value="">Oyuncu seç</option>'+playerOptions+'</select></label></div><div id="pm-compare-result">'+compare()+'</div><div class="pm-compare-actions"><button type="button" class="pm-llm-btn" id="pm-compare-ai" disabled>Karşılaştırmayı yapay zekâya yorumlat</button><button type="button" class="whatsapp-share-btn" id="pm-compare-poster">Rekabet afişi oluştur</button></div><div id="pm-compare-ai-result" class="pm-llm-result" '+(compareAiComment?'':'hidden')+'>'+esc(compareAiComment)+'</div></div></details>'+
    '<p class="pm-disclaimer">Top list, oyuncu istatistikleri ve grafikler seçili organizasyon/kategoriye göre hesaplanır. Oyuncu değerlendirmeleri için minimum 3 maç şartı uygulanır.</p>';
   root.querySelectorAll("[data-pm-filter]").forEach(btn=>btn.addEventListener("click",()=>{selected=btn.dataset.pmFilter;selectedOrgId="";selectedWeek="all";compareA="";compareB="";selectedPlayerId="";playerAiComment="";compareAiComment="";render()}));
   root.querySelector("#pm-week-select")?.addEventListener("change",e=>{selectedWeek=e.target.value;compareA="";compareB="";playerAiComment="";compareAiComment="";render()});
   root.querySelector("#pm-player-select")?.addEventListener("change",e=>{selectedPlayerId=e.target.value;playerAiComment="";render()});
   root.querySelector("#pm-llm-run")?.addEventListener("click",async()=>{
    const btn=root.querySelector("#pm-llm-run"),box=root.querySelector("#pm-llm-result");btn.disabled=true;box.hidden=false;box.className="pm-llm-result loading";box.textContent="Takımın maç ve oyuncu verileri değerlendiriliyor…";
    try{const analysis=await requestClubAI(categoryName(),{metrics:{matches:x.ms.length,completed:x.done.length,wins:x.wins,draws:x.draws,losses:x.losses,goalsFor:x.gf,goalsAgainst:x.ga,teamAverageRating:x.teamRating},players:x.ps.map(p=>({name:p.p.display_name||p.p.username,position:p.p.first_position||p.p.position,matches:p.played,goals:p.goals,assists:p.assists,averageRating:p.rating})),positions:x.positions.map(g=>({group:g.name,eligiblePlayers:g.depth,averageRating:g.avg})),observations:x.insights}, "team");box.className="pm-llm-result";box.textContent=analysis}
    catch(err){box.className="pm-llm-result error";box.textContent=err.message}finally{btn.disabled=false;btn.textContent="✦ Yeniden değerlendir"}
   });
   root.querySelector("#pm-player-ai")?.addEventListener("click",async()=>{
    const p=selectedPlayer();if(!p)return;const btn=root.querySelector("#pm-player-ai"),box=root.querySelector("#pm-player-ai-result");btn.disabled=true;box.hidden=false;box.className="pm-llm-result loading";box.textContent="Oyuncu performansı analiz ediliyor…";
    try{playerAiComment=await requestClubAI(categoryName(),{player:{name:p.p.display_name||p.p.username,position:p.p.first_position||p.p.position,matches:p.played,goals:p.goals,assists:p.assists,cleanSheets:p.cleanSheets,averageRating:p.rating,mvp:p.mvp},teamContext:{matches:x.done.length,teamAverageRating:x.teamRating},minimumMatches:3,period:selectedWeek==="all"?"Tüm haftalar":weekLabel(selectedWeek),weekMatches:x.ms.length,weekOnly:selectedWeek!=="all"},"player");box.className="pm-llm-result";box.textContent=playerAiComment}
    catch(err){box.className="pm-llm-result error";box.textContent=err.message}finally{btn.disabled=false;btn.textContent="Yeniden değerlendir"}
   });
   root.querySelector("#pm-player-poster")?.addEventListener("click",async()=>{
    const p=selectedPlayer();if(!p)return;const btn=root.querySelector("#pm-player-poster");btn.disabled=true;btn.textContent="AI yorumu ve afiş hazırlanıyor…";
    try{if(!playerAiComment){try{playerAiComment=await requestClubAI(categoryName(),{player:{name:p.p.display_name||p.p.username,position:p.p.first_position||p.p.position,matches:p.played,goals:p.goals,assists:p.assists,cleanSheets:p.cleanSheets,averageRating:p.rating,mvp:p.mvp},minimumMatches:3},"player")}catch(aiErr){playerAiComment="AI yorumu alınamadı: "+aiErr.message}}const metrics=[{label:"MAÇ",value:p.played},{label:"GOL",value:p.goals,color:"#f5a623"},{label:"ASİST",value:p.assists,color:"#55b8ff"},{label:"CLEAN SHEET",value:p.cleanSheets,color:"#70d6a2"},{label:"ORT. RATING",value:p.rating===null?"—":p.rating.toFixed(2),color:"#a78bfa"},{label:"MVP",value:p.mvp}];
     const positionChoices=[p.p.first_position||p.p.position,p.p.second_position,p.p.third_position].filter((v,i,a)=>v&&a.findIndex(z=>String(z).toUpperCase()===String(v).toUpperCase())===i);
     const rawReview=String(playerAiComment||"Henüz yapay zekâ değerlendirmesi oluşturulmadı.").replace(/\*\*/g,"").replace(/\s+/g," ").trim();
     const technicalReview=rawReview;
     const blob=await createReportJpeg({title:p.p.display_name||p.p.username,subtitle:(p.p.username?"@"+p.p.username+" · ":"")+(p.p.first_position||p.p.position||"Oyuncu")+" · "+(compMap.get(String(selectedOrgId))?.title||categoryName()),eyebrow:"FC 27 PRO CLUB",heroPlayer:{position:p.p.first_position||p.p.position||"ST",positions:(p.positions||[]).map(item=>({code:item.code,count:item.count})),technicalReview,contributionMax:{goals:Math.max(1,...x.ps.map(v=>v.goals||0)),assists:Math.max(1,...x.ps.map(v=>v.assists||0)),cleanSheets:Math.max(1,...x.ps.map(v=>v.cleanSheets||0)),mvp:Math.max(1,...x.ps.map(v=>v.mvp||0))},teamSummary:{wins:p.playerWins,draws:p.playerDraws,losses:p.playerLosses,teamRating:x.teamRating,totalMatches:x.done.length,playerResultMatches:p.playerResultMatches},performanceBenchmarks:(()=>{const squad=x.ps.filter(v=>v.played>0),mean=(arr)=>arr.length?arr.reduce((a,b)=>a+b,0)/arr.length:0;return {attackRate:mean(squad.map(v=>(v.goals+v.assists)/v.played)),cleanRate:mean(squad.map(v=>v.cleanSheets/v.played*100)),mvpPerTen:mean(squad.map(v=>(Number(v.mvp)||0)/v.played*10)),participation:mean(squad.map(v=>v.played/Math.max(1,x.done.length)*100))}})()},metrics,portrait:true});
     await shareJpeg(blob,"venom-oyuncu-"+String(p.p.username||p.p.id)+".jpg","VENOM FC oyuncu performans afişi");
    }catch(err){toast(err.message||"Oyuncu afişi oluşturulamadı")}finally{btn.disabled=false;btn.textContent="Oyuncu afişi oluştur"}
   });
   root.querySelectorAll("[data-pm-filter]"); 
   const ca=root.querySelector("#pm-compare-a"),cb=root.querySelector("#pm-compare-b");
   const updateCompare=()=>{compareA=ca?.value||"";compareB=cb?.value||"";compareAiComment="";const result=root.querySelector("#pm-compare-result");if(result)result.innerHTML=compare();const aiBox=root.querySelector("#pm-compare-ai-result");if(aiBox){aiBox.hidden=true;aiBox.textContent="";}const aiButton=root.querySelector("#pm-compare-ai");if(aiButton){aiButton.disabled=!(compareA&&compareB&&compareA!==compareB);aiButton.textContent="Karşılaştırmayı yapay zekâya yorumlat";}const posterButton=root.querySelector("#pm-compare-poster");if(posterButton)posterButton.disabled=!(compareA&&compareB&&compareA!==compareB);};
   ca?.addEventListener("change",updateCompare);
   cb?.addEventListener("change",updateCompare);
   const initialCompareAi=root.querySelector("#pm-compare-ai");if(initialCompareAi)initialCompareAi.disabled=true;
   const initialComparePoster=root.querySelector("#pm-compare-poster");if(initialComparePoster)initialComparePoster.disabled=true;
   root.querySelector("#pm-compare-ai")?.addEventListener("click",async()=>{
    const a=x.ps.find(p=>String(p.p.id)===String(compareA)),b=x.ps.find(p=>String(p.p.id)===String(compareB));if(!a||!b||a===b){toast("İki farklı oyuncu seç.");return}
    const btn=root.querySelector("#pm-compare-ai"),box=root.querySelector("#pm-compare-ai-result");btn.disabled=true;box.hidden=false;box.className="pm-llm-result loading";box.textContent="Karşılaştırma değerlendiriliyor…";
    try{compareAiComment=await requestClubAI(categoryName(),{players:[a,b].map(p=>({name:p.p.display_name||p.p.username,position:p.p.first_position||p.p.position,matches:p.played,goals:p.goals,assists:p.assists,cleanSheets:p.cleanSheets,averageRating:p.rating})),minimumMatches:3,period:selectedWeek==="all"?"Tüm haftalar":weekLabel(selectedWeek),weekMatches:x.ms.length,weekOnly:selectedWeek!=="all"},"comparison");box.className="pm-llm-result";box.textContent=compareAiComment}
    catch(err){box.className="pm-llm-result error";box.textContent=err.message}finally{btn.disabled=false;btn.textContent="Yeniden yorumla"}
   });
   root.querySelector("#pm-compare-poster")?.addEventListener("click",async()=>{
    const a=x.ps.find(p=>String(p.p.id)===String(compareA)),b=x.ps.find(p=>String(p.p.id)===String(compareB));if(!a||!b||a===b){toast("İki farklı oyuncu seç.");return}
    const btn=root.querySelector("#pm-compare-poster");btn.disabled=true;btn.textContent="AI yorumu ve afiş hazırlanıyor…";
    try{if(!compareAiComment){try{compareAiComment=await requestClubAI(categoryName(),{players:[a,b].map(p=>({name:p.p.display_name||p.p.username,position:p.p.first_position||p.p.position,matches:p.played,goals:p.goals,assists:p.assists,cleanSheets:p.cleanSheets,averageRating:p.rating,mvp:p.mvp})),minimumMatches:3},"comparison")}catch(aiErr){compareAiComment="AI yorumu alınamadı: "+aiErr.message}}const blob=await createVenomHeadToHeadPoster({a,b,category:compMap.get(String(selectedOrgId))?.title||categoryName(),review:String(compareAiComment||"AI değerlendirmesi henüz oluşturulmadı.").replace(/\s+/g," ").slice(0,360)});
     await shareJpeg(blob,"venom-karsilastirma.jpg","VENOM FC rekabet afişi");
    }catch(err){toast(err.message||"Karşılaştırma afişi oluşturulamadı")}finally{btn.disabled=false;btn.textContent="Rekabet afişi oluştur"}
   });
   root.querySelector("#pm-share")?.addEventListener("click",()=>shareWhatsAppText(["VENOM FC · "+(compMap.get(String(selectedOrgId))?.title||categoryName())+" PERFORMANS RAPORU","Maç: "+x.ms.length+" · G/B/M: "+x.wins+"/"+x.draws+"/"+x.losses,"Gol: "+x.gf+"-"+x.ga,"Ortalama rating: "+rating,"Top gol: "+(x.scorer?(x.scorer.p.display_name||x.scorer.p.username)+" · "+x.scorer.goals:"—"),"Top asist: "+(x.assister?(x.assister.p.display_name||x.assister.p.username)+" · "+x.assister.assists:"—"),"Top MVP: "+(x.mvpLeader?(x.mvpLeader.p.display_name||x.mvpLeader.p.username)+" · "+x.mvpLeader.mvp:"—")].join("\n")));
   root.querySelector("#pm-share-mvp")?.addEventListener("click",()=>shareWhatsAppText("VENOM FC · "+categoryName()+" MVP\n"+(x.mvpLeader?(x.mvpLeader.p.display_name||x.mvpLeader.p.username)+" · "+x.mvpLeader.mvp+" MVP":"Yeterli veri yok.")));
   root.querySelector("#pm-share-toplist")?.addEventListener("click",async()=>{const btn=root.querySelector("#pm-share-toplist");btn.disabled=true;btn.textContent="Afiş hazırlanıyor…";try{const leaders=[{label:"TOP GOL",p:x.scorer,value:x.scorer?x.scorer.goals+" gol":"—"},{label:"TOP ASİST",p:x.assister,value:x.assister?x.assister.assists+" asist":"—"},{label:"TOP MVP",p:x.mvpLeader&&x.mvpLeader.mvp>0?x.mvpLeader:null,value:x.mvpLeader&&x.mvpLeader.mvp>0?x.mvpLeader.mvp+" MVP":"—"},{label:"TOP CLEAN SHEET",p:x.cleanSheetLeader&&x.cleanSheetLeader.cleanSheets>0?x.cleanSheetLeader:null,value:x.cleanSheetLeader&&x.cleanSheetLeader.cleanSheets>0?x.cleanSheetLeader.cleanSheets+" maç":"—"}];const posterPlayers=leaders.filter(v=>v.p).map(v=>({name:v.p.p.display_name||v.p.p.username||"Oyuncu",value:v.label+" · "+v.value}));const blob=await createReportJpeg({title:"TOP LIST",subtitle:"VENOM FC · "+categoryName()+" · "+x.ms.length+" maç",eyebrow:"VENOM FC · SEZON LİDERLERİ",metrics:[{label:"GALİBİYET",value:x.wins,color:"#70d6a2"},{label:"BERABERLİK",value:x.draws,color:"#f4c76b"},{label:"MAĞLUBİYET",value:x.losses,color:"#ef8585"},{label:"ATILAN / YENİLEN",value:x.gf+" / "+x.ga},{label:"ORT. RATING",value:rating}],players:posterPlayers,notes:["Top list yalnızca seçili kategoriye göre hesaplanır.","Clean Sheet, oynadığı ve takımın gol yemediği maçlara göre hesaplanır."]});await shareJpeg(blob,"venom-fc-top-list.jpg","VENOM FC Top List afişi");}catch(err){toast(err.message||"Top List afişi oluşturulamadı.");}finally{btn.disabled=false;btn.textContent="Top List afişini paylaş";}});
   root.querySelector("#pm-share-positions")?.addEventListener("click",()=>shareWhatsAppText(["VENOM FC · "+categoryName()+" MEVKİ DENGESİ",...x.positions.map(g=>g.name+" · "+(g.avg===null?"Yeterli veri yok":g.avg.toFixed(2)+" rating")+" · "+g.depth+" oyuncu")].join("\n")));
  };
  render();
 }catch(e){root.innerHTML='<div class="panel"><div class="empty">'+escapeHtml(e.message||"Performans merkezi açılamadı.")+'</div></div>'}
}
async function createPlayerAwardPosterJpeg({playerName,shirtNumber,position,averageRating,matchCount,goals,assists,periodLabel,awardType="weekly"}){
 const W=832,H=1190,cv=document.createElement("canvas");cv.width=W;cv.height=H;
 const x=cv.getContext("2d");x.imageSmoothingEnabled=true;x.imageSmoothingQuality="high";
 const monthly=awardType==="monthly",accent=monthly?"#e2bd72":"#bd7cff";
 const p=String(position||"").trim().toLocaleUpperCase("tr-TR");
 const group=["GK","GK1","KALECI","KALECİ","GOALKEEPER"].includes(p)?"goalkeeper":
 ["CB","LB","RB","LCB","RCB","LWB","RWB","DEF","DEFANS","DEFENDER","STOPER","BEK"].includes(p)?"defender":
 ["CDM","CM","CAM","LM","RM","MID","ORTA SAHA","MIDFIELD"].includes(p)?"midfield":"forward";
 const config={defender:"1797772311461.jpg",goalkeeper:"1797772361839.jpg",midfield:"1797772612631.jpg",forward:"1797772695661.jpg"};
 const photo=await loadImage(new URL("./media/"+config[group],document.baseURI).href);
 if(!photo||!photo.naturalWidth)throw new Error("Oyuncu fotoğrafı yüklenemedi.");
 const top=Math.round(photo.naturalHeight*(group==="midfield"||group==="forward"?.25:group==="goalkeeper"?.07:.11));
 const bottom=Math.round(photo.naturalHeight*.84),sh0=bottom-top,photoH=850,scale=Math.max(W/photo.naturalWidth,photoH/sh0),sw=W/scale,sh=photoH/scale;
 const sx=(photo.naturalWidth-sw)/2,sy=top+(sh0-sh)/2;
 x.fillStyle="#070611";x.fillRect(0,0,W,H);x.drawImage(photo,sx,sy,sw,sh,0,0,W,photoH);
 const overlay=x.createLinearGradient(0,0,0,photoH);overlay.addColorStop(0,"rgba(5,3,12,.82)");overlay.addColorStop(.28,"rgba(5,3,12,.06)");overlay.addColorStop(.72,"rgba(5,3,12,.12)");overlay.addColorStop(1,"rgba(5,3,12,.98)");x.fillStyle=overlay;x.fillRect(0,0,W,photoH);
 x.fillStyle=accent;x.fillRect(44,44,72,6);
 x.textAlign="left";x.fillStyle="#eee5f8";x.font="800 19px Arial";x.fillText("VENOM FC  /  MEDYA MERKEZİ",44,88);
 x.fillStyle="#fff";x.font="900 42px Arial";x.fillText(monthly?"AYIN OYUNCUSU":"HAFTANIN OYUNCUSU",44,146);
 x.fillStyle=accent;x.font="800 19px Arial";x.fillText(String(periodLabel||"").toLocaleUpperCase("tr-TR"),46,183);
 const panelY=750;
 x.fillStyle="rgba(8,6,17,.97)";x.fillRect(0,panelY,W,H-panelY);
 x.fillStyle=accent;x.font="800 21px Arial";x.fillText(group==="goalkeeper"?"KALECİ":group==="defender"?"DEFANS":group==="midfield"?"ORTA SAHA":"FORVET",46,806);
 x.fillStyle="#fff";x.font="900 54px Arial";x.fillText(fitCanvasText(x,String(playerName||"OYUNCU").toLocaleUpperCase("tr-TR"),730),46,878);
 x.fillStyle="#bdb1cb";x.font="700 18px Arial";x.fillText("FORMA NO",48,925);
 x.fillStyle="#fff";x.font="900 32px Arial";x.fillText(shirtNumber==null||shirtNumber===""?"—":"#"+shirtNumber,48,966);
 x.textAlign="right";x.fillStyle="#bdb1cb";x.font="700 18px Arial";x.fillText("MAÇ BAŞI RATING",W-48,925);
 x.fillStyle=accent;x.font="900 54px Arial";x.fillText(Number(averageRating||0).toFixed(2),W-48,978);
 const stats=[{label:"OYNADIĞI MAÇ",value:String(matchCount||0)},{label:"GOL",value:String(goals||0)},{label:"ASİST",value:String(assists||0)}];
 const y=1010,gap=14,w=(W-92-gap*2)/3;
 stats.forEach((st,i)=>{const bx=46+i*(w+gap);roundRect(x,bx,y,w,126,16,"#171020","#5d3a78");x.textAlign="center";x.fillStyle=accent;x.font="800 15px Arial";x.fillText(st.label,bx+w/2,y+36);x.fillStyle="#fff";x.font="900 42px Arial";x.fillText(st.value,bx+w/2,y+91)});
 x.textAlign="center";x.fillStyle="#a99ab8";x.font="700 14px Arial";x.fillText("PERFORMANS ORTALAMASI  ·  VENOM FC",W/2,1167);
 return jpegBlobOf(cv);
}
async function renderMediaCenter(){
 const root=$("page-content");root.innerHTML='<div class="empty">Oyuncu ödülleri hazırlanıyor…</div>';
 try{
  const d=await loadClubAnalytics(),cm=new Map(d.comps.map(x=>[String(x.id),x]));
  root.innerHTML='<div class="panel media-studio weekly-award-studio"><p class="eyebrow">VENOM FC · MEDYA MERKEZİ</p><h3>Oyuncu ödülleri</h3><p class="muted small">NEX, EML ve Turnuva maçları kullanılır. Haftalık ödülde en az 2, aylık ödülde en az 5 maç şartı vardır; sıralama maç başı rating ortalamasına göredir.</p><div class="media-tools weekly-award-tools"><label>Ödül türü<select id="award-kind"><option value="weekly">Haftanın oyuncusu</option><option value="monthly">Ayın oyuncusu</option></select></label><label id="award-period-label">Hafta için bir tarih seç<input id="award-period" type="date"></label><button class="action-btn green" id="media-generate">Posteri oluştur ve paylaş</button></div><p id="media-period-hint" class="media-hint"></p><div id="media-preview" class="media-preview"><div class="empty">Ödül türünü ve dönemi seçip posteri oluştur.</div></div></div>';
  const kind=$("award-kind"),period=$("award-period"),label=$("award-period-label"),hint=$("media-period-hint"),btn=$("media-generate");
  const localDate=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
  const setDefault=()=>{const m=kind.value!=="weekly";period.type=kind.value==="season"?"number":m?"month":"date";label.firstChild.textContent=kind.value==="season"?"Sezon başlangıç yılı":m?"Ay seç":"Hafta için bir tarih seç";period.value=kind.value==="season"?String(new Date().getFullYear()):m?new Date().toISOString().slice(0,7):localDate(new Date());updateHint()};
  const getRange=()=>{const v=period.value;if(!v)throw new Error("Lütfen dönem seç.");if(kind.value==="season"){const year=Number(v);if(!Number.isInteger(year)||year<2000||year>2100)throw new Error("Geçerli sezon başlangıç yılı gir.");return {start:new Date(year,7,1),end:new Date(year+1,6,31,23,59,59,999),label:year+"–"+(year+1)+" Sezonu"};}if(kind.value==="weekly"){const selected=new Date(v+"T12:00:00"),start=new Date(selected),day=(selected.getDay()+6)%7;start.setDate(selected.getDate()-day);start.setHours(0,0,0,0);const end=new Date(start);end.setDate(start.getDate()+6);end.setHours(23,59,59,999);return {start,end,label:start.toLocaleDateString("tr-TR")+" – "+end.toLocaleDateString("tr-TR")}}const selected=new Date(v+"-01T12:00:00"),start=new Date(selected.getFullYear(),selected.getMonth(),1),end=new Date(selected.getFullYear(),selected.getMonth()+1,0,23,59,59,999);return {start,end,label:selected.toLocaleDateString("tr-TR",{month:"long",year:"numeric"})}};
  const updateHint=()=>{try{const r=getRange();hint.textContent=(kind.value==="weekly"?"Seçilen hafta · ":"Seçilen ay · ")+r.label+(kind.value==="weekly"?" · Pazartesi–Pazar":"")}catch{hint.textContent="Dönem seçimi bekleniyor."}};
  kind.addEventListener("change",setDefault);period.addEventListener("change",updateHint);setDefault();
  btn.addEventListener("click",async()=>{
   btn.disabled=true;btn.textContent="Poster hazırlanıyor…";
   try{
    const range=getRange(),eligible=d.matches.filter(m=>{
     const dt=new Date(m.match_date),hasScore=m.goals_for!==null&&m.goals_for!==undefined&&m.goals_against!==null&&m.goals_against!==undefined;
     return Number.isFinite(dt.getTime())&&dt>=range.start&&dt<=range.end&&hasScore&&["next","eml","tournament"].includes(matchCategory(m,cm.get(String(m.competition_id))));
    });
    if(!eligible.length)throw new Error("Seçilen dönemde tamamlanmış NEX, EML veya turnuva maçı bulunamadı.");
    const ids=new Set(eligible.map(m=>String(m.id))),ratings=d.stats.filter(r=>ids.has(String(r.match_id))&&r.played!==false&&r.rating!==null&&Number.isFinite(Number(r.rating)));
    const totals=new Map();
    ratings.forEach(r=>{
     const t=totals.get(String(r.player_id))||{total:0,count:0,goals:0,assists:0,matchIds:new Set()};
     const mid=String(r.match_id);
     if(!t.matchIds.has(mid)){t.total+=Number(r.rating);t.count++;t.matchIds.add(mid);}
     t.goals+=Number(r.goals||0);t.assists+=Number(r.assists||0);
     totals.set(String(r.player_id),t);
    });
    const minMatches=kind.value==="weekly"?2:5;
    const ranked=[...totals].map(([id,t])=>({player:d.players.find(p=>String(p.id)===id),total:t.total,count:t.count,average:t.count?t.total/t.count:0,goals:t.goals,assists:t.assists,matchDetails:[...t.matchIds].map(mid=>{const match=eligible.find(m=>String(m.id)===mid);const stat=ratings.find(r=>String(r.player_id)===id&&String(r.match_id)===mid);const comp=match?cm.get(String(match.competition_id)):null;return {opponent:match?.opponent||"Rakip belirtilmedi",date:match?.match_date?new Date(match.match_date).toLocaleDateString("tr-TR"):"Tarih yok",competition:comp?.title||match?.competition||"Organizasyon",score:match&&match.goals_for!=null&&match.goals_against!=null?String(match.goals_for)+"-"+String(match.goals_against):"—",rating:Number(stat?.rating||0),goals:Number(stat?.goals||0),assists:Number(stat?.assists||0)}})}))
     .filter(x=>x.player&&x.count>=minMatches)
     .sort((a,b)=>b.average-a.average||(b.goals+b.assists)-(a.goals+a.assists)||b.total-a.total||b.count-a.count);
    const winner=ranked[0];
    if(!winner)throw new Error(kind.value==="weekly"?"Haftanın oyuncusu için en az 2 maçta ratingi bulunan oyuncu yok.":"Ayın oyuncusu için en az 5 maçta ratingi bulunan oyuncu yok.");
    const p=winner.player;
    const {data:latestProfile,error:profileError}=await db.from("profiles")
      .select("id,display_name,username,first_position,second_position,third_position,position,shirt_number")
      .eq("id",p.id).single();
    if(profileError)throw new Error("Kazanan oyuncunun forma numarası okunamadı: "+profileError.message);
    if(!latestProfile)throw new Error("Kazanan oyuncunun profili bulunamadı.");
    const position=latestProfile.first_position||latestProfile.position||latestProfile.second_position||latestProfile.third_position||p.first_position||p.position||"—";
    const shirtNumber=latestProfile.shirt_number;
    if(shirtNumber===null||shirtNumber===undefined||shirtNumber==="")throw new Error((latestProfile.display_name||latestProfile.username||"Kazanan oyuncu")+" için forma numarası kayıtlı görünmüyor. Oyuncu listesinden tekrar kaydet.");
    const blob=await createPlayerAwardPosterJpeg({playerName:latestProfile.display_name||latestProfile.username||p.display_name||p.username||"Oyuncu",shirtNumber,position,averageRating:winner.average,matchCount:winner.count,goals:winner.goals,assists:winner.assists,periodLabel:range.label,awardType:kind.value});
    const url=URL.createObjectURL(blob);const matchRows=winner.matchDetails.slice().sort((a,b)=>a.date.localeCompare(b.date,"tr"));$("media-preview").innerHTML='<img class="media-poster-preview weekly-award-preview" src="'+url+'" alt="Venom FC oyuncu ödülü posteri"><section class="panel award-match-breakdown"><h3>Oyuncunun maçları · '+winner.count+'</h3><div class="award-match-list">'+matchRows.map(m=>'<article class="award-match-row"><div><strong>'+escapeHtml(m.opponent)+'</strong><small>'+escapeHtml(m.date)+' · '+escapeHtml(m.competition)+'</small></div><b>'+escapeHtml(m.score)+'</b><span>R '+m.rating.toFixed(1)+' · G '+m.goals+' · A '+m.assists+'</span></article>').join("")+'</div></section>';
    await shareJpeg(blob,"venom-fc-"+(kind.value==="weekly"?"haftanin":"ayin")+"-oyuncusu.jpg","Venom FC · "+(kind.value==="weekly"?"Haftanın":"Ayın")+" Oyuncusu");
   }catch(e){toast(e.message||"Poster oluşturulamadı")}finally{btn.disabled=false;btn.textContent="Posteri oluştur ve paylaş"}
  });
 }catch(e){root.innerHTML='<div class="empty">'+escapeHtml(e.message)+'</div>'}
}
async function renderRivalAnalysis(){
 const root=$("page-content");root.innerHTML='<div class="empty">Rakip geçmişi hazırlanıyor…</div>';
 try{const d=await loadClubAnalytics(),groups=new Map();
 d.matches.filter(m=>m.goals_for!==null&&m.goals_against!==null&&m.match_type!=="training").forEach(m=>{const name=String(m.opponent||"Rakip belirtilmedi").trim(),key=name.toLocaleLowerCase("tr-TR"),g=groups.get(key)||{name,matches:[],wins:0,draws:0,losses:0,gf:0,ga:0};g.matches.push(m);g.gf+=Number(m.goals_for)||0;g.ga+=Number(m.goals_against)||0;if(Number(m.goals_for)>Number(m.goals_against))g.wins++;else if(Number(m.goals_for)===Number(m.goals_against))g.draws++;else g.losses++;groups.set(key,g)});
 const rows=[...groups.values()].sort((x,y)=>y.matches.length-x.matches.length||x.name.localeCompare(y.name,"tr"));
 root.innerHTML='<div class="panel"><div class="row-between"><div><p class="eyebrow">GEÇMİŞE DAYALI ANALİZ</p><h3>Rakip Analizi</h3><p class="muted small">Yalnızca uygulamaya kaydedilmiş, skoru girilmiş lig ve turnuva maçları.</p></div><button type="button" class="whatsapp-share-btn" id="rival-whatsapp-share">WhatsApp ile paylaş</button></div><div class="rival-list">'+(rows.length?rows.map(x=>'<article class="rival-row"><div><strong>'+escapeHtml(x.name)+'</strong><small>'+x.matches.length+' karşılaşma</small></div><div class="rival-stat">'+x.wins+'<small>G</small></div><div class="rival-stat">'+x.draws+'<small>B</small></div><div class="rival-stat">'+x.losses+'<small>M</small></div><div class="rival-stat rival-extra">'+x.gf+'-'+x.ga+'<small>Gol</small></div></article>').join(""):'<div class="empty">Rakip analizi için henüz kaydedilmiş maç bulunmuyor.</div>')+'</div></div>';
 $("rival-whatsapp-share").onclick=()=>shareWhatsAppText(["VENOM FC · RAKİP ANALİZİ",...rows.slice(0,20).map(x=>x.name+" · "+x.matches.length+" maç · "+x.wins+"G "+x.draws+"B "+x.losses+"M · Gol "+x.gf+"-"+x.ga)].join(String.fromCharCode(10)));
 }catch(e){root.innerHTML='<div class="empty">'+escapeHtml(e.message||"Rakip analizi açılamadı.")+'</div>'}
}
async function renderPage(page){
  currentPage=page;
  $("page-content")?.classList.toggle("analytics-page",["analytics","stats","clubStrength","orgPerformance"].includes(page));
  document.querySelectorAll("[data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
 document.querySelectorAll("[data-mobile-nav]").forEach(b=>b.classList.toggle("active",b.dataset.mobileNav===(page==="overview"?"overview":page==="players"?"players":page==="matches"?"matches":page==="analytics"||page==="stats"||page==="clubStrength"||page==="orgPerformance"?"analytics":"")));
  const titles={overview:"Kulüp Ana Ekranı",rivalAnalysis:"Rakip Analizi",players:"Oyuncular",squad:"Maç Kadroları",matches:"Organizasyonlar",league:"NEXT ve EML Lig Merkezi",calendar:"Takvim",analytics:"Analiz Merkezi",stats:"Analiz Merkezi",matchAnalysis:"Maç Raporu",clubStrength:"Analiz Merkezi",orgPerformance:"Analiz Merkezi",mediaCenter:"Kulüp Medya Merkezi",development:"Oyuncu Gelişim Merkezi",compare:"Oyuncu Karşılaştırma",tacticsBoard:"Taktik Tahtası",approvals:"Üye Onayları",tracker:"Tracker Takım Ayarları",daySquad:"Kadro ve Taktik Merkezi"};
  $("page-title").textContent=titles[page]||"Takım";
  if(page==="rivalAnalysis"){await renderRivalAnalysis();return}
  if(page==="tacticsBoard"){await renderTacticsBoard();return}
  if(page==="approvals"){await renderApprovals();return}
  if(page==="tracker"){await renderTrackerSettings();return}
  if(page==="squad"){await renderSquad();return}
  if(page==="daySquad"){await renderDaySquad();await enhanceTacticsCenter();return}
  if(page==="matches"){await renderMatches();return}
  if(page==="league"){await renderLeagueTracking();return}
  if(page==="calendar"){await renderCalendar();return}
  if(["analytics","stats","clubStrength","orgPerformance"].includes(page)){await renderAnalyticsCenter();return}
  if(page==="matchAnalysis"){await renderMatchAnalysis();return}
  if(page==="mediaCenter"){await renderMediaCenter();return}
  if(page==="development"){await renderDevelopmentCenter();return}
  if(page==="compare"){await renderPlayerComparison();return}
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
const TOURNAMENT_STAGE_MARKER="[[FC27_STAGES:";
const TOURNAMENT_RESULT_MARKER="[[FC27_RESULT:";
function tournamentResult(note){const raw=String(note||""),i=raw.indexOf(TOURNAMENT_RESULT_MARKER);if(i<0)return null;const end=raw.indexOf("]]",i);if(end<0)return null;try{return JSON.parse(decodeURIComponent(raw.slice(i+TOURNAMENT_RESULT_MARKER.length,end)))}catch{return null}}
function withTournamentResult(note,result){const raw=String(note||"");const i=raw.indexOf(TOURNAMENT_RESULT_MARKER);const clean=(i<0?raw:raw.slice(0,i)).trim();return clean+(result?"\\n"+TOURNAMENT_RESULT_MARKER+encodeURIComponent(JSON.stringify(result))+"]]":"")}

function competitionStages(note){const raw=String(note||""),i=raw.indexOf(TOURNAMENT_STAGE_MARKER);if(i<0)return [];const end=raw.indexOf("]]",i);if(end<0)return [];try{const v=JSON.parse(decodeURIComponent(raw.slice(i+TOURNAMENT_STAGE_MARKER.length,end)));return Array.isArray(v)?v.filter(x=>typeof x==="string"&&x.trim()).map(x=>x.trim()):[]}catch{return []}}
function cleanCompetitionNote(note){const raw=String(note||"");const positions=[raw.indexOf(TOURNAMENT_STAGE_MARKER),raw.indexOf(TOURNAMENT_RESULT_MARKER)].filter(i=>i>=0);return (positions.length?raw.slice(0,Math.min(...positions)):raw).trim()}
function withTournamentStages(note,stages){const clean=cleanCompetitionNote(note),valid=(stages||[]).map(x=>String(x).trim()).filter(Boolean);return clean+(valid.length?"\n"+TOURNAMENT_STAGE_MARKER+encodeURIComponent(JSON.stringify(valid))+"]]":"")}

function localDateTimeInput(value){const d=value?new Date(value):new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
function displayDateTime(value){return new Date(value).toLocaleString("tr-TR",{dateStyle:"medium",timeStyle:"short"})}
function positionSelectHtml(id,selected="",required=false){return `<select id="${id}" ${required?"required":""}>${positionOptions(selected)}</select>`}
function openPositionEditor(player){
  const overlay=document.createElement("div");overlay.className="picker-overlay";
  const cur=[player.first_position||player.position||"",player.second_position||"",player.third_position||""];
  overlay.innerHTML=`<div class="picker-sheet" role="dialog" aria-modal="true"><div class="picker-head"><div><p class="eyebrow">MEVKİ DÜZENLE</p><h3>${escapeHtml(player.display_name||player.username||"Oyuncu")}</h3>${player.username?`<p class="muted small">@${escapeHtml(player.username)}</p>`:""}</div><button type="button" class="icon-btn" data-close aria-label="Kapat">✕</button></div><label>1. mevki<select id="pe-1">${positionOptions(cur[0])}</select></label><label>2. mevki<select id="pe-2">${positionOptions(cur[1])}</select></label><label>3. mevki<select id="pe-3">${positionOptions(cur[2])}</select></label><button type="button" class="action-btn green picker-clear" id="pe-save">Kaydet</button></div>`;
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

function openLicenseEditor(player,existing){
 if(!player)return;const overlay=document.createElement("div");overlay.className="picker-overlay";
 overlay.innerHTML=`<div class="picker-sheet" role="dialog" aria-modal="true"><div class="picker-head"><h3>${escapeHtml(player.display_name||player.username)} · Lisans</h3>${player.username?`<p class="muted small">@${escapeHtml(player.username)}</p>`:""}<button class="icon-btn" data-close>✕</button></div><p>Lisanslı olduğu ligleri seç.</p><label><input type="checkbox" value="eml" ${existing.includes("eml")?"checked":""}> EML</label><label><input type="checkbox" value="nex" ${existing.includes("nex")?"checked":""}> NEX</label><button class="action-btn green" data-save>Kaydet</button></div>`;
 overlay.addEventListener("click",async e=>{if(e.target===overlay||e.target.closest("[data-close]")){overlay.remove();return}const btn=e.target.closest("[data-save]");if(!btn)return;btn.disabled=true;
 try{const licenses=Array.from(overlay.querySelectorAll("input:checked")).map(x=>x.value),{data:{session}}=await db.auth.getSession();
 const r=await fetch("/api/manage-player",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({action:"license_edit",playerId:player.id,licenses})});
 const out=await r.json();if(!r.ok)throw Error(out.error||"Kaydedilemedi.");overlay.remove();toast("Lisanslar kaydedildi.");await renderPlayers()}catch(err){btn.disabled=false;toast(err.message)}
 });document.body.appendChild(overlay);
}
async function openPlayerAdminEditor(player){
  const overlay=document.createElement("div");overlay.className="picker-overlay";
  overlay.innerHTML=`<div class="picker-sheet" role="dialog" aria-modal="true"><div class="picker-head"><div><p class="eyebrow">OYUNCU DÜZENLE</p><h3>${escapeHtml(player.display_name||player.username)}</h3>${player.username?`<p class="muted small">@${escapeHtml(player.username)}</p>`:""}</div><button type="button" class="icon-btn" data-close>✕</button></div>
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
async function deletePlayerAccount(player,button){
  if(!player||player.role==="captain"){toast("Kaptan hesabı bu ekrandan silinemez.");return}
  if(!confirm((player.display_name||player.username)+" hesabı kalıcı olarak silinecek. Oyuncu istatistikleri de silinecek. Devam edilsin mi?"))return;
  const check=prompt("Onaylamak için kullanıcı adını yaz: "+player.username);
  if(check===null||normalizeUsername(check)!==normalizeUsername(player.username||"")){toast("Onay eşleşmedi; işlem iptal edildi.");return}
  const originalText=button?button.textContent:"Hesabı sil";
  if(button){button.disabled=true;button.textContent="Siliniyor…"}
  toast("Hesap silme işlemi başlatıldı…");
  try{
    const sessionResult=await db.auth.getSession();const session=sessionResult.data&&sessionResult.data.session;
    if(!session)throw new Error("Oturum bulunamadı. Çıkış yapıp tekrar giriş yap.");
    const r=await fetch("/api/manage-player",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({action:"delete",playerId:player.id})});
    const raw=await r.text();let out={};try{out=raw?JSON.parse(raw):{}}catch(_){out={detail:raw}}
    if(!r.ok)throw new Error([out.error,out.detail,out.supabase_status?"HTTP "+out.supabase_status:"HTTP "+r.status].filter(Boolean).join(" — ")||"Hesap silinemedi.");
    toast("Oyuncu hesabı tamamen silindi.");await renderPlayers();
  }catch(e){toast("Silme başarısız: "+(e&&e.message?e.message:"Bilinmeyen hata"));if(button){button.disabled=false;button.textContent=originalText}}
}
function matchCategory(match,competition){
 const kind=String(competition?.event_type||match?.match_type||"").toLowerCase();
 const name=String(competition?.title||match?.competition||"").toLocaleLowerCase("tr-TR");
 if(kind==="training"||name.includes("antrenman"))return "training";
 if(kind==="tournament"||name.includes("turnuva"))return "tournament";
 if(name.includes("next")||name.includes("nex süper lig"))return "next";
 if(name.includes("eml"))return "eml";
 if(kind==="league")return "otherLeague";
 return "other";
}
async function openPlayerProfile(playerId){
 const overlay=document.createElement("div");overlay.className="picker-overlay player-profile-overlay";
 overlay.innerHTML='<div class="picker-sheet player-profile-sheet"><div class="empty">Oyuncu profili yükleniyor…</div></div>';
 const close=()=>overlay.remove();overlay.addEventListener("click",e=>{if(e.target===overlay||e.target.closest("[data-profile-close]"))close()});document.body.appendChild(overlay);
 try{
  const [pRes,sRes,cRes]=await Promise.all([
   db.from("profiles").select("id,display_name,username,first_position,second_position,third_position,position,shirt_number").eq("id",playerId).maybeSingle(),
   db.from("player_stats").select("player_id,match_id,goals,assists,rating,played").eq("player_id",playerId),
   db.from("team_competitions").select("id,event_type,title")
  ]);
  if(pRes.error)throw pRes.error;if(sRes.error)throw sRes.error;if(cRes.error)throw cRes.error;
  const p=pRes.data;if(!p)throw new Error("Oyuncu bulunamadı.");
  const rows=(sRes.data||[]).filter(r=>r.played!==false),ids=[...new Set(rows.map(r=>r.match_id).filter(Boolean))];let matches=[];
  if(ids.length){const mr=await db.from("matches").select("id,competition_id,opponent,match_date,match_type,competition,source,tracker_team_id,raw_payload").in("id",ids);if(mr.error)throw mr.error;matches=mr.data||[]}
  const comps=new Map((cRes.data||[]).map(c=>[String(c.id),c])),mm=new Map(matches.map(m=>[String(m.id),m]));
  const rowsWithMatch=rows.map(r=>({...r,match:mm.get(String(r.match_id))})).filter(r=>r.match);
  const allMatchStats=ids.length?(await db.from("player_stats").select("player_id,match_id,rating,played").in("match_id",ids)): {data:[],error:null};
  if(allMatchStats.error)throw allMatchStats.error;
  const sheet=overlay.querySelector(".player-profile-sheet");
  let active="all";
  const labels=[["all","Genel"],["next","NEX Süper Lig"],["eml","EML Lig"],["otherLeague","Diğer Lig"],["tournament","Turnuvalar"],["training","Antrenmanlar"]];
  const render=()=>{
   const selected=active==="all"?rowsWithMatch:rowsWithMatch.filter(r=>matchCategory(r.match,comps.get(String(r.match.competition_id)))===active);
   const goals=selected.reduce((n,r)=>n+(Number(r.goals)||0),0),assists=selected.reduce((n,r)=>n+(Number(r.assists)||0),0),ratings=selected.filter(r=>r.rating!==null&&Number.isFinite(Number(r.rating))).map(r=>Number(r.rating)),avg=ratings.length?ratings.reduce((n,v)=>n+v,0)/ratings.length:null,history=selected.slice().sort((a,b)=>new Date(b.match.match_date||0)-new Date(a.match.match_date||0)),appearances=new Set(history.map(r=>String(r.match_id))).size;
   const idsInScope=new Set(history.map(r=>String(r.match_id))),best=new Map();
   (allMatchStats.data||[]).filter(r=>r.played!==false&&idsInScope.has(String(r.match_id))).forEach(r=>{if(r.rating===null)return;const k=String(r.match_id),v=Number(r.rating),old=best.get(k);if(Number.isFinite(v)&&(!old||v>old.rating))best.set(k,{player_id:r.player_id,rating:v})});
   const mvp=[...best.values()].filter(x=>x.player_id===playerId).length;
   const ratedHistory=history.filter(r=>r.rating!==null&&Number.isFinite(Number(r.rating))),recent5=ratedHistory.slice(0,5),recent10=ratedHistory.slice(0,10),mean=list=>list.length?list.reduce((n,r)=>n+Number(r.rating),0)/list.length:null,highest=ratedHistory.length?Math.max(...ratedHistory.map(r=>Number(r.rating))):null;
   const metrics=[["MAÇ",appearances],["GOL",goals],["ASİST",assists],["ORT. RATING",avg===null?"—":avg.toFixed(2)],["MVP",mvp],["GOL / MAÇ",appearances?(goals/appearances).toFixed(2):"0"],["ASİST / MAÇ",appearances?(assists/appearances).toFixed(2):"0"],["SON 5 RATING",mean(recent5)===null?"—":mean(recent5).toFixed(2)],["SON 10 RATING",mean(recent10)===null?"—":mean(recent10).toFixed(2)],["EN YÜKSEK RATING",highest===null?"—":highest.toFixed(1)]];
   const chart=history.slice(0,8).reverse().map(r=>{const v=r.rating===null?0:Number(r.rating)||0,dt=r.match.match_date;return '<div class="profile-rating-col"><strong>'+(v?v.toFixed(1):"—")+'</strong><i style="height:'+Math.max(4,Math.min(100,v*10))+'%"></i><small>'+(dt?new Date(dt).toLocaleDateString("tr-TR",{day:"2-digit",month:"2-digit"}):"—")+'</small></div>'}).join("");
   const log=history.map(r=>'<div class="profile-match-row"><div class="profile-match-main"><b>'+escapeHtml(r.match.opponent||"Rakip bilgisi yok")+'</b><small>'+ (r.match.match_date?displayDateTime(r.match.match_date):"Tarih yok")+' · '+escapeHtml(comps.get(String(r.match.competition_id))?.title||r.match.competition||"")+'</small></div><div class="profile-match-stats"><span>⚽ '+(Number(r.goals)||0)+'</span><span>🎯 '+(Number(r.assists)||0)+'</span><b>'+(r.rating===null?"—":Number(r.rating).toFixed(1))+'</b></div></div>').join("");
   sheet.innerHTML='<div class="picker-head"><div><p class="eyebrow">OYUNCU KARİYERİ</p><h3>'+escapeHtml(p.display_name||p.username||"Oyuncu")+'</h3><p class="muted small">'+(p.username?"@"+escapeHtml(p.username)+" · ":"") +escapeHtml(playerPrefsText(p))+'</p></div><button type="button" class="icon-btn" data-profile-close>✕</button></div><div class="profile-hero"><div class="pcard-avatar">'+escapeHtml(playerInitials(p))+'</div><div><strong>'+escapeHtml(p.display_name||"Oyuncu")+'</strong><small>'+(p.username?"@"+escapeHtml(p.username):"")+'</small></div><span class="profile-ovr">'+(avg===null?"—":avg.toFixed(1))+'<small>ORT. RATING</small></span></div><div class="profile-category-tabs">'+labels.map(([key,label])=>'<button type="button" class="profile-category-tab '+(active===key?"active":"")+'" data-profile-category="'+key+'">'+label+'</button>').join("")+'</div><div class="profile-export-row"><button type="button" class="action-btn green" data-profile-jpeg>İstatistikleri JPEG dışa aktar</button></div><div class="profile-metrics">'+metrics.map(x=>'<div class="profile-metric"><span>'+x[0]+'</span><strong>'+x[1]+'</strong></div>').join("")+'</div>'+'<section class="profile-section"><h4>Son maç reytingleri</h4>'+(chart?'<div class="profile-rating-chart">'+chart+'</div>':'<div class="empty">Bu kategoride reyting geçmişi yok.</div>')+'</section><section class="profile-section"><h4>Maç geçmişi · '+history.length+' kayıt</h4><div class="profile-match-list">'+(log||'<div class="empty">Bu kategoride maç bulunamadı.</div>')+'</div></section>';
   sheet.querySelector("[data-profile-close]").addEventListener("click",close);
   sheet.querySelector("[data-profile-jpeg]").addEventListener("click",async()=>{
    try{
     const trendRows=ratedHistory.slice(0,10).reverse();
     const categoryDefs=[
      ["next","NEX Süper Lig"],["eml","EML Lig"],["otherLeague","Diğer Lig"],["tournament","Turnuva"],["training","Antrenman"],["other","Diğer"]
     ];
     const categoryRows=categoryDefs.map(([key,label])=>{
      const list=selected.filter(r=>matchCategory(r.match,comps.get(String(r.match.competition_id)))===key);
      const rated=list.filter(r=>r.rating!==null&&Number.isFinite(Number(r.rating)));
      return {label,matches:new Set(list.map(r=>String(r.match_id))).size,goals:list.reduce((n,r)=>n+(Number(r.goals)||0),0),assists:list.reduce((n,r)=>n+(Number(r.assists)||0),0),avg:rated.length? rated.reduce((n,r)=>n+Number(r.rating),0)/rated.length:null};
     }).filter(x=>x.matches>0);
     const categoryLabels=categoryRows.map(x=>x.label);
     const categoryCharts=categoryRows.length?[
      {type:"groupedBar",title:"Organizasyon türüne göre maç sayısı",labels:categoryLabels,series:[{name:"Oynanan maç",color:"#a7f36b",values:categoryRows.map(x=>x.matches)}],digits:0},
      {type:"groupedBar",title:"Organizasyon türüne göre ortalama rating",labels:categoryLabels,series:[{name:"Ort. rating",color:"#a78bfa",values:categoryRows.map(x=>x.avg??0)}],digits:2},
      {type:"groupedBar",title:"Gol ve asist katkısı",labels:categoryLabels,series:[{name:"Gol",color:"#f5a623",values:categoryRows.map(x=>x.goals)},{name:"Asist",color:"#55b8ff",values:categoryRows.map(x=>x.assists)}],digits:0}
     ]:[];
     const recentFive=recent10.slice(0,5),previousFive=recent10.slice(5,10);
     const formMean=list=>list.length?list.reduce((n,r)=>n+Number(r.rating),0)/list.length:null;
     const formCharts=recent10.length?[
      {type:"line",title:"Son 10 maç rating formu",labels:trendRows.map(r=>r.match.match_date?new Date(r.match.match_date).toLocaleDateString("tr-TR",{day:"2-digit",month:"2-digit"}):"—"),series:[{name:"Maç rating",color:"#a78bfa",values:trendRows.map(r=>Number(r.rating)||0)}]},
      {type:"groupedBar",title:"Form karşılaştırması · son 5 / önceki 5",labels:["Rating ortalaması"],series:[{name:"Son 5 maç",color:"#a7f36b",values:[formMean(recentFive)??0]},{name:"Önceki 5 maç",color:"#55b8ff",values:[formMean(previousFive)??0]}],digits:2}
     ]:[];
     const summary=appearances+" maç  ·  "+goals+" gol  ·  "+assists+" asist  ·  Ort. rating "+(avg===null?"—":avg.toFixed(2))+"  ·  MVP "+mvp;
     const reportMetrics=[{label:"Oynanan maç",value:appearances},{label:"Gol",value:goals,color:"#f5a623"},{label:"Asist",value:assists,color:"#55b8ff"},{label:"Ortalama rating",value:avg===null?"—":avg.toFixed(2),color:"#a78bfa"},{label:"MVP",value:mvp},{label:"Gol / maç",value:appearances?(goals/appearances).toFixed(2):"0"},{label:"Asist / maç",value:appearances?(assists/appearances).toFixed(2):"0"},{label:"Son 5 rating",value:formMean(recentFive)===null?"—":formMean(recentFive).toFixed(2)},{label:"En yüksek rating",value:highest===null?"—":highest.toFixed(1)}];
     const reportCharts=[...categoryCharts.map(c=>c.title==="Organizasyon türüne göre ortalama rating"?{...c,scaleMax:10}:c),...formCharts];
     const blob=await createReportJpeg({title:p.display_name||p.username||"Oyuncu",subtitle:(p.username?"@"+p.username+" · ":"")+playerPrefsText(p)+" · "+(labels.find(x=>x[0]===active)?.[1]||"Genel"),metrics:reportMetrics,players:[],charts:reportCharts,notes:[summary,"Rating grafikleri 0–10 ölçeğinde gösterilir. Yalnızca kaydedilmiş maç verileri · Rapor tarihi "+new Date().toLocaleDateString("tr-TR")]});
     await shareJpeg(blob,"fc27-"+String(p.username||p.display_name||"oyuncu").replace(/[^a-z0-9]+/gi,"-")+"-istatistik.jpg","Oyuncu performans raporu");
    }catch(err){toast(err.message||"JPEG oluşturulamadı.")}
   });
   sheet.querySelectorAll("[data-profile-category]").forEach(b=>b.addEventListener("click",()=>{active=b.dataset.profileCategory;render()}));
  };
  render();
 }catch(err){overlay.querySelector(".player-profile-sheet").innerHTML='<div class="empty">'+escapeHtml(err.message)+'</div><button type="button" class="action-btn" data-profile-close>Kapat</button>';overlay.querySelector("[data-profile-close]").addEventListener("click",close)}
}

async function fetchClubLicenses(){
 const {data:{session}}=await db.auth.getSession();if(!session)throw Error("Oturum yok.");
 const r=await fetch("/api/manage-player",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({action:"licenses"})});
 const out=await r.json();if(!r.ok)throw Error(out.error||"Lisanslar okunamadı.");return out.licenses||{};
}
function licenseLabel(v){return Array.isArray(v)&&v.length?v.map(x=>x.toUpperCase()).join(" / "):"Lisans yok"}
function licenseBadges(v){
 return Array.isArray(v)&&v.length?v.filter(x=>x==="eml"||x==="nex").map(x=>'<span class="license-crest '+x+'" title="'+x.toUpperCase()+' lisansı"><svg viewBox="0 0 44 38" aria-hidden="true"><path d="M2 3 L22 0 L42 3 L40 23 Q35 32 22 38 Q9 32 4 23Z" fill="currentColor"/><path d="M5 5 L22 3 L39 5 L37 22 Q32 29 22 34 Q12 29 7 22Z" fill="none" stroke="white" stroke-opacity=".6" stroke-width="1.2"/></svg><b>'+x.toUpperCase()+'</b></span>').join(""):'<small class="muted">Perm yok</small>';
}
async function renderPlayers(){
  // Oyuncu sayfasındaki yönetim işlemleri yalnızca kaptana açık.
  const manager=currentProfile?.role==="captain";
  const content=$("page-content");
  const {data,error}=await db.from("profiles").select("id,username,display_name,first_position,second_position,third_position,position,shirt_number,role").eq("status","approved");
  if(error){content.innerHTML=`<div class="empty">${escapeHtml(error.message)}</div>`;return}
  let licenses;try{licenses=await fetchClubLicenses()}catch(e){content.innerHTML='<div class="empty">'+escapeHtml(e.message)+'</div>';return}
  const players=sortPlayersByPosition(data||[]),statsRes=await db.from("player_stats").select("player_id,match_id,goals,assists,rating,played");
  const agg=playerAggregates(statsRes.data||[]);
  const groupLabels=["Kaleci","Defans","Orta saha","Forvet","Mevki belirtilmemiş"];
  const grouped=new Map(groupLabels.map(label=>[label,[]]));
  for(const p of players){const primary=p.first_position||p.position||"";grouped.get(POSITION_GROUPS[primary]||"Mevki belirtilmemiş").push(p)}
  const orderedKeys=groupLabels.filter(label=>grouped.get(label).length);
  const listHtml=orderedKeys.map(label=>{
    const rows=grouped.get(label).sort((a,b)=>(POSITION_ORDER[a.first_position||a.position||""]??99)-(POSITION_ORDER[b.first_position||b.position||""]??99)||String(a.display_name||a.username||"").localeCompare(String(b.display_name||b.username||""),"tr")).map(p=>{
      const prefs=[p.first_position||p.position,p.second_position,p.third_position].filter(Boolean).map(x=>POSITION_NAMES[x]||x).join(" · ")||"Mevki yok";
      return `<article class="player-list-row" data-roster-id="${p.id}">
        <div class="player-list-identity"><div class="player-list-number">${p.shirt_number!=null?"#"+escapeHtml(p.shirt_number):"—"}</div><div class="player-list-name"><strong>${escapeHtml(p.display_name||"Oyuncu")}</strong><small>@${escapeHtml(p.username||"—")}</small><small class="player-list-position">${escapeHtml(prefs)}</small><span class="license-badges" aria-label="Lisanslar">${licenseBadges(licenses[p.id])}</span></div></div>
        <div class="player-shirt-control">${manager?`<label>Forma no.<input type="number" min="0" max="99" inputmode="numeric" value="${p.shirt_number??""}" data-shirt-input="${p.id}" aria-label="Forma numarası"></label><button type="button" class="action-btn" data-shirt-save="${p.id}">Kaydet</button>`:`<span class="muted small">Forma #${p.shirt_number!=null?escapeHtml(p.shirt_number):"—"}</span>`}</div>
        <div class="player-list-actions">${manager?`<details class="player-menu"><summary aria-label="Oyuncu işlemleri">•••</summary><div class="player-menu-items"><button type="button" class="action-btn" data-license-player="${p.id}">Lisans</button><button type="button" class="action-btn" data-edit-player="${p.id}">Düzenle</button><button type="button" class="delete-btn" data-delete-player="${p.id}">Sil</button></div></details>`:""}</div>
      </article>`;
    }).join("");
    return `<section style="padding:4px 0 14px"><div class="row-between" style="padding:10px 0"><h3 style="margin:0">${escapeHtml(label)}</h3><span class="muted small">${grouped.get(label).length} oyuncu</span></div>${rows}</section>`;
  }).join("");
  content.innerHTML=`${manager?brandPanelHtml():""}<div class="panel"><h3>Mevki tercihlerim</h3><form id="my-positions-form" class="position-form"><label>1. mevki${positionSelectHtml("my-position-1",currentProfile.first_position||currentProfile.position||"",true)}</label><label>2. mevki${positionSelectHtml("my-position-2",currentProfile.second_position||"")}</label><label>3. mevki${positionSelectHtml("my-position-3",currentProfile.third_position||"")}</label><button class="action-btn green">Kaydet</button></form></div><div class="panel player-roster-print" id="player-roster-print"><div class="row-between" style="gap:10px;flex-wrap:wrap"><div><h3>Takım oyuncuları</h3><span class="muted small">${players.length} oyuncu · Kaleci, defans, orta saha, forvet</span></div><div style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="action-btn" id="print-player-list">Yazdır</button><button type="button" class="action-btn" id="export-player-list">CSV indir</button><button type="button" class="action-btn" id="share-player-list">Paylaş</button></div></div>${listHtml||'<div class="empty">Henüz onaylı oyuncu yok.</div>'}</div>`;
  // Oyuncu listesi filtreleri: mevcut grupları ve yönetim işlemlerini korur.
  const rosterPanel=content.querySelector(".player-roster-print");
  const filters=document.createElement("div");
  filters.className="roster-filters";
  filters.innerHTML='<input id="roster-search" type="search" placeholder="İsim veya kullanıcı ara" aria-label="Oyuncu ara"><select id="roster-league" aria-label="Lisans filtresi"><option value="">Tüm lisanslar</option><option value="nex">NEX</option><option value="eml">EML</option><option value="none">Lisanssız</option></select><select id="roster-position" aria-label="Mevki filtresi"><option value="">Tüm mevkiler</option>'+groupLabels.map(x=>'<option>'+escapeHtml(x)+'</option>').join("")+'</select><select id="roster-sort" aria-label="Sıralama"><option value="position">Mevkiye göre</option><option value="number">Forma numarasına göre</option><option value="name">İsme göre</option></select><span id="roster-count" class="muted small"></span>';
  rosterPanel.insertBefore(filters,rosterPanel.querySelector("section"));
  const rosterRows=[...rosterPanel.querySelectorAll(".player-list-row")];
  rosterRows.forEach((el,i)=>{const id=el.querySelector("[data-shirt-input]")?.dataset.shirtInput; const name=el.querySelector(".player-list-name strong")?.textContent; const p=players.find(x=>x.id===el.dataset.rosterId);if(p)el.dataset.rosterId=p.id;});
  const filterRoster=()=>{
    const q=$("roster-search").value.trim().toLocaleLowerCase("tr-TR"),league=$("roster-league").value,pos=$("roster-position").value,sort=$("roster-sort").value;
    let count=0; const sections=[...rosterPanel.querySelectorAll(":scope > section")];
    for(const el of rosterRows){const p=players.find(x=>x.id===el.dataset.rosterId);if(!p)continue;const l=licenses[p.id]||[],group=POSITION_GROUPS[p.first_position||p.position||""]||"Mevki belirtilmemiş";
      const show=(!q||[p.display_name,p.username].some(x=>String(x||"").toLocaleLowerCase("tr-TR").includes(q)))&&(!league||(league==="none"?!l.length:l.includes(league)))&&(!pos||group===pos);
      el.hidden=!show;if(show)count++;
    }
    for(const section of sections){const rows=[...section.querySelectorAll(".player-list-row")];section.hidden=!rows.some(x=>!x.hidden);rows.sort((a,b)=>{const pa=players.find(x=>x.id===a.dataset.rosterId),pb=players.find(x=>x.id===b.dataset.rosterId);if(!pa||!pb)return 0;if(sort==="number")return (pa.shirt_number??999)-(pb.shirt_number??999);if(sort==="name")return String(pa.display_name||pa.username).localeCompare(String(pb.display_name||pb.username),"tr");return (POSITION_ORDER[pa.first_position||pa.position]??99)-(POSITION_ORDER[pb.first_position||pb.position]??99);});rows.forEach(x=>section.appendChild(x));}
    $("roster-count").textContent=count+" / "+players.length+" oyuncu · NEX "+players.filter(p=>(licenses[p.id]||[]).includes("nex")).length+" · EML "+players.filter(p=>(licenses[p.id]||[]).includes("eml")).length;
  };
  filters.querySelectorAll("input,select").forEach(el=>el.addEventListener(el.tagName==="INPUT"?"input":"change",filterRoster));filterRoster();
  content.querySelectorAll("[data-license-player]").forEach(btn=>btn.addEventListener("click",()=>openLicenseEditor(players.find(p=>p.id===btn.dataset.licensePlayer),licenses[btn.dataset.licensePlayer]||[])));
  const playerListText=["VENOM FC · OYUNCU LİSTESİ",...["nex","eml"].flatMap(league=>["",league.toUpperCase()+" KADROSU",...groupLabels.filter(label=>grouped.get(label).some(p=>(licenses[p.id]||[]).includes(league))).flatMap(label=>[label.toLocaleUpperCase("tr-TR"),...grouped.get(label).filter(p=>(licenses[p.id]||[]).includes(league)).sort((a,b)=>(POSITION_ORDER[a.first_position||a.position||""]??99)-(POSITION_ORDER[b.first_position||b.position||""]??99)||String(a.display_name||a.username||"").localeCompare(String(b.display_name||b.username||""),"tr")).map(p=>"- "+(p.shirt_number!=null?"#"+p.shirt_number+" ":"")+(p.display_name||p.username||"Oyuncu")+" ("+(POSITION_NAMES[p.first_position||p.position]||p.first_position||p.position||"Mevki yok")+")")]),...(!players.some(p=>(licenses[p.id]||[]).includes(league))?["Henüz lisanslı oyuncu yok."]:[])]),...((players.some(p=>!(licenses[p.id]||[]).length))?["","LİSANSI OLMAYANLAR",...players.filter(p=>!(licenses[p.id]||[]).length).map(p=>"- "+(p.shirt_number!=null?"#"+p.shirt_number+" ":"")+(p.display_name||p.username||"Oyuncu"))]:[])].join("\n");
  $("print-player-list").addEventListener("click",()=>{
    const groups=groupLabels.filter(label=>grouped.get(label).length).map(label=>{
      const rows=grouped.get(label).slice().sort((a,b)=>(POSITION_ORDER[a.first_position||a.position||""]??99)-(POSITION_ORDER[b.first_position||b.position||""]??99)||String(a.display_name||a.username||"").localeCompare(String(b.display_name||b.username||""),"tr")).map(p=>`<tr><td class="num">${p.shirt_number??"—"}</td><td>${escapeHtml(p.display_name||p.username||"Oyuncu")}</td><td>${escapeHtml(p.username?"@"+p.username:"—")}</td><td>${escapeHtml([p.first_position||p.position,p.second_position,p.third_position].filter(Boolean).map(x=>POSITION_NAMES[x]||x).join(" · ")||"Mevki yok")}</td></tr>`).join("");
      return `<section><h2>${escapeHtml(label)}</h2><table><thead><tr><th>Forma</th><th>Oyuncu</th><th>Kullanıcı</th><th>Mevkiler</th></tr></thead><tbody>${rows}</tbody></table></section>`;
    }).join("");
    const win=window.open("","_blank","width=900,height=700");if(!win){toast("Yazdırma penceresi açılamadı. Açılır pencerelere izin ver.");return}
    win.document.write(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>VENOM FC Oyuncu Listesi</title><style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#17232b;margin:0}header{display:flex;justify-content:space-between;align-items:end;border-bottom:3px solid #6d35bc;padding-bottom:12px;margin-bottom:18px}header small{letter-spacing:2px;color:#6d35bc;font-weight:bold}h1{font-size:24px;margin:5px 0 0}header span{font-size:11px;color:#59656d}section{margin:16px 0 22px;break-inside:avoid}h2{font-size:14px;color:#55269a;border-bottom:1px solid #d8dce1;padding-bottom:7px}table{width:100%;border-collapse:collapse}th{background:#17232b;color:#fff;text-align:left;font-size:10px;padding:8px}td{padding:8px;border-bottom:1px solid #e1e5e8;font-size:11px}tr:nth-child(even) td{background:#f5f6f8}.num{font-weight:bold;color:#55269a;width:55px}footer{margin-top:24px;border-top:1px solid #d8dce1;padding-top:8px;color:#6b747b;font-size:9px}</style></head><body><header><div><small>VENOM FC · FC 27 MANAGER</small><h1>Takım Oyuncu Listesi</h1></div><span>${new Date().toLocaleDateString("tr-TR")}</span></header>${groups}<footer>VENOM FC · Kulüp oyuncu kadrosu</footer><script>window.onload=()=>{window.focus();window.print()}</script></body></html>`);win.document.close();
  });
  $("export-player-list").addEventListener("click",()=>{
    const csvRows=[["Grup","Forma no","Oyuncu adı","Kullanıcı adı","Mevkiler"]];
    groupLabels.filter(label=>grouped.get(label).length).forEach(label=>grouped.get(label).forEach(p=>csvRows.push([label,p.shirt_number??"",p.display_name||"",p.username||"",[p.first_position||p.position,p.second_position,p.third_position].filter(Boolean).map(x=>POSITION_NAMES[x]||x).join(" · ")])));
    const csv="\uFEFF"+csvRows.map(row=>row.map(value=>'"'+String(value??"").replace(/"/g,'""')+'"').join(";")).join("\r\n");
    downloadBlob(new Blob([csv],{type:"text/csv;charset=utf-8"}),"takim-oyuncu-listesi.csv");toast("Oyuncu listesi dışa aktarıldı.");
  });
  $("share-player-list").addEventListener("click",async()=>{
    try{
      if(navigator.share)await navigator.share({title:"Takım oyuncu listesi",text:playerListText});
      else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(playerListText);toast("Oyuncu listesi panoya kopyalandı.");}
      else{downloadBlob(new Blob([playerListText],{type:"text/plain;charset=utf-8"}),"takim-oyuncu-listesi.txt");toast("Paylaşım desteklenmiyor; liste indirildi.");}
    }catch(err){if(err.name!=="AbortError")toast("Paylaşım açılamadı.");}
  });
  if(manager)content.querySelectorAll("[data-shirt-save]").forEach(button=>button.addEventListener("click",async()=>{
    const player=players.find(p=>p.id===button.dataset.shirtSave),input=content.querySelector(`[data-shirt-input="${button.dataset.shirtSave}"]`);
    const raw=input?.value.trim()??"",shirt_number=raw===""?null:Number(raw);
    if(!player||shirt_number!==null&&(!Number.isInteger(shirt_number)||shirt_number<0||shirt_number>99)){toast("Forma numarası 0–99 arasında olmalı.");return}
    const original=button.textContent;button.disabled=true;button.textContent="Kaydediliyor…";
    try{
      const session=(await db.auth.getSession()).data.session;if(!session)throw new Error("Oturum bulunamadı; yeniden giriş yap.");
      const response=await fetch("/api/manage-player",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({action:"edit",playerId:player.id,display_name:player.display_name||player.username,username:player.username,shirt_number,first_position:player.first_position||player.position,second_position:player.second_position||null,third_position:player.third_position||null})});
      const result=await response.json();if(!response.ok)throw new Error([result.error,result.detail].filter(Boolean).join(" — ")||"Forma numarası kaydedilemedi.");
      if(result.shirt_number!==shirt_number)throw new Error("Sunucu kaydedilen forma numarasını doğrulayamadı.");
      player.shirt_number=result.shirt_number;
      const numberEl=button.closest(".player-list-row")?.querySelector(".player-list-number");
      if(numberEl)numberEl.textContent=result.shirt_number==null?"—":"#"+result.shirt_number;
      toast("Forma numarası kaydedildi ve veritabanında doğrulandı.");button.textContent="Kaydedildi";
      setTimeout(()=>{if(button.isConnected){button.disabled=false;button.textContent=original}},900);
    }catch(err){toast(err.message);button.disabled=false;button.textContent=original}
  }));
  if(manager){
    const panel=document.createElement("div");panel.className="panel";
    panel.innerHTML="<div class=\"row-between\"><h3>Tüm kullanıcı hesapları</h3><button class=\"action-btn\" id=\"load-all-users\">Listeyi getir</button></div><div id=\"all-users-list\" class=\"muted small\">Kayıtlı, bekleyen ve onaylı tüm hesapları görüntüle.</div>";
    content.appendChild(panel);
    const loadBtn=panel.querySelector("#load-all-users"),target=panel.querySelector("#all-users-list");
    loadBtn.addEventListener("click",async()=>{
      loadBtn.disabled=true;loadBtn.textContent="Yükleniyor…";target.textContent="Kullanıcılar getiriliyor…";
      try{
        const sessionResult=await db.auth.getSession(),session=sessionResult.data.session;
        if(!session)throw new Error("Oturum bulunamadı; yeniden giriş yap.");
        const response=await fetch("/api/list-users",{headers:{Authorization:"Bearer "+session.access_token}});
        const body=await response.json();if(!response.ok)throw new Error(body.error||"Liste alınamadı.");
        const statusNames={approved:"Onaylı",pending:"Onay bekliyor",rejected:"Reddedildi",profil_yok:"Profil kaydı yok"};
        const roleNames={captain:"Kaptan",assistant:"Yardımcı kaptan",player:"Oyuncu",profil_yok:"Tanımsız"};
        const wrap=document.createElement("div");
        const count=document.createElement("p");count.className="muted small";count.textContent=body.total+" hesap";wrap.appendChild(count);
        const table=document.createElement("table");table.className="data-table";table.style.width="100%";
        const head=document.createElement("thead"),hr=document.createElement("tr");
        ["Kullanıcı","Ad","Rol","Durum","Kayıt","İşlem"].forEach(label=>{const th=document.createElement("th");th.textContent=label;hr.appendChild(th)});head.appendChild(hr);table.appendChild(head);
        const tbody=document.createElement("tbody");
        body.users.forEach(u=>{
          const tr=document.createElement("tr");
          [u.username?"@"+u.username:"—",u.display_name||"—",roleNames[u.role]||u.role,statusNames[u.status]||u.status,u.created_at?new Date(u.created_at).toLocaleDateString("tr-TR"):"—"].forEach(value=>{const td=document.createElement("td");td.textContent=value;tr.appendChild(td)});
          const action=document.createElement("td");
          if(currentProfile.role==="captain"&&u.id!==currentUser.id&&u.role!=="captain"){
            const reset=document.createElement("button");reset.type="button";reset.className="action-btn";reset.textContent="Şifre sıfırla";reset.dataset.resetUser=u.id;reset.dataset.resetName=u.username||u.display_name||"oyuncu";action.appendChild(reset);
          }else{action.textContent="—"}
          tr.appendChild(action);tbody.appendChild(tr);
        });
        table.appendChild(tbody);wrap.appendChild(table);target.replaceChildren(wrap);
        wrap.querySelectorAll("[data-reset-user]").forEach(button=>button.addEventListener("click",async()=>{
          const temporaryPassword=prompt(button.dataset.resetName+" için yeni geçici şifreyi belirle (en az 8 karakter):");
          if(temporaryPassword===null)return;
          if(temporaryPassword.length<8){toast("Şifre en az 8 karakter olmalı.");return}
          if(!confirm(button.dataset.resetName+" kullanıcısının şifresi değiştirilsin mi?"))return;
          button.disabled=true;button.textContent="İşleniyor…";
          try{
            const activeSession=(await db.auth.getSession()).data.session;
            if(!activeSession)throw new Error("Oturum bulunamadı; yeniden giriş yap.");
            const resetResponse=await fetch("/api/reset-user-password",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+activeSession.access_token},body:JSON.stringify({userId:button.dataset.resetUser,password:temporaryPassword})});
            const resetBody=await resetResponse.json();if(!resetResponse.ok)throw new Error(resetBody.error||"Şifre sıfırlanamadı.");
            toast("Şifre değiştirildi. Geçici şifreyi oyuncuya güvenli şekilde ilet.");
            button.textContent="Şifre yenilendi";
          }catch(err){toast(err.message);button.disabled=false;button.textContent="Şifre sıfırla"}
        }));
      }catch(err){target.textContent=err.message;toast(err.message)}
      finally{loadBtn.disabled=false;loadBtn.textContent="Yenile"}
    });
  }
  if(manager)initBrandForm();
  content.querySelectorAll("[data-player-profile]").forEach(b=>b.addEventListener("click",()=>openPlayerProfile(b.dataset.playerProfile)));
  if(manager)content.querySelectorAll("[data-edit-player]").forEach(b=>b.addEventListener("click",()=>openPlayerAdminEditor(players.find(p=>p.id===b.dataset.editPlayer))));
  if(manager)content.querySelectorAll("[data-delete-player]").forEach(b=>b.addEventListener("click",()=>deletePlayerAccount(players.find(p=>p.id===b.dataset.deletePlayer),b)));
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
function openPlayerPicker({pos,players,usedIds,currentId,onPick,onCreateTrial,preferredIds=new Set()}){
  const group=POSITION_GROUPS[pos],overlay=document.createElement("div");overlay.className="picker-overlay";
  overlay.innerHTML=`<div class="picker-sheet" role="dialog" aria-modal="true"><div class="picker-head"><div><p class="eyebrow">${escapeHtml(POSITION_NAMES[pos]||pos)} (${pos})</p><h3>Oyuncu seç</h3></div><div class="picker-head-actions">${onCreateTrial?'<button type="button" class="action-btn green picker-trial-trigger" data-create-trial>+ Deneme ekle</button>':""}<button type="button" class="icon-btn" data-picker-close aria-label="Kapat">✕</button></div></div><input class="picker-search" type="search" placeholder="Oyuncu ara…"/><div class="picker-list"></div>${currentId?'<button type="button" class="delete-btn picker-clear" data-picker-clear>Bu mevkiyi boşalt</button>':""}</div>`;
  const list=overlay.querySelector(".picker-list"),search=overlay.querySelector(".picker-search");
  const onKey=e=>{if(e.key==="Escape")close()};
  function close(){overlay.remove();document.removeEventListener("keydown",onKey)}
  const preferred=preferredIds instanceof Set?preferredIds:new Set(preferredIds||[]);
  const sorted=sortPlayersByPosition(players).sort((a,b)=>(Number(preferred.has(b.id))-Number(preferred.has(a.id)))||(playerGroups(b).has(group)-playerGroups(a).has(group)));
  const renderList=()=>{
    const q=search.value.trim().toLocaleLowerCase("tr-TR");
    list.innerHTML=sorted.filter(p=>!q||(p.display_name||p.username||"").toLocaleLowerCase("tr-TR").includes(q)).map(p=>{
      const fit=playerGroups(p).has(group),taken=usedIds.has(p.id)&&p.id!==currentId;
      return `<button type="button" class="picker-item ${p.id===currentId?"current":""}" data-pick="${p.id}" ${taken?"disabled":""}><span class="player-avatar">${escapeHtml(playerInitials(p))}</span><span class="picker-info"><b>${escapeHtml(p.display_name||p.username||"Oyuncu")}</b>${p.username?`<small class="picker-username">@${escapeHtml(p.username)}</small>`:""}<small>${escapeHtml(playerPrefsText(p))}</small>${p.licenses?'<span class="license-badges">'+licenseBadges(p.licenses)+'</span>':""}</span>${preferred.has(p.id)?'<span class="picker-tag tracker-match-player">✓ Bu maçta oynadı</span>':taken?'<span class="picker-tag">Kadroda</span>':fit?'<span class="picker-tag fit">Uygun</span>':""}</button>`;
    }).join("")||'<div class="empty">Oyuncu bulunamadı.</div>';
  };
  renderList();search.addEventListener("input",renderList);
  list.addEventListener("click",e=>{const b=e.target.closest("[data-pick]");if(b&&!b.disabled){onPick(b.dataset.pick);close()}});
  const trialButton=overlay.querySelector("[data-create-trial]");trialButton?.addEventListener("click",()=>{const entered=window.prompt((POSITION_NAMES[pos]||pos)+" mevkii için deneme oyuncusunun adını yaz:");const name=(entered||"").trim();if(!name)return;const created=onCreateTrial(name,pos);if(!created)return;onPick(created.id,created);close()});
  overlay.addEventListener("click",e=>{if(e.target===overlay||e.target.closest("[data-picker-close]"))close();if(e.target.closest("[data-picker-clear]")){onPick("");close()}});
  document.addEventListener("keydown",onKey);document.body.appendChild(overlay);
}
function drawMatchFormation(rootId,formation,players,lineup,editable,onCreateTrial,preferredIds=new Set()){
  const pitch=$(rootId),saved=Object.fromEntries((lineup||[]).map(x=>[x.slot_id,x.player_id||""])),counts={},hidden=[];
  const lines='<svg class="fm-lines" viewBox="0 0 100 124" aria-hidden="true"><rect x="3" y="3" width="94" height="118" rx="1.5"/><line x1="3" y1="62" x2="97" y2="62"/><circle cx="50" cy="62" r="11"/><circle class="dot" cx="50" cy="62" r="0.9"/><rect x="24" y="3" width="52" height="19"/><rect x="37" y="3" width="26" height="7"/><rect x="24" y="102" width="52" height="19"/><rect x="37" y="114" width="26" height="7"/><path d="M41 22a10 10 0 0 0 18 0"/><path d="M41 102a10 10 0 0 1 18 0"/></svg>';
  const rows=FORMATIONS[formation].map(row=>`<div class="fm-row">${row.map(pos=>{
    counts[pos]=(counts[pos]||0)+1;
    const slotId=`${pos}-${counts[pos]}`,id=saved[slotId]||"",player=players.find(p=>p.id===id);
    hidden.push(`<input type="hidden" data-lineup-slot data-slot-id="${slotId}" data-position="${pos}" value="${escapeHtml(id)}">`);
    const token=player?(player.shirt_number!=null?escapeHtml(player.shirt_number):escapeHtml(playerInitials(player))):"+";
    return `<button type="button" class="fm-slot ${player?"filled":"empty"}" data-fm-slot="${slotId}" data-pos="${pos}" ${editable?"":"disabled"}><span class="fm-token">${token}<i class="fm-pos">${pos}</i></span><span class="fm-name">${player?`<strong>${escapeHtml(player.display_name||player.username||"Oyuncu")}</strong>${player.username?`<small>@${escapeHtml(player.username)}</small>`:""}`:"Seç"}</span></button>`;
  }).join("")}</div>`).join("");
  pitch.innerHTML=`${lines}<div class="fm-rows">${rows}</div><div hidden>${hidden.join("")}</div>`;
  if(editable)pitch.querySelectorAll("[data-fm-slot]").forEach(btn=>btn.addEventListener("click",()=>{
    const slotId=btn.dataset.fmSlot,current=lineupFromPitch(rootId),used=new Set(current.map(x=>x.player_id).filter(Boolean)),currentId=(current.find(x=>x.slot_id===slotId)||{}).player_id||"";
    openPlayerPicker({pos:btn.dataset.pos,players,usedIds:used,currentId,preferredIds,onPick:(id,created)=>{const nextPlayers=created&&!players.some(p=>p.id===created.id)?[...players,created]:players;drawMatchFormation(rootId,formation,nextPlayers,current.map(x=>x.slot_id===slotId?{...x,player_id:id||null}:x),true,onCreateTrial,preferredIds)},onCreateTrial});
  }));
}
function drawFormation(formation,players,lineup,editable){
  const pitch=$("formation-pitch"),saved=Object.fromEntries((lineup||[]).map(x=>[x.slot_id,x.player_id||""])),counts={};
  pitch.innerHTML=FORMATIONS[formation].map(row=>`<div class="pitch-row">${row.map(pos=>{counts[pos]=(counts[pos]||0)+1;const slotId=`${pos}-${counts[pos]}`,selected=saved[slotId]||"",roleName=POSITION_NAMES[pos]||pos;if(editable)return `<div class="pitch-slot"><div class="slot-top"><span class="slot-badge">${pos}</span><span class="slot-role">${roleName}</span></div><select aria-label="${roleName} oyuncusu" data-lineup-slot data-slot-id="${slotId}" data-position="${pos}"><option value="">Oyuncu seç</option>${players.map(p=>`<option value="${p.id}" ${selected===p.id?"selected":""}>${escapeHtml(p.display_name||p.username||"Oyuncu")}</option>`).join("")}</select></div>`;const player=players.find(p=>p.id===selected),initials=(player?.display_name||player?.username||"?").split(/\s+/).map(x=>x[0]).join("").slice(0,2).toUpperCase();return `<div class="pitch-player"><span class="player-avatar">${escapeHtml(initials||"?")}</span><span class="slot-role">${roleName}</span><b>${escapeHtml(player?.display_name||"Boş")}</b></div>`}).join("")}</div>`).join("");
  if(editable){pitch.querySelectorAll("[data-lineup-slot]").forEach(select=>select.addEventListener("change",syncLineupOptions));syncLineupOptions()}
}function roundRect(ctx,x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}}
function fitCanvasText(ctx,text,maxWidth){let value=String(text||"");while(value.length&&ctx.measureText(value).width>maxWidth)value=value.slice(0,-1);return value===text?value:value.slice(0,Math.max(0,value.length-1))+"…"}
function lineupShareText(formation,players,lineup,squadDate){const saved=Object.fromEntries((lineup||[]).map(x=>[x.slot_id,x.player_id]));const counts={};return [`FC 27 PRO CLUB — KADRO ${formation}`,squadDate?`Kadro günü: ${displayDateTime(squadDate)}`:"Kadro günü belirtilmedi",...FORMATIONS[formation].flatMap(row=>row.map(pos=>{counts[pos]=(counts[pos]||0)+1;const player=players.find(p=>p.id===saved[`${pos}-${counts[pos]}`]);return `${pos}: ${player?.display_name||player?.username||"Boş"}`}))].join("\n")}
function paintSquadCard(ctx,{player,pos,rating,details={},width=150,height=178,accent="#c026ff"}){
 const w=width,h=height,p=player||{},r=rating!=null&&Number.isFinite(Number(rating))?Number(rating):null;ctx.save();
 ctx.beginPath();ctx.moveTo(-w/2,-h/2+10);ctx.lineTo(0,-h/2);ctx.lineTo(w/2,-h/2+10);ctx.lineTo(w/2,h/2-14);ctx.lineTo(0,h/2);ctx.lineTo(-w/2,h/2-14);ctx.closePath();
 const grad=ctx.createLinearGradient(-w/2,-h/2,w/2,h/2);grad.addColorStop(0,"#342044");grad.addColorStop(.48,"#090812");grad.addColorStop(1,"#21102f");ctx.shadowColor=accent;ctx.shadowBlur=20;ctx.fillStyle=grad;ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle="#d9a5ff";ctx.lineWidth=2.4;ctx.stroke();
 const ky=-h*.31,kw=w*.58,kh=h*.34;ctx.save();ctx.translate(0,ky);ctx.beginPath();ctx.moveTo(-kw*.27,-kh*.42);ctx.lineTo(-kw*.52,-kh*.23);ctx.lineTo(-kw*.66,kh*.12);ctx.lineTo(-kw*.49,kh*.28);ctx.lineTo(-kw*.34,kh*.15);ctx.lineTo(-kw*.31,kh*.52);ctx.lineTo(kw*.31,kh*.52);ctx.lineTo(kw*.34,kh*.15);ctx.lineTo(kw*.49,kh*.28);ctx.lineTo(kw*.66,kh*.12);ctx.lineTo(kw*.52,-kh*.23);ctx.lineTo(kw*.27,-kh*.42);ctx.lineTo(kw*.12,-kh*.27);ctx.lineTo(-kw*.12,-kh*.27);ctx.closePath();const jersey=ctx.createLinearGradient(-kw/2,0,kw/2,0);jersey.addColorStop(0,"#100b1d");jersey.addColorStop(.5,"#32104c");jersey.addColorStop(1,"#100b1d");ctx.fillStyle=jersey;ctx.strokeStyle=accent;ctx.lineWidth=2;ctx.shadowColor=accent;ctx.shadowBlur=10;ctx.fill();ctx.stroke();ctx.shadowBlur=0;ctx.beginPath();ctx.moveTo(-kw*.12,-kh*.27);ctx.lineTo(0,-kh*.12);ctx.lineTo(kw*.12,-kh*.27);ctx.strokeStyle="#e4c5ff";ctx.lineWidth=2;ctx.stroke();ctx.fillStyle="#d9b4ff";ctx.font="900 "+Math.max(9,w*.09)+"px Arial";ctx.textAlign="center";ctx.fillText("V",0,kh*.34);ctx.restore();
 const fit=(v,m)=>fitCanvasText(ctx,String(v||"—"),m);ctx.textAlign="center";ctx.font="800 "+Math.max(11,w*.105)+"px Arial";ctx.fillStyle="#fff";ctx.fillText(fit(p.username||p.display_name||"Oyuncu",w-12),0,-h*.015);
 ctx.strokeStyle="#ffffff55";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(-w*.38,h*.055);ctx.lineTo(w*.38,h*.055);ctx.stroke();ctx.font="900 "+Math.max(22,w*.22)+"px Arial";ctx.fillStyle=r==null?"#d9cce5":r>=8?"#f4d27b":"#f8f6ff";ctx.fillText(r==null?"—":r.toFixed(1),0,h*.235);
 ctx.strokeStyle="#ffffff38";ctx.beginPath();ctx.moveTo(-w*.38,h*.32);ctx.lineTo(w*.38,h*.32);ctx.stroke();ctx.font="800 "+Math.max(13,w*.13)+"px Arial";ctx.fillStyle="#e0c8ff";ctx.fillText(p.shirt_number!=null&&p.shirt_number!==""?"#"+p.shirt_number:"—",0,h*.47);
 const bw=w*.68,bh=Math.max(21,h*.15),by=h/2+1;ctx.beginPath();ctx.ellipse(0,by+bh/2,bw/2,bh/2,0,0,Math.PI*2);ctx.fillStyle="#250d3c";ctx.fill();ctx.strokeStyle=accent;ctx.lineWidth=2;ctx.stroke();ctx.font="900 "+Math.max(11,w*.12)+"px Arial";ctx.fillStyle="#f1ddff";ctx.fillText(pos,0,by+bh*.69);ctx.restore();
}
async function createLineupPng(formation,players,lineup,squadDate,match=null,substitutes=[],organizationTitle="",averageRatings={},logoData=teamBrand?.logo||"",teamRating=null,organizationType="",record=null,showcase=null){
 const cv=document.createElement("canvas");cv.width=1080;cv.height=1920;const ctx=cv.getContext("2d"),W=1080,H=1920,purple="#c026ff",white="#f8f6ff",muted="#c9bdd8";
 const bg=ctx.createLinearGradient(0,0,W,H);bg.addColorStop(0,"#05030c");bg.addColorStop(.5,"#160b25");bg.addColorStop(1,"#05050b");ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
 for(let i=0;i<18;i++){ctx.fillStyle=i%2?"#a100ff0b":"#ffffff07";ctx.fillRect(i*64,0,2,H)}ctx.fillStyle=purple;ctx.fillRect(0,0,W,12);
 const glow=ctx.createRadialGradient(540,700,80,540,700,780);glow.addColorStop(0,"#9d32df22");glow.addColorStop(1,"#05030c00");ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
 if(logoData){try{const im=await loadImage(logoData);if(im){ctx.save();ctx.shadowColor=purple;ctx.shadowBlur=32;ctx.drawImage(im,58,36,150,150);ctx.restore()}}catch{}}
 ctx.textAlign="left";ctx.fillStyle=white;ctx.font="900 60px Arial";ctx.fillText(fitCanvasText(ctx,teamBrand?.name||"VENOM FC",780),238,105);ctx.fillStyle="#d18aff";ctx.font="800 22px Arial";ctx.fillText("FC 27 PRO CLUB  •  STARTING XI",242,151);
 ctx.textAlign="right";ctx.fillStyle="#d18aff";ctx.font="italic 900 30px Arial";ctx.fillText("ONE TEAM",1018,75);ctx.fillText("ONE FAMILY",1018,116);
 const title=organizationTitle||match?.opponent||"TAKIM KADROSU",typeLabel=({league:"LİG",tournament:"TURNUVA",training:"ANTRENMAN"}[organizationType]||"ORGANİZASYON");
 roundRect(ctx,38,205,1004,150,26,"#10091b","#7432a0");ctx.textAlign="left";ctx.fillStyle="#d18aff";ctx.font="900 19px Arial";ctx.fillText("ORGANİZASYON  •  "+typeLabel,78,249);ctx.fillStyle=white;ctx.font="900 43px Arial";ctx.fillText(fitCanvasText(ctx,title,900),78,305);
 const rawDate=squadDate||match?.match_date||match?.starts_at||null,dateObj=rawDate?new Date(rawDate):null,dateLabel=dateObj&&!Number.isNaN(dateObj.getTime())?dateObj.toLocaleString("tr-TR",{day:"2-digit",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit"}):"Tarih belirtilmedi";
 ctx.fillStyle=muted;ctx.font="700 19px Arial";ctx.fillText(dateLabel,78,337);roundRect(ctx,38,378,1004,72,18,"#241035","#8e37c4");ctx.fillStyle="#e2b7ff";ctx.font="900 23px Arial";ctx.fillText("İLK 11",76,424);ctx.textAlign="right";ctx.fillStyle=white;ctx.font="900 26px Arial";ctx.fillText("FORMASYON  •  "+formation,1000,424);
 const fx=38,fy=475,fw=1004,fh=820;roundRect(ctx,fx,fy,fw,fh,28,"#090e18","#873ab3");ctx.save();ctx.beginPath();ctx.roundRect(fx+12,fy+12,fw-24,fh-24,22);ctx.clip();
 const turf=ctx.createLinearGradient(fx,fy,fx+fw,fy+fh);turf.addColorStop(0,"#10182a");turf.addColorStop(.5,"#0d1722");turf.addColorStop(1,"#11102a");ctx.fillStyle=turf;ctx.fillRect(fx,fy,fw,fh);ctx.strokeStyle="#d7a7f455";ctx.lineWidth=3;ctx.strokeRect(fx+24,fy+24,fw-48,fh-48);ctx.beginPath();ctx.moveTo(fx+24,fy+fh/2);ctx.lineTo(fx+fw-24,fy+fh/2);ctx.stroke();ctx.beginPath();ctx.arc(W/2,fy+fh/2,92,0,Math.PI*2);ctx.stroke();ctx.strokeRect(W*.31,fy+24,W*.38,fh*.16);ctx.strokeRect(W*.39,fy+24,W*.22,fh*.07);ctx.strokeRect(W*.31,fy+fh*.80,W*.38,fh*.16);ctx.strokeRect(W*.39,fy+fh*.89,W*.22,fh*.07);ctx.restore();
 const saved=Object.fromEntries((lineup||[]).map(x=>[x.slot_id,x.player_id])),counts={},rows=FORMATIONS[formation]||FORMATIONS["4-3-3"];
 rows.forEach((row,ri)=>{const y=fy+fh*(rows.length===1?.5:.12+(ri/(rows.length-1))*.76),cw=Math.min(166,(fw-88-(row.length-1)*12)/row.length),ch=164,gap=12,total=row.length*cw+(row.length-1)*gap,x0=(W-total)/2;
  row.forEach((pos,i)=>{counts[pos]=(counts[pos]||0)+1;const slotId=pos+"-"+counts[pos],player=players.find(p=>String(p.id)===String(saved[slotId])),rating=player&&averageRatings?.[player.id]!=null&&Number.isFinite(Number(averageRatings[player.id]))?Number(averageRatings[player.id]):NaN,slot=(lineup||[]).find(x=>x.slot_id===slotId);ctx.save();ctx.translate(x0+i*(cw+gap)+cw/2,y);paintSquadCard(ctx,{player,pos,rating,details:slot?.card_details||{},width:cw,height:ch-18,accent:purple});ctx.restore()});
 });
 const sh=showcase||{},met=sh.metrics||{},ai=sh.ai||{};const panel=(x,y,w,h,heading)=>{roundRect(ctx,x,y,w,h,22,"#0b0714","#63318b");ctx.textAlign="left";ctx.fillStyle="#d99aff";ctx.font="900 19px Arial";ctx.fillText(heading,x+24,y+34)};
 panel(38,1320,490,205,"TAKIM İSTATİSTİKLERİ");ctx.fillStyle=white;ctx.font="900 48px Arial";ctx.fillText(teamRating!=null&&Number.isFinite(Number(teamRating))?Number(teamRating).toFixed(1):"—",64,1410);ctx.fillStyle=muted;ctx.font="800 15px Arial";ctx.fillText("TAKIM ORTALAMA RATINGİ",64,1440);
 const teamBits=[[String(met.matches??record?.matches??0),"MAÇ"],[String(met.goals??record?.goalsFor??0),"GOL"],[String(met.assists??0),"ASİST"],[String(met.cleanSheets??0),"CLEAN SHEET"]];teamBits.forEach((v,i)=>{const yy=1375+i*34;ctx.fillStyle="#eadcf5";ctx.font="900 20px Arial";ctx.fillText(v[0],285,yy);ctx.fillStyle=muted;ctx.font="700 16px Arial";ctx.fillText(v[1],340,yy)});
 panel(552,1320,490,205,"OYUNCU PERFORMANSI");const perf=[[(Number(met.attackPerMatch)||0).toFixed(1),"GOL + ASİST / MAÇ"],[(Number(met.cleanRate)||0).toFixed(0)+"%","CLEAN SHEET ORANI"],[(Number(met.mvpRate)||0).toFixed(0)+"%","MVP ORANI"]];perf.forEach((v,i)=>{const x=575+i*150;ctx.beginPath();ctx.arc(x+48,1410,39,0,Math.PI*2);ctx.strokeStyle=i===2?"#d9b35f":purple;ctx.lineWidth=7;ctx.stroke();ctx.fillStyle=white;ctx.font="900 21px Arial";ctx.textAlign="center";ctx.fillText(v[0],x+48,1418);ctx.fillStyle=muted;ctx.font="700 11px Arial";ctx.fillText(v[1],x+48,1472)});
 panel(38,1545,1004,260,"TEKNİK DEĞERLENDİRME");const drawText=(txt,x,y,maxWidth,maxLines,fontSize,color)=>{ctx.font="700 "+fontSize+"px Arial";ctx.fillStyle=color;ctx.textAlign="left";const words=String(txt||"").split(/\s+/);let line="",lines=[];for(const word of words){const test=line?line+" "+word:word;if(ctx.measureText(test).width>maxWidth&&line){lines.push(line);line=word}else line=test}if(line)lines.push(line);lines.slice(0,maxLines).forEach((ln,i)=>ctx.fillText(ln,x,y+i*(fontSize+8)))};
 drawText(ai.summary||"Takım değerlendirmesi için yeterli veri bulunamadı.",64,1610,930,3,20,"#f5edf9");ctx.fillStyle="#5fe29a";ctx.font="900 16px Arial";ctx.fillText("GÜÇLÜ YÖNLER",64,1705);drawText(ai.strengths||"—",64,1732,430,2,16,"#d8f7e5");ctx.fillStyle="#f4c45d";ctx.font="900 16px Arial";ctx.fillText("GELİŞİM ÖNERİSİ",560,1705);drawText(ai.improvement||"—",560,1732,440,2,16,"#fff0cf");
 ctx.textAlign="center";ctx.fillStyle="#d6a1ff";ctx.font="italic 900 28px Arial";ctx.fillText("STRONGER TOGETHER",W/2,1865);ctx.textAlign="left";ctx.fillStyle="#d18aff";ctx.font="900 17px Arial";ctx.fillText("VENOM FC  •  FC 27 PRO CLUB",42,1905);ctx.textAlign="right";ctx.fillStyle=muted;ctx.fillText("#VENOMFC",1038,1905);
 return new Promise((resolve,reject)=>cv.toBlob(blob=>blob?resolve(blob):reject(new Error("Kadro posteri oluşturulamadı.")),"image/png"));
}
async function createLineupVideo({formation,players,lineup,title,eventType,notes,date,ratings,teamRating,record,showcase}){
  if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream)throw Error("Tarayıcı video kaydını desteklemiyor.");
  const canvas=document.createElement("canvas");canvas.width=1080;canvas.height=1920;
  const c=canvas.getContext("2d");c.scale(1.5,1.5);
  const stream=canvas.captureStream(30);
  const mime=["video/mp4;codecs=avc1.42E01E","video/mp4","video/webm;codecs=vp8","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));
  if(!mime){stream.getTracks().forEach(t=>t.stop());throw Error("Video formatı desteklenmiyor.");}
  const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:8000000}),chunks=[];
  const upper=String(title||"").toLocaleUpperCase("tr-TR"),league=eventType==="training"?"ANTRENMAN":eventType==="tournament"?"TURNUVA":upper.includes("NEX")?"NEX":upper.includes("EML")?"EML":"LİG";
  const accent=league==="NEX"?"#d44cff":league==="EML"?"#8d62ff":league==="TURNUVA"?"#f4bf62":"#c026ff";
  const rows=[...FORMATIONS[formation]].reverse(),counts={},groups=[];
  rows.forEach((row,ri)=>row.forEach((pos,j)=>{
    counts[pos]=(counts[pos]||0)+1;const slot=lineup.find(x=>x.slot_id===pos+"-"+counts[pos]);
    const p=players.find(x=>String(x.id)===String(slot?.player_id))||slot?.trial_player||null;
    groups.push({pos,p,details:slot?.card_details||{},ri,j,count:row.length,n:groups.length});
  }));
  if(groups.length!==11||groups.some(x=>!x.p))throw Error("Videodan önce ilk 11'i kontrol et. Eksik oyuncu veya deneme oyuncusu bulunamadı.");
  const team=teamBrand?.name||"VENOM FC";
  let logo=null;if(teamBrand?.logo?.startsWith("data:image/")){try{logo=new Image();logo.src=teamBrand.logo;await logo.decode()}catch{logo=null}}
  const label=(str,x,y,size,color="#fff",weight=800,max=650)=>{c.font=weight+" "+size+"px Arial";str=String(str||"");while(str.length>1&&c.measureText(str).width>max)str=str.slice(0,-1);c.fillStyle=color;c.textAlign="center";c.fillText(str,x,y)};
  const rounded=(x,y,w,h,r,fill,stroke)=>{c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();if(stroke){c.lineWidth=2;c.strokeStyle=stroke;c.stroke()}};
  const tier=r=>!Number.isFinite(r)?"#a98bb9":r>=8?"#f5cb55":r>=7?"#dce9f7":"#d98b65";
  const drawBg=(t)=>{
    const g=c.createLinearGradient(0,0,0,1280);g.addColorStop(0,"#05040b");g.addColorStop(.34,"#171024");g.addColorStop(.72,"#10101b");g.addColorStop(1,"#03070b");c.fillStyle=g;c.fillRect(0,0,720,1280);
    const stands=c.createLinearGradient(0,190,0,900);stands.addColorStop(0,"#342044");stands.addColorStop(.28,"#171321");stands.addColorStop(1,"#080b12");c.fillStyle=stands;c.fillRect(0,250,720,650);
    c.globalAlpha=.2;c.fillStyle="#c9a5e8";for(let y=315;y<790;y+=58){c.fillRect(0,y,720,2);for(let x=12;x<720;x+=27){const pulse=.25+.75*Math.abs(Math.sin(x*.13+y*.07+t*.001));c.globalAlpha=.04+pulse*.1;c.fillRect(x,y+7,3,12)}}c.globalAlpha=1;
    for(let side=0;side<2;side++){const x=side?690:30,angle=Math.sin(t*.00045+side*2.4)*.22;c.save();c.translate(x,175);c.rotate(angle);const beam=c.createLinearGradient(0,0,side?-330:330,900);beam.addColorStop(0,"#fff5ff55");beam.addColorStop(.25,accent+"22");beam.addColorStop(1,"#ffffff00");c.fillStyle=beam;c.beginPath();c.moveTo(-12,0);c.lineTo(12,0);c.lineTo(side?-350:350,900);c.lineTo(side?-210:210,900);c.closePath();c.fill();c.restore();const glow=c.createRadialGradient(x,165,2,x,165,100);glow.addColorStop(0,"#ffffffdd");glow.addColorStop(.12,accent+"aa");glow.addColorStop(1,accent+"00");c.fillStyle=glow;c.fillRect(x-100,65,200,200);c.fillStyle="#fff";c.fillRect(x-22,145,44,7)}
    for(let i=0;i<4;i++){const x=100+i*175+Math.sin(t*.00025+i)*35,y=500+i%2*210;const fog=c.createRadialGradient(x,y,8,x,y,210);fog.addColorStop(0,accent+"19");fog.addColorStop(1,accent+"00");c.fillStyle=fog;c.fillRect(x-220,y-220,440,440)}
    const turf=c.createLinearGradient(0,760,0,1280);turf.addColorStop(0,"#18252a00");turf.addColorStop(.35,"#142b2b99");turf.addColorStop(1,"#071411");c.fillStyle=turf;c.fillRect(0,760,720,520);
    c.save();c.globalAlpha=.19;c.strokeStyle="#d8f4e4";c.lineWidth=2;c.strokeRect(42,825,636,420);c.beginPath();c.moveTo(42,1035);c.lineTo(678,1035);c.stroke();c.beginPath();c.arc(360,1035,76,0,Math.PI*2);c.stroke();c.restore();
    // Cinematic moving light sweep, stadium haze and floating particles.
    const sweep=((t*.16)%980)-180;
    c.save();c.globalAlpha=.16;c.translate(sweep,0);const beam=c.createLinearGradient(-100,0,100,0);beam.addColorStop(0,"#ffffff00");beam.addColorStop(.5,accent+"66");beam.addColorStop(1,"#ffffff00");c.fillStyle=beam;c.fillRect(-100,0,200,1280);c.restore();
    const pulse=.5+.5*Math.sin(t*.0018);const halo=c.createRadialGradient(360,650,80,360,650,520);halo.addColorStop(0,accent+"00");halo.addColorStop(.72,accent+"00");halo.addColorStop(1,accent+"18");c.fillStyle=halo;c.fillRect(0,200,720,900);
    for(let i=0;i<58;i++){const x=(i*137.5+t*(.012+(i%4)*.004))%720,y=(i*83-t*(.018+(i%3)*.006)+1280)%1280,alpha=.12+.28*Math.abs(Math.sin(t*.001+i));c.globalAlpha=alpha;c.fillStyle=i%3===0?"#fff":accent;c.beginPath();c.arc(x,y,1+(i%3)*.55,0,Math.PI*2);c.fill()}c.globalAlpha=1;
    c.fillStyle=accent;c.globalAlpha=.65+.35*pulse;c.fillRect(0,0,720,4);c.globalAlpha=1;c.textAlign="center";
  };
  const intro=3000,step=950,hold=4200,duration=intro+groups.length*step+hold;
  const card=(item,x,y,scale,alpha)=>{
    const {pos,p}=item,rating=p&&ratings?.[p.id]!=null?Number(ratings[p.id]):NaN,color=tier(rating),w=138,h=190;
    c.save();c.globalAlpha=alpha;c.translate(x,y);c.scale(scale,scale);
    paintSquadCard(c,{player:p,pos,rating,details:item.details||{},width:w,height:h-24,accent});
    c.restore();
  };
  const pitch=(shown,t)=>{
    const top=220,bottom=900,rowCount=rows.length;
    c.strokeStyle="#d7b2f477";c.lineWidth=2;c.strokeRect(36,top,648,bottom-top);c.beginPath();c.moveTo(36,(top+bottom)/2);c.lineTo(684,(top+bottom)/2);c.stroke();c.beginPath();c.arc(360,(top+bottom)/2,65,0,Math.PI*2);c.stroke();
    groups.forEach(item=>{
      if(item.n>=shown)return;
      const y=bottom-96-item.ri*(600/Math.max(1,rowCount-1)),gap=8,w=138,total=item.count*w+(item.count-1)*gap,x0=360-total/2+w/2;
      const x=x0+item.j*(w+gap),elapsed=t-(intro+item.n*step),k=Math.max(0,Math.min(1,elapsed/620)),ease=1-Math.pow(1-k,4);
      const direction=item.j%2===0?-1:1,fromX=x+direction*(150+item.ri*12)*(1-ease),fromY=y+58*(1-ease);
      c.save();c.globalAlpha=ease;c.strokeStyle=accent+"66";c.lineWidth=2;c.beginPath();c.arc(x,y,105+24*(1-ease),0,Math.PI*2);c.stroke();c.restore();
      card(item,fromX,fromY,.68+.32*ease,ease);
    });
  };
  return new Promise((resolve,reject)=>{
    let frame;const start=performance.now();
    const draw=()=>{
      const t=performance.now()-start;drawBg(t);
      if(t<intro){
        const k=Math.min(1,t/850),ease=1-Math.pow(1-k,3),breath=1+.035*Math.sin(t*.004);
        c.globalAlpha=k;c.save();c.translate(360,230);c.scale(breath,breath);c.shadowColor=accent;c.shadowBlur=45+20*Math.sin(t*.003);
        if(logo)c.drawImage(logo,-95,-95,190,190);else{c.fillStyle=accent;c.beginPath();c.arc(0,0,90,0,Math.PI*2);c.fill()}
        c.restore();c.globalAlpha=k;
        c.fillStyle=accent;c.globalAlpha=.8*k;c.fillRect(170,365,380*ease,3);c.globalAlpha=k;
        label(team.toUpperCase(),360,405,58);label("PRO CLUB  •  FC 27",360,455,23,"#c7b3d8",800);label(({league:"LİG",tournament:"TURNUVA",training:"ANTRENMAN"}[eventType]||"ORGANİZASYON"),360,495,19,accent,900);
        rounded(86,555,548,94,22,"#211033",accent);label(league,360,617,58,accent,900);
        label("İLK 11  /  "+formation,360,775,34);label(title,360,835,25,"#d8c9e5");
        label(date?displayDateTime(date):"",360,890,19,"#bba8ca");c.globalAlpha=1;
      }else{
        const elapsed=t-intro,shown=Math.min(groups.length,Math.floor(elapsed/step)+1),final=elapsed>=groups.length*step+hold-100;
        label(team.toUpperCase()+"  •  "+({league:"LİG",tournament:"TURNUVA",training:"ANTRENMAN"}[eventType]||"ORGANİZASYON")+"  •  "+league,360,58,23,accent,900);
        label("İLK 11 / "+formation,360,105,24,"#fff",900);
        label(title,360,145,18,"#c7b3d8",700);
        pitch(shown,t);
        if(shown===groups.length){
          const sh=showcase||{},met=sh.metrics||{},ai=sh.ai||{};c.globalAlpha=Math.min(1,(elapsed-groups.length*step+700)/650);
          rounded(24,945,322,130,16,"#0b0714",accent);label("TAKIM İSTATİSTİKLERİ",185,975,15,accent,900,290);label(teamRating!=null&&Number.isFinite(Number(teamRating))?Number(teamRating).toFixed(1):"—",95,1030,34,"#fff",900,120);label((met.matches??record?.matches??0)+" MAÇ  •  "+(met.goals??record?.goalsFor??0)+" GOL",235,1020,14,"#eee",800,200);label((met.assists??0)+" ASİST  •  "+(met.cleanSheets??0)+" CLEAN SHEET",235,1048,13,"#cdb9df",800,210);
          rounded(366,945,330,130,16,"#0b0714",accent);label("OYUNCU PERFORMANSI",531,975,15,accent,900,300);label((Number(met.attackPerMatch)||0).toFixed(1)+"  •  "+(Number(met.cleanRate)||0).toFixed(0)+"%  •  "+(Number(met.mvpRate)||0).toFixed(0)+"%",531,1030,22,"#fff",900,300);label("GOL+ASİST/MAÇ   CLEAN SHEET   MVP",531,1055,11,"#cdb9df",800,300);
          rounded(24,1090,672,145,16,"#0b0714",accent);label("TEKNİK DEĞERLENDİRME",360,1120,16,accent,900,620);
          const wrap=(txt,maxWidth,maxLines)=>{c.font="700 14px Arial";const words=String(txt||"—").split(/\s+/),lines=[];let line="";for(const word of words){const test=line?line+" "+word:word;if(c.measureText(test).width>maxWidth&&line){lines.push(line);line=word}else line=test}if(line)lines.push(line);return lines.slice(0,maxLines)};
          wrap(ai.summary||"Yapay zekâ değerlendirmesi alınamadı.",620,2).forEach((line,i)=>label(line,360,1150+i*18,14,"#fff",700,620));label("GÜÇLÜ: "+String(ai.strengths||"—"),360,1193,12,"#7ce5a4",800,620);label("GELİŞİM: "+String(ai.improvement||"—"),360,1215,12,"#f5d27b",800,620);label(team.toUpperCase()+"  •  STRONGER TOGETHER",360,1260,15,"#e2b7ff",900,650);c.globalAlpha=1;
        }
      }
      if(t<duration)frame=requestAnimationFrame(draw);else if(rec.state==="recording")rec.stop();
    };
    const clean=()=>{cancelAnimationFrame(frame);stream.getTracks().forEach(t=>t.stop())};
    rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    rec.onerror=()=>{clean();reject(Error("Video kaydı başarısız."))};
    rec.onstop=()=>{clean();resolve(new Blob(chunks,{type:rec.mimeType||mime}))};
    rec.start();draw();
  });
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
async function buildLineupShowcase(comp,lineup,players,orgRatings){
 const pm=orgRatings?.performanceMetrics||{players:{},matches:0,goals:0,assists:0,cleanSheets:0,attackPerMatch:0,cleanRate:0,mvpRate:0};
 const selected=(lineup||[]).filter(x=>x.player_id).map(slot=>{const p=players.find(x=>String(x.id)===String(slot.player_id))||{},m=pm.players?.[String(slot.player_id)]||{};return {name:p.display_name||p.username||"Oyuncu",position:p.first_position||p.position||slot.slot_id,shirtNumber:p.shirt_number??null,matches:m.matches||0,goals:m.goals||0,assists:m.assists||0,cleanSheets:m.cleanSheets||0,mvp:m.mvp||0,rating:orgRatings?.averages?.[slot.player_id]??null};});
 const metrics={matches:pm.matches||0,goals:pm.goals||0,assists:pm.assists||0,cleanSheets:pm.cleanSheets||0,attackPerMatch:pm.attackPerMatch||0,cleanRate:pm.cleanRate||0,mvpRate:pm.mvpRate||0};
 const category=comp?.event_type==="training"?"Antrenman":comp?.event_type==="tournament"?"Turnuva":/\bEML\b/i.test(comp?.title||"")?"EML":/\bNEX\b/i.test(comp?.title||"")?"NEX":"Genel";
 let ai={summary:"Yapay zekâ değerlendirmesi alınamadı.",strengths:"—",improvement:"—"};
 try{const raw=await requestClubAI(category,{organization:comp?.title||"",eventType:comp?.event_type||"",team:{averageRating:orgRatings?.teamRating??null,...metrics},players:selected},"squad");
  const part=key=>{const re=new RegExp("(?:^|\\n)\\s*"+key+"\\s*:\\s*([\\s\\S]*?)(?=\\n\\s*(?:GÜÇLÜ YÖNLER|GELİŞİM ÖNERİSİ|TAKIM DEĞERLENDİRMESİ)\\s*:|$)","i");return raw.match(re)?.[1]?.trim()||""};
  ai={summary:part("TAKIM DEĞERLENDİRMESİ")||raw.trim(),strengths:part("GÜÇLÜ YÖNLER")||"Veri örneklemi sınırlı.",improvement:part("GELİŞİM ÖNERİSİ")||"Daha fazla maç verisiyle gelişim alanı netleştirilebilir."};
 }catch(err){ai={summary:"Yapay zekâ yorumu şu an alınamadı: "+(err.message||"Servis yanıt vermedi."),strengths:"Kayıtlı performans verileri gösteriliyor.",improvement:"Daha sonra yeniden analiz edebilirsin."};}
 return {metrics,ai};
}
async function renderDaySquad(){
 const content=$("page-content"),manager=["captain","assistant"].includes(currentProfile.role);
 const [rosterRes,compRes]=await Promise.all([
  db.from("profiles").select("id,username,display_name,shirt_number,first_position,second_position,third_position").eq("status","approved").order("display_name"),
  db.from("team_competitions").select("id,event_type,title,starts_at,status,squad_formation,squad_lineup,squad_substitutes").eq("status","active").order("starts_at",{ascending:true})
 ]);
 const error=rosterRes.error||compRes.error;if(error){content.innerHTML='<div class="panel"><div class="empty">'+escapeHtml(error.message)+'</div></div>';return}
 let licenses;try{licenses=await fetchClubLicenses()}catch(e){content.innerHTML='<div class="empty">'+escapeHtml(e.message)+'</div>';return}
 const players=sortPlayersByPosition(rosterRes.data||[]).map(p=>({...p,licenses:licenses[p.id]||[]})),permanentPlayers=players.slice(),comps=(compRes.data||[]).slice().sort((a,b)=>{const ta=a.starts_at?new Date(a.starts_at).getTime():Infinity,tb=b.starts_at?new Date(b.starts_at).getTime():Infinity;return ta-tb||String(a.title||"").localeCompare(String(b.title||""),"tr")});
 // Deneme oyuncuları kalıcı oyuncu listesine eklenmez; yalnızca seçili organizasyonun kadrosunda geçici tutulur.
 if(!comps.length){content.innerHTML='<div class="panel"><h3>Kadro Hazırla</h3><div class="empty">Önce Organizasyon bölümünden bir organizasyon oluşturmalısın.</div></div>';return}
 content.innerHTML='<div class="panel day-squad-panel"><div class="day-squad-heading"><div><p class="eyebrow">TAKIM TAKTİĞİ</p><h3>Kadro Hazırla</h3><p class="muted small">Her organizasyonun formasyonu ve kadrosu ayrı kaydedilir.</p></div><span class="day-squad-mark">11 + 3</span></div><div class="day-squad-selects"><label>Organizasyon<select id="day-squad-competition"><option value="">Organizasyon seç</option>'+comps.map(c=>'<option value="'+c.id+'">'+(c.starts_at?new Date(c.starts_at).toLocaleDateString("tr-TR",{day:"2-digit",month:"2-digit",year:"numeric"})+' · ':'')+escapeHtml(c.title)+'</option>').join("")+'</select></label><label>Formasyon<select id="day-squad-formation" disabled>'+Object.keys(FORMATIONS).map(f=>'<option value="'+f+'">'+f+'</option>').join("")+'</select></label></div><div id="day-squad-editor"><div class="empty">Kadro hazırlamak için organizasyon seç.</div></div></div>';
 const compSelect=$("day-squad-competition"),formationSelect=$("day-squad-formation"),editor=$("day-squad-editor");
 let activeComp=null,activeLineup=[],activeSubs=[],activeFormation="4-3-3";
 const cardDetails={};
 function selectedIds(){return [...lineupFromPitch().map(x=>x.player_id).filter(Boolean),...Array.from(editor.querySelectorAll("[data-sub-slot]")).map(x=>x.value).filter(Boolean)]}
 function eligiblePlayers(){
  const title=String(activeComp?.title||"").toLocaleUpperCase("tr-TR");
  const league=title.includes("EML")?"eml":title.includes("NEX")?"nex":null;
  return league?players.filter(p=>p.trial||p.licenses.includes(league)):players;
 }
 const createTrialForPosition=(name,position)=>{
  const p={id:"trial-"+crypto.randomUUID(),display_name:name,username:"",first_position:position,position,trial:true,licenses:[]};
  // Keep the temporary player in the active squad's shared in-memory roster so
  // video/poster generation can resolve the same player ID immediately.
  if(!players.some(x=>x.id===p.id))players.push(p);
  toast(name+" "+(POSITION_NAMES[position]||position)+" mevkiine eklendi (geçici).");return p;
 };
 function drawBench(saved=[]){
  const used=new Set(lineupFromPitch().map(x=>x.player_id).filter(Boolean));
  editor.querySelectorAll("[data-sub-slot]").forEach(x=>{if(x.value)used.add(x.value)});
  const options='<option value="">Yedek oyuncu seç</option>'+eligiblePlayers().map(p=>'<option value="'+p.id+'">'+escapeHtml(p.display_name||p.username||"Oyuncu")+'</option>').join("");
  const benchHtml='<section class="bench-panel"><div class="bench-heading"><div><span class="bench-kicker">YEDEK KULÜBESİ</span><h4>Yedek oyuncular</h4></div><span class="bench-count">3 KİŞİ</span></div><div class="bench-grid">'+Array.from({length:3},(_,i)=>'<label class="bench-slot"><span>'+(i+1)+'. YEDEK</span><select data-sub-slot="'+i+'">'+options+'</select></label>').join("")+'</div></section>';
  const benchHost=editor.querySelector("#day-squad-bench");if(!benchHost)return;
  benchHost.innerHTML=benchHtml;
  editor.querySelectorAll("[data-sub-slot]").forEach((sel,i)=>{sel.value=saved[i]||"";sel.addEventListener("change",()=>syncBench())});
  syncBench();
 }
 function syncBench(){
  const xi=new Set(lineupFromPitch().map(x=>x.player_id).filter(Boolean)),subs=Array.from(editor.querySelectorAll("[data-sub-slot]")),used=new Set();
  subs.forEach(sel=>{if(sel.value&&(xi.has(sel.value)||used.has(sel.value)))sel.value="";if(sel.value)used.add(sel.value)});
  subs.forEach(sel=>Array.from(sel.options).forEach(o=>{if(o.value)o.disabled=(xi.has(o.value)||used.has(o.value))&&o.value!==sel.value}));
 }
 function drawSelectedOrg(){
  activeComp=comps.find(c=>String(c.id)===String(compSelect.value));
  if(!activeComp){editor.innerHTML='<div class="empty">Organizasyon seç.</div>';formationSelect.disabled=true;return}
  activeFormation=activeComp.squad_formation||"4-3-3";activeLineup=activeComp.squad_lineup||[];activeSubs=activeComp.squad_substitutes||[];
  Object.keys(cardDetails).forEach(k=>delete cardDetails[k]);activeLineup.forEach(x=>{if(x.player_id&&x.card_details)cardDetails[x.player_id]={...x.card_details}});
  players.splice(0,players.length,...permanentPlayers);
  activeLineup.filter(slot=>slot.trial_player).forEach(slot=>{if(!players.some(p=>p.id===slot.trial_player.id))players.push({...slot.trial_player,trial:true,licenses:[]})});
  formationSelect.value=activeFormation;formationSelect.disabled=false;
  editor.innerHTML='<div class="day-squad-meta"><div><span class="formation-pill">'+activeFormation+'</span><span class="muted small">'+escapeHtml(activeComp.title)+'</span></div><span class="muted small">İlk 11 ve yedekleri belirle</span></div><div class="day-squad-layout"><div class="day-squad-pitch"><div class="pitch-shell"><div class="pitch-goal goal-top"></div><div id="formation-pitch" class="pitch"></div><div class="pitch-goal goal-bottom"></div></div></div><div id="day-squad-bench"></div></div><div class="day-squad-actions">'+(manager?'<button id="day-auto-lineup" class="action-btn">Akıllı kadro öner</button><button id="day-save-lineup" class="action-btn green">Kadroyu kaydet</button>':'<span class="muted small">Kadro düzenleme yetkisi kaptan ve yardımcı kaptandadır.</span>')+'<button id="day-video-lineup" class="action-btn green">Kadro videosu oluştur</button><button id="day-copy-notification" class="action-btn">Kadro bildirimi kopyala</button><button id="day-download-lineup" class="action-btn">Afişi indir</button><button id="day-share-lineup" class="action-btn">WhatsApp’ta paylaş</button></div>';
  drawMatchFormation("formation-pitch",activeFormation,eligiblePlayers(),activeLineup,manager,createTrialForPosition);
  drawBench(activeSubs);
  const getLineup=()=>(manager?lineupFromPitch():activeLineup).map(x=>({...x,card_details:cardDetails[x.player_id]||x.card_details||{}})),getSubs=()=>Array.from(editor.querySelectorAll("[data-sub-slot]")).map(x=>x.value).filter(Boolean);
  async function getOverallAverageRatings(){return (await fetchOverallPlayerStats()).averages;}

  if(manager){

   editor.querySelector("#day-auto-lineup").addEventListener("click",async()=>{
    const button=editor.querySelector("#day-auto-lineup");button.disabled=true;
    try{
      const overall=await fetchOverallPlayerStats(),eligible=eligiblePlayers();
      const used=new Set(),counts={},lineup=[];
      const score=(p,pos)=>{
        const prefs=[p.first_position||p.position,p.second_position,p.third_position];
        const exact=prefs.indexOf(pos),group=POSITION_GROUPS[pos],same=prefs.some(x=>POSITION_GROUPS[x]===group);
        const rating=overall.averages[p.id]??0;
        return (exact===0?1000:exact===1?100:exact===2?60:same?20:0)+rating;
      };
      const slots=[];
      for(const row of FORMATIONS[activeFormation])for(const pos of row){
        counts[pos]=(counts[pos]||0)+1;
        slots.push({slot_id:pos+"-"+counts[pos],position:pos,player_id:null});
      }
      // Önce tüm sahada birinci mevki eşleşmelerini doldur; sonra ikinci ve üçüncü tercihler.
      for(let priority=0;priority<4;priority++)for(const slot of slots){
        if(slot.player_id)continue;
        const candidates=eligible.filter(p=>{
          if(used.has(p.id))return false;
          const prefs=[p.first_position||p.position,p.second_position,p.third_position];
          return priority<3?prefs[priority]===slot.position:prefs.some(x=>POSITION_GROUPS[x]===POSITION_GROUPS[slot.position]);
        }).sort((a,b)=>(overall.averages[b.id]??0)-(overall.averages[a.id]??0)||String(a.display_name||a.username).localeCompare(String(b.display_name||b.username),"tr"));
        const pick=candidates[0];if(pick){used.add(pick.id);slot.player_id=pick.id;}
      }
      lineup.push(...slots);
      const subs=eligible.filter(p=>!used.has(p.id)).sort((a,b)=>(overall.averages[b.id]??0)-(overall.averages[a.id]??0)).slice(0,3).map(p=>p.id);
      drawMatchFormation("formation-pitch",activeFormation,eligible,lineup,true,createTrialForPosition);drawBench(subs);
      toast("Kadro önerisi hazır. Kontrol edip kaydetmeyi unutma.");
    }catch(e){toast(e.message||"Kadro önerisi oluşturulamadı.");}finally{button.disabled=false}
   });
   editor.querySelector("#day-save-lineup").addEventListener("click",async()=>{
    const lineup=getLineup().map(slot=>{const p=players.find(x=>x.id===slot.player_id);return p?.trial?{...slot,trial_player:p}:slot}),subs=getSubs(),ids=[...lineup.map(x=>x.player_id).filter(Boolean),...subs];
    if(ids.some(id=>!eligiblePlayers().some(p=>p.id===id))){toast("Bu organizasyonda lisansı olmayan oyuncu var.");return}
    if(lineup.filter(x=>x.player_id).length!==11){toast("İlk 11'deki tüm mevkileri doldur.");return}
    if(new Set(ids).size!==ids.length){toast("Bir oyuncuyu ilk 11 ve yedeklerde tekrar seçemezsin.");return}
    const {error}=await db.from("team_competitions").update({squad_formation:activeFormation,squad_lineup:lineup,squad_substitutes:subs}).eq("id",activeComp.id);
    if(error){toast(error.message);return}
    activeComp.squad_formation=activeFormation;activeComp.squad_lineup=lineup;activeComp.squad_substitutes=subs;activeLineup=lineup;activeSubs=subs;
    const rows=FORMATIONS[activeFormation],counts={},tacticPlayers=[];
    rows.forEach((row,ri)=>row.forEach((pos,ci)=>{counts[pos]=(counts[pos]||0)+1;const slot=pos+"-"+counts[pos],entry=lineup.find(x=>x.slot_id===slot),player=players.find(p=>p.id===entry?.player_id);if(player)tacticPlayers.push({id:player.id,name:player.display_name||player.username||"Oyuncu",team:"home",position:pos,x:(ci+1)/(row.length+1)*100,y:Math.max(7,Math.min(93,8+ri/(rows.length-1||1)*84))});}));
    const existing=await db.from("team_tactics").select("id,players,arrows").eq("title",activeComp.title).eq("category","Kadro").limit(1).maybeSingle();
    const tacticPayload={title:activeComp.title,category:"Kadro",formation:activeFormation,players:[...tacticPlayers,...((existing.data?.players||[]).filter(p=>p.team==="opponent"))],arrows:existing.data?.arrows||[],updated_by:currentUser.id,updated_at:new Date().toISOString()};
    const tacticWrite=existing.data?.id?await db.from("team_tactics").update(tacticPayload).eq("id",existing.data.id):await db.from("team_tactics").insert(tacticPayload);
    if(tacticWrite.error){toast("Kadro kaydedildi ancak Taktik Tahtası aktarımı başarısız: "+tacticWrite.error.message);return}
    toast("Kadro kaydedildi ve Taktik Tahtası'na aktarıldı.");
   });
  }
  const videoNotes={};
  const notesButton=document.createElement("button");notesButton.className="action-btn";notesButton.textContent="Kart rolleri ve oyun stilleri";
  editor.querySelector("#day-video-lineup").after(notesButton);
  notesButton.onclick=()=>{
    const old=editor.querySelector(".video-player-notes");if(old){old.remove();return;}
    const panel=document.createElement("div");panel.className="video-player-notes panel";
    const heading=document.createElement("h4");heading.textContent="Video notları (isteğe bağlı)";panel.append(heading);
    getLineup().filter(x=>x.player_id).forEach(x=>{
      const p=players.find(p=>p.id===x.player_id);if(!p)return;
      const label=document.createElement("label");label.textContent=(p.display_name||p.username||"Oyuncu")+" — ";
      const input=document.createElement("input");input.maxLength=55;input.placeholder="Kısa not";input.value=videoNotes[p.id]||"";
      input.oninput=()=>{videoNotes[p.id]=input.value};label.append(input);panel.append(label);
      for(const [key,caption] of [["role","Oyuncu rolü"],["playstyle","Oyun stili"]]){
        const field=document.createElement("label"),entry=document.createElement("input");field.textContent=caption+" — "+(p.username||p.display_name||"Oyuncu");entry.maxLength=32;entry.placeholder=caption;entry.value=cardDetails[p.id]?.[key]||"";
        entry.oninput=()=>{cardDetails[p.id]={...(cardDetails[p.id]||{}),[key]:entry.value.trim()}};field.append(entry);panel.append(field);
      }
    });
    notesButton.parentElement.after(panel);
  };
  editor.querySelector("#day-video-lineup").addEventListener("click",async()=>{
    const btn=editor.querySelector("#day-video-lineup");btn.disabled=true;btn.textContent="Video hazırlanıyor…";
    try{
      const [orgRatings,overallStats]=await Promise.all([fetchOrganizationVideoRatings(activeComp.id,getLineup().map(x=>x.player_id).filter(Boolean)),fetchOverallPlayerStats()]);
      if(!orgRatings.ratedPlayers)toast("Bu organizasyonda seçili oyuncuların kayıtlı ratingi bulunamadı.");
      const showcase=await buildLineupShowcase(activeComp,getLineup(),players,orgRatings);
      const video=await createLineupVideo({formation:activeFormation,players,lineup:getLineup(),title:activeComp.title,eventType:activeComp.event_type,notes:videoNotes,date:activeComp.starts_at,ratings:overallStats.averages,teamRating:orgRatings.teamRating,record:{...orgRatings.record,matches:orgRatings.recordMatches,goalsFor:orgRatings.goalsFor,goalsAgainst:orgRatings.goalsAgainst},showcase});
      const ext=video.type.includes("mp4")?"mp4":"webm",file=new File([video],"kadro-bildirimi."+ext,{type:ext==="mp4"?"video/mp4":"video/webm"});
      const panel=document.createElement("div");panel.className="day-squad-actions";
      const share=document.createElement("button");share.className="action-btn green";share.textContent="Videoyu paylaş";
      share.onclick=async()=>{
        try{
          if(!navigator.share||!navigator.canShare?.({files:[file]}))throw Error("Tarayıcı dosya paylaşımını desteklemiyor.");
          await navigator.share({files:[file],title:activeComp.title+" kadrosu"});
        }catch(e){
          if(e.name==="AbortError")return;
          toast("Tarayıcı paylaşımı engelledi. Videoyu indirip WhatsApp'tan dosya olarak gönder.");
          const help=panel.querySelector(".share-help");if(help)help.hidden=false;
        }
      };
      const help=document.createElement("p");help.className="share-help muted small";help.hidden=true;help.textContent="Video indirildikten sonra WhatsApp'ta ataç → Belge → İndirilenler yolundan seçebilirsin.";
      const preview=document.createElement("video");preview.controls=true;preview.playsInline=true;preview.preload="metadata";preview.style.cssText="width:100%;max-width:260px;display:block;margin:8px auto;border-radius:12px";preview.src=URL.createObjectURL(video);
      panel.append(preview,help);
      const download=document.createElement("button");download.className="action-btn";download.textContent="Videoyu indir";download.onclick=()=>downloadBlob(video,file.name);
      panel.append(share,download);btn.parentElement.parentElement.querySelectorAll(".lineup-video-output").forEach(x=>{const v=x.querySelector("video");if(v?.src)URL.revokeObjectURL(v.src);x.remove()});panel.classList.add("lineup-video-output");btn.parentElement.after(panel);toast("Kadro videosu hazır.");
    }catch(e){toast(e.message||"Video oluşturulamadı.");}finally{btn.disabled=false;btn.textContent="Kadro videosu oluştur";}
  });
  editor.querySelector("#day-copy-notification").addEventListener("click",async()=>{
    const lineup=getLineup(),subs=getSubs(),counts={};
    const name=id=>{const p=players.find(x=>x.id===id);return p?.display_name||p?.username||"Belirtilmedi"};
    const rows=FORMATIONS[activeFormation].flatMap(row=>row.map(pos=>{counts[pos]=(counts[pos]||0)+1;const slot=lineup.find(x=>x.slot_id===pos+"-"+counts[pos]);return pos+": "+name(slot?.player_id)}));
    const message=["📢 KADRO BİLDİRİMİ","",activeComp.title,"📅 "+displayDateTime(activeComp.starts_at),"⚽ Formasyon: "+activeFormation,"","🟢 İLK 11",...rows,"","🪑 YEDEKLER",...(subs.length?subs.map((id,i)=>(i+1)+". "+name(id)):["Henüz belirlenmedi."]),"","Herkese başarılar!"].join("\n");
    try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(message);toast("Kadro bildirimi kopyalandı.");}else{const field=document.createElement("textarea");field.value=message;field.style.position="fixed";field.style.opacity="0";document.body.appendChild(field);field.select();const ok=document.execCommand("copy");field.remove();if(!ok)throw Error("Kopyalama başarısız.");toast("Kadro bildirimi kopyalandı.");}}catch(e){toast(e.message||"Kopyalama başarısız.");}
  });
  editor.querySelector("#day-download-lineup").addEventListener("click",async()=>{try{const [orgRatings,overallStats]=await Promise.all([fetchOrganizationVideoRatings(activeComp.id,getLineup().map(x=>x.player_id).filter(Boolean)),fetchOverallPlayerStats()]);const showcase=await buildLineupShowcase(activeComp,getLineup(),players,orgRatings);const blob=await createLineupPng(activeFormation,players,getLineup(),activeComp.starts_at,null,getSubs(),activeComp.title,overallStats.averages,teamBrand?.logo||"",orgRatings.teamRating,activeComp.event_type,{...orgRatings.record,matches:orgRatings.recordMatches,goalsFor:orgRatings.goalsFor,goalsAgainst:orgRatings.goalsAgainst},showcase);downloadBlob(blob,""+activeComp.title.replace(/[^a-z0-9]/gi,"-")+"-venom-fc-poster.png");toast("Kadro afişi indirildi.")}catch(err){toast(err.message)}});
  editor.querySelector("#day-share-lineup").addEventListener("click",async()=>{try{const [orgRatings,overallStats]=await Promise.all([fetchOrganizationVideoRatings(activeComp.id,getLineup().map(x=>x.player_id).filter(Boolean)),fetchOverallPlayerStats()]);const showcase=await buildLineupShowcase(activeComp,getLineup(),players,orgRatings);const blob=await createLineupPng(activeFormation,players,getLineup(),activeComp.starts_at,null,getSubs(),activeComp.title,overallStats.averages,teamBrand?.logo||"",orgRatings.teamRating,activeComp.event_type,{...orgRatings.record,matches:orgRatings.recordMatches,goalsFor:orgRatings.goalsFor,goalsAgainst:orgRatings.goalsAgainst},showcase);await sharePng(blob,"venom-fc-organizasyon-posteri.png",activeComp.title+" · VENOM FC kadrosu")}catch(err){toast(err.message)}});
 }
 formationSelect.addEventListener("change",()=>{if(!activeComp)return;const previous=lineupFromPitch("formation-pitch");activeFormation=formationSelect.value;activeLineup=previous.filter(x=>{const slots=[];const counts={};FORMATIONS[activeFormation].flat().forEach(pos=>{counts[pos]=(counts[pos]||0)+1;slots.push(pos+"-"+counts[pos])});return slots.includes(x.slot_id)});const pill=editor.querySelector(".formation-pill");if(pill)pill.textContent=activeFormation;drawMatchFormation("formation-pitch",activeFormation,players,activeLineup,manager,createTrialForPosition);drawBench(activeSubs);});
 formationSelect.addEventListener("input",()=>formationSelect.dispatchEvent(new Event("change"))); compSelect.addEventListener("change",drawSelectedOrg);
}

function standingsTableHtml(rows,league){if(!rows||!rows.length)return league==="eml"?'<tr><td colspan="11" class="muted">Güncel puan durumu henüz eşitlenmedi. Resmî tabloyu açarak kontrol et.</td></tr>':'<tr><td colspan="9" class="muted">Güncel puan durumu henüz eşitlenmedi. Resmî tabloyu açarak kontrol et.</td></tr>';return rows.map((t,i)=>{const own=(league==="eml"?emlKey(t.team):nexOpponentKey(t.team))==="venomfc";return '<tr class="'+(own?"eml-own-row":"")+'"><td>'+(t.position||i+1)+'</td><td><strong>'+escapeHtml(t.team||"")+"</strong></td><td>"+(t.played??"—")+"</td><td>"+(t.wins??"—")+"</td><td>"+(t.draws??"—")+"</td><td>"+(t.losses??"—")+"</td><td>"+(t.goals_for??"—")+"</td><td>"+(t.goals_against??"—")+(league==="eml"?"</td><td>"+(t.goal_difference??"—"):"")+"</td><td><strong>"+(t.points??"—")+"</strong></td>"+(league==="eml"?"<td>—</td>":"")+"</tr>"}).join("")}
const NEX_VENOM_FIXTURES=[[1,"2026-11-24","22:33","3 Silahşörler","away",0,2],[2,"2026-11-24","22:30","Baston Villa FC","home",0,3],[3,"2026-11-24","23:18","Yankutball","home",1,0],[4,"2026-12-01","22:00","Anatolian Lions","home",0,3],[5,"2026-12-01","22:30","İstanbulbirliği FK","away",0,0],[6,"2026-12-01","23:00","Visage","away",1,5],[7,"2026-12-08","22:00","ANATOMY","home",null,null],[8,"2026-12-08","22:30","Beykoz Espor","home",null,null],[9,"2026-12-08","23:00","Turan-eSK","away",null,null],[10,"2026-12-15","22:00","BABATOMYFC","away",null,null],[11,"2026-12-15","22:30","SENSE FC","home",null,null],[12,"2026-12-15","23:00","ALTAIR eSports","home",null,null],[13,"2026-12-22","22:00","BETON UNİTED","away",null,null],[14,"2026-12-22","22:30","Redus EFC","away",null,null],[15,"2026-12-22","23:00","Manz eFC","home",null,null],[16,"2026-12-29","22:00","3 Silahşörler","home",null,null],[17,"2026-12-29","22:30","Baston Villa FC","away",null,null],[18,"2026-12-29","23:00","Yankutball","away",null,null],[19,"2027-01-05","22:00","Anatolian Lions","away",null,null],[20,"2027-01-05","22:30","İstanbulbirliği FK","home",null,null],[21,"2027-01-05","23:00","Visage","home",null,null],[22,"2027-01-12","22:00","ANATOMY","away",null,null],[23,"2027-01-12","22:30","Beykoz Espor","away",null,null],[24,"2027-01-12","23:00","Turan-eSK","home",null,null],[25,"2027-01-19","22:00","BABATOMYFC","home",null,null],[26,"2027-01-19","22:30","SENSE FC","away",null,null],[27,"2027-01-19","23:00","ALTAIR eSports","away",null,null],[28,"2027-01-26","22:00","BETON UNİTED","home",null,null],[29,"2027-01-26","22:30","Redus EFC","home",null,null],[30,"2027-01-26","23:00","Manz eFC","away",null,null]];
const NEX_STANDINGS_SOURCE=[["ALTAIR eSports","ALT"],["BETON UNİTED","BTN"],["Redus EFC","DUS"],["Manz eFC","MNZ"],["Beykoz Espor","BES"],["Turan-eSK","TRN"],["RB BORİON","RBB"],["SENSE FC","SNS"],["Anatolian Lions","ANT"],["İstanbulbirliği FK","ISB"],["Visage","VSG"],["ANATOMY","AFC"],["REDBOURNE","RED"],["3 Silahşörler","3S"],["Baston Villa FC","BFC"],["Yankutball","YAN"]];

function nexFixtureIso(date,time){return new Date(date+"T"+time+":00+03:00").toISOString()}
function nexOpponentKey(value){return String(value||"").toLocaleLowerCase("tr-TR").replace(/[ıİ]/g,"i").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]/g,"")}
async function importNexVenomFixtures(){
  if(!["captain","assistant"].includes(currentProfile.role)){toast("Bu aktarımı yalnızca kaptanlar yapabilir.");return}
  const button=$("nex-import-fixtures");if(button){button.disabled=true;button.textContent="Fikstür aktarılıyor…"}
  try{
    const [orgRes,matchRes]=await Promise.all([
      db.from("team_competitions").select("id,title,event_type"),
      db.from("matches").select("id,competition_id,opponent,match_date,goals_for,goals_against")
    ]);
    if(orgRes.error)throw orgRes.error;if(matchRes.error)throw matchRes.error;
    const orgs=orgRes.data||[],matches=matchRes.data||[];
    const dateGroups=new Map();
    NEX_VENOM_FIXTURES.forEach(f=>{const group=dateGroups.get(f[1])||[];group.push(f);dateGroups.set(f[1],group)});
    let made=0,linked=0,createdMatches=0;
    for(const [date,fixtures] of dateGroups){
      const weekNumbers=fixtures.map(f=>f[0]).sort((a,b)=>a-b);
      const weekLabel=weekNumbers.length>1?weekNumbers.join("-"):String(weekNumbers[0]);
      const title="NEX Süper Lig - "+weekLabel+". Hafta";
      let org=orgs.find(x=>x.title===title&&x.event_type==="league");
      if(!org){
        const {data,error}=await db.from("team_competitions").insert({event_type:"league",title,starts_at:nexFixtureIso(date,fixtures[0][2]),note:"FC 27 1. SEZON · NEX Süper Lig",created_by:currentUser.id}).select("id,title,event_type").single();
        if(error)throw error;org=data;orgs.push(org);made++;
      }
      for(const f of fixtures){
        const [week,fixtureDate,time,opponent,venue,ourGoals,theirGoals]=f;
        const key=nexOpponentKey(opponent);
        const existing=matches.find(m=>nexOpponentKey(m.opponent)===key&&m.match_date&&new Date(m.match_date).toISOString().slice(0,10)===fixtureDate);
        if(existing){
          const patch={competition_id:org.id,match_type:"league",competition:title};
          if(ourGoals!==null&&theirGoals!==null){patch.goals_for=ourGoals;patch.goals_against=theirGoals}
          const needsUpdate=String(existing.competition_id)!==String(org.id)||existing.match_type!=="league"||existing.competition!==title||(ourGoals!==null&&theirGoals!==null&&(existing.goals_for!==ourGoals||existing.goals_against!==theirGoals));
          if(needsUpdate){
            const {error}=await db.from("matches").update(patch).eq("id",existing.id);
            if(error)throw error;Object.assign(existing,patch);linked++;
          }
        }else{
          const {data,error}=await db.from("matches").insert({
            competition_id:org.id,opponent,match_type:"league",match_date:nexFixtureIso(fixtureDate,time),competition:title,
            goals_for:ourGoals,goals_against:theirGoals,created_by:currentUser.id
          }).select("id,competition_id,opponent,match_date").single();
          if(error)throw error;matches.push(data);createdMatches++;
        }
      }
    }
    toast(`NEX fikstürü hazır: ${made} günlük organizasyon oluşturuldu, ${linked} maç bağlandı, ${createdMatches} maç eklendi.`);
    await renderLeagueTracking();
  }catch(error){toast("Aktarım tamamlanamadı: "+(error.message||"Bilinmeyen hata"))}
  finally{if(button){button.disabled=false;button.textContent="NEX fikstürünü organizasyonlara aktar"}}
}
async function renderNexLeagueTracking(){
  const content=$("page-content"),manager=["captain","assistant"].includes(currentProfile.role);
  const {data:matches,error}=await db.from("matches").select("id,competition_id,opponent,match_date,goals_for,goals_against,competition").order("match_date",{ascending:true});
  const {data:cacheData,error:cacheError}=await db.from("league_standings_cache").select("standings,last_success_at,last_attempt_at,last_error").eq("league_key","nex").maybeSingle();const cachedRows=!cacheError&&Array.isArray(cacheData?.standings)?cacheData.standings:[];
  if(error){content.innerHTML='<div class="empty">'+escapeHtml(error.message)+'</div>';return}
  const nex=(matches||[]).filter(m=>(m.competition||"").toLocaleLowerCase("tr-TR").includes("nex süper lig")||NEX_VENOM_FIXTURES.some(f=>nexOpponentKey(f[3])===nexOpponentKey(m.opponent)&&m.match_date&&new Date(m.match_date).toISOString().slice(0,10)===f[1]));
  const rows=NEX_VENOM_FIXTURES.map(f=>{
    const [week,date,time,opponent,venue,our,their]=f;
    const m=nex.find(x=>nexOpponentKey(x.opponent)===nexOpponentKey(opponent)&&x.match_date&&new Date(x.match_date).toISOString().slice(0,10)===date);
    const played=!!((m&&m.goals_for!==null&&m.goals_against!==null)||(our!==null&&their!==null));
    return {week,date,time,opponent,venue,match:m,played,score:m&&m.goals_for!==null&&m.goals_against!==null?m.goals_for+" – "+m.goals_against:our===null?"—":(venue==="home"?our+" – "+their:their+" – "+our)};
  });
  const completed=rows.filter(x=>x.played).length;
  const clubRows=rows.filter(x=>x.match&&(x.match.goals_for!==null&&x.match.goals_against!==null)),clubW=clubRows.filter(x=>Number(x.match.goals_for)>Number(x.match.goals_against)).length,clubD=clubRows.filter(x=>Number(x.match.goals_for)===Number(x.match.goals_against)).length,clubL=clubRows.length-clubW-clubD,clubGF=clubRows.reduce((n,x)=>n+Number(x.match.goals_for||0),0),clubGA=clubRows.reduce((n,x)=>n+Number(x.match.goals_against||0),0),clubPts=clubW*3+clubD;
  const table=standingsTableHtml(cachedRows,"nex");
  content.innerHTML=`<div class="nex-league-hero panel"><div><p class="eyebrow">FC 27 · 1. SEZON</p><h3>NEX Süper Lig</h3><p>Venom FC · Resmî lig fikstürü</p></div><div class="nex-hero-count"><strong>${completed}/30</strong><small>SONUÇLANAN MAÇ</small></div></div>
  <div class="grid-cards league-team-summary"><div class="stat-card"><div class="stat-label">Venom FC · Oynanan</div><div class="stat-value">${clubRows.length}</div><div class="stat-note">Takip edilen maç</div></div><div class="stat-card"><div class="stat-label">G – B – M</div><div class="stat-value">${clubW}–${clubD}–${clubL}</div><div class="stat-note">Kaydedilmiş sonuç</div></div><div class="stat-card"><div class="stat-label">Averaj</div><div class="stat-value">${clubGF-clubGA>0?"+":""}${clubGF-clubGA}</div><div class="stat-note">${clubGF} atılan · ${clubGA} yenilen</div></div><div class="stat-card"><div class="stat-label">Puan</div><div class="stat-value">${clubPts}</div><div class="stat-note">3 puan galibiyet · 1 puan beraberlik</div></div></div><div class="nex-league-actions">${manager?'<button class="action-btn green" id="nex-import-fixtures">NEX fikstürünü organizasyonlara aktar</button>':""}<a class="action-btn" href="https://nexleagues.com/teams/VNM?view=fikstur" target="_blank" rel="noopener">Resmî fikstürü aç ↗</a><a class="action-btn" href="https://nexleagues.com/leagues/nex-super-lig" target="_blank" rel="noopener">Resmî puan durumunu aç ↗</a></div>
  <div class="panel"><div class="row-between"><h3>Venom FC fikstürü</h3><span class="muted small">30 hafta · 3 maç / maç günü</span></div><div class="nex-fixture-list">${rows.map(r=>`<article class="nex-fixture-row"><div class="nex-week">HAFTA <b>${r.week}</b></div><div class="nex-fixture-main"><strong>${r.venue==="home"?"Venom FC":" "+escapeHtml(r.opponent)} <span>${r.venue==="home"?"—":"vs"}</span> ${r.venue==="home"?escapeHtml(r.opponent):"Venom FC"}</strong><small>${displayDateTime(nexFixtureIso(r.date,r.time))}</small></div><div class="nex-fixture-score ${r.played?"is-played":""}">${r.score}</div><span class="nex-fixture-status">${r.played?"Tamamlandı":"Planlandı"}</span></article>`).join("")}</div></div>
  <div class="panel"><div class="row-between"><h3>NEX Süper Lig puan durumu</h3><span class="muted small">${cacheData?.last_success_at?"Son güncelleme: "+displayDateTime(cacheData.last_success_at):"Güncel veri bekleniyor"}</span></div><div class="nex-source-warning"><strong>Resmî puan durumu otomatik doğrulanamıyor.</strong> Günlük eşitleme ile alınan doğrulanmış puan durumu gösterilir. Eşitleme başarısızsa eski veya tahminî tablo gösterilmez.</div><div class="table-wrap"><table class="nex-standings-table"><thead><tr><th>#</th><th>TAKIM</th><th>O</th><th>G</th><th>B</th><th>M</th><th>AG</th><th>YG</th><th>P</th></tr></thead><tbody>${table}</tbody></table></div><p class="muted small">Kaynak: Nex League · FC 27 1. SEZON · <a href="https://nexleagues.com/leagues/nex-super-lig" target="_blank" rel="noopener">Puan durumu sayfası</a></p></div>`;
  if(manager)$("nex-import-fixtures")?.addEventListener("click",importNexVenomFixtures);
}

const EML_VENOM_FIXTURES=[
[1,"Anadolu Espor","Venom FC",0,0],[2,"Venom FC","SENSE FC",2,1],[3,"Velar eFC","Venom FC",4,1],[4,"Venom FC","Redus EFC",0,0],
[5,"Venom FC","Turan e-Spor Kulübü",null,null],[6,"Visage","Venom FC",null,null],[7,"Venom FC","Baston Villa FC",null,null],[8,"Beton United","Venom FC",null,null],
[9,"Venom FC","Glarung FC",null,null],[10,"96 BOYS","Venom FC",null,null],[11,"Venom FC","AC GRAVITAS",null,null],[12,"Venom FC","GIRIZGAH eSP",null,null],
[13,"Apex FC","Venom FC",null,null],[14,"Venom FC","İstanbulbirliği FK",null,null],[15,"Requiem","Venom FC",null,null],[16,"Venom FC","Anadolu Espor",null,null],
[17,"SENSE FC","Venom FC",null,null],[18,"Venom FC","Velar eFC",null,null],[19,"Redus EFC","Venom FC",null,null],[20,"Turan e-Spor Kulübü","Venom FC",null,null],
[21,"Venom FC","Visage",null,null],[22,"Baston Villa FC","Venom FC",null,null],[23,"Venom FC","Beton United",null,null],[24,"Glarung FC","Venom FC",null,null],
[25,"Venom FC","96 BOYS",null,null],[26,"AC GRAVITAS","Venom FC",null,null],[27,"GIRIZGAH eSP","Venom FC",null,null],[28,"Venom FC","Apex FC",null,null],
[29,"İstanbulbirliği FK","Venom FC",null,null],[30,"Venom FC","Requiem",null,null]
];
const EML_STANDINGS_SOURCE=[
["Requiem",4,4,0,0,9,3,6,12,"WWW"],["Redus EFC",4,3,1,0,11,2,9,10,"WDW"],["Velar eFC",4,3,0,1,14,3,11,9,"WWL"],["Apex FC",3,3,0,0,12,1,11,9,"WWW"],
["Visage",4,3,0,1,13,3,10,9,"LWW"],["Anadolu Espor",4,2,1,1,4,5,-1,7,"WLW"],["Glarung FC",2,2,0,0,11,0,11,6,"WW"],["Venom FC",4,1,2,1,3,5,-2,5,"WLD"],
["GIRIZGAH eSP",4,1,2,1,2,5,-3,5,"LDW"],["İstanbulbirliği FK",3,1,1,1,1,3,-2,4,"LDW"],["96 BOYS",4,1,1,2,5,11,-6,4,"LDL"],["SENSE FC",4,1,0,3,3,13,-10,3,"LWL"],
["Beton United",4,0,1,3,1,6,-5,1,"LLL"],["Baston Villa FC",4,0,1,3,2,9,-7,1,"DLL"],["Turan e-Spor Kulübü",4,0,0,4,1,8,-7,0,"LLL"],["AC GRAVITAS",4,0,0,4,0,15,-15,0,"LLL"]
];
function emlKey(value){return String(value||"").toLocaleLowerCase("tr-TR").replace(/[ıİ]/g,"i").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"")}
function emlFixtureSchedule(number){
 const day=new Date(Date.UTC(2026,10,18)+(Math.ceil(number/2)-1)*7*86400000);
 const date=day.toISOString().slice(0,10),time=number%2===1?"22:00":"22:30";
 return {date,time,startsAt:date+"T"+time+":00+03:00",matchDate:date+"T"+time+":00+03:00"};
}
async function importEmlVenomFixtures(){
 if(!["captain","assistant"].includes(currentProfile.role)){toast("Bu aktarımı yalnızca kaptanlar yapabilir.");return}
 const button=$("eml-import-fixtures");if(button){button.disabled=true;button.textContent="EML fikstürü aktarılıyor…"}
 try{
  const [orgRes,matchRes]=await Promise.all([db.from("team_competitions").select("id,title,event_type"),db.from("matches").select("id,competition_id,opponent,match_date,competition,goals_for,goals_against")]);
  if(orgRes.error)throw orgRes.error;if(matchRes.error)throw matchRes.error;
  const orgs=orgRes.data||[],matches=matchRes.data||[];let made=0,linked=0,created=0;
  for(let start=0;start<EML_VENOM_FIXTURES.length;start+=2){
   const pair=EML_VENOM_FIXTURES.slice(start,start+2),first=pair[0][0],last=pair[pair.length-1][0],title="EML Süper Lig - "+first+"-"+last+". Hafta";
   let org=orgs.find(x=>x.title===title&&x.event_type==="league");
   if(!org){const {data,error}=await db.from("team_competitions").insert({event_type:"league",title,starts_at:emlFixtureSchedule(first).startsAt,note:"FC 27 · EML Süper Lig · Çarşamba çift maç programı",created_by:currentUser.id}).select("id,title,event_type").single();if(error)throw error;org=data;orgs.push(org);made++}
   for(const f of pair){
    const [number,home,away,hg,ag]=f,homeTeam=emlKey(home)==="venomfc",opponent=homeTeam?away:home,ourGoals=homeTeam?hg:ag,theirGoals=homeTeam?ag:hg;
    const existing=matches.find(m=>emlKey(m.opponent)===emlKey(opponent)&&String(m.competition||"")===title);
    const schedule=emlFixtureSchedule(number);
    if(existing){const needsLink=String(existing.competition_id)!==String(org.id);const patch={competition_id:org.id,match_type:"league",match_date:schedule.matchDate,competition:title};if(ourGoals!==null&&theirGoals!==null){patch.goals_for=ourGoals;patch.goals_against=theirGoals}const needsUpdate=needsLink||existing.match_type!=="league"||existing.match_date!==schedule.matchDate||existing.competition!==title||(ourGoals!==null&&theirGoals!==null&&(existing.goals_for!==ourGoals||existing.goals_against!==theirGoals));if(needsUpdate){const {error}=await db.from("matches").update(patch).eq("id",existing.id);if(error)throw error;Object.assign(existing,patch);if(needsLink)linked++}}
    else{const {data,error}=await db.from("matches").insert({competition_id:org.id,opponent,match_type:"league",match_date:schedule.matchDate,competition:title,goals_for:ourGoals,goals_against:theirGoals,created_by:currentUser.id}).select("id,competition_id,opponent,competition,match_date").single();if(error)throw error;matches.push(data);created++}
   }
  }
  toast(`EML fikstürü hazır: ${made} organizasyon oluşturuldu, ${linked} maç güncellendi, ${created} maç eklendi. Çarşamba 22:00 ve 22:30 programı uygulandı.`);await renderLeagueTracking();
 }catch(error){toast("EML aktarımı tamamlanamadı: "+(error.message||"Bilinmeyen hata"))}
 finally{if(button){button.disabled=false;button.textContent="EML fikstürünü organizasyonlara aktar"}}
}
async function renderEmlLeagueTracking(){
 const content=$("page-content"),manager=["captain","assistant"].includes(currentProfile.role);
 const {data:matches,error}=await db.from("matches").select("id,competition_id,opponent,match_date,goals_for,goals_against,competition").order("match_date",{ascending:true});
 const {data:cacheData,error:cacheError}=await db.from("league_standings_cache").select("standings,last_success_at,last_attempt_at,last_error").eq("league_key","eml").maybeSingle();const cachedRows=!cacheError&&Array.isArray(cacheData?.standings)?cacheData.standings:[];
 if(error){content.innerHTML='<div class="empty">'+escapeHtml(error.message)+'</div>';return}
 const eml=(matches||[]).filter(m=>String(m.competition||"").toLocaleLowerCase("tr-TR").includes("eml"));
 const rows=EML_VENOM_FIXTURES.map(f=>{const [number,home,away,hg,ag]=f,opponent=emlKey(home)==="venomfc"?away:home,pairStart=Math.floor((number-1)/2)*2+1,title="EML Süper Lig - "+pairStart+"-"+(pairStart+1)+". Hafta",m=eml.find(x=>emlKey(x.opponent)===emlKey(opponent)&&String(x.competition||"")===title),played=m&&m.goals_for!==null&&m.goals_against!==null,homeGoals=played?(emlKey(home)==="venomfc"?m.goals_for:m.goals_against):hg,awayGoals=played?(emlKey(home)==="venomfc"?m.goals_against:m.goals_for):ag;const schedule=emlFixtureSchedule(number);return {number,home,away,homeGoals,awayGoals,played,date:schedule.date,time:schedule.time}});
 const completed=rows.filter(x=>x.homeGoals!==null&&x.awayGoals!==null).length;
 const table=standingsTableHtml(cachedRows,"eml");
 content.innerHTML=`<div class="nex-league-hero panel"><div><p class="eyebrow">FC 27 · 2027 SEZON 1</p><h3>EML Süper Lig</h3><p>Venom FC · eMajor League</p></div><div class="nex-hero-count"><strong>${completed}/30</strong><small>SONUÇLANAN MAÇ</small></div></div>
 <div class="grid-cards league-team-summary"><div class="stat-card"><div class="stat-label">Venom FC · Oynanan</div><div class="stat-value">${rows.filter(x=>x.homeGoals!==null&&x.awayGoals!==null).length}</div><div class="stat-note">Kaydedilmiş sonuç</div></div><div class="stat-card"><div class="stat-label">G – B – M</div><div class="stat-value">${(()=>{const a=rows.filter(x=>x.homeGoals!==null&&x.awayGoals!==null).map(x=>emlKey(x.home)==="venomfc"?[x.homeGoals,x.awayGoals]:[x.awayGoals,x.homeGoals]);const w=a.filter(x=>x[0]>x[1]).length,d=a.filter(x=>x[0]===x[1]).length;return w+"–"+d+"–"+(a.length-w-d)})()}</div><div class="stat-note">Lig sonuçları</div></div><div class="stat-card"><div class="stat-label">Atılan / yenen</div><div class="stat-value">${(()=>{const a=rows.filter(x=>x.homeGoals!==null&&x.awayGoals!==null).map(x=>emlKey(x.home)==="venomfc"?[x.homeGoals,x.awayGoals]:[x.awayGoals,x.homeGoals]);return a.reduce((n,x)=>n+x[0],0)+" / "+a.reduce((n,x)=>n+x[1],0)})()}</div><div class="stat-note">Venom FC</div></div><div class="stat-card"><div class="stat-label">Puan</div><div class="stat-value">${(()=>{const a=rows.filter(x=>x.homeGoals!==null&&x.awayGoals!==null).map(x=>emlKey(x.home)==="venomfc"?[x.homeGoals,x.awayGoals]:[x.awayGoals,x.homeGoals]);return a.reduce((n,x)=>n+(x[0]>x[1]?3:x[0]===x[1]?1:0),0)})()}</div><div class="stat-note">Uygulama sonuçlarından</div></div></div><div class="nex-league-actions">${manager?'<button class="action-btn green" id="eml-import-fixtures">EML fikstürünü organizasyonlara aktar</button>':""}<a class="action-btn" href="https://emajorleague.com/tournaments/league_fixture/48/1/" target="_blank" rel="noopener">Resmî fikstürü aç ↗</a><a class="action-btn" href="https://emajorleague.com/tournaments/league_table/48/" target="_blank" rel="noopener">Resmî puan durumunu aç ↗</a></div>
 <div class="panel"><div class="row-between"><h3>Venom FC fikstürü</h3><span class="muted small">30 maç · 2 maç / organizasyon</span></div><div class="nex-fixture-list">${rows.map(r=>'<article class="nex-fixture-row"><div class="nex-week">MAÇ <b>'+r.number+'</b></div><div class="nex-fixture-main"><strong>'+escapeHtml(r.home)+' <span>vs</span> '+escapeHtml(r.away)+'</strong><small>Hafta '+Math.ceil(r.number/2)+' · '+(r.homeGoals!==null&&r.awayGoals!==null?"Sonuçlandı":"Planlandı")+'</small></div><div class="nex-fixture-score '+(r.homeGoals!==null&&r.awayGoals!==null?"is-played":"")+'">'+(r.homeGoals===null?"—":r.homeGoals)+' – '+(r.awayGoals===null?"—":r.awayGoals)+'</div></article>').join("")}</div><p class="muted small">Her Çarşamba iki maç oynanır: ilk maç 22:00, ikinci maç 22:30. Program 18 Kasım 2026’da başlar ve 24 Şubat 2027’de 29-30. haftalarla tamamlanır.</p></div>
 <div class="panel"><div class="row-between"><h3>EML Süper Lig puan durumu</h3><span class="muted small">${cacheData?.last_success_at?"Son güncelleme: "+displayDateTime(cacheData.last_success_at):"Güncel veri bekleniyor"}</span></div><div class="table-wrap"><table class="nex-standings-table"><thead><tr><th>#</th><th>TAKIM</th><th>O</th><th>GLB</th><th>BRB</th><th>MĞB</th><th>AG</th><th>YG</th><th>AV+</th><th>PUAN</th><th>FORM</th></tr></thead><tbody>${table}</tbody></table></div><p class="muted small">Günlük eşitleme ile alınan doğrulanmış puan durumu gösterilir. Eşitleme başarısızsa eski veya tahminî tablo gösterilmez.</p></div>`;
 if(manager)$("eml-import-fixtures")?.addEventListener("click",importEmlVenomFixtures);
}
let activeLeagueTab="nex";
async function renderLeagueTracking(){
 if(activeLeagueTab==="eml")await renderEmlLeagueTracking();else await renderNexLeagueTracking();
 const content=$("page-content"),nav=document.createElement("div");nav.className="profile-category-tabs stats-category-tabs";
 nav.innerHTML='<button type="button" class="profile-category-tab '+(activeLeagueTab==="nex"?"active":"")+'" data-league-tab="nex">NEX Süper Lig</button><button type="button" class="profile-category-tab '+(activeLeagueTab==="eml"?"active":"")+'" data-league-tab="eml">EML Süper Lig</button>';
 content.prepend(nav);nav.querySelectorAll("[data-league-tab]").forEach(btn=>btn.addEventListener("click",async()=>{activeLeagueTab=btn.dataset.leagueTab;await renderLeagueTracking()}));
}
let activeOrganizationTab="all";
async function renderMatches(){
  const content=$("page-content"),manager=["captain","assistant"].includes(currentProfile.role),[compsRes,matchesRes]=await Promise.all([db.from("team_competitions").select("id,event_type,title,starts_at,location,note,status,ended_at").order("starts_at",{ascending:true}),db.from("matches").select("id,competition_id,opponent,match_type,match_date,competition,location,home_away,goals_for,goals_against,formation,lineup").order("match_date",{ascending:false})]);
  const error=compsRes.error||matchesRes.error;if(error){content.innerHTML=`<div class="empty">${escapeHtml(error.message)}<br>Güncel username_migration.sql dosyasını Supabase’te çalıştır.</div>`;return}
  const typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"},matches=matchesRes.data||[],counts=new Map(),records=new Map();matches.forEach(m=>{counts.set(m.competition_id,(counts.get(m.competition_id)||0)+1);if(m.goals_for!==null&&m.goals_against!==null){const r=records.get(m.competition_id)||{w:0,d:0,l:0};if(Number(m.goals_for)>Number(m.goals_against))r.w++;else if(Number(m.goals_for)===Number(m.goals_against))r.d++;else r.l++;records.set(m.competition_id,r)}});
  const allOrganizations=compsRes.data||[],eligibleOrganizations=activeOrganizationTab==="all"?allOrganizations:allOrganizations.filter(c=>c.event_type===activeOrganizationTab),dateOrder=(a,b)=>{const ad=Date.parse(a.starts_at||""),bd=Date.parse(b.starts_at||"");if(!Number.isFinite(ad)&&!Number.isFinite(bd))return String(a.title||"").localeCompare(String(b.title||""),"tr");if(!Number.isFinite(ad))return 1;if(!Number.isFinite(bd))return -1;return ad-bd},activeOrganizations=eligibleOrganizations.filter(c=>c.status!=="completed").slice().sort(dateOrder),completedOrganizations=eligibleOrganizations.filter(c=>c.status==="completed").slice().sort(dateOrder),filteredOrganizations=[...activeOrganizations,...completedOrganizations];
  const renderOrganizationRows=list=>list.map(c=>`<article class="competition-list-row"><button class="competition-row-open" data-open-competition="${c.id}"><span class="competition-row-kind event-type event-${typeNames[c.event_type]?.toLowerCase()||"lig"}">${typeNames[c.event_type]||"Etkinlik"}</span><span class="competition-row-main"><strong>${escapeHtml(c.title)}</strong><small>${c.starts_at?displayDateTime(c.starts_at):"Tarih belirlenmedi"}${c.location?` · ${escapeHtml(c.location)}`:""}</small></span><span class="competition-row-side"><b>${counts.get(c.id)||0} maç · W ${records.get(c.id)?.w||0} / D ${records.get(c.id)?.d||0} / L ${records.get(c.id)?.l||0}</b><em class="${c.status==="completed"?"is-completed":"is-active"}">${c.status==="completed"?"Tamamlandı":"Devam ediyor"}</em></span><span class="competition-row-arrow">Maçları gör ›</span></button>${manager?`<button class="delete-btn" title="Organizasyonu ve içindeki maçları sil" data-delete-competition="${c.id}">Sil</button>`:""}</article>`).join("");
  const tabButton=(key,label)=>'<button type="button" class="profile-category-tab '+(activeOrganizationTab===key?"active":"")+'" data-org-tab="'+key+'">'+label+'</button>';
  content.innerHTML=`<div class="profile-category-tabs stats-category-tabs organization-category-tabs">${tabButton("all","Tümü")}${tabButton("training","Antrenman")}${tabButton("league","Lig")}${tabButton("tournament","Turnuva")}</div>${manager?`<div class="panel create-season-panel"><p class="eyebrow">YENİ ORGANİZASYON</p><h3>Lig / turnuva / antrenman oluştur</h3><form id="competition-form" class="match-form"><label>Tür<select id="competition-type"><option value="league">Lig</option><option value="tournament">Turnuva</option><option value="training">Antrenman</option></select></label><label>Ad<input id="competition-title" required maxlength="100" placeholder="Örn. NEX Süper Lig - 1-2-3. Hafta / EML - 1. Hafta"/></label><label>Başlangıç tarihi ve saati<input id="competition-date" type="datetime-local" required/></label><label>Yer<input id="competition-location" maxlength="100" placeholder="İsteğe bağlı"/></label><label>Not<input id="competition-note" maxlength="250" placeholder="Sezon / grup bilgisi"/></label><label id="competition-stages-wrap" class="competition-stages-wrap" hidden>Turnuva aşamaları<textarea id="competition-stages" rows="4" maxlength="500" placeholder="Gruplar&#10;Son 16&#10;Çeyrek final&#10;Yarı final&#10;Final"></textarea><small class="muted">Her aşamayı ayrı satıra yaz; istediğin sırayı ve isimleri kullanabilirsin.</small></label><button class="action-btn green">Organizasyonu oluştur</button></form></div>`:""}<div class="panel"><div class="row-between"><h3>Organizasyonlar</h3><span class="muted small">${filteredOrganizations.length}</span></div>${filteredOrganizations.length?`${activeOrganizations.length?`<section class="org-date-group"><div class="org-date-heading"><strong>Aktif ve yaklaşan</strong><small>En yakın tarih önce</small></div><div class="competition-list">${renderOrganizationRows(activeOrganizations)}</div></section>`:""}${completedOrganizations.length?`<section class="org-date-group completed-org-group"><div class="org-date-heading"><strong>Tamamlanan organizasyonlar</strong><small>Tarih sırasına göre</small></div><div class="competition-list">${renderOrganizationRows(completedOrganizations)}</div></section>`:""}`:'<div class="empty">Bu kategoride henüz organizasyon yok.</div>'}</div>${matches.some(m=>!m.competition_id)?`<div class="panel"><h3>Organizasyona bağlı olmayan eski maçlar</h3><div class="competition-list">${matches.filter(m=>!m.competition_id).map(m=>`<article class="competition-card legacy-match-card"><button class="competition-open" data-stats-match="${m.id}"><span class="event-type">Eski maç</span><strong>${escapeHtml(m.opponent)}</strong><span class="competition-meta">${displayDateTime(m.match_date)} · ${m.goals_for===null?"Skor yok":`${m.goals_for}–${m.goals_against}`}</span></button>${manager?`<button class="delete-btn" data-delete-match="${m.id}">Sil</button>`:""}</article>`).join("")}</div></div>`:""}<div id="competition-detail"></div><div id="match-stats-panel"></div>`;
  content.querySelectorAll("[data-org-tab]").forEach(b=>b.addEventListener("click",()=>{activeOrganizationTab=b.dataset.orgTab;renderMatches()}));
  if(manager){
   const typeField=$("competition-type"),stageWrap=$("competition-stages-wrap");
   const syncStageField=()=>{stageWrap.hidden=typeField.value!=="tournament"};typeField.addEventListener("change",syncStageField);syncStageField();
   $("competition-form").addEventListener("submit",async e=>{
    e.preventDefault();const type=typeField.value,stages=type==="tournament"?$("competition-stages").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean):[];
    if(stages.some(x=>x.length>50)){toast("Aşama adları en fazla 50 karakter olabilir.");return}
    const note=withTournamentStages($("competition-note").value.trim(),stages);
    const {error}=await db.from("team_competitions").insert({event_type:type,title:$("competition-title").value.trim(),starts_at:new Date($("competition-date").value).toISOString(),location:$("competition-location").value.trim()||null,note:note||null,created_by:currentUser.id});
    if(error){toast(error.message);return}toast("Organizasyon oluşturuldu. İçinden maç ekleyebilirsin.");await renderMatches()
   })
  }
  content.querySelectorAll("[data-open-competition]").forEach(b=>b.addEventListener("click",async e=>{e.preventDefault();e.stopPropagation();try{await renderCompetition(b.dataset.openCompetition);const detail=$("competition-detail");detail?.scrollIntoView({behavior:"smooth",block:"start"})}catch(err){console.error(err);toast(err.message||"Organizasyon açılamadı.")}}));
  content.querySelectorAll("[data-stats-match]").forEach(b=>b.addEventListener("click",()=>renderMatchStats(b.dataset.statsMatch)));
  if(manager)content.querySelectorAll("[data-delete-competition]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Bu organizasyon ve içindeki tüm maçlar, kadrolar ve istatistikler silinsin mi?"))return;const {error}=await db.from("team_competitions").delete().eq("id",b.dataset.deleteCompetition);if(error){toast(error.message);return}toast("Organizasyon ve içeriği silindi.");await renderMatches()}));
  if(manager)content.querySelectorAll("[data-delete-match]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Bu maçı, kadrosunu ve istatistiklerini silmek istiyor musun?"))return;const {error}=await db.from("matches").delete().eq("id",b.dataset.deleteMatch);if(error){toast(error.message);return}toast("Maç silindi.");await renderMatches()}));
}
async function renderCompetition(competitionId){
  const panel=$("competition-detail");panel.innerHTML='<div class="panel"><div class="empty">Organizasyon yükleniyor…</div></div>';
  const manager=["captain","assistant"].includes(currentProfile.role),[compRes,matchesRes,statsRes]=await Promise.all([db.from("team_competitions").select("id,event_type,title,starts_at,location,note,status,ended_at,mvp_player_id").eq("id",competitionId).single(),db.from("matches").select("id,competition_id,opponent,match_type,match_date,competition,location,home_away,goals_for,goals_against,formation,lineup").eq("competition_id",competitionId).order("match_date"),db.from("player_stats").select("player_id,rating,goals,assists,played,match_id")]);
  const error=compRes.error||matchesRes.error||statsRes.error;if(error){panel.innerHTML=`<div class="panel"><div class="empty">${escapeHtml(error.message)}</div></div>`;return}
  const c=compRes.data,typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"},matches=matchesRes.data||[],rosterRes=await db.from("profiles").select("id,display_name,username").eq("status","approved"),roster=rosterRes.data||[];
  const completedMatchIds=new Set(matches.filter(m=>m.goals_for!==null&&m.goals_for!==undefined&&m.goals_against!==null&&m.goals_against!==undefined).map(m=>String(m.id)));
  const allMatchStats=(statsRes.data||[]).filter(x=>x.played!==false&&matches.some(m=>String(m.id)===String(x.match_id)));const statRows=allMatchStats.filter(x=>x.rating!==null&&completedMatchIds.has(String(x.match_id)));
  // Tournament MVP is the highest average rating across all completed tournament matches; no manual override.
  const byPlayer=new Map();statRows.forEach(x=>{const v=byPlayer.get(x.player_id)||{sum:0,count:0};v.sum+=Number(x.rating);v.count++;byPlayer.set(x.player_id,v)});
  const ranking=[...byPlayer.entries()].map(([id,v])=>({id,avg:v.sum/v.count,count:v.count})).sort((a,b)=>b.avg-a.avg||b.count-a.count);
  const computedMvp=ranking[0]||null,mvpId=computedMvp?.id||null,mvpRank=computedMvp,mvp=roster.find(p=>p.id===mvpId)||null,closed=c.status==="completed";
  const perMatchMvp=new Map();
  statRows.forEach(st=>{
    const old=perMatchMvp.get(String(st.match_id));
    if(!old||Number(st.rating)>Number(old.rating))perMatchMvp.set(String(st.match_id),st);
  });
  const playerName=id=>{const p=roster.find(x=>x.id===id);return p?(p.display_name||p.username||"Oyuncu"):"Oyuncu"};
  const renderMatchHighlights=m=>{const rows=allMatchStats.filter(st=>String(st.match_id)===String(m.id));const scorers=rows.filter(st=>Number(st.goals||0)>0).sort((a,b)=>Number(b.goals||0)-Number(a.goals||0));const assisters=rows.filter(st=>Number(st.assists||0)>0).sort((a,b)=>Number(b.assists||0)-Number(a.assists||0));const best=perMatchMvp.get(String(m.id));return '<div class="match-highlights"><div class="match-scorers"><b>⚽ GOL</b><span>'+(scorers.length?scorers.map(st=>escapeHtml(playerName(st.player_id))+' <strong>'+Number(st.goals)+'G</strong>').join(' · '):'Gol kaydı yok')+'</span></div><div class="match-scorers"><b>🎯 ASİST</b><span>'+(assisters.length?assisters.map(st=>escapeHtml(playerName(st.player_id))+' <strong>'+Number(st.assists)+'A</strong>').join(' · '):'Asist kaydı yok')+'</span></div><div class="match-best"><b>🏅 MAÇIN MVP’Sİ</b><span>'+(best?escapeHtml(playerName(best.player_id))+' <strong>★ '+Number(best.rating).toFixed(1)+'</strong>':'Rating girilmedi')+'</span></div></div>'};
  panel.innerHTML=`<section class="competition-detail panel"><div class="competition-detail-head"><button class="action-btn" id="back-competitions">← Organizasyonlar</button><span class="event-type event-${typeNames[c.event_type]?.toLowerCase()||"lig"}">${typeNames[c.event_type]}</span><h3>${escapeHtml(c.title)}</h3><p>${displayDateTime(c.starts_at)}${c.location?` · ${escapeHtml(c.location)}`:""}${cleanCompetitionNote(c.note)?` · ${escapeHtml(cleanCompetitionNote(c.note))}`:""}</p>${competitionStages(c.note).length?`<div class="competition-stage-list"><b>Turnuva aşamaları</b>${competitionStages(c.note).map((s,i)=>`<span>${i+1}. ${escapeHtml(s)}</span>`).join("")}</div>`:""}${c.event_type==="tournament"&&tournamentResult(c.note)?`<div class="competition-stage-list tournament-final-result"><b>🏆 Turnuva sonucu</b><span>${escapeHtml(tournamentResult(c.note).label)}</span></div>`:""}${c.event_type==="tournament"?`<button class="action-btn green" id="tournament-stage-poster">Turnuva Afişini JPEG Paylaş</button>`:""}${closed?`<span class="event-type">TAMAMLANDI</span><button class="action-btn green competition-poster-top" id="competition-result-poster">Organizasyon Afişini Paylaş</button>`:""}${mvp?`<div class="competition-mvp"><span>🏆 ORGANİZASYON MVP</span><strong>${escapeHtml(mvp.display_name||mvp.username||"Oyuncu")}</strong><small>Rating ortalaması ${computedMvp?computedMvp.avg.toFixed(2):"—"} · ${computedMvp?.count||0} maç</small></div>`:""}${manager?`${!closed?`<button class="action-btn green" id="finish-current-competition">Organizasyonu Bitir</button><div id="tournament-finish-options" class="tournament-finish-options" hidden></div>`:`<button class="action-btn" id="reopen-current-competition">Organizasyonu Yeniden Aç</button>`}<button class="delete-btn" id="delete-current-competition">Organizasyonu ve tüm maçları sil</button>`:""}</div><div class="row-between"><h4>Maçlar</h4><span class="muted small">${matches.length} maç</span></div>${matches.length?`<div class="match-card-list">${matches.map(m=>`<article class="match-card"><div class="match-card-top"><span class="event-type event-${typeNames[m.match_type]?.toLowerCase()||"lig"}">${typeNames[m.match_type]||typeNames[c.event_type]}</span><span class="match-date-label">${displayDateTime(m.match_date)}</span><button type="button" class="action-btn green match-lineup-toggle" data-report-match="${m.id}">Kadroyu Gör</button><button type="button" class="action-btn match-poster-button" data-match-poster="${m.id}">Maç Afişi</button></div><div class="match-card-main"><div><h4>${escapeHtml(m.opponent)}</h4><p>${escapeHtml(m.competition||"")}${m.competition?" · ":""}${escapeHtml(m.location||"")}${m.location?" · ":""}${m.home_away==="away"?"Deplasman":"İç saha"} · ${m.formation||"4-3-3"}</p></div><div class="match-score">${m.goals_for===null||m.goals_against===null?"VS":`${m.goals_for} – ${m.goals_against}`}</div></div>${manager?`<form class="score-form match-score-edit" data-score-form data-match-id="${m.id}"><input aria-label="Bizim gol" type="number" min="0" value="${m.goals_for??""}" placeholder="Biz"/><span>–</span><input aria-label="Rakip gol" type="number" min="0" value="${m.goals_against??""}" placeholder="Rakip"/><button class="action-btn">Skoru kaydet</button></form>`:""}${renderMatchHighlights(m)}<div class="match-card-actions">${manager?`<button class="delete-btn" data-delete-child-match="${m.id}">Maçı sil</button>`:""}</div></article>`).join("")}</div>`:' <div class="empty">Bu organizasyonda henüz maç bulunmuyor.</div>'}<div id="match-stats-panel"></div></section>`;
  $("back-competitions").addEventListener("click",renderMatches);
  if(c.event_type==="tournament"&&$("tournament-stage-poster"))$("tournament-stage-poster").addEventListener("click",async()=>{try{const blob=await createTournamentStagePosterJpeg(c,matches,roster,allMatchStats,mvp,computedMvp);await shareJpeg(blob,"fc27-"+String(c.title||"turnuva").replace(/[^a-z0-9]+/gi,"-")+"-turnuva.jpg",c.title+" turnuva aşamaları")}catch(err){toast(err.message||"Turnuva afişi oluşturulamadı.")}});
  if(closed&&$("competition-result-poster"))$("competition-result-poster").addEventListener("click",async()=>{try{const blob=await createCompetitionPosterPng(c,matches,roster,allMatchStats,mvp,computedMvp);await sharePng(blob,`fc27-${c.title.replace(/[^a-z0-9]+/gi,"-")}-sonuc.png`,c.title+" organizasyon sonuçları")}catch(err){toast(err.message)}});
  if(manager&&$("finish-current-competition"))$("finish-current-competition").addEventListener("click",async()=>{
    if(c.event_type==="tournament"){
      const box=$("tournament-finish-options");
      if(box.hidden){
        const stages=competitionStages(c.note);
        const choices=[["champion","Şampiyon"],["final","Final"],["runner_up","İkinci"],["finalist","Finalist"],["semi_final","Yarı finalist"],["quarter_final","Çeyrek finalist"],["round16","Son 16"],["group_stage","Grup aşaması"],["participated","Katılım tamamlandı"],...stages.map((v,i)=>["stage_"+i,v])];
        box.hidden=false;
        box.innerHTML='<form id="tournament-result-form" class="tournament-result-form"><label>Turnuva derecesi<select id="tournament-result-choice">'+choices.map(([v,l])=>'<option value="'+escapeHtml(v)+'">'+escapeHtml(l)+'</option>').join("")+'</select></label><div class="row-between"><button type="button" class="action-btn" id="cancel-tournament-result">Vazgeç</button><button class="action-btn green">Turnuvayı tamamla</button></div></form>';
        $("cancel-tournament-result").addEventListener("click",()=>{box.hidden=true;box.innerHTML=""});
        $("tournament-result-form").addEventListener("submit",async e=>{
          e.preventDefault();const choice=$("tournament-result-choice").value,label=choices.find(x=>x[0]===choice)?.[1]||"Katılım tamamlandı";
          const note=withTournamentResult(c.note,{code:choice,label});
          const {error}=await db.from("team_competitions").update({status:"completed",ended_at:new Date().toISOString(),mvp_player_id:computedMvp?.id||null,note}).eq("id",competitionId);
          if(error){toast(error.message);return}toast("Turnuva sonucu kaydedildi.");await renderCompetition(competitionId)
        });
        return;
      }
      return;
    }
    if(!confirm("Organizasyon tamamlandı olarak işaretlensin mi? Skor veya rating girilmesi zorunlu değil."))return;
    const {error}=await db.from("team_competitions").update({status:"completed",ended_at:new Date().toISOString(),mvp_player_id:computedMvp?.id||null}).eq("id",competitionId);
    if(error){toast(error.message);return}toast("Organizasyon tamamlandı olarak işaretlendi.");await renderCompetition(competitionId)
  });
  if(manager&&$("reopen-current-competition"))$("reopen-current-competition").addEventListener("click",async()=>{if(!confirm("Organizasyon yeniden açılsın mı?"))return;const {error}=await db.from("team_competitions").update({status:"active",ended_at:null,mvp_player_id:null}).eq("id",competitionId);if(error){toast(error.message);return}toast("Organizasyon yeniden açıldı.");await renderCompetition(competitionId)});
  if(manager){$("delete-current-competition").addEventListener("click",async()=>{if(!confirm("Bu organizasyon ve içindeki tüm maçlar, kadrolar ve istatistikler silinsin mi?"))return;const {error}=await db.from("team_competitions").delete().eq("id",competitionId);if(error){toast(error.message);return}toast("Organizasyon silindi.");await renderMatches()});}
  panel.querySelectorAll("[data-match-poster]").forEach(b=>b.addEventListener("click",async()=>{const m=matches.find(x=>String(x.id)===String(b.dataset.matchPoster));if(!m){toast("Maç bulunamadı.");return}try{const matchStats=allMatchStats.filter(st=>String(st.match_id)===String(m.id));const blob=await createResultPosterPng(m,roster,matchStats);await sharePng(blob,`fc27-${String(m.opponent||"mac").replace(/[^a-z0-9]+/gi,"-")}-sonuc.png`,(m.opponent||"Maç")+" maç sonucu")}catch(err){toast(err.message)}}));
  panel.querySelectorAll("[data-report-match]").forEach(b=>b.addEventListener("click",async()=>{const card=b.closest(".match-card"),statsPanel=$("match-stats-panel");if(statsPanel.parentElement===card&&statsPanel.dataset.matchId===b.dataset.reportMatch){panel.querySelector(".competition-detail").append(statsPanel);statsPanel.innerHTML="";statsPanel.dataset.matchId="";b.textContent="Kadroyu Gör";return}panel.querySelectorAll("[data-report-match]").forEach(x=>x.textContent="Kadroyu Gör");card.append(statsPanel);statsPanel.dataset.matchId=b.dataset.reportMatch;b.textContent="Kadroyu Gizle";await renderMatchStats(b.dataset.reportMatch)}));
  if(manager){panel.querySelectorAll("[data-score-form]").forEach(form=>form.addEventListener("submit",async e=>{e.preventDefault();const [gf,ga]=Array.from(form.querySelectorAll("input"),i=>i.value);if((gf==="")!==(ga==="")){toast("Skoru gireceksen iki gol alanını da doldur.");return}const {error}=await db.from("matches").update({goals_for:gf===""?null:Number(gf),goals_against:ga===""?null:Number(ga)}).eq("id",form.dataset.matchId);if(error){toast(error.message);return}toast("Maç skoru kaydedildi.");await renderCompetition(competitionId)}));panel.querySelectorAll("[data-delete-child-match]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Bu maçı, kadrosunu ve istatistiklerini silmek istiyor musun?"))return;const {error}=await db.from("matches").delete().eq("id",b.dataset.deleteChildMatch);if(error){toast(error.message);return}toast("Maç silindi.");await renderCompetition(competitionId)}))}
}
async function renderMatchStats(matchId){
  const panel=$("match-stats-panel");panel.innerHTML='<div class="panel"><div class="empty">İstatistikler yükleniyor…</div></div>';
  const manager=["captain","assistant"].includes(currentProfile.role),[matchRes,rosterRes,statsRes]=await Promise.all([db.from("matches").select("id,opponent,match_type,match_date,competition,goals_for,goals_against,formation,lineup,source,tracker_team_id,raw_payload").eq("id",matchId).single(),db.from("profiles").select("id,display_name,username,position,first_position,second_position,third_position,shirt_number").eq("status","approved"),db.from("player_stats").select("player_id,goals,assists,rating,played").eq("match_id",matchId)]);
  const error=matchRes.error||rosterRes.error||statsRes.error;if(error){panel.innerHTML=`<div class="panel"><div class="empty">${escapeHtml(error.message)}</div></div>`;return}
  const roster=sortPlayersByPosition(rosterRes.data||[]),match=matchRes.data,stats=Object.fromEntries((statsRes.data||[]).map(s=>[s.player_id,s])),typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"},formation=match.formation||"4-3-3",lineup=match.lineup||[];
  const lineupSlots=Object.fromEntries(lineup.map(x=>[x.slot_id,x.player_id])),selectedPlayers=new Set(Object.values(lineupSlots).filter(Boolean));
  const lineupNames=Object.entries(lineupSlots).map(([slot,id])=>({slot,player:rosterRes.data.find(p=>p.id===id)})).filter(x=>x.player);
  let teamMatchStats=null;
  if(match.source==="tracker"&&match.tracker_team_id&&match.raw_payload){
    const {data:trackerTeam,error:trackerTeamError}=await db.from("tracker_teams").select("club_id").eq("id",match.tracker_team_id).maybeSingle();
    if(trackerTeamError)throw trackerTeamError;
    const clubId=trackerTeam?.club_id?String(trackerTeam.club_id):"";
    const rawPlayers=clubId?(match.raw_payload.players?.[clubId]||{}):{};
    const eventTotals={};
    Object.values(rawPlayers).forEach(player=>{
      for(let i=0;i<4;i++)String(player?.["match_event_aggregate_"+i]||"").split(",").forEach(pair=>{
        const m=pair.trim().match(/^(\d+):(\d+)$/);if(m)eventTotals[Number(m[1])]=(eventTotals[Number(m[1])]||0)+Number(m[2]);
      });
    });
    const val=id=>eventTotals[id]||0,passes=val(215),failed=val(216),shots=val(217)+val(218),onTarget=val(217);
    teamMatchStats={players:Object.keys(rawPlayers).length,passes,failed,passAccuracy:passes+failed?passes/(passes+failed)*100:null,
      shots,onTarget,shotAccuracy:shots?onTarget/shots*100:null,tackles:val(0),interceptions:val(6),
      cleanTackles:val(164),possessionWon:val(108)+val(109)+val(110),possessionLost:val(105)+val(106)+val(107)};
  }
  panel.innerHTML=`<div class="panel match-stats-panel"><div class="match-report-header"><div><p class="eyebrow">${typeNames[match.match_type]||"MAÇ"} RAPORU · ${displayDateTime(match.match_date)}</p><h3>${escapeHtml(match.opponent)}</h3><p class="muted">${escapeHtml(match.competition||"Kadro, sonuç ve oyuncu performansı")}</p></div><div class="match-score large">${match.goals_for===null||match.goals_against===null?"VS":`${match.goals_for} – ${match.goals_against}`}</div></div>${manager?`<div class="match-lineup-tools"><label>Formasyon<select id="match-formation">${Object.keys(FORMATIONS).map(f=>`<option value="${f}" ${f===formation?"selected":""}>${f}</option>`).join("")}</select></label><button id="save-match-lineup" class="action-btn green">Maç kadrosunu kaydet</button><button id="download-match-lineup" class="action-btn">Görsel indir</button><button id="share-match-lineup" class="action-btn">Paylaş</button><button id="match-poster" class="action-btn green">Skor afişi</button></div>`:`<div class="match-lineup-tools"><span class="formation-pill">${formation}</span><button id="download-match-lineup" class="action-btn">Görsel indir</button><button id="share-match-lineup" class="action-btn">Paylaş</button><button id="match-poster" class="action-btn green">Skor afişi</button></div>`}<div class="pitch-shell"><div id="match-formation-pitch" class="fm-pitch"></div></div><div class="lineup-summary">${lineupNames.length?lineupNames.map(x=>`<span><b>${escapeHtml(x.slot.split("-")[0])}</b><strong>${escapeHtml(x.player.display_name||x.player.username)}</strong>${x.player.username?`<small>@${escapeHtml(x.player.username)}</small>`:""}</span>`).join(""):'<span class="muted">Bu maç için henüz kadro kaydedilmedi.</span>'}</div>${teamMatchStats?`<section class="profile-section"><div class="row-between"><h3>Takım maç istatistikleri</h3><span class="muted small">${teamMatchStats.players} oyuncu</span></div><div class="profile-metrics profile-advanced-metrics"><div class="profile-metric"><span>PAS İSABETİ</span><strong>${teamMatchStats.passAccuracy===null?"—":teamMatchStats.passAccuracy.toFixed(1)+"%"}</strong></div><div class="profile-metric"><span>TAMAMLANAN PAS</span><strong>${teamMatchStats.passes}</strong></div><div class="profile-metric"><span>ŞUT</span><strong>${teamMatchStats.shots}</strong></div><div class="profile-metric"><span>ŞUT İSABETİ</span><strong>${teamMatchStats.shotAccuracy===null?"—":teamMatchStats.shotAccuracy.toFixed(1)+"%"}</strong></div><div class="profile-metric"><span>İSABETLİ ŞUT</span><strong>${teamMatchStats.onTarget}</strong></div><div class="profile-metric"><span>KAZANILAN MÜDAHALE</span><strong>${teamMatchStats.tackles}</strong></div><div class="profile-metric"><span>TOP KAPMA</span><strong>${teamMatchStats.interceptions}</strong></div><div class="profile-metric"><span>TEMİZ MÜDAHALE</span><strong>${teamMatchStats.cleanTackles}</strong></div><div class="profile-metric"><span>TOP KAZANMA</span><strong>${teamMatchStats.possessionWon}</strong></div><div class="profile-metric"><span>TOP KAYBI</span><strong>${teamMatchStats.possessionLost}</strong></div></div><p class="muted small">EA verisinden çözümlenen maç olaylarıdır. Topla oynama yüzdesi EA tarafından bu uç noktada sağlanmıyor.</p></section>`:""}<div class="row-between match-stats-heading"><h3>Oyuncu performansı</h3><span class="muted small">Sadece kadrodaki oyuncular · Rating 0–10</span></div><div class="table-wrap"><table><thead><tr><th>OYUNCU</th><th>GOL</th><th>ASİST</th><th>RATING</th></tr></thead><tbody>${roster.filter(p=>selectedPlayers.has(p.id)).map(p=>{const st=stats[p.id];return `<tr data-stat-player="${p.id}"><td><strong>${escapeHtml(p.display_name||p.username||"Oyuncu")}</strong>${p.username?`<small class="match-player-username">@${escapeHtml(p.username)}</small>`:""}</td><td>${manager?`<input data-stat-field="goals" type="number" min="0" value="${st?.goals??0}"/>`:st?.goals??0}</td><td>${manager?`<input data-stat-field="assists" type="number" min="0" value="${st?.assists??0}"/>`:st?.assists??0}</td><td>${manager?`<input data-stat-field="rating" type="number" min="0" max="10" step="0.1" value="${st?.rating??""}" placeholder="—"/>`:st?.rating??"—"}</td></tr>`}).join("")||`<tr><td colspan="4" class="muted">Önce maç kadrosunu seçip kaydedin; seçilen oyuncular burada listelenir.</td></tr>`}</tbody></table></div>${manager&&selectedPlayers.size?`<div class="stats-save-bar"><button id="save-all-stats" class="action-btn green">Tüm istatistikleri kaydet</button></div>`:""}</div>`;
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
async function fetchOverallPlayerStats(){
  const rows=[];for(let from=0;;from+=1000){const {data,error}=await db.from("player_stats").select("player_id,match_id,goals,assists,rating,played").range(from,from+999);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<1000)break}
  const totals=new Map();for(const row of rows){if(row.played===false)continue;const t=totals.get(row.player_id)||{goals:0,assists:0,matches:new Set(),ratings:[]};t.goals+=Number(row.goals)||0;t.assists+=Number(row.assists)||0;if(row.match_id!==null)t.matches.add(row.match_id);if(row.rating!==null&&row.rating!==undefined&&Number.isFinite(Number(row.rating)))t.ratings.push(Number(row.rating));totals.set(row.player_id,t)}
  const averages={};for(const [id,t] of totals)if(t.ratings.length)averages[id]=t.ratings.reduce((a,b)=>a+b,0)/t.ratings.length;
  return {rows,totals,averages};
}
async function renderStats(){
 const content=$("page-content");let playersRes,overall;
 try{[playersRes,overall]=await Promise.all([db.from("profiles").select("id,display_name,username,position,first_position,second_position,third_position").eq("status","approved"),fetchOverallPlayerStats()])}catch(error){content.innerHTML='<div class="empty">'+escapeHtml(error.message)+'</div>';return}
 if(playersRes.error){content.innerHTML='<div class="empty">'+escapeHtml(playersRes.error.message)+'</div>';return}
 const ids=[...new Set(overall.rows.map(r=>r.match_id).filter(Boolean))];let matches=[],competitions=[];
 if(ids.length){const mr=await db.from("matches").select("id,competition_id,match_type,competition").in("id",ids);if(mr.error){content.innerHTML='<div class="empty">'+escapeHtml(mr.error.message)+'</div>';return}matches=mr.data||[]}
 const cr=await db.from("team_competitions").select("id,event_type,title");if(cr.error){content.innerHTML='<div class="empty">'+escapeHtml(cr.error.message)+'</div>';return}competitions=cr.data||[];
 const mm=new Map(matches.map(m=>[String(m.id),m])),cm=new Map(competitions.map(c=>[String(c.id),c]));
 const players=playersRes.data||[],labels=[["all","Genel"],["next","NEX Süper Lig"],["eml","EML Lig"],["tournament","Turnuvalar"],["training","Antrenmanlar"]];
 let active="all",sortKey="rating",sortDir=-1;
 const columns=[{key:"name",label:"OYUNCU",value:r=>r.p.display_name||r.p.username||"Oyuncu",numeric:false},{key:"position",label:"MEVKİ",value:r=>r.position,numeric:false},{key:"matches",label:"MAÇ",value:r=>r.t.matches.size,numeric:true},{key:"goals",label:"GOL",value:r=>r.t.goals,numeric:true},{key:"assists",label:"ASİST",value:r=>r.t.assists,numeric:true},{key:"rating",label:"ORT. RATING",value:r=>r.rating,numeric:true}];
 const bodyHtml=()=>{const filtered=active==="all"?overall.rows:overall.rows.filter(r=>{const m=mm.get(String(r.match_id));return m&&matchCategory(m,cm.get(String(m.competition_id)))===active});
  const totals=new Map();filtered.filter(r=>r.played!==false).forEach(row=>{const t=totals.get(row.player_id)||{goals:0,assists:0,matches:new Set(),ratings:[]};t.goals+=Number(row.goals)||0;t.assists+=Number(row.assists)||0;if(row.match_id!==null)t.matches.add(String(row.match_id));if(row.rating!==null&&Number.isFinite(Number(row.rating)))t.ratings.push(Number(row.rating));totals.set(row.player_id,t)});
  const rows=players.map(p=>{const t=totals.get(p.id)||{goals:0,assists:0,matches:new Set(),ratings:[]},rating=t.ratings.length?t.ratings.reduce((a,b)=>a+b,0)/t.ratings.length:null,tone=rating===null?"rating-none":rating>=8?"rating-gold":rating>=7?"rating-silver":"rating-bronze",position=p.first_position||p.position||p.second_position||p.third_position||"—";return {p,t,rating,tone,position}});
  const sorted=rows.sort((a,b)=>{const col=columns.find(c=>c.key===sortKey),av=col.value(a),bv=col.value(b);if(av===null||av===undefined)return 1;if(bv===null||bv===undefined)return -1;return (typeof av==="number"&&typeof bv==="number"?(av-bv):String(av).localeCompare(String(bv),"tr",{sensitivity:"base"}))*sortDir});
  const groups=["Kaleci","Defans","Orta saha","Forvet"];
  const body=content.querySelector("#stats-sort-body");if(body){const html=groups.map(group=>{const members=sorted.filter(r=>(POSITION_GROUPS[r.position]||"Mevki belirtilmemiş")===group);if(!members.length)return "";return '<tr class="stats-position-group"><td colspan="6"><strong>'+group+'</strong><span class="muted small"> '+members.length+' oyuncu</span></td></tr>'+members.map(({p,t,rating,tone})=>'<tr><td><button type="button" class="stats-player-link" data-player-profile="'+p.id+'"><strong>'+escapeHtml(p.display_name||p.username||"Oyuncu")+'</strong><small class="stats-username">'+(p.username?"@"+escapeHtml(p.username):"")+'</small></button></td><td>'+escapeHtml(group)+'</td><td>'+t.matches.size+'</td><td>'+t.goals+'</td><td>'+t.assists+'</td><td><span class="overall-rating '+tone+'">'+(rating===null?"—":rating.toFixed(1))+'</span></td></tr>').join("")}).join("");body.innerHTML=html||'<tr><td colspan="6" class="empty">Oyuncu bulunamadı.</td></tr>'}
  content.querySelectorAll("[data-stats-sort]").forEach(th=>{th.classList.toggle("sort-active",th.dataset.statsSort===sortKey);const arrow=th.querySelector(".sort-arrow");if(arrow)arrow.textContent=th.dataset.statsSort===sortKey?(sortDir===1?"↑":"↓"):"↕"});
 };
 content.innerHTML='<div class="panel stats-panel"><div class="row-between"><div><p class="eyebrow">SEZON PERFORMANSI</p><h3>Oyuncu istatistikleri</h3></div><button type="button" class="whatsapp-share-btn" id="stats-whatsapp-share">WhatsApp ile paylaş</button></div><div class="profile-category-tabs stats-category-tabs">'+labels.map(([key,label])=>'<button type="button" class="profile-category-tab '+(active===key?"active":"")+'" data-stats-category="'+key+'">'+label+'</button>').join("")+'</div><div class="table-wrap"><table class="stats-table"><thead><tr>'+columns.map(c=>'<th><button type="button" class="stats-sort-btn" data-stats-sort="'+c.key+'">'+c.label+'<span class="sort-arrow">↕</span></button></th>').join("")+'</tr></thead><tbody id="stats-sort-body"></tbody></table></div><p class="muted small stats-footnote">NEX Süper Lig, EML Lig, turnuva ve antrenman verileri ayrı ayrı görüntülenir. Genel sekmesi tüm kategorileri kapsar.</p></div>';
 content.querySelectorAll("[data-stats-sort]").forEach(th=>th.addEventListener("click",()=>{if(sortKey===th.dataset.statsSort)sortDir*=-1;else{sortKey=th.dataset.statsSort;sortDir=columns.find(c=>c.key===sortKey).numeric?-1:1}bodyHtml()}));
 content.querySelectorAll("[data-stats-category]").forEach(b=>b.addEventListener("click",()=>{active=b.dataset.statsCategory;content.querySelectorAll("[data-stats-category]").forEach(x=>x.classList.toggle("active",x.dataset.statsCategory===active));bodyHtml()}));
 content.querySelector("#stats-whatsapp-share").addEventListener("click",()=>{
 const filtered=active==="all"?overall.rows:overall.rows.filter(r=>{const m=mm.get(String(r.match_id));return m&&matchCategory(m,cm.get(String(m.competition_id)))===active});
 const lines=["VENOM FC · OYUNCU İSTATİSTİKLERİ","Kategori: "+(labels.find(x=>x[0]===active)?.[1]||"Genel")];
 players.map(p=>{const rr=filtered.filter(r=>r.player_id===p.id&&r.played!==false),ratings=rr.filter(r=>r.rating!==null&&Number.isFinite(Number(r.rating))).map(r=>Number(r.rating)),rating=ratings.length?ratings.reduce((x,y)=>x+y,0)/ratings.length:null;return {n:p.display_name||p.username||"Oyuncu",m:new Set(rr.map(r=>String(r.match_id)).filter(Boolean)).size,g:rr.reduce((n,r)=>n+(Number(r.goals)||0),0),a:rr.reduce((n,r)=>n+(Number(r.assists)||0),0),rating}}).filter(x=>x.m).slice(0,15).forEach(x=>lines.push(x.n+" · "+x.m+" maç · "+x.g+" gol · "+x.a+" asist · "+(x.rating===null?"—":x.rating.toFixed(2))));
 shareWhatsAppText(lines.join(String.fromCharCode(10)));
 });
 content.addEventListener("click",e=>{const b=e.target.closest("[data-player-profile]");if(b)openPlayerProfile(b.dataset.playerProfile)});
 bodyHtml();
}
function normalizeUsername(value){return value.toLocaleLowerCase("tr-TR").replace(/[ıİ]/g,"i").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9_]/g,"")}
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


function normalizeTrackerPosition(raw){
  const key=String(raw||"").trim().toUpperCase().replace(/[^A-Z]/g,"");
  const aliases={GOALKEEPER:"GK",KEEPER:"GK",GK:"GK",CENTREBACK:"CB",CENTERBACK:"CB",CB:"CB",LCB:"CB",RCB:"CB",LEFTBACK:"LB",LB:"LB",LWB:"LB",RIGHTBACK:"RB",RB:"RB",RWB:"RB",DEFENSIVEMIDFIELDER:"CDM",DM:"CDM",CDM:"CDM",CENTRALMIDFIELDER:"CM",CM:"CM",LCM:"CM",RCM:"CM",ATTACKINGMIDFIELDER:"CAM",AM:"CAM",CAM:"CAM",LEFTMIDFIELDER:"LM",LM:"LM",RIGHTMIDFIELDER:"RM",RM:"RM",LEFTWINGER:"LW",LW:"LW",RIGHTWINGER:"RW",RW:"RW",STRIKER:"ST",CENTREFORWARD:"ST",CENTERFORWARD:"ST",CF:"ST",ST:"ST"};
  return aliases[key]||"";
}
function buildTrackerSuggestedLineup(match,formation,roster){
  const slots=[],counts={};
  (FORMATIONS[formation]||FORMATIONS["4-3-3"]).forEach(row=>row.forEach(position=>{
    counts[position]=(counts[position]||0)+1;
    slots.push({slot_id:`${position}-${counts[position]}`,position,player_id:null});
  }));
  const rosterById=new Map(roster.map(p=>[p.id,p]));
  const priority={
    GK:["GK"],CB:["CB","LB","RB"],LB:["LB","CB"],RB:["RB","CB"],
    CDM:["CDM","CM","CAM"],CM:["CM","CDM","CAM","LM","RM"],CAM:["CAM","CM","ST"],
    LM:["LM","CM","LW"],RM:["RM","CM","RW"],LW:["LW","LM","ST"],RW:["RW","RM","ST"],ST:["ST","CAM","LW","RW"]
  };
  const ordered=(match.players||[]).filter(p=>p.mappedPlayerId&&rosterById.has(p.mappedPlayerId))
    .slice().sort((a,b)=>(Number(b.playedSeconds)||0)-(Number(a.playedSeconds)||0));
  let placed=0,unknown=0;
  const usedPlayerIds=new Set();
  for(const trackerPlayer of ordered){
    if(usedPlayerIds.has(trackerPlayer.mappedPlayerId))continue;
    usedPlayerIds.add(trackerPlayer.mappedPlayerId);
    const player=rosterById.get(trackerPlayer.mappedPlayerId);
    const trackerPos=normalizeTrackerPosition(trackerPlayer.position);
    const preferred=[player.first_position,player.second_position,player.third_position,player.position].filter(Boolean);
    const candidates=trackerPos?(priority[trackerPos]||[trackerPos]):preferred;
    if(!trackerPos)unknown++;
    let slot=slots.find(x=>!x.player_id&&candidates.includes(x.position));
    if(!slot&&trackerPos){
      const group=POSITION_GROUPS[trackerPos];
      slot=slots.find(x=>!x.player_id&&POSITION_GROUPS[x.position]===group);
    }
    if(slot){slot.player_id=player.id;placed++;}
  }
  match.autoPositioned=placed;
  match.positionUnknown=unknown;
  match.positionUnmatched=ordered.length-placed;
  return slots;
}

const TRACKER_FORMATION_PREF_KEY="fc27-tracker-default-formation";
function getTrackerDefaultFormation(){
  try{const value=localStorage.getItem(TRACKER_FORMATION_PREF_KEY);return Object.prototype.hasOwnProperty.call(FORMATIONS,value)?value:"4-3-3"}catch{return "4-3-3"}
}
function setTrackerDefaultFormation(value){
  if(!Object.prototype.hasOwnProperty.call(FORMATIONS,value))return false;
  try{localStorage.setItem(TRACKER_FORMATION_PREF_KEY,value);return true}catch{return false}
}

async function renderTrackerSettings(){
  const content=$("page-content");
  if(!["captain","assistant"].includes(currentProfile?.role)){content.innerHTML='<div class="panel"><div class="empty">Bu alan yalnızca takım yöneticilerine açıktır.</div></div>';return}
  const [{data,error},{data:competitions, error:competitionsError}]=await Promise.all([
    db.from("tracker_teams").select("id,team_name,club_id,platform,division,tracker_url,is_active,created_at").order("created_at",{ascending:false}),
    db.from("team_competitions").select("id,event_type,title,starts_at,status").order("starts_at",{ascending:false})
  ]);
  if(error||competitionsError){content.innerHTML=`<div class="panel"><div class="empty">${escapeHtml((error||competitionsError).message)}<br>Supabase'te tracker_migration.sql dosyasını çalıştırdığını kontrol et.</div></div>`;return}
  let teams=data||[];
  if(!teams.length){
    const {data:created,error:createError}=await db.from("tracker_teams").insert({team_name:"SUVARILER",club_id:"178739",platform:"common-gen5",division:7,tracker_url:"https://proclubstracker.com/club/178739?platform=common-gen5&div=7",is_active:true,created_by:currentUser.id}).select().single();
    if(createError){content.innerHTML=`<div class="panel"><div class="empty">${escapeHtml(createError.message)}</div></div>`;return}
    teams=[created];
  }
  const active=teams.find(t=>t.is_active);
  const competitionList=(competitions||[]).filter(c=>(c.status||"active")==="active").slice().sort((a,b)=>{const ta=a.starts_at?new Date(a.starts_at).getTime():Infinity,tb=b.starts_at?new Date(b.starts_at).getTime():Infinity;return ta-tb||String(a.title||"").localeCompare(String(b.title||""),"tr")});
  const typeNames={league:"Lig",tournament:"Turnuva",training:"Antrenman"};
  const competitionOptions=selected=>'<option value="">Organizasyon seç</option>'+competitionList.map(c=>`<option value="${c.id}" ${String(c.id)===String(selected||"")?"selected":""}>${c.starts_at?new Date(c.starts_at).toLocaleDateString("tr-TR",{day:"2-digit",month:"2-digit",year:"numeric"})+" · ":""}${escapeHtml(typeNames[c.event_type]||"Organizasyon")} · ${escapeHtml(c.title)}</option>`).join("");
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
      <div class="row-between" style="gap:10px;margin:12px 0"><label style="flex:1">Varsayılan Tracker formasyonu<select id="tracker-default-formation">${Object.keys(FORMATIONS).map(f=>`<option value="${f}" ${f===getTrackerDefaultFormation()?"selected":""}>${f}</option>`).join("")}</select></label><button class="action-btn green" id="tracker-save-default-formation" type="button">Varsayılanı kaydet</button></div>
      <p class="muted small">Kaydettiğin formasyon bundan sonraki Tracker maçlarında otomatik seçilir. Bu cihaz ve tarayıcıda saklanır.</p>
      <p class="muted small">Önce bir lig / turnuva / antrenman seç. Yeni aktaracağın maçlar bu organizasyona bağlanacak. Oyuncu eşleştirmeleri ve performansları korunur.</p><div id="tracker-match-preview"><div class="empty">Maçları görmek için “Maçları Getir” düğmesine bas.</div></div>
    </div>
    <div class="panel"><h3>Daha önce aktarılan Tracker maçları</h3><p class="muted small">Organizasyona bağlı olmayan maçları buradan seçtiğin organizasyona taşıyabilirsin.</p><label>Hedef organizasyon<select id="tracker-move-competition">${competitionOptions("")}</select></label><div id="tracker-existing-matches"><div class="empty">Kayıtlı Tracker maçları yükleniyor…</div></div></div>
    </div>`;
  let fetchedMatches=[];
  const defaultFormationSelect=$("tracker-default-formation");
  $("tracker-save-default-formation")?.addEventListener("click",()=>{
    if(!setTrackerDefaultFormation(defaultFormationSelect?.value||"4-3-3")){toast("Varsayılan formasyon kaydedilemedi.");return}
    toast("Varsayılan Tracker formasyonu kaydedildi.");
  });
  const preview=$("tracker-match-preview");
  const playerOptions=(selected)=>'<option value="">Eşleştirme yok / takım dışı</option>'+roster.map(p=>`<option value="${p.id}" ${p.id===selected?"selected":""}>${escapeHtml(p.display_name||p.username||"Oyuncu")}${p.username?" (@"+escapeHtml(p.username)+")":""}</option>`).join("");
  const drawPreview=()=>{
    if(!fetchedMatches.length){preview.innerHTML='<div class="empty">Tracker şu anda maç kaydı döndürmedi.</div>';return}
    preview.innerHTML=`<div class="row-between"><span class="muted small">${fetchedMatches.length} maç bulundu</span><span class="muted small">Yeşil otomatik eşleşmeler kayıtlı adla bulundu</span></div><div class="match-card-list">${fetchedMatches.map((m,i)=>`<article class="match-card">
      <div class="match-card-top"><span class="event-type">${escapeHtml(m.sourceLabel)}</span><span class="match-date-label">${displayDateTime(m.matchDate)}</span></div>
      <div class="match-card-main"><div><h4>${escapeHtml(m.opponent)}</h4><p>${m.players.length} oyuncu verisi · ${m.playerGoals} gol · ${m.playerAssists} asist</p></div><div class="match-score">${m.goalsFor} – ${m.goalsAgainst}</div></div>
      <details class="tracker-lineup-details tracker-player-details"><summary><span class="tracker-lineup-title">Tracker Oyuncuları</span><span class="tracker-lineup-hint">${m.players.length} oyuncu · İstatistik ve eşleştirmeleri aç</span><span class="tracker-lineup-chevron">⌄</span></summary><div class="tracker-lineup-content"><div class="table-wrap"><table><thead><tr><th>TRACKER OYUNCUSU</th><th>MEVKİ</th><th>GOL</th><th>ASİST</th><th>RATING</th><th>TAKIM OYUNCUSU</th></tr></thead><tbody>${m.players.map((p,j)=>`<tr><td>${escapeHtml(p.name)}</td><td>${escapeHtml(normalizeTrackerPosition(p.position)||p.position||"—")}</td><td>${p.goals}</td><td>${p.assists}</td><td>${p.rating===null?"—":p.rating}</td><td><select data-map-match="${i}" data-map-player="${j}" aria-label="Eşleştir ${escapeHtml(p.name)}">${playerOptions(p.mappedPlayerId)}</select></td></tr>`).join("")||'<tr><td colspan="6">Oyuncu verisi yok</td></tr>'}</tbody></table></div></div></details>
      <details class="tracker-lineup-details"><summary><span class="tracker-lineup-title">Kadrolar</span><span class="tracker-lineup-hint">Kadro işlemlerini açmak için dokun</span><span class="tracker-lineup-chevron">⌄</span></summary><div class="tracker-lineup-content"><div class="row-between"><h4>Maç kadrosu</h4><label>Formasyon<select data-lineup-formation="${i}">${Object.keys(FORMATIONS).map(f=>`<option value="${f}" ${f===(m.selectedFormation||getTrackerDefaultFormation())?"selected":""}>${f}</option>`).join("")}</select></label></div><div class="pitch-shell"><div id="tracker-lineup-${i}" class="fm-pitch"></div></div><p class="muted small" id="tracker-position-status-${i}"></p><p class="muted small">Tracker mevki önerisini otomatik yerleştirdik. Sahadaki oyunculara dokunarak değiştirebilirsin.</p></div></details><div class="row-between" style="margin-top:12px"><button class="action-btn green" data-import-tracker-match="${i}" ${m.alreadyImported?"disabled":""}>${m.alreadyImported?"Zaten aktarıldı":"Kadro ile onayla ve aktar"}</button></div>
      <p class="muted small">Eşleştirilmeyen oyuncuların istatistikleri aktarılmaz. Maçın kendisi yine kaydedilir.</p>
    </article>`).join("")}</div>`;
    const updateTrackerLineup=(m,i)=>{
      m.selectedLineup=buildTrackerSuggestedLineup(m,m.selectedFormation,roster);
      const matchRosterIds=new Set((m.players||[]).filter(p=>p.mappedPlayerId).map(p=>p.mappedPlayerId));
      drawMatchFormation("tracker-lineup-"+i,m.selectedFormation,roster,m.selectedLineup,true,null,matchRosterIds);
      const status=$("tracker-position-status-"+i);
      if(status)status.textContent=`Otomatik yerleşen: ${m.autoPositioned} · Mevkisi tanınmayan: ${m.positionUnknown} · Yerleşemeyen: ${m.positionUnmatched}`;
      const pitch=$("tracker-lineup-"+i);
      pitch?.addEventListener("click",()=>{m.lineupTouched=true;},{once:true});
    };
    preview.querySelectorAll("[data-map-player]").forEach(sel=>sel.addEventListener("change",()=>{
      const m=fetchedMatches[Number(sel.dataset.mapMatch)],p=m.players[Number(sel.dataset.mapPlayer)];
      p.mappedPlayerId=sel.value||"";
      if(!m.lineupTouched)updateTrackerLineup(m,Number(sel.dataset.mapMatch));
    }));
    fetchedMatches.forEach((m,i)=>{
      m.selectedFormation=m.selectedFormation||getTrackerDefaultFormation();
      updateTrackerLineup(m,i);
      preview.querySelector(`[data-lineup-formation="${i}"]`).addEventListener("change",e=>{
        m.selectedFormation=e.target.value;m.lineupTouched=false;updateTrackerLineup(m,i);
      });
    });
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
      const trackerMatchFields={
        competition_id:Number(targetCompetition.id),opponent:m.opponent,match_type:type,match_date:m.matchDate,competition:targetCompetition.title,
        home_away:null,goals_for:m.goalsFor,goals_against:m.goalsAgainst,formation:m.selectedFormation,lineup:m.selectedLineup,
        created_by:currentUser.id,source:"tracker",tracker_team_id:active.id,tracker_match_id:m.matchId,
        review_status:"approved",reviewed_by:currentUser.id,reviewed_at:new Date().toISOString(),
        raw_payload:m.raw,imported_at:new Date().toISOString()
      };
      let match=null,insertError=null,reusedFixture=false,fixtureSnapshot=null;
      const trackerTime=new Date(m.matchDate).getTime();
      if(Number.isFinite(trackerTime)){
        const from=new Date(trackerTime-15*60*1000).toISOString(),to=new Date(trackerTime+15*60*1000).toISOString();
        const {data:candidates,error:candidateError}=await db.from("matches").select("*")
          .eq("competition_id",Number(targetCompetition.id)).eq("source","manual")
          .is("goals_for",null).is("goals_against",null).gte("match_date",from).lte("match_date",to);
        if(candidateError)throw candidateError;
        if((candidates||[]).length>1){
          btn.disabled=false;btn.textContent="Aktar";toast("Bu saat aralığında birden fazla fikstür var. Yanlış maça bağlamamak için aktarım durduruldu.");return;
        }
        if((candidates||[]).length===1){
          fixtureSnapshot=candidates[0];reusedFixture=true;
          const fixtureUpdate={...trackerMatchFields,
            opponent:fixtureSnapshot.opponent||m.opponent,
            match_date:fixtureSnapshot.match_date||m.matchDate,
            location:fixtureSnapshot.location||null,
            home_away:fixtureSnapshot.home_away||null,
            created_by:fixtureSnapshot.created_by||currentUser.id
          };
          const result=await db.from("matches").update(fixtureUpdate).eq("id",fixtureSnapshot.id).select("id").single();
          match=result.data;insertError=result.error;
        }
      }
      if(!reusedFixture){
        const result=await db.from("matches").insert(trackerMatchFields).select("id").single();
        match=result.data;insertError=result.error;
      }
      if(insertError){btn.disabled=false;btn.textContent="Tekrar dene";toast(insertError.message);return}
      const restoreFixture=async()=>{
        if(!reusedFixture||!fixtureSnapshot)return;
        const fields=["competition_id","opponent","match_type","match_date","competition","location","home_away","goals_for","goals_against","formation","lineup","created_by","source","tracker_team_id","tracker_match_id","review_status","raw_payload","imported_at","reviewed_by","reviewed_at"];
        const restore={};fields.forEach(key=>{restore[key]=fixtureSnapshot[key]});
        await db.from("matches").update(restore).eq("id",fixtureSnapshot.id);
      };
      const mappingRows=m.players.filter(p=>p.mappedPlayerId).map(p=>({tracker_team_id:active.id,tracker_player_id:String(p.id),tracker_player_name:p.name,player_id:p.mappedPlayerId,updated_by:currentUser.id,updated_at:new Date().toISOString()}));
      if(mappingRows.length){
        const {error:mappingError}=await db.from("tracker_player_mappings").upsert(mappingRows,{onConflict:"tracker_team_id,tracker_player_id"});
        if(mappingError){if(reusedFixture)await restoreFixture();else await db.from("matches").delete().eq("id",match.id);btn.disabled=false;btn.textContent="Tekrar dene";toast("Oyuncu eşleştirmeleri kaydedilemedi: "+mappingError.message);return}
        const statsRows=chosen.map(p=>({match_id:match.id,player_id:p.mappedPlayerId,played:true,goals:Number(p.goals||0),assists:Number(p.assists||0),rating:p.rating===null?null:Number(p.rating)}));
        const {error:statsError}=await db.from("player_stats").upsert(statsRows,{onConflict:"match_id,player_id"});
        if(statsError){if(reusedFixture)await restoreFixture();else await db.from("matches").delete().eq("id",match.id);btn.disabled=false;btn.textContent="Tekrar dene";toast("Maç istatistikleri kaydedilemedi: "+statsError.message);return}
      }
      fetchedMatches[i].alreadyImported=true;drawPreview();toast(`Maç ${reusedFixture?"mevcut fikstürle eşleştirildi":"organizasyona eklendi"}. ${chosen.length} oyuncunun istatistikleri aktarıldı.`);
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
      const refreshToken=Date.now();
      const response=await fetch(`/api/tracker-matches?clubId=${encodeURIComponent(active.club_id)}&platform=${encodeURIComponent(active.platform)}&_fresh=${refreshToken}`,{cache:"no-store",headers:{"Cache-Control":"no-cache"}});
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
if(db){
  // Giriş submit işlemi oturumu kendisi yönetir. SIGNED_IN olayından ikinci
  // bir loadUser çağrısı başlatmak mobil tarayıcıda yarış durumuna yol açabiliyor.
  // Sayfa yenilendiğinde mevcut oturumu yalnızca burada geri yükle.
  db.auth.getSession().then(({data,error})=>{if(error){console.error("Oturum kontrolü:",error);return}if(data.session?.user)loadUser(data.session.user).catch(e=>{console.error("Kayıtlı oturum açılamadı:",e);$("auth-message").textContent=e.message})});
}else if(!supabaseSdkReady){
  $("auth-message").textContent="Giriş servisi yüklenemedi. Sayfayı yenileyip tekrar dene.";
}else{
  $("auth-message").textContent="Kurulum için proje klasöründeki README dosyasını takip et.";
}
// Redeploy trigger: 2026-11-29

// Video ratings are scoped to the selected competition, never career totals.
async function fetchOrganizationVideoRatings(competitionId, selectedIds=[]){
  const {data:comp,error:ce}=await db.from("team_competitions").select("id,title,event_type").eq("id",competitionId).single();
  if(ce)throw new Error("Organizasyon bilgisi alınamadı: "+ce.message);
  // The selected organization identifies the league (NEX or EML), not a single match week.
  const isLeague=comp.event_type==="league";
  const leagueKey=isLeague?(/\bNEX\b/i.test(comp.title||"")?"NEX":/\bEML\b/i.test(comp.title||"")?"EML":null):null;
  if(isLeague&&!leagueKey)throw new Error("Seçilen lig organizasyonunun NEX/EML bilgisi belirlenemedi.");
  const {data:allComps,error:compsError}=await db.from("team_competitions").select("id,title,event_type");
  if(compsError)throw new Error("Lig organizasyonları alınamadı: "+compsError.message);
  // League selections aggregate all weeks in the same NEX/EML league.
  // Tournament and training selections use only that exact organization.
  const leagueComps=isLeague
    ?(allComps||[]).filter(c=>c.event_type==="league"&&new RegExp("\\b"+leagueKey+"\\b","i").test(c.title||""))
    :[comp];
  if(!leagueComps.some(c=>String(c.id)===String(competitionId)))leagueComps.push(comp);
  const leagueIds=[...new Set(leagueComps.map(c=>c.id))];
  const matches=[],seen=new Set();
  const addRows=rows=>(rows||[]).forEach(m=>{if(!seen.has(String(m.id))){seen.add(String(m.id));matches.push(m)}});
  const fields="id,competition_id,competition,raw_payload,tracker_team_id,goals_for,goals_against,match_type";
  if(leagueIds.length){
    const {data,error}=await db.from("matches").select(fields).eq("source","tracker").in("competition_id",leagueIds);
    if(error)throw new Error(comp.title+" maçları alınamadı: "+error.message);
    addRows(data);
  }
  // Include old Tracker imports that predate competition_id linking, but only if their saved league title matches.
  const {data:legacy,error:legacyError}=await db.from("matches").select(fields).eq("source","tracker").is("competition_id",null);
  if(legacyError)throw new Error("Eski Tracker maçları alınamadı: "+legacyError.message);
  addRows((legacy||[]).filter(m=>isLeague
    ?new RegExp("\\b"+leagueKey+"\\b","i").test(m.competition||"")
    :String(m.competition||"").trim().toLowerCase()===String(comp.title||"").trim().toLowerCase()));
  const selected=new Set(selectedIds.map(String)),totals=new Map(),ratedMatchPlayers=new Set(),playerMetrics=new Map(),matchRatingRows=new Map(),ids=matches.map(m=>m.id),matchMap=new Map(matches.map(m=>[String(m.id),m]));
  for(let i=0;i<ids.length;i+=100){
    const {data,error}=await db.from("player_stats").select("player_id,match_id,rating,played,goals,assists").in("match_id",ids.slice(i,i+100));
    if(error)throw new Error(comp.title+" maçlarının oyuncu ratingleri alınamadı: "+error.message);
    for(const row of data||[]){if(row.played===false)continue;const id=String(row.player_id),mid=String(row.match_id);
      if(selected.has(id)){const pm=playerMetrics.get(id)||{matches:new Set(),goals:0,assists:0,cleanSheets:0,mvp:0,ratingSum:0,ratingCount:0};pm.matches.add(mid);pm.goals+=Number(row.goals)||0;pm.assists+=Number(row.assists)||0;if(Number(matchMap.get(mid)?.goals_against)===0)pm.cleanSheets++;playerMetrics.set(id,pm);}
      if(row.rating!=null&&String(row.rating).trim()!==""&&Number.isFinite(Number(row.rating))){ratedMatchPlayers.add(mid+"|"+id);const list=matchRatingRows.get(mid)||[];list.push({id,rating:Number(row.rating)});matchRatingRows.set(mid,list);if(selected.has(id)){const t=totals.get(id)||{sum:0,count:0};t.sum+=Number(row.rating);t.count++;totals.set(id,t);const pm=playerMetrics.get(id)||{matches:new Set(),goals:0,assists:0,cleanSheets:0,mvp:0,ratingSum:0,ratingCount:0};pm.ratingSum+=Number(row.rating);pm.ratingCount++;playerMetrics.set(id,pm);}}
    }
  }
  // Use saved EA payloads as a fallback when player_stats has no rating for a player.
  const trackerIds=[...new Set(matches.map(m=>m.tracker_team_id).filter(Boolean).map(String))];
  for(const trackerId of trackerIds){
    const trackerMatches=matches.filter(m=>String(m.tracker_team_id)===trackerId&&m.raw_payload);
    if(!trackerMatches.length)continue;
    const {data:trackerTeam,error:teamError}=await db.from("tracker_teams").select("club_id").eq("id",trackerId).maybeSingle();
    if(teamError)throw new Error("Tracker takım bilgisi alınamadı: "+teamError.message);
    const clubId=String(trackerTeam?.club_id||"");if(!clubId)continue;
    const {data:mappings,error:mappingError}=await db.from("tracker_player_mappings").select("tracker_player_id,player_id").eq("tracker_team_id",trackerId);
    if(mappingError)throw new Error("Tracker oyuncu eşleştirmeleri alınamadı: "+mappingError.message);
    const mapped=new Map((mappings||[]).map(x=>[String(x.tracker_player_id),String(x.player_id)]));
    for(const match of trackerMatches){
      const playerMap=match.raw_payload?.players?.[clubId]||{};
      for(const [trackerPlayerId,p] of Object.entries(playerMap)){
        const playerId=mapped.get(String(trackerPlayerId));
        if(!playerId||!selected.has(playerId)||ratedMatchPlayers.has(String(match.id)+"|"+playerId))continue;
        const rawRating=p?.rating??p?.playerRating??p?.matchRating??p?.ratingValue;
        if(rawRating==null||String(rawRating).trim()===""||!Number.isFinite(Number(rawRating)))continue;
        const t=totals.get(playerId)||{sum:0,count:0};t.sum+=Number(rawRating);t.count++;totals.set(playerId,t);
      }
    }
  }
  const averages={};for(const [id,t] of totals)averages[id]=t.sum/t.count;
  const values=[...selected].map(id=>averages[id]).filter(v=>v!=null&&Number.isFinite(v));
  for(const [mid,list] of matchRatingRows){const best=list.reduce((a,b)=>b.rating>a.rating?b:a);if(selected.has(best.id)){const pm=playerMetrics.get(best.id);if(pm)pm.mvp++;}}
  const results=matches.filter(m=>m.goals_for!=null&&m.goals_against!=null&&m.match_type!=="training");
  const metricRows={};for(const id of selected){const pm=playerMetrics.get(id)||{matches:new Set(),goals:0,assists:0,cleanSheets:0,mvp:0,ratingSum:0,ratingCount:0};metricRows[id]={matches:pm.matches.size,goals:pm.goals,assists:pm.assists,cleanSheets:pm.cleanSheets,mvp:pm.mvp,rating:pm.ratingCount?pm.ratingSum/pm.ratingCount:null};}
  const appearances=[...playerMetrics.values()].flatMap(x=>[...x.matches]),teamMatchIds=[...new Set(appearances)],goalTotal=Object.values(metricRows).reduce((n,x)=>n+x.goals,0),assistTotal=Object.values(metricRows).reduce((n,x)=>n+x.assists,0),mvpTotal=Object.values(metricRows).reduce((n,x)=>n+x.mvp,0),cleanMatchIds=new Set(teamMatchIds.filter(mid=>Number(matchMap.get(mid)?.goals_against)===0)),teamMatchCount=teamMatchIds.length,cleanTotal=cleanMatchIds.size,mvpRate=teamMatchCount?mvpTotal/teamMatchCount*100:0;
  const performanceMetrics={players:metricRows,matches:teamMatchCount,goals:goalTotal,assists:assistTotal,cleanSheets:cleanTotal,attackPerMatch:teamMatchCount?(goalTotal+assistTotal)/teamMatchCount:0,cleanRate:teamMatchCount?cleanTotal/teamMatchCount*100:0,mvpRate};
  const record={w:0,d:0,l:0};
  for(const m of results){const gf=Number(m.goals_for),ga=Number(m.goals_against);if(!Number.isFinite(gf)||!Number.isFinite(ga))continue;if(gf>ga)record.w++;else if(gf<ga)record.l++;else record.d++}
  const goalsFor=results.reduce((n,m)=>n+(Number(m.goals_for)||0),0),goalsAgainst=results.reduce((n,m)=>n+(Number(m.goals_against)||0),0);
  return {averages,teamRating:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,matchCount:matches.length,ratedPlayers:values.length,eventType:comp.event_type,title:comp.title,leagueKey,record,recordMatches:results.length,goalsFor,goalsAgainst,performanceMetrics};
}