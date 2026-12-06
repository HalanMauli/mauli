import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useCloudSession } from '../components/CloudGate'

const modules = [
  ['dashboard', 'Prehľad'], ['finance_expenses', 'Výdavky'], ['finance_income', 'Príjmy'], ['savings', 'Sporenie'], ['properties', 'Dom a pôdorysy'], ['consumption', 'Spotreba'], ['inventory', 'Zásoby'], ['shopping', 'Nákupy'], ['calendar', 'Kalendár'], ['tasks', 'Úlohy'], ['equipment', 'Zariadenia'], ['vehicles', 'Vozidlá'], ['garden', 'Záhrada'], ['recipes', 'Recepty'], ['documents', 'Dokumenty'], ['family_settings', 'Nastavenia rodiny'], ['family_members', 'Členovia'], ['permission_groups', 'Správa rolí'],
] as const
const operations = [['read', 'Čítať'], ['create', 'Pridávať'], ['update', 'Upravovať'], ['delete', 'Vymazať'] ] as const
type Rule = { group_id: string; module_key: string; operation: string }
type Group = { id: string; name: string; is_system: boolean }
type Member = { id: string; email: string; status: string; joinedAt: string; roles: string[] }
type State = { groups: Group[]; members: Member[]; rules: Rule[] }

