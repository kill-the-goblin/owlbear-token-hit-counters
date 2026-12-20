// Exercise the production frames and SDK against a small, isolated Owlbear host.
// This checks browser input and message handling. Owlbear renders native labels separately.
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {HITS_KEY} from "../src/hits.ts";

const browser = await chromium.launch({channel:"chrome"});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("console",message=>{ if (message.type()==="error") errors.push(message.text()); });
  page.setDefaultTimeout(4000);
  await page.route("**/*",async route=>{
    const url = new URL(route.request().url());
    if (url.origin!=="http://localhost:11209") return route.abort();
    if (url.pathname==="/") return route.fulfill({contentType:"text/html",body:"<body></body>"});
    await route.fulfill({path:"dist"+url.pathname});
  });
  await page.goto("http://localhost:11209/");
  await page.evaluate(key=>{
    const token = {id:"one",layer:"CHARACTER",type:"IMAGE",visible:true,position:{x:100,y:200},
      scale:{x:1,y:1},metadata:{[key]:{version:2,mode:"hp",hp:86,maxHp:100,hpPerBox:5,offsetPx:0,zeroLabel:"DEAD"}}};
    const locals = new Map();
    window.scene = {token,key,locals,writes:0,silent:false,warnings:[]};
    function frame(path,name,width,height) {
      const iframe = document.createElement("iframe");
      const url = new URL(path,location.href);
      url.searchParams.set("obrref",btoa(location.origin+" room"));
      Object.assign(iframe,{src:url.href,name,width,height});
      iframe.onload=()=>iframe.contentWindow.postMessage({id:"OBR_READY",data:{ref:"test",userId:"gm"}},location.origin);
      document.body.append(iframe);
    }
    function emit(id,data) {
      for (const f of document.querySelectorAll("iframe")) f.contentWindow.postMessage({id,data},location.origin);
    }
    window.onmessage=({source,data:{id,data,nonce}})=>{
      if (!nonce) return;
      const local=id.includes("_LOCAL_");
      const items=local?[...locals.values()]:[token];
      const result={ready:true,role:"GM",selection:["one"],width:1200,height:900,scale:1,
        point:{x:300,y:200},dpi:150,bounds:{min:{x:100,y:200},width:150,height:150},
        items:items.filter(item=>!data.ids||data.ids.includes(item.id))};
      if (id.endsWith("ADD_ITEMS")) for (const item of data.items) locals.set(item.id,item);
      if (id.endsWith("UPDATE_ITEMS")) {
        for (const update of data.updates) Object.assign(items.find(i=>i.id===update.id),update);
        if (!local) {
          scene.writes++;
          if (!scene.silent) emit("OBR_SCENE_ITEMS_EVENT_CHANGE",{items:[token]});
        }
      }
      if (id==="OBR_BROADCAST_SEND_MESSAGE") {
        if (data.options.destination!=="LOCAL") throw Error("Refresh must stay local");
        emit("OBR_BROADCAST_MESSAGE_"+data.channel,{data:data.data,connectionId:"test"});
      }
      if (id==="OBR_NOTIFICATION_SHOW") scene.warnings.push(data.message);
      if (id==="OBR_POPOVER_OPEN") frame(data.url,"bar",data.width,data.height);
      source.postMessage({id:id+"_RESPONSE"+nonce,data:result},location.origin);
    };
    frame("/menu.html","menu",280,124);
    frame("/background.html","background",1,1);
  },HITS_KEY);

  const bar=page.frameLocator('[name="bar"]');
  const input=bar.locator("input");
  async function check(hp,writes) {
    await page.waitForFunction(({hp,writes})=>{
      const doc=name=>document.querySelector('iframe[name="'+name+'"]')?.contentDocument;
      const parts=[...scene.locals.values()];
      return scene.token.metadata[scene.key].hp===hp && scene.writes===writes &&
        doc("menu")?.querySelector("#remaining")?.value===String(hp) &&
        doc("bar")?.querySelector("strong")?.textContent===String(hp) &&
        doc("bar")?.querySelector("input")?.value===String(hp) &&
        parts.some(i=>i.text?.plainText===String(hp)) &&
        parts.some(i=>i.type==="BILLBOARD" && Math.abs(i.scale.x*208-150*hp/100)<.001);
    },{hp,writes});
  }
  async function enter(text,key="Enter") {
    await input.click();
    await input.pressSequentially(text);
    await input.press(key);
  }
  await check(86,0);
  await enter("-42");
  await check(44,1);
  await enter("+42","Tab");
  await check(86,2);
  await page.evaluate(()=>scene.silent=true);
  await enter("-42");
  await check(44,3);
  await enter("86");
  await check(86,4);
  await enter("− 42","Tab");
  await check(44,5);
  await enter("-42","Escape");
  await enter("--42");
  await page.waitForFunction(()=>scene.warnings.length===1);
  await check(44,5);
  await bar.locator("strong").waitFor();
  await input.click();
  await input.pressSequentially("86");
  await page.mouse.click(700,500);
  await check(86,6);
  await enter("-42");
  await check(44,7);
  await page.evaluate(()=>new Promise(resolve=>{
    const frame=document.querySelector('[name="bar"]');
    frame.addEventListener("load",()=>resolve(),{once:true});
    frame.contentWindow.location.reload();
  }));
  await check(44,7);
  assert.deepEqual(errors,[]);
  console.log("Passed typing, blur, Escape, invalid input, missing events, saved HP, menu, bar and native label data");
} finally {
  await browser.close();
}
