import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, BarChart3, CalendarDays, Check, ChevronLeft, ChevronRight, CircleAlert, Copy, Download, Ellipsis, FileUp, LineChart, MessageSquare, Moon, Pencil, Send, Settings2, Settings, Sun, Tag as TagIcon, Target, Trash2, TrendingDown, TrendingUp, X } from 'lucide-react'
import { Line } from 'react-chartjs-2'
import { BarElement, CategoryScale, Chart as ChartJS, Filler, Legend, LinearScale, LineElement, PointElement, Tooltip, type ChartDataset } from 'chart.js'
import { useTranslation } from 'react-i18next'
import i18n from './i18n'
import { db, DEFAULT_SETTINGS, initializeDatabase } from './database'
import { measurementsFromMessages, parseBackup } from './backup'
import { applyMessage, calculateSummary, createMessage, formatWeight, getDayStart, getGoalGrams, getSleepAction, inferEntry, parseWeight } from './logic'
import { calculatePeriodStats, type StatsPeriod } from './stats'
import type { AppSettings, EntryKind, GoalDirection, Measurement, Message, SleepSession, Tag } from './types'
import './App.css'
import { registerSW } from 'virtual:pwa-register'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Legend, Filler)

type Screen = 'chat' | 'stats' | 'chart' | 'settings' | 'goal' | 'privacy'

