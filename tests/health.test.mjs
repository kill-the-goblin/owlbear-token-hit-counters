import {test} from "node:test";
import assert from "node:assert/strict";
import {applyHp, encodeHealth, readHealth, readHits, hitsData, healthColor, MAX_HP} from "../src/hits.ts";

const base = {mode:"hp",maxHp:48,hp:32,hpPerBox:5,offsetPx:-2,zeroLabel:"DOWN"};
const convert = (h, mode) => readHealth(encodeHealth({...h,mode}));

test("old saves default to Hits and retain custom labels and offsets",()=>{
  assert.equal(readHealth({version:1,maximum:2,remaining:1}).hpPerBox,1);
  assert.equal(readHealth(hitsData(3)).hp,15);
  assert.deepEqual(readHealth(hitsData(10,7,base)),{...base,mode:"hits",hp:35,maxHp:50});
  assert.equal(readHealth({...base,version:2,hp:49}),null);
  assert.equal(readHealth({version:1,maximum:16,remaining:2}),null);
});
test("round up without healing, preserve Off and keep C inactive outside Hits",()=>{
  const hits = convert(base,"hits");
  assert.equal(readHits(encodeHealth(hits)).remaining,7);
  assert.equal(readHits(encodeHealth(hits)).maximum,10);
  assert.equal(applyHp(hits,"-5").hp,27);
  assert.deepEqual(convert(convert(hits,"off"),"hp"),base);
  assert.equal(readHits(encodeHealth(base)),null);
  assert.equal(readHits(encodeHealth({...base,mode:"off"})),null);
});
test("all supported maxima fit in the fewest necessary HP per box",()=>{
  for (let maxHp=1;maxHp<=MAX_HP;maxHp++) {
    for (const hp of [0,1,maxHp]) {
      const h = {...base,hp,maxHp};
      const result = encodeHealth({...h,mode:"hits"});
      assert.ok(result.maximum<=15);
      assert.equal(result.remaining,Math.ceil(hp/result.hpPerBox));
      assert.equal(result.hpPerBox,Math.max(5,Math.ceil(maxHp/15)));
      assert.deepEqual(convert(readHealth(result),"hp"),{...h,hpPerBox:result.hpPerBox});
    }
  }
});
test("input, bounds, and Roster thresholds",()=>{
  for (const [s,n] of [["-27",5],["+12",44],["45",45],["-90",0],["+90",48],["0",0]]) assert.equal(applyHp(base,s).hp,n);
  for (const s of ["","--2","1.5","1e2","eval()"]) assert.equal(applyHp(base,s),null);
  assert.deepEqual([100,99,75,50,25,0].map(hp=>healthColor({...base,hp,maxHp:100})),
    ["#16a34a","#eab308","#ea580c","#dc2626","#991b1b","#991b1b"]);
});

test("86 / 100 minus 42 survives saving and reading the same token",()=>{
  const start={...base,hp:86,maxHp:100};
  for (const input of ["-42","−42","–42","- 42"," − 42 ","－42"]) {
    const result=readHealth(encodeHealth(applyHp(start,input)));
    assert.deepEqual(result,{...start,hp:44});
    assert.equal(applyHp(result,"+ 42").hp,86);
  }
  for (const input of ["86-42","-4 2","- -42","−+42","42.0"]) assert.equal(applyHp(start,input),null);
});
