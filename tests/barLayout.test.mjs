import {test} from "node:test";
import assert from "node:assert/strict";
import {layout,interpolate,HEIGHT,SIDE,DURATION} from "../src/barLayout.ts";

test("track edges match the token with no screen minimum or cap",()=>{
  for (const zoom of [.1,.25,.5,1,1.25,3.5]) for (const width of [37.5,100,150,300,600]) {
    const g = layout(11,70,width,zoom,0,100);
    assert.equal(g.width,width);
    assert.equal(g.screenWidth,width*zoom);
    assert.equal(g.left,11);
    assert.equal(g.right,11+width);
    assert.equal(g.screenHeight,26);
    assert.equal(SIDE-HEIGHT,2);
    assert.ok(g.suffixWidth>0);
    assert.ok(Math.abs((g.right-g.suffixX)*zoom-g.suffixWidth/2)<1e-6);
  }
});

test("readout reserves space on both sides of the slash even at narrow widths",()=>{
  for (const max of [9,10,76,100,14985]) for (const width of [25,38,60,100,300]) {
    const g=layout(0,0,width,1,0,max);
    const digits=String(max).length;
    const currentHalf=digits*.31*g.font;
    const suffixStart=width/2-g.suffixWidth;
    assert.ok(suffixStart-currentHalf>=.2*g.font);
    assert.ok(g.suffixWidth>=(digits*.6+.56)*g.font*.7);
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
