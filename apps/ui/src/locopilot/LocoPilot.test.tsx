import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import LocoPilot from './LocoPilot'
import { speakMimo } from '../components/mimo'

vi.mock('../components/mimo', () => ({ speakMimo: vi.fn() }))
afterEach(() => {
  cleanup()
  localStorage.removeItem('locopilot.yard')
  localStorage.removeItem('locopilot.lean')
})
function tap(name: RegExp) {
  fireEvent.click(screen.getByRole('button', { name }))
}
function yard() {
  render(<LocoPilot home={vi.fn()} />)
  return screen.getByLabelText('Train')
}

it('pairs the maglev with its guideways and switches back to rails', () => {
  const train = yard()
  tap(/Bharat Maglev/)
  for (const size of [7, 12, 16]) {
    tap(new RegExp('^' + size + ' cars$'))
    expect(train.children).toHaveLength(size)
  }
  tap(/Rameswaram → Kanyakumari/)
  expect(train.children).toHaveLength(16)
  expect(screen.queryByText('Plains')).toBeNull()
  tap(/Mumbai → Delhi/)
  expect(speakMimo).toHaveBeenLastCalledWith('Mumbai → Delhi!')
  tap(/WAP-7$/)
  expect(screen.queryByRole('button', { name: '16 cars' })).toBeNull()
  tap(/Bharat Maglev/)
  tap(/Kanyakumari → Rameswaram/)
  expect(train.children).toHaveLength(7)
})

it('keeps one locked SLR last, even at the 24 coach limit', () => {
  const train = yard()
  tap(/Undo/)
  expect(train.children).toHaveLength(3)
  const pantry = screen.getByRole('button', { name: /Pantry/ })
  for (let i = 0; i < 25; i++) fireEvent.click(pantry)
  expect(train.children).toHaveLength(26)
  expect(train.lastElementChild).toHaveAttribute('aria-label', 'SLR')
  expect(screen.getAllByLabelText('Pantry')).toHaveLength(23)
  tap(/Undo/)
  expect(train.children).toHaveLength(25)
})

it('adds matching cars between two cabs and limits bullet sets to 16', () => {
  const train = yard()
  tap(/Vande Bharat/)
  expect(train.children).toHaveLength(2)
  tap(/Vande Bharat car/)
  expect(train.children).toHaveLength(3)
  expect(screen.queryByLabelText('SLR')).toBeNull()
  expect(screen.queryByText('Pantry')).toBeNull()
  tap(/Bullet train/)
  expect(screen.getByRole('button', { name: /Mumbai–Ahmedabad HSR/ })).toHaveAttribute('aria-pressed', 'true')
  const add = screen.getByRole('button', { name: /Bullet train car/ })
  for (let i = 0; i < 15; i++) fireEvent.click(add)
  expect(train.children).toHaveLength(16)
  tap(/Trial run/)
  tap(/WAP-7$/)
  expect(screen.queryByText(/Trial run/)).toBeNull()
})

it('replaces the second engine and keeps the guard behind mixed freight', () => {
  const train = yard()
  tap(/Second WAG9/)
  tap(/Second WDP4D/)
  tap(/Tank/)
  tap(/BOXN/)
  expect(train.children).toHaveLength(6)
  expect(train.lastElementChild).toHaveAttribute('aria-label', 'SLR')
})

