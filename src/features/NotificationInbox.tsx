import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useCloudSession } from '../components/CloudGate'
import PushNotificationSettings from './PushNotificationSettings'

type NotificationItem = { id: string; category: 'board' | 'task' | 'event' | 'shopping' | 'invitation'; title: string; detail: string; createdAt: string; route: 'board' | 'calendar' | 'shopping' }
type BoardRow = { id: string; title: string; created_at: string; created_by: string }
type BoardCommentRow = { id: string; post_id: string; author_member_id: string; created_at: string }
type BoardIdentity = { member_id: string; user_id: string; display_name: string }
type TaskTemplate = { id: string; title: string; is_active: boolean }
type TaskOccurrence = { id: string; template_id: string; scheduled_for: string; status: string }
type EventRow = { id: string; title: string; starts_at: string }
type ShoppingRow = { id: string; name: string; created_at: string }
type InvitationRow = { id: string; title: string; starts_at: string; created_at: string }
type Props = { open: boolean; onCountChange: (count: number) => void; onNavigate: (route: 'board' | 'calendar' | 'shopping') => void; children?: ReactNode }

function localDateKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
function readIds(key: string) { try { return JSON.parse(localStorage.getItem(key) ?? '[]') as string[] } catch { return [] } }
function relativeDate(value: string) { return new Date(value).toLocaleString('sk-SK', { dateStyle: 'medium', timeStyle: 'short' }) }

