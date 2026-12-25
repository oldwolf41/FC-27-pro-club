async function loadDevelopmentData(){
 const [pRes,overall]=await Promise.all([
  db.from("profiles").select("id,display_name,username,first_position,second_position,third_position,position").eq("status","approved"),
  fetchOverallPlayerStats()
 ]);
 if(pRes.error)throw pRes.error;
 const ids=[...new Set(overall.rows.map(r=>r.match_id).filter(Boolean))];
 let matches=[];
 if(ids.length){const mr=await db.from("matches").select("id,opponent,match_date").in("id",ids);if(mr.error)throw mr.error;matches=mr.data||[]}
 const mm=new Map(matches.map(m=>[String(m.id),m]));
 const names={GK:"Kaleci",CB:"Stoper",LB:"Sol bek",RB:"Sağ bek",CDM:"Ön libero",CM:"Merkez orta saha",CAM:"Ofansif orta saha",LM:"Sol orta saha",RM:"Sağ orta saha",LW:"Sol kanat",RW:"Sağ kanat",ST:"Forvet"};
 const rows=(pRes.data||[]).map(p=>{
  const history=overall.rows.filter(r=>r.player_id===p.id&&r.played!==false&&r.match_id!==null&&mm.has(String(r.match_id))).map(r=>({...r,match:mm.get(String(r.match_id))})).sort((a,b)=>new Date(a.match.match_date)-new Date(b.match.match_date));
  const rated=history.filter(r=>r.rating!==null&&Number.isFinite(Number(r.rating)));
  const avg=list=>list.length?list.reduce((n,r)=>n+Number(r.rating),0)/list.length:null;
  const recent=rated.slice(-5),previous=rated.slice(-10,-5),current=avg(recent),before=avg(previous);
  const goals=history.reduce((n,r)=>n+(Number(r.goals)||0),0),assists=history.reduce((n,r)=>n+(Number(r.assists)||0),0),played=new Set(history.map(r=>String(r.match_id))).size,last10=rated.slice(-10),last10Avg=avg(last10),highestRating=rated.length?Math.max(...rated.map(r=>Number(r.rating))):null;
  return {p,positions:[p.first_position||p.position,p.second_position,p.third_position].filter(Boolean),history,rated,recent,current,before,delta:current!==null&&before!==null?current-before:null,overallAvg:avg(rated),last10Avg,highestRating,goals,assists,goalsPerMatch:played?goals/played:0,assistsPerMatch:played?assists/played:0,played};
 });
 return {rows,names};
}
function devPositionOptions(names){
 return '<option value="ALL">Tüm mevkiler</option><optgroup label="Mevki grupları"><option value="GK">Kaleci</option><option value="DEF">Defans</option><option value="MID">Orta saha</option><option value="FWD">Forvet</option></optgroup><optgroup label="Tekil mevkiler">'+Object.entries(names).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join("")+'</optgroup>';
}
function devPositionMatch(x,active){
 const groups={GK:["GK"],DEF:["CB","LB","RB"],MID:["CDM","CM","CAM","LM","RM"],FWD:["LW","RW","ST"]};
 return active==="ALL"||(groups[active]?x.positions.some(p=>groups[active].includes(p)):x.positions.includes(active));
}
function devName(x){const name=escapeHtml(x.p.display_name||x.p.username||"Oyuncu"),username=x.p.username?" (@"+escapeHtml(x.p.username)+")":"";return name+username}
const DEV_PLAYER_COLORS=["#f5a623","#55b8ff","#b58cff","#43d6a2","#ff718d","#e3cf54","#36c4c9","#ff9b58"];
function devPlayerColor(id){let h=0;for(const ch of String(id||""))h=(h*31+ch.charCodeAt(0))>>>0;return DEV_PLAYER_COLORS[h%DEV_PLAYER_COLORS.length]}
function devTrendBars(x){
 const color=devPlayerColor(x.p.id);
 return x.rated.slice(-8).map(r=>{const v=Number(r.rating);return '<div class="dev-chart-col" title="'+escapeHtml(r.match.opponent||"Rakip")+' · '+v.toFixed(1)+'"><b>'+v.toFixed(1)+'</b><i style="height:'+Math.max(5,Math.min(100,v*10))+'%;background:'+color+'"></i><small>'+new Date(r.match.match_date).toLocaleDateString("tr-TR",{day:"2-digit",month:"2-digit"})+'</small></div>'}).join("");
}
async function renderDevelopmentCenter(){
 const content=$("page-content");
 try{
  const {rows,names}=await loadDevelopmentData();let active="ALL";
  const draw=()=>{
   const visible=rows.filter(x=>devPositionMatch(x,active)),withRating=visible.filter(x=>x.current!==null);
   content.innerHTML='<section class="dev-intro panel"><div><p class="eyebrow">PERFORMANS MERKEZİ</p><h3>Oyuncu Gelişimi</h3><p class="muted small">Oyuncuların maç puanı geçmişini ve son dönem performans eğilimini incele.</p></div><div><button type="button" class="whatsapp-share-btn" id="dev-whatsapp-share">WhatsApp ile paylaş</button><div class="dev-intro-stat"><strong>'+withRating.length+'</strong><small>RATING VERİSİ OLAN</small></div></div></section>'+
   '<div class="dev-filter-panel panel"><label>Mevkiye göre oyuncuları göster<select id="dev-position-filter">'+devPositionOptions(names)+'</select></label><span class="muted small">'+visible.length+' oyuncu listeleniyor</span></div>'+
   '<div class="dev-player-grid">'+(visible.map(x=>'<article class="dev-player-card panel"><div class="dev-player-head"><div><strong>'+devName(x)+'</strong><small>'+escapeHtml(x.positions.map(p=>names[p]||p).join(" · ")||"Mevki belirtilmemiş")+' · '+x.played+' maç</small></div><div class="dev-rating"><strong>'+(x.current===null?"—":x.current.toFixed(2))+'</strong><small>SON 5 ORT.</small></div></div><div class="dev-mini-stats"><span><b>'+x.goals+'</b> Gol</span><span><b>'+x.assists+'</b> Asist</span><span><b>'+x.goalsPerMatch.toFixed(2)+'</b> Gol/maç</span><span><b>'+x.assistsPerMatch.toFixed(2)+'</b> Asist/maç</span><span><b>'+(x.overallAvg===null?"—":x.overallAvg.toFixed(2))+'</b> Genel ort.</span><span class="'+(x.delta===null?"dev-neutral":x.delta>0?"dev-up":x.delta<0?"dev-down":"dev-neutral")+'">'+(x.delta===null?"Veri yetersiz":(x.delta>0?"▲ +":x.delta<0?"▼ ":"● ")+x.delta.toFixed(2))+'</span></div><div class="dev-chart-title">Son 8 maç rating grafiği</div><div class="dev-chart-bars">'+(devTrendBars(x)||'<div class="empty">Rating geçmişi yok.</div>')+'</div><button class="action-btn" data-dev-profile="'+x.p.id+'">Oyuncu profilini aç</button></article>').join("")||'<div class="empty">Bu mevkide oyuncu bulunamadı.</div>')+'</div>'+
   '<p class="muted small">Gelişim eğilimi son 5 rating ile önceki 5 rating karşılaştırılarak hesaplanır. Eksik veriler tahmin edilmez.</p>';
   content.querySelector("#dev-whatsapp-share").onclick=()=>shareWhatsAppText(["VENOM FC · OYUNCU GELİŞİMİ",...visible.slice(0,20).map(x=>devName(x)+" · "+x.played+" maç · Son 5 rating "+(x.current===null?"—":x.current.toFixed(2))+" · "+x.goals+" gol · "+x.assists+" asist")].join(String.fromCharCode(10)));
   const filter=content.querySelector("#dev-position-filter");filter.value=active;filter.addEventListener("change",()=>{active=filter.value;draw()});
   content.querySelectorAll("[data-dev-profile]").forEach(b=>b.addEventListener("click",()=>openPlayerProfile(b.dataset.devProfile)));
  };
  draw();
 }catch(error){content.innerHTML='<div class="panel"><div class="empty">'+escapeHtml(error.message||"Gelişim verileri yüklenemedi.")+'</div></div>'}
}
async function renderPlayerComparison(){
 const content=$("page-content");
 try{
  const {rows,names}=await loadDevelopmentData();let active="ALL",first="",second="";
  const draw=()=>{
   const eligible=rows.filter(x=>devPositionMatch(x,active));
   if(!eligible.some(x=>x.p.id===first))first=eligible[0]?.p.id||"";
   if(!eligible.some(x=>x.p.id===second)||second===first)second=eligible.find(x=>x.p.id!==first)?.p.id||"";
   const a=eligible.find(x=>x.p.id===first),b=eligible.find(x=>x.p.id===second);
   const options=selected=>eligible.map(x=>'<option value="'+x.p.id+'" '+(x.p.id===selected?"selected":"")+'>'+devName(x)+'</option>').join("");
   const metrics=[["Son 5 rating ortalaması","current",2],["Son 10 rating ortalaması","last10Avg",2],["Genel rating ortalaması","overallAvg",2],["En yüksek rating","highestRating",1],["Gol","goals",0],["Asist","assists",0],["Gol / maç","goalsPerMatch",2],["Asist / maç","assistsPerMatch",2],["Oynanan maç","played",0]];
   const maxFor=key=>Math.max(1,Number(a?.[key]||0),Number(b?.[key]||0));
   const chart=metrics.map(([label,key,digits])=>{
    const av=a?.[key],bv=b?.[key],fmt=v=>v===null||v===undefined?"—":Number(v).toFixed(digits);
    const max=maxFor(key),width=v=>v===null||v===undefined?0:Math.max(2,Number(v)/max*100);
    const leader=av===null||av===undefined||bv===null||bv===undefined?"":Number(av)===Number(bv)?" · EŞİT":Number(av)>Number(bv)?" · "+(a?.p.display_name||"1. oyuncu")+" ÖNDE":" · "+(b?.p.display_name||"2. oyuncu")+" ÖNDE";
    return '<div class="compare-chart-row"><div class="compare-chart-label">'+label+'<small class="compare-leader">'+escapeHtml(leader)+'</small></div><div class="compare-chart-values"><div class="compare-bar-line first"><span>'+fmt(av)+'</span><i><b style="width:'+width(av)+'%"></b></i></div><div class="compare-bar-line second"><span>'+fmt(bv)+'</span><i><b style="width:'+width(bv)+'%"></b></i></div></div></div>';
   }).join("");
   const trend=(x,cls)=>'<div class="compare-trend" style="--player-color:'+devPlayerColor(x.p.id)+'"><strong><i class="player-color-dot"></i>'+devName(x)+'</strong><div class="dev-chart-bars">'+(devTrendBars(x)||'<div class="empty">Rating geçmişi yok.</div>')+'</div></div>';
   content.innerHTML='<section class="dev-intro panel"><div><p class="eyebrow">BİREBİR PERFORMANS ANALİZİ</p><h3>Oyuncu Karşılaştırma</h3><p class="muted small">Aynı veya farklı mevkilerdeki iki oyuncuyu gerçek maç verileriyle kıyasla.</p></div><div class="dev-intro-stat"><strong>VS</strong><small>HEAD TO HEAD</small></div></section>'+
   '<div class="compare-controls panel"><label>Mevki filtresi<select id="compare-position">'+devPositionOptions(names)+'</select></label><div class="compare-player-selects"><label>1. oyuncu<select id="compare-first">'+options(first)+'</select></label><label>2. oyuncu<select id="compare-second">'+options(second)+'</select></label></div></div>'+
   (a&&b?'<section class="panel compare-main"><div class="compare-names"><div><span>OYUNCU 1</span><strong>'+devName(a)+'</strong><small>'+escapeHtml(a.positions.map(p=>names[p]||p).join(" · "))+'</small></div><b class="compare-vs">VS</b><div><span>OYUNCU 2</span><strong>'+devName(b)+'</strong><small>'+escapeHtml(b.positions.map(p=>names[p]||p).join(" · "))+'</small></div></div><h4>İstatistik karşılaştırması</h4><div class="compare-legend"><span><i class="legend-first"></i>'+escapeHtml(a.p.display_name||a.p.username||"Oyuncu 1")+'</span><span><i class="legend-second"></i>'+escapeHtml(b.p.display_name||b.p.username||"Oyuncu 2")+'</span></div><div class="compare-chart">'+chart+'</div><h4>Rating geçmişi · son 8 maç</h4><div class="compare-trends">'+trend(a,"a")+trend(b,"b")+'</div><div class="profile-export-row"><button type="button" class="action-btn green" id="compare-jpeg">Karşılaştırmayı JPEG dışa aktar</button><button type="button" class="whatsapp-share-btn" id="compare-whatsapp">WhatsApp ile paylaş</button></div></section>':'<div class="panel empty">Karşılaştırmak için bu filtrede en az iki oyuncu bulunmalı.</div>')+
   '<p class="muted small">Çubuklar her istatistikte iki oyuncunun kendi arasındaki en yüksek değere göre ölçeklenir. Eksik rating verileri “—” olarak gösterilir.</p>';
   const pos=content.querySelector("#compare-position"),one=content.querySelector("#compare-first"),two=content.querySelector("#compare-second");pos.value=active;
   pos.addEventListener("change",()=>{active=pos.value;draw()});
   one?.addEventListener("change",()=>{first=one.value;if(first===second)second=eligible.find(x=>x.p.id!==first)?.p.id||"";draw()});
   two?.addEventListener("change",()=>{second=two.value;if(first===second)first=eligible.find(x=>x.p.id!==second)?.p.id||"";draw()});
   content.querySelector("#compare-whatsapp")?.addEventListener("click",()=>{if(!a||!b)return;shareWhatsAppText(["VENOM FC · OYUNCU KARŞILAŞTIRMASI",devName(a)+" VS "+devName(b),...metrics.map(([label,key,digits])=>label+": "+(a[key]===null||a[key]===undefined?"—":Number(a[key]).toFixed(digits))+" / "+(b[key]===null||b[key]===undefined?"—":Number(b[key]).toFixed(digits)))].join(String.fromCharCode(10)))});
   content.querySelector("#compare-jpeg")?.addEventListener("click",async()=>{
    if(!a||!b)return;
    try{
     const players=[{name:a.p.display_name||a.p.username||"1. oyuncu",value:a.positions.map(p=>names[p]||p).join(" · ")},{name:b.p.display_name||b.p.username||"2. oyuncu",value:b.positions.map(p=>names[p]||p).join(" · ")}];
     const pairColors=["#f5a623","#55b8ff"];const blob=await createReportJpeg({title:"Oyuncu karşılaştırması",subtitle:(a.p.display_name||a.p.username)+"  VS  "+(b.p.display_name||b.p.username),metrics:[],players:players.map((p,i)=>({...p,color:pairColors[i]})),charts:[{type:"groupedBar",title:"Renk kodlu istatistik karşılaştırması",labels:metrics.map(x=>x[0]),series:[{name:a.p.display_name||a.p.username||"Oyuncu 1",color:pairColors[0],values:metrics.map(x=>Number(a[x[1]])||0)},{name:b.p.display_name||b.p.username||"Oyuncu 2",color:pairColors[1],values:metrics.map(x=>Number(b[x[1]])||0)}],maxValues:metrics.map(x=>Math.max(1,Number(a[x[1]])||0,Number(b[x[1]])||0)),digits:2}],notes:["Sol değer 1. oyuncuya, sağ değer 2. oyuncuya aittir.","Rapor yalnızca kaydedilmiş maç verilerini kullanır."]});
     await shareJpeg(blob,"fc27-oyuncu-karsilastirma.jpg","Oyuncu karşılaştırması");
    }catch(err){toast(err.message||"JPEG oluşturulamadı.")}
   });
  };
  draw();
 }catch(error){content.innerHTML='<div class="panel"><div class="empty">'+escapeHtml(error.message||"Karşılaştırma verileri yüklenemedi.")+'</div></div>'}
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