export default function FamilyManagementPage() {
  const cloud = useCloudSession()
  const [state, setState] = useState<State>({ groups: [], members: [], rules: [] })
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [roleName, setRoleName] = useState('')
  const [roleRules, setRoleRules] = useState<Record<string, boolean>>({})
  const [editingRoleId, setEditingRoleId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [inviteUrl, setInviteUrl] = useState('')
  const [appInviteUrl, setAppInviteUrl] = useState('')

  const invoke = async (action: string, extra: Record<string, unknown> = {}) => {
    if (!cloud) throw new Error('Správa členov vyžaduje prihlásený Supabase účet.')
    const { data, error: fnError } = await cloud.client.functions.invoke('manage-family', { body: { action, familyId: cloud.family.id, ...extra } })
    if (fnError) throw fnError
    if (data?.error) throw new Error(data.error)
    return data
  }
  const load = async () => {
    setError('')
    try { setState(await invoke('list')) }
    catch (err) { setError(err instanceof Error ? err.message : 'Údaje o rodine sa nepodarilo načítať. Nasadzovanie funkcie mohlo zlyhať.') }
  }
  useEffect(() => { void load() }, [cloud?.family.id])
  const roles = useMemo(() => state.groups.filter((group) => !group.is_system), [state.groups])

  const invite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form)
    setBusy(true); setError(''); setNotice(''); setInviteUrl('')
    try {
      const result = await invoke('invite', { email: String(data.get('email') ?? ''), groupId: String(data.get('groupId') ?? '') })
      setInviteUrl(result.actionLink); setNotice(`Pozvánka pre ${result.email} je pripravená. Skopíruj odkaz a pošli ho členovi.`); form.reset(); await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Pozvánku sa nepodarilo vytvoriť.') }
    finally { setBusy(false) }
  }
  const inviteToApp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form)
    setBusy(true); setError(''); setNotice(''); setAppInviteUrl('')
    try {
      const result = await invoke('invite-app', { email: String(data.get('email') ?? '') })
      setAppInviteUrl(result.actionLink); setNotice(`Pozvánka do aplikácie pre ${result.email} je pripravená. Nepridá ho do tejto rodiny.`); form.reset()
    } catch (err) { setError(err instanceof Error ? err.message : 'Pozvánku do aplikácie sa nepodarilo vytvoriť.') }
    finally { setBusy(false) }
  }
  const saveRole = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const rules = Object.entries(roleRules).filter(([, enabled]) => enabled).map(([key]) => { const [module_key, operation] = key.split(':'); return { module_key, operation } })
    setBusy(true); setError(''); setNotice('')
    try { await invoke(editingRoleId ? 'edit-role' : 'create-role', { ...(editingRoleId ? { groupId: editingRoleId } : {}), name: roleName, permissions: rules }); setRoleName(''); setRoleRules({}); setEditingRoleId(''); setNotice(editingRoleId ? 'Rola bola upravená.' : 'Rola bola vytvorená.'); await load() }
    catch (err) { setError(err instanceof Error ? err.message : 'Rolu sa nepodarilo uložiť.') }
    finally { setBusy(false) }
  }
  const editRole = (group: Group) => { setEditingRoleId(group.id); setRoleName(group.name); setRoleRules(Object.fromEntries(state.rules.filter((rule) => rule.group_id === group.id).map((rule) => [`${rule.module_key}:${rule.operation}`, true]))); setError(''); setNotice('') }
  const copyRole = (group: Group) => { setEditingRoleId(''); setRoleName(`${group.name} – kópia`); setRoleRules(Object.fromEntries(state.rules.filter((rule) => rule.group_id === group.id).map((rule) => [`${rule.module_key}:${rule.operation}`, true]))); setError(''); setNotice('Kópia bude vytvorená ako nová, samostatne upraviteľná rola.') }
  const deleteRole = async (group: Group) => {
    if (group.is_system || !window.confirm(`Naozaj vymazať rolu „${group.name}“?`)) return
    setBusy(true); setError(''); setNotice('')
    try { await invoke('delete-role', { groupId: group.id }); setNotice(`Rola „${group.name}“ bola vymazaná.`); await load() }
    catch (err) { setError(err instanceof Error ? err.message : 'Rolu sa nepodarilo vymazať.') }
    finally { setBusy(false) }
  }
  const changeRole = async (memberId: string, groupId: string) => {
    if (!groupId) return
    setBusy(true); setError('')
    try { await invoke('set-role', { memberId, groupId }); setNotice('Rola člena bola zmenená.'); await load() }
    catch (err) { setError(err instanceof Error ? err.message : 'Rolu sa nepodarilo zmeniť.') }
    finally { setBusy(false) }
  }
  const revoke = async (member: Member) => {
    if (!window.confirm(`Odobrať prístup účtu ${member.email}?`)) return
    setBusy(true); setError('')
    try { await invoke('revoke', { memberId: member.id }); setNotice('Prístup člena bol odobratý.'); await load() }
    catch (err) { setError(err instanceof Error ? err.message : 'Prístup sa nepodarilo odobrať.') }
    finally { setBusy(false) }
  }
  const copyLink = async () => { try { await navigator.clipboard.writeText(inviteUrl); setNotice('Pozývací odkaz je skopírovaný.') } catch { setError('Prehliadač nedovolil kopírovanie. Označ a skopíruj odkaz ručne.') } }
  const copyAppLink = async () => { try { await navigator.clipboard.writeText(appInviteUrl); setNotice('Odkaz do aplikácie je skopírovaný.') } catch { setError('Prehliadač nedovolil kopírovanie. Označ a skopíruj odkaz ručne.') } }

  return <>
    <header className="page-title"><div><p className="date-label">RODINNÝ PRIESTOR</p><h1>Členovia a roly</h1><p className="welcome-copy">Pozývaj členov, priraďuj im roly a nastav ich prístup k častiam domácnosti.</p></div><span className="demo-label">{cloud ? 'CHRÁNENÉ' : 'PRIHLÁSENIE POTREBNÉ'}</span></header>
    {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="notice-message" role="status">{notice}</p>}
    {!cloud && <p className="card">Správa členov funguje po prihlásení do rodinného priestoru.</p>}
    <div className="family-admin-grid">
      <section className="card page-card"><div className="section-heading"><h2>Členovia domácnosti</h2><button className="text-button" type="button" onClick={() => void load()}>Obnoviť</button></div>
        {state.members.length ? <ul className="managed-list">{state.members.map((member) => { const current = state.groups.find((group) => member.roles.includes(group.id)); const roleId = selected[member.id] ?? (current?.is_system ? '' : current?.id ?? '')
          return <li className="family-member-row" key={member.id}><div className="member-info"><strong>{member.email}</strong><small>{member.status === 'active' ? 'Aktívny člen' : 'Pozvánka / zrušený účet'}</small></div>{current?.is_system ? <span className="role-badge">Správca · plný prístup</span> : <select aria-label={`Rola pre ${member.email}`} value={roleId} onChange={(event) => { setSelected((s) => ({ ...s, [member.id]: event.target.value })); void changeRole(member.id, event.target.value) }} disabled={busy}><option value="">Bez roly</option>{roles.map((role) => <option value={role.id} key={role.id}>{role.name}</option>)}</select>}<button type="button" className="text-button danger-text" onClick={() => void revoke(member)} disabled={busy || current?.is_system || member.email === cloud?.user.email}>Odobrať</button></li>
        })}</ul> : <p className="empty-note">{cloud ? 'Načítavam členov…' : 'Prihlás sa do rodinného priestoru.'}</p>}
      </section>
      <section className="card form-card"><h2>Pozvať člena</h2><p className="card-subtitle">Vytvoríme jednorazový odkaz. Pošli ho členovi, ktorého pozývaš.</p><form className="auth-form" onSubmit={invite}><label>E-mail člena<input name="email" type="email" autoComplete="email" required /></label><label>Rola<select name="groupId" required defaultValue=""><option value="" disabled>Vyber rolu</option>{roles.map((role) => <option value={role.id} key={role.id}>{role.name}</option>)}</select></label><button className="primary-button" disabled={busy || !cloud}>{busy ? 'Pripravujem…' : 'Vytvoriť pozvánku'}</button></form>{inviteUrl && <div className="invite-link"><label>Bezpečný pozývací odkaz<input readOnly value={inviteUrl} onFocus={(event) => event.currentTarget.select()} /></label><button className="secondary-button" type="button" onClick={() => void copyLink()}>Skopírovať odkaz</button><small>Odkaz obsahuje jednorazový token. Zdieľaj ho iba s pozývanou osobou.</small></div>}</section>
      <section className="card form-card"><h2>Pozvať iba do aplikácie</h2><p className="card-subtitle">Účet nebude pridaný do tejto ani inej rodiny. Pozvaný si môže po prihlásení požiadať o vlastnú domácnosť.</p><form className="auth-form" onSubmit={inviteToApp}><label>E-mail používateľa<input name="email" type="email" autoComplete="email" required /></label><button className="primary-button" disabled={busy || !cloud}>{busy ? 'Pripravujem…' : 'Vytvoriť pozvánku do aplikácie'}</button></form>{appInviteUrl && <div className="invite-link"><label>Bezpečný odkaz do aplikácie<input readOnly value={appInviteUrl} onFocus={(event) => event.currentTarget.select()} /></label><button className="secondary-button" type="button" onClick={() => void copyAppLink()}>Skopírovať odkaz</button><small>Pozvánka neposkytuje prístup k údajom žiadnej rodiny.</small></div>}</section>
      <section className="card page-card role-editor"><h2>{editingRoleId ? 'Upraviť rolu' : 'Vytvoriť rolu'}</h2><p className="card-subtitle">Predvolené roly môžeš upraviť alebo skopírovať a vytvoriť z nich vlastnú.</p><form onSubmit={saveRole}><label>Názov roly<input value={roleName} onChange={(event) => setRoleName(event.target.value)} placeholder="Napríklad Deti alebo Správca domu" maxLength={80} required /></label><div className="permission-table"><div className="permission-row permission-row--head"><strong>Oblasť</strong>{operations.map(([, label]) => <small key={label}>{label}</small>)}</div>{modules.map(([key, title]) => <div className="permission-row" key={key}><span>{title}</span>{operations.map(([operation, label]) => <label key={operation} aria-label={`${title}: ${label}`}><input type="checkbox" checked={Boolean(roleRules[`${key}:${operation}`])} onChange={(event) => setRoleRules((s) => ({ ...s, [`${key}:${operation}`]: event.target.checked }))} /></label>)}</div>)}</div><div className="role-form-actions"><button className="primary-button" disabled={busy || !cloud}>{busy ? 'Ukladám…' : editingRoleId ? 'Uložiť úpravy' : 'Vytvoriť rolu'}</button>{editingRoleId && <button className="text-button" type="button" onClick={() => { setEditingRoleId(''); setRoleName(''); setRoleRules({}) }}>Zrušiť úpravy</button>}</div></form></section>
      <section className="card page-card"><h2>Dostupné roly</h2>{state.groups.length ? <ul className="role-list">{state.groups.map((group) => <li key={group.id}><div className="role-list-info"><strong>{group.is_system ? 'Správca · vlastník účtu' : group.name}</strong>{group.is_system && <span className="role-badge">Chránený systémový účet</span>}<small>{state.rules.filter((rule) => rule.group_id === group.id).length} oprávnení</small></div><div className="role-list-actions">{!group.is_system && <button type="button" className="text-button" onClick={() => editRole(group)} disabled={busy}>Upraviť</button>}<button type="button" className="text-button" onClick={() => copyRole(group)} disabled={busy}>Kopírovať</button>{!group.is_system && <button type="button" className="text-button danger-text" onClick={() => void deleteRole(group)} disabled={busy}>Vymazať</button>}</div></li>)}</ul> : <p className="empty-note">Roly sa zobrazia po načítaní.</p>}</section>
    </div>
  </>
}

