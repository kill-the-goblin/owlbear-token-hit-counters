import {test} from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {barWidth, layout, HEIGHT} from "../src/barLayout.ts";
import {healthColor} from "../src/hits.ts";

test("bar matches token size in grid cells, with a legible minimum",()=>{
  for (const dpi of [72,100,150,300]) {
    assert.equal(barWidth(dpi,dpi),100);
    assert.equal(barWidth(dpi*2,dpi),200);
    assert.equal(barWidth(dpi*.25,dpi),58);
  }
});

test("selection adds only controls, players receive a track and colored fill without numeric sprites",()=>{
  for (const width of [58,100,200]) for (const hp of [0,1,25,50,60,75,99,100]) {
    const args = [width,hp,100,healthColor({hp,maxHp:100})];
    const player = layout(...args,false,true);
    const gm = layout(...args,true,false);
    const selected = layout(...args,true,true);
    assert.deepEqual(selected.slice(0,-2),gm);
    assert.deepEqual(selected.slice(-2).map(p=>p.asset),["minus","plus"]);
    assert.deepEqual(gm.slice(0,player.length),player);
    assert.equal(player.length,hp ? 2 : 1);
    assert.equal(player[0].width,width);
    assert.equal(player[0].height,HEIGHT);
    if(hp) {
      assert.equal(player[1].width,width*hp/100);
      assert.equal(player[1].left,-width/2);
      assert.equal(player[1].asset,args[3].slice(1));
    }
    for(const p of selected) assert.ok(existsSync(new URL("../public/health/"+p.asset+".svg",import.meta.url)));
  }
});
