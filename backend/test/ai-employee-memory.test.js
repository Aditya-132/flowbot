"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const{normalizeMemoryDelta,formatMemoryContext}=require("../ai-employee-memory");
test("normalizes bounded events and rejects sensitive keys",()=>{const r=normalizeMemoryDelta([{key:"Selected Treatment",value:"Laser",status:"selected"},{key:"Selected Treatment",value:"duplicate"},{key:"Appointment Date",value:"Tomorrow",status:"requested"},{key:"",value:"x"},{key:"Payment Secret",value:"secret"}]);assert.deepEqual(r,[{key:"selected_treatment",value:"Laser",status:"selected",kind:"fact"},{key:"appointment_date",value:"Tomorrow",status:"requested",kind:"fact"}]);assert.ok(r.every(x=>x.value.length<=240));});
test("renders status-aware current state and recent events",()=>{const s=formatMemoryContext({current:[{event_key:"treatment",value:"Laser",status:"selected"}],recent:[{event_key:"appointment_date",value:"Saturday",status:"requested"}]});assert.match(s,/treatment: Laser \[selected\]/);assert.match(s,/appointment date → Saturday \[requested\]/);});
test("empty memory adds no prompt context",()=>assert.equal(formatMemoryContext({current:[],recent:[]}),""));
