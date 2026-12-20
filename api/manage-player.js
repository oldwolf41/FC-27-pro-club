// Secure team member administration. Requires Vercel env vars:
 // SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
module.exports = async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({error:"Yalnızca POST desteklenir."}); }
  const url=process.env.SUPABASE_URL;
  const anon=process.env.SUPABASE_ANON_KEY;
  const service=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!anon||!service) return res.status(500).json({error:"Vercel ortam değişkenleri eksik: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY."});
  const token=String(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
  if(!token) return res.status(401).json({error:"Oturum doğrulanamadı."});
  // Supabase sb_secret_* keys are API keys, not JWTs: send them only as apikey.
  // Do not place a secret key in Authorization: Bearer.
  const headers={"apikey":service,"Content-Type":"application/json"};
  // Legacy service_role JWT keys also need Authorization; sb_secret_* keys must stay apikey-only.
  if(!service.startsWith("sb_secret_")) headers.Authorization="Bearer "+service;
  try {
    const who=await fetch(`${url}/auth/v1/user`,{headers:{"apikey":anon,"Authorization":`Bearer ${token}`}});
    if(!who.ok) return res.status(401).json({error:"Oturum geçersiz veya süresi dolmuş."});
    const caller=await who.json(), body=req.body||{}, playerId=String(body.playerId||"");
    if(!/^[0-9a-f-]{36}$/i.test(playerId)) return res.status(400).json({error:"Oyuncu kimliği geçersiz."});
    const callerRes=await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(caller.id)}&select=id,role,status`,{headers});
    const callerBody=await callerRes.text();
    let callerRows;
    try { callerRows=JSON.parse(callerBody); } catch { callerRows=null; }
    if(!callerRes.ok) {
      console.error("Caller profile lookup failed:",callerRes.status,callerBody);
      const detail=callerRows&&typeof callerRows.message==="string"?callerRows.message:(callerRows&&typeof callerRows.error==="string"?callerRows.error:"Supabase profil sorgusu başarısız.");
      return res.status(502).json({error:"Yetki kontrolünde profil bilgisi okunamadı.",detail, supabase_status:callerRes.status});
    }
    if(!Array.isArray(callerRows)) return res.status(502).json({error:"Supabase profil yanıtı beklenen formatta değil."});
    if(!callerRows[0]) return res.status(403).json({error:"Giriş yaptığın hesap için takım profili bulunamadı. Doğru hesapla giriş yaptığını kontrol et."});
    if(callerRows[0].status!=="approved") return res.status(403).json({error:"Takım üyeliğin onaylı değil."});
    if(String(callerRows[0].role||"").trim().toLowerCase()!=="captain") return res.status(403).json({error:`Bu işlem yalnızca kaptan rolündeki hesaba açık. Sunucudaki rolün: ${callerRows[0].role||"tanımsız"}.`});
    // Kaptan kendi profilinde yalnızca forma numarasını değiştirebilir.
    // Ekranda kendi satırında forma alanı gösterildiği için bu işlem API'de de desteklenmeli.
    if(playerId===caller.id){
      if(body.action!=="edit") return res.status(403).json({error:"Kaptan kendi hesabını silemez."});
      const ownShirt=body.shirt_number===null||body.shirt_number===""?null:Number(body.shirt_number);
      if(ownShirt!==null&&(!Number.isInteger(ownShirt)||ownShirt<0||ownShirt>99)) return res.status(400).json({error:"Forma numarası 0–99 arasında olmalı."});
      const ownPatch=await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(caller.id)}&select=id,shirt_number`,{method:"PATCH",headers:{...headers,"Prefer":"return=representation"},body:JSON.stringify({shirt_number:ownShirt})});
      const ownText=await ownPatch.text();let ownRows=[];try{ownRows=ownText?JSON.parse(ownText):[]}catch{}
      if(!ownPatch.ok){let e={};try{e=JSON.parse(ownText)}catch{}return res.status(ownPatch.status).json({error:e.message||e.details||"Kaptan forma numarası kaydedilemedi.",detail:e.hint||undefined});}
      if(!Array.isArray(ownRows)||!ownRows.length) return res.status(404).json({error:"Kaptan profili güncellenemedi."});
      return res.status(200).json({ok:true,message:"Forma numarası kaydedildi.",shirt_number:ownRows[0].shirt_number,player_id:caller.id});
    }
    const targetRes=await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(playerId)}&select=id,role,username,status`,{headers});
    const targets=await targetRes.json(), target=targets[0];
    if(!targetRes.ok||!target||target.status!=="approved") return res.status(404).json({error:"Onaylı oyuncu bulunamadı."});
    if(String(target.role||"").trim().toLowerCase()==="captain") return res.status(403).json({error:"Kaptan hesabı bu ekrandan silinemez veya düzenlenemez."});
    if(body.action==="edit"){
      const display_name=String(body.display_name||"").trim(),username=String(body.username||"").trim().toLowerCase();
      const allowed=["GK","CB","LB","RB","CDM","CM","CAM","LM","RM","LW","RW","ST"];
      const positions=[body.first_position,body.second_position,body.third_position].filter(Boolean);
      const shirt=body.shirt_number===null||body.shirt_number===""?null:Number(body.shirt_number);
      if(!display_name||display_name.length>60||!/^[a-z0-9_]{3,24}$/.test(username)) return res.status(400).json({error:"Oyuncu adı veya kullanıcı adı geçersiz."});
      if(!allowed.includes(body.first_position)||positions.some(p=>!allowed.includes(p))||new Set(positions).size!==positions.length) return res.status(400).json({error:"Mevki seçimlerini kontrol et."});
      if(shirt!==null&&(!Number.isInteger(shirt)||shirt<0||shirt>99)) return res.status(400).json({error:"Forma numarası 0–99 arasında olmalı."});
      if(username!==String(target.username||"").toLowerCase()){
        const authUpdate=await fetch(`${url}/auth/v1/admin/users/${playerId}`,{method:"PUT",headers,body:JSON.stringify({email:`${username}@fc27.invalid`,email_confirm:true,user_metadata:{display_name,username,first_position:body.first_position,second_position:body.second_position,third_position:body.third_position}})});
        if(!authUpdate.ok){const e=await authUpdate.json().catch(()=>({}));return res.status(authUpdate.status).json({error:e.msg||e.message||"Kullanıcı adı giriş hesabına aktarılamadı."});}
      }
      const patch=await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(playerId)}&select=id,display_name,username,shirt_number,first_position,second_position,third_position`,{method:"PATCH",headers:{...headers,"Prefer":"return=representation"},body:JSON.stringify({display_name,username,shirt_number:shirt,first_position:body.first_position,second_position:body.second_position,third_position:body.third_position})});
      const patchText=await patch.text();
      let updatedRows=[];try{updatedRows=patchText?JSON.parse(patchText):[]}catch{updatedRows=[]}
      if(!patch.ok){let e={};try{e=JSON.parse(patchText)}catch{}return res.status(patch.status).json({error:e.message||e.details||"Profil güncellenemedi.",detail:e.hint||undefined,supabase_status:patch.status});}
      if(!Array.isArray(updatedRows)||!updatedRows.length)return res.status(404).json({error:"Profil güncellendi yanıtı boş. Oyuncu kaydı bulunamadığı için forma numarası kaydedilemedi."});
      const saved=updatedRows[0];
      if((saved.shirt_number??null)!==shirt)return res.status(502).json({error:"Forma numarası veritabanına yazıldı olarak doğrulanamadı. Tekrar dene."});
      return res.status(200).json({ok:true,message:"Oyuncu güncellendi.",shirt_number:saved.shirt_number,player_id:saved.id});
    }
    if(body.action==="delete"){
      // Remove player-linked records first; matches themselves remain.
      for(const table of ["player_stats","match_attendance","absences","team_events"]){
        const r=await fetch(`${url}/rest/v1/${table}?player_id=eq.${playerId}`,{method:"DELETE",headers});
        if(!r.ok&&r.status!==404){const e=await r.json().catch(()=>({}));return res.status(r.status).json({error:e.message||`${table} kayıtları silinemedi.`});}
      }
      // Clear the player from saved lineups without deleting any match.
      for(const table of ["matches","team_settings"]){
        const q=table==="matches"?"select=id,lineup":"select=id,lineup";
        const r=await fetch(`${url}/rest/v1/${table}?${q}`,{headers});
        if(!r.ok) continue;
        const rows=await r.json();
        for(const row of rows||[]){
          if(!Array.isArray(row.lineup)||!row.lineup.some(x=>x&&x.player_id===playerId)) continue;
          const next=row.lineup.map(x=>x&&x.player_id===playerId?{...x,player_id:null}:x);
          const key=table==="matches"?row.id:"eq.true";
          const filter=table==="matches"?`id=eq.${encodeURIComponent(key)}`:"id=eq.true";
          await fetch(`${url}/rest/v1/${table}?${filter}`,{method:"PATCH",headers:{...headers,"Prefer":"return=minimal"},body:JSON.stringify({lineup:next})});
        }
      }
      const del=await fetch(`${url}/auth/v1/admin/users/${playerId}`,{method:"DELETE",headers});
      if(!del.ok){const e=await del.json().catch(()=>({}));return res.status(del.status).json({error:e.msg||e.message||"Auth hesabı silinemedi."});}
      return res.status(200).json({ok:true,message:"Oyuncu hesabı ve ilişkili istatistikleri silindi."});
    }
    return res.status(400).json({error:"İşlem türü geçersiz."});
  } catch(error) {
    console.error("manage-player failed:",error);
    return res.status(500).json({error:"Oyuncu yönetimi sırasında sunucu hatası oluştu."});
  }
};
