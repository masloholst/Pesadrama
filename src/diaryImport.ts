import { DIARY_LINES } from './diary'

/** Keeps a day well under the size limit of one record in the cloud. */
export const LINE_LIMIT = 2000

// Russian, English and Spanish, in short and full forms.
const MONTHS = [
  'янв январь января jan january ene enero', 'фев февр февраль февраля feb february febrero', 'мар март марта mar march marzo',
  'апр апрель апреля apr april abr abril', 'май мая may mayo', 'июн июнь июня jun june junio', 'июл июль июля jul july julio',
  'авг август августа aug august ago agosto', 'сен сент сентябрь сентября sep sept september septiembre',
  'окт октябрь октября oct october octubre', 'ноя нояб ноябрь ноября nov november noviembre', 'дек декабрь декабря dec december dic diciembre',
].map((names) => names.split(' '))
const monthNumber = (name: string) => MONTHS.findIndex((names) => names.includes(name.toLowerCase())) + 1

const WEEKDAY = /^(?:пн|вт|ср|чт|пт|сб|вс|понедельник|вторник|среда|четверг|пятница|суббота|воскресенье|mon|tue|wed|thu|fri|sat|sun|(?:mon|tues|wednes|thurs|fri|satur|sun)day|lun|mié|jue|vie|sáb|dom|lunes|martes|miércoles|jueves|viernes|sábado|domingo)[.,]?\s+/i

interface FoundDate { year: number | null; month: number; day: number; rest: string; slash?: boolean }

/** A date at the start of the line. Without a year it counts only when nothing but a separator follows. */
function dateAt(source: string): FoundDate | null {
  const line = source.trim().replace(/^[#*\s"]+/, '').replace(WEEKDAY, '')
  const found = (year: string | undefined, month: number, day: string, rest: string, slash = false): FoundDate | null => {
    if (!month || (!year && !/^\s*(?:$|[:;\t–—-])/.test(rest))) return null
    return { year: year ? Number(year) + (year.length === 2 ? 2000 : 0) : null, month, day: Number(day), rest, slash }
  }
  let match = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?!\d)(.*)$/s.exec(line)
  if (match) return found(match[1], Number(match[2]), match[3], match[4])
  match = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)(.*)$/s.exec(line)
  if (match) return found(match[4], Number(match[3]), match[1], match[5], match[2] === '/')
  match = /^(\d{1,2})[./](\d{1,2})(?![\d.])(.*)$/s.exec(line)
  if (match && Number(match[2]) <= 12 && Number(match[1]) <= 31) return found(undefined, Number(match[2]), match[1], match[3])
  match = /^(\d{1,2})(?:st|nd|rd|th)?\s+(?:de\s+)?(\p{L}+)\.?,?(?:\s+(?:de\s+|del\s+)?(\d{4})(?!\d))?(.*)$/su.exec(line)
  if (match) return found(match[3], monthNumber(match[2]), match[1], match[4])
  match = /^(\p{L}+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?!\d)(?:,?\s+(\d{4})(?!\d))?(.*)$/su.exec(line)
  return match && found(match[3], monthNumber(match[1]), match[2], match[4])
}

/** Splits a long line at spaces. */
function pieces(line: string) {
  const result: string[] = []
  let rest = line
  while (rest.length > LINE_LIMIT) {
    const space = rest.lastIndexOf(' ', LINE_LIMIT)
    const end = space > LINE_LIMIT / 2 ? space : LINE_LIMIT
    result.push(rest.slice(0, end).trim())
    rest = rest.slice(end).trim()
  }
  return [...result, rest]
}

