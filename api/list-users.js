// Captain-only listing of all registered Auth accounts and their team profiles.
module.exports = async function handler(req,res){
  res.setHeader("Content-Type","application/json; charset=utf-8");
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="GET"){res.setHeader("Allow","GET");return res.status(405).json({error:"Yalnızca GET desteklenir."});}
  const url=process.env.SUPABASE_URL,anon=process.env.SUPABASE_ANON_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!anon||!service)return res.status(500).json({error:"Supabase ortam değişkenleri eksik."});
  const token=String(req.headers.authorization||"").replace(/^Bearer\\s+/i,"");
  if(!token)return res.status(401).json({error:"Oturum doğrulanamadı."});
  try{
    const authHeaders={"apikey":anon,"Authorization":`Bearer ${token}`};
    const who=await fetch(`${url}/auth/v1/user`,{headers:authHeaders});
    if(!who.ok)return res.status(401).json({error:"Oturum geçersiz veya süresi dolmuş."});
    const caller=await who.json(),adminHeaders={"apikey":service,"Content-Type":"application/json"};
    const pr=await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(caller.id)}&select=role,status`,{headers:adminHeaders});
    const callerProfiles=await pr.json();
    if(!pr.ok)return res.status(502).json({error:"Kaptan yetkisi kontrol edilemedi."});
    if(!callerProfiles[0]||callerProfiles[0].role!=="captain"||callerProfiles[0].status!=="approved")return res.status(403).json({error:"Bu listeyi yalnızca onaylı kaptan görebilir."});
    const [usersRes,profilesRes]=await Promise.all([
      fetch(`${url}/auth/v1/admin/users?page=1&per_page=1000`,{headers:adminHeaders}),
      fetch(`${url}/rest/v1/profiles?select=id,username,display_name,role,status,first_position,position,created_at&order=created_at.desc`,{headers:adminHeaders})
    ]);
    if(!usersRes.ok)return res.status(502).json({error:"Auth kullanıcıları alınamadı."});
    if(!profilesRes.ok)return res.status(502).json({error:"Profil listesi alınamadı."});
    const users=await usersRes.json(),profiles=await profilesRes.json();
    const profileMap=new Map(profiles.map(p=>[p.id,p]));
    const list=(users.users||[]).map(u=>{
      const p=profileMap.get(u.id)||{};
      return {id:u.id,username:p.username||u.user_metadata?.username||"",display_name:p.display_name||u.user_metadata?.display_name||"",role:p.role||"profil_yok",status:p.status||"profil_yok",created_at:p.created_at||u.created_at,email_confirmed:!!u.email_confirmed_at};
    }).sort((a,b)=>String(b.created_at||"").localeCompare(String(a.created_at||"")));
    return res.status(200).json({users:list,total:list.length});
  }catch(e){console.error("list-users failed",e);return res.status(500).json({error:"Kullanıcı listesi alınırken sunucu hatası oluştu."});}
};
