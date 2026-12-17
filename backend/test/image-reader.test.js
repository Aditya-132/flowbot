"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const meta=require("../meta");const green=require("../green");const whapi=require("../whapi");
const wasender=require("../wasender");const whinta=require("../whinta");
const vision=require("../vision");

// Cloud API nests the message four levels deep; building it in one place keeps the
// assertions below about images rather than about braces.
const metaWebhook = (message) => ({ entry: [{ changes: [{ value: { messages: [message] } }] }] });

test("Meta reports a photo with its media id and caption",()=>{
  const got=meta.extractIncoming(metaWebhook({ from:"919000000001", id:"m1", type:"image",
    image:{ id:"MEDIA-123", mime_type:"image/jpeg", caption:"my prescription" } }));
  assert.equal(got.type,"image");
  assert.equal(got.imageId,"MEDIA-123");
  assert.equal(got.mimeType,"image/jpeg");
  // The caption is the customer's words about the photo — it must reach the flow as text.
  assert.equal(got.caption,"my prescription");
  assert.equal(got.text,"my prescription");
});

test("a Meta text message is still plain text",()=>{
  const got=meta.extractIncoming(metaWebhook({ from:"91900", id:"m2", type:"text", text:{ body:"hi" } }));
  assert.equal(got.type,"text");
  assert.equal(got.imageId,undefined);
});

test("Green API tells a photo apart from any other attachment",()=>{
  const photo=green.extractIncoming({typeWebhook:"incomingMessageReceived",idMessage:"g1",
    senderData:{chatId:"919000000001@c.us"},
    messageData:{typeMessage:"imageMessage",imageMessageData:{downloadUrl:"https://green/img.jpg",mimeType:"image/jpeg",caption:"meter"}}});
  assert.equal(photo.type,"image");
  assert.equal(photo.imageUrl,"https://green/img.jpg");
  assert.equal(photo.caption,"meter");
  // A PDF arrives through the very same fileMessageData field and is not this block's job.
  const pdf=green.extractIncoming({typeWebhook:"incomingMessageReceived",idMessage:"g2",
    senderData:{chatId:"919000000001@c.us"},
    messageData:{typeMessage:"documentMessage",fileMessageData:{downloadUrl:"https://green/bill.pdf",mimeType:"application/pdf"}}});
  assert.notEqual(pdf.type,"image");
});

test("Whapi, WasenderAPI and Whinta each surface a photo",()=>{
  const w=whapi.extractIncoming({messages:[{id:"w1",chat_id:"919000000001",from_me:false,
    image:{link:"https://whapi/img.jpg",mime_type:"image/png",caption:"bill"}}]});
  assert.equal(w.type,"image"); assert.equal(w.imageUrl,"https://whapi/img.jpg"); assert.equal(w.mimeType,"image/png");

  const s=wasender.extractIncoming({event:"messages.upsert",data:{messages:{key:{fromMe:false,cleanedSenderPn:"919000000001"},
    message:{imageMessage:{url:"https://wasender/img.jpg",mimetype:"image/jpeg",caption:"tyre"}}}}});
  assert.equal(s.type,"image"); assert.equal(s.caption,"tyre");

  const h=whinta.extractIncoming({data:{value:{contacts:[{wa_id:"919000000001"}],
    messages:[{from:"919000000001",id:"h1",type:"image",image:{id:"W-9",mime_type:"image/jpeg",caption:"x-ray"}}]}}});
  assert.equal(h.type,"image"); assert.equal(h.imageId,"W-9"); assert.equal(h.caption,"x-ray");
});

