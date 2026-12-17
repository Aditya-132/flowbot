"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const P=require("../ai-employee-pro");

const NOW=Date.parse("2026-12-16T09:00:00Z");

test("daily updates are stated as outranking older documents",()=>{
  const text=P.formatDailyUpdates([{body:"Closing at 5pm today — Dr. Shah is away.",created_at:"2026-12-16T04:00:00Z"}]);
  assert.match(text,/Closing at 5pm today/);
  assert.match(text,/follow the update/i);
  assert.match(text,/\(2026-12-16\)/);
  assert.equal(P.formatDailyUpdates([]),"");
  assert.equal(P.formatDailyUpdates(null),"");
});

test("a returning customer is recalled, not interrogated",()=>{
  const text=P.formatCustomerProfile({
    messages:14,
    firstSeen:"2026-09-10T09:00:00Z",
    lastSeen:"2026-12-14T09:00:00Z",
    bookings:[{booking_date:"2026-12-20",booking_time:"15:30",status:"confirmed"},{booking_date:"2026-11-02",booking_time:"11:00",status:"confirmed"}],
  },NOW);
  assert.match(text,/14 messages/);
  assert.match(text,/about 3 months ago/);
  assert.match(text,/previous message to you was 2 days ago/);
  assert.match(text,/Upcoming appointment: 2026-12-20 at 15:30/);
  assert.match(text,/Past appointment: 2026-11-02/);
  assert.match(text,/do not ask again/i);
  assert.match(text,/do not recite it back/i);
});

test("a first-time contact gets no profile at all",()=>{
  assert.equal(P.formatCustomerProfile(null),"");
  assert.equal(P.formatCustomerProfile({messages:1,firstSeen:"2026-12-16T08:00:00Z",lastSeen:"2026-12-16T08:00:00Z",bookings:[]},NOW),"");
});

test("a returning customer's saved data comes back whatever the fields are called",()=>{
  const text=P.formatCustomerRecord([
    {data:{name:"Asha",allergy:"penicillin",membership_id:"GX-4471",preferred_stylist:"Meera",api_key:"sk-live-must-not-appear"}},
    {data:{name:"Asha (old)",gluten_free:true}},
  ]);
  // Nothing here matches the original block's whitelist — that is the point.
  assert.match(text,/allergy: penicillin/);
  assert.match(text,/membership id: GX-4471/);
  assert.match(text,/preferred stylist: Meera/);
  assert.match(text,/gluten free: true/);
  assert.doesNotMatch(text,/sk-live/);
  assert.doesNotMatch(text,/api/i);
  // Newest record wins per field.
  assert.match(text,/name: Asha\n/);
  assert.doesNotMatch(text,/Asha \(old\)/);
  assert.match(text,/never ask again/i);
  assert.equal(P.formatCustomerRecord([]),"");
  assert.equal(P.formatCustomerRecord([{data:{}}]),"");
});

test("live conversation facts are kept under any name, minus secrets",()=>{
  const text=P.formatSessionFacts({pet_name:"Bruno",quantity:3,otp:"884421",blank:""});
  assert.match(text,/pet name: Bruno/);
  assert.match(text,/quantity: 3/);
  assert.doesNotMatch(text,/884421/);
  assert.doesNotMatch(text,/blank/);
  assert.equal(P.formatSessionFacts({}),"");
});

test("the record schema describes itself from what was saved",()=>{
  const text=P.formatRecordSchema([
    {field:"preferred_time",kind:"text",occurrences:12,sample:"evening"},
    {field:"treatment",kind:"text",occurrences:9,sample:"root canal"},
  ]);
  assert.match(text,/preferred time \(text\) e.g. evening/);
  assert.match(text,/closest existing name/);
  assert.equal(P.formatRecordSchema([]),"");
});

test("gaps read the way a person would say them",()=>{
  const from="2026-12-16T09:00:00Z";
  assert.equal(P.describeGap(from,Date.parse("2026-12-16T18:00:00Z")),"today");
  assert.equal(P.describeGap(from,Date.parse("2026-12-17T10:00:00Z")),"yesterday");
  assert.equal(P.describeGap(from,Date.parse("2026-12-26T10:00:00Z")),"10 days ago");
  assert.equal(P.describeGap(from,Date.parse("2027-01-20T10:00:00Z")),"about a month ago");
  assert.equal(P.describeGap(null,NOW),"");
});

