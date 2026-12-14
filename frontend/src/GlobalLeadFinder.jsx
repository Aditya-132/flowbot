import React from "react";
import { api } from "./api.js";

const card={background:"#fff",border:"1px solid #e5ebe6",borderRadius:14,padding:18};
const field={width:"100%",boxSizing:"border-box",border:"1px solid #dce5df",borderRadius:9,padding:"11px 12px",font:"12px/1.5 inherit",color:"#24382b",background:"#fff"};
export default function GlobalLeadFinder(){
  const [countries,setCountries]=React.useState("India, United States, United Kingdom, Germany");
  const [sop,setSop]=React.useState("");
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
  const maxTargetCount=quota?.plan==="free"?Math.max(1,Math.min(20,Number(quota.remaining)||0)):10000;
  React.useEffect(()=>{if(quota?.plan==="free")setTargetCount(current=>Math.min(Number(current)||1,Math.max(1,Number(quota.remaining)||1)));},[quota?.plan,quota?.remaining]);
  const buyerMode=/\b(flat|flats|apartment|apartments|2bhk|3bhk|property|properties|home buyer|house buyer|buy a home|buying a home|purchase a flat|real estate buyer)\b/i.test(detail?.campaign?.sop||sop);
  const refresh=async()=>{const r=await api.globalLeadCampaigns();setCampaigns(r.campaigns||[]);setQuota(r.quota||null);};
  React.useEffect(()=>{refresh().catch(e=>setError(e.message));},[]);
  const open=async id=>{setBusy("load");setError("");try{const d=await api.globalLeadCampaign(id);setActive(id);setDetail(d);if(d.quota)setQuota(d.quota);}catch(e){setError(e.message);}finally{setBusy("");}};
  const create=async()=>{setBusy("create");setError("");setNotice("");try{
    const safeTarget=Math.min(Number(targetCount)||1,quota?.remaining??(Number(targetCount)||1));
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
  const jobAction=async(action)=>{setBusy(action);setError("");setNotice("");try{await api[action](active);await open(active);await refresh();setNotice(action==="pauseGlobalLeadCampaign"?"Research paused; checkpoint saved.":action==="resumeGlobalLeadCampaign"?"Research resumed from its saved checkpoint.":"Research stopped permanently; already saved leads are retained.");}catch(e){setError(e.message);}finally{setBusy("");}};
  return <div className="fbw-page" style={{maxWidth:1320}}>
    {quota&&<div style={{...card,marginBottom:14,display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}>
      <div><div style={{fontSize:12,fontWeight:800}}>Global Lead Finder quota · {String(quota.plan||"free").toUpperCase()}</div>
        <div style={{fontSize:11,color:"#66756b",marginTop:4}}>{quota.used} / {quota.limit} leads used · {quota.resetsDaily?"Resets daily":"Lifetime allowance"}</div></div>
      <div style={{fontSize:13,fontWeight:800,color:quota.remaining>0?"#176b46":"#a12c24"}}>{quota.remaining} remaining</div>
    </div>}
    <div className="fbw-callout"><b>Autonomous, general-purpose lead intelligence</b><span>Describe any product, service or ideal customer. The Sarvam-powered agent reasons about who may need it now, discovers promising audience segments, chooses relevant country-specific sources and records evidence. It is not limited to businesses or real estate.</span></div>
    <div style={{display:"grid",gridTemplateColumns:"minmax(0,1.1fr) minmax(260px,.9fr)",gap:14,alignItems:"start"}}>
      <section style={card}>
        <div style={{fontSize:15,fontWeight:800,marginBottom:5}}>Create a research mission</div>
        <p style={{fontSize:11,color:"#859188",lineHeight:1.6,margin:"0 0 14px"}}>Start with countries. The agent decides which registries, MSME portals, procurement sources and public business sources are relevant.</p>
        <label style={{display:"block",fontSize:11,fontWeight:750,marginBottom:6}}>Target countries</label>
        <textarea value={countries} onChange={e=>setCountries(e.target.value)} rows={2} placeholder="India, USA, Germany, France…" style={field}/>
        <label style={{display:"block",fontSize:11,fontWeight:750,margin:"13px 0 6px"}}>SOP / ideal lead description</label>
        <textarea value={sop} onChange={e=>setSop(e.target.value)} rows={5} placeholder="Find independent small and medium manufacturing businesses that may need workflow automation. Prioritise companies with an active website and public business contact email. Exclude large multinational corporations…" style={field}/>
        <div style={{display:"flex",gap:12,alignItems:"center",marginTop:13,flexWrap:"wrap"}}>
          <label style={{fontSize:11,fontWeight:750}}>Target leads</label><input type="number" min="1" max={maxTargetCount} step="1" value={targetCount} onChange={e=>{const value=e.target.value;if(value===""){setTargetCount("");return;}setTargetCount(String(Math.min(maxTargetCount,Math.max(1,Math.floor(Number(value)||1)))));}} style={{...field,width:110}}/>{quota?.plan==="free"&&<span style={{fontSize:10,color:"#66756b"}}>Free plan: max 20 lifetime leads · {quota.remaining} remaining</span>}
          <button className="fbw-primary" disabled={busy==="create"||!sop.trim()||!countries.trim()||(quota&&quota.remaining<=0)} onClick={create}>{quota&&quota.remaining<=0?"Lead quota reached":busy==="create"?"Creating…":"Create mission →"}</button>
        </div>
      </section>
      <section style={card}>
        <div style={{fontSize:14,fontWeight:800,marginBottom:10}}>How the agent works</div>
        {["Understand the offer and ideal customer","Generate non-obvious customer/audience hypotheses","Explain why each segment may need it now","Choose sources for each audience and country","Check access method and source restrictions","Find and qualify leads using public evidence","Deduplicate, score and report contact provenance"].map((x,i)=><div key={x} style={{display:"flex",gap:9,alignItems:"flex-start",padding:"8px 0",borderBottom:"1px solid #f0f3f0"}}><span style={{width:21,height:21,borderRadius:7,background:"#edf5ef",color:"#176b46",display:"grid",placeItems:"center",fontSize:10,fontWeight:800,flexShrink:0}}>{i+1}</span><span style={{fontSize:11,color:"#58675d",lineHeight:1.5}}>{x}</span></div>)}
        <p style={{fontSize:10,color:"#89958d",lineHeight:1.6,margin:"12px 0 0"}}>Paid providers and outbound email require explicit configuration. Portal terms and access restrictions are respected; a portal appearing in a plan does not mean its records are already accessible.</p>
      </section>
    </div>
    {error&&<div role="alert" style={{marginTop:12,padding:12,borderRadius:9,background:"#fff1f0",color:"#a12c24",fontSize:11}}>{error}</div>}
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
