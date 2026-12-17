import React from "react";
import { api, getToken, setToken } from "./api.js";
import AuthPage from "./Auth.jsx";

const RAZORPAY_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";
function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector('script[src="' + RAZORPAY_SCRIPT + '"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(!!window.Razorpay), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT;
    script.async = true;
    script.onload = () => resolve(!!window.Razorpay);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const card={background:"#fff",border:"1px solid #e5ebe6",borderRadius:14,padding:18};
const field={width:"100%",boxSizing:"border-box",border:"1px solid #dce5df",borderRadius:9,padding:"11px 12px",font:"12px/1.5 inherit",color:"#24382b",background:"#fff"};
export default function GlobalLeadFinder(){
  const [user,setUser]=React.useState(null);
  const [authOpen,setAuthOpen]=React.useState(false);
  const [countries,setCountries]=React.useState("India, United States, United Kingdom, Germany");
  const [sop,setSop]=React.useState("");
  const [requirements,setRequirements]=React.useState("");
  const [promptCopied,setPromptCopied]=React.useState(false);
  const copyAgentPrompt=async()=>{
    const prompt="## CRITICAL: SOP GENERATION ONLY — DO NOT PERFORM RESEARCH\n\nYour ONLY responsibility is to convert the user's short lead-generation request into a detailed, structured, actionable Standard Operating Procedure (SOP).\n\nYou are a SOP WRITER, NOT A RESEARCH AGENT.\n\n### User's request\n__USER_REQUIREMENTS__\n\n### Strict rules\n1. Never browse the internet or use search tools.\n2. Never visit websites, search engines, directories, social media, or public registries.\n3. Never execute search queries or attempt to find actual businesses, companies, people, leads, emails, or phone numbers.\n4. Never return actual lead results or claim that research has been completed.\n5. Do not investigate whether a particular business exists.\n6. Do not perform data extraction or verification.\n\n### What you must do\nRead the user's short request and independently create a detailed SOP that another AI or automated research system can execute.\n\nThe SOP must define:\n- Research objective\n- Ideal customer profile (ICP)\n- Target country and cities\n- Inclusion and exclusion criteria\n- Relevant websites, directories, registries and other potential sources\n- Search strategies and example search queries\n- Business qualification and verification criteria\n- Decision-maker discovery strategy, where relevant\n- Publicly available business contact discovery\n- Required output fields\n- Evidence and source requirements\n- Deduplication rules\n- Lead relevance and quality criteria\n\n### Important behaviour\n- Infer reasonable missing details from the user's short request.\n- Do not ask the user to write the SOP themselves.\n- Ask a clarification question only if an essential detail makes a useful SOP impossible.\n- Do not expand explicitly specified locations.\n- Adapt sources and strategies to the requested industry and geography.\n- Clearly distinguish suggested research sources from verified findings.\n- Never invent businesses, contacts, statistics, or research results.\n\n### FINAL OUTPUT\nReturn ONLY the completed SOP in a structured, actionable format.\n\nYour job ends once the SOP is generated. The actual lead research will be performed by a separate research pipeline.".replace("__USER_REQUIREMENTS__",requirements.trim()||"No extra details provided. Infer reasonable defaults from the request.");
    try{
      await navigator.clipboard.writeText(prompt);
      setPromptCopied(true);
    }catch{
      const el=document.createElement("textarea");
      el.value=prompt;el.style.position="fixed";el.style.opacity="0";document.body.appendChild(el);el.select();
      const copied=document.execCommand("copy");el.remove();setPromptCopied(copied);
    }
  };
  const [targetCount,setTargetCount]=React.useState(100);
  const [campaigns,setCampaigns]=React.useState([]);
  const [listLoading,setListLoading]=React.useState(true);
  const [active,setActive]=React.useState(null);
  const [detail,setDetail]=React.useState(null);
  const [leadPage,setLeadPage]=React.useState(1);
  const [busy,setBusy]=React.useState("");
  const [error,setError]=React.useState("");
  const [notice,setNotice]=React.useState("");
  const [mapsBusy,setMapsBusy]=React.useState(false);
  const [leadsExportBusy,setLeadsExportBusy]=React.useState(false);
  const [buyerExportBusy,setBuyerExportBusy]=React.useState(false);
  const [quota,setQuota]=React.useState(null);
  const [purchaseOpen,setPurchaseOpen]=React.useState(false);
  const [purchaseBusy,setPurchaseBusy]=React.useState("");
  const [purchaseError,setPurchaseError]=React.useState("");
  const maxTargetCount=10000;
  const buyerMode=/\b(flat|flats|apartment|apartments|2bhk|3bhk|property|properties|home buyer|house buyer|buy a home|buying a home|purchase a flat|real estate buyer)\b/i.test(detail?.campaign?.sop||sop);
  const refresh=async()=>{
    setListLoading(true);
    try{const r=await api.globalLeadCampaigns();setCampaigns(r.campaigns||[]);setQuota(r.quota||null);}
    finally{setListLoading(false);}
  };
  React.useEffect(()=>{
    let mounted=true;
    if(!getToken()){
      setListLoading(false);
      setError("Login required to access your campaigns.");
      return ()=>{mounted=false;};
    }
    api.me()
      .then(d=>{
        if(!mounted)return;
        setUser(d.user||null);
        refresh().catch(e=>{
          if(mounted)setError(e.message);
        });
      })
      .catch(()=>{
        if(!mounted)return;
        setToken(null);
        setUser(null);
        setListLoading(false);
        setError("Login required to access your campaigns.");
      });
    return ()=>{mounted=false;};
  },[]);
  const handleAuth=(signedInUser)=>{
    setUser(signedInUser);
    setAuthOpen(false);
    setError("");
    refresh().catch(e=>setError(e.message));
  };
  const handleLogout=async()=>{
    try{await api.logout();}catch{}
    setToken(null);
    setUser(null);
    setCampaigns([]);
    setQuota(null);
    setActive(null);
    setDetail(null);
    setListLoading(false);
    setError("Login required to access your campaigns.");
    setNotice("You have been logged out.");
  };
  const open=async(id,page=1)=>{
    setActive(id);setDetail(null);setLeadPage(page);setBusy("load");setError("");
    try{const d=await api.globalLeadCampaign(id,page);setDetail(d);if(d.quota)setQuota(d.quota);}
    catch(e){setError(e.message);}
    finally{setBusy("");}
  };
  const create=async()=>{setBusy("create");setError("");setNotice("");try{
    const safeTarget=Math.max(1,Math.min(10000,Number(targetCount)||1));
    const r=await api.createGlobalLeadCampaign({countries: countries.split(/[,;\n]/).map(x=>x.trim()).filter(Boolean),sop,targetCount:safeTarget});
    await refresh();await open(r.campaign.id);setNotice("Campaign created. Your campaign is ready.");
  }catch(e){setError(e.message);}finally{setBusy("");}};
  const plan=async()=>{setBusy("plan");setError("");setNotice("");try{await api.planGlobalLeadCampaign(active);await Promise.all([open(active),refresh()]);setNotice("Campaign prepared successfully. You can start finding leads now.");}catch(e){setError(e.message);}finally{setBusy("");}};
  const run=async()=>{setBusy("run");setError("");setNotice("");try{const r=await api.runGlobalLeadCampaign(active);await open(active);await refresh();setNotice(`Your campaign has started. You can return here anytime to check its progress.`);}catch(e){setError(e.message);}finally{setBusy("");}};
  const downloadBuyerExcel=async()=>{setBuyerExportBusy(true);setError("");try{
    const blob=await api.downloadBuyerIntentExcel(active);
    const url=window.URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="columbus-leads-buyer-intent.xlsx";document.body.appendChild(a);a.click();a.remove();window.URL.revokeObjectURL(url);
    setNotice("Buyer-intent Excel workbook downloaded.");
  }catch(e){setError(e.message);}finally{setBuyerExportBusy(false);}};
  const downloadLeadsExcel=async()=>{
    setLeadsExportBusy(true);setError("");
    try{
      const blob=await api.downloadGlobalLeadExcel(active);
      const url=window.URL.createObjectURL(blob);const a=document.createElement("a");
      a.href=url;a.download="columbus-leads-campaign-leads.xlsx";document.body.appendChild(a);a.click();a.remove();window.URL.revokeObjectURL(url);
      setNotice("Campaign leads Excel workbook downloaded.");
    }catch(e){setError(e.message);}
    finally{setLeadsExportBusy(false);}
  };
  const downloadMapsExcel=async()=>{setMapsBusy(true);setError("");try{
    const blob=await api.downloadGoogleMapsExcel(active);
    const url=window.URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="columbus-leads-google-maps.xlsx";document.body.appendChild(a);a.click();a.remove();window.URL.revokeObjectURL(url);
    setNotice("Google Maps Excel workbook downloaded.");
  }catch(e){setError(e.message);}finally{setMapsBusy(false);}};
  const purchase=async(pack)=>{
    setPurchaseBusy(pack.id);setPurchaseError("");
    try{
      const loaded=await loadRazorpay();
      if(!loaded)throw new Error("Razorpay Checkout could not load. Please check your connection.");
      const order=await api.createGlobalLeadCreditOrder(pack.id);
      const checkout=new window.Razorpay({
        key:order.key_id,amount:order.amount,currency:order.currency,name:order.name||"FlowBot",
        description:order.description,order_id:order.order_id,prefill:order.prefill||{},theme:{color:"#059669"},
        handler:async response=>{
          try{
            const verified=await api.verifyGlobalLeadCreditPayment({
              razorpay_payment_id:response.razorpay_payment_id,
              razorpay_order_id:response.razorpay_order_id,
              razorpay_signature:response.razorpay_signature,
            });
            if(!verified.success)throw new Error("Payment could not be verified.");
            await refresh();
            setNotice((verified.credits_added||pack.leads)+" lead credits added successfully.");
            setPurchaseOpen(false);
          }catch(e){setPurchaseError(e.message+" If money was debited, contact FlowBot support with your Razorpay payment ID.");}
          finally{setPurchaseBusy("");}
        },
        modal:{ondismiss:()=>setPurchaseBusy("")},
      });
      checkout.on("payment.failed",event=>{setPurchaseBusy("");setPurchaseError(event?.error?.description||"Payment failed. Please try again.");});
      checkout.open();
    }catch(e){setPurchaseBusy("");setPurchaseError(e.message);}
  };
  const jobAction=async(action)=>{setBusy(action);setError("");setNotice("");try{await api[action](active);await open(active);await refresh();setNotice(action==="pauseGlobalLeadCampaign"?"Research paused; checkpoint saved.":action==="resumeGlobalLeadCampaign"?"Research resumed from its saved checkpoint.":"Research stopped permanently; already saved leads are retained.");}catch(e){setError(e.message);}finally{setBusy("");}};
  return <div className="fbw-page" style={{maxWidth:1320,margin:"0 auto",paddingBottom:36}}>
    <div style={{position:"relative",overflow:"hidden",borderRadius:20,padding:"26px 28px",marginBottom:18,background:"linear-gradient(120deg,#073b2b 0%,#0b6546 58%,#13845a 100%)",color:"#fff",boxShadow:"0 12px 32px rgba(8,75,49,.16)"}}>
      <div style={{position:"absolute",width:220,height:220,borderRadius:"50%",right:-55,top:-105,background:"rgba(255,255,255,.08)"}}/>
      <div style={{position:"relative",display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:18,flexWrap:"wrap"}}>
        <div style={{maxWidth:720,flex:"1 1 420px"}}>
          <div style={{fontSize:10,fontWeight:850,letterSpacing:1.5,textTransform:"uppercase",color:"#b7e6cf"}}>COLUMBUS LEADS · BY FLOWBOT</div>
          <h1 style={{fontSize:26,lineHeight:1.2,fontWeight:900,letterSpacing:-.6,margin:"9px 0 7px"}}>Find the right businesses. Grow with confidence.</h1>
          <p style={{fontSize:12,lineHeight:1.7,color:"#d8eee2",margin:0,maxWidth:590}}>Create a campaign around your ideal customers, discover relevant businesses, and export the leads you need — all in one place.</p>
        </div>
        <div className="fbw-auth-actions">
          {user&&!/login required|unauthorized|authentication required/i.test(error)?<>
            <div className="fbw-account-pill" title={user.email||user.name||"Signed in"}>
              <span className="fbw-account-avatar">{(user.name||user.email||"U").trim().charAt(0).toUpperCase()}</span>
              <span className="fbw-account-copy">
                <span className="fbw-account-caption">SIGNED IN</span>
                <span className="fbw-account-name">{user.name||user.email||"Your account"}</span>
              </span>
              <span className="fbw-online-indicator" aria-label="Online"/>
            </div>
            <button type="button" className="fbw-logout-button" onClick={handleLogout}>
              <svg aria-hidden="true" viewBox="0 0 20 20" width="15" height="15" fill="none"><path d="M8 3.5H4.75A1.75 1.75 0 0 0 3 5.25v9.5c0 .97.78 1.75 1.75 1.75H8M11.5 6l4 4-4 4M15.5 10h-8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
              <span>Log out</span>
            </button>
          </>:<button type="button" className="fbw-login-button" onClick={()=>setAuthOpen(true)}><span>Log in</span><span aria-hidden="true">→</span></button>}
        </div>
      </div>
    </div>
    {quota&&<div style={{...card,marginBottom:16,display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap",boxShadow:"0 4px 18px rgba(20,50,30,.04)"}}>
      <div><div style={{fontSize:12,fontWeight:800}}>Your lead credits</div>
        {quota.unlimited?<div style={{fontSize:11,color:"#66756b",marginTop:4}}>FlowBot admin account</div>:<div style={{fontSize:11,color:"#66756b",marginTop:4}}>{quota.used} used · {quota.limit} purchased in total</div>}
        <div style={{fontSize:13,fontWeight:850,color:"#176b46",marginTop:5}}>{quota.unlimited?"Unlimited lead credits":`${quota.remaining} credits available`}</div></div>
      {!quota.unlimited&&<button className="fbw-primary" type="button" onClick={()=>{setPurchaseError("");setPurchaseOpen(true);}}>＋ Purchase more leads</button>}
    </div>}
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,340px),1fr))",gap:16,alignItems:"stretch"}}>
      <section style={{...card,padding:22,boxShadow:"0 6px 24px rgba(20,50,30,.045)"}}>
        <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:7}}><span style={{width:34,height:34,borderRadius:10,display:"grid",placeItems:"center",background:"#e8f5ed",color:"#087447",fontSize:17}}>＋</span><div><div style={{fontSize:16,fontWeight:850,color:"#173b29"}}>Create a campaign</div><div style={{fontSize:10,color:"#87958c",marginTop:2}}>Tell us who you want to reach</div></div></div>
        <p style={{fontSize:11,color:"#78877d",lineHeight:1.65,margin:"0 0 16px"}}>Choose your target markets and describe your ideal leads. You can refine the details before launching.</p>
        <label style={{display:"block",fontSize:11,fontWeight:750,marginBottom:6}}>Target countries</label>
        <textarea value={countries} onChange={e=>setCountries(e.target.value)} rows={2} placeholder="India, USA, Germany, France…" style={field}/>
        <label style={{display:"block",fontSize:11,fontWeight:750,margin:"13px 0 6px"}}>SOP / ideal lead description</label>
        <textarea value={sop} onChange={e=>setSop(e.target.value)} rows={5} placeholder="Find independent small and medium manufacturing businesses that may need workflow automation. Prioritise companies with an active website and public business contact email. Exclude large multinational corporations…" style={field}/>
        <div style={{display:"flex",gap:12,alignItems:"center",marginTop:13,flexWrap:"wrap"}}>
          <label style={{fontSize:11,fontWeight:750}}>Target leads</label><input type="number" min="1" max={maxTargetCount} step="1" value={targetCount} onChange={e=>{const value=e.target.value;if(value===""){setTargetCount("");return;}setTargetCount(String(Math.min(maxTargetCount,Math.max(1,Math.floor(Number(value)||1)))));}} style={{...field,width:110}}/>
          <button className="fbw-primary" disabled={busy==="create"||!sop.trim()||!countries.trim()||(quota&&quota.remaining<=0)} onClick={create}>{quota&&quota.remaining<=0?"No credits left — purchase more":busy==="create"?"Creating…":"Create mission →"}</button>
        </div>
      </section>
      <section style={{...card,padding:22,boxShadow:"0 6px 24px rgba(20,50,30,.045)"}}>
        <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:7}}><span style={{width:34,height:34,borderRadius:10,display:"grid",placeItems:"center",background:"#eef2ff",color:"#4f46e5",fontSize:16}}>✦</span><div><div style={{fontSize:16,fontWeight:850,color:"#173b29"}}>Build your lead SOP</div><div style={{fontSize:10,color:"#87958c",marginTop:2}}>Optional: get a tailored research plan</div></div></div>
        <p style={{fontSize:11,color:"#78867d",lineHeight:1.6,margin:"0 0 13px"}}>Add your requirements below. Columbus Leads will attach them to the research prompt so you can copy everything into ChatGPT.</p>
        <label htmlFor="lead-agent-requirements" style={{display:"block",fontSize:11,fontWeight:750,marginBottom:6}}>Your requirements</label>
        <textarea id="lead-agent-requirements" value={requirements} onChange={e=>{setRequirements(e.target.value);setPromptCopied(false);}} rows={7} placeholder="Describe what you sell, your ideal customers, target industries, countries, company size, exclusions, useful signals, or any other requirements…" style={{...field,minHeight:150,resize:"vertical"}}/>
        <p style={{fontSize:10,color:"#89958d",lineHeight:1.5,margin:"6px 0 0"}}>Add detailed requirements to help ChatGPT build the best SOP for your lead research.</p>
        <button type="button" className="fbw-primary" style={{width:"100%",marginTop:12}} onClick={copyAgentPrompt}>{promptCopied?"✓ Prompt copied":"Copy prompt for ChatGPT ↗"}</button>
        <p style={{fontSize:10,color:"#89958d",lineHeight:1.6,margin:"10px 0 0"}}>This prompt only creates an actionable SOP from your request. ChatGPT must not browse, search for businesses, collect contacts, or perform lead research. Columbus Leads handles the actual research separately.</p>
      </section>
    </div>
    {error&&<div role="alert" style={{marginTop:12,padding:13,borderRadius:11,background:/login required|unauthorized|authentication required/i.test(error)?"#fff8e8":"#fff1f0",border:"1px solid "+(/login required|unauthorized|authentication required/i.test(error)?"#f3dfad":"#f5d2ce"),color:/login required|unauthorized|authentication required/i.test(error)?"#805b12":"#a12c24",fontSize:11,display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
      <span>{error}</span>
      {/login required|unauthorized|authentication required/i.test(error)&&<button type="button" onClick={()=>setAuthOpen(true)} style={{border:0,borderRadius:8,background:"#0b7650",color:"#fff",padding:"9px 14px",fontSize:11,fontWeight:850,cursor:"pointer"}}>Log in to continue →</button>}
    </div>}
    {authOpen&&<AuthPage modal onAuth={handleAuth} onClose={()=>setAuthOpen(false)}/>} 
    {purchaseOpen&&<div role="dialog" aria-modal="true" aria-label="Purchase more leads" onClick={e=>{if(e.target===e.currentTarget&&!purchaseBusy)setPurchaseOpen(false);}} style={{position:"fixed",inset:0,zIndex:10000,background:"rgba(15,23,42,.58)",display:"grid",placeItems:"center",padding:16}}>
      <div style={{width:"min(620px,100%)",background:"#fff",borderRadius:18,padding:22,boxShadow:"0 24px 80px #0003",maxHeight:"90vh",overflowY:"auto"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}>
          <div><div style={{fontSize:19,fontWeight:850,color:"#17301f"}}>Purchase more leads</div><div style={{fontSize:11,color:"#738078",marginTop:4}}>One-time payment · Credits never expire</div></div>
          <button type="button" className="fbw-secondary" disabled={!!purchaseBusy} onClick={()=>setPurchaseOpen(false)}>✕</button>
        </div>
        {purchaseError&&<div role="alert" style={{marginTop:14,padding:10,borderRadius:9,background:"#fff1f0",color:"#a12c24",fontSize:11}}>{purchaseError}</div>}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:12,marginTop:18}}>
          {[{id:"leads_200",price:100,leads:200,label:"200-lead pack"},{id:"leads_1200",price:500,leads:1200,label:"1,200-lead pack",popular:true}].map(pack=><div key={pack.id} style={{position:"relative",border:pack.popular?"2px solid #059669":"1px solid #dce8e0",borderRadius:13,padding:16,background:pack.popular?"#f2fbf6":"#fff"}}>
            {pack.popular&&<span style={{position:"absolute",right:10,top:10,fontSize:9,fontWeight:850,color:"#047857",background:"#d1fae5",padding:"4px 7px",borderRadius:20}}>BEST VALUE</span>}
            <div style={{fontSize:11,color:"#738078",fontWeight:750}}>{pack.label}</div>
            <div style={{fontSize:27,fontWeight:900,color:"#17301f",marginTop:8}}>₹{pack.price}</div>
            <div style={{fontSize:17,fontWeight:850,color:"#047857",marginTop:3}}>{pack.leads.toLocaleString("en-IN")} leads</div>
            <div style={{fontSize:10,color:"#738078",marginTop:5}}>₹{(pack.price/pack.leads).toFixed(2)} per lead</div>
            <button type="button" className="fbw-primary" disabled={!!purchaseBusy} style={{width:"100%",marginTop:16}} onClick={()=>purchase(pack)}>{purchaseBusy===pack.id?"Opening checkout…":"Buy "+pack.leads.toLocaleString("en-IN")+" leads"}</button>
          </div>)}
        </div>
        <div style={{fontSize:10,color:"#87938a",lineHeight:1.6,marginTop:14}}>Credits are added only after Razorpay payment verification. Each new unique lead saved uses one credit. Duplicate leads do not consume another credit.</div>
      </div>
    </div>}
    {notice&&<div style={{marginTop:12,padding:12,borderRadius:9,background:"#eef6f0",color:"#285b3c",fontSize:11}}>{notice}</div>}
    <style>{`
      .fbw-auth-actions { display:flex; align-items:center; justify-content:flex-end; gap:10px; flex-wrap:wrap; margin-left:auto; }
      .fbw-account-pill { display:flex; align-items:center; gap:10px; min-width:0; max-width:230px; padding:7px 13px 7px 8px; border:1px solid rgba(255,255,255,.24); border-radius:15px; background:linear-gradient(135deg,rgba(255,255,255,.17),rgba(255,255,255,.08)); box-shadow:inset 0 1px 0 rgba(255,255,255,.16),0 8px 22px rgba(0,0,0,.08); backdrop-filter:blur(14px); }
      .fbw-account-avatar { width:32px; height:32px; flex:0 0 32px; display:grid; place-items:center; border-radius:11px; color:#075b3c; background:linear-gradient(145deg,#eafff1,#a7f3c5); font-size:13px; font-weight:900; box-shadow:0 2px 8px rgba(0,0,0,.12); }
      .fbw-account-copy { display:flex; flex-direction:column; gap:2px; min-width:0; }
      .fbw-account-caption { color:rgba(231,255,240,.72); font-size:8px; font-weight:850; letter-spacing:1.25px; line-height:1; }
      .fbw-account-name { overflow:hidden; color:#fff; font-size:11px; font-weight:800; text-overflow:ellipsis; white-space:nowrap; }
      .fbw-online-indicator { width:7px; height:7px; flex:0 0 7px; margin-left:3px; border-radius:50%; background:#86efac; box-shadow:0 0 0 4px rgba(134,239,172,.14),0 0 12px rgba(134,239,172,.7); }
      .fbw-logout-button,.fbw-login-button { min-height:42px; display:inline-flex; align-items:center; justify-content:center; gap:9px; padding:0 16px; border-radius:13px; font:800 11px/1 inherit; letter-spacing:.1px; cursor:pointer; transition:transform .18s ease,box-shadow .18s ease,background .18s ease,border-color .18s ease; }
      .fbw-logout-button { border:1px solid rgba(255,255,255,.34); color:#fff; background:linear-gradient(135deg,rgba(255,255,255,.2),rgba(255,255,255,.09)); box-shadow:inset 0 1px 0 rgba(255,255,255,.16),0 7px 18px rgba(0,0,0,.1); backdrop-filter:blur(12px); }
      .fbw-logout-button:hover { transform:translateY(-2px); border-color:rgba(255,255,255,.58); background:rgba(255,255,255,.22); box-shadow:0 11px 24px rgba(0,0,0,.16); }
      .fbw-login-button { border:1px solid rgba(255,255,255,.7); color:#075b3c; background:linear-gradient(135deg,#fff,#e9fff1); box-shadow:0 9px 24px rgba(0,0,0,.15),inset 0 1px 0 #fff; }
      .fbw-login-button:hover { transform:translateY(-2px); background:#fff; box-shadow:0 13px 28px rgba(0,0,0,.2); }
      .fbw-logout-button:focus-visible,.fbw-login-button:focus-visible { outline:3px solid rgba(187,247,208,.8); outline-offset:3px; }
      @media (max-width:560px) { .fbw-auth-actions { width:100%; justify-content:flex-start; margin-left:0; } .fbw-account-pill { max-width:min(230px,calc(100vw - 190px)); } }
      @keyframes fbw-spin { to { transform: rotate(360deg); } }
      @keyframes fbw-shimmer { 0% { background-position: 180% 0; } 100% { background-position: -80% 0; } }
      .fbw-loader-line { height: 12px; border-radius: 8px; background: linear-gradient(90deg,#edf2ee 25%,#f8fbf8 45%,#edf2ee 65%); background-size: 220% 100%; animation: fbw-shimmer 1.35s ease-in-out infinite; }
      .fbw-loader-spinner { width: 18px; height: 18px; border: 2px solid #dcebe1; border-top-color: #07804d; border-radius: 50%; animation: fbw-spin .75s linear infinite; flex: 0 0 auto; }
    `}</style>
    <div className="fbw-section-head"><div><h3>Your research missions</h3><p>Your campaigns, progress and collected leads.</p></div><button className="fbw-secondary" disabled={listLoading} onClick={()=>refresh().catch(e=>setError(e.message))}>{listLoading?"Loading…":"↻ Refresh"}</button></div>
    <div className="fbw-list" aria-busy={listLoading||busy==="load"}>
      {campaigns.map(c=><button key={c.id} className="fbw-list-row" disabled={busy==="load"} aria-current={active===c.id?"true":undefined} onClick={()=>open(c.id)} style={{opacity:busy==="load"&&active!==c.id?0.65:1}}>
        <span className="fbw-bot-mark">◎</span><span className="fbw-list-main"><b>{c.name}</b><small>{(c.countries||[]).join(", ")} · {c.status}</small></span>
        <span className="fbw-status">{active===c.id&&busy==="load"?"OPENING…":c.status.toUpperCase()}</span><span>{active===c.id&&busy==="load"?<span className="fbw-loader-spinner" style={{display:"inline-block",verticalAlign:"middle"}}/>:"→"}</span>
      </button>)}
      {listLoading&&!campaigns.length&&<div style={{padding:18,display:"grid",gap:12}} role="status" aria-label="Loading campaigns"><div className="fbw-loader-line" style={{width:"46%"}}/><div className="fbw-loader-line" style={{width:"78%"}}/><div className="fbw-loader-line" style={{width:"62%"}}/></div>}
      {!listLoading&&!campaigns.length&&<div className="fbw-empty">No missions yet. Create one above.</div>}
    </div>
    {busy==="load"&&!detail&&<section role="status" aria-live="polite" style={{...card,marginTop:16,padding:22,border:"1px solid #dcebe1",background:"linear-gradient(145deg,#ffffff,#f7fbf8)"}}>
      <div style={{display:"flex",alignItems:"center",gap:11,marginBottom:20}}><span className="fbw-loader-spinner"/><div><div style={{fontSize:14,fontWeight:850,color:"#173b29"}}>Opening your campaign</div><div style={{fontSize:11,color:"#829087",marginTop:3}}>Loading progress and saved leads…</div></div></div>
      <div style={{display:"grid",gap:11}}><div className="fbw-loader-line" style={{width:"42%",height:18}}/><div className="fbw-loader-line" style={{width:"68%"}}/><div className="fbw-loader-line" style={{width:"100%",height:76,borderRadius:12}}/><div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}><div className="fbw-loader-line" style={{height:66,borderRadius:10}}/><div className="fbw-loader-line" style={{height:66,borderRadius:10}}/></div><div className="fbw-loader-line" style={{height:110,borderRadius:10}}/></div>
    </section>}
    {detail&&<section style={{...card,marginTop:16}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}><div><div style={{fontSize:16,fontWeight:850}}>{detail.campaign.name}</div><div style={{fontSize:10,color:"#87938a",marginTop:4}}>{detail.campaign.countries.join(", ")}</div></div><button className="fbw-secondary" disabled={!!busy} onClick={()=>open(active,leadPage)}>Refresh progress</button><div className="fbw-actions" style={{margin:0,flexWrap:"wrap"}}><button className="fbw-secondary" disabled={!!busy} onClick={plan}>{busy==="plan"?"Preparing…":"Prepare campaign"}</button><button className="fbw-primary" disabled={!!busy||!detail.campaign.plan?.countries?.length||["queued","running","paused"].includes(detail.campaign.status)} onClick={run}>{busy==="run"?"Queueing…":"Find leads →"}</button>{["queued","running"].includes(detail.campaign.status)?<><button className="fbw-secondary" disabled={!!busy} onClick={()=>jobAction("pauseGlobalLeadCampaign")}>Pause</button><button className="fbw-secondary" disabled={!!busy} onClick={()=>jobAction("cancelGlobalLeadCampaign")}>Stop</button></>:detail.campaign.status==="paused"?<><button className="fbw-primary" disabled={!!busy} onClick={()=>jobAction("resumeGlobalLeadCampaign")}>Resume</button><button className="fbw-secondary" disabled={!!busy} onClick={()=>jobAction("cancelGlobalLeadCampaign")}>Stop</button></>:null}</div></div>
      <div style={{marginTop:16,padding:15,borderRadius:12,background:"#f5faf7",border:"1px solid #e3efe7"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10}}><div style={{fontSize:12,fontWeight:800,color:"#234b34"}}>Campaign progress</div><span style={{fontSize:10,fontWeight:800,color:"#087447",textTransform:"capitalize"}}>{detail.campaign.status}</span></div>
        <div style={{height:7,borderRadius:10,background:"#e2ebe5",overflow:"hidden",marginTop:11}}><div style={{height:"100%",width:`${detail.campaign.progress?.totalTasks?Math.min(100,Math.round((detail.campaign.progress.completedTasks||0)/detail.campaign.progress.totalTasks*100)):detail.campaign.status==="done"?100:0}%`,background:"linear-gradient(90deg,#0b8755,#42b883)",borderRadius:10,transition:"width .3s"}}/></div>
        <div style={{fontSize:10,color:"#819087",marginTop:7}}>Your campaign status and saved results will appear here.</div>
      </div>
      <div className="fbw-grid fbw-grid-2" style={{marginTop:16}}>
        <div style={{background:"#f7faf8",borderRadius:10,padding:13}}><div style={{fontSize:10,color:"#87938a"}}>Leads discovered</div><div style={{fontSize:23,fontWeight:850}}>{detail.leadCount??detail.leads?.length??0}</div></div>
        <div style={{background:"#f7faf8",borderRadius:10,padding:13}}><div style={{fontSize:10,color:"#87938a"}}>Public emails on this page</div><div style={{fontSize:23,fontWeight:850}}>{detail.leads?.filter(x=>x.email).length||0}</div></div>
      </div>
      <div className="fbw-section-head"><div><h3>{buyerMode?"Buyer-intent discoveries":"Discovered leads"}</h3><p>{buyerMode?"Public posts and search evidence showing explicit property-buying intent. Personal phone numbers and emails are not collected.":"Public-source leads with source evidence and contact provenance."}</p></div>{!buyerMode&&<button className="fbw-primary" disabled={leadsExportBusy||!(detail.leadCount||0)} onClick={downloadLeadsExcel}>{leadsExportBusy?"Preparing…":"↓ Download Excel"}</button>}{buyerMode&&<button className="fbw-primary" disabled={buyerExportBusy||!(detail.leads||[]).some(l=>l.evidence?.entityType==="individual_buyer_intent")} onClick={downloadBuyerExcel}>{buyerExportBusy?"Preparing…":"Download buyer Excel"}</button>}{detail.mapsExport&&<button className="fbw-primary" disabled={mapsBusy} onClick={downloadMapsExcel}>{mapsBusy?"Preparing…":`Download Google Maps Excel (${detail.mapsExport.row_count})`}</button>}</div>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:10,minWidth:1050}}><thead><tr style={{textAlign:"left",color:"#87938a"}}>{(buyerMode?["Buyer enquiry","Country","Source page","Intent score","Evidence"]:["Lead name","Country","Website","Public email","Public phone","Decision maker","Designation","Decision maker public email","Decision maker public phone","Decision maker social","Address evidence","Social profiles","Source","Google Search"]).map(x=><th key={x} style={{padding:9,borderBottom:"1px solid #e8eee9"}}>{x}</th>)}</tr></thead><tbody>{(detail.leads||[]).map(l=><tr key={l.id}>{(buyerMode?[l.business_name,l.country_code,l.source_url,l.score,`${l.evidence?.title||""} ${l.evidence?.snippet||l.evidence?.pageEvidence||""}`]:[l.business_name,l.country_code,l.website,l.email||"Not found",l.phone||"Not found",(l.evidence?.decisionMakers||[]).map(x=>x.name).filter(Boolean).join("; ")||"Not found",(l.evidence?.decisionMakers||[]).map(x=>x.title).filter(Boolean).join("; ")||"Not found",(l.evidence?.decisionMakers||[]).map(x=>x.publicEmail).filter(Boolean).join("; ")||"Not found",(l.evidence?.decisionMakers||[]).map(x=>x.publicPhone).filter(Boolean).join("; ")||"Not found",(l.evidence?.decisionMakers||[]).map(x=>x.socialProfile).filter(Boolean).join("; ")||"Not found",(l.evidence?.addressEvidence||[]).join(" | ")||"Not found",(l.evidence?.socials||[]).join(", ")||"Not found",l.source_name,l.evidence?.googleSearchUrl||""]).map((x,i)=><td key={i} style={{padding:9,borderBottom:"1px solid #f0f3f0",maxWidth:220,overflowWrap:"anywhere"}}>{buyerMode&&i===2&&l.source_url?<a href={l.source_url} target="_blank" rel="noreferrer" style={{color:"#176b46"}}>Open source ↗</a>:!buyerMode&&i===2&&l.website?<a href={l.website} target="_blank" rel="noreferrer" style={{color:"#176b46"}}>{l.website}</a>:!buyerMode&&i===2&&!l.website?"No official website":!buyerMode&&i===9&&(l.evidence?.decisionMakers||[]).some(x=>x.socialProfile)?(l.evidence.decisionMakers||[]).filter(x=>x.socialProfile).map(x=><div key={x.socialProfile}><a href={x.socialProfile} target="_blank" rel="noreferrer" style={{color:"#176b46"}}>{x.socialProfile}</a></div>):!buyerMode&&i===11&&l.evidence?.socials?.length?l.evidence.socials.map(url=><div key={url}><a href={url} target="_blank" rel="noreferrer" style={{color:"#176b46"}}>{url}</a></div>):!buyerMode&&i===13&&l.evidence?.googleSearchUrl?<a href={l.evidence.googleSearchUrl} target="_blank" rel="noreferrer" style={{color:"#176b46"}}>Open Google ↗</a>:x}</td>)}</tr>)}{!detail.leads?.length&&<tr><td colSpan={buyerMode?"5":"14"} style={{padding:20,textAlign:"center",color:"#89958d"}}>No leads yet. Prepare your campaign and start finding leads.</td></tr>}</tbody></table></div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",marginTop:12}}>
        <span style={{fontSize:10,color:"#829087"}}>Showing {detail.leads?.length||0} of {(detail.leadCount||0).toLocaleString("en-IN")} saved leads · Page {detail.leadPage||leadPage}</span>
        <div style={{display:"flex",gap:8}}>
          <button className="fbw-secondary" disabled={!!busy||leadPage<=1} onClick={()=>open(active,leadPage-1)}>← Previous</button>
          <button className="fbw-secondary" disabled={!!busy||leadPage*200>=(detail.leadCount||0)} onClick={()=>open(active,leadPage+1)}>Next →</button>
        </div>
      </div>

    </section>}
  </div>;
}
