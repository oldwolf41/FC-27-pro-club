// Captain-only password reset for a selected non-captain account.
module.exports = async function handler(req,res){
  res.setHeader("Content-Type","application/json; charset=utf-8");
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="POST"){res.setHeader("Allow","POST");return res.status(405).json({error:"Yalnızca POST desteklenir."});}
  const url=process.env.SUPABASE_URL,anon=process.env.SUPABASE_ANON_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!anon||!service)return res.status(500).json({error:"Supabase ortam değişkenleri eksik."});
  const token=String(req.headers.authorization||"").replace(/^Bearer\\s+/i,"");
  if(!token)return res.status(401).json({error:"Oturum doğrulanamadı."});
  try{
    const who=await fetch(url+"/auth/v1/user",{headers:{apikey:anon,Authorization:"Bearer "+token}});
    if(!who.ok)return res.status(401).json({error:"Oturum geçersiz veya süresi dolmuş."});
    const caller=await who.json(),body=req.body||{},userId=String(body.userId||"").trim(),password=String(body.password||"");
    if(!userId)return res.status(400).json({error:"Kullanıcı seçilmedi."});
    if(userId===caller.id)return res.status(400).json({error:"Kendi şifreni bu bölümden değiştiremezsin."});
    if(password.length<8||password.length>72)return res.status(400).json({error:"Şifre 8–72 karakter arasında olmalı."});
    const adminHeaders={apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"};
    const callerRes=await fetch(url+"/rest/v1/profiles?id=eq."+encodeURIComponent(caller.id)+"&select=role,status",{headers:adminHeaders});
    const callerProfiles=await callerRes.json();
    if(!callerRes.ok)return res.status(502).json({error:"Kaptan yetkisi kontrol edilemedi."});
    if(!callerProfiles[0]||callerProfiles[0].role!=="captain"||callerProfiles[0].status!=="approved")return res.status(403).json({error:"Şifre sıfırlama işlemini yalnızca onaylı kaptan yapabilir."});
    const targetRes=await fetch(url+"/rest/v1/profiles?id=eq."+encodeURIComponent(userId)+"&select=role,status",{headers:adminHeaders});
    const targetProfiles=await targetRes.json();
    if(!targetRes.ok)return res.status(502).json({error:"Hedef kullanıcı kontrol edilemedi."});
    if(!targetProfiles[0])return res.status(404).json({error:"Kullanıcı profili bulunamadı."});
    if(targetProfiles[0].role==="captain")return res.status(403).json({error:"Başka bir kaptanın şifresini bu bölümden sıfırlayamazsın."});
    const update=await fetch(url+"/auth/v1/admin/users/"+encodeURIComponent(userId),{method:"PUT",headers:adminHeaders,body:JSON.stringify({password})});
    if(!update.ok){const detail=await update.json().catch(()=>({}));console.error("reset-user-password update failed",update.status,detail);return res.status(502).json({error:"Şifre güncellenemedi."});}
    return res.status(200).json({success:true});
  }catch(e){console.error("reset-user-password failed",e);return res.status(500).json({error:"Şifre sıfırlanırken sunucu hatası oluştu."});}
};