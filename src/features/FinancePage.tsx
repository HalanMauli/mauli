import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useCloudSession } from '../components/CloudGate'

type Member = { member_id: string; user_id: string; display_name: string }
type Expense = { id: string; family_id?: string; title: string; amount: number; currency: string; category: string; spent_on: string; paid_by_member_id: string | null; shopping_list_id?: string | null; created_by: string; created_at?: string; recurring_rule_id?: string; is_recurring?: boolean }
type RecurringExpense = { id: string; family_id: string; title: string; amount: number; currency: string; category: string; starts_on: string; ends_on: string | null; paid_by_member_id: string | null; created_by: string; created_at: string }
type Draft = { title: string; amount: string; category: string; spent_on: string; paid_by_member_id: string }
type RecurringDraft = { title: string; amount: string; category: string; starts_on: string; ends_on: string; paid_by_member_id: string }
const demoExpenseKey = 'mauli.demo.expenses.v1'
function csvEscape(value: string) { return `"${value.replace(/"/g, '""')}"` }
function downloadExpensesCsv(filename: string, rows: string[][]) {
  const content = `\uFEFF${rows.map((row) => row.map(csvEscape).join(';')).join('\r\n')}`
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url)
}
function todayKey() { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
function dayOffsetKey(offset: number) { const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - offset); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
function currentWeekStart() { const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - ((date.getDay() + 6) % 7)); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
function currentMonthStart() { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01` }
function currentYearStart() { return `${new Date().getFullYear()}-01-01` }
function currentMonthEnd() { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()).padStart(2, '0')}` }
function currentYearEnd() { return `${new Date().getFullYear()}-12-31` }
type PeriodFilter = 'day' | 'week' | 'month' | 'year' | 'all'
function periodStart(period: PeriodFilter) { return period === 'day' ? todayKey() : period === 'week' ? currentWeekStart() : period === 'month' ? currentMonthStart() : period === 'year' ? currentYearStart() : '0000-01-01' }
function periodEnd(period: PeriodFilter) { return period === 'day' || period === 'week' ? todayKey() : period === 'month' ? currentMonthEnd() : currentYearEnd() }
function money(value: number) { return new Intl.NumberFormat('sk-SK', { style: 'currency', currency: 'EUR' }).format(value) }
function emptyDraft(paidBy = ''): Draft { return { title: '', amount: '', category: 'Ostatné', spent_on: todayKey(), paid_by_member_id: paidBy } }
function emptyRecurringDraft(paidBy = ''): RecurringDraft { return { title: '', amount: '', category: 'Bývanie', starts_on: currentMonthStart(), ends_on: '', paid_by_member_id: paidBy } }
function readDemoExpenses(): Expense[] { try { return JSON.parse(localStorage.getItem(demoExpenseKey) ?? '[]') as Expense[] } catch { return [] } }
function readDemoRecurringExpenses(): RecurringExpense[] { try { return JSON.parse(localStorage.getItem(`${demoExpenseKey}.recurring`) ?? '[]') as RecurringExpense[] } catch { return [] } }
function monthlyOccurrences(rules: RecurringExpense[]): Expense[] {
  const horizon = new Date(new Date().getFullYear(), 11, 1, 12)
  return rules.flatMap((rule) => {
    const start = new Date(`${rule.starts_on}T12:00:00`)
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1, 12)
    const rows: Expense[] = []
    while (cursor <= horizon) {
      const lastDay = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 12).getDate()
      const occurrence = new Date(cursor.getFullYear(), cursor.getMonth(), Math.min(start.getDate(), lastDay), 12)
      const date = `${occurrence.getFullYear()}-${String(occurrence.getMonth() + 1).padStart(2, '0')}-${String(occurrence.getDate()).padStart(2, '0')}`
      if (date >= rule.starts_on && (!rule.ends_on || date <= rule.ends_on)) rows.push({ id: `recurring:${rule.id}:${date.slice(0, 7)}`, title: rule.title, amount: Number(rule.amount), currency: rule.currency, category: rule.category, spent_on: date, paid_by_member_id: rule.paid_by_member_id, created_by: rule.created_by, recurring_rule_id: rule.id, is_recurring: true })
      cursor.setMonth(cursor.getMonth() + 1)
    }
    return rows
  })
}
function annualOccurrences(rules: RecurringExpense[]): Expense[] {
  const year = new Date().getFullYear()
  return rules.flatMap((rule) => {
    if (rule.starts_on > `${year}-12-31` || (rule.ends_on && rule.ends_on < `${year}-01-01`)) return []
    return Array.from({ length: 12 }, (_, month) => {
      const date = `${year}-${String(month + 1).padStart(2, '0')}-01`
      return { id: `recurring:${rule.id}:${date.slice(0, 7)}`, title: rule.title, amount: Number(rule.amount), currency: rule.currency, category: rule.category, spent_on: date, paid_by_member_id: rule.paid_by_member_id, created_by: rule.created_by, recurring_rule_id: rule.id, is_recurring: true } satisfies Expense
    })
  })
}

