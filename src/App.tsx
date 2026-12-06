import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useCloudSession } from './components/CloudGate'
import ConsumptionPage from './features/ConsumptionPage'
import PrivateMapPage from './features/MapPage'
import TaskPlanner from './features/TaskPlanner'
import FamilyManagementPage from './features/FamilyManagementPage'
import FamilyBoard, { DashboardCountdown } from './features/FamilyBoard'
import FamilyApprovalInbox from './features/FamilyApprovalInbox'
import NotificationInbox from './features/NotificationInbox'
import FamilyEventInvitations from './features/FamilyEventInvitations'
import SystemAdminPage from './features/SystemAdminPage'
import FinancePage, { ExpenseDashboardCard } from './features/FinancePage'
import SharedShoppingPage from './features/SharedShoppingPage'

type IconName = 'home' | 'map' | 'calendar' | 'bag' | 'more' | 'bell' | 'check' | 'arrow'
type Route = 'home' | 'map' | 'calendar' | 'shopping' | 'more' | 'family' | 'board' | 'water' | 'gas' | 'electricity' | 'savings' | 'finance' | 'system-admin'
type MenuName = 'family' | 'profile-sidebar' | 'profile-top' | 'notifications' | null

function Icon({ name }: { name: IconName }) {
  const common = {
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8,
    strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const,
  }
  switch (name) {
    case 'home': return <svg {...common}><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></svg>
    case 'map': return <svg {...common}><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z" /><path d="M9 3v15M15 6v15" /></svg>
    case 'calendar': return <svg {...common}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>
    case 'bag': return <svg {...common}><path d="M5 8h14l1 13H4L5 8Z" /><path d="M9 9V6a3 3 0 0 1 6 0v3" /></svg>
    case 'more': return <svg {...common}><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></svg>
    case 'bell': return <svg {...common}><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
    case 'check': return <svg {...common}><path d="m5 12 4 4L19 6" /></svg>
    case 'arrow': return <svg {...common}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
  }
}

const navigation: { route: Route; label: string; icon: IconName }[] = [
  { route: 'home', label: 'Domov', icon: 'home' },
  { route: 'map', label: 'Mapa', icon: 'map' },
  { route: 'calendar', label: 'Kalendár', icon: 'calendar' },
  { route: 'shopping', label: 'Nákupy', icon: 'bag' },
  { route: 'more', label: 'Viac', icon: 'more' },
]

const initialTasks = [
  { id: 'water-meter', title: 'Skontrolovať vodomer', time: 'Dnes', done: false },
  { id: 'parcel', title: 'Vyzdvihnúť balík', time: 'Do 17:00', done: false },
  { id: 'herbs', title: 'Zaliať bylinky', time: 'Dnes', done: true },
]

type ShoppingItem = { id: string; name: string; quantity: string }
const initialShoppingItems: ShoppingItem[] = [
  { id: 'milk', name: 'Mlieko', quantity: '1 l' },
  { id: 'apples', name: 'Jablká', quantity: '4 ks' },
  { id: 'bread', name: 'Chlieb', quantity: '1 ks' },
]

