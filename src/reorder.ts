export interface Box { left: number; top: number; width: number; height: number }

/** Where a dragged item lands among the others, which flow in rows from left to right. */
export function insertionIndex(boxes: Box[], x: number, y: number) {
  return boxes.filter(({ left, top, width, height }) => top + height < y || (top <= y && left + width / 2 < x)).length
}

/** Moves `id` to `index` (counted without the moved item itself). */
export function moveId(ids: string[], id: string, index: number) {
  const rest = ids.filter((item) => item !== id)
  return [...rest.slice(0, index), id, ...rest.slice(index)]
}
