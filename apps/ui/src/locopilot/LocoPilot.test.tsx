import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import LocoPilot from './LocoPilot'
import { speakMimo } from '../components/mimo'

vi.mock('../components/mimo', () => ({ speakMimo: vi.fn() }))
afterEach(() => {
  cleanup()
  localStorage.removeItem('locopilot.yard')
})
function tap(name: RegExp) {
  fireEvent.click(screen.getByRole('button', { name }))
}
function yard() {
  render(<LocoPilot home={vi.fn()} />)
  return screen.getByLabelText('Train')
}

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

it('offers only fixed Vande Bharat sets without an extra van', () => {
  const train = yard()
  tap(/Vande Bharat/)
  for (const size of [8, 16, 20]) {
    tap(new RegExp(String(size)))
    expect(train.children).toHaveLength(size)
    expect(screen.queryByLabelText('SLR')).toBeNull()
    expect(screen.queryByText('Pantry')).toBeNull()
  }
})

it('explains missing wires and keeps diesel on desert until undo', () => {
  yard()
  tap(/Desert/)
  for (const name of [/WAP-7/, /Vande Bharat/]) {
    tap(name)
    expect(speakMimo).toHaveBeenLastCalledWith(expect.stringContaining('overhead wires'))
    expect(screen.getByRole('button', { name: /WDP/ })).toHaveAttribute('aria-pressed', 'true')
  }
  tap(/Undo/)
  expect(screen.getByRole('button', { name: /WAP/ })).toHaveAttribute('aria-pressed', 'true')
})
