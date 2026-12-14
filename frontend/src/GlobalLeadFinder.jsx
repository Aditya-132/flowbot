import React from "react";
import { api } from "./api.js";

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
  const [countries,setCountries]=React.useState("India, United States, United Kingdom, Germany");
  const [sop,setSop]=React.useState("");
  const [requirements,setRequirements]=React.useState("");
  const [promptCopied,setPromptCopied]=React.useState(false);
  const copyAgentPrompt=async()=>{
    const prompt=`Act as a careful, evidence-driven B2B lead research strategist and researcher.

My requirements:
${requirements.trim()||"Please ask me for the missing details about my offer, ideal customer, and target markets before researching."}

Follow this workflow:
1. Understand the offer and ideal customer.
2. Generate non-obvious customer/audience hypotheses.
3. Explain why each segment may need the offer now, using concrete buying triggers.
4. Choose relevant sources for each audience and country.
5. Check each source's access method, terms, and restrictions before relying on it. A source appearing in a plan does not mean its records are accessible.
6. Find and qualify leads using public, relevant evidence. Do not bypass logins, paywalls, CAPTCHAs, robots restrictions, or access controls.
7. Deduplicate results, score each lead, and report contact provenance with the source URL and supporting evidence.

For every audience hypothesis, explain the segment, why it is a fit, why now, observable qualification signals, and the best sources by country. Clearly distinguish verified facts from assumptions. Do not invent company details, contact information, or evidence. Prefer official company websites and legitimately accessible public business sources. Respect privacy, portal terms, and source restrictions. Paid providers and outbound email must not be used unless I explicitly configure and authorize them.

Before starting, identify any critical missing information and ask concise clarification questions. Then present a practical research plan and proceed only within the stated requirements.`;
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
  const [active,setActive]=React.useState(null);
  const [detail,setDetail]=React.useState(null);
  const [busy,setBusy]=React.useState("");
  const [error,setError]=React.useState("");
  const [notice,setNotice]=React.useState("");
  const [mapsBusy,setMapsBusy]=React.useState(false);
  const [buyerExportBusy,setBuyerExportBusy]=React.useState(false);
  const [quota,setQuota]=React.useState(null);
  const [purchaseOpen,setPurchaseOpen]=React.useState(false);
  const [purchaseBusy,setPurchaseBusy]=React.useState("");
  const [purchaseError,setPurchaseError]=React.useState("");
  const maxTargetCount=10000;
  const buyerMode=/\b(flat|flats|apartment|apartments|2bhk|3bhk|property|properties|home buyer|house buyer|buy a home|buying a home|purchase a flat|real estate buyer)\b/i.test(detail?.campaign?.sop||sop);
  const refresh=async()=>{const r=await api.globalLeadCampaigns();setCampaigns(r.campaigns||[]);setQuota(r.quota||null);};
  React.useEffect(()=>{refresh().catch(e=>setError(e.message));},[]);
  const open=async id=>{setBusy("load");setError("");try{const d=await api.globalLeadCampaign(id);setActive(id);setDetail(d);if(d.quota)setQuota(d.quota);}catch(e){setError(e.message);}finally{setBusy("");}};
  const create=async()=>{setBusy("create");setError("");setNotice("");try{
    const safeTarget=Math.max(1,Math.min(10000,Number(targetCount)||1));
    const r=await api.createGlobalLeadCampaign({countries: countries.split(/[,;\n]/).map(x=>x.trim()).filter(Boolean),sop,targetCount:safeTarget});
    await refresh();await open(r.campaign.id);setNotice("Campaign created. Next, ask the agent to build its country plan.");
  }catch(e){setError(e.message);}finally{setBusy("");}};
  const plan=async()=>{setBusy("plan");setError("");setNotice("");try{await api.planGlobalLeadCampaign(active);await Promise.all([open(active),refresh()]);setNotice("Country plan saved successfully. Now run discovery to create the background job.");}catch(e){setError(e.message);}finally{setBusy("");}};
  const run=async()=>{setBusy("run");setError("");setNotice("");try{const r=await api.runGlobalLeadCampaign(active);await open(active);await refresh();setNotice(`Research queued in the background (${r.job?.totalTasks||0} tasks). You can close this page; the worker will continue and save checkpoints.`);}catch(e){setError(e.message);}finally{setBusy("");}};
  const downloadBuyerExcel=async()=>{setBuyerExportBusy(true);setError("");try{
    const blob=await api.downloadBuyerIntentExcel(active);
    const url=window.URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="flowbot-buyer-intent.xlsx";document.body.appendChild(a);a.click();a.remove();window.URL.revokeObjectURL(url);
    setNotice("Buyer-intent Excel workbook downloaded.");
  }catch(e){setError(e.message);}finally{setBuyerExportBusy(false);}};
  const downloadMapsExcel=async()=>{setMapsBusy(true);setError("");try{
    const blob=await api.downloadGoogleMapsExcel(active);
    const url=window.URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="flowbot-google-maps.xlsx";document.body.appendChild(a);a.click();a.remove();window.URL.revokeObjectURL(url);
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
  return <div className="fbw-page" style={{maxWidth:1320}}>
    {quota&&<div style={{...card,marginBottom:14,display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}>
      <div><div style={{fontSize:12,fontWeight:800}}>Your lead credits</div>
        {quota.unlimited?<div style={{fontSize:11,color:"#66756b",marginTop:4}}>FlowBot admin account</div>:<div style={{fontSize:11,color:"#66756b",marginTop:4}}>{quota.used} used · {quota.limit} purchased in total</div>}
        <div style={{fontSize:13,fontWeight:850,color:"#176b46",marginTop:5}}>{quota.unlimited?"Unlimited lead credits":`${quota.remaining} credits available`}</div></div>
      {!quota.unlimited&&<button className="fbw-primary" type="button" onClick={()=>{setPurchaseError("");setPurchaseOpen(true);}}>＋ Purchase more leads</button>}
    </div>}
    <div style={{display:"grid",gridTemplateColumns:"minmax(0,1.1fr) minmax(260px,.9fr)",gap:14,alignItems:"start"}}>
      <section style={card}>
        <div style={{fontSize:15,fontWeight:800,marginBottom:5}}>Create a research mission</div>
        <p style={{fontSize:11,color:"#859188",lineHeight:1.6,margin:"0 0 14px"}}>Start with countries. The agent decides which registries, MSME portals, procurement sources and public business sources are relevant.</p>
        <label style={{display:"block",fontSize:11,fontWeight:750,marginBottom:6}}>Target countries</label>
        <textarea value={countries} onChange={e=>setCountries(e.target.value)} rows={2} placeholder="India, USA, Germany, France…" style={field}/>
        <label style={{display:"block",fontSize:11,fontWeight:750,margin:"13px 0 6px"}}>SOP / ideal lead description</label>
        <textarea value={sop} onChange={e=>setSop(e.target.value)} rows={5} placeholder="Find independent small and medium manufacturing businesses that may need workflow automation. Prioritise companies with an active website and public business contact email. Exclude large multinational corporations…" style={field}/>
        <div style={{display:"flex",gap:12,alignItems:"center",marginTop:13,flexWrap:"wrap"}}>
          <label style={{fontSize:11,fontWeight:750}}>Target leads</label><input type="number" min="1" max={maxTargetCount} step="1" value={targetCount} onChange={e=>{const value=e.target.value;if(value===""){setTargetCount("");return;}setTargetCount(String(Math.min(maxTargetCount,Math.max(1,Math.floor(Number(value)||1)))));}} style={{...field,width:110}}/>
          <button className="fbw-primary" disabled={busy==="create"||!sop.trim()||!countries.trim()||(quota&&quota.remaining<=0)} onClick={create}>{quota&&quota.remaining<=0?"No credits left — purchase more":busy==="create"?"Creating…":"Create mission →"}</button>
        </div>
      </section>
      <section style={card}>
        <div style={{fontSize:15,fontWeight:850,marginBottom:5}}>Give this prompt to ChatGPT</div>
        <p style={{fontSize:11,color:"#78867d",lineHeight:1.6,margin:"0 0 13px"}}>Add your requirements below. FlowBot will attach them to the research prompt so you can copy everything into ChatGPT.</p>
        <label htmlFor="lead-agent-requirements" style={{display:"block",fontSize:11,fontWeight:750,marginBottom:6}}>Your requirements</label>
        <textarea id="lead-agent-requirements" value={requirements} onChange={e=>{setRequirements(e.target.value);setPromptCopied(false);}} rows={7} placeholder="Describe what you sell, your ideal customers, target industries, countries, company size, exclusions, useful signals, or any other requirements…" style={{...field,minHeight:150,resize:"vertical"}}/>
        <p style={{fontSize:10,color:"#89958d",lineHeight:1.5,margin:"6px 0 0"}}>Add detailed requirements to help ChatGPT build the best SOP for your lead research.</p>
        <button type="button" className="fbw-primary" style={{width:"100%",marginTop:12}} onClick={copyAgentPrompt}>{promptCopied?"✓ Prompt copied":"Copy prompt for ChatGPT ↗"}</button>
        <p style={{fontSize:10,color:"#89958d",lineHeight:1.6,margin:"10px 0 0"}}>The prompt asks ChatGPT to understand your offer, generate non-obvious audience hypotheses, explain timing, select country-specific sources, check access restrictions, qualify leads using public evidence, and report deduplicated results with contact provenance. Paid providers and outbound email require explicit configuration.</p>
      </section>
    </div>
    {error&&<div role="alert" style={{marginTop:12,padding:12,borderRadius:9,background:"#fff1f0",color:"#a12c24",fontSize:11}}>{error}</div>}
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
    <div className="fbw-section-head"><div><h3>Your research missions</h3><p>Saved country plans, discovery status and lead evidence.</p></div><button className="fbw-secondary" onClick={()=>refresh().catch(e=>setError(e.message))}>Refresh</button></div>
    <div className="fbw-list">{campaigns.map(c=><button key={c.id} className="fbw-list-row" onClick={()=>open(c.id)}><span className="fbw-bot-mark">◎</span><span className="fbw-list-main"><b>{c.name}</b><small>{(c.countries||[]).join(", ")} · {c.status}</small></span><span className="fbw-status">{c.status.toUpperCase()}</span><span>→</span></button>)}{!campaigns.length&&<div className="fbw-empty">No missions yet. Create one above.</div>}</div>
    {detail&&<section style={{...card,marginTop:16}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}><div><div style={{fontSize:16,fontWeight:850}}>{detail.campaign.name}</div><div style={{fontSize:10,color:"#87938a",marginTop:4}}>Status: {detail.campaign.status} · Countries: {detail.campaign.countries.join(", ")}</div></div><button className="fbw-secondary" disabled={!!busy} onClick={()=>open(active)}>Refresh progress</button><div className="fbw-actions" style={{margin:0,flexWrap:"wrap"}}><button className="fbw-secondary" disabled={!!busy} onClick={plan}>{busy==="plan"?"Planning…":"Build / refresh plan"}</button><button className="fbw-primary" disabled={!!busy||!detail.campaign.plan?.countries?.length||["queued","running","paused"].includes(detail.campaign.status)} onClick={run}>{busy==="run"?"Queueing…":"Run discovery →"}</button>{["queued","running"].includes(detail.campaign.status)?<><button className="fbw-secondary" disabled={!!busy} onClick={()=>jobAction("pauseGlobalLeadCampaign")}>Pause</button><button className="fbw-secondary" disabled={!!busy} onClick={()=>jobAction("cancelGlobalLeadCampaign")}>Stop</button></>:detail.campaign.status==="paused"?<><button className="fbw-primary" disabled={!!busy} onClick={()=>jobAction("resumeGlobalLeadCampaign")}>Resume</button><button className="fbw-secondary" disabled={!!busy} onClick={()=>jobAction("cancelGlobalLeadCampaign")}>Stop</button></>:null}</div></div>
      <div style={{marginTop:12,padding:12,borderRadius:10,background:"#f7faf8",fontSize:11,color:"#58675d"}}><b>Background worker:</b> {detail.campaign.status} {detail.campaign.progress?.totalTasks?`· ${detail.campaign.progress.completedTasks||0}/${detail.campaign.progress.totalTasks} tasks completed`:""}<div style={{color:"#87938a",marginTop:4}}>Progress and checkpoints are stored in PostgreSQL. Research continues independently of this page when a worker/cron runner is configured.</div></div>
      <div className="fbw-grid fbw-grid-2" style={{marginTop:16}}>
        <div style={{background:"#f7faf8",borderRadius:10,padding:13}}><div style={{fontSize:10,color:"#87938a"}}>Leads discovered</div><div style={{fontSize:23,fontWeight:850}}>{detail.leads?.length||0}</div></div>
        <div style={{background:"#f7faf8",borderRadius:10,padding:13}}><div style={{fontSize:10,color:"#87938a"}}>Public emails found</div><div style={{fontSize:23,fontWeight:850}}>{detail.leads?.filter(x=>x.email).length||0}</div></div>
      </div>
      <div className="fbw-section-head"><div><h3>Country research plan</h3><p>Initial candidate sources selected by the agent.</p></div></div>
      <div style={{background:"#f7faf8",borderRadius:10,padding:12,fontSize:11,color:"#53645a",lineHeight:1.6,marginBottom:12}}><b>Agent reasoning:</b> {detail.campaign.plan?.reasoningSummary||"The agent has not generated a plan yet."}<div style={{marginTop:5,color:"#849087"}}>Planning mode: {detail.campaign.plan?.agentBrain?.mode||"not run"} · Portal entries are candidates until access and terms are verified.</div></div>
      {!!detail.campaign.plan?.targetAudiences?.length&&<><div className="fbw-section-head"><div><h3>Customer hypotheses</h3><p>Who the agent thinks may need this offer, and why now.</p></div></div><div className="fbw-grid fbw-grid-2">{detail.campaign.plan.targetAudiences.map((a,i)=><div key={a.segment||i} style={{border:"1px solid #e7ece8",borderRadius:10,padding:12}}><b style={{fontSize:12}}>{a.segment}</b><p style={{fontSize:10,color:"#58675d",lineHeight:1.6,margin:"7px 0"}}>{a.whyNow}</p>{a.signals?.length>0&&<div style={{fontSize:10,color:"#849087"}}>Signals: {a.signals.join(" · ")}</div>}{a.sourceTypes?.length>0&&<div style={{fontSize:10,color:"#176b46",marginTop:6}}>Sources: {a.sourceTypes.join(", ")}</div>}</div>)}</div></>}
      {!!detail.campaign.plan?.sourceStrategies?.length&&<><div className="fbw-section-head"><div><h3>Source strategy</h3><p>Sources chosen for the customer segments, with access requirements.</p></div></div><div className="fbw-list">{detail.campaign.plan.sourceStrategies.map((s,i)=><div key={s.sourceUrl||s.sourceName||i} className="fbw-list-row" style={{cursor:"default"}}><span className="fbw-bot-mark">◎</span><span className="fbw-list-main"><b>{s.sourceName||s.sourceType}</b><small>{s.rationale} · {s.accessMethod} · {s.permissionRequirement}</small></span>{s.sourceUrl&&<a href={s.sourceUrl} target="_blank" rel="noreferrer">Open ↗</a>}</div>)}</div></>}
      <div className="fbw-grid fbw-grid-2">{(detail.campaign.plan?.countries||[]).map(country=><div key={country.code} style={{border:"1px solid #e7ece8",borderRadius:10,padding:12}}><b style={{fontSize:12}}>{country.name}</b><div style={{fontSize:10,color:"#849087",margin:"4px 0 9px"}}>{country.code} · {country.selectedSources?.length||0} official source candidates</div>{(country.selectedSources||[]).map(s=><div key={s.url} style={{fontSize:10,padding:"5px 0",borderTop:"1px solid #f0f3f0"}}><a href={s.url} target="_blank" rel="noreferrer" style={{color:"#176b46"}}>{s.name} ↗</a><div style={{color:"#8a958d"}}>{s.type}</div></div>)}</div>)}</div>
      <div className="fbw-section-head"><div><h3>{buyerMode?"Buyer-intent discoveries":"Discovered leads"}</h3><p>{buyerMode?"Public posts and search evidence showing explicit property-buying intent. Personal phone numbers and emails are not collected.":"Public-source leads with source evidence and contact provenance."}</p></div>{buyerMode&&<button className="fbw-primary" disabled={buyerExportBusy||!(detail.leads||[]).some(l=>l.evidence?.entityType==="individual_buyer_intent")} onClick={downloadBuyerExcel}>{buyerExportBusy?"Preparing…":"Download buyer Excel"}</button>}{detail.mapsExport&&<button className="fbw-primary" disabled={mapsBusy} onClick={downloadMapsExcel}>{mapsBusy?"Preparing…":`Download Google Maps Excel (${detail.mapsExport.row_count})`}</button>}</div>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:10,minWidth:650}}><thead><tr style={{textAlign:"left",color:"#87938a"}}>{(buyerMode?["Buyer enquiry","Country","Source page","Intent score","Evidence"]:["Lead name","Country","Website","Public email","Public phone","Address evidence","Social profiles","Source","Google Search"]).map(x=><th key={x} style={{padding:9,borderBottom:"1px solid #e8eee9"}}>{x}</th>)}</tr></thead><tbody>{(detail.leads||[]).map(l=><tr key={l.id}>{(buyerMode?[l.business_name,l.country_code,l.source_url,l.score,`${l.evidence?.title||""} ${l.evidence?.snippet||l.evidence?.pageEvidence||""}`]:[l.business_name,l.country_code,l.website,l.email||"Not found",l.phone||"Not found",(l.evidence?.addressEvidence||[]).join(" | ")||"Not found",(l.evidence?.socials||[]).join(", ")||"Not found",l.source_name,l.evidence?.googleSearchUrl||""]).map((x,i)=><td key={i} style={{padding:9,borderBottom:"1px solid #f0f3f0",maxWidth:220,overflowWrap:"anywhere"}}>{buyerMode&&i===2&&l.source_url?<a href={l.source_url} target="_blank" rel="noreferrer" style={{color:"#176b46"}}>Open source ↗</a>:!buyerMode&&i===2&&l.website?<a href={l.website} target="_blank" rel="noreferrer" style={{color:"#176b46"}}>{l.website}</a>:!buyerMode&&i===2&&!l.website?"No official website":!buyerMode&&i===6&&l.evidence?.socials?.length?l.evidence.socials.map(url=><div key={url}><a href={url} target="_blank" rel="noreferrer" style={{color:"#176b46"}}>{url}</a></div>):!buyerMode&&i===8&&l.evidence?.googleSearchUrl?<a href={l.evidence.googleSearchUrl} target="_blank" rel="noreferrer" style={{color:"#176b46"}}>Open Google ↗</a>:x}</td>)}</tr>)}{!detail.leads?.length&&<tr><td colSpan={buyerMode?"5":"9"} style={{padding:20,textAlign:"center",color:"#89958d"}}>No leads yet. Build a plan and run discovery.</td></tr>}</tbody></table></div>
      <div className="fbw-section-head"><div><h3>Agent activity</h3><p>What the agent did and why.</p></div></div>
      <div className="fbw-list">{(detail.events||[]).map((e,i)=><div key={i} className="fbw-list-row" style={{cursor:"default"}}><span className="fbw-bot-mark">✦</span><span className="fbw-list-main"><b>{e.message}</b><small>{e.event_type} · {new Date(e.created_at).toLocaleString()}</small></span></div>)}{!detail.events?.length&&<div className="fbw-empty">Agent events will appear here.</div>}</div>
    </section>}
  </div>;
}
