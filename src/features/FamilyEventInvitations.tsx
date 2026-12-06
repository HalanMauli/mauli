import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useCloudSession } from '../components/CloudGate'

type Invitation = { id: string; source_family_id: string; target_family_id: string; title: string; details: string | null; starts_at: string; timezone: string; created_at: string; status: 'pending' | 'approved' | 'rejected' }
function dateTime(value: string) { return new Date(value).toLocaleString('sk-SK', { dateStyle: 'medium', timeStyle: 'short' }) }
function tomorrowDate() { const date = new Date(); date.setDate(date.getDate() + 1); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }

export default function FamilyEventInvitations({ onEventsChanged }: { onEventsChanged: () => void }) {
  const cloud = useCloudSession()
  const destinations = useMemo(() => (cloud?.families ?? []).filter((family) => family.id !== cloud?.family.id), [cloud?.families, cloud?.family.id])
  const [incoming, setIncoming] = useState<Invitation[]>([])
  const [outgoing, setOutgoing] = useState<Invitation[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!cloud?.family.id) { setIncoming([]); setOutgoing([]); return }
    const [inResult, outResult] = await Promise.all([
      cloud.client.from('family_event_invitations').select('id,source_family_id,target_family_id,title,details,starts_at,timezone,created_at,status').eq('target_family_id', cloud.family.id).eq('status', 'pending').order('created_at', { ascending: false }),
      cloud.client.from('family_event_invitations').select('id,source_family_id,target_family_id,title,details,starts_at,timezone,created_at,status').eq('source_family_id', cloud.family.id).eq('created_by', cloud.user.id).order('created_at', { ascending: false }).limit(20),
    ])
    if (!inResult.error) setIncoming((inResult.data ?? []) as Invitation[])
    if (!outResult.error) setOutgoing((outResult.data ?? []) as Invitation[])
    if (inResult.error && outResult.error) setError('Pozvania na udalosti sa nepodarilo načítať.')
  }, [cloud?.family.id, cloud?.user.id])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), 30000)
    return () => window.clearInterval(timer)
  }, [load])

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!cloud || !destinations.length) return
    const form = event.currentTarget
    const values = new FormData(form)
    const date = String(values.get('date') ?? '')
    const time = String(values.get('time') ?? '')
    const startsAt = new Date(`${date}T${time}`)
    if (!Number.isFinite(startsAt.getTime()) || startsAt.getTime() <= Date.now()) { setError('Vyber budúci dátum a čas udalosti.'); return }
    setBusy(true); setError(''); setNotice('')
    const result = await cloud.client.rpc('create_family_event_invitation', {
      p_source_family_id: cloud.family.id,
      p_target_family_id: String(values.get('targetFamily') ?? ''),
      p_title: String(values.get('title') ?? '').trim(),
      p_details: String(values.get('details') ?? '').trim() || null,
      p_starts_at: startsAt.toISOString(),
      p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
    if (result.error) setError('Pozvanie sa nepodarilo odoslať. Skontroluj, či máš prístup ku kalendáru a či si členom oboch rodín.')
    else { setNotice('Pozvanie bolo odoslané správcovi druhej rodiny na schválenie.'); form.reset(); await load() }
    setBusy(false)
  }

  const respond = async (invitation: Invitation, approve: boolean) => {
    if (!cloud) return
    setBusy(true); setError(''); setNotice('')
    const result = await cloud.client.rpc('respond_to_family_event_invitation', { p_invitation_id: invitation.id, p_approve: approve })
    if (result.error) setError(approve ? 'Udalosť sa nepodarilo schváliť. Skontroluj, či máš správcovské oprávnenie.' : 'Pozvanie sa nepodarilo odmietnuť.')
    else { setNotice(approve ? 'Udalosť bola pridaná do kalendára tejto rodiny.' : 'Pozvanie bolo odmietnuté.'); await load(); if (approve) onEventsChanged() }
    setBusy(false)
  }

  if (!cloud) return null
  return <section className="family-event-invitations">
    {(incoming.length > 0 || outgoing.length > 0 || destinations.length > 0) && <div className="family-event-invitations__lists">
      {incoming.length > 0 && <section className="card page-card"><div className="section-heading"><h2>Pozvania na schválenie</h2><button className="text-button" type="button" onClick={() => void load()}>Obnoviť</button></div><p className="card-subtitle">Udalosť sa pridá do kalendára až po schválení správcom tejto rodiny.</p>
        <ul className="managed-list">{incoming.map((item) => <li className="managed-row family-event-invitation-row" key={item.id}><div className="managed-copy"><strong>{item.title}</strong><small>{dateTime(item.starts_at)} · {cloud.families.find((family) => family.id === item.source_family_id)?.name ?? 'Pozvanie z inej domácnosti'}</small>{item.details && <small>{item.details}</small>}</div><div className="role-list-actions"><button className="primary-button" type="button" disabled={busy} onClick={() => void respond(item, true)}>Schváliť</button><button className="text-button danger-text" type="button" disabled={busy} onClick={() => void respond(item, false)}>Odmietnuť</button></div></li>)}</ul>
      </section>}
      {outgoing.length > 0 && <section className="card page-card"><div className="section-heading"><h2>Moje odoslané pozvania</h2><button className="text-button" type="button" onClick={() => void load()}>Obnoviť</button></div>
        <ul className="managed-list">{outgoing.slice(0, 10).map((item) => <li className="managed-row" key={item.id}><div className="managed-copy"><strong>{item.title}</strong><small>{cloud.families.find((family) => family.id === item.target_family_id)?.name ?? 'Iná domácnosť'} · {dateTime(item.starts_at)}</small></div><span className={`event-invitation-status event-invitation-status--${item.status}`}>{item.status === 'approved' ? 'Schválené' : item.status === 'rejected' ? 'Odmietnuté' : 'Čaká na správcu'}</span></li>)}</ul>
      </section>}
    </div>}
    {destinations.length > 0 && <form className="card form-card family-event-invitation-form" onSubmit={(event) => void send(event)}><h2>Pozvať inú rodinu na udalosť</h2><p className="card-subtitle">Odošleme žiadosť správcovi vybratej rodiny. Udalosť sa pridá do jej kalendára až po schválení.</p>
      <label>Rodina<select name="targetFamily" defaultValue={destinations[0].id} required>{destinations.map((family) => <option value={family.id} key={family.id}>{family.name}</option>)}</select></label>
      <label>Názov udalosti<input name="title" maxLength={160} placeholder="Napríklad pozvanie na večeru" required /></label>
      <div className="form-row"><label>Dátum<input name="date" type="date" min={tomorrowDate()} defaultValue={tomorrowDate()} required /></label><label>Čas<input name="time" type="time" defaultValue="18:00" required /></label></div>
      <label>Správa<input name="details" maxLength={2000} placeholder="Napríklad tešíme sa na vás" /></label>
      {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="notice-message" role="status">{notice}</p>}
      <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Odosielam…' : 'Odoslať pozvanie'}</button>
    </form>}
    {!destinations.length && outgoing.length === 0 && incoming.length === 0 && <p className="empty-note family-event-invitation-empty">Pozvanie do inej rodiny môžeš poslať, keď budeš členom aspoň dvoch domácností.</p>}
    {error && !destinations.length && <p className="auth-error" role="alert">{error}</p>}
  </section>
}

