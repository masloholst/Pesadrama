/** Where a dragged item lands among the others, given their horizontal centers in display order. */
export function insertionIndex(centers: number[], x: number) {
  return centers.filter((center) => center < x).length
}

/** Moves `id` to `index` (counted without the moved item itself). */
export function moveId(ids: string[], id: string, index: number) {
  const rest = ids.filter((item) => item !== id)
  return [...rest.slice(0, index), id, ...rest.slice(index)]
}
