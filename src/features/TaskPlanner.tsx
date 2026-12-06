import { useEffect, useState, type FormEvent } from 'react'
import { useCloudSession } from '../components/CloudGate'

type Recurrence = 'daily' | 'weekly' | 'monthly'
type Template = { id: string; title: string; details: string | null; recurrence: Recurrence; interval_count: number; starts_on: string; local_time: string | null; is_active: boolean }
type Occurrence = { id: string; template_id: string; scheduled_for: string; status: 'pending' | 'completed' | 'skipped' | 'cancelled'; completed_by?: string | null; completed_at?: string | null }
type TaskState = { templates: Template[]; occurrences: Occurrence[] }
const key = 'mauli.recurring-tasks.v1'
function dateKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
function plusDays(date: Date, count: number) { const result = new Date(date); result.setDate(result.getDate() + count); return result }
function occurrenceDate(anchor: Date, index: number, recurrence: Recurrence, interval: number) {
  if (recurrence === 'daily') return plusDays(anchor, index * interval)
  if (recurrence === 'weekly') return plusDays(anchor, index * interval * 7)
  const result = new Date(anchor.getFullYear(), anchor.getMonth() + index * interval, 1, 12)
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0, 12).getDate()
  result.setDate(Math.min(anchor.getDate(), lastDay))
  return result
}
function firstOccurrenceIndex(anchor: Date, target: Date, recurrence: Recurrence, interval: number) {
  if (dateKey(anchor) >= dateKey(target)) return 0
  if (recurrence === 'monthly') {
    const monthDifference = (target.getFullYear() - anchor.getFullYear()) * 12 + target.getMonth() - anchor.getMonth()
    let index = Math.max(0, Math.floor(monthDifference / interval))
    while (dateKey(occurrenceDate(anchor, index, recurrence, interval)) < dateKey(target)) index += 1
    while (index > 0 && dateKey(occurrenceDate(anchor, index - 1, recurrence, interval)) >= dateKey(target)) index -= 1
    return index
  }
  const anchorDay = Date.UTC(anchor.getFullYear(), anchor.getMonth(), anchor.getDate())
  const targetDay = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate())
  const dayDifference = Math.floor((targetDay - anchorDay) / 86400000)
  const step = recurrence === 'daily' ? interval : interval * 7
  return Math.max(0, Math.ceil(dayDifference / step))
}
function demoState(): TaskState { try { return JSON.parse(localStorage.getItem(key) ?? '{"templates":[],"occurrences":[]}') as TaskState } catch { return { templates: [], occurrences: [] } } }

