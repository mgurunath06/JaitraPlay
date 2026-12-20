import kasara from './kasara.json'

// Units throughout: tonnes, metres, seconds, kN, kW. Limits in km/h.
export const engines = {
  // Wikipedia, Indian locomotive class WAP-7
  WAP7: { mass: 123, power: 4740, te: 322.4, limit: 140, cars: 0 },
  // Wikipedia WDP-4 and India Rail Info, 4500 hp variant
  WDP4D: { mass: 126, power: 3360, te: 429, limit: 135, cars: 0 },
  WAP7HS: { mass: 123, power: 4740, te: 322.4, limit: 160, cars: 0 },
  // Heritage Pacific estimates including the loaded tender. Freight uses WAG-9 ratings.
  Steam: { mass: 170, power: 1500, te: 135, limit: 100, cars: 0 },
  Freight: { mass: 123, power: 4564, te: 475, limit: 100, cars: 0 },
  // Approximate freight ratings, combined for both 12B sections.
  WAG12B: { mass: 180, power: 8950, te: 706, limit: 100, cars: 0 },
  WDG4: { mass: 126, power: 2983, te: 540, limit: 100, cars: 0 },
  WAG9: { mass: 123, power: 4564, te: 475, limit: 100, cars: 0 },
  // Modular units: estimated per-car mass and ratings per powered car.
  VB: { mass: 24.5, power: 840, te: 106.4, limit: 160, design: 180, cars: 2 },
  VBS: { mass: 29, power: 1000, te: 110, limit: 200, cars: 2 },
  E5: { mass: 45, power: 2400, te: 130, limit: 320, design: 350, cars: 2 },
  // Estimated distributed linear motor ratings per car for the fictional corridor.
  L0: { mass: 32, power: 3600, te: 36, limit: 500, design: 550, cars: 7 },
  // LP-01 Vande Bharat trainset totals, 20-car mass estimated at 24.5 t/car
  VB8: { mass: 200, power: 3360, te: 425.6, limit: 160, cars: 8 },
  VB16: { mass: 392, power: 6720, te: 851.2, limit: 160, cars: 16 },
  VB20: { mass: 490, power: 8400, te: 1064, limit: 160, cars: 20 },
}
// LP-01 WAG-9, used in pairs
export const banker = { mass: 123, power: 4564, te: 475 }
// LP-01 LHB tare figures, pantry tuned for gameplay
export const tare = { chair: 39.5, ac3: 45.6, sleeper: 41, general: 40.7, pantry: 45, slr: 38.2, coal: 76, tank: 68, flat: 62, covered: 70 }
export type Coach = keyof typeof tare
export type Segment = {
  guideway?: string // departure city
  goods?: boolean
  region?: string
  standard?: boolean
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
  second?: Loco
  middle?: number
  trial?: boolean
  coaches: Coach[]
  route: Segment[]
  banker?: 'auto' | 'off' | 'paired'
}

// LP-01 game distances and gradients, intermediate speed limits tuned for play.
export function track(length: number, limit: number, options: Partial<Segment> = {}): Segment {
  return { length, limit, grade: 0, radius: 0, wet: false, electrified: true, ...options }
}
// OSM chainages in metres. Keep the LP-01 ruling gradient and nominal curve resistance.
function kasaraRoute() {
  const end = kasara.points.at(-1)![0]
  const summit = 11000
  const cuts = [0, 1000, summit, end, ...kasara.tunnels.flat(), ...kasara.bridges.flat()].sort((a,b) => a-b)
  return cuts.slice(1).map((to,i) => {
    const from = cuts[i]
    const climb = from >= 1000 && from < summit
    return track(to-from, climb ? 45 : 80, {
      grade: climb ? 1/37 : 0, radius: climb ? 350 : 0,
      tunnel: kasara.tunnels.some(([a,b]) => from >= a && to <= b),
      bridge: kasara.bridges.some(([a,b]) => from >= a && to <= b),
      summit: to === summit, station: to === end ? 'Igatpuri' : undefined,
    })
  })
}

