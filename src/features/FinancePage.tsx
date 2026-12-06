import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useCloudSession } from '../components/CloudGate'

type Member = { member_id: string; user_id: string; display_name: string }
type Expense = { id: string; family_id?: string; title: string; amount: number; currency: string; category: string; spent_on: string; paid_by_member_id: string | null; shopping_list_id?: string | null; created_by: string; created_at?: string }
type Draft = { title: string; amount: string; category: string; spent_on: string; paid_by_member_id: string }
const demoExpenseKey = 'mauli.demo.expenses.v1'
function todayKey() { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
function dayOffsetKey(offset: number) { const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - offset); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
function currentWeekStart() { const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - ((date.getDay() + 6) % 7)); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
function currentMonthStart() { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01` }
function currentYearStart() { return `${new Date().getFullYear()}-01-01` }
type PeriodFilter = 'day' | 'week' | 'month' | 'year' | 'all'
function periodStart(period: PeriodFilter) { return period === 'day' ? todayKey() : period === 'week' ? currentWeekStart() : period === 'month' ? currentMonthStart() : period === 'year' ? currentYearStart() : '0000-01-01' }
function money(value: number) { return new Intl.NumberFormat('sk-SK', { style: 'currency', currency: 'EUR' }).format(value) }
function emptyDraft(paidBy = ''): Draft { return { title: '', amount: '', category: 'Ostatné', spent_on: todayKey(), paid_by_member_id: paidBy } }
function readDemoExpenses(): Expense[] { try { return JSON.parse(localStorage.getItem(demoExpenseKey) ?? '[]') as Expense[] } catch { return [] } }

export default function FinancePage() {
  const cloud = useCloudSession()
  const [expenses, setExpenses] = useState<Expense[]>(() => cloud ? [] : readDemoExpenses())
  const [members, setMembers] = useState<Member[]>([])
  const [draft, setDraft] = useState<Draft>(emptyDraft())
  const [editingId, setEditingId] = useState('')
  const [loading, setLoading] = useState(Boolean(cloud))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [filterPeriod, setFilterPeriod] = useState<PeriodFilter>('month')
  const [filterCategory, setFilterCategory] = useState('all')

  const load = useCallback(async () => {
    if (!cloud) { setExpenses(readDemoExpenses()); setLoading(false); return }
    setLoading(true); setError('')
    const [{ data: rows, error: expenseError }, { data: roster, error: rosterError }] = await Promise.all([
      cloud.client.from('expenses').select('id,family_id,title,amount,currency,category,spent_on,paid_by_member_id,shopping_list_id,created_by,created_at').eq('family_id', cloud.family.id).order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
      cloud.client.rpc('get_finance_family_members', { p_family_id: cloud.family.id }),
    ])
    if (expenseError || rosterError) setError('Výdavky sa nepodarilo načítať. Over oprávnenie na čítanie financií a migrácie.')
    else { setExpenses((rows ?? []) as Expense[]); setMembers((roster ?? []) as Member[]) }
    setLoading(false)
  }, [cloud?.family.id, cloud?.user.id])

  useEffect(() => { void load() }, [load])

  const memberById = useMemo(() => new Map(members.map((member) => [member.member_id, member.display_name])), [members])
  const currentMemberId = members.find((member) => member.user_id === cloud?.user.id)?.member_id ?? ''
  const categories = useMemo(() => [...new Set(['Potraviny', 'Palivo', 'Bývanie', 'Doprava', 'Zdravie', 'Ostatné', ...expenses.map((item) => item.category.trim()).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'sk')), [expenses])
  const totals = useMemo(() => {
    const definitions = [
      { key: 'day', label: 'Dnes', start: dayOffsetKey(0) },
      { key: 'week', label: 'Tento týždeň', start: currentWeekStart() },
      { key: 'month', label: 'Tento mesiac', start: currentMonthStart() },
      { key: 'year', label: 'Tento rok', start: currentYearStart() },
    ]
    return definitions.map((period) => ({ ...period, total: expenses.filter((item) => item.spent_on >= period.start && item.spent_on <= todayKey()).reduce((sum, item) => sum + Number(item.amount), 0) }))
  }, [expenses])
  const periodExpenses = useMemo(() => expenses.filter((item) => item.spent_on >= periodStart(filterPeriod) && item.spent_on <= todayKey()), [expenses, filterPeriod])
  const categoryTotals = useMemo(() => categories.map((category) => ({ category, total: periodExpenses.filter((item) => item.category === category).reduce((sum, item) => sum + Number(item.amount), 0) })).filter((item) => item.total > 0).sort((a, b) => b.total - a.total), [categories, periodExpenses])
  const filteredExpenses = filterCategory === 'all' ? periodExpenses : periodExpenses.filter((item) => item.category === filterCategory)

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

  return <>
    <header className="page-title"><div><p className="date-label">RODINNÉ FINANCIE</p><h1>Výdavky</h1><p className="welcome-copy">Dokončené nákupy sa pridajú automaticky. Ostatné výdavky môžeš pridať ručne.</p></div><span className="demo-label">{cloud ? 'SÚKROMNÉ' : 'DEMO'}</span></header>
    {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="notice-message" role="status">{notice}</p>}
    <section className="finance-summary-grid" aria-label="Súhrn výdavkov za obdobie">{totals.map((period) => <article className="card finance-summary-card" key={period.key}><span>{period.label}</span><strong>{money(period.total)}</strong></article>)}</section>
    <section className="card finance-category-panel"><div className="section-heading"><h2>Prehľad podľa kategórie</h2><label className="finance-period-filter">Obdobie<select value={filterPeriod} onChange={(event) => setFilterPeriod(event.target.value as PeriodFilter)}><option value="day">Dnes</option><option value="week">Tento týždeň</option><option value="month">Tento mesiac</option><option value="year">Tento rok</option><option value="all">Celé obdobie</option></select></label></div>
      {categoryTotals.length ? <ul className="finance-category-list">{categoryTotals.map((item) => <li key={item.category}><span>{item.category}</span><strong>{money(item.total)}</strong></li>)}</ul> : <p className="empty-note">V tomto období zatiaľ nie sú zaevidované výdavky.</p>}
    </section>
    <div className="content-columns finance-content-columns">
      <section className="card page-card"><div className="section-heading"><h2>Všetky výdavky</h2><button className="text-button" type="button" onClick={() => void load()}>Obnoviť</button></div>
        <div className="finance-filters"><label>Obdobie<select value={filterPeriod} onChange={(event) => setFilterPeriod(event.target.value as PeriodFilter)}><option value="day">Dnes</option><option value="week">Tento týždeň</option><option value="month">Tento mesiac</option><option value="year">Tento rok</option><option value="all">Celé obdobie</option></select></label><label>Kategória<select value={filterCategory} onChange={(event) => setFilterCategory(event.target.value)}><option value="all">Všetky kategórie</option>{categories.map((category) => <option value={category} key={category}>{category}</option>)}</select></label></div>
        {loading ? <p className="empty-note">Načítavam výdavky…</p> : filteredExpenses.length ? <ul className="managed-list finance-expense-list">{filteredExpenses.map((item) => <li className="managed-row" key={item.id}><div className="managed-copy"><strong>{item.title}</strong><small>{item.category} · {new Date(`${item.spent_on}T12:00:00`).toLocaleDateString('sk-SK')} · Zaplatil/a {item.paid_by_member_id ? memberById.get(item.paid_by_member_id) ?? 'člen domácnosti' : 'člen domácnosti'}</small></div><strong>{money(Number(item.amount))}</strong><div className="role-list-actions"><button className="text-button" type="button" disabled={busy} onClick={() => startEdit(item)}>Upraviť</button><button className="text-button danger-text" type="button" disabled={busy} onClick={() => void remove(item)}>Vymazať</button></div></li>)}</ul> : <p className="empty-note">V zvolenom období a kategórii nie sú žiadne výdavky.</p>}
      </section>
      <form className="card form-card" onSubmit={(event) => void submit(event)}><h2>{editingId ? 'Upraviť výdavok' : 'Pridať výdavok'}</h2><label>Názov<input value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} maxLength={120} placeholder="Napríklad potraviny" required /></label><div className="form-row"><label>Suma (€)<input type="number" min="0.01" step="0.01" value={draft.amount} onChange={(event) => setDraft((current) => ({ ...current, amount: event.target.value }))} required /></label><label>Dátum<input type="date" value={draft.spent_on} onChange={(event) => setDraft((current) => ({ ...current, spent_on: event.target.value }))} required /></label></div><label>Kategória<input list="expense-categories" value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))} maxLength={80} placeholder="Napr. Potraviny alebo nová kategória" /><datalist id="expense-categories">{categories.map((category) => <option value={category} key={category} />)}</datalist><small>Vyber kategóriu alebo zadaj novú. Po uložení sa zobrazí vo filtroch a prehľadoch.</small></label>{cloud && <label>Zaplatil/a<select value={draft.paid_by_member_id || currentMemberId} onChange={(event) => setDraft((current) => ({ ...current, paid_by_member_id: event.target.value }))}><option value="">Neurčené</option>{members.map((member) => <option value={member.member_id} key={member.member_id}>{member.display_name}</option>)}</select></label>}<button className="primary-button" type="submit" disabled={busy}>{busy ? 'Ukladám…' : editingId ? 'Uložiť zmeny' : 'Pridať výdavok'}</button>{editingId && <button className="text-button" type="button" onClick={() => { setEditingId(''); setDraft(emptyDraft(currentMemberId)); setError('') }}>Zrušiť úpravy</button>}</form>
    </div>
  </>
}

export function ExpenseDashboardCard({ onNavigate }: { onNavigate: () => void }) {
  const cloud = useCloudSession()
  const [rows, setRows] = useState<Pick<Expense, 'amount' | 'spent_on' | 'category'>[]>([])
  const [allowed, setAllowed] = useState(true)
  const [loading, setLoading] = useState(true)
  const refresh = useCallback(async () => {
    if (!cloud) { setRows(readDemoExpenses()); setAllowed(true); setLoading(false); return }
    if (!cloud.family.id) { setRows([]); setAllowed(false); setLoading(false); return }
    const start = [currentWeekStart(), currentMonthStart()].sort()[0]
    const { data, error: loadError } = await cloud.client.from('expenses').select('amount,spent_on,category').eq('family_id', cloud.family.id).gte('spent_on', start).lte('spent_on', todayKey())
    if (loadError) { setAllowed(false); setRows([]) }
    else { setAllowed(true); setRows((data ?? []) as Pick<Expense, 'amount' | 'spent_on' | 'category'>[]) }
    setLoading(false)
  }, [cloud?.family.id, cloud?.user.id])
  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), 60000)
    return () => window.clearInterval(timer)
  }, [refresh])
  const totals = useMemo(() => {
    const today = todayKey(); const week = currentWeekStart(); const month = currentMonthStart()
    return {
      day: rows.filter((item) => item.spent_on === today).reduce((sum, item) => sum + Number(item.amount), 0),
      week: rows.filter((item) => item.spent_on >= week && item.spent_on <= today).reduce((sum, item) => sum + Number(item.amount), 0),
      month: rows.filter((item) => item.spent_on >= month && item.spent_on <= today).reduce((sum, item) => sum + Number(item.amount), 0),
      categories: [...rows.filter((item) => item.spent_on >= month && item.spent_on <= today).reduce((map, item) => map.set(item.category || 'Ostatné', (map.get(item.category || 'Ostatné') ?? 0) + Number(item.amount)), new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 3),
    }
  }, [rows])
  if (!allowed) return null
  return <button className="card dashboard-expense-card" type="button" onClick={onNavigate}>
    <div className="section-heading"><h2>Rodinné výdavky</h2><span className="card-icon" aria-hidden="true">€</span></div>
    <p className="card-subtitle">Výdavky dnes, tento týždeň a tento mesiac.</p>
    <div className="dashboard-expense-totals"><span><small>Dnes</small><strong>{loading ? '…' : money(totals.day)}</strong></span><span><small>Tento týždeň</small><strong>{loading ? '…' : money(totals.week)}</strong></span><span><small>Tento mesiac</small><strong>{loading ? '…' : money(totals.month)}</strong></span></div>
    {!loading && totals.categories.length > 0 && <div className="dashboard-expense-categories">{totals.categories.map(([category, amount]) => <span key={category}>{category}<strong>{money(amount)}</strong></span>)}</div>}
    <span className="card-link-hint">Prehľad kategórií a výdavkov <span aria-hidden="true">→</span></span>
  </button>
}
