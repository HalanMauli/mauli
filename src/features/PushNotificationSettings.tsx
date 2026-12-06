import { useCallback, useEffect, useMemo, useState } from 'react'
import { useCloudSession } from '../components/CloudGate'

type Category = 'board' | 'task' | 'event' | 'shopping' | 'invitation'
type Device = { id: string; endpoint: string; device_label: string; created_at: string }
type Preference = { category: Category; push_enabled: boolean }
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }> }
const categories: { id: Category; label: string }[] = [
  { id: 'board', label: 'Odkazy na nástenke' },
  { id: 'task', label: 'Pravidelné úlohy' },
  { id: 'event', label: 'Udalosti v kalendári' },
  { id: 'shopping', label: 'Nákupný zoznam' },
  { id: 'invitation', label: 'Pozvania medzi rodinami' },
]

function isIOS() { return /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) }
function isStandalone() { return window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone) }
function base64UrlBytes(value: string) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)
  const raw = atob(padded)
  const bytes = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return bytes
}
function subscriptionUsesKey(subscription: PushSubscription, key: string) {
  const applicationKey = subscription.options.applicationServerKey
  if (!applicationKey) return false
  const bytes = new Uint8Array(applicationKey)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '') === key.replace(/=+$/g, '')
}
function friendlyPushError(error: unknown) {
  const detail = error instanceof Error ? error.message : ''
  if (/registration failed|push service|aborterror/i.test(detail)) return 'Chrome nedokázal vytvoriť registráciu cez službu Google Push. Skontroluj pripojenie, povoľ upozornenia pre Chrome aj pre Mauli, vypni dočasne VPN alebo úsporu dát a skús to znova.'
  if (/user gesture|activation/i.test(detail)) return 'Zapnutie musíš spustiť ťuknutím na tlačidlo v aplikácii Mauli.'
  return detail || 'Upozornenia sa nepodarilo zapnúť.'
}
function deviceName() {
  const agent = navigator.userAgent
  if (/iPhone/i.test(agent)) return 'iPhone'
  if (/iPad/i.test(agent)) return 'iPad'
  if (/Android/i.test(agent)) return 'Android telefón alebo tablet'
  if (/Windows/i.test(agent)) return 'Windows počítač'
  if (/Macintosh/i.test(agent)) return 'Mac'
  return 'Toto zariadenie'
}

