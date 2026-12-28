import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, CircleAlert, Copy, Download, Ellipsis, Globe, LineChart, NotebookPen, MessageSquare, Pencil, Send, Settings2, Settings, Smartphone, Trash2, Waves, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import './i18n'
import { db, DEFAULT_SETTINGS, initializeDatabase } from './database'
import { parseBackup } from './backup'
import { anchorGoal, applyMessage, createMessage, formatWeight, getDayStart, getGoalGrams, inferEntry, parseWeight, repairGoal } from './logic'
import { syncBackend } from './sync'
import { revealAccount } from './sync/accountAccess'
import { AccountCard } from './sync/AccountCard'
import { markChanged, rebuildLocalDerived } from './sync/engine'
import { BackupReminder } from './BackupReminder'
import { LAST_BACKUP_KEY } from './backupSchedule'
import { POLICY_DATE, PRIVACY_POLICY } from './privacyPolicy'
import type { SyncCollection } from './sync/types'
import { useSync } from './sync/useSync'
import type { AppSettings, DiaryEntry, EntryKind, GoalDirection, Measurement, Message, SleepSession, Tag, TaskSchedule } from './types'
import { Analytics } from './Analytics'
import { diaryLines, isEmptyDiary } from './diary'
import { DiaryPage } from './DiaryPage'
import { DataSafety } from './DataSafety'
import { useInstall } from './install'
import { isPreview, togglePreview } from './preview'
import { askConfirm, askTagAction } from './dialogStore'
import { DialogHost } from './DialogHost'
import { TimeInput } from './TimeInput'
import { dayKey, dayLabel, periodBounds, type Period } from './period'
import { PeriodPicker } from './PeriodPicker'
import type { ImportedDay } from './diaryImport'
import { TagsDialog } from './TagsDialog'
import { DateField } from './DateField'
import { TasksDialog } from './TasksDialog'
import { Backdrop } from './Backdrop'
import { FlowPage } from './FlowPage'
import { TagCloud } from './TagCloud'
import { useSavedScroll, useSavedView } from './viewMemory'
import './App.css'

type MainScreen = 'chat' | 'analytics' | 'diary' | 'flow'

/** Flow is a private section, shown only to its owner's account. */
const FLOW_OWNER = '4078dc7d-7520-4cf1-8cbd-54363483339a'
type Screen = MainScreen | 'settings' | 'goal' | 'privacy'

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

/** Opens the entry menu upwards when the tags below would cover it. */
function placeMessageMenu(menu: HTMLDivElement | null) {
  const list = menu?.closest('.message-list')?.getBoundingClientRect()
  const card = menu?.parentElement?.getBoundingClientRect()
  if (!menu || !list || !card) return
  menu.classList.toggle('up', menu.getBoundingClientRect().bottom > list.bottom && card.top - list.top > list.bottom - card.bottom)
  // With little room on both sides, the list scrolls to show the whole menu.
  menu.scrollIntoView({ block: 'nearest' })
}

