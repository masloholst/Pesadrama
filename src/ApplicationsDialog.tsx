import { useState } from 'react'
import { ExternalLink, Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import { DateField } from './DateField'
import { APPLICATION_STATUSES, applicationStats, knownWorks } from './applications'
import type { Application, ApplicationStatus } from './types'

type Save = (applications: Application[]) => Promise<void>
const changed = (applications: Application[], item: Application, part: Partial<Application>) =>
  applications.map((other) => other.id === item.id ? { ...other, ...part } : other)

/** The day she applied, changed from a calendar. */
export function AppliedDate({ item, applications, language, onChange }: { item: Application; applications: Application[]; language: string; onChange: Save }) {
  return <div className="application-date"><DateField key={item.day} defaultValue={item.day} language={language} onChange={(day) => void onChange(changed(applications, item, { day }))} /></div>
}

/** The works sent with one application: typed, or picked from the ones named before. */
export function WorksField({ item, applications, onChange }: { item: Application; applications: Application[]; onChange: Save }) {
  const { t } = useTranslation()
  const [work, setWork] = useState('')
  const works = item.works ?? []
  const offered = knownWorks(applications).filter((name) => !works.includes(name))
  const save = (next: string[]) => void onChange(changed(applications, item, { works: next }))
  const add = () => { const name = work.trim(); if (name && !works.includes(name)) save([...works, name]); setWork('') }
  const list = `works-${item.id}`
  return <div className="application-works">
    {works.map((name) => <span key={name} className="work-chip">{name}
      <button type="button" aria-label={`${t('delete')} ${name}`} onClick={() => save(works.filter((other) => other !== name))}><X aria-hidden="true" /></button></span>)}
    <span className="work-add">
      <input value={work} list={list} maxLength={200} placeholder={offered.length ? t('pickWork') : t('workName')} aria-label={t('workName')}
        onChange={(event) => setWork(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add() } }} />
      <datalist id={list}>{offered.map((name) => <option key={name} value={name} />)}</datalist>
      <button type="button" aria-label={t('add')} disabled={!work.trim()} onClick={add}><Plus aria-hidden="true" /></button>
    </span>
  </div>
}

/** The open calls she applied to, how each went, and how many were accepted. */
export function ApplicationsDialog({ applications, language, onChange, onClose }: {
  applications: Application[]; language: string; onChange: Save; onClose: () => void
}) {
  const { t } = useTranslation()
  const stats = applicationStats(applications)
  const sorted = [...applications].sort((a, b) => b.day.localeCompare(a.day))

  return <Backdrop onClose={onClose}><div className="edit-card applications-dialog" role="dialog" aria-modal="true" aria-labelledby="applications-title">
    <button type="button" className="modal-close" onClick={onClose} aria-label={t('cancel')}><X size={18} /></button>
    <h2 id="applications-title">{t('applications')}</h2>
    {sorted.length > 0 && <p className="application-stats">{t('applicationsSummary', stats)}</p>}
    {sorted.length === 0 && <p className="tasks-empty">{t('noApplications')}</p>}
    {sorted.map((item) => <section key={item.id} className={`application status-${item.status}`}>
      {item.url ? <a className="application-title" href={item.url} target="_blank" rel="noreferrer">{item.title}<ExternalLink aria-hidden="true" /></a>
        : <strong className="application-title">{item.title}</strong>}
      <div className="application-row">
        <AppliedDate item={item} applications={applications} language={language} onChange={onChange} />
        <select value={item.status} aria-label={t('applicationStatus')}
          onChange={(event) => void onChange(changed(applications, item, { status: event.target.value as ApplicationStatus }))}>
          {APPLICATION_STATUSES.map((status) => <option key={status} value={status}>{t(`applicationStatus_${status}`)}</option>)}
        </select>
      </div>
      <WorksField item={item} applications={applications} onChange={onChange} />
    </section>)}
  </div></Backdrop>
}
