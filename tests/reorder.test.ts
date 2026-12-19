import { expect, it } from 'vitest'
import { insertionIndex, moveId } from '../src/reorder'

it('moves a dragged tag to the position under the finger', () => {
  const box = (left: number, top: number) => ({ left, top, width: 100, height: 40 })
  const rows = [box(0, 0), box(110, 0), box(0, 50), box(110, 50)]
  expect(insertionIndex(rows, 10, 20)).toBe(0)
  expect(insertionIndex(rows, 70, 20)).toBe(1)
  expect(insertionIndex(rows, 300, 20)).toBe(2)
  expect(insertionIndex(rows, 10, 70)).toBe(2)
  expect(insertionIndex(rows, 300, 70)).toBe(4)
  expect(moveId(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a'])
  expect(moveId(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b'])
  expect(moveId(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'b', 'c'])
})
