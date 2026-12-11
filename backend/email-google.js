const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const auth = require("./auth");
const store = require("./store");
let ready;
const ensure = () => ready ||= store.pool.query(\`
CREATE TABLE IF NOT EXISTS email_google_accounts (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 email TEXT NOT NULL, encrypted_tokens TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS email_google_oauth_states (
 state_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at TIMESTAMPTZ NOT NULL
);\`);
router.use((req,res,next)=>ensure().then(()=>next()).catch(next));
const base = () => String(process.env.PUBLIC_BASE_URL || "https://flochatbot.com").replace(/\/$/,"");
const redirect = () => String(process.env.GOOGLE_REDIRECT_URI || (base()+"/api/email-tracking/google/callback"));
const configured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && /^[a-f0-9]{64}$/i.test(String(process.env.EMAIL_OAUTH_ENC_KEY||"")));
function encrypt(value) {
 const iv=crypto.randomBytes(12), cipher=crypto.createCipheriv("aes-256-gcm",Buffer.from(process.env.EMAIL_OAUTH_ENC_KEY,"hex"),iv);
 const data=Buffer.concat([cipher.update(JSON.stringify(value),"utf8"),cipher.final()]);
 return [iv,cipher.getAuthTag(),data].map(x=>x.toString("base64url")).join(".");
}
function decrypt(value) {
 const parts=String(value).split(".");
 const decipher=crypto.createDecipheriv("aes-256-gcm",Buffer.from(process.env.EMAIL_OAUTH_ENC_KEY,"hex"),Buffer.from(parts[0],"base64url"));
 decipher.setAuthTag(Buffer.from(parts[1],"base64url"));
 return JSON.parse(Buffer.concat([decipher.update(Buffer.from(parts[2],"base64url")),decipher.final()]).toString("utf8"));
}
async function tokenRequest(params) {
 const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(params)});
 const data=await response.json().catch(()=>({}));
 if(!response.ok) throw new Error(data.error_description||data.error||"Google OAuth request failed.");
 return data;
}
async function getAccessToken(userId) {
 const q=await store.pool.query("SELECT encrypted_tokens FROM email_google_accounts WHERE user_id=$1",[userId]);
 if(!q.rows[0]) throw new Error("Connect Google first.");
 const old=decrypt(q.rows[0].encrypted_tokens);
 if(old.expiry_date>Date.now()+60000) return old.access_token;
 if(!old.refresh_token) throw new Error("Google connection expired. Reconnect your account.");
 const fresh=await tokenRequest({client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,refresh_token:old.refresh_token,grant_type:"refresh_token"});
 const merged=Object.assign({},old,fresh,{refresh_token:old.refresh_token,expiry_date:Date.now()+Number(fresh.expires_in||3600)*1000});
 await store.pool.query("UPDATE email_google_accounts SET encrypted_tokens=$2,updated_at=now() WHERE user_id=$1",[userId,encrypt(merged)]);
 return merged.access_token;
}
function rawMail(from,to,subject,html) {
 const boundary="flowbot_"+crypto.randomBytes(12).toString("hex");
 const plain=String(html).replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();
 const lines=["From: "+from,"To: "+to,"Subject: =?UTF-8?B?"+Buffer.from(subject).toString("base64")+"?=","MIME-Version: 1.0",'Content-Type: multipart/alternative; boundary="'+boundary+'"',"","--"+boundary,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",Buffer.from(plain).toString("base64"),"--"+boundary,"Content-Type: text/html; charset=UTF-8","Content-Transfer-Encoding: base64","",Buffer.from(html).toString("base64"),"--"+boundary+"--",""].join("\r\n");
 return Buffer.from(lines).toString("base64").replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
router.get("/start",auth.requireAuth,async(req,res)=>{
 if(!configured()) return res.status(503).json({error:"Google OAuth is not configured on the server."});
 const state=crypto.randomBytes(32).toString("base64url");
 await store.pool.query("INSERT INTO email_google_oauth_states(state_hash,user_id,expires_at) VALUES($1,$2,now()+interval '10 minutes')",[crypto.createHash("sha256").update(state).digest("hex"),req.user.id]);
 const p=new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID,redirect_uri:redirect(),response_type:"code",scope:"openid email https://www.googleapis.com/auth/gmail.send",access_type:"offline",prompt:"consent",include_granted_scopes:"true",state});
 res.json({url:"https://accounts.google.com/o/oauth2/v2/auth?"+p.toString()});
});
router.get("/callback",async(req,res)=>{
 const state=String(req.query.state||""), code=String(req.query.code||"");
 if(!state||!code) return res.redirect(base()+"/Emailtracking?google=error");
 const hash=crypto.createHash("sha256").update(state).digest("hex");
 const q=await store.pool.query("DELETE FROM email_google_oauth_states WHERE state_hash=$1 AND expires_at>now() RETURNING user_id",[hash]);
 if(!q.rows[0]) return res.redirect(base()+"/Emailtracking?google=expired");
 try {
  if(!configured()) throw new Error("Google OAuth config missing");
  const tokens=await tokenRequest({code:code,client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,redirect_uri:redirect(),grant_type:"authorization_code"});
  if(!tokens.refresh_token) throw new Error("Google did not issue a refresh token; reconnect and grant offline access.");
  const profileResponse=await fetch("https://www.googleapis.com/oauth2/v2/userinfo",{headers:{Authorization:"Bearer "+tokens.access_token}});
  const profile=await profileResponse.json();
  if(!profileResponse.ok||!profile.email) throw new Error("Could not read Google account email.");
  const saved=Object.assign({},tokens,{expiry_date:Date.now()+Number(tokens.expires_in||3600)*1000});
  await store.pool.query("INSERT INTO email_google_accounts(user_id,email,encrypted_tokens) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET email=$2,encrypted_tokens=$3,updated_at=now()",[q.rows[0].user_id,profile.email,encrypt(saved)]);
  return res.redirect(base()+"/Emailtracking?google=connected");
 } catch(e) { console.error("EmailTracking Google OAuth:",e.message); return res.redirect(base()+"/Emailtracking?google=error"); }
});
router.get("/status",auth.requireAuth,async(req,res)=>{
 const q=await store.pool.query("SELECT email,updated_at FROM email_google_accounts WHERE user_id=$1",[req.user.id]);
 res.json({connected:!!q.rows[0],email:q.rows[0]&&q.rows[0].email||null,configured:configured()});
});
router.delete("/",auth.requireAuth,async(req,res)=>{
 await store.pool.query("DELETE FROM email_google_accounts WHERE user_id=$1",[req.user.id]); res.json({ok:true});
});
router.post("/send",auth.requireAuth,async(req,res)=>{
 const to=String(req.body.to||"").trim(), subject=String(req.body.subject||"").slice(0,300), html=String(req.body.html||"");
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)||!subject||!html) return res.status(400).json({error:"Recipient, subject and email content are required."});
 if(html.length>200000) return res.status(413).json({error:"Email HTML must be under 200 KB."});
 try {
  const access=await getAccessToken(req.user.id);
  const q=await store.pool.query("SELECT email FROM email_google_accounts WHERE user_id=$1",[req.user.id]);
  const from=String(req.body.from||q.rows[0].email).trim();
  const id=crypto.randomBytes(16).toString("hex"), origin=base();
  let tracked=html.replace(/href=(["'])(https?:\/\/[^"']+)\1/gi,(m,quote,url)=>"href="+quote+origin+"/api/email-tracking/c/"+id+"?u="+encodeURIComponent(Buffer.from(url).toString("base64url"))+quote);
  tracked+='<img src="'+origin+"/api/email-tracking/o/"+id+'.gif" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0" />';
  await store.pool.query("INSERT INTO tracked_emails(id,user_id,to_email,subject,status) VALUES($1,$2,$3,$4,'sending')",[id,req.user.id,to,subject]);
  const response=await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send",{method:"POST",headers:{Authorization:"Bearer "+access,"Content-Type":"application/json"},body:JSON.stringify({raw:rawMail(from,to,subject,tracked)})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(result.error&&result.error.message||"Gmail could not send this email.");
  await store.pool.query("UPDATE tracked_emails SET status='sent' WHERE id=$1",[id]);
  res.status(201).json({ok:true,id,providerId:result.id||null});
 } catch(e) { res.status(502).json({error:e.message||"Gmail send failed."}); }
});
module.exports=router;
