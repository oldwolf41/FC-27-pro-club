async function renderDevelopmentCenter(){
 const content=document.getElementById("page-content");
 try{
  const pair=await Promise.all([db.from("profiles").select("id,display_name,username,first_position,second_position,third_position,position").eq("status","approved"),fetchOverallPlayerStats()]);
  if(pair[0].error)throw pair[0].error;
  const players=pair[0].data||[],overall=pair[1],ids=[...new Set(overall.rows.map(r=>r.match_id).filter(Boolean))];
  let matches=[];
  if(ids.length){const mr=await db.from("matches").select("id,opponent,match_date").in("id",ids);if(mr.error)throw mr.error;matches=mr.data||[]}
  const mm=new Map(matches.map(m=>[String(m.id),m]));
  const data=players.map(p=>{
   const history=overall.rows.filter(r=>r.player_id===p.id&&r.played!==false&&r.match_id!==null&&mm.has(String(r.match_id))).map(r=>Object.assign({},r,{match:mm.get(String(r.match_id))})).sort((a,b)=>new Date(a.match.match_date)-new Date(b.match.match_date));
   const rated=history.filter(r=>r.rating!==null&&Number.isFinite(Number(r.rating))),recent=rated.slice(-5),previous=rated.slice(-10,-5);
   const avg=arr=>arr.length?arr.reduce((n,r)=>n+Number(r.rating),0)/arr.length:null,current=avg(recent),before=avg(previous);
   return {p,history,rated,current,delta:current!==null&&before!==null?current-before:null,goals:history.reduce((n,r)=>n+(Number(r.goals)||0),0),assists:history.reduce((n,r)=>n+(Number(r.assists)||0),0),played:new Set(history.map(r=>String(r.match_id))).size};
  }).sort((a,b)=>(b.delta===null?-99:b.delta)-(a.delta===null?-99:a.delta)||(b.current||0)-(a.current||0));
  const rated=data.filter(x=>x.current!==null),teamAvg=rated.length?rated.reduce((n,x)=>n+x.current,0)/rated.length:0,improving=data.filter(x=>x.delta!==null&&x.delta>0).length,declining=data.filter(x=>x.delta!==null&&x.delta<0).length;
  const cards=data.map(x=>{
   const delta=x.delta===null?'<span class="dev-neutral">Karşılaştırma için veri yok</span>':'<span class="'+(x.delta>0?'dev-up':x.delta<0?'dev-down':'dev-neutral')+'">'+(x.delta>0?'▲':x.delta<0?'▼':'●')+' '+Math.abs(x.delta).toFixed(2)+' rating</span>';
   const bars=x.rated.slice(-8).map(r=>{const v=Number(r.rating);return '<div class="dev-bar-col" title="'+escapeHtml(r.match.opponent||"Rakip")+' · '+v.toFixed(1)+'"><b>'+v.toFixed(1)+'</b><i style="height:'+Math.max(5,Math.min(100,v*10))+'%"></i><small>'+new Date(r.match.match_date).toLocaleDateString("tr-TR",{day:"2-digit",month:"2-digit"})+'</small></div>'}).join("");
   return '<article class="dev-player-card"><div class="dev-player-head"><div><button class="dev-player-name" data-dev-profile="'+x.p.id+'">'+escapeHtml(x.p.display_name||x.p.username||"Oyuncu")+'</button><small>'+escapeHtml([x.p.first_position||x.p.position,x.p.second_position,x.p.third_position].filter(Boolean).join(" · ")||"Mevki belirtilmemiş")+' · '+x.played+' maç</small></div><div class="dev-rating"><strong>'+(x.current===null?'—':x.current.toFixed(2))+'</strong><small>SON 5 ORT.</small></div></div><div class="dev-metrics"><span><b>'+x.goals+'</b> Gol</span><span><b>'+x.assists+'</b> Asist</span><span><b>'+x.rated.length+'</b> Rating kaydı</span>'+delta+'</div>'+(bars?'<div class="dev-bars">'+bars+'</div>':'<div class="empty">Rating geçmişi bulunmuyor.</div>')+'</article>';
  }).join("");
  content.innerHTML='<section class="dev-hero panel"><div><p class="eyebrow">PERFORMANS LABORATUVARI</p><h3>Oyuncu Gelişim Merkezi</h3><p class="muted small">Son 5 rating, önceki 5 rating ile karşılaştırılır. Yalnızca kaydedilmiş maç verileri kullanılır.</p></div><div class="dev-team-average"><strong>'+(rated.length?teamAvg.toFixed(2):'—')+'</strong><small>TAKIM ORTALAMASI</small></div></section>'+
  '<div class="grid-cards dev-summary"><div class="stat-card"><div class="stat-label">Rating girilmiş oyuncu</div><div class="stat-value">'+rated.length+'</div><div class="stat-note">En az bir rating kaydı</div></div><div class="stat-card"><div class="stat-label">Gelişim gösteren</div><div class="stat-value">'+improving+'</div><div class="stat-note">Son 5 ratingde artış</div></div><div class="stat-card"><div class="stat-label">Düşüş yaşayan</div><div class="stat-value">'+declining+'</div><div class="stat-note">Son 5 ratingde azalış</div></div><div class="stat-card"><div class="stat-label">Takım oyuncusu</div><div class="stat-value">'+players.length+'</div><div class="stat-note">Onaylı kadro</div></div></div>'+
  '<div class="panel dev-player-panel"><div class="row-between"><div><p class="eyebrow">OYUNCU BAZLI GELİŞİM</p><h3>Performans ve rating trendi</h3></div><span class="muted small">Son 8 rating</span></div><div class="dev-player-list">'+(cards||'<div class="empty">Henüz oyuncu kaydı bulunmuyor.</div>')+'</div></div>'+
  '<p class="muted small">Rating girilmemiş maçlar gelişim hesabına katılmaz. Önceki 5 rating yoksa artış/azalış karşılaştırması yapılmaz.</p>';
  content.querySelectorAll("[data-dev-profile]").forEach(b=>b.addEventListener("click",()=>openPlayerProfile(b.dataset.devProfile)));
 }catch(error){content.innerHTML='<div class="panel"><div class="empty">'+escapeHtml(error.message||"Gelişim verileri yüklenemedi.")+'</div></div>'}
}
async function enhanceTacticsCenter(){
 const content=document.getElementById("page-content"),editor=document.getElementById("day-squad-editor");
 if(!editor)return;
 const panel=document.createElement("section");panel.className="panel tactics-analysis";panel.innerHTML='<div class="empty">Taktik analizi hazırlanıyor…</div>';
 const actions=content.querySelector(".day-squad-actions");if(actions)actions.before(panel);else content.append(panel);
 let averages={};try{averages=(await fetchOverallPlayerStats()).averages||{}}catch(error){console.warn("Rating analizi alınamadı",error)}
 const update=()=>{
  const chosen=Array.from(editor.querySelectorAll("[data-lineup-slot]")).filter(s=>s.value).map(s=>({id:s.value,pos:s.dataset.position}));
  const bench=Array.from(editor.querySelectorAll("[data-sub-slot]")).filter(s=>s.value).map(s=>s.value);
  const groups=[["Kaleci",["GK"]],["Defans",["CB","LB","RB"]],["Orta saha",["CDM","CM","CAM","LM","RM"]],["Hücum",["LW","RW","ST"]]];
  const metrics=groups.map(g=>{const list=chosen.filter(x=>g[1].includes(x.pos)),ratings=list.map(x=>Number(averages[x.id])).filter(Number.isFinite),mean=ratings.length?ratings.reduce((n,v)=>n+v,0)/ratings.length:null;return '<div class="tactics-metric"><span>'+g[0]+'</span><strong>'+list.length+' oyuncu</strong><small>'+(mean===null?'Rating yok':'Ort. '+mean.toFixed(2))+'</small></div>'}).join("");
  const ratings=chosen.map(x=>Number(averages[x.id])).filter(Number.isFinite),mean=ratings.length?ratings.reduce((n,v)=>n+v,0)/ratings.length:null;
  panel.innerHTML='<div class="tactics-head"><div><p class="eyebrow">TAKTİKSEL KADRO ANALİZİ</p><h4>İlk 11 denge raporu</h4></div><span class="tactics-total">'+chosen.length+'/11 · '+bench.length+'/3 yedek</span></div><div class="tactics-metrics">'+metrics+'</div><p class="muted small">'+(11-chosen.length?'İlk 11’de '+(11-chosen.length)+' boş mevki bulunuyor. ':'İlk 11 dolu. ')+(mean===null?'Seçili oyuncularda rating verisi yok.':'Rating girilmiş ilk 11 oyuncularının ortalaması '+mean.toFixed(2)+'.')+'</p>';
 };
 editor.addEventListener("change",update);
 const observer=new MutationObserver(update);observer.observe(editor,{childList:true,subtree:true});
 update();
}
