import { expect, it } from 'vitest'
import { pickDate } from '../src/period'

const week = { from: '2026-12-13', to: '2026-12-19' }

it('shows one day when one date is tapped in either calendar', () => {
  for (const edge of ['from', 'to'] as const) {
    expect(pickDate(week, edge, '2025-12-19')).toMatchObject({ from: '2025-12-19', to: '2025-12-19' })
    expect(pickDate(pickDate(week, edge, '2025-12-01'), edge, '2025-12-19')).toMatchObject({ from: '2025-12-19', to: '2025-12-19' })
  }
})

it('makes a range when both calendars are tapped', () => {
  expect(pickDate(pickDate(week, 'from', '2025-12-19'), 'to', '2025-12-25')).toMatchObject({ from: '2025-12-19', to: '2025-12-25' })
  expect(pickDate(pickDate(week, 'to', '2025-12-25'), 'from', '2025-12-19')).toMatchObject({ from: '2025-12-19', to: '2025-12-25' })
  expect(pickDate(pickDate(week, 'from', '2025-12-19'), 'to', '2025-12-10')).toMatchObject({ from: '2025-12-10', to: '2025-12-10' })
})