function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function dateKey(timestamp: number) {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function dateTimeInput(timestamp: number) {
  return new Date(timestamp - new Date(timestamp).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function weightInputValue(grams: number, unit: AppSettings['unit']) {
  if (!grams) return ''
  return (unit === 'kg' ? grams / 1000 : grams / 453.59237).toFixed(2)
}

function formatTime(timestamp: number, language: string) {
  return new Date(timestamp).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
}

function timestampNow() {
  return Date.now()
}

function formatSignedWeight(grams: number, unit: AppSettings['unit']) {
  const sign = grams > 0 ? '+' : grams < 0 ? '−' : ''
  return `${sign}${formatWeight(Math.abs(grams), unit)}`
}

function formatShortDate(timestamp: number, language: string) {
  return new Date(timestamp).toLocaleDateString(language, { day: 'numeric', month: 'short' })
}

const STATS_PERIODS = ['1', '7', '30', '90', '365', 'all'] as const
type StatsView = typeof STATS_PERIODS[number]

function App() {
  const { t } = useTranslation()
  const [screen, setScreen] = useState<Screen>('chat')
  const [messages, setMessages] = useState<Message[]>([])
  const [measurements, setMeasurements] = useState<Measurement[]>([])
  const [sleep, setSleep] = useState<SleepSession[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [text, setText] = useState('')
  const [goalTargetDraft, setGoalTargetDraft] = useState('')
  const [dailyStepDraft, setDailyStepDraft] = useState(String(DEFAULT_SETTINGS.goal.dailyStepGrams))
  const [selectedDate, setSelectedDate] = useState('')
  const [chartPeriod, setChartPeriod] = useState('7')
  const [statsPeriod, setStatsPeriod] = useState<StatsView>('1')
  const [editing, setEditing] = useState<Message | null>(null)
  const [newTagDialog, setNewTagDialog] = useState(false)
  const [tagNameDraft, setTagNameDraft] = useState('')
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const [appError, setAppError] = useState('')
  const [updateAvailable, setUpdateAvailable] = useState(false)
  const updateSW = useRef<(() => Promise<void>) | null>(null)
  const draggedTagId = useRef<string | null>(null)
  const tagDragPreview = useRef<HTMLDivElement | null>(null)
  const suppressTagClick = useRef(false)
  const [clock, setClock] = useState(timestampNow)
  const [chartLines, setChartLines] = useState({ min: true, average: true, max: true })
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  const refresh = async () => {
    const [allMessages, allMeasurements, allSleep, allTags, savedSettings] = await Promise.all([
      db.messages.toArray(), db.measurements.toArray(), db.sleepSessions.toArray(), db.tags.toArray(), db.settings.get('main'),
    ])
    setMessages(allMessages.sort((a, b) => a.timestamp - b.timestamp))
    setMeasurements(allMeasurements)
    setSleep(allSleep)
    setTags(allTags.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER) || b.usageCount - a.usageCount))
    if (savedSettings) {
      setSettings(savedSettings.value)
      void i18n.changeLanguage(savedSettings.value.language)
    }
  }

  const recountTags = async () => {
    const [allMessages, allTags] = await Promise.all([db.messages.toArray(), db.tags.toArray()])
    const counts = new Map<string, number>()
    for (const message of allMessages) for (const tagId of message.tagIds) counts.set(tagId, (counts.get(tagId) || 0) + 1)
    await db.transaction('rw', db.tags, async () => {
      for (const tag of allTags) await db.tags.update(tag.id, { usageCount: counts.get(tag.id) || 0 })
    })
  }

  useEffect(() => {
    void (async () => {
      await initializeDatabase()
      await refresh()
    })().catch((error: unknown) => setAppError(error instanceof Error ? error.message : 'Unable to open local journal storage'))
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, screen])

  useEffect(() => {
    const textarea = inputRef.current
    if (!textarea) return
    textarea.style.height = '42px'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 116)}px`
  }, [text])

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
  }, [settings.theme])

  useEffect(() => {
    updateSW.current = registerSW({ immediate: true, onNeedRefresh: () => { setUpdateAvailable(true); setToast(i18n.t('updateReady')) } })
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setClock(timestampNow()), 60000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2000)
    return () => window.clearTimeout(timer)
  }, [toast])

  const summaryReference = selectedDate ? new Date(`${selectedDate}T${settings.dayStart}:00`).getTime() : clock
  const summary = useMemo(() => calculateSummary(messages, measurements, sleep, settings.dayStart, summaryReference), [messages, measurements, sleep, settings.dayStart, summaryReference])
  const periodStats = useMemo(() => statsPeriod === '1' ? null : calculatePeriodStats({
    messages, measurements, sleep, tags, settings, period: statsPeriod as StatsPeriod, referenceTime: clock,
  }), [messages, measurements, sleep, tags, settings, statsPeriod, clock])
  const filteredMessages = messages
  const legacyDefaults: Record<string, string[]> = {
    nuggets: ['Наггетсы', 'Nuggets'],
    mate: ['Мате', 'Mate'],
    chocolate: ['Шоколадка', 'Chocolate'],
    cookies: ['Печенье', 'Galletas', 'Cookies'],
    nuts: ['Орешки', 'Frutos secos', 'Nuts'],
  }
  const visibleTags = tags
    .filter((tag) => !legacyDefaults[tag.id]?.includes(tag.name))
  const chartMeasurements = useMemo(() => {
    const sorted = [...measurements].sort((a, b) => a.timestamp - b.timestamp)
    const days = Number(chartPeriod)
    const cutoff = chartPeriod === 'all' ? 0 : chartPeriod === '1' ? getDayStart(clock, settings.dayStart) : clock - days * 86400000
    return sorted.filter((measurement) => measurement.timestamp >= cutoff)
  }, [measurements, chartPeriod, clock, settings.dayStart])

  const reorderTag = async (targetId: string) => {
    const sourceId = draggedTagId.current
    if (!sourceId || sourceId === targetId) return
    const reordered = [...visibleTags]
    const sourceIndex = reordered.findIndex((tag) => tag.id === sourceId)
    const targetIndex = reordered.findIndex((tag) => tag.id === targetId)
    if (sourceIndex < 0 || targetIndex < 0) return
    const [movedTag] = reordered.splice(sourceIndex, 1)
    reordered.splice(targetIndex, 0, movedTag)
    const visibleIds = new Set(visibleTags.map((tag) => tag.id))
    const hiddenTags = tags.filter((tag) => !visibleIds.has(tag.id))
    const nextOrder = [...reordered, ...hiddenTags]
    await db.transaction('rw', db.tags, async () => {
      for (const [sortOrder, tag] of nextOrder.entries()) {
        await db.tags.update(tag.id, { sortOrder })
      }
    })
    await refresh()
  }

  const saveSettings = async (next: AppSettings) => {
    setSettings(next)
    await db.settings.put({ id: 'main', value: next })
    await i18n.changeLanguage(next.language)
  }

  const addEntry = async (value: string, eventTime?: number, chosenKind?: EntryKind, clearComposer = true) => {
    const content = value.trim()
    if (!content) return
    const timestamp = eventTime ?? clock
    const detected = inferEntry(content, tags)
    const kind = chosenKind || detected.kind
    const message = createMessage(content, timestamp, kind, detected.tagIds)
    const result = applyMessage(message, measurements, sleep)
    let updatedGoalSettings: AppSettings | null = null
    await db.transaction('rw', db.messages, db.measurements, db.sleepSessions, db.tags, db.settings, async () => {
      await db.messages.add(message)
      await db.measurements.clear()
      if (result.measurements.length) await db.measurements.bulkPut(result.measurements)
      await db.sleepSessions.clear()
      if (result.sleep.length) await db.sleepSessions.bulkPut(result.sleep)
      if (kind === 'weight' && settings.goal.enabled && settings.goal.endGrams > 0 && settings.goal.startGrams <= 0 && detected.grams) {
        updatedGoalSettings = {
          ...settings,
          goal: { ...settings.goal, startGrams: detected.grams, startDate: dateKey(timestamp) },
        }
        await db.settings.put({ id: 'main', value: updatedGoalSettings })
      }
      for (const tagId of detected.tagIds) {
        const tag = await db.tags.get(tagId)
        if (tag) await db.tags.update(tagId, { usageCount: tag.usageCount + 1 })
      }
    })
    if (updatedGoalSettings) setSettings(updatedGoalSettings)
    if (clearComposer) {
      setText('')
      if (inputRef.current) inputRef.current.style.height = '42px'
    }
    await recountTags()
    await refresh()
  }

  const handleSend = async () => {
    await addEntry(text, timestampNow())
    if (inputRef.current) inputRef.current.style.height = '42px'
  }

  const handleTagClick = async (tag: Tag) => {
    const kind = tag.category === 'custom' ? undefined : tag.category
    await addEntry(tag.name, timestampNow(), kind, false)
  }

  const copyMessage = async (message: Message) => {
    const time = formatTime(message.timestamp, settings.language)
    try {
      await navigator.clipboard.writeText(`${message.text}\n${time}`)
      setMenuFor(null)
    } catch (error) {
      setAppError(error instanceof Error ? error.message : 'Unable to copy message')
    }
  }

  const deleteMessage = async (message: Message) => {
    if (!window.confirm(`${t('delete')}?`)) return
    const next = messages.filter((item) => item.id !== message.id)
    const remaining = next.flatMap((item) => {
      if (item.kind !== 'weight') return []
      const grams = parseWeight(item.text)
      return grams === null ? [] : [{ id: item.id, messageId: item.id, grams, timestamp: item.timestamp }]
    })
    await db.transaction('rw', db.messages, db.measurements, db.sleepSessions, async () => {
      await db.messages.delete(message.id)
      await db.measurements.clear()
      if (remaining.length) await db.measurements.bulkAdd(remaining)
      await db.sleepSessions.clear()
      const rebuilt: SleepSession[] = []
      for (const item of next.filter((entry) => entry.kind === 'sleep').sort((a, b) => a.timestamp - b.timestamp)) {
        if (getSleepAction(item.text) === 'start') rebuilt.push({ id: item.id, startAt: item.timestamp, startMessageId: item.id })
        if (getSleepAction(item.text) === 'end') {
          const active = [...rebuilt].reverse().find((session) => !session.endAt)
          if (active) { active.endAt = item.timestamp; active.endMessageId = item.id }
        }
      }
      if (rebuilt.length) await db.sleepSessions.bulkPut(rebuilt)
    })
    await recountTags()
    await refresh()
  }

  const saveEditedMessage = async (message: Message, updated: Message) => {
    const next = messages.map((item) => item.id === message.id ? updated : item)
    const result = applyMessage(updated, measurements, sleep)
    await db.transaction('rw', db.messages, db.measurements, db.sleepSessions, async () => {
      await db.messages.put(updated)
      await db.measurements.clear()
      if (result.measurements.length) await db.measurements.bulkPut(result.measurements)
      await db.sleepSessions.clear()
      if (result.sleep.length) await db.sleepSessions.bulkPut(result.sleep)
    })
    setEditing(null)
    setMessages(next)
    await recountTags()
    await refresh()
  }

  const createTag = async (rawName: string) => {
    const name = rawName.trim().normalize('NFKC')
    if (!name) return false
    const normalizedName = name.toLocaleLowerCase()
    if (visibleTags.some((tag) => tag.name.trim().normalize('NFKC').toLocaleLowerCase() === normalizedName)) {
      setToast(t('tagExists'))
      return false
    }
    const sortOrder = Math.max(-1, ...tags.map((tag) => tag.sortOrder ?? -1)) + 1
    const tag: Tag = { id: crypto.randomUUID(), name, color: '#E0E7F8', category: 'custom', sortOrder, usageCount: 0 }
    await db.tags.add(tag)
    await refresh()
    setToast(t('tagAdded'))
    return true
  }

  const addTagFromComposer = async () => {
    const input = inputRef.current
    const selection = input ? input.value.slice(input.selectionStart, input.selectionEnd).trim() : ''
    const name = selection || text.trim()
    if (!name) {
      setTagNameDraft('')
      setNewTagDialog(true)
      return
    }
    await createTag(name)
    input?.focus()
  }

  const submitNewTag = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (await createTag(tagNameDraft)) {
      setNewTagDialog(false)
      setTagNameDraft('')
    }
  }

  const handleTagContext = async (tag: Tag) => {
    const action = window.prompt(`${tag.name}: type "pin", "edit", or "delete"`)
    if (action === 'pin') await db.tags.update(tag.id, { pinned: !tag.pinned })
    if (action === 'edit') {
      const name = window.prompt('Tag name', tag.name)
      if (name?.trim()) await db.tags.update(tag.id, { name: name.trim() })
    }
    if (action === 'delete' && window.confirm(`${t('delete')} ${tag.name}?`)) await db.tags.delete(tag.id)
    await refresh()
  }

  const deleteTag = async (tag: Tag) => {
    if (!window.confirm(`${t('delete')} ${tag.name}?`)) return
    await db.tags.delete(tag.id)
    await refresh()
  }

  const exportJson = async () => {
    const payload = { version: 1, exportedAt: new Date().toISOString(), messages: await db.messages.toArray(), tags: await db.tags.toArray(), settings: (await db.settings.get('main'))?.value, sleepSessions: await db.sleepSessions.toArray() }
    downloadFile('pesadrama-backup.json', JSON.stringify(payload, null, 2), 'application/json')
  }
  const exportCsv = () => {
    const csv = ['timestamp,type,text', ...messages.map((message) => `${new Date(message.timestamp).toISOString()},${message.kind},"${message.text.replaceAll('"', '""')}"`)].join('\r\n')
    downloadFile('pesadrama-journal.csv', csv, 'text/csv;charset=utf-8')
  }
  const importJson = async (file?: File) => {
    if (!file) return
    try {
      const data = parseBackup(await file.text())
      await db.transaction('rw', db.messages, db.measurements, db.tags, db.settings, db.sleepSessions, async () => {
        await db.messages.bulkPut(data.messages)
        const allMessages = await db.messages.toArray()
        const importedMeasurements = measurementsFromMessages(allMessages)
        await db.measurements.clear()
        if (importedMeasurements.length) await db.measurements.bulkPut(importedMeasurements)
        if (Array.isArray(data.tags)) await db.tags.bulkPut(data.tags)
        if (data.sleepSessions) {
          await db.sleepSessions.clear()
          await db.sleepSessions.bulkPut(data.sleepSessions)
        }
        if (data.settings) await db.settings.put({ id: 'main', value: data.settings })
      })
      await recountTags()
      await refresh()
      setToast(t('backupImported'))
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Import failed')
    }
  }

  const formatDuration = (minutes: number) => `${Math.floor(minutes / 60)} ${t('hoursShort')} ${minutes % 60} ${t('minutesShort')}`

  const periodLabel = (from: number, to: number) => `${formatShortDate(from, settings.language)} — ${formatShortDate(to, settings.language)}`

  const shareReport = async (lines: string) => {
    await navigator.clipboard.writeText(lines)
    if (navigator.share) await navigator.share({ title: 'PesaDrama', text: lines }).catch(() => undefined)
    setToast(t('copied'))
  }

  const handlePeriodCopy = async () => {
    if (!periodStats) return
    const { weight, sleep: sleepStats, activity, goal } = periodStats
    const unit = settings.unit
    const lines = [
      periodLabel(periodStats.from, periodStats.to),
      weight.start && weight.end ? `${t('weight')}: ${formatWeight(weight.start.grams, unit)} → ${formatWeight(weight.end.grams, unit)} ${unit}` : t('emptyWeight'),
      weight.change === null ? '' : `${t('change')}: ${formatSignedWeight(weight.change, unit)} ${unit}`,
      weight.trendPerWeek === null ? '' : `${t('trend')}: ${t('perWeek', { value: formatSignedWeight(weight.trendPerWeek, unit), unit })}`,
      weight.averageMorning === null ? '' : `${t('averageMorning')}: ${formatWeight(weight.averageMorning, unit)} ${unit}`,
      weight.min && weight.max ? `${t('min')}: ${formatWeight(weight.min.grams, unit)} · ${t('max')}: ${formatWeight(weight.max.grams, unit)} ${unit}` : '',
      goal ? t('goalOnTrack', { count: goal.onTrackDays, total: goal.evaluatedDays }) : '',
      sleepStats.averageMinutes === null ? '' : `${t('sleep')}: ${formatDuration(sleepStats.averageMinutes)} (${t('nights')}: ${sleepStats.nights})`,
      `${t('entries')}: ${activity.entries} · ${t('activeDays')}: ${activity.activeDays}`,
    ].filter(Boolean).join('\n')
    await shareReport(lines)
  }

  const handleCopy = async () => {
    const lines = [
      new Date(summaryReference).toLocaleDateString(settings.language),
      summary.first === null ? t('emptyWeight') : `${t('weight')}: ${formatWeight(summary.first, settings.unit)} → ${formatWeight(summary.last!, settings.unit)} ${settings.unit}`,
      summary.min === null ? '' : `${t('min')}: ${formatWeight(summary.min, settings.unit)} ${settings.unit}`,
      summary.max === null ? '' : `${t('max')}: ${formatWeight(summary.max, settings.unit)} ${settings.unit}`,
      summary.range === null ? '' : `${t('fluctuation')}: ${summary.range} g`,
      summary.sleepMinutes ? `${t('sleep')}: ${formatDuration(summary.sleepMinutes)}` : '',
      summary.foodAndDrink.map((item) => item.text).join(', '),
      summary.notes.map((item) => item.text).join('\n'),
    ].filter(Boolean).join('\n')
    await shareReport(lines)
  }

  const toggleTheme = async () => saveSettings({ ...settings, theme: settings.theme === 'dark' ? 'light' : 'dark' })

  const openGoalSettings = async () => {
    const latestMeasurement = measurements.reduce<Measurement | null>((latest, item) =>
      !latest || item.timestamp > latest.timestamp ? item : latest, null)
    const startGrams = settings.goal.startGrams || latestMeasurement?.grams || 0
    const startDate = settings.goal.startDate
      || (latestMeasurement ? dateKey(latestMeasurement.timestamp) : startGrams ? dateKey(clock) : '')
    const dailyStepGrams = Math.max(1, settings.goal.dailyStepGrams ?? 50)
    setGoalTargetDraft(weightInputValue(settings.goal.endGrams, settings.unit))
    setDailyStepDraft(String(dailyStepGrams))
    await saveSettings({
      ...settings,
      goal: {
        ...settings.goal,
        enabled: true,
        visible: true,
        paused: false,
        startGrams,
        startDate,
        direction: settings.goal.direction ?? 'lose',
        dailyStepGrams,
      },
    })
    setScreen('goal')
  }

  const changeGoalDirection = async (direction: GoalDirection) => {
    const latestMeasurement = measurements.reduce<Measurement | null>((latest, item) =>
      !latest || item.timestamp > latest.timestamp ? item : latest, null)
    const startGrams = latestMeasurement?.grams ?? settings.goal.startGrams
    const startDate = latestMeasurement ? dateKey(latestMeasurement.timestamp) : settings.goal.startDate || (startGrams ? dateKey(clock) : '')
    await saveSettings({
      ...settings,
      goal: { ...settings.goal, direction, startGrams, startDate, enabled: true, visible: true, paused: false },
    })
  }

  const weightSeries = useMemo(() => {
    const groups = new Map<string, { values: number[]; timestamp: number }>()
    for (const point of chartMeasurements) {
      const key = new Date(getDayStart(point.timestamp, settings.dayStart)).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
      const current = groups.get(key)
      groups.set(key, { values: [...(current?.values || []), point.grams / 1000], timestamp: current?.timestamp ?? point.timestamp })
    }
    return [...groups.entries()]
  }, [chartMeasurements, settings.dayStart])

  const changeDate = (delta: number) => {
    const date = selectedDate ? new Date(`${selectedDate}T12:00:00`) : new Date(clock)
    date.setDate(date.getDate() + delta)
    setSelectedDate(dateKey(date.getTime()))
  }

  const renderHeader = () => (
    <header className="topbar">
      <button className="brand" onClick={() => setScreen('chat')} aria-label="PesaDrama home"><span>pesa</span><i>drama</i></button>
      <div className="header-actions">
        <button className="icon-button" aria-label={t('theme')} onClick={() => void toggleTheme()}>{settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
        <button className="icon-button" aria-label={t(screen === 'settings' ? 'closeSettings' : 'settings')} onClick={() => setScreen(screen === 'settings' ? 'chat' : 'settings')}><Settings size={19} /></button>
      </div>
    </header>
  )

  const renderChat = () => (
    <>
      <section className="hero">
        <button className="goal-display" onClick={() => void openGoalSettings()} aria-label={t('setGoal')}>
          <span className="goal-value">{settings.goal.enabled && getGoalGrams(new Date(clock), settings) !== null
            ? formatWeight(getGoalGrams(new Date(clock), settings)!, settings.unit).replace(',', '.')
            : '00.00'}</span>
          <span className="goal-caption">
            <Pencil className="goal-edit-icon" size={16} aria-hidden="true" />
            <small>{t('goalFor', { date: new Date(clock).toLocaleDateString(settings.language, { month: 'short', day: 'numeric' }) })}</small>
          </span>
        </button>
      </section>
      <section className="message-list" aria-label={t('chat')}>
        {filteredMessages.map((message) => {
          return <div key={message.id}>
            <article className="message-card" onContextMenu={(event) => {
              event.preventDefault()
              setMenuFor(message.id)
            }}>
              <button className="message-menu-button" onClick={() => setMenuFor(menuFor === message.id ? null : message.id)} aria-label={t('messageOptions')} aria-expanded={menuFor === message.id}><Ellipsis size={18} /></button>
              <div className="message-content">
                <p>{message.text}</p>
                <div className="message-meta">
                  <time>{formatTime(message.timestamp, settings.language)}</time>
                </div>
              </div>
              {menuFor === message.id && <div className="message-menu">
                <button onClick={() => void copyMessage(message)}><Copy size={14} />{t('copyEntry')}</button>
                <button onClick={() => { setEditing(message); setMenuFor(null) }}><Settings2 size={14} />{t('edit')}</button>
                <button onClick={() => { void deleteMessage(message); setMenuFor(null) }}><Trash2 size={14} />{t('delete')}</button>
              </div>}
            </article>
          </div>
        })}
        <div ref={bottomRef} />
      </section>
      <section className="composer">
        <div className="tag-cloud">
          {visibleTags.map((tag) => <div key={tag.id} className="tag-item" draggable
            onDragStart={(event) => {
              draggedTagId.current = tag.id
              suppressTagClick.current = true
              event.dataTransfer.effectAllowed = 'move'
              event.dataTransfer.setData('text/plain', tag.id)
              const preview = event.currentTarget.cloneNode(true) as HTMLDivElement
              preview.removeAttribute('draggable')
              preview.style.position = 'fixed'
              preview.style.left = '-1000px'
              preview.style.top = '-1000px'
              preview.style.opacity = '1'
              preview.style.pointerEvents = 'none'
              document.body.appendChild(preview)
              tagDragPreview.current = preview
              const bounds = preview.getBoundingClientRect()
              event.dataTransfer.setDragImage(preview, bounds.width / 2, bounds.height / 2)
            }}
            onDragOver={(event) => {
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
            }}
            onDrop={(event) => {
              event.preventDefault()
              void reorderTag(tag.id)
            }}
            onDragEnd={() => {
              tagDragPreview.current?.remove()
              tagDragPreview.current = null
              window.setTimeout(() => {
                draggedTagId.current = null
                suppressTagClick.current = false
              }, 0)
            }}>
            <button type="button" title={t('tagOptions')} style={{ '--tag-color': tag.color } as React.CSSProperties}
              className={`tag-chip ${tag.pinned ? 'pinned' : ''}`}
              onClick={() => {
                if (suppressTagClick.current) {
                  suppressTagClick.current = false
                  return
                }
                void handleTagClick(tag)
              }}
              onContextMenu={(event) => { event.preventDefault(); void handleTagContext(tag) }}>
              {tag.pinned && <span>★ </span>}{tag.name}
            </button>
            <button type="button" className="tag-delete" aria-label={`${t('delete')} ${tag.name}`} title={`${t('delete')} ${tag.name}`}
              onClick={() => void deleteTag(tag)}><X size={11} /></button>
          </div>)}
        </div>
        <form className="composer-form" onSubmit={(event) => { event.preventDefault(); void handleSend() }}>
          <textarea ref={inputRef} rows={1} value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              void handleSend()
            }
          }} placeholder={t('placeholder')} aria-label={t('placeholder')} />
          <button type="button" className="tag-add" onClick={() => void addTagFromComposer()}>{t('addTag')}</button>
          <button type="submit" className="send-button" disabled={!text.trim()} aria-label={t('send')}><Send size={17} /></button>
        </form>
      </section>
    </>
  )

  const renderStatsTabs = () => (
    <div className="period-tabs">{STATS_PERIODS.map((value) => {
      const label = { '1': t('day'), '7': t('week'), '30': t('month'), '90': t('threeMonths'), '365': t('year'), all: t('all') }[value]
      return <button key={value} className={statsPeriod === value ? 'active' : ''} onClick={() => setStatsPeriod(value)}>{label}</button>
    })}</div>
  )

  const renderPeriodStats = () => {
    if (!periodStats) return null
    const { weight, goal, sleep: sleepStats, activity, topTags } = periodStats
    const unit = settings.unit
    const kinds: EntryKind[] = ['weight', 'food', 'drink', 'sleep', 'note']
    return <section className="page-section">
      <div className="page-heading"><div><p className="eyebrow">{periodLabel(periodStats.from, periodStats.to)}</p><h1>{t('stats')}</h1></div><button className="button secondary" onClick={() => void handlePeriodCopy()}><Copy size={15} />{t('copy')}</button></div>
      {renderStatsTabs()}
      <div className="summary-weight">
        <p className="section-label">{t('weight')}</p>
        {weight.start && weight.end
          ? <div className="weight-sequence"><strong>{formatWeight(weight.start.grams, unit)}</strong><span>→</span><strong>{formatWeight(weight.end.grams, unit)}</strong><small>{unit}</small></div>
          : <p className="muted-copy">{t('emptyWeight')}</p>}
        {weight.change !== null && <p className="muted-copy">{t('change')}: {formatSignedWeight(weight.change, unit)} {unit}
          {weight.trendPerWeek !== null && <> · {t('trend')}: {t('perWeek', { value: formatSignedWeight(weight.trendPerWeek, unit), unit })}</>}</p>}
        <p className="muted-copy">{t('measuredDays', { count: weight.measuredDays, total: periodStats.totalDays })}</p>
      </div>
      {weight.min && weight.max && <div className="range-cards period-range">
        <button className="range-card" onClick={() => setToast(`${t('min')} · ${new Date(weight.min!.timestamp).toLocaleString(settings.language, { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' })}`)}><TrendingDown size={17} /><span>{t('min')} · {formatShortDate(weight.min.timestamp, settings.language)}</span><strong>{formatWeight(weight.min.grams, unit)}</strong></button>
        <button className="range-card" onClick={() => setToast(`${t('max')} · ${new Date(weight.max!.timestamp).toLocaleString(settings.language, { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' })}`)}><TrendingUp size={17} /><span>{t('max')} · {formatShortDate(weight.max.timestamp, settings.language)}</span><strong>{formatWeight(weight.max.grams, unit)}</strong></button>
      </div>}
      {weight.averageMorning !== null && <div className="stat-grid">
        <div className="stat-tile"><span>{t('averageMorning')}</span><strong>{formatWeight(weight.averageMorning, unit)} <small>{unit}</small></strong></div>
        <div className="stat-tile"><span>{t('averageFluctuation')}</span><strong>{weight.averageDailyRange === null ? '—' : <>{weight.averageDailyRange} <small>{t('gram')}</small></>}</strong></div>
      </div>}
      {goal && <div className="summary-block"><div className="block-heading"><Target size={17} /><h2>{t('goal')}</h2></div><p>{t('goalOnTrack', { count: goal.onTrackDays, total: goal.evaluatedDays })}</p><small>{t('goalOnTrackHint')}</small></div>}
      <div className="summary-block"><div className="block-heading"><Moon size={17} /><h2>{t('sleep')}</h2></div>
        {sleepStats.averageMinutes === null ? <p className="muted-copy">—</p> : <div className="stat-grid compact">
          <div className="stat-tile"><span>{t('average')}</span><strong>{formatDuration(sleepStats.averageMinutes)}</strong></div>
          <div className="stat-tile"><span>{t('nights')}</span><strong>{sleepStats.nights}</strong></div>
          <div className="stat-tile"><span>{t('shortest')}</span><strong>{formatDuration(sleepStats.shortestMinutes!)}</strong></div>
          <div className="stat-tile"><span>{t('longest')}</span><strong>{formatDuration(sleepStats.longestMinutes!)}</strong></div>
        </div>}
        <small>{t('sleepHow')}</small>
      </div>
      <div className="summary-block"><div className="block-heading"><Activity size={17} /><h2>{t('activity')}</h2></div>
        <div className="stat-grid compact">
          <div className="stat-tile"><span>{t('entries')}</span><strong>{activity.entries}</strong></div>
          <div className="stat-tile"><span>{t('activeDays')}</span><strong>{activity.activeDays}</strong></div>
          <div className="stat-tile"><span>{t('streak')}</span><strong>{activity.streak}</strong></div>
        </div>
        {activity.entries > 0 && <ul className="clean-list">{kinds.filter((kind) => activity.byKind[kind]).map((kind) => <li key={kind}>{t(kind)}<strong>{activity.byKind[kind]}</strong></li>)}</ul>}
      </div>
      {topTags.length > 0 && <div className="summary-block"><div className="block-heading"><TagIcon size={17} /><h2>{t('topTags')}</h2></div>
        <ul className="clean-list">{topTags.map(({ tag, count }) => <li key={tag.id}><span className="tag-name"><i style={{ backgroundColor: tag.color }} />{tag.name}</span><strong>{count}</strong></li>)}</ul>
      </div>}
    </section>
  }

  const renderStats = () => statsPeriod !== '1' ? renderPeriodStats() : (
    <section className="page-section">
      <div className="page-heading"><div><p className="eyebrow">{t('today')}</p><h1>{t('stats')}</h1></div><button className="button secondary" onClick={() => void handleCopy()}><Copy size={15} />{t('copy')}</button></div>
      {renderStatsTabs()}
      <div className="date-jump stats-date">
        <button className="small-icon" onClick={() => changeDate(-1)} aria-label={t('previousDay')}><ChevronLeft size={16} /></button>
        <label><CalendarDays size={14} /><input type="date" aria-label={t('chooseSummaryDate')} value={selectedDate || dateKey(clock)} onChange={(event) => setSelectedDate(event.target.value)} /></label>
        <button className="small-icon" onClick={() => changeDate(1)} aria-label={t('nextDay')}><ChevronRight size={16} /></button>
      </div>
      {settings.goal.enabled && getGoalGrams(new Date(summaryReference), settings) !== null && <div className="goal-summary"><span>{t('goal')}</span><strong>{formatWeight(getGoalGrams(new Date(summaryReference), settings)!, settings.unit)} {settings.unit}</strong></div>}
      <div className="summary-weight">
        <p className="section-label">{t('weight')}</p>
        {summary.first === null ? <p className="muted-copy">{t('emptyWeight')}</p> : <div className="weight-sequence"><strong>{formatWeight(summary.first, settings.unit)}</strong><span>→</span><strong>{formatWeight(summary.last!, settings.unit)}</strong><small>{settings.unit}</small></div>}
        {summary.first !== null && summary.last !== null && <p className="muted-copy">{t('weightChange')}: {summary.last - summary.first > 0 ? '+' : ''}{summary.last - summary.first} {t('gram')}</p>}
      </div>
      {summary.min !== null && <div className="range-panel">
        <div className="range-cards">
          <button className="range-card" onClick={() => setToast(`${t('min')} · ${formatTime(summary.measurements.find((item) => item.grams === summary.min)!.timestamp, settings.language)}`)}><TrendingDown size={17} /><span>{t('min')}</span><strong>{formatWeight(summary.min, settings.unit)}</strong></button>
          <button className="range-card" onClick={() => setToast(`${t('max')} · ${formatTime(summary.measurements.find((item) => item.grams === summary.max)!.timestamp, settings.language)}`)}><TrendingUp size={17} /><span>{t('max')}</span><strong>{formatWeight(summary.max!, settings.unit)}</strong></button>
        </div>
        <div className="range-line"><i /><i /></div>
        <strong className="range-amount">{summary.range === null ? '—' : `${summary.range} g`}</strong><span className="range-caption">{t('fluctuation')}</span>
      </div>}
      <div className="summary-block"><div className="block-heading"><Moon size={17} /><h2>{t('sleep')}</h2></div><p>{summary.sleepMinutes ? formatDuration(summary.sleepMinutes) : '—'}</p><small>{t('sleepHow')}</small></div>
      <div className="summary-block"><div className="block-heading"><TagIcon size={17} /><h2>{t('foodDrink')}</h2></div>{summary.foodAndDrink.length ? <ul className="clean-list">{summary.foodAndDrink.map((item) => <li key={item.id}>{item.text}<time>{formatTime(item.timestamp, settings.language)}</time></li>)}</ul> : <p className="muted-copy">—</p>}</div>
      {summary.notes.length > 0 && <div className="summary-block"><h2>{t('notes')}</h2><ul className="clean-list">{summary.notes.map((item) => <li key={item.id}>{item.text}</li>)}</ul></div>}
    </section>
  )

  const renderChart = () => {
    const dayMode = chartPeriod === '1'
    const labels = dayMode
      ? chartMeasurements.map((point) => formatTime(point.timestamp, settings.language))
      : weightSeries.map(([date]) => date)
    const minimums = dayMode ? chartMeasurements.map((point) => point.grams / 1000) : weightSeries.map(([, group]) => Math.min(...group.values))
    const maximums = dayMode ? minimums : weightSeries.map(([, group]) => Math.max(...group.values))
    const averages = dayMode ? minimums : weightSeries.map(([, group]) => group.values.reduce((sum, value) => sum + value, 0) / group.values.length)
    const timestamps = dayMode ? chartMeasurements.map((point) => point.timestamp) : weightSeries.map(([, group]) => group.timestamp)
    const datasets: ChartDataset<'line', (number | null)[]>[] = dayMode
      ? [{ label: t('weight'), data: minimums, borderColor: '#879bb5', backgroundColor: '#879bb5', hidden: false, tension: 0.25, pointRadius: 4 }]
      : [
          { label: t('min'), data: minimums, borderColor: '#879bb5', backgroundColor: '#879bb5', hidden: !chartLines.min, tension: 0.3, fill: false },
          { label: t('max'), data: maximums, borderColor: '#a68da9', backgroundColor: 'rgba(166,141,169,.16)', hidden: !chartLines.max, tension: 0.3, fill: '-1' },
          { label: t('average'), data: averages, borderColor: '#555b64', backgroundColor: '#555b64', hidden: !chartLines.average, tension: 0.3 },
        ]
    const goalData = timestamps.map((timestamp) => {
      const value = settings.goal.enabled ? getGoalGrams(new Date(timestamp), settings) : null
      return value === null ? null : value / 1000
    })
    if (goalData.some((value) => value !== null)) datasets.push({ label: t('goal'), data: goalData, borderColor: '#a68da9', backgroundColor: 'transparent', hidden: false, tension: 0, borderDash: [5, 5] })
    return <section className="page-section">
      <div className="page-heading"><div><p className="eyebrow">{t('localData')}</p><h1>{t('chart')}</h1></div></div>
      <div className="period-tabs">{[['1', t('day')], ['7', t('week')], ['30', t('month')], ['90', t('threeMonths')], ['365', t('year')], ['all', t('all')]].map(([value, label]) => <button key={value} className={chartPeriod === value ? 'active' : ''} onClick={() => setChartPeriod(value)}>{label}</button>)}</div>
      <div className="chart-card">{chartMeasurements.length ? <Line data={{ labels, datasets }} options={{ responsive: true, maintainAspectRatio: false, interaction: { intersect: false, mode: 'index' }, plugins: { legend: { display: false } }, scales: { y: { title: { display: true, text: `${t('weight')} (${settings.unit})` }, grid: { color: 'rgba(125,125,125,.12)' } }, x: { grid: { display: false } } } }} /> : <div className="chart-empty"><BarChart3 size={28} /><p>{t('emptyWeight')}</p></div>}</div>
      <div className="chart-legend">{[['min', t('min'), '#879bb5'], ['average', t('average'), '#555b64'], ['max', t('max'), '#a68da9']].map(([key, label, color]) => <button key={key} onClick={() => setChartLines((current) => ({ ...current, [key]: !current[key as keyof typeof current] }))} className={!chartLines[key as keyof typeof chartLines] ? 'muted' : ''}><i style={{ backgroundColor: color }} />{label}</button>)}</div>
      <div className="summary-block"><h2>{t('measurementHistory')}</h2>{chartMeasurements.map((measurement) => <div className="history-row" key={measurement.id}><span>{new Date(measurement.timestamp).toLocaleString(settings.language, { dateStyle: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</span><strong>{formatWeight(measurement.grams, settings.unit)} {settings.unit}</strong></div>)}</div>
    </section>
  }

  const renderGoalSettings = () => {
    const todayDate = new Date(clock)
    const todayDateLabel = todayDate.toLocaleDateString(settings.language, { dateStyle: 'medium' })
    return <section className="page-section settings-page goal-page">
      <div className="page-heading"><div><h1>{t('goal')}</h1></div>
        <button className="icon-button" aria-label={t('closeGoal')} onClick={() => setScreen('chat')}><X size={19} /></button>
      </div>
      <div className="setting-card">
        <label className="setting-row"><span>{t('targetWeightForDate', {
          date: todayDateLabel,
          unit: settings.unit,
        })}</span><input type="number" min="0.01" step="0.01"
          value={goalTargetDraft}
          onChange={(event) => {
            const value = event.currentTarget.value
            setGoalTargetDraft(value)
            const endGrams = value ? parseWeight(`${value}${settings.unit}`) : 0
            if (endGrams !== null) void saveSettings({ ...settings, goal: { ...settings.goal, endGrams } })
          }}
          onBlur={() => {
            if (goalTargetDraft && parseWeight(`${goalTargetDraft}${settings.unit}`) === null) {
              setGoalTargetDraft(weightInputValue(settings.goal.endGrams, settings.unit))
            }
          }} /></label>
        <label className="setting-row"><span>{t('goalDirection')}</span><select value={settings.goal.direction ?? 'lose'} onChange={(event) => void changeGoalDirection(event.target.value as GoalDirection)}>
          <option value="lose">{t('loseWeight')}</option><option value="gain">{t('gainWeight')}</option><option value="maintain">{t('maintainWeight')}</option>
        </select></label>
        <label className="setting-row"><span>{t('dailyStep')}</span><div className="goal-step-input">
          <input type="number" min="1" step="1" value={dailyStepDraft}
            onChange={(event) => {
              const value = Number(event.currentTarget.value)
              setDailyStepDraft(event.currentTarget.value)
              if (Number.isFinite(value) && value >= 1) {
                void saveSettings({ ...settings, goal: { ...settings.goal, dailyStepGrams: Math.round(value) } })
              }
            }}
            onBlur={(event) => {
              const value = Number(event.currentTarget.value)
              const dailyStepGrams = Math.max(1, Number.isFinite(value) ? Math.round(value) : 1)
              event.currentTarget.value = String(dailyStepGrams)
              setDailyStepDraft(String(dailyStepGrams))
              void saveSettings({ ...settings, goal: { ...settings.goal, dailyStepGrams } })
            }} />
          <span>g</span>
        </div></label>
      </div>
    </section>
  }

  const renderSettings = () => (
    <section className="page-section settings-page">
      <div className="page-heading"><div><h1>{t('settings')}</h1></div></div>
      <div className="setting-card"><h2>{t('appearance')}</h2>
        <label className="setting-row"><span>{t('language')}</span><select value={settings.language} onChange={(event) => void saveSettings({ ...settings, language: event.target.value as AppSettings['language'] })}><option value="ru">Русский</option><option value="es">Español</option><option value="en">English</option></select></label>
        <label className="setting-row"><span>{t('theme')}</span><select value={settings.theme} onChange={(event) => void saveSettings({ ...settings, theme: event.target.value as AppSettings['theme'] })}><option value="light">{t('light')}</option><option value="dark">{t('dark')}</option><option value="system">{t('system')}</option></select></label>
      </div>
      <div className="setting-card"><h2>{t('diary')}</h2>
        <label className="setting-row"><span>{t('unit')}</span><select value={settings.unit} onChange={(event) => void saveSettings({ ...settings, unit: event.target.value as 'kg' | 'lb' })}><option value="kg">kg</option><option value="lb">lb</option></select></label>
        <label className="setting-row"><span>{t('dayStart')}</span><input type="time" value={settings.dayStart} onChange={(event) => void saveSettings({ ...settings, dayStart: event.target.value })} /></label>
      </div>
      <div className="setting-card"><h2>{t('data')}</h2><p className="privacy-note">{t('privacyNote')}</p>
        <div className="settings-actions"><button className="button secondary" onClick={() => void exportJson()}><Download size={15} />{t('exportJson')}</button><button className="button secondary" onClick={exportCsv}><Download size={15} />{t('exportCsv')}</button><label className="button secondary file-button"><FileUp size={15} />{t('import')}<input type="file" accept="application/json,.json" onChange={(event) => void importJson(event.target.files?.[0])} /></label><button className="button danger" onClick={async () => { if (window.confirm(`${t('deleteAll')}? ${t('deleteConfirm')}`)) { await db.transaction('rw', db.messages, db.measurements, db.sleepSessions, db.tags, db.settings, async () => { await db.messages.clear(); await db.measurements.clear(); await db.sleepSessions.clear(); await db.tags.clear(); await db.settings.clear() }); await initializeDatabase(); await refresh() } }}><Trash2 size={15} />{t('deleteAll')}</button></div>
      </div>
      <div className="setting-card"><h2>{t('install')}</h2><p className="privacy-note">{t('installInstructions')}</p><button className="text-button" onClick={() => setScreen('privacy')}>{t('privacy')} <ChevronRight size={14} /></button><p className="app-version">PesaDrama · v1.0.0</p></div>
    </section>
  )

  const renderPrivacy = () => <section className="page-section privacy-page"><div className="page-heading"><div><p className="eyebrow">PESADRAMA</p><h1>{t('privacy')}</h1></div></div><div className="setting-card"><h2>{t('privacyTitle')}</h2><p>{t('privacyLocal')}</p><p>{t('privacyBackup')}</p><p>{t('privacyNotice')}</p></div><button className="button secondary back-button" onClick={() => setScreen('settings')}><ChevronLeft size={16} />{t('settings')}</button></section>

  return (
    <main className="app-shell">
      {renderHeader()}
      <div className={`main-content ${screen === 'chat' ? 'chat-content' : ''}`}>
        {screen === 'chat' && renderChat()}
        {screen === 'stats' && renderStats()}
        {screen === 'chart' && renderChart()}
        {screen === 'settings' && renderSettings()}
        {screen === 'goal' && renderGoalSettings()}
        {screen === 'privacy' && renderPrivacy()}
      </div>
      <nav className="bottom-nav" aria-label={t('navigation')}>
        <button className={screen === 'chat' ? 'active' : ''} onClick={() => setScreen('chat')}><MessageSquare size={19} />{t('chat')}</button>
        <button className={screen === 'stats' ? 'active' : ''} onClick={() => setScreen('stats')}><BarChart3 size={19} />{t('stats')}</button>
        <button className={screen === 'chart' ? 'active' : ''} onClick={() => setScreen('chart')}><LineChart size={19} />{t('chart')}</button>
      </nav>
      {newTagDialog && <div className="welcome-backdrop"><form className="edit-card tag-dialog" role="dialog" aria-modal="true" aria-labelledby="create-tag-title" onSubmit={(event) => void submitNewTag(event)}>
        <button type="button" className="modal-close" onClick={() => setNewTagDialog(false)} aria-label={t('cancel')}><X size={18} /></button>
        <h2 id="create-tag-title">{t('createTag')}</h2>
        <label>{t('tagName')}<input autoFocus value={tagNameDraft} onChange={(event) => setTagNameDraft(event.target.value)} required /></label>
        <div className="edit-actions"><button type="button" className="button secondary" onClick={() => setNewTagDialog(false)}>{t('cancel')}</button><button className="button primary" disabled={!tagNameDraft.trim()}>{t('save')}</button></div>
      </form></div>}
      {editing && <div className="welcome-backdrop"><form className="edit-card" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); const textValue = String(data.get('text') || ''); const dateValue = String(data.get('date') || ''); const timeValue = String(data.get('time') || ''); const detected = inferEntry(textValue, tags); const timestamp = new Date(`${dateValue}T${timeValue}:00`).getTime(); void saveEditedMessage(editing, { ...editing, text: textValue, kind: detected.kind, timestamp: Number.isFinite(timestamp) ? timestamp : editing.timestamp, tagIds: detected.tagIds, updatedAt: timestampNow() }) }}>
        <button type="button" className="modal-close" onClick={() => setEditing(null)} aria-label={t('cancel')}><X size={18} /></button><h2>{t('edit')}</h2>
        <label>{t('text')}<input name="text" defaultValue={editing.text} required /></label>
        <label>{t('date')}<div className="edit-date-time"><input name="date" type="date" aria-label={t('date')} defaultValue={dateTimeInput(editing.timestamp).slice(0, 10)} required /><input name="time" type="text" inputMode="numeric" aria-label={t('time24')} placeholder="HH:MM" pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]" defaultValue={formatTime(editing.timestamp, settings.language)} required /></div></label>
        <div className="edit-actions"><button type="button" className="button secondary" onClick={() => setEditing(null)}>{t('cancel')}</button><button className="button primary">{t('save')}</button></div>
      </form></div>}
      {(toast || appError) && <div className={`toast ${appError ? 'error-toast' : ''}`}>{appError ? <CircleAlert size={16} /> : <Check size={16} />}{appError || toast}<button onClick={() => { setToast(''); setAppError('') }}><X size={13} /></button></div>}
      {updateAvailable && <button className="update-button" onClick={() => void updateSW.current?.()}>{t('updateNow')}</button>}
    </main>
  )
}

export default App