/** Puts any number of text lines into the five of the diary, in order; null when they do not fit. */
export function toDiaryLines(source: string[]): string[] | null {
  const texts = source.map((line) => line.trim()).filter(Boolean)
  // "1. …", "3) …": the numbers are the places in the day.
  const numbered = texts.map((line) => /^([1-5])[.)]\s+(.+)$/s.exec(line))
  const empty = () => Array.from({ length: DIARY_LINES }, () => '')
  if (texts.length && numbered.every((match) => match && match[2].length <= LINE_LIMIT) && new Set(numbered.map((match) => match![1])).size === texts.length) {
    const lines = empty()
    numbered.forEach((match) => { lines[Number(match![1]) - 1] = match![2] })
    return lines
  }
  const parts = texts.flatMap(pieces)
  if (parts.length <= DIARY_LINES) return empty().map((_, index) => parts[index] ?? '')

  // More than five: neighbours are joined so that the lines come out about equally long.
  const pack = (limit: (done: number, left: number) => number) => {
    const lines: string[] = []
    let left = parts.join(' ').length
    for (const part of parts) {
      const last = lines[lines.length - 1]
      if (last !== undefined && last.length + 1 + part.length <= limit(lines.length, left + last.length)) lines[lines.length - 1] = `${last} ${part}`
      else lines.push(part)
      left -= part.length + 1
    }
    return lines.length <= DIARY_LINES ? [...lines, ...empty()].slice(0, DIARY_LINES) : null
  }
  return pack((count, left) => Math.min(LINE_LIMIT, count >= DIARY_LINES ? LINE_LIMIT : Math.ceil(left / (DIARY_LINES - count + 1)) + 20)) ?? pack(() => LINE_LIMIT)
}

export interface ImportedDay { id: string; lines: string[] }
export interface DiaryImport {
  /** Oldest first, without days after today. */
  days: ImportedDay[]
  /** Some dates have no year, so `year` was used. */
  needsYear: boolean
  /** Dates that were left out: after today, impossible or with too much text. */
  skipped: string[]
}

/** Reads a text in which every day starts with its date. */
export function parseDiaryText(source: string, year: number, today: string): DiaryImport {
  const blocks: { date: FoundDate; title: string; texts: string[] }[] = []
  const read = source.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).map((line) => ({ line, found: dateAt(line) }))
  // Next to full dates, "8.10" at the start of a line is more likely a time or a number.
  const fullDates = read.some(({ found }) => found?.year)
  for (const { line, found } of read) {
    const date = fullDates && !found?.year ? null : found
    if (date) {
      // Table rows keep their cells apart; otherwise the text may follow a colon or a dash.
      const cells = /^\s*[;\t]/.test(date.rest) ? date.rest.split(date.rest.trimStart().startsWith(';') ? ';' : '\t')
        : [date.rest.replace(/^\s*(?:г\.|года?(?=\s|$|[:,.–—-]))?[\s:,.–—*"-]*/u, '')]
      blocks.push({ date, title: line.trim().slice(0, 40), texts: cells })
    } else blocks[blocks.length - 1]?.texts.push(line)
  }
  // 05/06/2025 is read day first unless some date in the text can only be month first.
  const monthFirst = blocks.some(({ date }) => date.slash && date.month > 12)
  const byDay = new Map<string, { title: string; texts: string[] }>()
  const skipped: string[] = []
  for (const { date, title, texts } of blocks) {
    const [month, day] = date.slash && monthFirst ? [date.day, date.month] : [date.month, date.day]
    const id = `${date.year ?? year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const real = new Date(`${id}T12:00:00Z`)
    if (Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== id || id > today) skipped.push(title)
    else byDay.set(id, { title, texts: [...byDay.get(id)?.texts ?? [], ...texts] })
  }
  const days: ImportedDay[] = []
  for (const [id, { title, texts }] of byDay) {
    const lines = toDiaryLines(texts)
    if (!lines) skipped.push(title)
    else if (lines.some(Boolean)) days.push({ id, lines })
  }
  return { days: days.sort((a, b) => a.id.localeCompare(b.id)), needsYear: blocks.some(({ date }) => date.year === null), skipped }
}

/** Text files come in UTF-8, UTF-16 or, from older Windows programs, in the Cyrillic code page. */
export function decodeText(data: ArrayBuffer) {
  const bytes = new Uint8Array(data)
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(data)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(data)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    return new TextDecoder('windows-1251').decode(data)
  }
}
