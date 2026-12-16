"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const P=require("../ai-employee-pro");

const NOW=Date.parse("2026-12-16T09:00:00Z");

test("daily updates are stated as outranking older documents",()=>{
  const text=P.formatDailyUpdates([{body:"Closing at 5pm today — Dr. Shah is away.",created_at:"2026-12-16T04:00:00Z"}]);
  assert.match(text,/Closing at 5pm today/);
  assert.match(text,/follow the update/i);
  assert.match(text,/posted 2026-12-16/);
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

test("the whole block stays inside its character budget",()=>{
  const updates=Array.from({length:10},(_,i)=>({body:"x".repeat(300),created_at:"2026-12-16T04:00:00Z"}));
  const fields=Array.from({length:30},(_,i)=>({field:`field_${i}`,kind:"text",occurrences:i,sample:"y".repeat(60)}));
  const built=P.buildProContext({updates,profile:{messages:9,firstSeen:"2026-01-01T00:00:00Z",lastSeen:"2026-12-01T00:00:00Z",bookings:[]},fields},{now:NOW});
  assert.ok(built.length<=2200,`context was ${built.length} chars`);
  assert.equal(P.buildProContext({},{now:NOW}),"");
});
