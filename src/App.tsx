import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useCloudSession } from './components/CloudGate'

type IconName = 'home' | 'map' | 'calendar' | 'bag' | 'more' | 'bell' | 'check' | 'arrow'
type Route = 'home' | 'map' | 'calendar' | 'shopping' | 'more' | 'water' | 'savings' | 'finance'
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
const initialEvents: DemoEvent[] = [
  { id: 'grandparents', title: 'Návšteva u starých rodičov', date: '2026-12-05', time: '15:30', note: 'Rodinný čas' },
  { id: 'breakfast', title: 'Víkendové raňajky', date: '2026-12-06', time: '09:00', note: 'Spoločný plán' },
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
  water: 'Spotreba vody', savings: 'Sporenie', finance: 'Financie',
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
        const selected = active === item.route || (['water', 'savings', 'finance'].includes(active) && item.route === 'more')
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

function HomePage({ state, onTaskToggle, onShoppingToggle, onNavigate }: {
  state: DemoState; onTaskToggle: (id: string) => void; onShoppingToggle: (id: string) => void; onNavigate: (route: Route) => void
}) {
  const items = [...initialShoppingItems, ...state.customShoppingItems].filter((item) => !state.removedShoppingItemIds.includes(item.id))
  const remaining = items.filter((item) => !state.shoppingItems[item.id]).length

  return (
    <>
      <section className="welcome-row" aria-labelledby="welcome-title">
        <div><p className="date-label">SPOLOČNÝ DOMOV, PREHĽADNE</p><h1 id="welcome-title">Dobrý deň <span aria-hidden="true">☀</span></h1><p className="welcome-copy">Tu je malý prehľad toho, čo vás dnes doma čaká.</p></div>
        <div className="date-card"><span className="date-card__day">05</span><span><strong>DEC</strong><small>SOBOTA</small></span></div>
      </section>

      <section className="dashboard-grid" aria-label="Prehľad domácnosti">
        <article className="card tasks-card">
          <SectionHeading title="Na dnes" action="Všetky úlohy" onAction={() => onNavigate('calendar')} />
          <p className="card-subtitle">Tri malé veci pre pokojnejší deň.</p>
          <ul className="task-list">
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
          </ul>
          <div className="card-footnote"><span className="status-dot" /> Ukážkové údaje · zmeny sa ukladajú v tomto prehliadači</div>
        </article>

        <article className="card calendar-card">
          <SectionHeading title="Najbližšie" action="Kalendár" onAction={() => onNavigate('calendar')} />
          <p className="card-subtitle">Udalosti, ktoré sa oplatí mať na očiach.</p>
          {state.events.slice().sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)).slice(0, 2).map((event, index) => (
            <div className={`event-row${index ? ' event-row--tomorrow' : ''}`} key={event.id}>
              <div className="event-date"><strong>{event.time}</strong><span>{event.date === '2026-12-05' ? 'DNES' : 'PLÁN'}</span></div><div className="event-marker" aria-hidden="true" />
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

        <button className="card card-button consumption-card" type="button" onClick={() => onNavigate('water')}>
          <div className="card-topline"><span className="card-icon card-icon--water" aria-hidden="true">≈</span><span className="demo-label">DEMO</span></div>
          <h2>Spotreba vody</h2><p className="card-subtitle">Posledný odpočet · ukážkový údaj</p>
          <div className="consumption-value">128,4 <span>m³</span></div><div className="consumption-bottom"><span>Dom · vodomer</span><span>2. decembra</span></div>
          <div className="sparkline" aria-label="Dekoratívny ukážkový graf"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
          <span className="card-link-hint">Otvoriť prehľad <Icon name="arrow" /></span>
        </button>

        <button className="card card-button savings-card" type="button" onClick={() => onNavigate('savings')}>
          <div className="card-topline"><span className="card-icon card-icon--goal" aria-hidden="true">✳</span><span className="demo-label">DEMO</span></div>
          <h2>Rodinný výlet</h2><p className="card-subtitle">Spoločný cieľ sporenia</p>
          <div className="goal-amount"><strong>680 €</strong><span>z cieľa 1 000 €</span></div><div className="progress-track" role="img" aria-label="Ukážkový cieľ je naplnený na 68 percent"><span /></div>
          <div className="goal-footer"><span>68 % splnené</span><span>Ukážkový cieľ</span></div><span className="card-link-hint">Otvoriť cieľ <Icon name="arrow" /></span>
        </button>

        <button className="card finance-card card-button" type="button" onClick={() => onNavigate('finance')}>
          <div className="finance-card__icon" aria-hidden="true">◌</div><div><h2>Finančný prehľad</h2><p>Ukážkové hodnoty, bez pripojených finančných údajov.</p></div>
          <span className="finance-card__lock">Demo prehľad</span>
        </button>
      </section>
    </>
  )
}

function MapPage() {
  const rooms = [
    { id: 'kitchen', name: 'Kuchyňa', detail: 'Vodomer · kuchynské spotrebiče', items: '4 evidované veci' },
    { id: 'living', name: 'Obývačka', detail: 'Televízor · rodinná knižnica', items: '8 evidovaných vecí' },
    { id: 'bedroom', name: 'Spálňa', detail: 'Úložný priestor · posteľ', items: '3 evidované veci' },
    { id: 'garden', name: 'Záhrada', detail: 'Bylinky · záhradné náradie', items: '6 evidovaných vecí' },
  ]
  const [selected, setSelected] = useState(rooms[0].id)
  const room = rooms.find((item) => item.id === selected) ?? rooms[0]
  return <>
    <PageTitle eyebrow="RODINNÝ PRIESTOR" title="Mapa domova" copy="Ukážkový pôdorys. Vyber miestnosť a pozri si, čo je v nej evidované." />
    <div className="map-layout">
      <section className="card floor-plan" aria-label="Ukážkový pôdorys domácnosti">
        <div className="section-heading"><h2>Dom · prízemie</h2><span className="demo-label">UKÁŽKA</span></div>
        <div className="room-grid">
          {rooms.map((item) => <button key={item.id} type="button" className={`room-tile${selected === item.id ? ' room-tile--active' : ''}`}
            aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>
            <span className="room-symbol"><Icon name="home" /></span><strong>{item.name}</strong><small>{item.items}</small>
          </button>)}
        </div>
        <p className="card-footnote"><span className="status-dot" /> Ilustračný pôdorys bez skutočných rozmerov</p>
      </section>
      <aside className="card room-detail"><p className="date-label">VYBRANÁ MIESTNOSŤ</p><h2>{room.name}</h2><p>{room.detail}</p><strong>{room.items}</strong><div className="room-pin"><span>•</span> Ukážkový bod na mape</div></aside>
    </div>
  </>
}

function CalendarPage({ events, tasks, onTaskToggle, onAdd, onRemove, shared }: {
  events: DemoEvent[]; tasks: Record<string, boolean>; onTaskToggle: (id: string) => void; onAdd: (event: DemoEvent) => void; onRemove: (id: string) => void; shared: boolean
}) {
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
  return <>
    <PageTitle eyebrow="SPOLOČNÝ PLÁN" title="Kalendár a úlohy" copy={shared ? 'Udalosti sa ukladajú do spoločného rodinného priestoru.' : 'Spravuj ukážkové rodinné udalosti. Zmeny sa ukladajú iba v tomto prehliadači.'} />
    <div className="content-columns">
      <section className="card page-card"><div className="section-heading"><h2>Rodinné udalosti</h2><span className="demo-label">{shared ? 'ZDIEĽANÉ' : 'DEMO'}</span></div>
        {sortedEvents.length ? <ul className="managed-list">
          {sortedEvents.map((item) => <li className="managed-row" key={item.id}>
            <div className="managed-date"><strong>{item.date}</strong><span>{item.time}</span></div><div className="managed-copy"><strong>{item.title}</strong><small>{item.note}</small></div>
            <button type="button" className="icon-button remove-button" aria-label={`Odstrániť udalosť ${item.title}`} onClick={() => onRemove(item.id)}>×</button>
          </li>)}
        </ul> : <p className="empty-note">Kalendár je zatiaľ prázdny. Pridaj prvú udalosť.</p>}
      </section>
      <form className="card form-card" onSubmit={handleSubmit}>
        <h2>Pridať udalosť</h2><p className="card-subtitle">{shared ? 'Udalosť uvidia členovia tohto rodinného priestoru.' : 'Nová udalosť sa uloží lokálne.'}</p>
        <label>Názov<input name="title" type="text" placeholder="Napríklad rodinná večera" maxLength={80} required /></label>
        <div className="form-row"><label>Dátum<input name="date" type="date" required /></label><label>Čas<input name="time" type="time" required /></label></div>
        <button className="primary-button" type="submit">Pridať do kalendára</button>
      </form>
      <section className="card page-card task-manager-card"><div className="section-heading"><h2>Ukážkové úlohy</h2><span className="demo-label">LOKÁLNE</span></div>
        <p className="card-subtitle">Opakované a zdieľané úlohy sa pripoja v ďalšom kroku.</p>
        <ul className="task-list">
          {initialTasks.map((task) => {
            const done = Boolean(tasks[task.id])
            return <li className={`task-row${done ? ' task-row--done' : ''}`} key={task.id}>
              <button className="task-check" type="button" role="checkbox" aria-checked={done}
                aria-label={`${done ? 'Označiť ako čakajúcu' : 'Označiť ako hotovú'}: ${task.title}`} onClick={() => onTaskToggle(task.id)}>
                {done && <Icon name="check" />}
              </button>
              <span className="task-row__title">{task.title}</span><span className="task-row__time">{done ? 'Hotovo' : task.time}</span>
            </li>
          })}
        </ul>
      </section>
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
  const modules: { route: Route; icon: string; title: string; description: string }[] = [
    { route: 'water', icon: '≈', title: 'Spotreba vody', description: 'Ukážkový odpočet a prehľad spotreby.' },
    { route: 'savings', icon: '✳', title: 'Rodinné sporenie', description: 'Cieľ rodinného výletu a jeho priebeh.' },
    { route: 'finance', icon: '€', title: 'Financie', description: 'Ukážkový prehľad bez skutočných údajov.' },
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

  useEffect(() => {
    if (cloud) return
    try { localStorage.setItem(storageKey, JSON.stringify(demoState)) } catch { /* Local demo works without storage too. */ }
  }, [cloud, demoState])

  useEffect(() => {
    if (!cloud) { setCloudLoaded(true); return }
    let active = true
    setCloudLoaded(false)
    setCloudError('')
    void (async () => {
      const { data: eventRows, error: eventError } = await cloud.client.from('calendar_events')
        .select('id,title,details,starts_at').eq('family_id', cloud.family.id).order('starts_at')
      if (eventError) throw eventError
      const { data: list, error: listError } = await cloud.client.from('shopping_lists')
        .select('id').eq('family_id', cloud.family.id).maybeSingle()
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
    if (next !== route) window.history.pushState({ route: next }, '', `#/${next}`)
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
          const { data: list, error } = await cloud.client.from('shopping_lists').insert({ family_id: cloud.family.id, name: 'Domáci nákup' }).select('id').single()
          if (error) throw error
          listId = list.id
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
  const currentNav = ['water', 'savings', 'finance'].includes(route) ? 'more' : route

  if (cloud && !cloudLoaded) return <div className="auth-screen"><p className="auth-copy">Načítavam zdieľané údaje…</p></div>

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Preskočiť na obsah</a>
      <aside className="sidebar" aria-label="Bočný panel">
        <button className="brand" type="button" onClick={() => navigate('home')} aria-label="Mauli – domov"><span className="brand__mark" aria-hidden="true">m</span><span className="brand__name">mauli<span>.</span></span></button>
        <div className="menu-anchor">
          <button className="family-switcher" type="button" aria-expanded={menu === 'family'} onClick={() => toggleMenu('family')}>
            <span className="family-switcher__avatar">{(cloud?.family.name ?? 'R').slice(0, 1).toUpperCase()}</span><span className="family-switcher__text"><strong>{cloud?.family.name ?? 'Rodina'}</strong><small>{cloud ? 'Spoločný priestor' : 'Rodinný priestor'}</small></span><span className="family-switcher__chevron" aria-hidden="true">⌄</span>
          </button>
          {menu === 'family' && <div className="popover family-popover"><strong>Rodinný priestor</strong><p>{cloud?.family.name ?? 'Rodina · ukážkový priestor'}</p><small>{cloud ? 'Prístup je riadený účtom a pravidlami Supabase.' : 'Prepínanie rodín bude dostupné po pripojení účtu.'}</small></div>}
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
            <span className="demo-badge"><span /> {cloud ? 'Online · vybrané moduly' : 'Lokálne demo'}</span>
            <div className="menu-anchor top-menu-anchor">
              <button className="icon-button notification-button" type="button" aria-label="Upozornenia" aria-expanded={menu === 'notifications'} onClick={() => toggleMenu('notifications')}>
                <Icon name="bell" /><span className="notification-dot" />
              </button>
          {menu === 'notifications' && <div className="popover notifications-popover"><strong>Upozornenia</strong><p>Ukážkové upozornenia zatiaľ nie sú zdieľané.</p><button className="text-button" type="button" onClick={() => navigate('calendar')}>Otvoriť kalendár</button></div>}
            </div>
            <div className="menu-anchor top-menu-anchor">
              <button className="topbar__avatar avatar-button" type="button" aria-label="Profil člena rodiny" aria-expanded={menu === 'profile-top'} onClick={() => toggleMenu('profile-top')}>M</button>
          {menu === 'profile-top' && <div className="popover profile-popover top-profile-popover"><strong>{cloud?.user.email ?? 'Člen rodiny'}</strong><p>{cloud ? 'Prihlásený účet Supabase.' : 'Ukážkový profil bez prihlásenia.'}</p>{cloud && <button className="text-button" type="button" onClick={() => void cloud.client.auth.signOut()}>Odhlásiť sa</button>}</div>}
            </div>
          </div>
        </header>

        <div className="page-content">
          {cloudError && <p className="auth-error" role="status">{cloudError}</p>}
          {route === 'home' && <HomePage state={demoState} onTaskToggle={toggleTask} onShoppingToggle={toggleShoppingItem} onNavigate={navigate} />}
          {route === 'map' && <MapPage />}
          {route === 'calendar' && <CalendarPage events={demoState.events} tasks={demoState.tasks} onTaskToggle={toggleTask} onAdd={addEvent} onRemove={removeEvent} shared={Boolean(cloud)} />}
          {route === 'shopping' && <ShoppingPage state={demoState} onToggle={toggleShoppingItem} onAdd={addShoppingItem} onRemove={removeShoppingItem} shared={Boolean(cloud)} />}
          {route === 'more' && <MorePage onNavigate={navigate} />}
          {['water', 'savings', 'finance'].includes(route) && <DetailPage route={route} onNavigate={navigate} />}
          <footer className="page-footer">Mauli <span>·</span> {cloud ? 'Kalendár a nákupy sa ukladajú v Supabase; ostatné moduly sú zatiaľ ukážkové.' : 'Lokálne ukážkové demo · bez pripojených rodinných údajov'}</footer>
        </div>
      </main>
      <Navigation active={currentNav as Route} mobile onNavigate={navigate} />
    </div>
  )
}
