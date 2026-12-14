import {expect,it} from "vitest";
import {Emotion} from "./emotion.mjs";

it.each([
  ["happy",{mouthSmileLeft:.95,mouthSmileRight:.95}],
  ["sad",{mouthFrownLeft:.95,mouthFrownRight:.95,browInnerUp:.8}],
  ["surprised",{jawOpen:.95,eyeWideLeft:.95,eyeWideRight:.95}],
  ["upset",{browDownLeft:.9,browDownRight:.9,mouthPressLeft:.9,mouthPressRight:.9}],
  ["tired",{eyeBlinkLeft:.95,eyeBlinkRight:.95}],
  ["neutral",{}],
])("estimates %s only after sustained evidence", (label,scores)=>{
  const emotion=new Emotion();
  expect(emotion.update(scores,0)).toBeUndefined();
  expect(emotion.update(scores,250)).toBeUndefined();
  expect(emotion.update(scores,500)).toBeUndefined();
  expect(emotion.update(scores,750)).toMatchObject({label,confidence:expect.any(Number)});
});

it("ignores a single blink and drops stale expression evidence",()=>{
  const emotion=new Emotion();
  for(let t=0;t<=1000;t+=250) emotion.update({},t);
  expect(emotion.update({eyeBlinkLeft:1,eyeBlinkRight:1},1100)?.label).toBe("neutral");
  expect(emotion.update({},3000)).toBeUndefined();
});
