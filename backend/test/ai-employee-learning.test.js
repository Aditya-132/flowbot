"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const L=require("../ai-employee-learning");

test("owner numbers drop separators, duplicates and unreachable fragments",()=>{
  assert.deepEqual(L.ownerNumbers({learningOwnerNumbers:"+91 73850 41646, 919849269933\n+91-7385041646; 123"}),
    ["917385041646","919849269933"]);
  assert.deepEqual(L.ownerNumbers({learningOwnerNumbers:["+1 (555) 329-9193"]}),["15553299193"]);
  assert.deepEqual(L.ownerNumbers({}),[]);
});

test("owner match tolerates a missing country code on either side",()=>{
  const s={learningOwnerNumbers:"+91 7385041646"};
  assert.ok(L.isOwnerNumber(s,"917385041646"));
  assert.ok(L.isOwnerNumber(s,"7385041646"));
  assert.ok(!L.isOwnerNumber(s,"919849269933"));
  assert.ok(!L.isOwnerNumber(s,"1646")); // too short to identify anyone
});

test("alerts stay off until a number is configured",()=>{
  assert.equal(L.alertsEnabled({}),false);
  assert.equal(L.alertsEnabled({learningOwnerNumbers:"917385041646"}),true);
  assert.equal(L.alertsEnabled({learningOwnerNumbers:"917385041646",learningOwnerAlerts:false}),false);
});

test("answer command carries the id and the whole answer",()=>{
  assert.deepEqual(L.parseOwnerCommand("#a12 We open at 9am on Sundays."),
    {kind:"answer",questionId:"12",answer:"We open at 9am on Sundays."});
  assert.deepEqual(L.parseOwnerCommand("#A 12\nTwo lines\nof answer"),
    {kind:"answer",questionId:"12",answer:"Two lines\nof answer"});
  assert.equal(L.parseOwnerCommand("#a12").kind,"answer_missing_text");
});

test("learn command splits on the first pipe only",()=>{
  assert.deepEqual(L.parseOwnerCommand("#learn Do you deliver? | Yes, 10 km | ₹300 extra"),
    {kind:"learn",question:"Do you deliver?",answer:"Yes, 10 km | ₹300 extra"});
  assert.equal(L.parseOwnerCommand("#learn no pipe here").kind,"learn_malformed");
});

test("ordinary customer text never parses as a command",()=>{
  assert.equal(L.parseOwnerCommand("what are your prices?"),null);
  assert.equal(L.parseOwnerCommand("#1 please"),null);      // handoff resolver's own command
  assert.equal(L.parseOwnerCommand("#awesome service"),null);
  assert.equal(L.parseOwnerCommand(""),null);
});

test("question list tells the owner exactly what to type back",()=>{
  const text=L.ownerQuestionList([{id:7,question:"Do you open on Sunday?",waiting:2}]);
  assert.match(text,/#a7/);
  assert.match(text,/2 waiting/);
  assert.equal(L.ownerQuestionList([]),"✅ No open questions. Your AI employee is answering everything it is asked.");
});

test("a timed-out escalation admits it instead of going quiet",()=>{
  const text=L.customerNoAnswerYet("Do you treat children under 5?");
  assert.match(text,/Do you treat children under 5\?/);
  assert.match(text,/still don't have a confirmed answer/);
  assert.doesNotMatch(text,/undefined|null/);
});

test("the second owner ping names the cost of the silence",()=>{
  const one=L.ownerStaleAlert("Do you deliver?",9,24,1);
  assert.match(one,/24 hours/);
  assert.match(one,/#a9/);
  assert.match(one,/1 customer was told/);
  const many=L.ownerStaleAlert("Do you deliver?",9,1,3);
  assert.match(many,/1 hour\b/);
  assert.match(many,/3 customers were told/);
});

test("reminder names the business timezone and skips a missing time",()=>{
  const withTime=L.bookingReminder({booking_date:"2026-12-20",booking_time:"15:30",timezone:"Asia/Kolkata",customer_name:"Asha"},"My Body Clinic");
  assert.match(withTime,/Hi Asha/);
  assert.match(withTime,/2026-12-20 at 15:30 \(Asia\/Kolkata\)/);
  assert.match(withTime,/My Body Clinic/);
  const dateOnly=L.bookingReminder({booking_date:"2026-12-20",timezone:"Asia/Kolkata"},"");
  assert.match(dateOnly,/2026-12-20 \(Asia\/Kolkata\)/);
  assert.doesNotMatch(dateOnly,/undefined/);
});
