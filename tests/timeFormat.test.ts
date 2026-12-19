import { expect, it } from 'vitest'
import { completeTimeInput, formatTimeInput } from '../src/timeFormat'

it.each([['1801', '18:01'], ['930', '09:30'], ['9:30', '09:30'], ['9.3', '09:3'], ['187', '18:07'], ['18:', '18'], ['2530', '02:53'], ['22:235', '22:23'], ['', '']])(
  'formats %s as %s', (typed, expected) => expect(formatTimeInput(typed)).toBe(expected))

it.each([['18', '18:00'], ['9', '09:00'], ['1', '01:00'], ['18:3', '18:30'], ['18:01', '18:01'], ['', '']])(
  'completes %s to %s', (typed, expected) => expect(completeTimeInput(typed)).toBe(expected))

it('gives a valid time for every four digits', () => {
  for (let number = 0; number < 10000; number += 1) {
    expect(completeTimeInput(String(number).padStart(4, '0'))).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/)
  }
})
