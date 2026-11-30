// FlowBot OAuth 2.1 authorization server for remote MCP clients.
const express = require("express");
const crypto = require("crypto");
const store = require("../../store");
const auth = require("../../auth");
const router = express.Router();
let schemaPromise;
const base = () => (process.env.PUBLIC_URL || process.env.APP_URL || "https://flochatbot.com").replace(/\/$/, "");
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex");
const random = (n = 32) => crypto.randomBytes(n).toString("base64url");
const reply = (res, body, status = 200) => res.status(status).set("Cache-Control", "no-store").json(body);

async function ensureSchema() {
  if (!schemaPromise) schemaPromise = store.pool.query(`
    CREATE TABLE IF NOT EXISTS oauth_clients (client_id TEXT PRIMARY KEY, client_name TEXT NOT NULL, redirect_uris JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS oauth_pending (request_id TEXT PRIMARY KEY, client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, state TEXT, code_challenge TEXT NOT NULL, scope TEXT NOT NULL, resource TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_codes (code_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, scope TEXT NOT NULL, resource TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ);
    CREATE TABLE IF NOT EXISTS oauth_tokens (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, client_id TEXT NOT NULL, access_hash TEXT NOT NULL UNIQUE, refresh_hash TEXT NOT NULL UNIQUE, scope TEXT NOT NULL, resource TEXT NOT NULL, access_expires_at TIMESTAMPTZ NOT NULL, refresh_expires_at TIMESTAMPTZ NOT NULL, revoked_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_used_at TIMESTAMPTZ);
    CREATE INDEX IF NOT EXISTS oauth_tokens_user_idx ON oauth_tokens(user_id, revoked_at);
  `).catch(e => { schemaPromise = null; throw e; });
  return schemaPromise;
}
const authMetadata = () => ({
  issuer: base(),
  authorization_endpoint: base() + "/oauth/authorize",
  token_endpoint: base() + "/oauth/token",
  registration_endpoint: base() + "/oauth/register",
  revocation_endpoint: base() + "/oauth/revoke",
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  scopes_supported: ["mcp"],
  client_id_metadata_document_supported: true, code_challenge_methods_supported: ["S256"], dcr_enabled: true
});
router.get("/.well-known/oauth-authorization-server", async (req,res,next) => { try { await ensureSchema(); reply(res,authMetadata()); } catch(e){next(e);} });
router.get(["/.well-known/oauth-protected-resource","/.well-known/oauth-protected-resource/mcp"], (req,res) => reply(res,{resource:base()+"/mcp",authorization_servers:[base()],bearer_methods_supported:["header"],scopes_supported:["mcp"]}));

