import { act, cleanup, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import Replay from './Replay'
import { whatIf } from './client'
import { routes, type Config } from './data'
import { newTrace } from './trace'

vi.mock('./client',()=>({whatIf:vi.fn()}))
vi.mock('../components/mimo',()=>({speakMimo:vi.fn()}))

it('shows ghost scenery then a picture podium without charts',async()=>{
  vi.useFakeTimers()
  try {
    const config:Config={engine:'WAP7',coaches:['chair','slr'],route:routes.plains}
    const actual={seconds:20,topKmh:80,neededBanker:false,completed:true,slipSeconds:0,kWh:1,trace:newTrace()}
    const results=['original','VB8','WDP4D'].map((label,i)=>({...actual,label,config,seconds:20+i}))
    vi.mocked(whatIf).mockResolvedValue({results,lesson:'Good trip!'})
    const {container}=render(<Replay config={config} actual={actual} exit={vi.fn()} choose={vi.fn()}/>)
    const charts='meter,progress,polyline,[role="meter"],[role="progressbar"],.lp-lane'
    await act(()=>vi.advanceTimersByTimeAsync(1900))
    expect(screen.getByLabelText('Ghost trains')).toBeTruthy()
    expect(container.querySelector(charts)).toBeNull()
    await act(()=>vi.advanceTimersByTimeAsync(15100))
    expect(container.querySelectorAll('.lp-podium canvas')).toHaveLength(3)
    expect(screen.getByText(/Good trip/)).toBeTruthy()
    expect(container.querySelector(charts)).toBeNull()
  } finally { cleanup();vi.useRealTimers() }
})