type DemoEvent = { id: string; title: string; date: string; time: string; note: string }
function demoDateOffset(offset: number) { const date = new Date(); date.setDate(date.getDate() + offset); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
const initialEvents: DemoEvent[] = [
  { id: 'grandparents', title: 'Návšteva u starých rodičov', date: demoDateOffset(1), time: '15:30', note: 'Ukážková rodinná udalosť' },
  { id: 'breakfast', title: 'Spoločné raňajky', date: demoDateOffset(2), time: '09:00', note: 'Ukážková rodinná udalosť' },
]

const storageKey = 'mauli.dashboard-demo.v1'
type DemoState = {
  tasks: Record<string, boolean>
  shoppingItems: Record<string, boolean>
  customShoppingItems: ShoppingItem[]
  removedShoppingItemIds: string[]
  events: DemoEvent[]
}

const initialDemoState: DemoState = {
  tasks: Object.fromEntries(initialTasks.map((task) => [task.id, task.done])),
  shoppingItems: Object.fromEntries(initialShoppingItems.map((item) => [item.id, false])),
  customShoppingItems: [],
  removedShoppingItemIds: [],
  events: initialEvents,
}

const routeNames: Record<Route, string> = {
  home: 'Domov', map: 'Mapa', calendar: 'Kalendár', shopping: 'Nákupy', more: 'Viac',
  family: 'Členovia a role', board: 'Nástenka', water: 'Spotreba vody', gas: 'Spotreba plynu', electricity: 'Spotreba elektriny', savings: 'Sporenie', finance: 'Financie', 'system-admin': 'Správa Mauli',
}

function routeFromHash(hash: string): Route {
  const candidate = hash.replace(/^#\/?/, '').split('/')[0] as Route
  return candidate in routeNames ? candidate : 'home'
}

function readDemoState(): DemoState {
  try {
    const saved = localStorage.getItem(storageKey)
    if (!saved) return initialDemoState
    const parsed = JSON.parse(saved) as Partial<DemoState>
    return {
      tasks: { ...initialDemoState.tasks, ...(parsed.tasks ?? {}) },
      shoppingItems: { ...initialDemoState.shoppingItems, ...(parsed.shoppingItems ?? {}) },
      customShoppingItems: Array.isArray(parsed.customShoppingItems) ? parsed.customShoppingItems : [],
      removedShoppingItemIds: Array.isArray(parsed.removedShoppingItemIds) ? parsed.removedShoppingItemIds : [],
      events: Array.isArray(parsed.events) ? parsed.events : initialEvents,
    }
  } catch {
    return initialDemoState
  }
}

function Navigation({ active, mobile, onNavigate }: { active: Route; mobile?: boolean; onNavigate: (route: Route) => void }) {
  return (
    <nav className={mobile ? 'mobile-nav' : 'side-nav'} aria-label="Hlavná navigácia">
      {navigation.map((item) => {
        const selected = active === item.route || (['water', 'gas', 'electricity', 'savings', 'finance', 'family'].includes(active) && item.route === 'more')
        return (
          <button className={`nav-item${selected ? ' nav-item--active' : ''}`} key={item.route} type="button"
            aria-current={selected ? 'page' : undefined} onClick={() => onNavigate(item.route)}>
            <Icon name={item.icon} /><span>{item.label}</span>
            {selected && <span className="nav-item__marker" aria-hidden="true" />}
          </button>
        )
      })}
    </nav>
  )
}

function SectionHeading({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      {action && onAction && <button className="section-heading__action" type="button" onClick={onAction}>{action}<Icon name="arrow" /></button>}
    </div>
  )
}

function PageTitle({ eyebrow, title, copy, action }: { eyebrow: string; title: string; copy: string; action?: ReactNode }) {
  return (
    <section className="page-title">
      <div><p className="date-label">{eyebrow}</p><h1>{title}</h1><p className="welcome-copy">{copy}</p></div>
      {action}
    </section>
  )
}

function HomePage({ state, onTaskToggle, onShoppingToggle, onNavigate, shared }: {
  state: DemoState; onTaskToggle: (id: string) => void; onShoppingToggle: (id: string) => void; onNavigate: (route: Route) => void; shared: boolean
}) {
  const items = [...initialShoppingItems, ...state.customShoppingItems].filter((item) => !state.removedShoppingItemIds.includes(item.id))
  const remaining = items.filter((item) => !state.shoppingItems[item.id]).length
  const today = new Date()
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const utilityCards: { route: Route; title: string; icon: string; unit: string }[] = [
    { route: 'water', title: 'Voda', icon: '≈', unit: 'm³' },
    { route: 'gas', title: 'Plyn', icon: '♨', unit: 'm³' },
    { route: 'electricity', title: 'Elektrina', icon: 'ϟ', unit: 'kWh' },
  ]

  return (
    <>
      <section className="welcome-row" aria-labelledby="welcome-title">
        <div><p className="date-label">SPOLOČNÝ DOMOV, PREHĽADNE</p><h1 id="welcome-title">Dobrý deň <span aria-hidden="true">☀</span></h1><p className="welcome-copy">Tu je malý prehľad toho, čo vás dnes doma čaká.</p></div>
        <div className="date-card"><span className="date-card__day">{today.getDate()}</span><span><strong>{today.toLocaleDateString('sk-SK', { month: 'short' }).replace('.', '').toUpperCase()}</strong><small>{today.toLocaleDateString('sk-SK', { weekday: 'long' }).toUpperCase()}</small></span></div>
      </section>

      <section className="dashboard-grid" aria-label="Prehľad domácnosti">
        <DashboardCountdown events={state.events.map((event) => ({ id: event.id, title: event.title, startsAt: new Date(`${event.date}T${event.time}`).toISOString() }))} />
        <ExpenseDashboardCard onNavigate={() => onNavigate('finance')} />
        <article className="card tasks-card">
          <SectionHeading title="Na dnes" action="Všetky úlohy" onAction={() => onNavigate('calendar')} />
          <p className="card-subtitle">{shared ? 'Pravidelné úlohy sa spravujú v kalendári.' : 'Ukážkové úlohy v tomto prehliadači.'}</p>
          {!shared && <ul className="task-list">
            {initialTasks.map((task) => {
              const done = Boolean(state.tasks[task.id])
              return <li className={`task-row${done ? ' task-row--done' : ''}`} key={task.id}>
                <button className="task-check" type="button" role="checkbox" aria-checked={done}
                  aria-label={`${done ? 'Označiť ako čakajúcu' : 'Označiť ako hotovú'}: ${task.title}`} onClick={() => onTaskToggle(task.id)}>
                  {done && <Icon name="check" />}
                </button>
                <span className="task-row__title">{task.title}</span><span className="task-row__time">{done ? 'Hotovo' : task.time}</span>
              </li>
            })}
          </ul>}
          <div className="card-footnote"><span className="status-dot" /> {shared ? 'Úlohy sa ukladajú v Supabase.' : 'Ukážkové údaje · zmeny zostávajú v tomto prehliadači.'}</div>
        </article>

        <article className="card calendar-card">
          <SectionHeading title="Najbližšie" action="Kalendár" onAction={() => onNavigate('calendar')} />
          <p className="card-subtitle">Udalosti, ktoré sa oplatí mať na očiach.</p>
          {state.events.slice().sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)).slice(0, 2).map((event, index) => (
            <div className={`event-row${index ? ' event-row--tomorrow' : ''}`} key={event.id}>
              <div className="event-date"><strong>{event.time}</strong><span>{event.date === todayKey ? 'DNES' : 'PLÁN'}</span></div><div className="event-marker" aria-hidden="true" />
              <div className="event-detail"><strong>{event.title}</strong><span>{event.note || 'Ukážková udalosť'}</span></div>
            </div>
          ))}
          {state.events.length === 0 && <p className="empty-note">Zatiaľ nemáte naplánované udalosti.</p>}
        </article>

        <article className="card shopping-card">
          <SectionHeading title="Nákupný zoznam" action="Otvoriť" onAction={() => onNavigate('shopping')} />
          <p className="card-subtitle">Zoznam pre najbližší nákup.</p>
          <div className="shopping-list">
            {items.slice(0, 4).map((item) => {
              const checked = Boolean(state.shoppingItems[item.id])
              return <button className={`shopping-item${checked ? ' shopping-item--checked' : ''}`} key={item.id} type="button" role="checkbox" aria-checked={checked}
                aria-label={`${checked ? 'Odškrtnúť' : 'Označiť ako kúpené'}: ${item.name}, ${item.quantity}`} onClick={() => onShoppingToggle(item.id)}>
                <span className="shopping-item__check" aria-hidden="true">{checked && <Icon name="check" />}</span><span>{item.name}</span><small>{item.quantity}</small>
              </button>
            })}
          </div>
          <div className="shopping-footer"><span>{remaining} z {items.length} položiek zostáva</span><span className="mini-avatar-stack"><i>M</i><i>R</i></span></div>
        </article>

        {utilityCards.map((item, index) => <button className={`card card-button consumption-card utility-shortcut utility-shortcut--${index}`} type="button" key={item.route} onClick={() => onNavigate(item.route)}>
          <div className="card-topline"><span className="card-icon card-icon--water" aria-hidden="true">{item.icon}</span><span className="demo-label">MERAČ</span></div>
          <h2>Spotreba · {item.title.toLowerCase()}</h2><p className="card-subtitle">Odpočty, graf a tarifa</p><div className="consumption-value">— <span>{item.unit}</span></div>
          <span className="card-link-hint">Otvoriť prehľad <Icon name="arrow" /></span>
        </button>)}
      </section>
    </>
  )
}

