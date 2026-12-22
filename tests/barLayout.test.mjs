import {test} from "node:test";
import assert from "node:assert/strict";
import {readout,layout,translate,playerBarPosition,playerDrift,project,interpolate,DURATION} from "../src/barLayout.ts";

test("map zoom scales bar, text and both click targets with a one-cell token",()=>{
  for (const dpi of [72,100,150,300]) {
    const g=layout(11,70,dpi,dpi,0,100);
    assert.equal(g.left,11);
    assert.equal(g.right,11+dpi);
    assert.ok(Math.abs(g.height/dpi-.26)<1e-6);
    for (const zoom of [.1,.25,.5,1,1.25,3.5]) {
      const token=dpi*zoom;
      const hit=project(g,zoom);
      assert.ok(Math.abs(hit.height-.26*token)<=.501);
      assert.ok(Math.abs(hit.width-1.56*token)<=1.51);
      assert.ok(Math.abs(hit.bottom+.08*token)<1e-6);
      assert.equal(hit.width-2*(hit.gap+hit.height),Math.round(token));
      const reference=layout(0,0,100,100,0,100);
      assert.ok(Math.abs(g.font*zoom/token-reference.font/100)<1e-6);
    }
  }
});

test("resizing a token stretches its bar and keeps buttons outside",()=>{
  for (const width of [37.5,100,150,300,600]) {
    const g=layout(11,70,width,100,0,100);
    assert.equal(g.width,width);
    assert.equal(g.right,11+width);
    assert.equal(g.height,26);
    assert.equal(g.side-g.height,2);
    assert.equal(g.suffixWidth,width/2);
  }
});

test("readout reserves space on both sides of the slash even at narrow widths",()=>{
  for (const max of [9,10,76,100,14985]) for (const width of [25,38,60,100,300]) {
    const g=layout(0,0,width,100,0,max);
    const digits=String(max).length;
    const currentHalf=digits*.31*g.font;
    const suffixStart=g.suffixX-g.suffixWidth/2-g.center;
    assert.ok(suffixStart-currentHalf>=.2*g.font);
    assert.ok(width/2-suffixStart+1e-6>=(digits*.6+.72)*g.suffixFont);
  }
});

test("rapid damage and healing retarget the displayed width continuously",()=>{
  let previous=1;
  for(const target of [.8,.7,.6,.5,.4,0,.3,1]){
    assert.equal(interpolate(previous,target,0),previous);
    const next=interpolate(previous,target,35);
    assert.ok(next>=Math.min(target,previous) && next<=Math.max(target,previous));
    assert.equal(interpolate(previous,target,DURATION),target);
    previous=next;
  }
});

test("GM edit text uses the attached label anchors within pixel rounding",()=>{
  for (const max of [9,76,100,14985]) for (const zoom of [.25,.5,.85,.99,1,1.01,1.33,3.5]) {
    const g=layout(0,0,150,150,0,max);
    const hit=project(g,zoom);
    const width=hit.width-2*(hit.gap+hit.height);
    const edit=readout(width,max,hit.height);
    const nativeStart=(g.suffixX-g.suffixWidth/2-g.center)*zoom;
    assert.ok(Math.abs(edit.suffixStart-nativeStart)<1);
    assert.ok(Math.abs(edit.font-g.font*zoom)<.5);
  }
});

test("only current HP grows by two design pixels when space permits",()=>{
  for (const scale of [.5,1,1.5,2]) {
    const g=layout(0,0,100*scale,100*scale,0,76);
    assert.equal(g.font,20*scale);
    assert.ok(Math.abs(g.suffixFont-12.6*scale)<1e-6);
    assert.equal(g.height,26*scale);
  }
});

test("player HP bars are ten design pixels shorter with the same width and bottom edge",()=>{
  for (const dpi of [72,100,150,300]) for (const offset of [-10,0,15]) {
    const gm=layout(11,70,dpi*2,dpi,offset,76,true);
    const player=layout(11,70,dpi*2,dpi,offset,76,false);
    assert.ok(Math.abs(player.height-.16*dpi)<1e-6);
    assert.ok(Math.abs(gm.height-player.height-.10*dpi)<1e-6);
    assert.equal(gm.bottom,(offset - 8) * (dpi / 100));
    assert.equal(player.bottom,gm.bottom);
    assert.equal(player.width,gm.width);
    assert.equal(player.left,gm.left);
  }
});

test("the / 100 label has spare line width while its glyphs stay inside the bar",()=>{
  for (const width of [37.5,75,100,150,300]) {
    const g=layout(20,80,width,150,0,100);
    const start=g.suffixX-g.suffixWidth/2;
    const textWidth=2.36*g.suffixFont;
    assert.ok(g.suffixWidth>=textWidth+g.suffixFont);
    assert.ok(start+textWidth<g.right);
    assert.ok(start>g.center+3*.31*g.font);
  }
});

test("maximum has a right inset without shifting current HP or wrapping",()=>{
  for (const max of [9,76,100,999,1000,14985]) for (const width of [25,50,75,100,150,300]) {
    const g=layout(11,70,width,100,0,max);
    const start=g.suffixX-g.suffixWidth/2;
    const textWidth=(String(max).length*.6+.6)*g.suffixFont;
    assert.equal(g.center,11+width/2);
    assert.ok(g.right-start-textWidth>=Math.min(5,width*.05)-1e-6);
    assert.ok(g.suffixWidth>textWidth);
    assert.ok(g.suffixFont>0);
  }
});

test("remote movement preserves offsets and moves the control center with the bar",()=>{
  for (const gm of [true,false]) {
    const start=layout(100,200,150,150,-3,100,gm);
    const moved=translate(translate(start,45,-12),-20,32);
    const expected=layout(125,220,150,150,-3,100,gm);
    for (const k of Object.keys(expected)) assert.ok(Math.abs(moved[k]-expected[k])<1e-8,k);
    assert.deepEqual(project(moved,.75),project(start,.75));
    const back=translate(moved,-25,-20);
    for (const k of Object.keys(start)) assert.ok(Math.abs(back[k]-start[k])<1e-8,k);
  }
});

test("player HP follows the latest GM position even with missing or duplicate moves",()=>{
  const origin={x:100,y:200};
  const bounds=layout(52,135,150,150,0,100,false);
  for (const [x,y] of [[220,165],[220,165],[300,-120],[-60.5,30.25],[100,200]]) {
    assert.deepEqual(playerBarPosition(origin,bounds,{x,y}),{x:x-48,y:y-65});
  }
  assert.equal(bounds.left,52);
  assert.equal(bounds.top,135);
});

test("drag previews and moving targets never repeat a pending repair",()=>{
  const origin={x:52,y:135};
  let previous;
  for (let n=1;n<=20;n++) {
    const preview={x:52+6*n,y:135-2*n};
    const next=playerDrift(origin,preview,preview);
    assert.ok(next && next!==previous);
    previous=next;
    assert.equal(playerDrift(preview,preview,preview),undefined);
    assert.notEqual(playerDrift(preview,origin,origin),next);
  }
  const late={x:172,y:95};
  const mismatch=playerDrift(late,origin,late);
  assert.ok(mismatch);
  assert.equal(playerDrift({...late},{...origin},{...late}),mismatch);
  assert.notEqual(playerDrift(late,late,origin),mismatch);
  assert.equal(playerDrift(late,late,late),undefined);
});