export const routes = {
  plains: [track(3000, 130), track(3000, 130, { grade: 1 / 200, station: 'Plains' })],
  kasara: kasaraRoute(),
  konkan: [
    track(1500, 100, { grade: 1 / 150 }), track(1500, 80, { grade: -1 / 150, wet: true, bridge: true }),
    track(1500, 90, { grade: 1 / 150, wet: true }), track(1500, 100, { grade: -1 / 150, bridge: true, station: 'Konkan' }),
  ],
  desert: [
    track(1600,120,{region:'Jaipur'}), track(1800,120,{region:'Hill forts',radius:4200}),
    track(1000,100,{region:'Jodhpur',station:'Jodhpur'}),
    track(2400,120,{region:'Thar',radius:5100}), track(1200,100,{region:'Golden fort',station:'Jaisalmer'}),
  ],
}

export type Loco = 'WAP7' | 'WAP7HS' | 'WDP4D' | 'WAG9'
export const yardRoutes = {
  ...routes,
  speed: [track(14000, 200, { station: 'Speed track' })],
  hsrReturn: [track(30000, 350, { standard: true, station: 'Mumbai' })],
  hsr: [track(30000, 350, { standard: true, station: 'Ahmedabad' })],
}

// Compressed coastal legs. Pamban occupies the same stretch in both directions.
function coast(from: string, station: string, reverse: boolean) {
  const lengths = reverse ? [3000, 5000, 40000] : [40000, 5000, 3000]
  return lengths.map((length, i) => track(length, 500, {
    guideway: from, electrified: false, bridge: i === 1, station: i === 2 ? station : undefined,
  }))
}
function leg(guideway: string, region: string, length: number, grade = 0, station?: string) {
  return track(length, 500, { guideway, region, grade, station, electrified: false })
}
export const guideways = {
  delhi: [
    leg('Mumbai', 'Mumbai coast', 12000),
    leg('Mumbai', 'Gujarat plains', 32000),
    leg('Mumbai', 'Aravalli hills', 16000, .012),
    leg('Mumbai', 'Delhi skyline', 32000, 0, 'Delhi'),
  ],
  bangalore: [
    leg('Chennai', 'Eastern Ghats', 20000, .018),
    leg('Chennai', 'Bangalore plateau', 32000, 0, 'Bangalore'),
  ],
  pamban: coast('Chennai', 'Rameswaram', false),
  cape: coast('Rameswaram', 'Kanyakumari', true),
  island: coast('Kanyakumari', 'Rameswaram', false),
  chennai: coast('Rameswaram', 'Chennai', true),
}

// Equal, opposite S-bends bring each climbing section back to the valley axis.
function mountain(tea: boolean) {
  const limit = tea ? 36 : 55
  const leg = (length: number, options: Partial<Segment> = {}) =>
    track(length, limit, { electrified: !tea, ...options })
  const route = [leg(600)]
  const grade = tea ? 1/32 : 1/45
  const bend = { grade, radius: tea ? 320 : 480 }
  const sections = tea ? 3 : 5
  for (let i = 0; i < sections; i++) {
    const last = i === sections - 1
    route.push(
      leg(200, bend), leg(200, { ...bend, tunnel: true }),
      leg(250, { grade, bridge: true }),
      leg(200, { ...bend, tunnel: !tea }), leg(200, { ...bend, summit: last }),
      leg(300, { station: last ? (tea ? 'Coonoor' : 'Araku') : tea ? ['Kallar', 'Hillgrove'][i] : undefined }),
    )
  }
  return route
}

export const mountainRoutes = { nilgiri: mountain(true), araku: mountain(false) }
export const goodsEngines = ['WAG12B','WAG9','WDG4'] as const
export const goodsCounts = [20,45,90]
export function goodsRake(n: number, mixed: boolean) {
  const pattern = mixed ? ['covered','tank','flat'] as const : ['flat'] as const
  return Array.from({length:n}, (_,i) => pattern[i % pattern.length])
}