test("the schema is not sent to a customer whose record already shows the names",()=>{
  const fields=[{field:"preferred_time",kind:"text",occurrences:12,sample:"evening"}];
  const record=[{data:{preferred_time:"evening"}}];
  const stranger=P.buildProContext({record:[],fields,capture:true},{now:NOW});
  const known=P.buildProContext({record,fields,capture:true},{now:NOW});
  assert.match(stranger,/DETAILS YOU KEEP ABOUT CUSTOMERS/);
  assert.doesNotMatch(known,/DETAILS YOU KEEP ABOUT CUSTOMERS/);
  assert.match(known,/ALREADY ON FILE/);
  // An employee that captures nothing is told nothing about capturing.
  assert.equal(P.buildProContext({record:[],fields,capture:false},{now:NOW}),"");
});

test("an overfull record keeps the fields the business uses most",()=>{
  const data={};
  for (let i=0;i<30;i++) data[`field_${i}`]=`value ${i}`;
  const priority=[{field:"field_27"},{field:"field_28"}];
  const text=P.formatCustomerRecord([{data}],{maxFields:2,priority});
  assert.match(text,/field 27: value 27/);
  assert.match(text,/field 28: value 28/);
  assert.doesNotMatch(text,/field 0:/);
});

test("the whole block stays inside its character budget",()=>{
  const updates=Array.from({length:10},(_,i)=>({body:"x".repeat(300),created_at:"2026-12-16T04:00:00Z"}));
  const fields=Array.from({length:30},(_,i)=>({field:`field_${i}`,kind:"text",occurrences:i,sample:"y".repeat(60)}));
  const record=[{data:Object.fromEntries(Array.from({length:40},(_,i)=>[`detail_${i}`,"z".repeat(200)]))}];
  const vars=Object.fromEntries(Array.from({length:20},(_,i)=>[`var_${i}`,"w".repeat(200)]));
  const built=P.buildProContext({updates,profile:{messages:9,firstSeen:"2026-01-01T00:00:00Z",lastSeen:"2026-12-01T00:00:00Z",bookings:[]},record,vars,fields},{now:NOW});
  assert.ok(built.length<=1800,`context was ${built.length} chars`);
  assert.equal(P.buildProContext({},{now:NOW}),"");
});

test("a returning customer is greeted by name and their last order is known",()=>{
  const text = P.formatKnownCustomer({
    name: "Asha Pawar",
    updated_at: "2026-11-12T10:00:00Z",
    vars: { item_list: "1. Classic Watch × 2 — ₹3,998", total: "3998", order_id: "ORD-7741" },
  });
  assert.match(text, /Their name is Asha Pawar\. Use it\./);
  assert.match(text, /ordered before/i);
  assert.match(text, /Classic Watch × 2/);
  assert.match(text, /total 3998/);
  assert.match(text, /order ORD-7741/);
  assert.match(text, /on 2026-11-12/);
  assert.match(text, /do not re-ask what they bought/i);
});

test("a name with no order, and an order with no name, both still land",()=>{
  assert.match(P.formatKnownCustomer({ name: "Ravi", vars: {} }), /Their name is Ravi/);
  assert.doesNotMatch(P.formatKnownCustomer({ name: "Ravi", vars: {} }), /ordered before/i);
  const anon = P.formatKnownCustomer({ vars: { product: "Leather Strap", total: "499" } });
  assert.match(anon, /Leather Strap/);
  assert.doesNotMatch(anon, /Their name is/);
  // Nothing known about them: nothing sent.
  assert.equal(P.formatKnownCustomer({ vars: {} }), "");
  assert.equal(P.formatKnownCustomer(null), "");
});

test("the name and last order lead the 'who is this' context",()=>{
  const built = P.buildProContext({
    saved: { name: "Asha", vars: { item_list: "Classic Watch × 2" } },
    profile: { messages: 9, firstSeen: "2026-09-01T00:00:00Z", lastSeen: "2026-12-14T00:00:00Z", bookings: [] },
  }, { now: NOW });
  assert.ok(built.indexOf("Their name is Asha") < built.indexOf("Not a new contact"),
    "the two facts a customer notices being forgotten come first");
});
