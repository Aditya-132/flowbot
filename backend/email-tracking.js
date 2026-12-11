const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const auth = require("./auth");
const store = require("./store");
const PIXEL = Buffer.from("R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=", "base64");
let schemaReady;
const ensureSchema = () => schemaReady ||= store.pool.query(`
  CREATE TABLE IF NOT EXISTS tracked_emails (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_email TEXT NOT NULL, subject TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'sent',
    open_count INTEGER NOT NULL DEFAULT 0, unique_open INTEGER NOT NULL DEFAULT 0,
    click_count INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_activity TIMESTAMPTZ
  );
  CREATE TABLE IF NOT EXISTS email_tracking_events (
    id BIGSERIAL PRIMARY KEY, email_id TEXT NOT NULL REFERENCES tracked_emails(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL, target_url TEXT, visitor_hash TEXT, user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS tracked_emails_user_created_idx ON tracked_emails(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS email_tracking_events_email_idx ON email_tracking_events(email_id, created_at DESC);
`);
router.use((req,res,next)=>ensureSchema().then(()=>next()).catch(next));
router.get("/", auth.requireAuth, async(req,res)=>{
 const {rows}=await store.pool.query(`SELECT e.*, (SELECT COUNT(*) FROM email_tracking_events v WHERE v.email_id=e.id AND v.event_type='open') AS open_count, (SELECT COUNT(*) FROM email_tracking_events v WHERE v.email_id=e.id AND v.event_type='click') AS click_count FROM tracked_emails e WHERE e.user_id=$1 ORDER BY e.created_at DESC LIMIT 200`,[req.user.id]);
 res.json({emails:rows});
});
router.post("/send",auth.requireAuth,async(req,res)=>{
 const apiKey=String(req.body.apiKey||""); const from=String(req.body.from||"").trim(); const to=String(req.body.to||"").trim(); const subject=String(req.body.subject||"").slice(0,300); const html=String(req.body.html||"");
 if(!/^re_[A-Za-z0-9_]+$/.test(apiKey)) return res.status(400).json({error:"Enter a valid Resend API key."});
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)||!from||!subject||!html) return res.status(400).json({error:"From, recipient, subject and email content are required."});
 if(html.length>200000) return res.status(413).json({error:"Email HTML must be under 200 KB."});
 const id=crypto.randomBytes(16).toString("hex"); const base=String(process.env.PUBLIC_BASE_URL||"https://flochatbot.com").replace(/\/$/,"");
 let tracked=html.replace(/href=(["'])(https?:\/\/[^"']+)\1/gi,(match,q,url)=>{const dest=Buffer.from(url).toString("base64url");return `href=${q}${base}/api/email-tracking/c/${id}?u=${encodeURIComponent(dest)}${q}`;});
 tracked += `<img src="${base}/api/email-tracking/o/${id}.gif" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0" />`;
 await store.pool.query("INSERT INTO tracked_emails(id,user_id,to_email,subject,status) VALUES($1,$2,$3,$4,'sending')",[id,req.user.id,to,subject]);
 let response, result;
 try {
  response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":`Bearer ${apiKey}`,"Content-Type":"application/json"},body:JSON.stringify({from,to,subject,html:tracked})});
  result=await response.json().catch(()=>({}));
 } catch(error) {
  await store.pool.query("UPDATE tracked_emails SET status='failed' WHERE id=$1",[id]);
  return res.status(502).json({error:"Could not reach the email provider. Please retry."});
 }
 if(!response.ok) {
  await store.pool.query("UPDATE tracked_emails SET status='failed' WHERE id=$1",[id]);
  return res.status(response.status>=500?502:400).json({error:result.message||result.name||"Resend could not send this email."});
 }
 await store.pool.query("UPDATE tracked_emails SET status='sent' WHERE id=$1",[id]);
 res.status(201).json({ok:true,id,providerId:result.id});
});
router.get("/o/:id.gif",async(req,res)=>{
 const id=String(req.params.id||"").slice(0,64);
 const exists=await store.pool.query("SELECT id FROM tracked_emails WHERE id=$1",[id]);
 if(exists.rows[0]){
  const ip=String(req.headers["x-forwarded-for"]||req.socket.remoteAddress||"").split(",")[0];
  const visitor=crypto.createHash("sha256").update(ip+"|"+String(req.headers["user-agent"]||"")).digest("hex");
  await store.pool.query("INSERT INTO email_tracking_events(email_id,event_type,visitor_hash,user_agent) VALUES($1,'open',$2,$3)",[id,visitor,String(req.headers["user-agent"]||"").slice(0,500)]);
  await store.pool.query("UPDATE tracked_emails SET open_count=open_count+1,unique_open=CASE WHEN last_activity IS NULL THEN unique_open+1 ELSE unique_open END,last_activity=now() WHERE id=$1",[id]);
 }
 res.set({"Content-Type":"image/gif","Cache-Control":"no-store, no-cache, must-revalidate","Pragma":"no-cache"}).send(PIXEL);
});
router.get("/c/:id",async(req,res)=>{
 const id=String(req.params.id||"").slice(0,64); let url="";
 try{url=Buffer.from(String(req.query.u||""),"base64url").toString("utf8");}catch{}
 if(!/^https?:\/\//i.test(url)) return res.status(400).send("Invalid tracking link");
 const exists=await store.pool.query("SELECT id FROM tracked_emails WHERE id=$1",[id]);
 if(exists.rows[0]){
  const ip=String(req.headers["x-forwarded-for"]||req.socket.remoteAddress||"").split(",")[0];
  const visitor=crypto.createHash("sha256").update(ip+"|"+String(req.headers["user-agent"]||"")).digest("hex");
  await store.pool.query("INSERT INTO email_tracking_events(email_id,event_type,target_url,visitor_hash,user_agent) VALUES($1,'click',$2,$3,$4)",[id,url,visitor,String(req.headers["user-agent"]||"").slice(0,500)]);
  await store.pool.query("UPDATE tracked_emails SET click_count=click_count+1,last_activity=now() WHERE id=$1",[id]);
 }
 res.redirect(302,url);
});
module.exports=router;
