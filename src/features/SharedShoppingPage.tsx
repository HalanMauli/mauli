import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useCloudSession } from '../components/CloudGate'

type FamilyMember = { member_id: string; user_id: string; display_name: string }
type ShoppingList = { id: string; name: string; status: 'active' | 'completed'; created_by: string; created_at: string; total_amount: number | null; completed_at: string | null; completed_by_member_id: string | null }
type ShoppingItem = { id: string; name: string; quantity: string; is_checked: boolean; created_by: string; assigned_member_id: string | null; created_at: string }

function displayDate(value: string) { return new Date(value).toLocaleString('sk-SK', { dateStyle: 'medium', timeStyle: 'short' }) }
function euro(value: number) { return new Intl.NumberFormat('sk-SK', { style: 'currency', currency: 'EUR' }).format(value) }

export default function SharedShoppingPage() {
  const cloud = useCloudSession()
  const [activeList, setActiveList] = useState<ShoppingList | null>(null)
  const [history, setHistory] = useState<ShoppingList[]>([])
  const [items, setItems] = useState<ShoppingItem[]>([])
  const [members, setMembers] = useState<FamilyMember[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!cloud) return
    setLoading(true); setError('')
    const [{ data: lists, error: listsError }, { data: roster, error: rosterError }] = await Promise.all([
      cloud.client.from('shopping_lists').select('id,name,status,created_by,created_at,total_amount,completed_at,completed_by_member_id').eq('family_id', cloud.family.id).order('created_at', { ascending: false }),
      cloud.client.rpc('get_shopping_family_members', { p_family_id: cloud.family.id }),
    ])
    if (listsError || rosterError) { setError('Nákupný zoznam sa nepodarilo načítať. Skontroluj prístup k nákupom.'); setLoading(false); return }
    const allLists = (lists ?? []) as ShoppingList[]
    const current = allLists.find((list) => list.status === 'active') ?? null
    setActiveList(current)
    setHistory(allLists.filter((list) => list.status === 'completed'))
    setMembers((roster ?? []) as FamilyMember[])
    if (!current) { setItems([]); setLoading(false); return }
    const { data: itemRows, error: itemsError } = await cloud.client.from('shopping_list_items')
      .select('id,name,quantity,is_checked,created_by,assigned_member_id,created_at')
      .eq('family_id', cloud.family.id).eq('list_id', current.id).order('created_at')
    if (itemsError) setError('Položky zoznamu sa nepodarilo načítať.')
    else setItems((itemRows ?? []) as ShoppingItem[])
    setLoading(false)
  }, [cloud?.family.id])

  useEffect(() => { void load() }, [load])

  const memberById = useMemo(() => new Map(members.map((member) => [member.member_id, member.display_name])), [members])
  const memberByUser = useMemo(() => new Map(members.map((member) => [member.user_id, member.display_name])), [members])
  const currentMemberId = members.find((member) => member.user_id === cloud?.user.id)?.member_id ?? ''
  const allDone = items.length > 0 && items.every((item) => item.is_checked)

  const createList = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!cloud) return
    const form = event.currentTarget
    const name = String(new FormData(form).get('name') ?? '').trim() || 'Domáci nákup'
    setBusy(true); setError(''); setNotice('')
    const { error: saveError } = await cloud.client.from('shopping_lists').insert({ family_id: cloud.family.id, name })
    if (saveError) setError(saveError.code === '23505' ? 'Aktívny nákupný zoznam už existuje.' : 'Zoznam sa nepodarilo vytvoriť.')
    else { form.reset(); setNotice('Nový nákupný zoznam je pripravený.'); await load() }
    setBusy(false)
  }

  const addItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!cloud || !activeList) return
    const form = event.currentTarget; const data = new FormData(form)
    const name = String(data.get('name') ?? '').trim(); const quantity = String(data.get('quantity') ?? '').trim() || '1 ks'
    const assigned = String(data.get('assigned') ?? '') || null
    if (!name) return
    setBusy(true); setError(''); setNotice('')
    const { error: saveError } = await cloud.client.from('shopping_list_items').insert({ family_id: cloud.family.id, list_id: activeList.id, name, quantity, assigned_member_id: assigned })
    if (saveError) setError('Položku sa nepodarilo pridať.')
    else { form.reset(); await load() }
    setBusy(false)
  }

  const toggleItem = async (item: ShoppingItem) => {
    if (!cloud) return
    setBusy(true); setError('')
    const { error: saveError } = await cloud.client.from('shopping_list_items').update({ is_checked: !item.is_checked }).eq('id', item.id).eq('family_id', cloud.family.id)
    if (saveError) setError('Stav položky sa nepodarilo uložiť.')
    else setItems((current) => current.map((row) => row.id === item.id ? { ...row, is_checked: !row.is_checked } : row))
    setBusy(false)
  }

  const removeItem = async (item: ShoppingItem) => {
    if (!cloud || !window.confirm(`Odstrániť položku „${item.name}“ zo zoznamu?`)) return
    setBusy(true); setError('')
    const { error: removeError } = await cloud.client.from('shopping_list_items').delete().eq('id', item.id).eq('family_id', cloud.family.id)
    if (removeError) setError('Položku sa nepodarilo odstrániť.')
    else setItems((current) => current.filter((row) => row.id !== item.id))
    setBusy(false)
  }

  const finishPurchase = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!cloud || !activeList) return
    if (!allDone) { setError('Pred dokončením označ všetky kúpené položky.'); return }
    const data = new FormData(event.currentTarget)
    const amount = Number(String(data.get('amount') ?? '').replace(',', '.'))
    const payer = String(data.get('payer') ?? '') || null
    if (!Number.isFinite(amount) || amount <= 0) { setError('Zadaj platnú sumu nákupu.'); return }
    setBusy(true); setError(''); setNotice('')
    const { error: finishError } = await cloud.client.rpc('complete_shopping_purchase', { p_list_id: activeList.id, p_total_amount: amount, p_paid_by_member_id: payer })
    if (finishError) setError(finishError.message.includes('Expense create permission') ? 'Na zaúčtovanie nákupu potrebuješ oprávnenie pridávať výdavky.' : 'Nákup sa nepodarilo dokončiť.')
    else { setNotice(`Nákup „${activeList.name}“ bol zaúčtovaný ako výdavok ${euro(amount)}.`); await load() }
    setBusy(false)
  }

  return <>
    <header className="page-title"><div><p className="date-label">SPOLOČNÝ NÁKUP</p><h1>Nákupný zoznam</h1><p className="welcome-copy">Položky majú autora a adresáta. Po dokončení sa suma automaticky zaúčtuje do výdavkov.</p></div><span className="demo-label">ZDIEĽANÉ</span></header>
    {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="notice-message" role="status">{notice}</p>}
    {loading ? <p className="empty-note">Načítavam nákupný zoznam…</p> : activeList ? <div className="content-columns">
      <section className="card page-card"><div className="section-heading"><h2>{activeList.name}</h2><span className="demo-label">AKTÍVNY ZOZNAM</span></div><p className="card-subtitle">Vytvoril {memberByUser.get(activeList.created_by) ?? 'člen domácnosti'} · {items.filter((item) => item.is_checked).length} z {items.length} položiek vybavených.</p>
        {items.length ? <ul className="managed-list">{items.map((item) => <li className={`managed-row shopping-managed-row${item.is_checked ? ' shopping-managed-row--done' : ''}`} key={item.id}>
          <button className="task-check" type="button" role="checkbox" aria-checked={item.is_checked} aria-label={`${item.is_checked ? 'Označiť ako nekúpené' : 'Označiť ako kúpené'}: ${item.name}`} onClick={() => void toggleItem(item)} disabled={busy}>{item.is_checked && <span aria-hidden="true">✓</span>}</button>
          <div className="managed-copy"><strong>{item.name}</strong><small>{item.quantity} · Pridal {memberByUser.get(item.created_by) ?? 'člen domácnosti'} · Pre {item.assigned_member_id ? memberById.get(item.assigned_member_id) ?? 'člena domácnosti' : 'celú domácnosť'}</small></div>
          <button type="button" className="icon-button remove-button" aria-label={`Odstrániť položku ${item.name}`} disabled={busy} onClick={() => void removeItem(item)}>×</button>
        </li>)}</ul> : <p className="empty-note">Zoznam je zatiaľ prázdny.</p>}
      </section>
      <div className="shopping-side-stack">
        <form className="card form-card" onSubmit={(event) => void addItem(event)}><h2>Pridať položku</h2><label>Názov<input name="name" maxLength={80} placeholder="Čo treba kúpiť?" required /></label><label>Množstvo<input name="quantity" maxLength={30} placeholder="1 ks" /></label><label>Pre koho?<select name="assigned" defaultValue=""><option value="">Celú domácnosť</option>{members.map((member) => <option value={member.member_id} key={member.member_id}>{member.display_name}</option>)}</select></label><button className="primary-button" type="submit" disabled={busy}>Pridať do zoznamu</button></form>
        <form className="card form-card" onSubmit={(event) => void finishPurchase(event)}><h2>Dokončiť nákup</h2><p className="card-subtitle">Zadaj konečnú sumu. Vytvorí sa výdavok s názvom „{activeList.name}“.</p><label>Zaplatil/a<select name="payer" defaultValue={currentMemberId}>{members.map((member) => <option value={member.member_id} key={member.member_id}>{member.display_name}</option>)}</select></label><label>Celková suma (€)<input name="amount" type="number" min="0.01" step="0.01" placeholder="0,00" required /></label><button className="primary-button" type="submit" disabled={busy || !allDone}>{busy ? 'Zaúčtujem…' : allDone ? 'Dokončiť a zaúčtovať' : 'Najprv vybav všetky položky'}</button></form>
      </div>
    </div> : <form className="card form-card shopping-new-list" onSubmit={(event) => void createList(event)}><h2>Nový nákupný zoznam</h2><p className="card-subtitle">Pomenuj zoznam, napríklad „Víkendový nákup“.</p><label>Názov zoznamu<input name="name" maxLength={80} placeholder="Domáci nákup" defaultValue="Domáci nákup" required /></label><button className="primary-button" type="submit" disabled={busy}>Vytvoriť zoznam</button></form>}
    {history.length > 0 && <section className="card page-card shopping-history"><div className="section-heading"><h2>Dokončené nákupy</h2><span className="demo-label">{history.length}</span></div><ul className="managed-list">{history.map((list) => <li className="managed-row" key={list.id}><div className="managed-copy"><strong>{list.name}</strong><small>{list.completed_at ? displayDate(list.completed_at) : ''} · Zaplatil/a {list.completed_by_member_id ? memberById.get(list.completed_by_member_id) ?? 'člen domácnosti' : 'člen domácnosti'}</small></div><strong>{euro(Number(list.total_amount ?? 0))}</strong></li>)}</ul></section>}
  </>
}
