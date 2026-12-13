export class OneEuro {
  update(value, now) {
    if (this.time === undefined) {
      this.velocity = 0;
      this.value = value;
    } else {
      const dt = Math.max(0.001, (now - this.time) / 1000);
      const alpha = hz => 1 / (1 + 1 / (2 * Math.PI * hz * dt));
      this.velocity += alpha(1) * ((value - this.raw) / dt - this.velocity);
      this.value += alpha(1.2 + 0.018 * Math.abs(this.velocity)) * (value - this.value);
    }
    this.raw = value;
    this.time = now;
    return this.value;
  }
}

export class Identity {
  name = null;
  lastMatch = -Infinity;
  votes = new Map();

  expire(now) {
    if (now - this.lastMatch >= 1500) this.name = null;
    for (const [name, time] of this.votes) if (now - time > 1000) this.votes.delete(name);
  }

  vote(name, now) {
    this.expire(now);
    if (!name) return;
    if (!this.name && this.votes.has(name)) this.name = name;
    if (name === this.name) this.lastMatch = now;
    this.votes.set(name, now);
  }
}

function iou([x,y,w,h], [a,b,c,d]) {
  const area = Math.max(0, Math.min(x+w,a+c)-Math.max(x,a)) *
    Math.max(0, Math.min(y+h,b+d)-Math.max(y,b));
  return area / (w*h + c*d - area);
}

export class Tracker {
  tracks = [];
  next = 1;
  epoch = 0;

  update(boxes, now) {
    this.tracks = this.tracks.filter(t => now - t.seen < (t.shirt ? 3500 : 1500));
    const pairs = boxes.flatMap((box, i) => this.tracks.map(track =>
      ({ i, track, score: iou(box, track.raw) }))).sort((a,b) => b.score-a.score);
    const matches = new Map();
    const used = new Set();
    for (const {i, track, score} of pairs) {
      if (score < 0.3 || used.has(track) || matches.has(i)) continue;
      matches.set(i, track);
      used.add(track);
    }
    // Check raw positions before updating any track. Smoothing can hide a swap.
    const unsafe = boxes.map((box,i) => {
      const t = matches.get(i);
      const [x,y,w,h] = box;
      const expanded = [x-w*.2,y-h*.2,w*1.4,h*1.4];
      return boxes.some((b,j) => i!==j && iou(expanded,b)>0) ||
        this.tracks.some(other => other!==t && now-other.seen<400 && iou(expanded,other.raw)>0);
    });
    for (const t of this.tracks) if (!used.has(t)) {
      t.chain = null;
      t.identity = new Identity();
      if (boxes.some(b=>iou(b,t.raw)>0)) t.shirt=null;
    }
    return boxes.map((box, i) => {
      let t = matches.get(i);
      if (!t) {
        t = { id: this.next++, identity: new Identity(), due: 0, filters: box.map(() => new OneEuro()) };
        this.tracks.push(t);
      }
      if (unsafe[i] || (t.chain && now-t.seen>400) || (t.raw && iou(t.raw,box)<.55)) {
        t.chain = null;
        t.shirt = null;
        t.identity = new Identity();
      }
      if (!unsafe[i] && !t.chain) t.chain = ++this.epoch;
      t.identity.expire(now);
      const smooth = box.map((v,j) => t.filters[j].update(v, now));
      t.jitter = t.box ? Math.hypot(smooth[0]-t.box[0], smooth[1]-t.box[1]) : 0;
      t.box = smooth;
      t.raw = box;
      t.seen = now;
      return t;
    });
  }
}

export function bridge(t, rgb, now) {
  if (!rgb) { t.shirt = null; return null; }
  if (t.chain && t.identity.name && now-t.identity.lastMatch<400) {
    t.shirt = {rgb, name:t.identity.name, time:t.identity.lastMatch};
  }
  const s = t.shirt;
  if (!s || now-s.time>3500 || Math.hypot(...rgb.map((v,i)=>v-s.rgb[i]))>35) {
    t.shirt = null;
    return null;
  }
  return s.name;
}
