export interface Zone { id: string; name: string; x: number; y: number; width: number; height: number }
export interface SetupSettings {
  volumeCap?: number;
  voiceURI?: string;
  microphoneId: string;
  microphoneProcessing?: boolean;
  cameraId: string;
  roomMode?: boolean;
  activePlay?: boolean;
  extraPlayCamera?: boolean;
  cameraHud?: boolean;
  zones: Zone[];
  voiceAliases: Record<string, string>;
  bigKid?: boolean;
  headSteer?: boolean;
  roadMinutes?: number;
  reducedMotion?: boolean;
  weeklyFocus?: string;
}
const key = "jaitra.setup.v1";
const defaults: SetupSettings = { microphoneId: "", cameraId: "", zones: [], voiceAliases: {} };
export function readSettings(): SetupSettings {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<SetupSettings>;
    return {
      volumeCap: typeof data.volumeCap === "number" && Number.isFinite(data.volumeCap)
        ? Math.max(0, Math.min(1, data.volumeCap)) : .7,
      voiceURI: typeof data.voiceURI === "string" ? data.voiceURI : "",
      microphoneId: typeof data.microphoneId === "string" ? data.microphoneId : "",
      microphoneProcessing: data.microphoneProcessing === true,
      cameraId: typeof data.cameraId === "string" ? data.cameraId : "",
      roomMode: data.roomMode === true,
      activePlay: data.activePlay !== false,
      extraPlayCamera: data.extraPlayCamera === true,
      cameraHud: data.cameraHud === true,
      zones: Array.isArray(data.zones) ? data.zones.filter((z) => z && typeof z.name === "string" && z.name.length <= 30 && typeof z.id === "string" && [z.x, z.y, z.width, z.height].every((n) => Number.isFinite(n) && n >= 0 && n <= 1) && z.width > 0 && z.height > 0 && z.x + z.width <= 1.001 && z.y + z.height <= 1.001).slice(0, 8) : [],
      voiceAliases: data.voiceAliases && typeof data.voiceAliases === "object" ? Object.fromEntries(Object.entries(data.voiceAliases).filter(([a, b]) => a.length <= 80 && typeof b === "string" && b.length <= 40).slice(0, 50)) : {},
      bigKid: data.bigKid === true, headSteer: data.headSteer === true,
      roadMinutes: Math.max(1, Math.min(60, Number(data.roadMinutes) || 15)),
      reducedMotion: data.reducedMotion === true,
      weeklyFocus: typeof data.weeklyFocus === "string" ? data.weeklyFocus.replace(/[^a-zA-Z, ]/g, "").slice(0, 80) : "",
    };
  } catch { return { ...defaults }; }
}
export function saveSettings(settings: SetupSettings): void {
  localStorage.setItem(key, JSON.stringify(settings));
  window.dispatchEvent(new Event("jaitra:settings-changed"));
}
