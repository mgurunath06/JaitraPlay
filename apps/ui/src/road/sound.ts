export function sound(cap: number, quiet = false) {
  const ctx = new AudioContext(),
    master = ctx.createGain(),
    engine = ctx.createOscillator();
  master.gain.value = cap * 0.2;
  master.connect(ctx.destination);
  engine.type = "triangle";
  engine.connect(master);
  if (!quiet) engine.start();
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const wind = ctx.createBufferSource(),
    gain = ctx.createGain(),
    filter = ctx.createBiquadFilter();
  wind.buffer = noise;
  wind.loop = true;
  wind.connect(filter).connect(gain).connect(master);
  gain.gain.value = 0;
  wind.start();
  function note(hz: number, delay = 0, level = 0.6, length = 0.24) {
    const osc = ctx.createOscillator(),
      g = ctx.createGain(),
      start = ctx.currentTime + delay;
    osc.frequency.value = hz;
    osc.connect(g).connect(master);
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(level, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, start + length);
    osc.start(start);
    osc.stop(start + length);
  }
  let beat = 0;
  return {
    note,
    whoosh() {
      const air = ctx.createGain(),
        low = ctx.createBiquadFilter(),
        now = ctx.currentTime;
      wind.connect(low).connect(air).connect(master);
      low.frequency.setValueAtTime(350, now);
      low.frequency.exponentialRampToValueAtTime(2400, now + 0.15);
      air.gain.setValueAtTime(0, now);
      air.gain.linearRampToValueAtTime(0.75, now + 0.12);
      air.gain.linearRampToValueAtTime(0, now + 0.55);
      setTimeout(() => {
        if (ctx.state !== "closed") wind.disconnect(low);
      }, 650);
    },
    horn(echo: boolean) {
      note(392);
      note(523, 0.2);
      if (echo) {
        note(392, 0.46, 0.23);
        note(523, 0.66, 0.16);
      }
    },
    lullaby() {
      if (ctx.currentTime < beat) return;
      note([330, 392, 494, 440, 392, 330, 294, 262][Math.floor(ctx.currentTime / 1.2) % 8], 0, 0.27, 2.4);
      beat = ctx.currentTime + 1.19;
    },
    update(speed: number) {
      engine.frequency.setTargetAtTime(32 + speed * 3, ctx.currentTime, 0.05);
      gain.gain.value = speed * 0.012;
      filter.frequency.value = 300 + speed * 35;
      if (speed > 2 && ctx.currentTime > beat) {
        note([262, 330, 392, 440, 392, 330, 294, 330][Math.floor(ctx.currentTime * 2) % 8], 0, 0.14, 0.45);
        beat = ctx.currentTime + 0.48;
      }
    },
    resume: () => void ctx.resume(),
    close: () => void ctx.close(),
  };
}