function goodsLeg(region: string, length: number, grade = 0, bridge = false, station?: string) {
  return track(length, 100, { goods:true, region, grade, bridge, station })
}
export const goodsRoutes = {
  western: [
    goodsLeg('Mumbai · JNPT port',1200), goodsLeg('Gujarat plains',3200,.002),
    goodsLeg('Narmada',600,0,true), goodsLeg('Salt pans',2400,-.002),
    goodsLeg('Sabarmati',600,0,true), goodsLeg('Ahmedabad yard',1400,0,false,'Ahmedabad yard'),
  ],
  eastern: [
    goodsLeg('Dankuni · West Bengal',1000), goodsLeg('Hooghly',600,0,true),
    goodsLeg('Bengal paddy',2000), goodsLeg('Dhanbad coal belt',2200,.0025),
    goodsLeg('Ganga plains',2400,-.002), goodsLeg('Prayagraj',600,0,true),
    goodsLeg('Ganga plains',1800), goodsLeg('Kanpur',600,0,true),
    goodsLeg('Delhi yard',1600,0,false,'Delhi yard'),
  ],
}
// Compressed USBRL. Keep the two spans straight and level for the bridge geometry.
export const kashmir = [
  track(900,100,{region:'Jammu Tawi',grade:.009,radius:2100}),
  track(350,90,{tunnel:true,grade:.01}),
  track(550,90,{station:'Katra',region:'Vaishno Devi',grade:.006}),
  track(300,80,{tunnel:true}), track(200,80),
  track(500,80,{bridge:true,region:'Anji Khad'}),
  track(600,80,{station:'Reasi',radius:1500}),
  track(350,80,{tunnel:true}), track(250,80),
  track(800,80,{bridge:true,region:'Chenab'}),
  track(400,90,{grade:.012,radius:1200}), track(550,90,{tunnel:true,grade:.012}),
  track(300,90,{radius:950}), track(400,90,{tunnel:true}),
  track(550,90,{station:'Banihal'}),
  track(2200,100,{tunnel:true,region:'Pir Panjal'}),
  track(700,100,{station:'Qazigund',grade:-.005}),
  track(1100,110,{radius:2600}), track(1100,110,{station:'Srinagar'}),
]
export const passengerCoach = (kind:Coach) => !['coal','tank','flat','covered'].includes(kind)
// Compressed North-East runs. Keep spans level and on straight track.
const assam = [
  track(800,90,{region:'Guwahati',radius:1800}),
  track(1200,85,{region:'Saraighat · Brahmaputra',bridge:true}),
  track(1600,120,{region:'Assam paddy',station:'Rangiya'}),
  track(1400,130,{region:'Bamboo villages',radius:3200}),
  track(400,110,{region:'Manas',bridge:true}),
  track(1600,120,{region:'Bhutan foothills',station:'New Bongaigaon'}),
  track(1800,130,{region:'Tea gardens',radius:2900}),
  track(600,100,{region:'Teesta',bridge:true}),
  track(1200,90,{station:'New Jalpaiguri'}),
]
const barak = [
  track(800,70,{region:'Lumding',grade:.008}),
  ...[1,1,-1,-1].flatMap((sign,i)=>[
    track(400,60,{radius:820,grade:sign*.013}),
    track(400,60,{tunnel:true,grade:sign*.012}),
    track(400,60,{bridge:true,region:['Dayang','Haflong hills','Jatinga','Barak'][i]}),
    track(200,60,{radius:700,grade:sign*.01}),
    track(400,60,{tunnel:true,grade:sign*.01}),
    track(600,60,{station:i===1?'New Haflong':undefined}),
  ]),
  track(800,70,{station:'Silchar'}),
].map(s=>({...s,electrified:false}))
const barakGoods = barak.map(s=>({...s,goods:true}))
const kerala = [
  track(1200,120,{region:'Thiruvananthapuram',wet:true}),
  track(1600,110,{region:'Backwaters',radius:3600,wet:true}),
  track(800,100,{station:'Kochi'}), track(2000,130,{region:'Arabian Sea',wet:true}),
  track(1400,110,{station:'Kasaragod'}),
]
const sakleshpur = [
  track(600,70,{region:'Sakleshpur'}),
  ...Array.from({length:5},(_,i)=>[
    track(200,65,{radius:850,grade:-.01}), track(400,65,{tunnel:true,grade:-.012}),
    track(200,65,{bridge:true}), track(200,65,{tunnel:i%2===0}),
  ]).flat(),
  track(800,70,{station:'Subrahmanya'}),
]
const mysuru = [track(1600,110,{region:'Bengaluru'}),track(1400,110,{radius:4000}),track(1000,100,{station:'Mysuru'})]
const port = [track(1200,90,{region:'Port'}),track(1200,90,{region:'Bay of Bengal',station:'Visakhapatnam'})]
const andhra = [
  track(1800,130,{region:'Vijayawada'}), track(2000,100,{region:'Godavari',bridge:true}),
  track(800,100,{station:'Rajahmundry'}), track(1400,120,{radius:3500}), ...port,
]
const vizagGoods = port.map(s=>({...s,goods:true}))
const ghatGoods = sakleshpur.map(s=>({...s,goods:true}))
export const allRoutes = { kerala, sakleshpur, mysuru, andhra, vizagGoods, ghatGoods, assam, barak, barakGoods, kashmir, ...goodsRoutes, ...yardRoutes, ...mountainRoutes, ...guideways }
export type RouteId = keyof typeof allRoutes
const hills: RouteId[] = ['kasara', 'konkan']
const wired: RouteId[] = ['plains', 'speed', ...hills]
const valleyRoutes: RouteId[] = [...wired, 'kashmir', 'assam', 'kerala', 'andhra', 'desert']
export const routesByEngine: Record<Config['engine'], RouteId[]> = {
  Steam: [...hills, 'nilgiri','sakleshpur','desert'], Freight: [...hills, 'araku','sakleshpur'],
  WAP7: [...wired, 'assam','kerala','andhra'], WAP7HS: wired, WAG9: [...wired,'western','eastern','vizagGoods','ghatGoods'],
  WAG12B: ['western','eastern','vizagGoods','ghatGoods'], WDG4: ['western','eastern','barakGoods','vizagGoods','ghatGoods'], WDP4D: [...wired, 'kashmir', 'barak', 'desert', 'araku','sakleshpur','mysuru'],
  VB: valleyRoutes, VBS: wired, VB8: valleyRoutes, VB16: valleyRoutes, VB20: valleyRoutes,
  E5: ['hsr', 'hsrReturn'],
  L0: ['pamban', 'cape', 'island', 'chennai', 'delhi', 'bangalore'],
}

