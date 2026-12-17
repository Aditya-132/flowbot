"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const T=require("../ai-employee-types");

test("every employee block counts as an AI Employee",()=>{
  for(const type of ["ai_employee","ai_employee_sarvam","ai_employee_pro"]) assert.ok(T.isAiEmployee(type),type);
  for(const type of ["ai_reply","ai_takeover","welcome","",null]) assert.equal(T.isAiEmployee(type),false,String(type));
});

test("only the Pro block opts into the owner loop",()=>{
  assert.ok(T.isProEmployee("ai_employee_pro"));
  assert.equal(T.isProEmployee("ai_employee"),false);
  assert.equal(T.isProEmployee("ai_employee_sarvam"),false);
  assert.equal(T.isProEmployee(undefined),false);
});

test("proEmployeeNodes picks the Pro blocks out of a mixed flow",()=>{
  const flow={nodes:[{id:"a",type:"ai_employee"},{id:"b",type:"ai_employee_pro"},{id:"c",type:"welcome"},{id:"d",type:"ai_employee_pro"}]};
  assert.deepEqual(T.proEmployeeNodes(flow).map(n=>n.id),["b","d"]);
  assert.deepEqual(T.proEmployeeNodes({}),[]);
  assert.deepEqual(T.proEmployeeNodes(null),[]);
});
