import { readSettings } from "../setup/settings";

let master: GainNode | undefined;

function updateVolume() {
  if (master) master.gain.value = readSettings().volumeCap ?? .7;
}

export function output() {
  if (!master) {
    const context = new AudioContext();
    master = context.createGain();
    updateVolume();
    master.connect(context.destination);
    window.addEventListener("jaitra:settings-changed", updateVolume);
  }
  return master;
}

export function previewTone() {
  const bus = output();
  const context = bus.context as AudioContext;
  if (context.state === "suspended") void context.resume();
  const tone = context.createOscillator();
  const envelope = context.createGain();
  const now = context.currentTime;
  envelope.gain.setValueAtTime(0, now);
  envelope.gain.linearRampToValueAtTime(.15, now + .02);
  envelope.gain.linearRampToValueAtTime(0, now + .35);
  tone.connect(envelope);
  envelope.connect(bus);
  tone.start();
  tone.stop(now + .35);
}
