import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useCloudSession } from '../components/CloudGate'

type AdminUser = { user_id: string; email: string; created_at: string }
type FamilyMember = { id: string; email: string; displayName: string | null; status: 'active' | 'revoked'; joinedAt: string }
type FamilyRow = { id: string; name: string; createdAt: string; creatorEmail: string; members: FamilyMember[] }
type Overview = { admins: AdminUser[]; families: FamilyRow[] }

function displayDate(value: string) {
  return new Date(value).toLocaleDateString('sk-SK', { dateStyle: 'medium' })
}

export default function SystemAdminPage() {
  const cloud = useCloudSession()
  const [overview, setOverview] = useState<Overview>({ admins: [], families: [] })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const invoke = async (action: string, extra: Record<string, unknown> = {}) => {
    if (!cloud?.isSystemAdmin) throw new Error('Táto časť je dostupná iba systémovému správcovi Mauli.')
    const { data, error: fnError } = await cloud.client.functions.invoke('manage-family', { body: { action, ...extra } })
    if (fnError) throw fnError
    if (data?.error) throw new Error(data.error)
    return data
  }

  const load = useCallback(async () => {
    if (!cloud?.isSystemAdmin) { setLoading(false); return }
    setError('')
    try { setOverview(await invoke('system-overview')) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Prehľad Mauli sa nepodarilo načítať.') }
    finally { setLoading(false) }
  }, [cloud?.isSystemAdmin, cloud?.user.id])

  useEffect(() => { void load() }, [load])

  const addAdmin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const email = String(new FormData(form).get('email') ?? '').trim()
    setBusy(true); setError(''); setNotice('')
    try {
      await invoke('system-add-admin', { email })
      setNotice(`Účet ${email} má teraz systémové oprávnenie Mauli.`)
      form.reset(); await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Systémového správcu sa nepodarilo pridať.') }
    finally { setBusy(false) }
  }

  const removeAdmin = async (person: AdminUser) => {
    if (overview.admins.length <= 1 || !window.confirm(`Odobrať systémové oprávnenie účtu ${person.email}?`)) return
    setBusy(true); setError(''); setNotice('')
    try {
      await invoke('system-remove-admin', { userId: person.user_id })
      if (person.user_id === cloud?.user.id) { await cloud.client.auth.signOut(); return }
      setNotice(`Systémové oprávnenie účtu ${person.email} bolo odobraté.`); await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Systémového správcu sa nepodarilo odobrať.') }
    finally { setBusy(false) }
  }

  const removeMember = async (family: FamilyRow, member: FamilyMember) => {
    if (member.status !== 'active' || !window.confirm(`Odobrať ${member.displayName || member.email} z rodiny „${family.name}“? Stratia sa jeho prístupové oprávnenia k tejto rodine.`)) return
    setBusy(true); setError(''); setNotice('')
    try {
      await invoke('system-remove-member', { familyId: family.id, memberId: member.id })
      setNotice(`${member.displayName || member.email} bol odobratý z rodiny „${family.name}“.`)
      await load()
      if (cloud?.family.id === family.id) cloud.refreshFamilies()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Člena sa nepodarilo odobrať.') }
    finally { setBusy(false) }
  }

  const deleteFamily = async (family: FamilyRow) => {
    if (!window.confirm(`Naozaj natrvalo odstrániť rodinu „${family.name}“? Odstránia sa aj jej členstvá a všetky rodinné údaje. Túto akciu nemožno vrátiť späť.`)) return
    setBusy(true); setError(''); setNotice('')
    try {
      await invoke('system-delete-family', { familyId: family.id })
      setNotice(`Rodina „${family.name}“ bola odstránená.`)
      await load()
      if (cloud?.family.id === family.id) cloud.refreshFamilies()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Rodinu sa nepodarilo odstrániť.') }
    finally { setBusy(false) }
  }

  if (!cloud?.isSystemAdmin) return <section className="card page-card"><h1>Správa Mauli</h1><p>Táto stránka je dostupná iba systémovým správcom.</p></section>

  return <>
    <header className="page-title"><div><p className="date-label">SYSTÉMOVÁ SPRÁVA</p><h1>Správa Mauli</h1><p className="welcome-copy">Prehľad rodín, členov a účtov so systémovým oprávnením.</p></div><span className="demo-label">SYSTÉMOVÝ SPRÁVCA</span></header>
    <p className="card system-admin-privacy-note">Zobrazuje sa iba názov rodiny a jej členovia. Obsah rodín — nástenka, financie, dokumenty, odpočty a ostatné údaje — nie je v tejto správe dostupný.</p>
    {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="notice-message" role="status">{notice}</p>}
    <div className="system-admin-grid">
      <section className="card page-card"><div className="section-heading"><h2>Rodiny</h2><button className="text-button" type="button" onClick={() => void load()} disabled={busy}>Obnoviť</button></div>
        {loading ? <p className="empty-note">Načítavam rodiny…</p> : overview.families.length ? <ul className="system-family-list">{overview.families.map((family) => {
          const activeCount = family.members.filter((member) => member.status === 'active').length
          return <li className="system-family-card" key={family.id}>
            <div className="system-family-heading"><div><h3>{family.name}</h3><small>Založil {family.creatorEmail} · {displayDate(family.createdAt)} · {activeCount} aktívnych členov</small></div><button className="text-button danger-text" type="button" disabled={busy} onClick={() => void deleteFamily(family)}>Odstrániť rodinu</button></div>
            <details><summary>Zobraziť členov ({family.members.length})</summary>
              {family.members.length ? <ul className="system-member-list">{family.members.map((member) => <li key={member.id} className="system-member-row"><span><strong>{member.displayName || member.email}</strong><small>{member.displayName ? member.email : `Člen od ${displayDate(member.joinedAt)}`}</small></span><span className={`system-member-status${member.status === 'active' ? '' : ' system-member-status--revoked'}`}>{member.status === 'active' ? 'Aktívny' : 'Odobratý'}</span><button className="text-button danger-text" type="button" disabled={busy || member.status !== 'active'} onClick={() => void removeMember(family, member)}>Odobrať</button></li>)}</ul> : <p className="empty-note">Rodina zatiaľ nemá členov.</p>}
            </details>
          </li>
        })}</ul> : <p className="empty-note">Zatiaľ nie sú vytvorené žiadne rodiny.</p>}
      </section>
      <section className="card page-card"><div className="section-heading"><h2>Systémoví správcovia</h2><span className="demo-label">{overview.admins.length}</span></div><p className="card-subtitle">Môžu spravovať rodiny a účty. Pridávať možno iba existujúce účty s potvrdeným e-mailom.</p>
        {loading ? <p className="empty-note">Načítavam správcov…</p> : <ul className="system-admin-list">{overview.admins.map((person) => <li key={person.user_id}><span><strong>{person.email}</strong><small>{person.user_id === cloud.user.id ? 'Tvoj účet' : `Pridaný ${displayDate(person.created_at)}`}</small></span><button className="text-button danger-text" type="button" disabled={busy || overview.admins.length <= 1} onClick={() => void removeAdmin(person)}>Odobrať</button></li>)}</ul>}
        <form className="auth-form system-admin-add" onSubmit={(event) => void addAdmin(event)}><label>E-mail existujúceho účtu<input name="email" type="email" autoComplete="email" placeholder="meno@example.com" required /></label><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Ukladám…' : 'Pridať systémového správcu'}</button></form>
        <p className="card-footnote">Vždy musí zostať aspoň jeden systémový správca. Oprávnenie sa dá kedykoľvek zmeniť v tomto zozname.</p>
      </section>
    </div>
  </>
}
