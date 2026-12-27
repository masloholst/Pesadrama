import { useState } from 'react'
import { ExternalLink, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Backdrop } from './Backdrop'
import { DateField } from './DateField'
import { askConfirm } from './dialogStore'
import { APPLICATION_STATUSES, applicationStats, knownWorks } from './applications'
import type { Application, ApplicationStatus } from './types'

/** The works sent with one application: typed or picked from the ones named before. */
export function WorksField({ item, applications, language, onChange }: { item: Application; applications: Application[]; language: string; onChange: (applications: Application[]) => Promise<void> }) {
  const { t } = useTranslation()
  const [work, setWork] = useState('')
  const works = item.works ?? []
  const offered = knownWorks(applications).filter((name) => !works.includes(name))
  const change = (part: Partial<Application>) => void onChange(applications.map((other) => other.id === item.id ? { ...other, ...part } : other))
  const save = (works: string[]) => change({ works })
  const add = () => { const name = work.trim(); if (name && !works.includes(name)) save([...works, name]); setWork('') }
  const list = `works-${item.id}`
  return <div className="application-works">
    <div className="application-date"><span>{t('appliedOn')}</span><DateField key={item.day} defaultValue={item.day} language={language} onChange={(day) => change({ day })} /></div>
    <span className="works-label">{t('worksSent')}</span>
    {works.length > 0 && <div className="work-chips">{works.map((name) => <span key={name}>{name}
      <button type="button" aria-label={`${t('delete')} ${name}`} onClick={() => save(works.filter((other) => other !== name))}><X aria-hidden="true" /></button></span>)}</div>}
    <div className="work-add">
      <input value={work} list={list} maxLength={200} placeholder={t('workName')} aria-label={t('workName')}
        onChange={(event) => setWork(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add() } }} />
      <datalist id={list}>{offered.map((name) => <option key={name} value={name} />)}</datalist>
      {offered.length > 0 && <select className="work-pick" value="" aria-label={t('pickWork')} onChange={(event) => { if (event.target.value) save([...works, event.target.value]) }}>
        <option value="">{t('pickWork')}</option>{offered.map((name) => <option key={name} value={name}>{name}</option>)}</select>}
      <button type="button" className="button secondary" disabled={!work.trim()} onClick={add}>{t('add')}</button>
    </div>
  </div>
}

/** The open calls she applied to, how each went, and how many were accepted. */
export function ApplicationsDialog({ applications, today, language, onChange, onClose }: {
  applications: Application[]; today: string; language: string; onChange: (applications: Application[]) => Promise<void>; onClose: () => void
}) {
  const { t } = useTranslation()
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [day, setDay] = useState(today)
  const stats = applicationStats(applications)
  const sorted = [...applications].sort((a, b) => b.day.localeCompare(a.day))

  const setStatus = (item: Application, status: ApplicationStatus) =>
    void onChange(applications.map((other) => other.id === item.id ? { ...other, status, statusDay: today } : other))
  const remove = async (item: Application) => {
    if (await askConfirm(t('deleteApplicationConfirm', { name: item.title }), t('delete'))) await onChange(applications.filter((other) => other.id !== item.id))
  }
  const add = async () => {
    const link = url.trim()
    await onChange([...applications, { id: crypto.randomUUID(), day: day || today, title: title.trim(), ...(link ? { url: /^https?:\/\//.test(link) ? link : `https://${link}` } : {}), status: 'applied' }])
    setTitle('')
    setUrl('')
  }

  return <Backdrop onClose={onClose}><div className="edit-card tasks-dialog applications-dialog" role="dialog" aria-modal="true" aria-labelledby="applications-title">
    <button type="button" className="modal-close" onClick={onClose} aria-label={t('cancel')}><X size={18} /></button>
    <h2 id="applications-title">{t('applications')}</h2>
    <dl className="application-stats">
      <div><dt>{t('applicationsSent')}</dt><dd>{stats.total}</dd></div>
      <div><dt>{t('applicationsAccepted')}</dt><dd>{stats.accepted} · {stats.acceptance}%</dd></div>
      <div><dt>{t('applicationsRejected')}</dt><dd>{stats.rejected}</dd></div>
      <div><dt>{t('applicationsReplied')}</dt><dd>{stats.replied} · {stats.replyRate}%</dd></div>
    </dl>
    {sorted.length === 0 && <p className="tasks-empty">{t('noApplications')}</p>}
    <ul className="application-list">{sorted.map((item) => <li key={item.id} className={`application status-${item.status}`}>
      <div className="application-head">
        {item.url ? <a href={item.url} target="_blank" rel="noreferrer">{item.title}<ExternalLink aria-hidden="true" /></a> : <strong>{item.title}</strong>}
        <button type="button" className="flow-remove" aria-label={`${t('delete')} ${item.title}`} onClick={() => void remove(item)}><X aria-hidden="true" /></button>
      </div>
      {item.deadline && <small>{t('deadline')}: {item.deadline}</small>}
      <WorksField item={item} applications={applications} language={language} onChange={onChange} />
      <div className="application-status" role="group" aria-label={t('applicationStatus')}>
        {APPLICATION_STATUSES.map((status) => <button type="button" key={status} aria-pressed={item.status === status} onClick={() => setStatus(item, status)}>{t(`applicationStatus_${status}`)}</button>)}
      </div>
    </li>)}</ul>
    <form className="application-add" onSubmit={(event) => { event.preventDefault(); if (title.trim()) void add() }}>
      <h3>{t('addApplication')}</h3>
      <input value={title} maxLength={200} placeholder={t('applicationName')} aria-label={t('applicationName')} onChange={(event) => setTitle(event.target.value)} />
      <input value={url} maxLength={500} inputMode="url" placeholder={t('applicationLink')} aria-label={t('applicationLink')} onChange={(event) => setUrl(event.target.value)} />
      <input type="date" value={day} max={today} aria-label={t('appliedOn')} onChange={(event) => setDay(event.target.value)} />
      <button className="button primary" disabled={!title.trim()}>{t('add')}</button>
    </form>
  </div></Backdrop>
}
