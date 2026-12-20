/**
 * The phone keyboard lies over the page without resizing it, and the browser slides the page up to the field being typed in.
 * Dialogs stay in the part that is left on the screen: `--visible-top` and `--visible-height`.
 */
export function watchVisibleHeight() {
  const viewport = window.visualViewport
  if (!viewport) return
  const update = () => {
    const { style } = document.documentElement
    // Multiplied by the scale, so that zooming in neither shrinks nor moves the dialogs.
    style.setProperty('--visible-height', `${Math.round(viewport.height * viewport.scale)}px`)
    style.setProperty('--visible-top', `${viewport.scale > 1.01 ? 0 : Math.round(viewport.offsetTop)}px`)
  }
  viewport.addEventListener('resize', update)
  viewport.addEventListener('scroll', update)
  update()
}