test("vision refuses what it cannot read, before spending a request",async()=>{
  const key=process.env.SARVAM_API_KEY; process.env.SARVAM_API_KEY="test-key-not-used";
  try {
    await assert.rejects(() => vision.readImage(Buffer.from("x"),"application/pdf","read it"),
      (e) => e.code === "UNSUPPORTED");
    await assert.rejects(() => vision.readImage(Buffer.alloc(0),"image/jpeg","read it"),
      (e) => e.code === "EMPTY");
    await assert.rejects(() => vision.readImage(Buffer.alloc(vision.MAX_BYTES + 1),"image/jpeg","read it"),
      (e) => e.code === "TOO_LARGE");
  } finally { if (key === undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY = key; }
});

test("vision says plainly when the backend has no key",async()=>{
  const key=process.env.SARVAM_API_KEY; delete process.env.SARVAM_API_KEY;
  try {
    await assert.rejects(() => vision.readImage(Buffer.from("x"),"image/jpeg","read it"),
      (e) => e.code === "NO_KEY" && /SARVAM_API_KEY/.test(e.message));
  } finally { if (key !== undefined) process.env.SARVAM_API_KEY = key; }
});

test("jpg and charset suffixes are the same image type",()=>{
  assert.equal(vision.normalizeMime("image/jpg"),"image/jpeg");
  assert.equal(vision.normalizeMime("IMAGE/PNG; charset=binary"),"image/png");
  assert.equal(vision.normalizeMime(undefined),"");
});

test("the photo travels inline, and the model id stays swappable",async()=>{
  const key=process.env.SARVAM_API_KEY, model=process.env.VISION_MODEL, realFetch=global.fetch;
  process.env.SARVAM_API_KEY="test-key";
  process.env.VISION_MODEL="some-newer-vision-model";
  let sent=null;
  global.fetch=async(url,options)=>{ sent={url,options}; return {
    ok:true, status:200, json:async()=>({choices:[{message:{content:"A prescription for amoxicillin 500mg."}}]}),
  };};
  try {
    const text=await vision.readImage(Buffer.from("fake-png-bytes"),"image/png","Read the prescription.");
    assert.equal(text,"A prescription for amoxicillin 500mg.");
    const body=JSON.parse(sent.options.body);
    assert.equal(body.model,"some-newer-vision-model");
    assert.equal(sent.options.headers["api-subscription-key"],"test-key");
    assert.ok(!sent.options.headers.Authorization,"Sarvam uses its own header, not Bearer");
    const parts=body.messages[0].content;
    assert.match(parts[0].text,/Read the prescription\./);
    // Never invent is part of the request, not a hope about the model.
    assert.match(parts[0].text,/Never invent/i);
    // Inline data URI: no public URL of a customer's photo is ever created.
    assert.match(parts[1].image_url.url,/^data:image\/png;base64,/);
    assert.ok(!/localhost|http/.test(parts[1].image_url.url.slice(0,30)));
  } finally {
    global.fetch=realFetch;
    if(key===undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY=key;
    if(model===undefined) delete process.env.VISION_MODEL; else process.env.VISION_MODEL=model;
  }
});

test("a retired model is retried on the next one, and Groq's own words survive",async()=>{
  const key=process.env.SARVAM_API_KEY, realFetch=global.fetch;
  process.env.SARVAM_API_KEY="test-key";
  const tried=[];
  // First candidate retired, second answers — exactly what happened in production when
  // llama-4-scout disappeared from under a shipped default.
  global.fetch=async(url,options)=>{
    const modelId=JSON.parse(options.body).model;
    tried.push(modelId);
    if (tried.length===1) return {ok:false,status:400,text:async()=>'{"error":{"message":"The model `'+modelId+'` has been decommissioned"}}'};
    return {ok:true,status:200,json:async()=>({choices:[{message:{content:"A red apple."}}]})};
  };
  try {
    assert.equal(await vision.readImage(Buffer.from("x"),"image/jpeg","read"),"A red apple.");
    assert.equal(tried.length,2,"should have moved on to the next candidate");
    // Every candidate rejected: the caller gets Groq's reason, not just "bad model".
    tried.length=0;
    global.fetch=async(url,options)=>({ok:false,status:400,text:async()=>'{"error":{"message":"The model `'+JSON.parse(options.body).model+'` does not exist"}}'});
    await assert.rejects(() => vision.readImage(Buffer.from("x"),"image/jpeg","read"),
      (e) => e.code==="BAD_MODEL" && /does not exist/.test(e.message));
  } finally { global.fetch=realFetch; if(key===undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY=key; }
});

test("a bad key is not retried against every model in the list",async()=>{
  const key=process.env.SARVAM_API_KEY, realFetch=global.fetch;
  process.env.SARVAM_API_KEY="test-key";
  let calls=0;
  global.fetch=async()=>{ calls+=1; return {ok:false,status:401,text:async()=>"unauthorized"}; };
  try {
    await assert.rejects(() => vision.readImage(Buffer.from("x"),"image/jpeg","read"), (e) => e.code==="AUTH");
    assert.equal(calls,1,"a rejected key fails the same way on every model — try it once");
  } finally { global.fetch=realFetch; if(key===undefined) delete process.env.SARVAM_API_KEY; else process.env.SARVAM_API_KEY=key; }
});

test("a photo with no caption is still a photo, not an empty message",()=>{
  // Webhook routes drop messages with no text; a caption-less photo must not look
  // like one, or an AI Employee never hears about the picture at all.
  const s=wasender.extractIncoming({event:"messages.upsert",data:{messages:{key:{fromMe:false,cleanedSenderPn:"919000000001"},
    message:{imageMessage:{url:"https://wasender/img.jpg",mimetype:"image/jpeg"}}}}});
  assert.equal(s.type,"image");
  assert.equal(s.text,"");
  assert.equal(s.caption,"");

  const m=meta.extractIncoming(metaWebhook({from:"919000000001",id:"m3",type:"image",image:{id:"MEDIA-9",mime_type:"image/jpeg"}}));
  assert.equal(m.type,"image");
  assert.equal(m.text,"");
});

const { handleMessage } = require("../engine");

// The block that reads a photo and says nothing looks broken to everyone involved,
// which is exactly how it shipped. An empty acknowledgement now echoes the read-out.
const imageFlow = (ack, field = "image_text") => ({
  id: "t1",
  nodes: [
    { id: "w1", type: "welcome", config: { message: "Hi!" } },
    { id: "img1", type: "image_reader", config: { prompt: "Send a photo.", field, ack } },
  ],
  edges: [{ from: "w1", fromPort: 0, to: "img1" }],
});
const photoHooks = (text) => ({ incomingImage: { type: "image" }, readImage: async () => text });

test("an Image Reader with no acknowledgement still says what it saw",async()=>{
  const session = { state: null, vars: {} };
  await handleMessage(imageFlow(""), "hi", session, null, false, {});
  const replies = await handleMessage(imageFlow(""), "", session, null, false, photoHooks("A red apple."));
  assert.match(replies[0], /here's what I can see/i);
  assert.match(replies[0], /A red apple\./);
  assert.equal(session.vars.image_text, "A red apple.");
});

test("the fallback uses the block's own variable name",async()=>{
  const session = { state: null, vars: {} };
  await handleMessage(imageFlow("", "xray_text"), "hi", session, null, false, {});
  const replies = await handleMessage(imageFlow("", "xray_text"), "", session, null, false, photoHooks("No fracture."));
  assert.match(replies[0], /No fracture\./);
  assert.equal(session.vars.xray_text, "No fracture.");
});

test("a configured acknowledgement is used exactly as written",async()=>{
  const session = { state: null, vars: {} };
  const flow = imageFlow("Received your x-ray: {image_text}");
  await handleMessage(flow, "hi", session, null, false, {});
  const replies = await handleMessage(flow, "", session, null, false, photoHooks("No fracture."));
  assert.equal(replies[0], "Received your x-ray: No fracture.");
  assert.doesNotMatch(replies[0], /here's what I can see/i);
});

test("the read-out can be switched off without losing the variable",async()=>{
  const quiet = { id:"t1", nodes:[
    { id:"w1", type:"welcome", config:{ message:"Hi!" } },
    { id:"img1", type:"image_reader", config:{ prompt:"Send a photo.", field:"image_1_text", showOutput:false } },
    { id:"ok1", type:"text", config:{ message:"(next block)" } },
  ], edges:[{ from:"w1", fromPort:0, to:"img1" }, { from:"img1", fromPort:0, to:"ok1" }] };
  const session = { state:null, vars:{} };
  await handleMessage(quiet, "hi", session, null, false, {});
  const replies = await handleMessage(quiet, "", session, null, false, photoHooks("A red apple."));
  // Silent to the customer, still readable by every block downstream.
  assert.deepEqual(replies, ["(next block)"]);
  assert.equal(session.vars.image_1_text, "A red apple.");
});

test("a Markdown answer is reshaped into something WhatsApp renders",()=>{
  const out = vision.forWhatsApp("## Left panel\n\n- A label **\"PHONE NUMBER ID\"**\n* A green **Activate** button\n\n\n\nURL: `https://x.test`", 500);
  assert.doesNotMatch(out, /^#/m, "headings would show their hashes");
  assert.doesNotMatch(out, /\*\*/, "double asterisks are not WhatsApp bold");
  assert.doesNotMatch(out, /`/, "backticks are not code on WhatsApp");
  assert.match(out, /\*"PHONE NUMBER ID"\*/);
  assert.match(out, /^- A green \*Activate\* button$/m, "both bullet markers become one");
  assert.doesNotMatch(out, /\n{3,}/);
});

test("a long read-out is cut on a word, not through one",()=>{
  const full = "one two three four five six seven eight nine ten";
  const cut = vision.forWhatsApp(full, 30);
  assert.ok(cut.length <= 30, `was ${cut.length}`);
  assert.match(cut, /…$/);
  const kept = cut.slice(0, -1);
  assert.ok(full.startsWith(kept), "what survives must be the start of the answer");
  assert.equal(full[kept.length], " ", "it should stop exactly at a word boundary");
  // Short answers are left exactly alone.
  assert.equal(vision.forWhatsApp("A red apple.", 500), "A red apple.");
});