export default function FinancePage() {
  const cloud = useCloudSession()
  const [expenses, setExpenses] = useState<Expense[]>(() => cloud ? [] : readDemoExpenses())
  const [recurringRules, setRecurringRules] = useState<RecurringExpense[]>(() => cloud ? [] : readDemoRecurringExpenses())
  const [members, setMembers] = useState<Member[]>([])
  const [draft, setDraft] = useState<Draft>(emptyDraft())
  const [recurringDraft, setRecurringDraft] = useState<RecurringDraft>(emptyRecurringDraft())
  const [editingId, setEditingId] = useState('')
  const [editingRecurringId, setEditingRecurringId] = useState('')
  const [loading, setLoading] = useState(Boolean(cloud))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [filterPeriod, setFilterPeriod] = useState<PeriodFilter>('month')
  const [filterCategory, setFilterCategory] = useState('all')

  const load = useCallback(async () => {
    if (!cloud) { setExpenses(readDemoExpenses()); setRecurringRules(readDemoRecurringExpenses()); setLoading(false); return }
    setLoading(true); setError('')
    const [{ data: rows, error: expenseError }, { data: recurringRows, error: recurringError }, { data: roster, error: rosterError }] = await Promise.all([
      cloud.client.from('expenses').select('id,family_id,title,amount,currency,category,spent_on,paid_by_member_id,shopping_list_id,created_by,created_at').eq('family_id', cloud.family.id).order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
      cloud.client.from('recurring_expenses').select('id,family_id,title,amount,currency,category,starts_on,ends_on,paid_by_member_id,created_by,created_at').eq('family_id', cloud.family.id).order('starts_on', { ascending: false }),
      cloud.client.rpc('get_finance_family_members', { p_family_id: cloud.family.id }),
    ])
    if (expenseError || recurringError || rosterError) setError('Výdavky sa nepodarilo načítať. Over oprávnenie na čítanie financií a migrácie.')
    else { setExpenses((rows ?? []) as Expense[]); setRecurringRules((recurringRows ?? []) as RecurringExpense[]); setMembers((roster ?? []) as Member[]) }
    setLoading(false)
  }, [cloud?.family.id, cloud?.user.id])

  useEffect(() => { void load() }, [load])

  const memberById = useMemo(() => new Map(members.map((member) => [member.member_id, member.display_name])), [members])
  const currentMemberId = members.find((member) => member.user_id === cloud?.user.id)?.member_id ?? ''
  const reportExpenses = useMemo(() => [...expenses.filter((item) => item.spent_on <= todayKey()), ...monthlyOccurrences(recurringRules)], [expenses, recurringRules])
  const categories = useMemo(() => [...new Set(['Potraviny', 'Palivo', 'Bývanie', 'Doprava', 'Zdravie', 'Ostatné', ...reportExpenses.map((item) => item.category.trim()).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'sk')), [reportExpenses])
  const totals = useMemo(() => {
    const definitions = [
      { key: 'day', label: 'Dnes', start: dayOffsetKey(0), end: todayKey() },
      { key: 'week', label: 'Tento týždeň', start: currentWeekStart(), end: todayKey() },
      { key: 'month', label: 'Tento mesiac', start: currentMonthStart(), end: currentMonthEnd() },
      { key: 'year', label: 'Tento rok (12× mesačný plán)', start: currentYearStart(), end: currentYearEnd() },
    ]
    return definitions.map((period) => {
      const rows = period.key === 'year' ? [...expenses.filter((item) => item.spent_on >= period.start && item.spent_on <= todayKey()), ...annualOccurrences(recurringRules)] : reportExpenses
      return { ...period, total: rows.filter((item) => item.spent_on >= period.start && item.spent_on <= period.end).reduce((sum, item) => sum + Number(item.amount), 0) }
    })
  }, [reportExpenses, expenses, recurringRules])
  const periodExpenses = useMemo(() => {
    const rows = filterPeriod === 'year' ? [...expenses.filter((item) => item.spent_on <= todayKey()), ...annualOccurrences(recurringRules)] : reportExpenses
    return rows.filter((item) => item.spent_on >= periodStart(filterPeriod) && item.spent_on <= periodEnd(filterPeriod))
  }, [reportExpenses, expenses, recurringRules, filterPeriod])
  const categoryTotals = useMemo(() => categories.map((category) => ({ category, total: periodExpenses.filter((item) => item.category === category).reduce((sum, item) => sum + Number(item.amount), 0) })).filter((item) => item.total > 0).sort((a, b) => b.total - a.total), [categories, periodExpenses])
  const filteredExpenses = filterCategory === 'all' ? periodExpenses : periodExpenses.filter((item) => item.category === filterCategory)
  const exportExpenses = () => {
    downloadExpensesCsv(`mauli-vydavky-${todayKey()}.csv`, [
      ['Názov', 'Kategória', 'Dátum', 'Suma', 'Mena', 'Zaplatil/a', 'Typ'],
      ...filteredExpenses.map((item) => [item.title, item.category, item.spent_on, Number(item.amount).toFixed(2).replace('.', ','), item.currency || 'EUR', item.paid_by_member_id ? memberById.get(item.paid_by_member_id) ?? 'Člen domácnosti' : 'Neurčené', item.is_recurring ? 'Pravidelný mesačný výdavok' : 'Jednorazový výdavok']),
    ])
    setNotice(`Exportovalo sa ${filteredExpenses.length} výdavkov podľa zvoleného obdobia a kategórie.`); setError('')
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const title = draft.title.trim(); const amount = Number(draft.amount.replace(',', '.'))
    if (!title || !Number.isFinite(amount) || amount <= 0) { setError('Vyplň názov a platnú sumu výdavku.'); return }
    setBusy(true); setError(''); setNotice('')
    if (!cloud) {
      const currentUser = 'demo-user'
      const saved: Expense = { id: editingId || crypto.randomUUID(), title, amount, currency: 'EUR', category: draft.category.trim() || 'Ostatné', spent_on: draft.spent_on, paid_by_member_id: null, created_by: currentUser }
      const next = editingId ? expenses.map((item) => item.id === editingId ? saved : item) : [saved, ...expenses]
      localStorage.setItem(demoExpenseKey, JSON.stringify(next)); setExpenses(next); setNotice(editingId ? 'Výdavok bol upravený.' : 'Výdavok bol pridaný.'); setDraft(emptyDraft()); setEditingId(''); setBusy(false); return
    }
    const values = { title, amount, currency: 'EUR', category: draft.category.trim() || 'Ostatné', spent_on: draft.spent_on, paid_by_member_id: draft.paid_by_member_id || null }
    const result = editingId
      ? await cloud.client.from('expenses').update(values).eq('id', editingId).eq('family_id', cloud.family.id)
      : await cloud.client.from('expenses').insert({ family_id: cloud.family.id, ...values })
    if (result.error) setError(editingId ? 'Výdavok sa nepodarilo upraviť. Skontroluj oprávnenie.' : 'Výdavok sa nepodarilo pridať. Skontroluj oprávnenie.')
    else { setNotice(editingId ? 'Výdavok bol upravený.' : 'Výdavok bol pridaný.'); setDraft(emptyDraft(currentMemberId)); setEditingId(''); await load() }
    setBusy(false)
  }

  const startEdit = (expense: Expense) => {
    setEditingId(expense.id)
    setDraft({ title: expense.title, amount: String(expense.amount), category: expense.category, spent_on: expense.spent_on, paid_by_member_id: expense.paid_by_member_id ?? '' })
    setError(''); setNotice('')
  }

  const remove = async (expense: Expense) => {
    if (!window.confirm(`Naozaj vymazať výdavok „${expense.title}“ vo výške ${money(Number(expense.amount))}?`)) return
    setBusy(true); setError(''); setNotice('')
    if (!cloud) {
      const next = expenses.filter((item) => item.id !== expense.id)
      localStorage.setItem(demoExpenseKey, JSON.stringify(next)); setExpenses(next); setNotice('Výdavok bol vymazaný.'); setBusy(false); return
    }
    const { error: removeError } = await cloud.client.from('expenses').delete().eq('id', expense.id).eq('family_id', cloud.family.id)
    if (removeError) setError('Výdavok sa nepodarilo vymazať. Skontroluj oprávnenie.')
    else { setNotice('Výdavok bol vymazaný.'); if (editingId === expense.id) { setEditingId(''); setDraft(emptyDraft(currentMemberId)) }; await load() }
    setBusy(false)
  }

  const submitRecurring = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const title = recurringDraft.title.trim(); const amount = Number(recurringDraft.amount.replace(',', '.'))
    if (!title || !Number.isFinite(amount) || amount <= 0) { setError('Vyplň názov a platnú sumu pravidelného výdavku.'); return }
    if (recurringDraft.ends_on && recurringDraft.ends_on < recurringDraft.starts_on) { setError('Koniec pravidla nemôže byť pred začiatkom.'); return }
    setBusy(true); setError(''); setNotice('')
    const values = { title, amount, currency: 'EUR', category: recurringDraft.category.trim() || 'Ostatné', starts_on: recurringDraft.starts_on, ends_on: recurringDraft.ends_on || null, paid_by_member_id: recurringDraft.paid_by_member_id || null }
    if (!cloud) {
      const currentUser = 'demo-user'
      const saved: RecurringExpense = { id: editingRecurringId || crypto.randomUUID(), family_id: 'demo-family', ...values, created_by: currentUser, created_at: new Date().toISOString() }
      const next = editingRecurringId ? recurringRules.map((item) => item.id === editingRecurringId ? saved : item) : [saved, ...recurringRules]
      localStorage.setItem(`${demoExpenseKey}.recurring`, JSON.stringify(next)); setRecurringRules(next); setNotice(editingRecurringId ? 'Pravidelný výdavok bol upravený.' : 'Pravidelný výdavok bol pridaný.')
      setRecurringDraft(emptyRecurringDraft()); setEditingRecurringId(''); setBusy(false); return
    }
    const result = editingRecurringId
      ? await cloud.client.from('recurring_expenses').update(values).eq('id', editingRecurringId).eq('family_id', cloud.family.id)
      : await cloud.client.from('recurring_expenses').insert({ family_id: cloud.family.id, ...values })
    if (result.error) setError(editingRecurringId ? 'Pravidelný výdavok sa nepodarilo upraviť.' : 'Pravidelný výdavok sa nepodarilo pridať. Skontroluj oprávnenie na výdavky.')
    else { setNotice(editingRecurringId ? 'Pravidelný výdavok bol upravený.' : 'Pravidelný výdavok bol pridaný.'); setRecurringDraft(emptyRecurringDraft(currentMemberId)); setEditingRecurringId(''); await load() }
    setBusy(false)
  }

  const startRecurringEdit = (rule: RecurringExpense) => {
    setEditingRecurringId(rule.id)
    setRecurringDraft({ title: rule.title, amount: String(rule.amount), category: rule.category, starts_on: rule.starts_on, ends_on: rule.ends_on ?? '', paid_by_member_id: rule.paid_by_member_id ?? '' })
    setError(''); setNotice('')
  }

  const removeRecurring = async (id: string) => {
    const rule = recurringRules.find((item) => item.id === id)
    if (!rule || !window.confirm(`Vymazať pravidlo „${rule.title}“? Odstránia sa aj jeho mesačné záznamy z prehľadov.`)) return
    setBusy(true); setError(''); setNotice('')
    if (!cloud) {
      const next = recurringRules.filter((item) => item.id !== id)
      localStorage.setItem(`${demoExpenseKey}.recurring`, JSON.stringify(next)); setRecurringRules(next); setNotice('Pravidelný výdavok bol vymazaný.')
    } else {
      const { error: deleteError } = await cloud.client.from('recurring_expenses').delete().eq('id', id).eq('family_id', cloud.family.id)
      if (deleteError) setError('Pravidelný výdavok sa nepodarilo vymazať. Skontroluj oprávnenie.')
      else { setNotice('Pravidelný výdavok bol vymazaný.'); await load() }
    }
    if (editingRecurringId === id) { setEditingRecurringId(''); setRecurringDraft(emptyRecurringDraft(currentMemberId)) }
    setBusy(false)
  }

  return <>
    <header className="page-title"><div><p className="date-label">RODINNÉ FINANCIE</p><h1>Výdavky</h1><p className="welcome-copy">Dokončené nákupy sa pridajú automaticky. Môžeš viesť aj jednorazové a pravidelné mesačné výdavky.</p></div><span className="demo-label">{cloud ? 'SÚKROMNÉ' : 'DEMO'}</span></header>
    {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="notice-message" role="status">{notice}</p>}
    <section className="finance-summary-grid" aria-label="Súhrn výdavkov za obdobie">{totals.map((period) => <article className="card finance-summary-card" key={period.key}><span>{period.label}</span><strong>{money(period.total)}</strong></article>)}</section>
    <section className="card finance-category-panel"><div className="section-heading"><h2>Prehľad podľa kategórie</h2><label className="finance-period-filter">Obdobie<select value={filterPeriod} onChange={(event) => setFilterPeriod(event.target.value as PeriodFilter)}><option value="day">Dnes</option><option value="week">Tento týždeň</option><option value="month">Tento mesiac</option><option value="year">Tento rok</option><option value="all">Celé obdobie</option></select></label></div>
      {categoryTotals.length ? <ul className="finance-category-list">{categoryTotals.map((item) => <li key={item.category}><span>{item.category}</span><strong>{money(item.total)}</strong></li>)}</ul> : <p className="empty-note">V tomto období zatiaľ nie sú zaevidované výdavky.</p>}
    </section>
    <div className="content-columns finance-content-columns">
      <section className="card page-card"><div className="section-heading"><h2>Všetky výdavky</h2><div className="role-list-actions"><button className="text-button" type="button" onClick={() => void load()}>Obnoviť</button><button className="text-button" type="button" onClick={exportExpenses} disabled={loading || !filteredExpenses.length}>Exportovať CSV</button></div></div>
        <div className="finance-filters"><label>Obdobie<select value={filterPeriod} onChange={(event) => setFilterPeriod(event.target.value as PeriodFilter)}><option value="day">Dnes</option><option value="week">Tento týždeň</option><option value="month">Tento mesiac</option><option value="year">Tento rok</option><option value="all">Celé obdobie</option></select></label><label>Kategória<select value={filterCategory} onChange={(event) => setFilterCategory(event.target.value)}><option value="all">Všetky kategórie</option>{categories.map((category) => <option value={category} key={category}>{category}</option>)}</select></label></div>
        {loading ? <p className="empty-note">Načítavam výdavky…</p> : filteredExpenses.length ? <ul className="managed-list finance-expense-list">{filteredExpenses.map((item) => <li className="managed-row" key={item.id}><div className="managed-copy"><strong>{item.title}</strong><small>{item.category} · {new Date(`${item.spent_on}T12:00:00`).toLocaleDateString('sk-SK')} · {item.is_recurring ? 'Plánovaný pravidelný mesačný výdavok' : `Zaplatil/a ${item.paid_by_member_id ? memberById.get(item.paid_by_member_id) ?? 'člen domácnosti' : 'člen domácnosti'}`}</small></div><strong>{money(Number(item.amount))}</strong>{!item.is_recurring && <div className="role-list-actions"><button className="text-button" type="button" disabled={busy} onClick={() => startEdit(item)}>Upraviť</button><button className="text-button danger-text" type="button" disabled={busy} onClick={() => void remove(item)}>Vymazať</button></div>}</li>)}</ul> : <p className="empty-note">V zvolenom období a kategórii nie sú žiadne výdavky.</p>}
      </section>
      <form className="card form-card" onSubmit={(event) => void submit(event)}><h2>{editingId ? 'Upraviť výdavok' : 'Pridať výdavok'}</h2><label>Názov<input value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} maxLength={120} placeholder="Napríklad potraviny" required /></label><div className="form-row"><label>Suma (€)<input type="number" min="0.01" step="0.01" value={draft.amount} onChange={(event) => setDraft((current) => ({ ...current, amount: event.target.value }))} required /></label><label>Dátum<input type="date" value={draft.spent_on} onChange={(event) => setDraft((current) => ({ ...current, spent_on: event.target.value }))} required /></label></div><label>Kategória<input list="expense-categories" value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))} maxLength={80} placeholder="Napr. Potraviny alebo nová kategória" /><datalist id="expense-categories">{categories.map((category) => <option value={category} key={category} />)}</datalist><small>Vyber kategóriu alebo zadaj novú. Po uložení sa zobrazí vo filtroch a prehľadoch.</small></label>{cloud && <label>Zaplatil/a<select value={draft.paid_by_member_id || currentMemberId} onChange={(event) => setDraft((current) => ({ ...current, paid_by_member_id: event.target.value }))}><option value="">Neurčené</option>{members.map((member) => <option value={member.member_id} key={member.member_id}>{member.display_name}</option>)}</select></label>}<button className="primary-button" type="submit" disabled={busy}>{busy ? 'Ukladám…' : editingId ? 'Uložiť zmeny' : 'Pridať výdavok'}</button>{editingId && <button className="text-button" type="button" onClick={() => { setEditingId(''); setDraft(emptyDraft(currentMemberId)); setError('') }}>Zrušiť úpravy</button>}</form>
    </div>
    <div className="content-columns recurring-expenses-columns">
      <section className="card page-card"><div className="section-heading"><h2>Pravidelné mesačné výdavky</h2><span className="demo-label">{recurringRules.length}</span></div><p className="card-subtitle">Každé pravidlo sa započíta raz v mesačnom prehľade a dvanásťkrát v ročnom prehľade.</p>
        {recurringRules.length ? <ul className="managed-list">{recurringRules.map((rule) => <li className="managed-row" key={rule.id}><div className="managed-copy"><strong>{rule.title}</strong><small>{rule.category} · {money(Number(rule.amount))} mesačne · od {new Date(`${rule.starts_on}T12:00:00`).toLocaleDateString('sk-SK')}{rule.ends_on ? ` do ${new Date(`${rule.ends_on}T12:00:00`).toLocaleDateString('sk-SK')}` : ''}</small></div><div className="role-list-actions"><button className="text-button" type="button" disabled={busy} onClick={() => startRecurringEdit(rule)}>Upraviť</button><button className="text-button danger-text" type="button" disabled={busy} onClick={() => void removeRecurring(rule.id)}>Vymazať</button></div></li>)}</ul> : <p className="empty-note">Zatiaľ nemáš pravidelné výdavky. Pridaj napríklad hypotéku alebo školné.</p>}
      </section>
      <form className="card form-card" onSubmit={(event) => void submitRecurring(event)}><h2>{editingRecurringId ? 'Upraviť pravidelný výdavok' : 'Pridať pravidelný výdavok'}</h2><p className="card-subtitle">Započíta sa raz za každý aktívny mesiac do mesačných a ročných prehľadov.</p>
        <label>Názov<input value={recurringDraft.title} onChange={(event) => setRecurringDraft((current) => ({ ...current, title: event.target.value }))} maxLength={120} placeholder="Napríklad hypotéka" required /></label>
        <div className="form-row"><label>Suma za mesiac (€)<input type="number" min="0.01" step="0.01" value={recurringDraft.amount} onChange={(event) => setRecurringDraft((current) => ({ ...current, amount: event.target.value }))} required /></label><label>Kategória<input list="recurring-expense-categories" value={recurringDraft.category} onChange={(event) => setRecurringDraft((current) => ({ ...current, category: event.target.value }))} maxLength={80} required /><datalist id="recurring-expense-categories">{categories.map((category) => <option value={category} key={category} />)}</datalist></label></div>
        <div className="form-row"><label>Platí od<input type="date" value={recurringDraft.starts_on} onChange={(event) => setRecurringDraft((current) => ({ ...current, starts_on: event.target.value }))} required /></label><label>Platí do (voliteľné)<input type="date" value={recurringDraft.ends_on} min={recurringDraft.starts_on} onChange={(event) => setRecurringDraft((current) => ({ ...current, ends_on: event.target.value }))} /></label></div>
        {cloud && <label>Zaplatil/a<select value={recurringDraft.paid_by_member_id || currentMemberId} onChange={(event) => setRecurringDraft((current) => ({ ...current, paid_by_member_id: event.target.value }))}><option value="">Neurčené</option>{members.map((member) => <option value={member.member_id} key={member.member_id}>{member.display_name}</option>)}</select></label>}
        <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Ukladám…' : editingRecurringId ? 'Uložiť zmeny' : 'Pridať mesačný výdavok'}</button>{editingRecurringId && <button className="text-button" type="button" onClick={() => { setEditingRecurringId(''); setRecurringDraft(emptyRecurringDraft(currentMemberId)) }}>Zrušiť úpravy</button>}
      </form>
    </div>
  </>
}

