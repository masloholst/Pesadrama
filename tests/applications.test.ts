import { expect, it } from 'vitest'
import { applicationStats, isApplication, knownWorks } from '../src/applications'
import type { Application } from '../src/types'

const item = (id: string, status: Application['status'], works?: string[]): Application => ({ id, day: '2026-12-27', title: id, status, ...(works ? { works } : {}) })

it('counts acceptance and replies', () => {
  const stats = applicationStats([item('a', 'applied'), item('b', 'rejected'), item('c', 'accepted'), item('d', 'answered'), item('e', 'expired')])
  expect(stats).toMatchObject({ total: 5, waiting: 1, rejected: 1, accepted: 1, expired: 1, replied: 3, acceptance: 20, replyRate: 60 })
  expect(applicationStats([]).acceptance).toBe(0)
})

it('checks applications and offers known works, most used first', () => {
  expect(isApplication(item('a', 'applied', ['Flood']))).toBe(true)
  expect(isApplication({ ...item('a', 'applied'), status: 'won' })).toBe(false)
  expect(isApplication({ ...item('a', 'applied'), works: [1] })).toBe(false)
  expect(knownWorks([item('a', 'applied', ['Fire', 'Flood']), item('b', 'applied', ['Flood'])])).toEqual(['Flood', 'Fire'])
})
