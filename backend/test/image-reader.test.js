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
  const key=process.env.GROQ_API_KEY; process.env.GROQ_API_KEY="test-key-not-used";
  try {
    await assert.rejects(() => vision.readImage(Buffer.from("x"),"application/pdf","read it"),
      (e) => e.code === "UNSUPPORTED");
    await assert.rejects(() => vision.readImage(Buffer.alloc(0),"image/jpeg","read it"),
      (e) => e.code === "EMPTY");
    await assert.rejects(() => vision.readImage(Buffer.alloc(vision.MAX_BYTES + 1),"image/jpeg","read it"),
      (e) => e.code === "TOO_LARGE");
  } finally { if (key === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = key; }
});

test("vision says plainly when the backend has no key",async()=>{
  const key=process.env.GROQ_API_KEY; delete process.env.GROQ_API_KEY;
  try {
    await assert.rejects(() => vision.readImage(Buffer.from("x"),"image/jpeg","read it"),
      (e) => e.code === "NO_KEY" && /GROQ_API_KEY/.test(e.message));
  } finally { if (key !== undefined) process.env.GROQ_API_KEY = key; }
});

test("jpg and charset suffixes are the same image type",()=>{
  assert.equal(vision.normalizeMime("image/jpg"),"image/jpeg");
  assert.equal(vision.normalizeMime("IMAGE/PNG; charset=binary"),"image/png");
  assert.equal(vision.normalizeMime(undefined),"");
});

test("the photo travels inline, and the model id stays swappable",async()=>{
  const key=process.env.GROQ_API_KEY, model=process.env.GROQ_VISION_MODEL, realFetch=global.fetch;
  process.env.GROQ_API_KEY="test-key";
  process.env.GROQ_VISION_MODEL="some/newer-vision-model";
  let sent=null;
  global.fetch=async(url,options)=>{ sent={url,options}; return {
    ok:true, status:200, json:async()=>({choices:[{message:{content:"A prescription for amoxicillin 500mg."}}]}),
  };};
  try {
    const text=await vision.readImage(Buffer.from("fake-png-bytes"),"image/png","Read the prescription.");
    assert.equal(text,"A prescription for amoxicillin 500mg.");
    const body=JSON.parse(sent.options.body);
    assert.equal(body.model,"some/newer-vision-model");
    assert.equal(sent.options.headers.Authorization,"Bearer test-key");
    const parts=body.messages[0].content;
    assert.match(parts[0].text,/Read the prescription\./);
    // Never invent is part of the request, not a hope about the model.
    assert.match(parts[0].text,/Never invent/i);
    // Inline data URI: no public URL of a customer's photo is ever created.
    assert.match(parts[1].image_url.url,/^data:image\/png;base64,/);
    assert.ok(!/localhost|http/.test(parts[1].image_url.url.slice(0,30)));
  } finally {
    global.fetch=realFetch;
    if(key===undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY=key;
    if(model===undefined) delete process.env.GROQ_VISION_MODEL; else process.env.GROQ_VISION_MODEL=model;
  }
});

test("a retired model id is reported as something the owner can fix",async()=>{
  const key=process.env.GROQ_API_KEY, realFetch=global.fetch;
  process.env.GROQ_API_KEY="test-key";
  global.fetch=async()=>({ok:false,status:400,text:async()=>'{"error":{"message":"The model `x` has been decommissioned"}}'});
  try {
    await assert.rejects(() => vision.readImage(Buffer.from("x"),"image/jpeg","read"),
      (e) => e.code==="BAD_MODEL" && /GROQ_VISION_MODEL/.test(e.message));
  } finally { global.fetch=realFetch; if(key===undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY=key; }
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
