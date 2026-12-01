const SOURCES={nex:{name:"NEX Süper Lig",url:"https://nexleagues.com/leagues/nex-super-lig"},eml:{name:"EML Süper Lig",url:"https://emajorleague.com/tournaments/league_table/48/"}};
const norm=s=>String(s||"").toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
const text=s=>String(s||"").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/&amp;/gi,"&").replace(/&uuml;/gi,"ü").replace(/&ouml;/gi,"ö").replace(/&ccedil;/gi,"ç").replace(/&#39;|&apos;/gi,"'").replace(/&quot;/gi,'"').replace(/\s+/g," ").trim();
function parse(html){
 const tables=[...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)];
 for(const table of tables){
  const rows=[...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(r=>[...r[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(c=>text(c[1]))).filter(r=>r.length>=3);
  const hi=rows.findIndex(r=>r.some(c=>/takim|team|club/i.test(norm(c)))&&r.some(c=>/puan|points|pts/i.test(norm(c))||norm(c)==="p"));
  if(hi<0)continue;
  const h=rows[hi].map(norm),idx=a=>h.findIndex(x=>a.includes(x)),team=idx(["takim","team","club","takimadi","teamname"]),played=idx(["o","oy","played","matchesplayed"]),win=idx(["g","galibiyet","w","won"]),draw=idx(["b","beraberlik","d","drawn"]),loss=idx(["m","maglubiyet","l","lost"]),gf=idx(["ag","goalsfor","gf"]),ga=idx(["yg","goalsagainst","ga"]),gd=idx(["av","averaj","gd"]),pts=idx(["p","puan","pts","points"]);
  const n=i=>i<0?null:(Number(String(i).replace(",","."))||0);
  const data=rows.slice(hi+1).map(r=>({team:r[team]||"",played:n(r[played]),wins:n(r[win]),draws:n(r[draw]),losses:n(r[loss]),goals_for:n(r[gf]),goals_against:n(r[ga]),goal_difference:n(r[gd]),points:n(r[pts])})).filter(x=>x.team&&x.points!==null);
  if(data.length>=8){data.forEach((x,i)=>{x.position=i+1;if(x.goal_difference===null&&x.goals_for!==null&&x.goals_against!==null)x.goal_difference=x.goals_for-x.goals_against});return data}
 }
 throw Error("Puan tablosu yapısı tanınamadı; eski veri korunuyor.");
}
module.exports=async(req,res)=>{
 res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","no-store");
 const cron=req.headers.authorization==="Bearer "+process.env.CRON_SECRET;
 if(req.method==="GET"&&!cron)return res.status(401).json({error:"Cron yetkisi gerekli."});
 if(!["GET","POST"].includes(req.method))return res.status(405).json({error:"Method not allowed"});
 const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)return res.status(500).json({error:"Supabase server env eksik."});
 const results=[];
 for(const league of ["nex","eml"]){try{
  const src=SOURCES[league],r=await fetch(src.url,{headers:{"user-agent":"Mozilla/5.0","accept":"text/html"},signal:AbortSignal.timeout(25000)});
  if(!r.ok)throw Error("Kaynak HTTP "+r.status);
  const html=await r.text();if(html.length<2500||/captcha|cloudflare|access denied/i.test(html.slice(0,10000)))throw Error("Kaynak sayfası engel/boş içerik döndürdü.");
  const standings=parse(html),saved=await fetch(url+"/rest/v1/league_standings_cache?on_conflict=league_key",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify({league_key:league,league_name:src.name,source_url:src.url,standings,last_success_at:new Date().toISOString(),last_attempt_at:new Date().toISOString(),last_error:null})});
  if(!saved.ok)throw Error("Supabase kayıt HTTP "+saved.status);
  results.push({league,ok:true,teams:standings.length});
 }catch(e){
  await fetch(url+"/rest/v1/league_standings_cache?league_key=eq."+league,{method:"PATCH",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({last_attempt_at:new Date().toISOString(),last_error:String(e.message||e)})}).catch(()=>{});
  results.push({league,ok:false,error:String(e.message||e)});
 }}
 return res.status(results.every(x=>x.ok)?200:207).json({results,updated_at:new Date().toISOString()});
};