export function preferredRoute(engine: Config['engine'], place: RouteId) {
  const allowed = routesByEngine[engine]
  return allowed.includes(place) ? place : allowed[0]
}

// The comparison worker receives cloned segments. Match both ends of guideways.
export function routeId(route: Segment[]) {
  return (Object.keys(allRoutes) as RouteId[]).find(id =>
    allRoutes[id][0].goods === route[0].goods &&
    allRoutes[id][0].guideway === route[0].guideway &&
    allRoutes[id].at(-1)?.station === route.at(-1)?.station)
}

export function modular(id: Config['engine']) {
  return id === 'L0' || id === 'VB' || id === 'VBS' || id === 'E5'
}

export function ratings(c: Config) {
  const e = engines[c.engine]
  if (modular(c.engine)) {
    const cars = 2 + (c.middle ?? (c.engine === 'L0' ? 5 : 0))
    const motors = c.engine === 'L0' ? cars : Math.ceil(cars / 2)
    return { cars, mass: cars * e.mass, power: motors * e.power, te: motors * e.te,
      limit: c.engine === 'E5' && c.trial ? 330 : e.limit }
  }
  if (!c.second) return e
  const other = engines[c.second]
  return { cars: 0, mass: e.mass + other.mass, te: e.te + other.te, power: e.power + other.power,
    limit: Math.min(e.limit, other.limit) }
}

