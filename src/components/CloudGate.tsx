import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { inviteCallbackAtLoad, supabase } from '../lib/supabase'

const shouldAcceptInvite = inviteCallbackAtLoad || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('accept-invite') === '1')
const recoveryHashAtLoad = typeof window !== 'undefined' && new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'

type Family = { id: string; name: string }
type FamilyRequest = { id: string; family_name: string; status: 'pending' | 'approved' | 'rejected'; created_at: string }
type CloudSession = { client: NonNullable<typeof supabase>; user: User; family: Family; families: Family[]; isSystemAdmin: boolean; selectFamily: (id: string) => void; refreshFamilies: () => void }
const CloudContext = createContext<CloudSession | null>(null)

export function useCloudSession() {
  return useContext(CloudContext)
}

function AuthFrame({ children }: { children: ReactNode }) {
  return <main className="auth-screen"><section className="auth-card"><div className="auth-brand"><span>m</span> mauli.</div>{children}</section></main>
}

function SignIn({ onSignedIn }: { onSignedIn: (session: Session) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [registering, setRegistering] = useState(false)
  const [magicLink, setMagicLink] = useState(false)
  const [forgotPassword, setForgotPassword] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError(''); setNotice('')
    const data = new FormData(event.currentTarget)
    const email = String(data.get('email') ?? '').trim()
    const password = String(data.get('password') ?? '')
    try {
      if (forgotPassword) {
        const redirectTo = new URL(import.meta.env.BASE_URL, window.location.origin).toString()
        const { error: recoveryError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
        if (recoveryError) setError('Žiadosť o obnovu hesla sa nepodarilo odoslať. Skús to znova o chvíľu.')
        else setNotice('Ak je tento e-mail zaregistrovaný, poslali sme naň odkaz na obnovu hesla. Skontroluj aj priečinok Spam.')
      } else if (registering) {
        const fullName = String(data.get('fullName') ?? '').trim()
        const redirectTo = new URL(import.meta.env.BASE_URL, window.location.origin).toString()
        const { data: result, error: signUpError } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo, data: { full_name: fullName } } })
        if (signUpError) setError(signUpError.message)
        else if (result.session) onSignedIn(result.session)
        else setNotice('Účet je vytvorený. Potvrď e-mail a potom sa prihlás.')
      } else if (magicLink) {
        const redirectTo = new URL(import.meta.env.BASE_URL, window.location.origin).toString()
        const { error: linkError } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } })
        if (linkError) setError(linkError.message)
        else setNotice('Prihlasovací odkaz sme poslali na zadaný e-mail.')
      } else {
        const { data: result, error: signInError } = await supabase.auth.signInWithPassword({ email, password })
        if (signInError) setError('Prihlásenie sa nepodarilo. Skontroluj e-mail a heslo.')
        else if (result.session) onSignedIn(result.session)
      }
    } catch {
      setError('Supabase momentálne neodpovedá. Skontroluj pripojenie a skús to znova.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <p className="auth-eyebrow">RODINNÝ PRIESTOR</p><h1>{forgotPassword ? 'Obnova hesla' : registering ? 'Vytvor si účet Mauli' : 'Prihlásenie do Mauli'}</h1>
    <p className="auth-copy">{forgotPassword ? 'Zadaj e-mail priradený k účtu. Pošleme ti bezpečný odkaz na nastavenie nového hesla.' : registering ? 'Po potvrdení e-mailu môžeš požiadať o vlastnú domácnosť.' : 'Prihlás sa do svojho rodinného priestoru.'}</p>
    <form className="auth-form" onSubmit={submit}>
      {registering && <label>Meno a priezvisko<input name="fullName" type="text" autoComplete="name" maxLength={120} required /></label>}
      <label>E-mail<input name="email" type="email" autoComplete="username" required /></label>
      {!forgotPassword && <label>Heslo<input name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} minLength={8} required /></label>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {notice && <p className="notice-message" role="status">{notice}</p>}
      <button className="primary-button" type="submit" disabled={busy}>{busy ? forgotPassword ? 'Odosielam…' : registering ? 'Vytváram účet…' : 'Prihlasujem…' : forgotPassword ? 'Poslať odkaz na obnovu' : registering ? 'Vytvoriť účet' : magicLink ? 'Poslať prihlasovací odkaz' : 'Prihlásiť sa'}</button>
    </form>
    {forgotPassword ? <button className="text-button" type="button" onClick={() => { setForgotPassword(false); setError(''); setNotice('') }}>Späť na prihlásenie</button> : <>
      <button className="text-button" type="button" onClick={() => { setRegistering((value) => !value); setError(''); setNotice('') }}>{registering ? 'Už mám účet – prihlásiť sa' : 'Vytvoriť nový účet'}</button>
      {!registering && <><button className="text-button" type="button" onClick={() => { setForgotPassword(true); setMagicLink(false); setError(''); setNotice('') }}>Zabudol/a som heslo</button><button className="text-button" type="button" onClick={() => { setMagicLink((value) => !value); setError(''); setNotice('') }}>{magicLink ? 'Prihlásiť sa heslom' : 'Prihlásiť sa e-mailovým odkazom'}</button></>}
    </>}
    <a className="secondary-button demo-entry" href="?demo=1">Vyskúšať ukážku bez prihlásenia</a>
    <p className="auth-note">Novú domácnosť vytvoríme až po potvrdení systémovým správcom Mauli.</p>
  </>
}

function RequestFamily({ user, request, onRefresh }: { user: User; request: FamilyRequest | null; onRefresh: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim()
    try {
      const { error: requestError } = await supabase.rpc('request_my_family_creation', { p_family_name: name })
      if (requestError) setError(requestError.message.includes('verified email') ? 'Pred požiadaním o domácnosť musíš potvrdiť e-mail.' : requestError.message)
      else onRefresh()
    } catch {
      setError('Supabase momentálne neodpovedá. Skontroluj pripojenie a skús to znova.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <p className="auth-eyebrow">ÚČET {user.email}</p>
    {request?.status === 'pending' ? <><h1>Žiadosť čaká na schválenie</h1><p className="auth-copy">Žiadosť o domácnosť „{request.family_name}“ uvidí systémový správca v aplikácii Mauli. Po potvrdení sa sem môžeš vrátiť a prihlásiť sa.</p><button className="secondary-button" type="button" onClick={onRefresh}>Skontrolovať stav</button></> : <><h1>{request?.status === 'rejected' ? 'Žiadosť nebola schválená' : 'Požiadaj o domácnosť'}</h1><p className="auth-copy">Zadaj názov domácnosti. Správca Mauli musí žiadosť potvrdiť, až potom sa vytvorí rodina a jej údaje.</p><form className="auth-form" onSubmit={submit}>
      <label>Názov domácnosti<input name="name" type="text" maxLength={120} placeholder="Napríklad Halanovci" required /></label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Odosielam žiadosť…' : 'Požiadať o domácnosť'}</button>
    </form></>}
    <button className="text-button auth-signout" type="button" onClick={() => void supabase?.auth.signOut()}>Odhlásiť sa</button>
  </>
}

function SetInitialPassword({ onComplete }: { onComplete: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const form = new FormData(event.currentTarget)
    const password = String(form.get('password') ?? '')
    const confirmation = String(form.get('confirmation') ?? '')
    if (password.length < 8) { setError('Heslo musí mať aspoň 8 znakov.'); return }
    if (password !== confirmation) { setError('Heslá sa nezhodujú.'); return }
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) setError('Heslo sa nepodarilo nastaviť. Odkaz mohol vypršať; požiadaj o nový.')
      else { setNotice('Heslo je nastavené. Otváram tvoj rodinný priestor…'); window.history.replaceState({}, '', new URL(import.meta.env.BASE_URL, window.location.origin).toString()); onComplete() }
    } catch { setError('Supabase momentálne neodpovedá. Skontroluj pripojenie a skús to znova.') }
    finally { setBusy(false) }
  }

  return <>
    <p className="auth-eyebrow">VÍTA ŤA MAULI</p><h1>Nastav si heslo</h1>
    <p className="auth-copy">Pozvánka je overená. Vytvor si heslo, ktorým sa budeš prihlasovať nabudúce.</p>
    <form className="auth-form" onSubmit={submit}>
      <label>Nové heslo<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
      <label>Zopakuj heslo<input name="confirmation" type="password" autoComplete="new-password" minLength={8} required /></label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {notice && <p className="notice-message" role="status">{notice}</p>}
      <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Ukladám heslo…' : 'Nastaviť heslo'}</button>
    </form>
  </>
}

function ResetPassword({ onComplete }: { onComplete: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const form = new FormData(event.currentTarget)
    const password = String(form.get('password') ?? '')
    const confirmation = String(form.get('confirmation') ?? '')
    if (password.length < 8) { setError('Heslo musí mať aspoň 8 znakov.'); return }
    if (password !== confirmation) { setError('Heslá sa nezhodujú.'); return }
    setBusy(true); setError(''); setNotice('')
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) setError('Nové heslo sa nepodarilo uložiť. Odkaz mohol vypršať; požiadaj o nový.')
      else { setNotice('Heslo bolo zmenené. Otváram tvoj rodinný priestor…'); window.history.replaceState({}, '', new URL(import.meta.env.BASE_URL, window.location.origin).toString()); onComplete() }
    } catch { setError('Supabase momentálne neodpovedá. Skontroluj pripojenie a skús to znova.') }
    finally { setBusy(false) }
  }
  return <>
    <p className="auth-eyebrow">ZABEZPEČENIE ÚČTU</p><h1>Nastav nové heslo</h1>
    <p className="auth-copy">Odkaz je overený. Zadaj nové heslo a zopakuj ho na potvrdenie.</p>
    <form className="auth-form" onSubmit={(event) => void submit(event)}>
      <label>Nové heslo<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
      <label>Zopakuj nové heslo<input name="confirmation" type="password" autoComplete="new-password" minLength={8} required /></label>
      {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="notice-message" role="status">{notice}</p>}
      <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Mením heslo…' : 'Uložiť nové heslo'}</button>
    </form>
  </>
}

