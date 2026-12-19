/** Turns typed digits into 24-hour HH:MM: 1801 → 18:01, 930 → 09:30, 187 → 18:07. */
export function formatTimeInput(value: string): string {
  // A typed separator after one digit means a one-digit hour: "9:" or "9.".
  let digits = value.trim().replace(/^(\d)\D+/, '0$1').replace(/\D/g, '')
  if (/^([3-9]|2[4-9])/.test(digits)) digits = `0${digits}`
  if (/^\d\d[6-9]/.test(digits)) digits = `${digits.slice(0, 2)}0${digits.slice(2)}`
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2, 4)}` : digits
}

/** Fills in what was not typed: 18 → 18:00, 18:3 → 18:30. */
export function completeTimeInput(value: string): string {
  const formatted = formatTimeInput(value)
  if (!formatted) return ''
  const [hours, minutes = ''] = formatted.split(':')
  return `${hours.padStart(2, '0')}:${minutes.padEnd(2, '0')}`
}