export default function TaskPlanner() {
  const cloud = useCloudSession()
  const [state, setState] = useState<TaskState>(demoState)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const today = dateKey(new Date())
  const endDate = dateKey(plusDays(new Date(), 60))

  useEffect(() => {
    if (!cloud) { localStorage.setItem(key, JSON.stringify(state)); return }
    let active = true
    void (async () => {
      const { data: templates, error: templateError } = await cloud.client.from('task_templates').select('id,title,details,recurrence,interval_count,starts_on,local_time,is_active').eq('family_id', cloud.family.id).eq('is_active', true).order('starts_on')
      if (templateError) throw templateError
      const ids = (templates ?? []).map((item) => item.id)
      if (ids.length) {
        const missing: { family_id: string; template_id: string; scheduled_for: string }[] = []
        for (const template of templates ?? []) {
          const start = new Date(`${template.starts_on}T12:00:00`)
          const first = new Date(`${today}T12:00:00`)
          const last = new Date(`${endDate}T12:00:00`)
          const firstIndex = firstOccurrenceIndex(start, first, template.recurrence as Recurrence, Number(template.interval_count))
          for (let index = firstIndex, date = occurrenceDate(start, index, template.recurrence as Recurrence, Number(template.interval_count)); date <= last; index += 1, date = occurrenceDate(start, index, template.recurrence as Recurrence, Number(template.interval_count))) {
            missing.push({ family_id: cloud.family.id, template_id: template.id, scheduled_for: dateKey(date) })
          }
        }
        if (missing.length) {
          const generated = await cloud.client.from('task_occurrences').upsert(missing, { onConflict: 'template_id,scheduled_for', ignoreDuplicates: true })
          if (generated.error) throw generated.error
        }
      }
      const [occurrencesResult] = ids.length ? await Promise.all([cloud.client.from('task_occurrences').select('id,template_id,scheduled_for,status,completed_by,completed_at').eq('family_id', cloud.family.id).in('template_id', ids).gte('scheduled_for', today).lte('scheduled_for', endDate).order('scheduled_for')]) : [{ data: [], error: null }]
      if (occurrencesResult.error) throw occurrencesResult.error
      if (active) setState({ templates: (templates ?? []) as Template[], occurrences: (occurrencesResult.data ?? []) as Occurrence[] })
    })().catch(() => { if (active) setError('Opakované úlohy sa nepodarilo načítať. Skontroluj pripojenie a oprávnenia.') })
    return () => { active = false }
  }, [cloud?.family.id, today, endDate])

  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError('')
    const form = event.currentTarget; const values = new FormData(form)
    const title = String(values.get('title') ?? '').trim(); const recurrence = String(values.get('recurrence')) as Recurrence
    const template: Template = { id: crypto.randomUUID(), title, details: String(values.get('details') ?? '').trim() || null, recurrence, interval_count: Number(values.get('interval')), starts_on: String(values.get('startsOn')), local_time: String(values.get('time') ?? '') || null, is_active: true }
    try {
      let saved = template
      if (cloud) {
        const result = await cloud.client.from('task_templates').insert({ family_id: cloud.family.id, title: template.title, details: template.details, recurrence: template.recurrence, interval_count: template.interval_count, starts_on: template.starts_on, local_time: template.local_time, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }).select('id,title,details,recurrence,interval_count,starts_on,local_time,is_active').single()
        if (result.error) throw result.error
        saved = result.data as Template
      }
      const occurrenceRows: Occurrence[] = []
      const start = new Date(`${saved.starts_on}T12:00:00`)
      const first = new Date(`${today}T12:00:00`)
      const lastDate = new Date(`${endDate}T12:00:00`)
      const firstIndex = firstOccurrenceIndex(start, first, saved.recurrence, saved.interval_count)
      for (let index = firstIndex, date = occurrenceDate(start, index, saved.recurrence, saved.interval_count); date <= lastDate; index += 1, date = occurrenceDate(start, index, saved.recurrence, saved.interval_count)) {
        occurrenceRows.push({ id: crypto.randomUUID(), template_id: saved.id, scheduled_for: dateKey(date), status: 'pending' })
      }
      if (cloud && occurrenceRows.length) {
        const result = await cloud.client.from('task_occurrences').upsert(occurrenceRows.map((row) => ({ family_id: cloud.family.id, template_id: saved.id, scheduled_for: row.scheduled_for })), { onConflict: 'template_id,scheduled_for', ignoreDuplicates: true }).select('id,template_id,scheduled_for,status')
        if (result.error) throw result.error
        setState((current) => ({ templates: [saved, ...current.templates], occurrences: [...current.occurrences, ...((result.data ?? []) as Occurrence[])] }))
      } else setState((current) => ({ templates: [saved, ...current.templates], occurrences: [...current.occurrences, ...occurrenceRows] }))
      form.reset(); setError('')
    } catch { setError('Úlohu sa nepodarilo uložiť. Skontroluj oprávnenia na správu úloh.') }
    finally { setBusy(false) }
  }

  const complete = async (item: Occurrence) => {
    setError(''); const completeData: Partial<Occurrence> = { status: 'completed', completed_by: cloud?.user.id ?? null, completed_at: new Date().toISOString() }
    try {
      if (cloud) {
        const result = await cloud.client.from('task_occurrences').update(completeData).eq('id', item.id).eq('family_id', cloud.family.id).select('id').single()
        if (result.error) throw result.error
      }
      setState((current) => ({ ...current, occurrences: current.occurrences.map((row) => row.id === item.id ? { ...row, ...completeData } : row) }))
    } catch { setError('Dokončenie úlohy sa nepodarilo uložiť.') }
  }

  const pause = async (item: Template) => {
    try {
      if (cloud) { const result = await cloud.client.from('task_templates').update({ is_active: false }).eq('id', item.id).eq('family_id', cloud.family.id); if (result.error) throw result.error }
      setState((current) => ({ ...current, templates: current.templates.filter((template) => template.id !== item.id) }))
    } catch { setError('Úlohu sa nepodarilo pozastaviť.') }
  }

  return <section className="task-planner">
    <div className="section-heading"><h2>Opakované úlohy</h2><span className="demo-label">{cloud ? 'ZDIEĽANÉ' : 'UKÁŽKA'}</span></div>
    <p className="card-subtitle">Vytvor denné, týždenné alebo mesačné úlohy. Každý výskyt má vlastné dokončenie a históriu.</p>
    {error && <p className="auth-error" role="alert">{error}</p>}
    <div className="content-columns task-columns">
      <div className="task-list-panel">{state.templates.length ? state.templates.map((template) => <article className="task-template" key={template.id}><div><strong>{template.title}</strong><small>{template.recurrence === 'daily' ? 'Každý deň' : template.recurrence === 'weekly' ? 'Každý týždeň' : 'Každý mesiac'}{template.interval_count > 1 ? ` · raz za ${template.interval_count} ${template.recurrence === 'daily' ? 'dni' : template.recurrence === 'weekly' ? 'týždne' : 'mesiace'}` : ''}{template.local_time ? ` · ${template.local_time.slice(0, 5)}` : ''}</small><div className="occurrence-strip">{state.occurrences.filter((row) => row.template_id === template.id).slice(0, 14).map((row) => <button key={row.id} type="button" className={`occurrence-chip${row.status === 'completed' ? ' occurrence-chip--done' : ''}`} onClick={() => row.status !== 'completed' && void complete(row)} disabled={row.status === 'completed'} title={`${row.scheduled_for}${row.status === 'completed' ? ' · hotovo' : ' · označiť ako hotové'}`}>{new Date(`${row.scheduled_for}T12:00:00`).toLocaleDateString('sk-SK', { day: 'numeric', month: 'numeric' })}</button>)}</div></div><button className="text-button" type="button" onClick={() => void pause(template)}>Pozastaviť</button></article>) : <p className="empty-note">Zatiaľ nemáte opakované úlohy. Napríklad zalievanie rastlín alebo odpočet meračov.</p>}</div>
      <form className="card form-card" onSubmit={add}><h3>Pridať pravidelnú úlohu</h3><label>Názov<input name="title" placeholder="Napríklad zaliať rastliny" maxLength={160} required /></label><label>Opakovanie<select name="recurrence"><option value="daily">Denne</option><option value="weekly">Týždenne</option><option value="monthly">Mesačne</option></select></label><label>Interval<input name="interval" type="number" min="1" max="52" defaultValue="1" required /></label><div className="form-row"><label>Začína<input name="startsOn" type="date" defaultValue={today} required /></label><label>Čas<input name="time" type="time" /></label></div><label>Poznámka<input name="details" maxLength={1000} placeholder="Voliteľná poznámka" /></label><button className="primary-button" disabled={busy}>{busy ? 'Ukladám…' : 'Pridať úlohu'}</button></form>
    </div>
  </section>
}
