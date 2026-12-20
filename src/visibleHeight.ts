/** The phone keyboard lies over the page without resizing it; dialogs take the height left above it from `--visible-height`. */
export function watchVisibleHeight() {
  const viewport = window.visualViewport
  if (!viewport) return
  // Multiplied by the scale, so that zooming in does not shrink the dialogs.
  const update = () => document.documentElement.style.setProperty('--visible-height', `${Math.round(viewport.height * viewport.scale)}px`)
  viewport.addEventListener('resize', update)
  update()
}
