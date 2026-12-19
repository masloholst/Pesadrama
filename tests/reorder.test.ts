import { expect, it } from 'vitest'
import { insertionIndex, moveId } from '../src/reorder'

it('moves a dragged tag to the position under the finger', () => {
  expect(insertionIndex([50, 150, 250], 10)).toBe(0)
  expect(insertionIndex([50, 150, 250], 160)).toBe(2)
  expect(insertionIndex([50, 150, 250], 300)).toBe(3)
  expect(moveId(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a'])
  expect(moveId(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b'])
  expect(moveId(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'b', 'c'])
})