export function CloudGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [family, setFamily] = useState<Family | null>(null)
  const [families, setFamilies] = useState<Family[]>([])
  const [familyRequest, setFamilyRequest] = useState<FamilyRequest | null>(null)
  const [isSystemAdmin, setIsSystemAdmin] = useState(false)
  const [familyLoading, setFamilyLoading] = useState(false)
  const [familyError, setFamilyError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [acceptInvite, setAcceptInvite] = useState(shouldAcceptInvite)
  const [resetPassword, setResetPassword] = useState(recoveryHashAtLoad)
  const userIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) setFamilyError('Nepodarilo sa overiť prihlásenie.')
      userIdRef.current = data.session?.user.id ?? null
      setSession(data.session)
      setFamilyLoading(Boolean(data.session))
      setLoading(false)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if ((event === 'INITIAL_SESSION' || event === 'SIGNED_IN') && new URLSearchParams(window.location.hash.slice(1)).get('type') === 'invite') setAcceptInvite(true)
      if (event === 'PASSWORD_RECOVERY') setResetPassword(true)
      const nextUserId = nextSession?.user.id ?? null
      const userChanged = nextUserId !== userIdRef.current
      userIdRef.current = nextUserId
      setSession(nextSession)
      if (userChanged) {
        setFamily(null)
        setFamilies([])
        setFamilyRequest(null)
        setIsSystemAdmin(false)
        setFamilyError('')
        setFamilyLoading(Boolean(nextSession))
      }
      setLoading(false)
    })
    return () => { active = false; subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    if (!supabase || !session?.user) { setFamily(null); return }
    let active = true
    setFamilyLoading(true)
    setFamilyError('')
    void (async () => {
      const [{ data: familyRows, error: familyError }, { data: adminFlag, error: adminError }] = await Promise.all([
        supabase.rpc('get_my_families'),
        supabase.rpc('is_mauli_system_admin'),
      ])
      if (!active) return
      if (familyError || adminError) { setFamilyError('Nepodarilo sa načítať rodiny a oprávnenia. Over migráciu v Supabase.'); setFamilyLoading(false); return }
      const available = (familyRows ?? []).map((row: { family_id: string; family_name: string }) => ({ id: row.family_id, name: row.family_name })) as Family[]
      setFamilies(available); setIsSystemAdmin(Boolean(adminFlag))
      if (available.length) {
        const key = `mauli.selected-family:${session.user.id}`
        const remembered = localStorage.getItem(key)
        const next = available.find((item) => item.id === remembered) ?? available[0]
        setFamily(next); setFamilyRequest(null); localStorage.setItem(key, next.id)
      } else {
        setFamily(null)
        const { data: request, error: requestError } = await supabase.from('family_creation_requests').select('id,family_name,status,created_at').eq('requested_by', session.user.id).order('created_at', { ascending: false }).limit(1).maybeSingle()
        if (!active) return
        if (requestError) { setFamilyError('Nepodarilo sa načítať stav žiadosti o domácnosť.'); setFamilyLoading(false); return }
        setFamilyRequest(request as FamilyRequest | null)
      }
      setFamilyLoading(false)
    })()
    return () => { active = false }
  }, [session?.user.id, refresh])

  const selectFamily = (id: string) => {
    const next = families.find((item) => item.id === id)
    if (!next || !session?.user.id) return
    setFamily(next)
    localStorage.setItem(`mauli.selected-family:${session.user.id}`, next.id)
  }
  const refreshFamilies = () => setRefresh((value) => value + 1)

  if (!supabase || new URLSearchParams(window.location.search).get('demo') === '1') return <>{children}</>
  if (loading) return <AuthFrame><p className="auth-copy">Overujem prihlásenie…</p></AuthFrame>
  if (!session) return <AuthFrame><SignIn onSignedIn={setSession} /></AuthFrame>
  if (resetPassword) return <AuthFrame><ResetPassword onComplete={() => { setResetPassword(false); setRefresh((value) => value + 1) }} /></AuthFrame>
  if (acceptInvite) return <AuthFrame><SetInitialPassword onComplete={() => { setAcceptInvite(false); setRefresh((value) => value + 1) }} /></AuthFrame>
  if (familyLoading) return <AuthFrame><p className="auth-copy">Načítavam rodinný priestor…</p></AuthFrame>
  if (familyError) return <AuthFrame><p className="auth-error" role="alert">{familyError}</p><button className="primary-button" type="button" onClick={() => setRefresh((value) => value + 1)}>Skúsiť znova</button></AuthFrame>
  if (!family && isSystemAdmin) return <CloudContext.Provider value={{ client: supabase, user: session.user, family: { id: '', name: 'Správa Mauli' }, families, isSystemAdmin, selectFamily, refreshFamilies }}>{children}</CloudContext.Provider>
  if (!family) return <AuthFrame><RequestFamily user={session.user} request={familyRequest} onRefresh={refreshFamilies} /></AuthFrame>
  return <CloudContext.Provider value={{ client: supabase, user: session.user, family, families, isSystemAdmin, selectFamily, refreshFamilies }}>{children}</CloudContext.Provider>
}

