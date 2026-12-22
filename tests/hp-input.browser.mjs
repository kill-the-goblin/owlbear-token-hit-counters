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
      scale:{x:1,y:1},metadata:{[key]:{version:2,mode:"hp",hp:20,maxHp:100,hpPerBox:5,offsetPx:0,zeroLabel:"DEAD"}}};
    const locals = new Map(), player = new Map();
    window.scene = {token,key,locals,player,writes:0,silent:false,warnings:[]};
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
    scene.move=dx=>{
      token.position.x+=dx;
      for (const layer of [locals,player]) for (const part of layer.values()) {
        if (part.attachedTo===token.id && !part.disableAttachmentBehavior.includes("POSITION")) part.position.x+=dx;
      }
      emit("OBR_SCENE_ITEMS_EVENT_CHANGE",{items:[token]});
    };
    window.onmessage=({source,data:{id,data,nonce}})=>{
      if (!nonce) return;
      const local=id.includes("_LOCAL_");
      const isPlayer=source===document.querySelector('[name="player"]').contentWindow;
      const layer=isPlayer?player:locals;
      const items=local?[...layer.values()]:[token];
      const result={ready:true,role:isPlayer?"PLAYER":"GM",selection:["one"],width:1200,height:900,scale:1,
        point:{x:token.position.x+75,y:200},dpi:150,bounds:{min:{x:100,y:200},width:150,height:150},
        items:items.filter(item=>!data.ids||data.ids.includes(item.id))};
      if (id.endsWith("ADD_ITEMS")) for (const item of data.items) layer.set(item.id,item);
      if (id.endsWith("UPDATE_ITEMS")) {
        for (const update of data.updates) {
          // A transform-only fast path must not silently pass a text/visibility test.
          if (data.fastUpdate) {
            delete update.text;
            delete update.visible;
          }
          Object.assign(items.find(i=>i.id===update.id),update);
        }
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
      if (id==="OBR_POPOVER_OPEN") {
        scene.left=data.anchorPosition.left;
        frame(data.url,"bar",data.width,data.height);
      }
      if (id==="OBR_POPOVER_CLOSE") document.querySelector('[name="bar"]')?.remove();
      source.postMessage({id:id+"_RESPONSE"+nonce,data:result},location.origin);
    };
    frame("/background.html","player",1,1);
    frame("/menu.html","menu",280,124);
    frame("/background.html","background",1,1);
  },HITS_KEY);

  const bar=page.frameLocator('[name="bar"]');
  const input=bar.locator("input");
  async function check(hp,writes) {
    await page.waitForFunction(({hp,writes})=>{
      const doc=name=>document.querySelector('iframe[name="'+name+'"]')?.contentDocument;
      const parts=[...scene.locals.values()];
      const player=[...scene.player.values()];
      const correctFill=pieces=>{
        const fill=pieces.find(i=>i.zIndex===101);
        return fill && fill.visible===(hp>0) && (!hp || Math.abs(fill.scale.x*208-150*hp/100)<.001);
      };
      return scene.token.metadata[scene.key].hp===hp && scene.writes===writes &&
        doc("menu")?.querySelector("#remaining")?.value===String(hp) &&
        scene.left===scene.token.position.x+75 &&
        player.length===2 && player.every(i=>i.type==="BILLBOARD") &&
        parts.length===6 && parts.every(i=>i.attachedTo===scene.token.id) &&
        !doc("bar")?.querySelector(".fill,strong") &&
        doc("bar")?.querySelector("input")?.value===String(hp) &&
        parts.some(i=>i.text?.plainText===String(hp)) &&
        correctFill(parts) && correctFill(player);
    },{hp,writes});
  }
  async function enter(text,key="Enter") {
    await input.click();
    await input.pressSequentially(text);
    await input.press(key);
  }
  const minus=bar.getByRole("button",{name:"Decrease HP"});
  const plus=bar.getByRole("button",{name:"Increase HP"});
  async function drag(dx,hp,writes) {
    await page.evaluate(dx=>scene.move(dx),dx);
    await check(hp,writes);
    assert.ok(await page.evaluate(()=>[...scene.locals.values(),...scene.player.values()]
      .filter(i=>i.zIndex===100||i.zIndex===101).every(i=>i.position.x===scene.token.position.x)));
  }
  await check(20,0);
  const modes=page.frameLocator('[name="menu"]').locator("nav button");
  assert.deepEqual(await modes.allTextContents(),["Off","HP","Hits"]);
  const ids=await page.evaluate(()=>[...scene.locals.keys()]);
  await enter("49");
  await check(49,1);
  await minus.dblclick();
  await check(47,3);
  await drag(90,47,3);
  await plus.click();
  await check(48,4);
  await drag(-45,48,4);
  // Simulate a drag restoring a stale native label while saved HP stays at 48.
  await page.evaluate(()=>{
    const label=[...scene.locals.values()].find(i=>i.type==="LABEL" && i.text.plainText==="48");
    label.text.plainText="20";
    scene.move(-30);
  });
  await check(48,4);
  await enter("-28");
  await check(20,5);
  await enter("+29");
  await check(49,6);
  await minus.click({clickCount:5,delay:20});
  await check(44,11);
  await drag(55,44,11);
  assert.deepEqual(await page.evaluate(()=>[...scene.locals.keys()]),ids);
  console.log("Passed 20 → 49 → 47 → move → 48 → move, signed edits and rapid clicks on both clients");
  await enter("0");
  await check(0,12);
  await minus.click();
  await check(0,12);
  await plus.click();
  await check(1,13);
  await enter("100");
  await check(100,14);
  await plus.click();
  await check(100,14);
  await enter("86");
  await check(86,15);
  await page.evaluate(()=>scene.writes=0);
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
  await minus.click();
  await check(43,8);
  await plus.click();
  await check(44,9);
  assert.equal(await page.evaluate(()=>scene.warnings.length),1);
  assert.deepEqual(errors,[]);
  console.log("Passed typing, blur, Escape, invalid input, missing events, saved HP, menu, bar and native label data");
} finally {
  await browser.close();
}
