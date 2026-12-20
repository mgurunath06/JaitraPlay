// Tuning for how driving feels. What-if never reads the boost.
export const feel={
  // Multiplies tractive effort, power, adhesion and the EMU comfort ramp. 1 = real engine.
  // Lowest tenth that takes WAP-7 + 12 LHB + SLR to 60 in 7 s and 100 in 13 s on Plains. Reaching 100 with
  // that train needs about 23 MW on average; the real engine has 4.7, so the guide value of 2 to 3 cannot do it.
  kidBoost:6.3,
  // Steep climbs keep the real engine so heavy trains still call the helpers.
  boostMaxGrade:1/100,
  // The local ahead is further along, otherwise its red signal hides the boost.
  boostTrafficSeconds:160,
  dayMinutes:8,
  fov:{cab:[60,72],outside:[55,68],fullAt:150},
  blurFrom:60,
  streaksFrom:100,
  cheers:{50:'Fifty! Here we go!',100:'One hundred! So fast!',150:'One hundred and fifty! Wow!',
    200:'Two hundred!',300:'Three hundred! Flying low!',400:'Four hundred! Whoosh!',500:'Five hundred! Bharat Maglev!'} as Record<number,string>,
  hornReach:150,
  hornZone:300,
}

// Adaptive quality drops these from the left when the lowest resolution is still slow.
export const effectOrder=['blur','streaks','details','shake','fov'] as const
export type Effects=Record<typeof effectOrder[number],boolean>
export function effects(dropped=0):Effects {
  return Object.fromEntries(effectOrder.map((name,i)=>[name,i>=dropped])) as Effects
}

export function speedMark(before:number,now:number) {
  return Object.keys(feel.cheers).map(Number).filter(mark=>before<mark&&now>=mark).at(-1)
}