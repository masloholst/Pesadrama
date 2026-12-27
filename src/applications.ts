import type { Application, ApplicationStatus } from './types'

export const APPLICATION_STATUSES: ApplicationStatus[] = ['applied', 'answered', 'rejected', 'accepted', 'expired']

const day = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
const optional = (value: unknown) => value === undefined || typeof value === 'string'

export function isApplication(item: unknown): item is Application {
  const value = item as Partial<Application> | null
  return Boolean(value) && typeof value!.id === 'string' && day(value!.day) && typeof value!.title === 'string' && value!.title.trim() !== '' &&
    [value!.url, value!.organizer, value!.deadline].every(optional) &&
    (value!.works === undefined || (Array.isArray(value!.works) && value!.works.every((work) => typeof work === 'string'))) &&
    APPLICATION_STATUSES.includes(value!.status as ApplicationStatus) && (value!.statusDay === undefined || day(value!.statusDay))
}

/** How the applications went: answered counts every reply, rejections and acceptances included; expired means the dates passed with no reply. */
export function applicationStats(applications: Application[]) {
  const count = (status: ApplicationStatus) => applications.filter((item) => item.status === status).length
  const total = applications.length
  const accepted = count('accepted')
  const rejected = count('rejected')
  const expired = count('expired')
  const replied = total - count('applied') - expired
  const percent = (part: number) => total ? Math.round(part / total * 100) : 0
  return { total, waiting: count('applied'), answered: count('answered'), rejected, accepted, expired, replied, acceptance: percent(accepted), replyRate: percent(replied) }
}

/** Every work named in some application, most used first, to offer again. */
export function knownWorks(applications: Application[]) {
  const counts = new Map<string, number>()
  for (const work of applications.flatMap((item) => item.works ?? [])) counts.set(work, (counts.get(work) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([work]) => work)
}
