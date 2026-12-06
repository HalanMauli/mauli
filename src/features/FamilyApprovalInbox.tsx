import { useCallback, useEffect, useState } from 'react'
import { useCloudSession } from '../components/CloudGate'

type RequestRow = { request_id: string; family_name: string; requester_name: string; requester_email: string; requested_at: string }

export default function FamilyApprovalInbox({ open, onCountChange, embedded = false }: { open: boolean; onCountChange: (count: number) => void; embedded?: boolean }) {
  const cloud = useCloudSession()
  const [requests, setRequests] = useState<RequestRow[]>([])
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    if (!cloud?.isSystemAdmin) { setRequests([]); onCountChange(0); return }
    const { data, error: loadError } = await cloud.client.rpc('list_pending_family_creation_requests')
    if (loadError) { setError('Nepodarilo sa načítať žiadosti o domácnosť.'); return }
    const rows = (data ?? []) as RequestRow[]
    setRequests(rows); onCountChange(rows.length); setError('')
  }, [cloud?.isSystemAdmin, cloud?.family.id, onCountChange])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), 20000)
    return () => window.clearInterval(timer)
  }, [refresh])

  const decide = async (item: RequestRow, action: 'approve' | 'reject') => {
    if (!cloud?.isSystemAdmin) return
    setBusyId(item.request_id); setError(''); setNotice('')
    const result = action === 'approve'
      ? await cloud.client.rpc('approve_family_creation_request', { p_request_id: item.request_id })
      : await cloud.client.rpc('reject_family_creation_request', { p_request_id: item.request_id })
    if (result.error) setError(action === 'approve' ? 'Rodinu sa nepodarilo schváliť.' : 'Žiadosť sa nepodarilo zamietnuť.')
    else setNotice(action === 'approve' ? `Domácnosť „${item.family_name}“ bola vytvorená a schválená.` : `Žiadosť pre „${item.family_name}“ bola zamietnutá.`)
    setBusyId(''); await refresh()
  }

  if (!open) return null
  if (!cloud?.isSystemAdmin) return embedded ? null : <div className="popover notifications-popover"><strong>Upozornenia</strong><p>Nové upozornenia sa zobrazia tu.</p></div>
  return <section className={embedded ? 'notification-approval-section' : 'popover notifications-popover family-approval-popover'} role="region" aria-label="Žiadosti o vytvorenie domácnosti">
    <div className="section-heading"><strong>Žiadosti o domácnosť</strong><button className="text-button" type="button" onClick={() => void refresh()}>Obnoviť</button></div>
    {notice && <p className="notice-message" role="status">{notice}</p>}{error && <p className="auth-error" role="alert">{error}</p>}
    {requests.length ? <ul className="approval-list">{requests.map((item) => <li key={item.request_id}>
      <strong>{item.family_name}</strong><span>{item.requester_name}</span><small>{item.requester_email}</small><small>{new Date(item.requested_at).toLocaleString('sk-SK', { dateStyle: 'medium', timeStyle: 'short' })}</small>
      <div className="approval-actions"><button className="primary-button" type="button" disabled={Boolean(busyId)} onClick={() => void decide(item, 'approve')}>{busyId === item.request_id ? 'Ukladám…' : 'Schváliť'}</button><button className="text-button danger-text" type="button" disabled={Boolean(busyId)} onClick={() => void decide(item, 'reject')}>Zamietnuť</button></div>
    </li>)}</ul> : <p className="empty-note">Nemáš čakajúce žiadosti.</p>}
  </section>
}
