import { track } from './data'

// Original LP-01 three-kilometre climb from rest, independent of station approaches.
const hill = { grade: 1 / 37, radius: 350 }
export const climb = [
  track(900, 45, hill), track(800, 45, { ...hill, tunnel: true }),
  track(1300, 45, { ...hill, summit: true, station: 'Igatpuri' }),
]