it('restores steam to its first permitted route and filters by engine', () => {
  localStorage.setItem('locopilot.yard', JSON.stringify({ engine: 'Steam', place: 'kerala', cars: ['chair'] }))
  yard()
  expect(screen.getByRole('button', { name: /Kasara/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByText(/Kerala/)).toBeNull()
  tap(/WDP-4D/)
  tap(/Rajasthan/)
  tap(/Vande Bharat/)
  expect(screen.getByRole('button',{name:/Rajasthan/})).toHaveAttribute('aria-pressed','true')
  tap(/WAP-7$/)
  expect(screen.queryByText(/Rajasthan/)).toBeNull()
  expect(screen.getByRole('button', { name: /Plains/ })).toHaveAttribute('aria-pressed', 'true')
})

it('offers the mountain routes only to their assigned engines', () => {
  yard()
  for (const name of ['Heritage Steam','Coal Freight','WDP-4D','WAP-7','Vande Bharat']) {
    tap(new RegExp(name + '$'))
    expect(!!screen.queryByText('Nilgiri hills')).toBe(name === 'Heritage Steam')
    expect(!!screen.queryByText('Andhra Pradesh · Araku valley')).toBe(name === 'Coal Freight' || name === 'WDP-4D')
  }
})

it('cycles the two picture buttons and Mimo names the choice', () => {
  yard()
  const time = screen.getByRole('button', { name: 'Sky: Changing' })
  expect(time.textContent).toBe('🌗')
  fireEvent.click(time)
  expect(speakMimo).toHaveBeenLastCalledWith('Day!')
  fireEvent.click(screen.getByRole('button', { name: 'Weather: Surprise' }))
  expect(speakMimo).toHaveBeenLastCalledWith('Sun!')
  cleanup()
  yard()
  expect(screen.getByRole('button', { name: 'Sky: Day' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Weather: Sun' })).toBeVisible()
  localStorage.removeItem('locopilot.sky')
})

it('can start a freight-only consist and restore it', () => {
  yard()
  tap(/Last car/)
  tap(/Container flat/)
  cleanup()
  const train = yard()
  expect(train.children).toHaveLength(3)
  expect(train.children[1]).toHaveAttribute('aria-label', 'Container flat')
})

it('uses pictures instead of charts in the yard and every driving view',()=>{
  const context=vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null)
  try {
    yard()
    const charts='progress,meter,polyline,[role="progressbar"],[role="meter"],[aria-label="Route profile"]'
    expect(document.querySelector(charts)).toBeNull()
    tap(/^Drive$/)
    expect(screen.queryByRole('button',{name:/lean/i})).toBeNull()
    expect(screen.getByRole('button',{name:'Outside'}).getAttribute('aria-pressed')).toBe('true')
    tap(/Auto/)
    for(const name of [/Cockpit/,/Movie/,/Outside/]) {
      tap(name)
      expect(screen.getAllByRole('slider')).toHaveLength(2)
      expect(document.querySelector(charts)).toBeNull()
      const desk=screen.getByLabelText('Driving desk').closest('.lp-cab')
      if(name.source==='Cockpit') expect(desk).toBeVisible()
      else expect(desk).not.toBeVisible()
    }
  } finally { context.mockRestore() }
})

it('shares one camera cycle between the picture and C',()=>{
  const context=vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null)
  try {
    yard()
    tap(/Bharat Maglev/)
    tap(/^7 cars$/)
    tap(/^Drive$/)
    tap(/Cycle camera/)
    expect(speakMimo).toHaveBeenLastCalledWith('Coach 3!')
    fireEvent.keyDown(window,{key:'C'})
    expect(speakMimo).toHaveBeenLastCalledWith('Coach 5!')
    tap(/Cycle camera/)
    fireEvent.keyDown(window,{key:'c'})
    expect(screen.getByRole('button',{name:'Cockpit'})).toHaveAttribute('aria-pressed','true')
    tap(/Cycle camera/)
    expect(speakMimo).toHaveBeenLastCalledWith('Behind the engine!')
  } finally { context.mockRestore() }
})

it('keeps the camera test off Drive even when the Setup beta is enabled',()=>{
  localStorage.setItem('locopilot.lean','on')
  const context=vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null)
  try {
    yard()
    tap(/^Drive$/)
    expect(screen.getByRole('button',{name:'Outside'})).toBeVisible()
    expect(screen.getByRole('button',{name:'Movie'})).toBeVisible()
    expect(screen.getByText('km/h',{selector:'.lp-speed small'})).toBeVisible()
    expect(screen.queryByRole('button',{name:'Test camera'})).toBeNull()
    expect(screen.queryByText('Camera off')).toBeNull()
    expect(document.querySelector('.lp-drive video')).toBeNull()
  } finally { context.mockRestore() }
})

it('names the steam and freight cards and restores a full coal rake', () => {
  const train = yard()
  tap(/Heritage Steam/)
  expect(speakMimo).toHaveBeenCalledWith(expect.stringContaining('Heritage Steam'))
  tap(/Coal Freight/)
  expect(speakMimo).toHaveBeenCalledWith(expect.stringContaining('Coal Freight'))
  for (const n of [10,20,40]) {
    tap(new RegExp('^' + n + ' coal wagons'))
    expect(train.children).toHaveLength(n + 2)
    expect(train.lastElementChild).toHaveAttribute('aria-label','SLR')
  }
  cleanup()
  expect(yard().children).toHaveLength(42)
})

it('keeps goods routes exclusive and the rake when changing freight engines', () => {
  const train = yard()
  expect(screen.queryByText(/JNPT/)).toBeNull()
  tap(/WAG-12B/)
  tap(/Mixed goods/)
  tap(/^90 wagons$/)
  tap(/Dankuni/)
  tap(/WDG-4/)
  tap(/^.*WAG-9$/)
  expect(train.children).toHaveLength(92)
  expect(screen.getAllByLabelText('Steel coils')).toHaveLength(30)
  tap(/WAP-7$/)
  expect(screen.queryByText(/Dankuni/)).toBeNull()
  expect(train.children).toHaveLength(3)
})

it('offers Kashmir passenger stock and snow only on the matching route', () => {
  yard()
  expect(screen.queryByText(/Kashmir/)).toBeNull()
  tap(/WDP-4D/)
  tap(/Kashmir/)
  expect(screen.queryByText('BOXN coal')).toBeNull()
  tap(/Vande Bharat/)
  expect(screen.getByRole('button',{name:/Kashmir/}).getAttribute('aria-pressed')).toBe('true')
  for(let i=0;i<6&&!screen.queryByLabelText('Weather: Snow');i++) tap(/Weather:/)
  expect(screen.getByLabelText('Weather: Snow')).toBeTruthy()
  tap(/Plains/)
  expect(screen.queryByLabelText('Weather: Snow')).toBeNull()
  localStorage.removeItem('locopilot.sky')
})

it('filters North-East services and fixes the short mixed rake',()=>{
  yard()
  tap(/Guwahati/)
  tap(/Vande Bharat/)
  expect(screen.getByRole('button',{name:/Guwahati/})).toHaveAttribute('aria-pressed','true')
  expect(screen.queryByText(/Lumding/)).toBeNull()
  tap(/WDP-4D/)
  expect(screen.queryByText(/Guwahati/)).toBeNull()
  tap(/Lumding/)
  tap(/WDG-4/)
  tap(/Lumding/)
  expect(screen.getByText(/20 mixed wagons/)).toBeTruthy()
  expect(screen.queryByText(/90 wagons/)).toBeNull()
})

it('filters state cards, announces the line and keeps local weather on its route',()=>{
  yard()
  tap(/Vande Bharat/)
  tap(/Kerala/)
  expect(vi.mocked(speakMimo).mock.calls.at(-1)?.[0]).toContain('Kerala · Thiruvananthapuram')
  for(let i=0;i<6&&!screen.queryByLabelText('Weather: Monsoon');i++) tap(/Weather:/)
  expect(screen.getByLabelText('Weather: Monsoon')).toBeTruthy()
  tap(/Rajasthan/)
  for(let i=0;i<6&&!screen.queryByLabelText('Weather: Sandstorm');i++) tap(/Weather:/)
  expect(screen.getByLabelText('Weather: Sandstorm')).toBeTruthy()
  tap(/Vijayawada/)
  expect(screen.queryByLabelText('Weather: Sandstorm')).toBeNull()
  tap(/WDP-4D/)
  tap(/Bengaluru/)
  tap(/Sakleshpur/)
  tap(/Coal Freight/)
  expect(screen.queryByText(/Bengaluru/)).toBeNull()
  expect(screen.getAllByRole('button',{name:/Sakleshpur/})).toHaveLength(1)
  tap(/WDG-4/)
  tap(/Visakhapatnam port/)
  tap(/Sakleshpur/)
  expect(screen.queryByText(/Vijayawada/)).toBeNull()
  localStorage.removeItem('locopilot.sky')
})