function App() {
  const { t } = useTranslation()
  const install = useInstall()
  const versionTaps = useRef(0)
  const [screen, setScreen] = useSavedView<Screen>('screen', 'chat')
  /** The tab that settings were opened from; closing them returns there. */
  const [lastTab, setLastTab] = useSavedView<MainScreen>('tab', 'chat')
  const [loaded, setLoaded] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [measurements, setMeasurements] = useState<Measurement[]>([])
  const [sleep, setSleep] = useState<SleepSession[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [diary, setDiary] = useState<DiaryEntry[]>([])
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [text, setText] = useState('')
  const [goalTargetDraft, setGoalTargetDraft] = useState('')
  const [dailyStepDraft, setDailyStepDraft] = useState(String(DEFAULT_SETTINGS.goal.dailyStepGrams))
  const [chatPeriod, setChatPeriod] = useSavedView<Period>('chat-period', { kind: 'week' })
  const [editing, setEditing] = useState<Message | null>(null)
  const [newTagDialog, setNewTagDialog] = useState(false)
  const [taskSettings, setTaskSettings] = useState(false)
  const [tagSettings, setTagSettings] = useState(false)
  const [tagNameDraft, setTagNameDraft] = useState('')
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const [appError, setAppError] = useState('')
  const [clock, setClock] = useState(timestampNow)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const listRef = useRef<HTMLElement>(null)

  const refresh = async () => {
    const [allMessages, allMeasurements, allSleep, allTags, savedSettings, allDiary] = await Promise.all([
      db.messages.toArray(), db.measurements.toArray(), db.sleepSessions.toArray(), db.tags.toArray(), db.settings.get('main'), db.diary.toArray(),
    ])
    setMessages(allMessages.sort((a, b) => a.timestamp - b.timestamp))
    setMeasurements(allMeasurements)
    setDiary(allDiary)
    setSleep(allSleep)
    setTags(allTags.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER) || b.usageCount - a.usageCount))
    if (savedSettings) {
      // The interface is English only; older journals may still have another language saved.
      const goal = repairGoal(savedSettings.value.goal, dateKey(timestampNow()))
      const next: AppSettings = { ...savedSettings.value, language: 'en', goal }
      if (goal !== savedSettings.value.goal) {
        await db.settings.put({ id: 'main', value: next })
        if (syncBackend) await markChanged('settings', ['main'])
      }
      setSettings(next)
    }
  }

  const fillGoalDrafts = (value: AppSettings, todayGrams: number | null) => {
    setGoalTargetDraft(weightInputValue(todayGrams ?? value.goal.endGrams, value.unit))
    setDailyStepDraft(String(Math.max(1, value.goal.dailyStepGrams ?? 50)))
  }

  const openTab = (tab: MainScreen) => {
    setLastTab(tab)
    setScreen(tab)
  }

  const sync = useSync(syncBackend, refresh)
  const flowOpen = sync.user?.id === FLOW_OWNER

  /** Queue local edits for the cloud; must follow every write to messages, tags or settings. */
  const recordChange = async (collection: SyncCollection, ids: string[]) => {
    if (!sync.enabled) return
    await markChanged(collection, ids)
    sync.schedule()
  }

  useEffect(() => {
    void (async () => {
      await initializeDatabase()
      await refresh()
      // The app may start on the goal page, whose fields are otherwise filled on opening.
      const saved = (await db.settings.get('main'))?.value
      if (saved) fillGoalDrafts(saved, getGoalGrams(new Date(), saved))
    })().catch((error: unknown) => setAppError(error instanceof Error ? error.message : 'Unable to open local journal storage'))
      .finally(() => setLoaded(true))
  }, [])

  useEffect(() => {
    // Not scrollIntoView: it also scrolls the page and can push the header off the screen.
    const list = listRef.current
    list?.scrollTo({ top: list.scrollHeight, behavior: 'smooth' })
  }, [messages.length, screen, loaded])

  useSavedScroll(screen, loaded)

  useEffect(() => {
    const textarea = inputRef.current
    if (!textarea) return
    textarea.style.height = '42px'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 116)}px`
  }, [text])

  useEffect(() => {
    const onHashChange = () => { if (window.location.hash === '#account') setScreen('settings') }
    onHashChange()
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [setScreen])

  useEffect(() => {
    document.documentElement.dataset.theme = 'dark'
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setClock(timestampNow()), 60000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!menuFor) return
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target as Element).closest('.message-menu, .message-menu-button')) setMenuFor(null)
    }
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuFor(null) }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuFor])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2000)
    return () => window.clearTimeout(timer)
  }, [toast])

  const todayGoalGrams = getGoalGrams(new Date(clock), settings)
  const today = new Date(getDayStart(clock, settings.dayStart))
  const chatBounds = periodBounds(chatPeriod, today)
  const messageDay = (message: Message) => dayKey(new Date(getDayStart(message.timestamp, settings.dayStart)))
  const chatMessages = messages.map((message) => ({ message, day: messageDay(message) }))
    .filter(({ day }) => day >= chatBounds.from && (chatPeriod.kind !== 'custom' || day <= chatBounds.to))
  const legacyDefaults: Record<string, string[]> = {
    nuggets: ['Наггетсы', 'Nuggets'],
    mate: ['Мате', 'Mate'],
    chocolate: ['Шоколадка', 'Chocolate'],
    cookies: ['Печенье', 'Galletas', 'Cookies'],
    nuts: ['Орешки', 'Frutos secos', 'Nuts'],
  }
  const journalTags = tags.filter((tag) => tag.category !== 'diary' && tag.category !== 'task')
  const visibleTags = journalTags
    .filter((tag) => !legacyDefaults[tag.id]?.includes(tag.name))
  const diaryTags = tags.filter((tag) => tag.category === 'diary')
  const tasks = tags.filter((tag) => tag.category === 'task' && tag.task)

  const saveDiary = async (day: string, change: Partial<Omit<DiaryEntry, 'id'>>) => {
    const current = diary.find((item) => item.id === day)
    const entry: DiaryEntry = { ...current, id: day, lines: diaryLines(current), ...change }
    if (!entry.tasks?.length) delete entry.tasks
    if (!entry.flow?.length) delete entry.flow
    if (!entry.flowOrder?.length) delete entry.flowOrder
    // An order alone is kept too: the repeating things it sorts are not stored with the day.
    const empty = isEmptyDiary(entry) && !entry.flowOrder
    setDiary((current) => [...current.filter((item) => item.id !== day), ...(empty ? [] : [entry])])
    try {
      if (empty) await db.diary.delete(day)
      else await db.diary.put(entry)
      await recordChange('diary', [day])
    } catch (error) {
      setAppError(error instanceof Error ? error.message : 'Unable to save the diary')
    }
  }

  /** Writes the lines of imported days; tasks done on those days stay. */
  const importDiary = async (days: ImportedDay[]) => {
    try {
      await db.transaction('rw', db.diary, async () => {
        const existing = await db.diary.bulkGet(days.map((day) => day.id))
        await db.diary.bulkPut(days.map((day, index) => ({ ...existing[index], ...day })))
      })
      await recordChange('diary', days.map((day) => day.id))
      await refresh()
      setToast(t('importDone', { total: days.length }))
      return true
    } catch (error) {
      setAppError(error instanceof Error ? error.message : 'Unable to save the diary')
      return false
    }
  }

  const saveTask = async (task: Tag | null, name: string, schedule: TaskSchedule) => {
    const unchanged = task?.task && JSON.stringify(task.task.schedule) === JSON.stringify(schedule)
    const next: Tag = {
      ...(task ?? { id: crypto.randomUUID(), color: '#FFB02E', category: 'task', sortOrder: Math.max(-1, ...tags.map((tag) => tag.sortOrder ?? -1)) + 1, usageCount: 0 }),
      name, task: unchanged ? task.task : { schedule, since: dayKey(today) },
    }
    await db.tags.put(next)
    await recordChange('tags', [next.id])
    await refresh()
  }

  const reorderTags = async (ids: string[]) => {
    const visibleIds = new Set(ids)
    const reordered = ids.flatMap((id) => tags.find((tag) => tag.id === id) ?? [])
    const hiddenTags = tags.filter((tag) => !visibleIds.has(tag.id))
    const nextOrder = [...reordered, ...hiddenTags]
    await db.transaction('rw', db.tags, async () => {
      for (const [sortOrder, tag] of nextOrder.entries()) {
        await db.tags.update(tag.id, { sortOrder })
      }
    })
    await recordChange('tags', nextOrder.map((tag) => tag.id))
    await refresh()
  }

  const saveSettings = async (next: AppSettings) => {
    setSettings(next)
    await db.settings.put({ id: 'main', value: next })
    await recordChange('settings', ['main'])
  }

  const addEntry = async (value: string, eventTime?: number, chosenKind?: EntryKind, clearComposer = true) => {
    const content = value.trim()
    if (!content) return
    const timestamp = eventTime ?? clock
    const detected = inferEntry(content, journalTags)
    // A new entry must be visible even while older dates are open.
    if (chatBounds.to < dayKey(today)) setChatPeriod({ kind: 'week' })
    const kind = chosenKind || detected.kind
    const message = createMessage(content, timestamp, kind, detected.tagIds)
    const result = applyMessage(message, measurements, sleep)
    await db.transaction('rw', db.messages, db.measurements, db.sleepSessions, db.tags, async () => {
      await db.messages.add(message)
      await db.measurements.clear()
      if (result.measurements.length) await db.measurements.bulkPut(result.measurements)
      await db.sleepSessions.clear()
      if (result.sleep.length) await db.sleepSessions.bulkPut(result.sleep)
      for (const tagId of detected.tagIds) {
        const tag = await db.tags.get(tagId)
        if (tag) await db.tags.update(tagId, { usageCount: tag.usageCount + 1 })
      }
    })
    await recordChange('messages', [message.id])
    if (clearComposer) {
      setText('')
      if (inputRef.current) inputRef.current.style.height = '42px'
    }
    await rebuildLocalDerived()
    await refresh()
    // Browsers grant this more readily once the app is actually being used.
    void navigator.storage?.persist?.().catch(() => false)
  }

  const handleSend = async () => {
    await addEntry(text, timestampNow())
    if (inputRef.current) inputRef.current.style.height = '42px'
  }

  const handleTagClick = async (tag: Tag) => {
    const kind = tag.category === 'custom' || tag.category === 'diary' || tag.category === 'task' ? undefined : tag.category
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
    if (!await askConfirm(t('deleteEntryConfirm'), t('delete'))) return
    await db.messages.delete(message.id)
    await recordChange('messages', [message.id])
    await rebuildLocalDerived()
    await refresh()
  }

  const saveEditedMessage = async (message: Message, updated: Message) => {
    await db.messages.put(updated)
    await recordChange('messages', [updated.id])
    setEditing(null)
    setMessages(messages.map((item) => item.id === message.id ? updated : item))
    await rebuildLocalDerived()
    await refresh()
  }

  const createTag = async (rawName: string) => {
    const name = rawName.trim().normalize('NFKC')
    if (!name) return false
    const normalizedName = name.toLocaleLowerCase()
    const forDiary = screen === 'diary'
    if ((forDiary ? diaryTags : visibleTags).some((tag) => tag.name.trim().normalize('NFKC').toLocaleLowerCase() === normalizedName)) {
      setToast(t('tagExists'))
      return false
    }
    const sortOrder = Math.max(-1, ...tags.map((tag) => tag.sortOrder ?? -1)) + 1
    const tag: Tag = { id: crypto.randomUUID(), name, color: '#E0E7F8', category: forDiary ? 'diary' : 'custom', sortOrder, usageCount: 0 }
    await db.tags.add(tag)
    await recordChange('tags', [tag.id])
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
    const action = await askTagAction(tag)
    if (!action) return
    if (action.type === 'delete') return deleteTag(tag)
    await db.tags.update(tag.id, action.type === 'pin' ? { pinned: !tag.pinned } : { name: action.name })
    await recordChange('tags', [tag.id])
    await refresh()
  }

  const deleteTag = async (tag: Tag) => {
    if (!await askConfirm(t(tag.category === 'task' ? 'deleteTaskConfirm' : 'deleteTagConfirm', { name: tag.name }), t('delete'))) return
    await db.tags.delete(tag.id)
    await recordChange('tags', [tag.id])
    await refresh()
  }

  const exportJson = async () => {
    const payload = { version: 1, exportedAt: new Date().toISOString(), messages: await db.messages.toArray(), tags: await db.tags.toArray(), settings: (await db.settings.get('main'))?.value, sleepSessions: await db.sleepSessions.toArray(), diary: await db.diary.toArray() }
    downloadFile(`pesadrama-backup-${dateKey(Date.now())}.json`, JSON.stringify(payload, null, 2), 'application/json')
    localStorage.setItem(LAST_BACKUP_KEY, String(Date.now()))
    setToast(t('backupSaved'))
  }
  const exportCsv = () => {
    const csv = ['timestamp,type,text', ...messages.map((message) => `${new Date(message.timestamp).toISOString()},${message.kind},"${message.text.replaceAll('"', '""')}"`)].join('\r\n')
    downloadFile('pesadrama-journal.csv', csv, 'text/csv;charset=utf-8')
  }
  const importJson = async (file?: File) => {
    if (!file) return
    try {
      const data = parseBackup(await file.text())
      await db.transaction('rw', db.messages, db.tags, db.settings, db.diary, async () => {
        if (data.diary) await db.diary.bulkPut(data.diary)
        await db.messages.bulkPut(data.messages)
        if (data.tags) await db.tags.bulkPut(data.tags)
        if (data.settings) await db.settings.put({ id: 'main', value: data.settings })
      })
      await recordChange('messages', data.messages.map((item) => item.id))
      if (data.tags) await recordChange('tags', data.tags.map((item) => item.id))
      if (data.settings) await recordChange('settings', ['main'])
      if (data.diary) await recordChange('diary', data.diary.map((item) => item.id))
      await rebuildLocalDerived()
      await refresh()
      setToast(t('backupImported'))
    } catch (error) {
      setAppError(error instanceof Error ? error.message : 'Import failed')
    }
  }

  const deleteAllData = async () => {
    if (!await askConfirm(`${t('deleteAll')}? ${t(sync.user ? 'deleteConfirmCloud' : 'deleteConfirm')}`, t('delete'))) return
    const messageIds = messages.map((item) => item.id)
    const tagIds = tags.map((item) => item.id)
    const diaryIds = diary.map((item) => item.id)
    await db.transaction('rw', [db.messages, db.measurements, db.sleepSessions, db.tags, db.settings, db.diary], async () => {
      await Promise.all([db.diary.clear(), db.messages.clear(), db.measurements.clear(), db.sleepSessions.clear(), db.tags.clear(), db.settings.clear()])
    })
    await initializeDatabase()
    await recordChange('messages', messageIds)
    await recordChange('tags', tagIds)
    await recordChange('diary', diaryIds)
    await recordChange('settings', ['main'])
    await refresh()
  }

  const handleDeleteAccount = async () => {
    if (!await askConfirm(t('deleteAccountConfirm'), t('delete'))) return
    await sync.deleteAccount()
    setToast(t('accountDeleted'))
  }

  const handleVersionTap = () => {
    if (!sync.enabled) return
    versionTaps.current += 1
    if (versionTaps.current < 5) return
    versionTaps.current = 0
    revealAccount()
    setToast(t('accountRevealed'))
    window.setTimeout(() => document.querySelector('.account-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }

  const handleSignOut = async () => {
    const warning = sync.pendingCount ? `${t('signOutPending', { total: sync.pendingCount })}\n\n` : ''
    if (!await askConfirm(`${warning}${t('signOutConfirm')}`, t('signOut'))) return
    await sync.signOut()
  }

  const openGoalSettings = () => {
    fillGoalDrafts(settings, todayGoalGrams)
    setScreen('goal')
  }

  /** Changes to the plan count from today, so today's target never jumps. */
  const updateGoal = (change: Partial<AppSettings['goal']>, todayGrams = todayGoalGrams ?? settings.goal.endGrams) =>
    saveSettings({ ...settings, goal: { ...anchorGoal({ ...settings.goal, direction: settings.goal.direction ?? 'lose' }, todayGrams, dateKey(clock)), ...change } })

  const renderHeader = () => (
    <header className="topbar">
      <button className="brand" onClick={() => openTab('chat')} aria-label="PesaDrama home"><span>pesa</span><i>drama</i></button>
      <div className="header-actions">
        {(sync.user || isPreview) && <button className={`preview-toggle ${isPreview ? 'active' : ''}`} aria-pressed={isPreview} aria-label={t('visitorPreview')} title={t('visitorPreview')} onClick={() => void togglePreview()}><Globe aria-hidden="true" /></button>}
        <button className="icon-button" aria-label={t(screen === 'settings' ? 'closeSettings' : 'settings')} onClick={() => setScreen(screen === 'settings' ? lastTab : 'settings')}><Settings size={19} /></button>
      </div>
    </header>
  )

  const renderChat = () => (
    <>
      <section className="hero">
        <button className="goal-display" onClick={openGoalSettings} aria-label={t('setGoal')}>
          <span className="goal-value">{todayGoalGrams !== null
            ? formatWeight(todayGoalGrams, settings.unit).replace(',', '.')
            : '00.00'}</span>
          <span className="goal-caption">
            <Pencil className="goal-edit-icon" size={16} aria-hidden="true" />
            <small>{t('goalFor', { date: new Date(clock).toLocaleDateString(settings.language, { month: 'short', day: 'numeric' }) })}</small>
          </span>
        </button>
      </section>
      {!sync.user && <BackupReminder now={clock} onSave={exportJson}
        firstEntryAt={messages.length ? Math.min(...messages.map((item) => item.createdAt || item.timestamp)) : null} />}
      <section ref={listRef} className="message-list" aria-label={t('chat')}>
        <PeriodPicker name="chat" period={chatPeriod} today={today} language={settings.language} onChange={setChatPeriod} />
        {!chatMessages.length && messages.length > 0 && <p className="reports-empty">{t('diaryEmpty')}</p>}
        {chatMessages.map(({ message, day }, index) => {
          return <div key={message.id}>
            {day !== chatMessages[index - 1]?.day && <h2 className="day-divider">{day === dayKey(today) ? `${t('today')} · ` : ''}{dayLabel(day, settings.language, today)}</h2>}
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
              {menuFor === message.id && <div className="message-menu" ref={placeMessageMenu}>
                <button onClick={() => void copyMessage(message)}><Copy size={14} />{t('copyEntry')}</button>
                <button onClick={() => { setEditing(message); setMenuFor(null) }}><Settings2 size={14} />{t('edit')}</button>
                <button onClick={() => { void deleteMessage(message); setMenuFor(null) }}><Trash2 size={14} />{t('delete')}</button>
              </div>}
            </article>
          </div>
        })}
      </section>
      <section className="composer">
        <TagCloud tags={visibleTags} onTap={(tag) => void handleTagClick(tag)} onOptions={(tag) => void handleTagContext(tag)}
          onDelete={(tag) => void deleteTag(tag)} onReorder={reorderTags} />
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

  const renderGoalSettings = () => {
    const todayDate = new Date(clock)
    const todayDateLabel = todayDate.toLocaleDateString(settings.language, { dateStyle: 'medium' })
    return <section className="page-section settings-page goal-page">
      <div className="page-heading"><div><h1>{t('goal')}</h1></div>
        <button className="icon-button" aria-label={t('closeGoal')} onClick={() => openTab('chat')}><X size={19} /></button>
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
            if (endGrams !== null) void updateGoal({}, endGrams)
          }}
          onBlur={() => {
            if (goalTargetDraft && parseWeight(`${goalTargetDraft}${settings.unit}`) === null) {
              setGoalTargetDraft(weightInputValue(settings.goal.endGrams, settings.unit))
            }
          }} /></label>
        <label className="setting-row"><span>{t('goalDirection')}</span><select value={settings.goal.direction ?? 'lose'} onChange={(event) => void updateGoal({ direction: event.target.value as GoalDirection })}>
          <option value="lose">{t('loseWeight')}</option><option value="gain">{t('gainWeight')}</option><option value="maintain">{t('maintainWeight')}</option>
        </select></label>
        <label className="setting-row"><span>{t('dailyStep')}</span><div className="goal-step-input">
          <input type="number" min="1" step="1" value={dailyStepDraft}
            onChange={(event) => {
              const value = Number(event.currentTarget.value)
              setDailyStepDraft(event.currentTarget.value)
              if (Number.isFinite(value) && value >= 1) {
                void updateGoal({ dailyStepGrams: Math.round(value) })
              }
            }}
            onBlur={(event) => {
              const value = Number(event.currentTarget.value)
              const dailyStepGrams = Math.max(1, Number.isFinite(value) ? Math.round(value) : 1)
              event.currentTarget.value = String(dailyStepGrams)
              setDailyStepDraft(String(dailyStepGrams))
              if (dailyStepGrams !== settings.goal.dailyStepGrams) void updateGoal({ dailyStepGrams })
            }} />
          <span>g</span>
        </div></label>
      </div>
    </section>
  }

  const renderSettings = () => (
    <section className="page-section settings-page">
      <DataSafety synced={Boolean(sync.user)} now={clock} language={settings.language} onSave={exportJson} onRestore={importJson} />
      <AccountCard sync={sync} language={settings.language} onSignOut={handleSignOut} onDeleteAccount={handleDeleteAccount} />
      <div className="setting-card"><h2>{t('otherActions')}</h2>
        <div className="settings-actions"><button className="button secondary" onClick={exportCsv}><Download size={15} />{t('exportCsv')}</button><button className="button danger" onClick={() => void deleteAllData()}><Trash2 size={15} />{t('deleteAll')}</button></div>
      </div>
      {install.mode === 'button' && <button className="safety-button install-button" onClick={() => void install.install()}><Smartphone aria-hidden="true" />{t('install')}</button>}
      {install.mode === 'ios' && <div className="setting-card"><h2>{t('install')}</h2><p className="install-hint">{t('installIos')}</p></div>}
      <div className="setting-card"><button className="text-button" onClick={() => setScreen('privacy')}>{t('privacy')} <ChevronRight size={14} /></button><p className="app-version" onClick={handleVersionTap}>PesaDrama · v{__APP_VERSION__}</p></div>
    </section>
  )

  const renderPrivacy = () => <section className="page-section privacy-page"><div className="page-heading"><div><p className="eyebrow">PESADRAMA</p><h1>{t('privacy')}</h1></div></div><div className="setting-card">{PRIVACY_POLICY.map(({ title, text }) => <div key={title}><h2>{title}</h2><p>{text}</p></div>)}<p>Updated {POLICY_DATE}</p></div><button className="button secondary back-button" onClick={() => setScreen('settings')}><ChevronLeft size={16} />{t('settings')}</button></section>

  return (
    <main className="app-shell">
      {renderHeader()}
      <div className={`main-content ${screen === 'chat' || screen === 'diary' ? 'chat-content' : ''}`}>
        {/* Pages wait for the journal, so that they open at the right place. */}
        {loaded && <>
        {(screen === 'chat' || (screen === 'flow' && !flowOpen)) && renderChat()}
        {screen === 'analytics' && <Analytics messages={messages} measurements={measurements} settings={settings} now={clock} onError={setAppError} />}
        {screen === 'diary' && <DiaryPage openYears={settings.diaryYears ?? []} onOpenYears={(diaryYears) => void saveSettings({ ...settings, diaryYears })} entries={diary} today={today} language={settings.language} onSave={saveDiary} onError={setAppError}
          onImport={importDiary} tasks={tasks} onTaskSettings={() => setTaskSettings(true)} onTagSettings={() => setTagSettings(true)} tags={diaryTags} onTagOptions={(tag) => void handleTagContext(tag)} onReorderTags={reorderTags} />}
        {screen === 'settings' && renderSettings()}
        {screen === 'goal' && renderGoalSettings()}
        {screen === 'privacy' && renderPrivacy()}
        {screen === 'flow' && flowOpen && <FlowPage entries={diary} daily={settings.flowDaily ?? []} today={today} language={settings.language}
          onChange={(day, change) => saveDiary(day, change)} onDaily={(flowDaily) => saveSettings({ ...settings, flowDaily })}
          applications={settings.applications ?? []} savedWorks={settings.savedWorks ?? []}
          onApplications={(applications, savedWorks) => saveSettings({ ...settings, applications, ...(savedWorks ? { savedWorks } : {}) })}
          later={settings.later ?? []} onLater={(later) => saveSettings({ ...settings, later })}
          seen={settings.seen ?? []} onSeen={(seen) => saveSettings({ ...settings, seen })} cloud={sync.user ? syncBackend : null} />}
        </>}
      </div>
      <nav className="bottom-nav" aria-label={t('navigation')}>
        <button className={screen === 'chat' ? 'active' : ''} onClick={() => openTab('chat')}><MessageSquare size={19} />{t('chat')}</button>
        <button className={screen === 'analytics' ? 'active' : ''} onClick={() => openTab('analytics')}><LineChart size={19} />{t('analytics')}</button>
        <button className={screen === 'diary' ? 'active' : ''} onClick={() => openTab('diary')}><NotebookPen size={19} />{t('diary')}</button>
        {flowOpen && <button className={screen === 'flow' ? 'active' : ''} onClick={() => openTab('flow')}><Waves size={19} />{t('flow')}</button>}
      </nav>
      {tagSettings && <TagsDialog tags={diaryTags} onAdd={() => { setTagNameDraft(''); setNewTagDialog(true) }} onEdit={(tag) => void handleTagContext(tag)} onDelete={(tag) => void deleteTag(tag)} onClose={() => setTagSettings(false)} />}
      {taskSettings && <TasksDialog tasks={tasks} entries={diary} today={dayKey(today)} language={settings.language} onSave={saveTask} onDelete={(task) => void deleteTag(task)} onClose={() => setTaskSettings(false)} />}
      {newTagDialog && <Backdrop onClose={() => setNewTagDialog(false)}><form className="edit-card tag-dialog" role="dialog" aria-modal="true" aria-labelledby="create-tag-title" onSubmit={(event) => void submitNewTag(event)}>
        <button type="button" className="modal-close" onClick={() => setNewTagDialog(false)} aria-label={t('cancel')}><X size={18} /></button>
        <h2 id="create-tag-title">{t('createTag')}</h2>
        <label>{t('tagName')}<input autoFocus value={tagNameDraft} onChange={(event) => setTagNameDraft(event.target.value)} required /></label>
        <div className="edit-actions"><button type="button" className="button secondary" onClick={() => setNewTagDialog(false)}>{t('cancel')}</button><button className="button primary" disabled={!tagNameDraft.trim()}>{t('save')}</button></div>
      </form></Backdrop>}
      {editing && <div className="welcome-backdrop"><form className="edit-card" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); const textValue = String(data.get('text') || ''); const dateValue = String(data.get('date') || ''); const timeValue = String(data.get('time') || ''); const detected = inferEntry(textValue, journalTags); const timestamp = new Date(`${dateValue}T${timeValue}:00`).getTime(); void saveEditedMessage(editing, { ...editing, text: textValue, kind: detected.kind, timestamp: Number.isFinite(timestamp) ? timestamp : editing.timestamp, tagIds: detected.tagIds, updatedAt: timestampNow() }) }}>
        <button type="button" className="modal-close" onClick={() => setEditing(null)} aria-label={t('cancel')}><X size={18} /></button><h2>{t('edit')}</h2>
        <label>{t('text')}<input name="text" defaultValue={editing.text} required /></label>
        <div className="field">{t('date')}<div className="edit-date-time"><DateField name="date" defaultValue={dateTimeInput(editing.timestamp).slice(0, 10)} language={settings.language} /><TimeInput name="time" label={t('time24')} defaultValue={formatTime(editing.timestamp, settings.language)} /></div></div>
        <div className="edit-actions"><button type="button" className="button secondary" onClick={() => setEditing(null)}>{t('cancel')}</button><button className="button primary">{t('save')}</button></div>
      </form></div>}
      <DialogHost />
      {(toast || appError) && <div className={`toast ${appError ? 'error-toast' : ''}`}>{appError ? <CircleAlert size={16} /> : <Check size={16} />}{appError || toast}<button onClick={() => { setToast(''); setAppError('') }}><X size={13} /></button></div>}
    </main>
  )
}

export default App