export function ExpenseDashboardCard({ onNavigate }: { onNavigate: () => void }) {
  const cloud = useCloudSession()
  const [rows, setRows] = useState<Pick<Expense, 'amount' | 'spent_on' | 'category'>[]>([])
  const [recurring, setRecurring] = useState<RecurringExpense[]>([])
  const [allowed, setAllowed] = useState(true)
  const [loading, setLoading] = useState(true)
  const refresh = useCallback(async () => {
    if (!cloud) { setRows(readDemoExpenses()); setRecurring(readDemoRecurringExpenses()); setAllowed(true); setLoading(false); return }
    if (!cloud.family.id) { setRows([]); setAllowed(false); setLoading(false); return }
    const start = [currentWeekStart(), currentMonthStart()].sort()[0]
    const [expensesResult, recurringResult] = await Promise.all([
      cloud.client.from('expenses').select('amount,spent_on,category').eq('family_id', cloud.family.id).gte('spent_on', start).lte('spent_on', todayKey()),
      cloud.client.from('recurring_expenses').select('id,family_id,title,amount,currency,category,starts_on,ends_on,paid_by_member_id,created_by,created_at').eq('family_id', cloud.family.id),
    ])
    if (expensesResult.error || recurringResult.error) { setAllowed(false); setRows([]); setRecurring([]) }
    else { setAllowed(true); setRows((expensesResult.data ?? []) as Pick<Expense, 'amount' | 'spent_on' | 'category'>[]); setRecurring((recurringResult.data ?? []) as RecurringExpense[]) }
    setLoading(false)
  }, [cloud?.family.id, cloud?.user.id])
  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), 60000)
    return () => window.clearInterval(timer)
  }, [refresh])
  const totals = useMemo(() => {
    const today = todayKey(); const week = currentWeekStart(); const month = currentMonthStart(); const monthEnd = currentMonthEnd()
    const reportRows: Pick<Expense, 'amount' | 'spent_on' | 'category'>[] = [...rows, ...monthlyOccurrences(recurring)]
    return {
      day: reportRows.filter((item) => item.spent_on === today).reduce((sum, item) => sum + Number(item.amount), 0),
      week: reportRows.filter((item) => item.spent_on >= week && item.spent_on <= today).reduce((sum, item) => sum + Number(item.amount), 0),
      month: reportRows.filter((item) => item.spent_on >= month && item.spent_on <= monthEnd).reduce((sum, item) => sum + Number(item.amount), 0),
      categories: [...reportRows.filter((item) => item.spent_on >= month && item.spent_on <= monthEnd).reduce((map, item) => map.set(item.category || 'Ostatné', (map.get(item.category || 'Ostatné') ?? 0) + Number(item.amount)), new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 3),
    }
  }, [rows, recurring])
  if (!allowed) return null
  return <button className="card dashboard-expense-card" type="button" onClick={onNavigate}>
    <div className="section-heading"><h2>Rodinné výdavky</h2><span className="card-icon" aria-hidden="true">€</span></div>
    <p className="card-subtitle">Výdavky dnes, tento týždeň a tento mesiac.</p>
    <div className="dashboard-expense-totals"><span><small>Dnes</small><strong>{loading ? '…' : money(totals.day)}</strong></span><span><small>Tento týždeň</small><strong>{loading ? '…' : money(totals.week)}</strong></span><span><small>Tento mesiac</small><strong>{loading ? '…' : money(totals.month)}</strong></span></div>
    {!loading && totals.categories.length > 0 && <div className="dashboard-expense-categories">{totals.categories.map(([category, amount]) => <span key={category}>{category}<strong>{money(amount)}</strong></span>)}</div>}
    <span className="card-link-hint">Prehľad kategórií a výdavkov <span aria-hidden="true">→</span></span>
  </button>
}