export default function PushNotificationSettings() {
  const cloud = useCloudSession()
  const [expanded, setExpanded] = useState(false)
  const [devices, setDevices] = useState<Device[]>([])
  const [preferences, setPreferences] = useState<Record<Category, boolean>>({ board: true, task: true, event: true, shopping: true, invitation: true })
  const [permission, setPermission] = useState<NotificationPermission>(() => 'Notification' in window ? Notification.permission : 'default')
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null)
  const [pushPublicKey, setPushPublicKey] = useState('')
  const [pushRegistration, setPushRegistration] = useState<ServiceWorkerRegistration | null>(null)
  const [preparingPush, setPreparingPush] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    if (!cloud) { setDevices([]); return }
    const [deviceResult, preferenceResult] = await Promise.all([
      cloud.client.from('push_subscriptions').select('id,endpoint,device_label,created_at').eq('user_id', cloud.user.id).order('created_at', { ascending: false }),
      cloud.client.from('notification_preferences').select('category,push_enabled').eq('user_id', cloud.user.id).eq('family_id', cloud.family.id),
    ])
    if (deviceResult.error) setError('Zariadenia sa nepodarilo načítať. Najprv treba nasadiť podporu push v Supabase.')
    else setDevices((deviceResult.data ?? []) as Device[])
    if (!preferenceResult.error) {
      const next = { board: true, task: true, event: true, shopping: true, invitation: true }
      for (const row of (preferenceResult.data ?? []) as Preference[]) if (row.category in next) next[row.category] = row.push_enabled
      setPreferences(next)
    }
  }, [cloud?.user.id, cloud?.family.id])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    if (!cloud) return
    let active = true
    setPreparingPush(true)
    void Promise.all([
      cloud.client.functions.invoke('push-api', { body: { action: 'public-key' } }),
      navigator.serviceWorker.ready,
    ]).then(([keyResult, registration]) => {
      if (!active) return
      if (keyResult.error || !keyResult.data?.publicKey) {
        setError('Registráciu upozornení sa nepodarilo pripraviť. Obnov stránku a skús to znova.')
        return
      }
      setPushPublicKey(keyResult.data.publicKey as string)
      setPushRegistration(registration)
    }).catch(() => {
      if (active) setError('Mauli sa nepodarilo pripraviť službu upozornení. Skontroluj pripojenie a obnov stránku.')
    }).finally(() => { if (active) setPreparingPush(false) })
    return () => { active = false }
  }, [cloud?.user.id])
  useEffect(() => {
    const capture = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPrompt) }
    const installed = () => setInstallPrompt(null)
    window.addEventListener('beforeinstallprompt', capture)
    window.addEventListener('appinstalled', installed)
    return () => { window.removeEventListener('beforeinstallprompt', capture); window.removeEventListener('appinstalled', installed) }
  }, [])

  const supported = useMemo(() => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window, [])

  const install = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
  }

  const enable = async () => {
    if (!cloud || !supported) return
    setBusy(true); setMessage(''); setError('')
    try {
      if (isIOS() && !isStandalone()) throw new Error('Najprv pridaj Mauli na plochu cez Zdieľať → Pridať na plochu a potom aplikáciu otvor z ikony.')
      const nextPermission = await Notification.requestPermission()
      setPermission(nextPermission)
      if (nextPermission !== 'granted') throw new Error(nextPermission === 'denied' ? 'Povolenie je v prehliadači zablokované. Zapni ho v nastaveniach stránky.' : 'Povolenie upozornení nebolo udelené.')
      if (!pushPublicKey || !pushRegistration) throw new Error('Registrácia ešte nie je pripravená. Obnov Mauli a skús to znova.')
      let existing = await pushRegistration.pushManager.getSubscription()
      if (existing && !subscriptionUsesKey(existing, pushPublicKey)) {
        const oldEndpoint = existing.endpoint
        await existing.unsubscribe().catch(() => false)
        await cloud.client.from('push_subscriptions').delete().eq('user_id', cloud.user.id).eq('endpoint', oldEndpoint)
        existing = null
      }
      let subscription: PushSubscription
      try {
        subscription = existing ?? await pushRegistration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlBytes(pushPublicKey) })
      } catch (subscribeError) {
        if (existing) {
          const oldEndpoint = existing.endpoint
          await existing.unsubscribe().catch(() => false)
          await cloud.client.from('push_subscriptions').delete().eq('user_id', cloud.user.id).eq('endpoint', oldEndpoint)
          existing = null
        }
        try {
          subscription = await pushRegistration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlBytes(pushPublicKey) })
        } catch (retryError) { throw new Error(friendlyPushError(retryError ?? subscribeError)) }
      }
      const json = subscription.toJSON()
      if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error('Prehliadač neposkytol platné údaje push zariadenia.')
      const { error: saveError } = await cloud.client.from('push_subscriptions').upsert({ user_id: cloud.user.id, endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth, device_label: deviceName(), last_used_at: new Date().toISOString() }, { onConflict: 'endpoint' })
      if (saveError) throw saveError
      setMessage('Toto zariadenie je pridané. Môžeš si poslať skúšobné upozornenie.')
      await refresh()
    } catch (caught) { setError(friendlyPushError(caught)) }
    finally { setBusy(false) }
  }

  const test = async (device: Device) => {
    if (!cloud) return
    setBusy(true); setMessage(''); setError('')
    const { error: invokeError } = await cloud.client.functions.invoke('push-api', { body: { action: 'test', subscriptionId: device.id } })
    if (invokeError) setError('Skúšobné upozornenie sa nepodarilo odoslať. Skontroluj pripojenie a oprávnenie aplikácie.')
    else setMessage(`Skúšobné upozornenie bolo odoslané na zariadenie ${device.device_label}.`)
    setBusy(false)
  }

  const remove = async (device: Device) => {
    if (!cloud) return
    setBusy(true); setMessage(''); setError('')
    const { error: removeError } = await cloud.client.from('push_subscriptions').delete().eq('id', device.id).eq('user_id', cloud.user.id)
    if (removeError) setError('Zariadenie sa nepodarilo odobrať.')
    else { setMessage(`Zariadenie ${device.device_label} bolo odobraté.`); await refresh() }
    setBusy(false)
  }

  const toggle = async (category: Category) => {
    if (!cloud) return
    const next = !preferences[category]
    setPreferences((current) => ({ ...current, [category]: next }))
    const { error: saveError } = await cloud.client.from('notification_preferences').upsert({ user_id: cloud.user.id, family_id: cloud.family.id, category, push_enabled: next }, { onConflict: 'user_id,family_id,category' })
    if (saveError) { setPreferences((current) => ({ ...current, [category]: !next })); setError('Nastavenie upozornení sa nepodarilo uložiť.') }
  }

  return <section className="push-settings">
    <button className="push-settings__toggle" type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
      <span><strong>Inštalácia a upozornenia</strong><small>{devices.length ? `${devices.length} zariadení · ${permission === 'granted' ? 'push zapnutý' : 'push vypnutý'}` : 'Nastav Mauli v telefóne'}</small></span><span aria-hidden="true">{expanded ? '−' : '+'}</span>
    </button>
    {expanded && <div className="push-settings__content">
      <h3>Mauli ako aplikácia</h3>
      <p>Mauli si môžeš pridať na plochu a otvárať v samostatnom okne.</p>
      {installPrompt && <button className="secondary-button" type="button" onClick={() => void install()}>Nainštalovať Mauli</button>}
      <ol className="push-install-steps">
        <li><strong>Android:</strong> otvor Mauli v Chrome, vyber ponuku <em>⋮ → Nainštalovať aplikáciu</em> alebo tlačidlo vyššie.</li>
        <li><strong>iPhone/iPad:</strong> otvor Mauli v Safari na iOS/iPadOS 16.4 alebo novšom, ťukni na <em>Zdieľať → Pridať na plochu</em> a spusti Mauli z ikony.</li>
      </ol>
      <h3>Push upozornenia</h3>
      {!cloud ? <p>Push nastavenia sú dostupné po prihlásení do rodiny.</p> : !supported ? <p>Tento prehliadač nepodporuje Web Push. Použi aktuálny Chrome na Androide alebo nainštalovanú aplikáciu Safari na iPhone/iPade.</p> : <>
        <p>Upozornenia neobsahujú mená, obsah odkazov, financie ani odpočty. Zobrazí sa len všeobecná správa.</p>
        {permission !== 'granted' && <button className="primary-button" type="button" disabled={busy || preparingPush || !pushPublicKey || !pushRegistration} onClick={() => void enable()}>{busy ? 'Zapínam…' : preparingPush ? 'Pripravujem upozornenia…' : 'Zapnúť upozornenia na tomto zariadení'}</button>}
        {devices.length > 0 && <ul className="push-device-list">{devices.map((device) => <li key={device.id}><span><strong>{device.device_label}</strong><small>Pridané {new Date(device.created_at).toLocaleDateString('sk-SK')}</small></span><div><button className="secondary-button" type="button" disabled={busy} onClick={() => void test(device)}>Skúška</button><button className="text-button" type="button" disabled={busy} onClick={() => void remove(device)}>Odobrať</button></div></li>)}</ul>}
        <h3>Čo dostávať</h3>
        <div className="push-category-list">{categories.map((category) => <label key={category.id}><span>{category.label}</span><input type="checkbox" checked={preferences[category.id]} onChange={() => void toggle(category.id)} /></label>)}</div>
      </>}
      {message && <p className="push-status" role="status">{message}</p>}{error && <p className="auth-error" role="alert">{error}</p>}
      <p className="push-settings__privacy">Odhlásenie zachová prihlásenie medzi otvoreniami aplikácie. Web Push na iPhone funguje iba pre Mauli pridanú na plochu.</p>
    </div>}
  </section>
}

