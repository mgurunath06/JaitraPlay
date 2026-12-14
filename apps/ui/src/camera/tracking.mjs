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
  personId = null;
  checked = false;
  lastMatch = -Infinity;
  votes = [];
  disagreement = null;
  at = -Infinity;

  expire(now) {
    this.votes = this.votes.filter(v => now - v.at <= 1500);
    if (this.disagreement && now - this.disagreement.last > 1200) this.disagreement = null;
  }

  vote(name, now, personId = name, weight = 1) {
    if (now <= this.at) return;
    this.at = now;
    this.expire(now);
    this.votes.push({name, personId, at:now, weight});
    const recent = this.votes.filter(v => now - v.at <= 950);
    const agreeing = recent.filter(v => v.personId === personId);
    const sum = votes => votes.reduce((total, v) => total + v.weight * (1 - (now-v.at)/2000), 0);
    const consensus = agreeing.length >= 3 && sum(agreeing) >= .72 * sum(recent);
    if (this.name && this.personId === personId) {
      this.lastMatch = now;
      this.name = name;
      this.disagreement = null;
      return;
    }
    if (this.name) {
      this.disagreement ??= {start:now, last:now};
      this.disagreement.last = now;
      if (now - this.disagreement.start < 3000) return;
    }
    if (!consensus) return;
    this.name = name;
    this.personId = personId;
    this.checked = true;
    this.disagreement = null;
    if (name) this.lastMatch = now;
  }

  reject(personId) {
    if (this.personId !== personId) return;
    this.name = null;
    this.personId = null;
    this.lastMatch = -Infinity;
    this.votes = [];
    this.disagreement = null;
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

  update(boxes, now, appearance = () => null, body = () => false) {
    this.tracks = this.tracks.filter(t => now - t.seen < (t.shirt ? 3500 : 1500));
    const pairs = boxes.flatMap((box, i) => this.tracks.map(track =>
      ({ i, track, score: iou(box, track.raw) }))).sort((a,b) => b.score-a.score);
    const matches = new Map();
    const used = new Set();
    for (const {i, track, score} of pairs) {
      if (score < 0.3 || used.has(track) || matches.has(i)) continue;
      if (track.missed && track.identity.name &&
          (!track.shirt || !sameShirt(track.shirt.rgb, appearance(boxes[i])) ||
           (now-track.seen>600 && !track.missBody))) continue;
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
      t.missed = true;
      if (boxes.some(b=>iou(b,t.raw)>0)) {
        t.shirt = null;
        t.identity = new Identity();
        t.emotion = undefined;
      }
      t.carried = !!t.shirt && now-t.seen < 3500 && sameShirt(t.shirt.rgb, appearance(t.raw)) && body(t.raw);
      t.missBody ||= t.carried;
    }
    return boxes.map((box, i) => {
      let t = matches.get(i);
      if (!t) {
        t = { id: this.next++, identity: new Identity(), due: 0, filters: box.map(() => new OneEuro()) };
        this.tracks.push(t);
      }
      if (unsafe[i]) {
        t.chain = null;
        t.shirt = null;
        t.identity = new Identity();
        t.emotion = undefined;
      } else if ((t.chain && now-t.seen>800) || (t.raw && iou(t.raw,box)<.55)) {
        t.chain = null;
      }
      if (!unsafe[i] && !t.chain) {
        t.chain = ++this.epoch;
        t.pending = false;
      }
      t.identity.expire(now);
      const smooth = box.map((v,j) => t.filters[j].update(v, now));
      t.jitter = t.box ? Math.hypot(smooth[0]-t.box[0], smooth[1]-t.box[1]) : 0;
      t.box = smooth;
      t.raw = box;
      t.seen = now;
      t.missed = false;
      t.missBody = false;
      t.carried = false;
      return t;
    });
  }
}

function sameShirt(a, b) {
  return !!b && a.reduce((sum, value, i) => sum + Math.abs(value-b[i]), 0) < .8;
}

export function bridge(t, rgb, now) {
  if (rgb && t.chain && t.identity.name && now-t.identity.lastMatch<450) t.shirt = {rgb};
}

// Replay held-out decisions with a recurring two-second gap in usable face frames.
// The previous policy reset on a detector miss and expired names after 1.5 seconds.
export function replayHeldOut(accepts, previous) {
  const identity = new Identity();
  let lastVote = -Infinity, lastMatch = -Infinity, wasNamed = false;
  let firstConfirm = null, flips = 0;
  for (let at=0;at<60000;at+=250) {
    const phase = at%5000;
    const unseen = phase>=2500 && phase<3500;
    const unusable = phase>=2500 && phase<4500;
    const accepted = !!accepts[Math.floor(at/5000)%accepts.length];
    let named;
    if (previous) {
      if (unseen) lastVote = lastMatch = -Infinity;
      if (!unusable && accepted && at%500===0) {
        if (at-lastVote<=1000) lastMatch = at;
        lastVote = at;
      }
      named = at-lastMatch<1500;
    } else {
      if (!unusable) identity.vote(accepted ? "match" : null,at);
      named = identity.name!==null;
    }
    if (firstConfirm!==null && wasNamed!==named) flips++;
    if (named && firstConfirm===null) firstConfirm=at;
    wasNamed=named;
  }
  return {firstConfirm, flips};
}
