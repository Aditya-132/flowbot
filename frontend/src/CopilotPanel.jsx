import React from "react";
export default function CopilotPanel({open,onClose,tab,setTab,draft,onApply,onDiscard,report,onCheck,history,onCheckpoint,onRestore,onArrange}) {
  if (!open) return null;
  const tabs = ["plan","debug","tests","optimize","history"];
  return <div style={{position:"fixed",inset:0,zIndex:1000,background:"#0f172a66",display:"grid",placeItems:"center"}} onClick={onClose}>
    <section style={{background:"#fff",borderRadius:16,padding:18,width:"min(680px,94vw)",maxHeight:"85vh",overflow:"auto"}} onClick={e=>e.stopPropagation()}>
      <header style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><b>FlowBot AI Copilot</b><button onClick={onClose}>Close</button></header>
      <nav style={{display:"flex",gap:6,flexWrap:"wrap",margin:"14px 0"}}>{tabs.map(t=><button key={t} onClick={()=>{setTab(t);if(t!=="plan"&&t!=="history")onCheck();}}>{t}</button>)}</nav>
      {tab==="plan" && (draft ? <div><b>Draft ready</b><p>{draft.reply}</p><p>{draft.flow.nodes.length} blocks · {draft.flow.edges.length} connections</p><button onClick={onDiscard}>Discard</button><button onClick={onApply}>Apply to canvas</button></div> : <p>Use AI Builder to create or edit a workflow. Review its draft here before applying.</p>)}
      {tab==="debug" && <div><button onClick={onCheck}>Run diagnostics</button>{(report?.report?.report?.issues||[]).map((x,i)=><p key={i}>{x.severity}: {x.message}</p>)}</div>}
      {tab==="tests" && <div><button onClick={onCheck}>Check output paths</button>{(report?.tests||[]).map((x,i)=><p key={i}>{x.node.type} output {x.port+1}: {x.connected?"connected":"not connected"}</p>)}</div>}
      {tab==="optimize" && <div><button onClick={onCheck}>Analyze workflow</button>{(report?.suggestions||[]).map((x,i)=><p key={i}>{x.node.type}: {x.message}</p>)}<button onClick={onArrange}>Auto-arrange canvas</button></div>}
      {tab==="history" && <div><button onClick={onCheckpoint}>Save checkpoint</button>{history.map(v=><p key={v.id}>{v.label} · {new Date(v.at).toLocaleString()} <button onClick={()=>onRestore(v)}>Restore</button></p>)}</div>}
      <small>Checks are structural dry-runs. Version history is held in this browser session.</small>
    </section>
  </div>;
}