async function clientAllowed(clientId, redirectUri) {
  const q = await store.pool.query("SELECT redirect_uris FROM oauth_clients WHERE client_id=$1",[clientId]);
  if (q.rows[0]) return q.rows[0].redirect_uris.includes(redirectUri);
  return (clientId === "https://claude.ai/oauth/mcp-oauth-client-metadata" && redirectUri === "https://claude.ai/api/mcp/auth_callback") ||
    (clientId === "https://claude.ai/oauth/claude-code-client-metadata" && (/^http:\/\/(localhost|127\.0\.0\.1):\d+\/callback$/.test(redirectUri)));
}
router.post("/oauth/register", async (req,res,next) => {
  try {
    await ensureSchema();
    const uris = Array.isArray(req.body.redirect_uris) ? req.body.redirect_uris : [];
    const allowedRedirect = (u) => u === "https://claude.ai/api/mcp/auth_callback" || /^http:\/\/(localhost|127\.0\.0\.1):\d+\/callback$/.test(u);
    if (!uris.length || uris.length > 20 || uris.some(u => typeof u !== "string" || !allowedRedirect(u))) return reply(res,{error:"invalid_redirect_uri"},400);
    const id = random(24), name = String(req.body.client_name || "MCP client").slice(0,100);
    await store.pool.query("INSERT INTO oauth_clients(client_id,client_name,redirect_uris) VALUES($1,$2,$3)",[id,name,JSON.stringify(uris)]);
    return reply(res,{client_id:id,client_name:name,redirect_uris:uris,token_endpoint_auth_method:"none",grant_types:["authorization_code","refresh_token"],response_types:["code"]},201);
  } catch(e){next(e);}
});
router.get("/oauth/authorize", async (req,res,next) => {
  try {
    await ensureSchema();
    const p=req.query, clientId=String(p.client_id||""), redirectUri=String(p.redirect_uri||"");
    const resource = String(p.resource || base() + "/mcp");
    const scope = String(p.scope || "mcp");
    if(p.response_type!=="code" || p.code_challenge_method!=="S256" || !p.code_challenge || scope !== "mcp" || resource !== base() + "/mcp" || !(await clientAllowed(clientId,redirectUri))) return res.status(400).send("Invalid OAuth request. Authorization Code + PKCE S256 and the FlowBot MCP resource are required.");
    const id=random(24);
    await store.pool.query("INSERT INTO oauth_pending(request_id,client_id,redirect_uri,state,code_challenge,scope,resource,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '10 minutes')",
      [id,clientId,redirectUri,p.state?String(p.state).slice(0,500):null,String(p.code_challenge),scope,resource]);
    const page = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect FlowBot</title><style>body{font:16px system-ui;background:#f4f7f5;display:grid;place-items:center;min-height:100vh;margin:0}.card{background:white;padding:28px;border-radius:16px;max-width:390px;width:calc(100% - 56px)}input,button{box-sizing:border-box;width:100%;padding:13px;margin-top:12px;border:1px solid #ddd;border-radius:9px;font:inherit}button{background:#16834a;color:white;border:0;font-weight:700}#msg{color:#b42318}</style></head><body><main class="card"><h2>Connect Claude to FlowBot</h2><p>Sign in to authorize Claude to access bots in your FlowBot account.</p><form id="f"><input id="email" type="email" placeholder="FlowBot email" required><input id="password" type="password" placeholder="Password" required><button id="go">Sign in and continue</button></form><p id="msg"></p><small>Access is limited to your account. Revoke it from FlowBot at any time.</small></main><script>const f=document.getElementById("f"),m=document.getElementById("msg"),b=document.getElementById("go");f.onsubmit=async e=>{e.preventDefault();b.disabled=true;try{const r=await fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:document.getElementById("email").value,password:document.getElementById("password").value})});const d=await r.json();if(!r.ok)throw Error(d.error||"Login failed");if(!window.confirm("Allow Claude to read and manage the bots in your FlowBot account?"))throw Error("Authorization cancelled");const a=await fetch("/oauth/approve",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+d.token},body:JSON.stringify({request_id:"'+id+'"})});const x=await a.json();if(!a.ok)throw Error(x.error||"Authorization failed");location.href=x.redirect}catch(x){m.textContent=x.message;b.disabled=false}};</script></body></html>';
    res.set("Cache-Control","no-store").type("html").send(page);
  } catch(e){next(e);}
});
router.post("/oauth/approve",auth.requireAuth,async(req,res,next)=>{
  try {
    await ensureSchema();
    const q=await store.pool.query("DELETE FROM oauth_pending WHERE request_id=$1 AND expires_at>now() RETURNING *",[String(req.body.request_id||"")]);
    const p=q.rows[0]; if(!p) return reply(res,{error:"authorization_request_expired"},400);
    const code=random(32);
    await store.pool.query("INSERT INTO oauth_codes(code_hash,user_id,client_id,redirect_uri,code_challenge,scope,resource,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '2 minutes')",
      [hash(code),req.user.id,p.client_id,p.redirect_uri,p.code_challenge,p.scope,p.resource]);
    const u=new URL(p.redirect_uri);u.searchParams.set("code",code);if(p.state)u.searchParams.set("state",p.state);
    return reply(res,{redirect:u.toString()});
  } catch(e){next(e);}
});
router.post("/oauth/token",async(req,res,next)=>{
  try {
    await ensureSchema();
    const grant=String(req.body.grant_type||""),clientId=String(req.body.client_id||"");
    if(grant==="authorization_code"){
      const code=String(req.body.code||""),verifier=String(req.body.code_verifier||""),redirect=String(req.body.redirect_uri||"");
      if(!code||!verifier||!(await clientAllowed(clientId,redirect))) return reply(res,{error:"invalid_grant"},400);
      const q=await store.pool.query("SELECT * FROM oauth_codes WHERE code_hash=$1 AND used_at IS NULL AND expires_at>now()",[hash(code)]);
      const c=q.rows[0],challenge=crypto.createHash("sha256").update(verifier).digest("base64url");
      if(!c||c.client_id!==clientId||c.redirect_uri!==redirect||c.code_challenge!==challenge) return reply(res,{error:"invalid_grant"},400);
      const consumed=await store.pool.query("UPDATE oauth_codes SET used_at=now() WHERE code_hash=$1 AND used_at IS NULL AND expires_at>now() RETURNING code_hash",[hash(code)]);
      if(!consumed.rowCount)return reply(res,{error:"invalid_grant"},400);
      const access="fbo_"+random(32),refresh="fbr_"+random(40);
      await store.pool.query("INSERT INTO oauth_tokens(user_id,client_id,access_hash,refresh_hash,scope,resource,access_expires_at,refresh_expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '1 hour',now()+interval '30 days')",[c.user_id,clientId,hash(access),hash(refresh),c.scope,c.resource]);
      return reply(res,{access_token:access,token_type:"Bearer",expires_in:3600,refresh_token:refresh,scope:c.scope});
    }
    if(grant==="refresh_token"){
      const old=await store.pool.query("UPDATE oauth_tokens SET revoked_at=now() WHERE refresh_hash=$1 AND client_id=$2 AND revoked_at IS NULL AND refresh_expires_at>now() RETURNING *",[hash(String(req.body.refresh_token||"")),clientId]);
      const t=old.rows[0];if(!t)return reply(res,{error:"invalid_grant"},400);
      const access="fbo_"+random(32),refresh="fbr_"+random(40);
      await store.pool.query("INSERT INTO oauth_tokens(user_id,client_id,access_hash,refresh_hash,scope,resource,access_expires_at,refresh_expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '1 hour',now()+interval '30 days')",[t.user_id,clientId,hash(access),hash(refresh),t.scope,t.resource]);
      return reply(res,{access_token:access,token_type:"Bearer",expires_in:3600,refresh_token:refresh,scope:t.scope});
    }
    return reply(res,{error:"unsupported_grant_type"},400);
  } catch(e){next(e);}
});
router.delete("/api/mcp/oauth",auth.requireAuth,async(req,res,next)=>{
  try{await ensureSchema();await store.pool.query("UPDATE oauth_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",[req.user.id]);return reply(res,{ok:true,message:"Claude OAuth access has been revoked for this FlowBot account."});}catch(e){next(e);}
});
router.post("/oauth/revoke",async(req,res,next)=>{
  try{await ensureSchema();const token=String(req.body.token||"");if(token)await store.pool.query("UPDATE oauth_tokens SET revoked_at=now() WHERE (access_hash=$1 OR refresh_hash=$1) AND revoked_at IS NULL",[hash(token)]);return res.status(200).end();}catch(e){next(e);}
});
async function authenticateAccessToken(token){
  await ensureSchema();
  const q=await store.pool.query("SELECT user_id FROM oauth_tokens WHERE access_hash=$1 AND revoked_at IS NULL AND access_expires_at>now()",[hash(token)]);
  if(!q.rows[0])return null;
  store.pool.query("UPDATE oauth_tokens SET last_used_at=now() WHERE access_hash=$1",[hash(token)]).catch(()=>{});
  return q.rows[0].user_id;
}
module.exports={router,authenticateAccessToken,ensureSchema};
