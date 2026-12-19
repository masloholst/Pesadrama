type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

const isField = (target: EventTarget | null): target is Field =>
  target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement

function messageFor(field: Field) {
  const { validity } = field
  if (validity.valid) return ''
  if (validity.valueMissing) return 'Please fill out this field.'
  if (validity.typeMismatch) return 'Please enter a valid email address.'
  if (validity.patternMismatch) return 'Please enter the time as HH:MM, for example 18:01.'
  if (validity.tooShort && 'minLength' in field) return `Please use at least ${field.minLength} characters.`
  return 'Please enter a valid value.'
}

/** Browsers show form errors in the phone's language; the app is English only. */
export function installEnglishValidation() {
  const clear = (event: Event) => { if (isField(event.target)) event.target.setCustomValidity('') }
  document.addEventListener('invalid', (event) => {
    if (!isField(event.target)) return
    event.target.setCustomValidity('')
    event.target.setCustomValidity(messageFor(event.target))
  }, true)
  // A custom message keeps the field invalid until it is cleared.
  for (const type of ['input', 'change', 'focusout']) document.addEventListener(type, clear, true)
}
