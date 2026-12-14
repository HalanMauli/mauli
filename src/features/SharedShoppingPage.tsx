import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useCloudSession } from '../components/CloudGate'

type FamilyMember = { member_id: string; user_id: string; display_name: string }
type ShoppingList = { id: string; name: string; status: 'active' | 'completed'; created_by: string; created_at: string; total_amount: number | null; completed_at: string | null; completed_by_member_id: string | null }
type ShoppingItem = { id: string; list_id: string; name: string; quantity: string; is_checked: boolean; created_by: string; assigned_member_id: string | null; created_at: string }
type ItemDraft = { name: string; quantity: string; assigned_member_id: string }
function displayDate(value: string) { return new Date(value).toLocaleString('sk-SK', { dateStyle: 'medium', timeStyle: 'short' }) }
function euro(value: number) { return new Intl.NumberFormat('sk-SK', { style: 'currency', currency: 'EUR' }).format(value) }

export default function SharedShoppingPage() {
  const cloud = useCloudSession()
  const [activeLists, setActiveLists] = useState<ShoppingList[]>([])
  const [history, setHistory] = useState<ShoppingList[]>([])
  const [selectedListId, setSelectedListId] = useState('')
  const [items, setItems] = useState<ShoppingItem[]>([])
  const [members, setMembers] = useState<FamilyMember[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editingListId, setEditingListId] = useState('')
  const [listNameDraft, setListNameDraft] = useState('')
  const [editingItemId, setEditingItemId] = useState('')
  const [itemDraft, setItemDraft] = useState<ItemDraft>({ name: '', quantity: '', assigned_member_id: '' })

  const load = useCallback(async (preferredId?: string) => {
    if (!cloud) return
    setLoading(true); setError('')
    const [{ data: rows, error: listsError }, { data: roster, error: rosterError }] = await Promise.all([
      cloud.client.from('shopping_lists').select('id,name,status,created_by,created_at,total_amount,completed_at,completed_by_member_id').eq('family_id', cloud.family.id).order('created_at', { ascending: false }),
      cloud.client.rpc('get_shopping_family_members', { p_family_id: cloud.family.id }),
    ])
    if (listsError || rosterError) { setError('Nákupné zoznamy sa nepodarilo načítať. Skontroluj prístup k nákupom.'); setLoading(false); return }
    const allLists = (rows ?? []) as ShoppingList[]
    const open = allLists.filter((list) => list.status === 'active')
    setActiveLists(open); setHistory(allLists.filter((list) => list.status === 'completed')); setMembers((roster ?? []) as FamilyMember[])
    const current = open.find((list) => list.id === preferredId) ?? open[0]
    setSelectedListId(current?.id ?? '')
    if (!current) { setItems([]); setLoading(false); return }
    const { data: itemRows, error: itemsError } = await cloud.client.from('shopping_list_items')
      .select('id,list_id,name,quantity,is_checked,created_by,assigned_member_id,created_at')
      .eq('family_id', cloud.family.id).in('list_id', open.map((list) => list.id)).order('created_at')
    if (itemsError) setError('Položky zoznamov sa nepodarilo načítať.')
    else setItems((itemRows ?? []) as ShoppingItem[])
    setLoading(false)
  }, [cloud?.family.id, cloud?.user.id])

  useEffect(() => { void load() }, [load])
  const memberById = useMemo(() => new Map(members.map((member) => [member.member_id, member.display_name])), [members])
  const memberByUser = useMemo(() => new Map(members.map((member) => [member.user_id, member.display_name])), [members])
  const currentMemberId = members.find((member) => member.user_id === cloud?.user.id)?.member_id ?? ''
  const selectedList = activeLists.find((list) => list.id === selectedListId) ?? null
  const selectedItems = items.filter((item) => item.list_id === selectedListId)
  const allDone = selectedItems.length > 0 && selectedItems.every((item) => item.is_checked)

  const createList = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!cloud) return
    const form = event.currentTarget
    const name = String(new FormData(form).get('name') ?? '').trim()
    if (!name) return
    setBusy(true); setError(''); setNotice('')
    const { data, error: saveError } = await cloud.client.from('shopping_lists').insert({ family_id: cloud.family.id, name }).select('id').single()
    if (saveError) setError('Zoznam sa nepodarilo vytvoriť. Skontroluj oprávnenie na správu nákupov.')
    else { form.reset(); setNotice(`Zoznam „${name}“ bol vytvorený.`); await load(data.id) }
    setBusy(false)
  }

  const saveListName = async (list: ShoppingList) => {
    if (!cloud) return
    const name = listNameDraft.trim()
    if (!name) { setError('Zadaj názov zoznamu.'); return }
    setBusy(true); setError('')
    const { error: saveError } = await cloud.client.from('shopping_lists').update({ name }).eq('id', list.id).eq('family_id', cloud.family.id)
    if (saveError) setError('Názov zoznamu sa nepodarilo uložiť.')
    else { setEditingListId(''); setNotice('Názov zoznamu bol upravený.'); await load(list.id) }
    setBusy(false)
  }

  const removeList = async (list: ShoppingList) => {
    if (!cloud || !window.confirm(`Vymazať zoznam „${list.name}“ aj s jeho položkami? ${list.status === 'completed' ? 'Zaúčtovaný výdavok zostane vo financiách.' : 'Výdavok zatiaľ nebol vytvorený.'}`)) return
    setBusy(true); setError(''); setNotice('')
    const { error: removeError } = await cloud.client.from('shopping_lists').delete().eq('id', list.id).eq('family_id', cloud.family.id)
    if (removeError) setError('Zoznam sa nepodarilo vymazať. Skontroluj oprávnenie.')
    else { setNotice(`Zoznam „${list.name}“ bol vymazaný.`); if (editingListId === list.id) setEditingListId(''); await load() }
    setBusy(false)
  }

  const addItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!cloud || !selectedList) return
    const form = event.currentTarget; const data = new FormData(form)
    const name = String(data.get('name') ?? '').trim(); const quantity = String(data.get('quantity') ?? '').trim() || '1 ks'
    const assigned = String(data.get('assigned') ?? '') || null
    if (!name) return
    setBusy(true); setError(''); setNotice('')
    const { error: saveError } = await cloud.client.from('shopping_list_items').insert({ family_id: cloud.family.id, list_id: selectedList.id, name, quantity, assigned_member_id: assigned })
    if (saveError) setError(saveError.code === '42501'
      ? 'Databáza odmietla uloženie položky. Skontroluj, či má tvoja rola oprávnenie pridávať položky do nákupného zoznamu.'
      : `Položku sa nepodarilo pridať: ${saveError.message}`)
    else { form.reset(); await load(selectedList.id) }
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

  const beginItemEdit = (item: ShoppingItem) => { setEditingItemId(item.id); setItemDraft({ name: item.name, quantity: item.quantity, assigned_member_id: item.assigned_member_id ?? '' }) }
  const saveItem = async (event: FormEvent<HTMLFormElement>, item: ShoppingItem) => {
    event.preventDefault(); if (!cloud) return
    setBusy(true); setError('')
    const { error: saveError } = await cloud.client.from('shopping_list_items').update({ name: itemDraft.name.trim(), quantity: itemDraft.quantity.trim() || '1 ks', assigned_member_id: itemDraft.assigned_member_id || null }).eq('id', item.id).eq('family_id', cloud.family.id)
    if (saveError) setError('Položku sa nepodarilo upraviť. Skontroluj oprávnenie.')
    else { setEditingItemId(''); setNotice('Položka bola upravená.'); await load(selectedListId) }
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
    event.preventDefault(); if (!cloud || !selectedList) return
    if (!allDone) { setError('Pred dokončením označ všetky kúpené položky.'); return }
    const data = new FormData(event.currentTarget)
    const amount = Number(String(data.get('amount') ?? '').replace(',', '.'))
    const payer = String(data.get('payer') ?? '') || null
    if (!Number.isFinite(amount) || amount <= 0) { setError('Zadaj platnú sumu nákupu.'); return }
    setBusy(true); setError(''); setNotice('')
    const { error: finishError } = await cloud.client.rpc('complete_shopping_purchase', { p_list_id: selectedList.id, p_total_amount: amount, p_paid_by_member_id: payer })
    if (finishError) setError(finishError.message.includes('Expense create permission') ? 'Na zaúčtovanie nákupu potrebuješ oprávnenie pridávať výdavky.' : 'Nákup sa nepodarilo dokončiť.')
    else { setNotice(`Nákup „${selectedList.name}“ bol zaúčtovaný ako výdavok ${euro(amount)}.`); await load() }
    setBusy(false)
  }

  return <>
    <header className="page-title"><div><p className="date-label">SPOLOČNÝ NÁKUP</p><h1>Nákupné zoznamy</h1><p className="welcome-copy">Vytvor viac zoznamov a priebežne ich dopĺňaj. Každý dokončený nákup sa zaúčtuje do výdavkov.</p></div><span className="demo-label">ZDIEĽANÉ</span></header>
    {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="notice-message" role="status">{notice}</p>}
    <form className="card form-card shopping-new-list" onSubmit={(event) => void createList(event)}><h2>Vytvoriť nákupný zoznam</h2><p className="card-subtitle">Môžeš mať viacero aktívnych zoznamov, napríklad „Víkendový nákup“ a „Lekáreň“.</p><div className="shopping-create-row"><label>Názov zoznamu<input name="name" maxLength={80} placeholder="Napríklad Víkendový nákup" required /></label><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Vytváram…' : 'Vytvoriť zoznam'}</button></div></form>
    {loading ? <p className="empty-note">Načítavam nákupné zoznamy…</p> : activeLists.length ? <>
      <section className="shopping-lists-picker" aria-label="Aktívne nákupné zoznamy">{activeLists.map((list) => { const listItems = items.filter((item) => item.list_id === list.id); return <button className={`shopping-list-choice${list.id === selectedListId ? ' shopping-list-choice--active' : ''}`} type="button" key={list.id} aria-pressed={list.id === selectedListId} onClick={() => setSelectedListId(list.id)}><strong>{list.name}</strong><small>{listItems.filter((item) => item.is_checked).length}/{listItems.length} vybavených</small></button> })}</section>
      {selectedList && <>
        {editingListId === selectedList.id ? <form className="card shopping-list-heading" onSubmit={(event) => { event.preventDefault(); void saveListName(selectedList) }}><label>Názov zoznamu<input value={listNameDraft} onChange={(event) => setListNameDraft(event.target.value)} maxLength={80} required /></label><div><button className="primary-button" type="submit" disabled={busy}>Uložiť názov</button><button className="text-button" type="button" onClick={() => setEditingListId('')}>Zrušiť</button></div></form> : <section className="card shopping-list-heading"><div><span className="demo-label">AKTÍVNY ZOZNAM</span><h2>{selectedList.name}</h2><p className="card-subtitle">Vytvoril {memberByUser.get(selectedList.created_by) ?? 'člen domácnosti'} · {selectedItems.filter((item) => item.is_checked).length} z {selectedItems.length} položiek vybavených.</p></div><div className="shopping-list-actions"><button className="text-button" type="button" disabled={busy} onClick={() => { setEditingListId(selectedList.id); setListNameDraft(selectedList.name) }}>Premenovať</button><button className="text-button danger-text" type="button" disabled={busy} onClick={() => void removeList(selectedList)}>Vymazať zoznam</button></div></section>}
        <div className="content-columns">
          <section className="card page-card"><div className="section-heading"><h2>Položky</h2><button className="text-button" type="button" onClick={() => void load(selectedList.id)}>Obnoviť</button></div>
            {selectedItems.length ? <ul className="managed-list">{selectedItems.map((item) => <li className={`managed-row shopping-managed-row${item.is_checked ? ' shopping-managed-row--done' : ''}`} key={item.id}>
              <button className="task-check" type="button" role="checkbox" aria-checked={item.is_checked} aria-label={`${item.is_checked ? 'Označiť ako nekúpené' : 'Označiť ako kúpené'}: ${item.name}`} onClick={() => void toggleItem(item)} disabled={busy}>{item.is_checked && <span aria-hidden="true">✓</span>}</button>
              {editingItemId === item.id ? <form className="shopping-item-edit" onSubmit={(event) => void saveItem(event, item)}><label>Názov<input value={itemDraft.name} onChange={(event) => setItemDraft((current) => ({ ...current, name: event.target.value }))} maxLength={80} required /></label><label>Množstvo<input value={itemDraft.quantity} onChange={(event) => setItemDraft((current) => ({ ...current, quantity: event.target.value }))} maxLength={30} /></label><label>Pre koho?<select value={itemDraft.assigned_member_id} onChange={(event) => setItemDraft((current) => ({ ...current, assigned_member_id: event.target.value }))}><option value="">Celú domácnosť</option>{members.map((member) => <option value={member.member_id} key={member.member_id}>{member.display_name}</option>)}</select></label><div><button className="primary-button" type="submit" disabled={busy}>Uložiť</button><button className="text-button" type="button" onClick={() => setEditingItemId('')}>Zrušiť</button></div></form> : <><div className="managed-copy"><strong>{item.name}</strong><small>{item.quantity} · Pridal {memberByUser.get(item.created_by) ?? 'člen domácnosti'} · Pre {item.assigned_member_id ? memberById.get(item.assigned_member_id) ?? 'člena domácnosti' : 'celú domácnosť'}</small></div><div className="role-list-actions"><button type="button" className="text-button" disabled={busy} onClick={() => beginItemEdit(item)}>Upraviť</button><button type="button" className="text-button danger-text" disabled={busy} onClick={() => void removeItem(item)}>Vymazať</button></div></>}
            </li>)}</ul> : <p className="empty-note">Zoznam je zatiaľ prázdny. Pridaj položky, ktoré treba dokúpiť.</p>}
          </section>
          <div className="shopping-side-stack">
            <form className="card form-card" onSubmit={(event) => void addItem(event)}><h2>Pridať položku</h2><label>Názov<input name="name" maxLength={80} placeholder="Čo treba kúpiť?" required /></label><label>Množstvo<input name="quantity" maxLength={30} placeholder="1 ks" /></label><label>Pre koho?<select name="assigned" defaultValue=""><option value="">Celú domácnosť</option>{members.map((member) => <option value={member.member_id} key={member.member_id}>{member.display_name}</option>)}</select></label><button className="primary-button" type="submit" disabled={busy}>Pridať do zoznamu</button></form>
            <form className="card form-card" onSubmit={(event) => void finishPurchase(event)}><h2>Dokončiť tento nákup</h2><p className="card-subtitle">Zadaj konečnú sumu. Vytvorí sa výdavok s názvom „{selectedList.name}“.</p><label>Zaplatil/a<select name="payer" defaultValue={currentMemberId}>{members.map((member) => <option value={member.member_id} key={member.member_id}>{member.display_name}</option>)}</select></label><label>Celková suma (€)<input name="amount" type="number" min="0.01" step="0.01" placeholder="0,00" required /></label><button className="primary-button" type="submit" disabled={busy || !allDone}>{busy ? 'Zaúčtujem…' : allDone ? 'Dokončiť a zaúčtovať' : 'Najprv vybav všetky položky'}</button></form>
          </div>
        </div>
      </>}
    </> : <p className="empty-note">Zatiaľ nemáš aktívne zoznamy. Vytvor prvý zoznam vyššie.</p>}
    {history.length > 0 && <section className="card page-card shopping-history"><div className="section-heading"><h2>Dokončené nákupy</h2><span className="demo-label">{history.length}</span></div><ul className="managed-list">{history.map((list) => <li className="managed-row" key={list.id}><div className="managed-copy"><strong>{list.name}</strong><small>{list.completed_at ? displayDate(list.completed_at) : ''} · Zaplatil/a {list.completed_by_member_id ? memberById.get(list.completed_by_member_id) ?? 'člen domácnosti' : 'člen domácnosti'}</small></div><strong>{euro(Number(list.total_amount ?? 0))}</strong><button className="text-button danger-text" type="button" disabled={busy} onClick={() => void removeList(list)}>Vymazať</button></li>)}</ul></section>}
  </>
}