export function configError(c: Config) {
  if (!c.route.length || c.route.some(s => !!s.guideway !== (c.engine === 'L0')))
    return 'Bharat Maglev floats only on its own special guideway!'
  if (c.route.at(-1)?.station === 'Srinagar' && (!routesByEngine[c.engine].includes('kashmir') ||
      c.second || c.banker === 'paired' || !c.coaches.every(passengerCoach)))
    return 'Choose Vande Bharat or a WDP-4D passenger train for Kashmir.'
  const end = c.route.at(-1)?.station
  if (['Kasaragod','Subrahmanya','Mysuru','Visakhapatnam','Jaisalmer'].includes(end ?? '')) {
    const id=routeId(c.route)
    if (!id || !routesByEngine[c.engine].includes(id) || c.second || c.banker === 'paired' ||
        (!c.route[0].goods && !c.coaches.every(k=>c.engine==='Freight' ? k==='coal'||k==='slr' : passengerCoach(k))))
      return 'Choose a matching train for this route.'
  }
  if (end === 'Silchar' && c.route[0].goods) {
    if (c.engine !== 'WDG4' || c.coaches.length !== 21 || c.coaches[0] !== 'covered')
      return 'Choose a WDG-4 with 20 mixed wagons for the Barak valley.'
  } else if (end === 'Silchar' || end === 'New Jalpaiguri') {
    if (!routesByEngine[c.engine].includes(end === 'Silchar' ? 'barak' : 'assam') ||
        c.second || c.banker === 'paired' || !c.coaches.every(passengerCoach))
      return 'Choose a matching passenger train for this route.'
  }
  if (c.route[0].goods) {
    if (!goodsEngines.some(id => id === c.engine) || c.second || c.banker === 'paired')
      return 'Choose one goods engine for the freight corridor.'
    const n = c.coaches.length - 1
    if (!goodsCounts.includes(n) || c.coaches[n] !== 'slr' ||
        goodsRake(n,c.coaches[0] === 'covered').some((kind,i) => kind !== c.coaches[i]))
      return 'Choose a goods rake with a brake van.'
  }
  if (c.engine === 'L0' && (![5, 10, 14].includes(c.middle ?? 5) || c.banker === 'paired'))
    return 'Choose a 7, 12 or 16 car maglev without helpers.'
  if (c.route.some(s => !!s.standard !== (c.engine === 'E5')))
    return 'Only the bullet train fits the Mumbai–Ahmedabad high-speed line.'
  if (c.second && (engines[c.engine].cars || !Object.hasOwn(engines, c.second) || engines[c.second].cars))
    return 'Use two locomotives for a double-header.'
  if (modular(c.engine) && (c.coaches.length || !Number.isInteger(c.middle ?? 0)
    || (c.middle ?? 0) < 0 || (c.middle ?? 0) > (c.engine === 'E5' ? 14 : 24)))
    return 'Use matching cars only. Bullet trains take up to 16 cars.'
  if (c.coaches.includes('slr') && c.coaches.indexOf('slr') !== c.coaches.length - 1)
    return 'The guard van goes last.'
  if (c.second && c.second !== 'WDP4D' && c.route.some(s => !s.electrified))
    return 'The second engine needs overhead wires.'

  if (c.engine !== 'L0' && ((c.engine !== 'WDP4D' && c.engine !== 'WDG4' && c.engine !== 'Steam') || c.banker === 'paired') && c.route.some(s => !s.electrified))
    return 'This train needs overhead wires. Try the WDP-4D diesel here!'
}
