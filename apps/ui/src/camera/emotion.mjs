export const emotions = ["happy", "sad", "surprised", "upset", "tired", "neutral"];

export function expressionScores(blends) {
  const get = key => blends[key] ?? 0;
  const pair = key => (get(key+"Left")+get(key+"Right"))/2;
  const scores = {
    happy: pair("mouthSmile"),
    sad: .65*pair("mouthFrown")+.35*get("browInnerUp"),
    surprised: Math.min(get("jawOpen"), Math.max(pair("eyeWide"), get("browInnerUp"))),
    upset: .6*pair("browDown")+.4*Math.max(pair("mouthPress"), pair("mouthFrown")),
    tired: pair("eyeBlink"),
  };
  return {...scores, neutral:Math.max(.38, 1-Math.max(...Object.values(scores)))};
}

export class Emotion {
  samples = [];
  update(blends, time) {
    this.samples = this.samples.filter(s => time-s.time <= 1200);
    this.samples.push({time, scores:expressionScores(blends)});
    if (time-this.samples[0].time < 650) return undefined;
    let label = "neutral", confidence = 0;
    for (const key of emotions) {
      const score = this.samples.reduce((sum, s) => sum+s.scores[key], 0)/this.samples.length;
      if (score > confidence) { label = key; confidence = score; }
    }
    return {label, confidence};
  }
}
