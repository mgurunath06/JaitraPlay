// Units throughout: tonnes, metres, seconds, kN, kW. Limits in km/h.
export const engines = {
  // Wikipedia, Indian locomotive class WAP-7
  WAP7: { mass: 123, power: 4740, te: 322.4, limit: 140, cars: 0 },
  // Wikipedia WDP-4 and India Rail Info, 4500 hp variant
  WDP4D: { mass: 126, power: 3360, te: 429, limit: 135, cars: 0 },
  // LP-01 Vande Bharat trainset totals, 20-car mass estimated at 24.5 t/car
  VB8: { mass: 200, power: 3360, te: 425.6, limit: 160, cars: 8 },
  VB16: { mass: 392, power: 6720, te: 851.2, limit: 160, cars: 16 },
  VB20: { mass: 490, power: 8400, te: 1064, limit: 160, cars: 20 },
}
// LP-01 WAG-9, used in pairs
export const banker = { mass: 123, power: 4564, te: 475 }
// LP-01 LHB tare figures, pantry tuned for gameplay
export const tare = { chair: 39.5, ac3: 45.6, sleeper: 41, general: 40.7, pantry: 45, slr: 38.2 }
export type Coach = keyof typeof tare
export type Segment = {
  length: number
  grade: number // signed rise/run
  radius: number // zero for straight
  electrified: boolean
  wet: boolean
  limit: number
  tunnel?: boolean
  bridge?: boolean
  station?: string // at segment end
  summit?: boolean
}
export type Config = {
  engine: keyof typeof engines
  coaches: Coach[]
  route: Segment[]
  banker?: 'auto' | 'off' | 'paired'
}

// LP-01 game distances and gradients, intermediate speed limits tuned for play.
export function track(length: number, limit: number, options: Partial<Segment> = {}): Segment {
  return { length, limit, grade: 0, radius: 0, wet: false, electrified: true, ...options }
}
const ghat = { grade: 1 / 37, radius: 350 }
export const routes = {
  plains: [track(3000, 130), track(3000, 130, { grade: 1 / 200, station: 'Plains' })],
  kasara: [
    track(1000, 80), track(900, 45, ghat), track(800, 45, { ...ghat, tunnel: true }),
    track(1300, 45, { ...ghat, summit: true, station: 'Igatpuri' }),
  ],
  konkan: [
    track(1500, 100, { grade: 1 / 150 }), track(1500, 80, { grade: -1 / 150, wet: true, bridge: true }),
    track(1500, 90, { grade: 1 / 150, wet: true }), track(1500, 100, { grade: -1 / 150, bridge: true, station: 'Konkan' }),
  ],
  desert: [track(8000, 120, { electrified: false, station: 'Desert' })],
}

export function configError(c: Config) {
  if ((c.engine !== 'WDP4D' || c.banker === 'paired') && c.route.some(s => !s.electrified))
    return 'This train needs overhead wires. Try the WDP-4D diesel here!'
}