function CalendarPage({ events, onAdd, onRemove, shared, onEventsChanged }: {
  events: DemoEvent[]; onAdd: (event: DemoEvent) => void; onRemove: (id: string) => void; shared: boolean; onEventsChanged: () => void
}) {
  const [visibleMonth, setVisibleMonth] = useState(() => { const date = new Date(); return new Date(date.getFullYear(), date.getMonth(), 1) })
  const [selectedDate, setSelectedDate] = useState(() => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` })
  const monthStart = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1)
  const gridStart = new Date(monthStart)
  gridStart.setDate(gridStart.getDate() - ((gridStart.getDay() + 6) % 7))
  const days = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart); date.setDate(gridStart.getDate() + index)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    return { date, key, inMonth: date.getMonth() === visibleMonth.getMonth() }
  })
  const today = new Date()
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const title = String(data.get('title') ?? '').trim()
    const date = String(data.get('date') ?? '')
    const time = String(data.get('time') ?? '')
    if (!title || !date || !time) return
    onAdd({ id: crypto.randomUUID(), title, date, time, note: shared ? 'Rodinná udalosť' : 'Rodinná udalosť · demo' })
    form.reset()
  }
  const sortedEvents = events.slice().sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
  const selectedEvents = sortedEvents.filter((event) => event.date === selectedDate)
  return <>
    <PageTitle eyebrow="SPOLOČNÝ PLÁN" title="Kalendár a úlohy" copy={shared ? 'Udalosti sa ukladajú do spoločného rodinného priestoru.' : 'Spravuj ukážkové rodinné udalosti. Zmeny sa ukladajú iba v tomto prehliadači.'} />
    <FamilyEventInvitations onEventsChanged={onEventsChanged} />
    <section className="card month-calendar" aria-label="Mesačný kalendár">
      <div className="month-calendar__toolbar"><div><h2>{visibleMonth.toLocaleDateString('sk-SK', { month: 'long', year: 'numeric' })}</h2><span className="demo-label">{shared ? 'ZDIEĽANÉ' : 'DEMO'}</span></div><div className="month-calendar__controls"><button className="secondary-button" type="button" onClick={() => { setVisibleMonth(new Date()); setSelectedDate(todayKey) }}>Dnes</button><button className="icon-button" type="button" aria-label="Predchádzajúci mesiac" onClick={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1))}>‹</button><button className="icon-button" type="button" aria-label="Nasledujúci mesiac" onClick={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1))}>›</button></div></div>
      <div className="month-calendar__weekdays" aria-hidden="true">{['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'].map((day) => <span key={day}>{day}</span>)}</div>
      <div className="month-calendar__grid">{days.map(({ date, key, inMonth }) => {
        const dayEvents = sortedEvents.filter((event) => event.date === key)
        return <button type="button" key={key} className={`month-calendar__day${inMonth ? '' : ' month-calendar__day--outside'}${key === selectedDate ? ' month-calendar__day--selected' : ''}${key === todayKey ? ' month-calendar__day--today' : ''}`} aria-pressed={key === selectedDate} onClick={() => { setSelectedDate(key); setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1)) }}>
          <span className="month-calendar__number">{date.getDate()}</span>{dayEvents.slice(0, 2).map((event) => <span className="month-calendar__event" key={event.id}>{event.title}</span>)}{dayEvents.length > 2 && <small className="month-calendar__more">+{dayEvents.length - 2} ďalšie</small>}
        </button>
      })}</div>
    </section>
    <div className="content-columns calendar-details">
      <section className="card page-card"><div className="section-heading"><h2>{new Date(`${selectedDate}T12:00:00`).toLocaleDateString('sk-SK', { weekday: 'long', day: 'numeric', month: 'long' })}</h2></div>
        {selectedEvents.length ? <ul className="managed-list">{selectedEvents.map((item) => <li className="managed-row" key={item.id}><div className="managed-date"><strong>{item.time}</strong><span>{item.note}</span></div><div className="managed-copy"><strong>{item.title}</strong></div><button type="button" className="icon-button remove-button" aria-label={`Odstrániť udalosť ${item.title}`} onClick={() => onRemove(item.id)}>×</button></li>)}</ul> : <p className="empty-note">Na tento deň nie sú naplánované udalosti. Vyber iný deň alebo pridaj udalosť.</p>}
      </section>
      <form className="card form-card" key={selectedDate} onSubmit={handleSubmit}>
        <h2>Pridať udalosť</h2><p className="card-subtitle">{shared ? 'Udalosť uvidia členovia tohto rodinného priestoru.' : 'Nová udalosť sa uloží lokálne.'}</p>
        <label>Názov<input name="title" type="text" placeholder="Napríklad rodinná večera" maxLength={80} required /></label>
        <div className="form-row"><label>Dátum<input name="date" type="date" defaultValue={selectedDate} required /></label><label>Čas<input name="time" type="time" required /></label></div>
        <button className="primary-button" type="submit">Pridať do kalendára</button>
      </form>
    </div>
  </>
}

function ShoppingPage({ state, onToggle, onAdd, onRemove, shared }: {
  state: DemoState; onToggle: (id: string) => void; onAdd: (item: ShoppingItem) => void; onRemove: (id: string) => void; shared: boolean
}) {
  const items = [...initialShoppingItems, ...state.customShoppingItems].filter((item) => !state.removedShoppingItemIds.includes(item.id))
  const remaining = items.filter((item) => !state.shoppingItems[item.id]).length
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const name = String(data.get('name') ?? '').trim()
    const quantity = String(data.get('quantity') ?? '').trim() || '1 ks'
    if (!name) return
    onAdd({ id: crypto.randomUUID(), name, quantity })
    form.reset()
  }
  return <>
    <PageTitle eyebrow="SPOLOČNÝ NÁKUP" title="Nákupný zoznam" copy={`${remaining} z ${items.length} položiek ešte treba kúpiť. ${shared ? 'Zmeny sa zdieľajú s rodinou.' : 'Zmeny sú iba v tomto prehliadači.'}`} />
    <div className="content-columns">
      <section className="card page-card"><div className="section-heading"><h2>Položky</h2><span className="demo-label">{shared ? 'ZDIEĽANÉ' : 'DEMO'}</span></div>
        {items.length ? <ul className="managed-list">
          {items.map((item) => {
            const checked = Boolean(state.shoppingItems[item.id])
            return <li className={`managed-row shopping-managed-row${checked ? ' shopping-managed-row--done' : ''}`} key={item.id}>
              <button className="task-check" type="button" role="checkbox" aria-checked={checked} aria-label={`${checked ? 'Odškrtnúť' : 'Označiť ako kúpené'}: ${item.name}`} onClick={() => onToggle(item.id)}>{checked && <Icon name="check" />}</button>
              <div className="managed-copy"><strong>{item.name}</strong><small>{item.quantity}</small></div>
              <button type="button" className="icon-button remove-button" aria-label={`Odstrániť položku ${item.name}`} onClick={() => onRemove(item.id)}>×</button>
            </li>
          })}
        </ul> : <p className="empty-note">Zoznam je prázdny. Pridaj položku do ďalšieho nákupu.</p>}
        <div className="shopping-footer page-shopping-footer"><span>{remaining} z {items.length} položiek zostáva</span><button type="button" className="text-button" onClick={() => items.filter((item) => state.shoppingItems[item.id]).forEach((item) => onRemove(item.id))}>Odstrániť kúpené</button></div>
      </section>
      <form className="card form-card" onSubmit={handleSubmit}>
        <h2>Pridať položku</h2><p className="card-subtitle">Množstvo môžeš doplniť, napríklad 2 ks alebo 1 l.</p>
        <label>Názov<input name="name" type="text" placeholder="Čo treba kúpiť?" maxLength={80} required /></label>
        <label>Množstvo<input name="quantity" type="text" placeholder="1 ks" maxLength={30} /></label>
        <button className="primary-button" type="submit">Pridať do zoznamu</button>
      </form>
    </div>
  </>
}

function MorePage({ onNavigate }: { onNavigate: (route: Route) => void }) {
  const cloud = useCloudSession()
  const modules: { route: Route; icon: string; title: string; description: string }[] = [
    { route: 'board', icon: '✉', title: 'Rodinná nástenka', description: 'Odkazy, pozdravy a malé fotky pre členov rodiny.' },
    { route: 'water', icon: '≈', title: 'Spotreba vody', description: 'Odpočty, graf a tarifa vodomeru.' },
    { route: 'gas', icon: '♨', title: 'Spotreba plynu', description: 'Odpočty, graf a tarifa plynomeru.' },
    { route: 'electricity', icon: 'ϟ', title: 'Spotreba elektriny', description: 'Odpočty, graf a tarifa elektromeru.' },
    { route: 'savings', icon: '✳', title: 'Rodinné sporenie', description: 'Cieľ rodinného výletu a jeho priebeh.' },
    { route: 'finance', icon: '€', title: 'Výdavky', description: 'Dokončené nákupy, ručné výdavky a súhrny za deň, týždeň, mesiac a rok.' },
    { route: 'family', icon: '⌂', title: 'Členovia a role', description: 'Pozývaj členov domácnosti a spravuj ich oprávnenia.' },
    ...(cloud?.isSystemAdmin ? [{ route: 'system-admin' as const, icon: '⚙', title: 'Správa Mauli', description: 'Prehľad rodín, členov a systémových správcov.' }] : []),
  ]
  return <>
    <PageTitle eyebrow="RODINNÝ PRIESTOR" title="Viac pre domácnosť" copy="Vyber si ukážkový modul. Údaje slúžia len na vyskúšanie rozhrania." />
    <div className="more-grid">
      {modules.map((item) => <button className="card module-card" type="button" key={item.route} onClick={() => onNavigate(item.route)}>
        <span className="module-icon">{item.icon}</span><span className="module-card__copy"><strong>{item.title}</strong><small>{item.description}</small></span><Icon name="arrow" />
      </button>)}
      <div className="card upcoming-card"><span className="demo-label">PRIPRAVUJEME</span><h2>Ďalšie rodinné moduly</h2><p>Dokumenty, zariadenia, vozidlá, sklad a záhrada prídu v ďalších etapách.</p></div>
    </div>
  </>
}

function DetailPage({ route, onNavigate }: { route: Route; onNavigate: (route: Route) => void }) {
  const content = {
    water: { eyebrow: 'UKÁŽKOVÝ MODUL', title: 'Spotreba vody', copy: 'Prehľad odpočtov vodomeru v ukážkovej domácnosti.' },
    savings: { eyebrow: 'UKÁŽKOVÝ MODUL', title: 'Rodinný výlet', copy: 'Ukážkový cieľ rodinného sporenia.' },
    finance: { eyebrow: 'UKÁŽKOVÝ MODUL', title: 'Finančný prehľad', copy: 'Finančné údaje nie sú pripojené; nižšie sú len ilustračné hodnoty.' },
  }[route as 'water' | 'savings' | 'finance']
  return <>
    <PageTitle eyebrow={content.eyebrow} title={content.title} copy={content.copy} action={<button className="text-button" type="button" onClick={() => onNavigate('more')}>← Späť na Viac</button>} />
    {route === 'water' && <section className="detail-grid">
      <article className="card detail-stat"><span className="card-icon card-icon--water">≈</span><p className="card-subtitle">Posledný odpočet</p><strong>128,4 m³</strong><small>Dom · 2. decembra 2026</small></article>
      <article className="card page-card"><h2>Odpočty</h2><div className="reading-row"><span>2. decembra 2026</span><strong>128,4 m³</strong></div><div className="reading-row"><span>2. novembra 2026</span><strong>126,9 m³</strong></div><p className="card-footnote">Hodnoty sú ukážkové a nie sú pripojené k vodomeru.</p></article>
    </section>}
    {route === 'savings' && <section className="detail-grid">
      <article className="card detail-stat"><span className="card-icon card-icon--goal">✳</span><p className="card-subtitle">Aktuálny stav cieľa</p><strong>680 €</strong><small>z cieľa 1 000 €</small><div className="progress-track"><span /></div><p>Do cieľa zostáva 320 €.</p></article>
      <article className="card page-card"><h2>Rodinný výlet</h2><p>Spoločný cieľ sporenia · ukážkový profil</p><p className="card-footnote">Príspevky zatiaľ nie sú pripojené.</p></article>
    </section>}
    {route === 'finance' && <section className="detail-grid">
      <article className="card detail-stat"><span className="card-icon">€</span><p className="card-subtitle">Tento mesiac · demo</p><strong>1 284 €</strong><small>ilustračné rodinné výdavky</small></article>
      <article className="card page-card"><h2>Prístup k financiám</h2><p>Po pripojení účtu sa zobrazia iba údaje, na ktoré má člen rodiny oprávnenie.</p><span className="finance-card__lock">Supabase zatiaľ nepripojené</span></article>
    </section>}
  </>
}

export default function App() {
  const cloud = useCloudSession()
  const [route, setRoute] = useState<Route>(() => routeFromHash(window.location.hash))
  const [menu, setMenu] = useState<MenuName>(null)
  const [demoState, setDemoState] = useState<DemoState>(readDemoState)
  const [cloudLoaded, setCloudLoaded] = useState(!cloud)
  const [cloudError, setCloudError] = useState('')
  const [shoppingListId, setShoppingListId] = useState<string | null>(null)
  const [pendingApprovalCount, setPendingApprovalCount] = useState(0)
  const [pendingNotificationCount, setPendingNotificationCount] = useState(0)

  useEffect(() => {
    if (cloud) return
    try { localStorage.setItem(storageKey, JSON.stringify(demoState)) } catch { /* Local demo works without storage too. */ }
  }, [cloud, demoState])

  useEffect(() => {
    if (!cloud || !cloud.family.id) { setCloudLoaded(true); return }
    let active = true
    setCloudLoaded(false)
    setCloudError('')
    void (async () => {
      const { data: eventRows, error: eventError } = await cloud.client.from('calendar_events')
        .select('id,title,details,starts_at').eq('family_id', cloud.family.id).order('starts_at')
      if (eventError) throw eventError
      const { data: list, error: listError } = await cloud.client.from('shopping_lists')
        .select('id').eq('family_id', cloud.family.id).eq('status', 'active').order('created_at', { ascending: false }).limit(1).maybeSingle()
      if (listError) throw listError
      const itemRows = list
        ? await cloud.client.from('shopping_list_items').select('id,name,quantity,is_checked')
          .eq('family_id', cloud.family.id).eq('list_id', list.id).order('created_at')
        : { data: [], error: null }
      if (itemRows.error) throw itemRows.error
      if (!active) return
      setShoppingListId(list?.id ?? null)
      const sharedEvents = (eventRows ?? []).map((row) => {
        const start = new Date(row.starts_at)
        const date = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`
        const time = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`
        return { id: row.id, title: row.title, date, time, note: row.details ?? '' }
      })
      const sharedItems = itemRows.data ?? []
      setDemoState((current) => ({
        ...current,
        events: sharedEvents,
        customShoppingItems: sharedItems.map(({ id, name, quantity }) => ({ id, name, quantity })),
        removedShoppingItemIds: initialShoppingItems.map(({ id }) => id),
        shoppingItems: { ...current.shoppingItems, ...Object.fromEntries(sharedItems.map(({ id, is_checked }) => [id, is_checked])) },
      }))
      setCloudLoaded(true)
    })().catch(() => {
      if (!active) return
      setCloudError('Nepodarilo sa načítať zdieľané údaje. Skontroluj migráciu a oprávnenia v Supabase.')
      setCloudLoaded(true)
    })
    return () => { active = false }
  }, [cloud?.family.id])

  useEffect(() => {
    const syncRoute = () => setRoute(routeFromHash(window.location.hash))
    window.addEventListener('popstate', syncRoute)
    window.addEventListener('hashchange', syncRoute)
    return () => { window.removeEventListener('popstate', syncRoute); window.removeEventListener('hashchange', syncRoute) }
  }, [])


  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(null) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [])

  const navigate = (next: Route) => {
    if (next !== route) {
      const demoQuery = new URLSearchParams(window.location.search).get('demo') === '1' ? '?demo=1' : ''
      window.history.pushState({ route: next }, '', `${window.location.pathname}${demoQuery}#/${next}`)
    }
    setRoute(next)
    setMenu(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const toggleMenu = (name: Exclude<MenuName, null>) => setMenu((current) => current === name ? null : name)
  const toggleTask = (id: string) => setDemoState((current) => ({ ...current, tasks: { ...current.tasks, [id]: !current.tasks[id] } }))
  const toggleShoppingItem = (id: string) => {
    const next = !demoState.shoppingItems[id]
    if (cloud) {
      void cloud.client.from('shopping_list_items').update({ is_checked: next }).eq('id', id).eq('family_id', cloud.family.id)
        .then(({ error }) => {
          if (error) setCloudError('Zmenu položky sa nepodarilo uložiť.')
          else setDemoState((current) => ({ ...current, shoppingItems: { ...current.shoppingItems, [id]: next } }))
        })
      return
    }
    setDemoState((current) => ({ ...current, shoppingItems: { ...current.shoppingItems, [id]: next } }))
  }
  const addShoppingItem = (item: ShoppingItem) => {
    if (cloud) {
      void (async () => {
        let listId = shoppingListId
        if (!listId) {
          const existing = await cloud.client.from('shopping_lists').select('id').eq('family_id', cloud.family.id).eq('status', 'active').order('created_at', { ascending: false }).limit(1).maybeSingle()
          if (existing.error) throw existing.error
          if (existing.data) listId = existing.data.id
          else {
            const { data: list, error } = await cloud.client.from('shopping_lists').insert({ family_id: cloud.family.id, name: 'Domáci nákup' }).select('id').single()
            if (error) throw error
            listId = list.id
          }
          setShoppingListId(listId)
        }
        const { data, error } = await cloud.client.from('shopping_list_items')
          .insert({ family_id: cloud.family.id, list_id: listId, name: item.name, quantity: item.quantity })
          .select('id,name,quantity,is_checked').single()
        if (error) throw error
        setDemoState((current) => ({ ...current, customShoppingItems: [...current.customShoppingItems, { id: data.id, name: data.name, quantity: data.quantity }], shoppingItems: { ...current.shoppingItems, [data.id]: data.is_checked } }))
      })().catch(() => setCloudError('Položku sa nepodarilo pridať do spoločného zoznamu.'))
      return
    }
    setDemoState((current) => ({ ...current, customShoppingItems: [...current.customShoppingItems, item] }))
  }
  const removeShoppingItem = (id: string) => {
    if (cloud) {
      void cloud.client.from('shopping_list_items').delete().eq('id', id).eq('family_id', cloud.family.id)
        .then(({ error }) => {
          if (error) setCloudError('Položku sa nepodarilo odstrániť.')
          else setDemoState((current) => ({ ...current, customShoppingItems: current.customShoppingItems.filter((item) => item.id !== id) }))
        })
      return
    }
    setDemoState((current) => ({ ...current, removedShoppingItemIds: current.removedShoppingItemIds.includes(id) ? current.removedShoppingItemIds : [...current.removedShoppingItemIds, id] }))
  }
  const addEvent = (event: DemoEvent) => {
    if (cloud) {
      const startsAt = new Date(`${event.date}T${event.time}`).toISOString()
      void cloud.client.from('calendar_events').insert({ family_id: cloud.family.id, title: event.title, details: event.note, starts_at: startsAt, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })
        .select('id,title,details,starts_at').single().then(({ data, error }) => {
          if (error) setCloudError('Udalosť sa nepodarilo uložiť do kalendára.')
          else {
            const start = new Date(data.starts_at)
            const date = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`
            const time = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`
            setDemoState((current) => ({ ...current, events: [...current.events, { id: data.id, title: data.title, date, time, note: data.details ?? '' }] }))
          }
        })
      return
    }
    setDemoState((current) => ({ ...current, events: [...current.events, event] }))
  }
  const removeEvent = (id: string) => {
    if (cloud) {
      void cloud.client.from('calendar_events').delete().eq('id', id).eq('family_id', cloud.family.id)
        .then(({ error }) => {
          if (error) setCloudError('Udalosť sa nepodarilo odstrániť.')
          else setDemoState((current) => ({ ...current, events: current.events.filter((event) => event.id !== id) }))
        })
      return
    }
    setDemoState((current) => ({ ...current, events: current.events.filter((event) => event.id !== id) }))
  }
  const refreshCalendarEvents = async () => {
    if (!cloud?.family.id) return
    const { data, error } = await cloud.client.from('calendar_events').select('id,title,details,starts_at').eq('family_id', cloud.family.id).order('starts_at')
    if (error) { setCloudError('Kalendár sa nepodarilo obnoviť.'); return }
    const events = (data ?? []).map((row) => {
      const start = new Date(row.starts_at)
      return { id: row.id, title: row.title, date: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`, time: `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`, note: row.details ?? '' }
    })
    setDemoState((current) => ({ ...current, events }))
  }
  const currentNav = ['water', 'gas', 'electricity', 'savings', 'finance', 'family', 'board', 'system-admin'].includes(route) ? 'more' : route

  if (cloud && !cloudLoaded) return <div className="auth-screen"><p className="auth-copy">Načítavam zdieľané údaje…</p></div>
  if (cloud?.isSystemAdmin && !cloud.family.id) return <SystemAdminPage />

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Preskočiť na obsah</a>
      <aside className="sidebar" aria-label="Bočný panel">
        <button className="brand" type="button" onClick={() => navigate('home')} aria-label="Mauli – domov"><span className="brand__mark" aria-hidden="true">m</span><span className="brand__name">mauli<span>.</span></span></button>
        <div className="menu-anchor">
          <button className="family-switcher" type="button" aria-expanded={menu === 'family'} onClick={() => toggleMenu('family')}>
            <span className="family-switcher__avatar">{(cloud?.family.name ?? 'R').slice(0, 1).toUpperCase()}</span><span className="family-switcher__text"><strong>{cloud?.family.name ?? 'Rodina'}</strong><small>{cloud ? 'Spoločný priestor' : 'Rodinný priestor'}</small></span><span className="family-switcher__chevron" aria-hidden="true">⌄</span>
          </button>
          {menu === 'family' && <div className="popover family-popover"><strong>Moje domácnosti</strong>{cloud?.families.map((item) => <button className={`family-option${item.id === cloud.family.id ? ' family-option--active' : ''}`} type="button" key={item.id} onClick={() => { cloud.selectFamily(item.id); navigate('home') }}><span>{item.name}</span>{item.id === cloud.family.id && <small>Aktívna</small>}</button>)}{!cloud && <p>Rodina · ukážkový priestor</p>}</div>}
        </div>
        <p className="nav-caption">PRIESTOR</p>
        <Navigation active={currentNav as Route} onNavigate={navigate} />
        <div className="sidebar-note"><span className="sidebar-note__spark" aria-hidden="true">✳</span><p>Všetko pre váš<br />spoločný domov.</p></div>
        <div className="menu-anchor profile-anchor">
          <button className="profile-chip" type="button" aria-expanded={menu === 'profile-sidebar'} onClick={() => toggleMenu('profile-sidebar')}>
            <span className="profile-chip__avatar">{(cloud?.user.email ?? 'M').slice(0, 1).toUpperCase()}</span><span><strong>{cloud?.user.email ?? 'Člen rodiny'}</strong><small>{cloud ? 'Prihlásený člen' : 'Ukážkový profil'}</small></span><Icon name="more" />
          </button>
          {menu === 'profile-sidebar' && <div className="popover profile-popover"><strong>{cloud?.user.email ?? 'Člen rodiny'}</strong><p>{cloud ? 'Prihlásený účet Supabase.' : 'Ukážkový profil bez prihlásenia.'}</p>{cloud && <button className="text-button" type="button" onClick={() => void cloud.client.auth.signOut()}>Odhlásiť sa</button>}</div>}
        </div>
      </aside>

      <main id="main-content" className="main-content">
        <header className="topbar">
          <div className="breadcrumb"><span>Rodina</span><span aria-hidden="true">/</span><strong>{routeNames[route]}</strong></div>
          <div className="topbar__actions">
            <span className="demo-badge"><span /> {cloud ? 'Súkromný rodinný priestor' : 'Lokálna ukážka'}</span>
            <div className="menu-anchor top-menu-anchor">
              <button className="icon-button notification-button" type="button" aria-label="Upozornenia" aria-expanded={menu === 'notifications'} onClick={() => toggleMenu('notifications')}>
                <Icon name="bell" />{pendingApprovalCount + pendingNotificationCount > 0 && <span className="notification-count">{pendingApprovalCount + pendingNotificationCount > 99 ? '99+' : pendingApprovalCount + pendingNotificationCount}</span>}
              </button>
              <NotificationInbox open={menu === 'notifications'} onCountChange={setPendingNotificationCount} onNavigate={navigate}>
                <FamilyApprovalInbox open={menu === 'notifications'} onCountChange={setPendingApprovalCount} embedded />
              </NotificationInbox>
            </div>
            <div className="menu-anchor top-menu-anchor">
              <button className="topbar__avatar avatar-button" type="button" aria-label="Profil člena rodiny" aria-expanded={menu === 'profile-top'} onClick={() => toggleMenu('profile-top')}>M</button>
          {menu === 'profile-top' && <div className="popover profile-popover top-profile-popover"><strong>{cloud?.user.email ?? 'Člen rodiny'}</strong><p>{cloud ? 'Prihlásený účet Supabase.' : 'Ukážkový profil bez prihlásenia.'}</p>{cloud && <button className="text-button" type="button" onClick={() => void cloud.client.auth.signOut()}>Odhlásiť sa</button>}</div>}
            </div>
          </div>
        </header>

        <div className="page-content">
          {cloudError && <p className="auth-error" role="status">{cloudError}</p>}
          {route === 'home' && <HomePage state={demoState} onTaskToggle={toggleTask} onShoppingToggle={toggleShoppingItem} onNavigate={navigate} shared={Boolean(cloud)} />}
          {route === 'map' && <PrivateMapPage />}
          {route === 'calendar' && <><CalendarPage events={demoState.events} onAdd={addEvent} onRemove={removeEvent} shared={Boolean(cloud)} onEventsChanged={() => void refreshCalendarEvents()} /><TaskPlanner /></>}
          {route === 'shopping' && (cloud ? <SharedShoppingPage /> : <ShoppingPage state={demoState} onToggle={toggleShoppingItem} onAdd={addShoppingItem} onRemove={removeShoppingItem} shared={false} />)}
          {route === 'more' && <MorePage onNavigate={navigate} />}
          {route === 'board' && <FamilyBoard />}
          {route === 'family' && <FamilyManagementPage />}
          {route === 'system-admin' && cloud?.isSystemAdmin && <SystemAdminPage />}
          {['water', 'gas', 'electricity'].includes(route) && <ConsumptionPage utility={route as 'water' | 'gas' | 'electricity'} />}
          {route === 'finance' && <FinancePage />}
          {route === 'savings' && <DetailPage route={route} onNavigate={navigate} />}
          <footer className="page-footer">Mauli <span>·</span> {cloud ? 'Kalendár, nákupy, merače, pôdorysy a pravidelné úlohy používajú Supabase.' : 'Ukážkový režim · záznamy zostávajú v tomto prehliadači.'}</footer>
        </div>
      </main>
      <Navigation active={currentNav as Route} mobile onNavigate={navigate} />
    </div>
  )
}