export default function NotificationInbox({ open, onCountChange, onNavigate, children }: Props) {
  const cloud = useCloudSession()
  const readKey = cloud ? `mauli.notifications-read:${cloud.family.id}:${cloud.user.id}` : 'mauli.notifications-read:demo'
  const dismissedKey = `${readKey}:dismissed`
  const [items, setItems] = useState<NotificationItem[]>([])
  const [read, setRead] = useState<string[]>(() => readIds(readKey))
  const [dismissed, setDismissed] = useState<string[]>(() => [...new Set([...readIds(dismissedKey), ...readIds(readKey)])])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { setRead(readIds(readKey)); setDismissed([...new Set([...readIds(dismissedKey), ...readIds(readKey)])].slice(-500)) }, [readKey, dismissedKey])

  const refresh = useCallback(async () => {
    if (!cloud?.family.id) { setItems([]); onCountChange(0); return }
    setLoading(true)
    const now = new Date()
    const today = localDateKey(now)
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12)
    const recentBoardStart = new Date(now.getTime() - 30 * 86400000).toISOString()
    const upcomingLimit = new Date(now.getTime() + 24 * 3600000).toISOString()
    const [boardResult, commentsResult, identitiesResult, templatesResult, occurrencesResult, eventsResult, shoppingResult, invitationsResult] = await Promise.all([
      cloud.client.from('family_board_posts').select('id,title,created_at,created_by').eq('family_id', cloud.family.id).neq('created_by', cloud.user.id).gte('created_at', recentBoardStart).order('created_at', { ascending: false }).limit(50),
      cloud.client.from('family_board_comments').select('id,post_id,author_member_id,created_at').eq('family_id', cloud.family.id).gte('created_at', recentBoardStart).order('created_at', { ascending: false }).limit(100),
      cloud.client.rpc('get_board_family_identities', { p_family_id: cloud.family.id }),
      cloud.client.from('task_templates').select('id,title,is_active').eq('family_id', cloud.family.id).eq('is_active', true),
      cloud.client.from('task_occurrences').select('id,template_id,scheduled_for,status').eq('family_id', cloud.family.id).eq('status', 'pending').lt('scheduled_for', localDateKey(tomorrow)).order('scheduled_for', { ascending: false }).limit(100),
      cloud.client.from('calendar_events').select('id,title,starts_at').eq('family_id', cloud.family.id).gte('starts_at', now.toISOString()).lte('starts_at', upcomingLimit).order('starts_at').limit(20),
      cloud.client.from('shopping_list_items').select('id,name,created_at').eq('family_id', cloud.family.id).eq('is_checked', false).neq('created_by', cloud.user.id).gte('created_at', new Date(now.getTime() - 7 * 86400000).toISOString()).order('created_at', { ascending: false }).limit(50),
      cloud.client.from('family_event_invitations').select('id,title,starts_at,created_at').eq('target_family_id', cloud.family.id).eq('status', 'pending').order('created_at', { ascending: false }).limit(20),
    ])
    const next: NotificationItem[] = []
    if (!boardResult.error) for (const post of (boardResult.data ?? []) as BoardRow[]) next.push({ id: `board:${post.id}`, category: 'board', title: post.title || 'Nový odkaz na nástenke', detail: 'Niekto pridal odkaz, ktorý môžeš vidieť.', createdAt: post.created_at, route: 'board' })
    if (!commentsResult.error && !identitiesResult.error) {
      const comments = (commentsResult.data ?? []) as BoardCommentRow[]
      const identities = (identitiesResult.data ?? []) as BoardIdentity[]
      const ownMemberIds = new Set(identities.filter((identity) => identity.user_id === cloud.user.id).map((identity) => identity.member_id))
      const others = comments.filter((comment) => !ownMemberIds.has(comment.author_member_id))
      const postIds = [...new Set(others.map((comment) => comment.post_id))]
      if (postIds.length) {
        const postsResult = await cloud.client.from('family_board_posts').select('id,title').eq('family_id', cloud.family.id).in('id', postIds)
        if (!postsResult.error) {
          const titles = new Map((postsResult.data ?? []).map((post) => [post.id, post.title || 'Príspevok na nástenke']))
          for (const comment of others) {
            const title = titles.get(comment.post_id)
            if (title) next.push({ id: `board-comment:${comment.id}`, category: 'board', title, detail: 'Nový komentár na nástenke.', createdAt: comment.created_at, route: 'board' })
          }
        }
      }
    }
    const templateMap = new Map(((templatesResult.error ? [] : templatesResult.data ?? []) as TaskTemplate[]).map((template) => [template.id, template]))
    if (!occurrencesResult.error) for (const occurrence of (occurrencesResult.data ?? []) as TaskOccurrence[]) {
      const template = templateMap.get(occurrence.template_id)
      if (!template) continue
      const overdue = occurrence.scheduled_for < today
      next.push({ id: `task:${occurrence.id}`, category: 'task', title: template.title, detail: overdue ? `Nesplnená úloha · termín ${relativeDate(`${occurrence.scheduled_for}T12:00:00`)}` : 'Úloha čaká na dnešné dokončenie.', createdAt: `${occurrence.scheduled_for}T12:00:00`, route: 'calendar' })
    }
    if (!eventsResult.error) for (const event of (eventsResult.data ?? []) as EventRow[]) next.push({ id: `event:${event.id}`, category: 'event', title: event.title, detail: `Blížiaca sa udalosť · ${relativeDate(event.starts_at)}`, createdAt: event.starts_at, route: 'calendar' })
    if (!shoppingResult.error) for (const item of (shoppingResult.data ?? []) as ShoppingRow[]) next.push({ id: `shopping:${item.id}`, category: 'shopping', title: item.name, detail: 'Nová položka v spoločnom nákupnom zozname.', createdAt: item.created_at, route: 'shopping' })
    if (!invitationsResult.error) for (const invitation of (invitationsResult.data ?? []) as InvitationRow[]) next.push({ id: `invitation:${invitation.id}`, category: 'invitation', title: invitation.title, detail: `Čaká na tvoje schválenie · ${relativeDate(invitation.starts_at)}`, createdAt: invitation.created_at, route: 'calendar' })
    next.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    setItems(next)
    setError([boardResult, commentsResult, identitiesResult, templatesResult, occurrencesResult, eventsResult, shoppingResult, invitationsResult].every((result) => result.error) ? 'Upozornenia sa nepodarilo načítať. Skontroluj pripojenie.' : '')
    setLoading(false)
  }, [cloud?.family.id, cloud?.user.id, onCountChange])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), 30000)
    return () => window.clearInterval(timer)
  }, [refresh])

  const unreadCount = useMemo(() => items.filter((item) => !read.includes(item.id)).length, [items, read])
  const visibleItems = useMemo(() => items.filter((item) => !dismissed.includes(item.id)), [items, dismissed])
  useEffect(() => { onCountChange(unreadCount) }, [unreadCount, onCountChange])

  const markRead = (id: string) => {
    setRead((current) => {
      const next = current.includes(id) ? current : [...current, id].slice(-250)
      localStorage.setItem(readKey, JSON.stringify(next))
      return next
    })
    setDismissed((current) => {
      const next = current.includes(id) ? current : [...current, id].slice(-500)
      localStorage.setItem(dismissedKey, JSON.stringify(next))
      return next
    })
  }
  const clearNotifications = () => {
    const ids = items.map((item) => item.id)
    const nextRead = [...new Set([...read, ...ids])].slice(-500)
    const nextDismissed = [...new Set([...dismissed, ...ids])].slice(-500)
    localStorage.setItem(readKey, JSON.stringify(nextRead)); setRead(nextRead)
    localStorage.setItem(dismissedKey, JSON.stringify(nextDismissed)); setDismissed(nextDismissed)
  }

  if (!open) return null
  return <div className="popover notifications-popover" role="region" aria-label="Upozornenia">
    <div className="section-heading"><strong>Upozornenia</strong><button className="text-button" type="button" onClick={() => void refresh()}>Obnoviť</button></div>
    <p className="notification-summary">{unreadCount ? `${unreadCount} nových upozornení` : 'Všetko máš prečítané.'}</p>
    {error && <p className="auth-error" role="alert">{error}</p>}
    {(visibleItems.length > 0 || unreadCount > 0) && <div className="notification-actions"><span>{unreadCount ? `${unreadCount} neprečítaných` : 'Prečítané upozornenia sú skryté.'}</span><button className="text-button danger-text" type="button" onClick={clearNotifications}>Vymazať všetko</button></div>}
    {loading && !items.length ? <p className="empty-note">Načítavam…</p> : visibleItems.length ? <>
      <ul className="notification-list">{visibleItems.slice(0, 40).map((item) => <li key={item.id} className="notification-list__item">
        <button type="button" onClick={() => { markRead(item.id); onNavigate(item.route) }}>
          <span className={`notification-category notification-category--${item.category}`}>{item.category === 'board' ? 'Nástenka' : item.category === 'task' ? 'Úloha' : item.category === 'shopping' ? 'Nákup' : item.category === 'invitation' ? 'Pozvanie' : 'Kalendár'}</span>
          <strong>{item.title}</strong><small>{item.detail}</small>
        </button>
      </li>)}</ul>
    </> : !error && <p className="empty-note">Nemáš žiadne upozornenia na zobrazenie.</p>}
    {children}
    <PushNotificationSettings />
  </div>
}

