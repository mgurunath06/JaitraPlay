const rate = ms => 1000 * ms.length / ms.reduce((a,b) => a+b, 0)

function sample(times, events) {
  const ms = [], long = []
  for (let i=1; i<times.length; i++) {
    const start = times[i-1], end = times[i]
    ms.push(end-start)
    if (end-start <= 1000/54) continue
    const ran = {}
    for (const [at,name,duration] of events) {
      if (at >= end || at+duration < start) continue
      const stat = ran[name] ??= {calls:0, ms:0}
      stat.calls++
      stat.ms += Math.min(end,at+duration)-Math.max(start,at)
    }
    long.push({frame:i, start, ms:end-start, ran})
  }
  const worst = [...ms].sort((a,b)=>b-a).slice(0,Math.ceil(ms.length/100))
  return {avg:rate(ms), low:rate(worst), ms, long}
}

function median(samples) {
  if (samples.length !== 3) throw Error('Three complete runs required')
  const middle = key => samples.map(s=>s[key]).sort((a,b)=>a-b)[1]
  return {avg:middle('avg'), low:middle('low')}
}

module.exports = {sample, median}
