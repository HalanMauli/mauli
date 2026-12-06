import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

type Family = { id: string; name: string }
type CloudSession = { client: NonNullable<typeof supabase>; user: User; family: Family }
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

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    const data = new FormData(event.currentTarget)
    try {
      const { data: result, error: signInError } = await supabase.auth.signInWithPassword({
        email: String(data.get('email') ?? '').trim(),
        password: String(data.get('password') ?? ''),
      })
      if (signInError) setError('Prihlásenie sa nepodarilo. Skontroluj e-mail a heslo.')
      else if (result.session) onSignedIn(result.session)
    } catch {
      setError('Supabase momentálne neodpovedá. Skontroluj pripojenie a skús to znova.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <p className="auth-eyebrow">RODINNÝ PRIESTOR</p><h1>Prihlásenie do Mauli</h1>
    <p className="auth-copy">Prihlás sa účtom vytvoreným pre tento Supabase projekt.</p>
    <form className="auth-form" onSubmit={submit}>
      <label>E-mail<input name="email" type="email" autoComplete="username" required /></label>
      <label>Heslo<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Prihlasujem…' : 'Prihlásiť sa'}</button>
    </form>
    <a className="secondary-button demo-entry" href="?demo=1">Vyskúšať ukážku bez prihlásenia</a>
    <p className="auth-note">Registrácia je zatvorená. Účty členov sa pridajú cez pozývací postup v ďalšej etape.</p>
  </>
}

function CreateFamily({ user, onCreated }: { user: User; onCreated: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim()
    try {
      const { error: createError } = await supabase.rpc('create_my_first_family', { p_name: name })
      if (createError) setError('Rodinný priestor sa nepodarilo vytvoriť. Skontroluj, či je databázová migrácia nasadená.')
      else onCreated()
    } catch {
      setError('Supabase momentálne neodpovedá. Skontroluj pripojenie a skús to znova.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <p className="auth-eyebrow">ÚČET {user.email}</p><h1>Vytvor rodinný priestor</h1>
    <p className="auth-copy">Vznikne súkromný priestor pre údaje tvojej domácnosti.</p>
    <form className="auth-form" onSubmit={submit}>
      <label>Názov domácnosti<input name="name" type="text" maxLength={120} placeholder="Napríklad Halanovci" required /></label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Vytváram…' : 'Vytvoriť priestor'}</button>
    </form>
    <button className="text-button auth-signout" type="button" onClick={() => void supabase?.auth.signOut()}>Odhlásiť sa</button>
  </>
}

export function CloudGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [family, setFamily] = useState<Family | null>(null)
  const [familyLoading, setFamilyLoading] = useState(false)
  const [familyError, setFamilyError] = useState('')
  const [refresh, setRefresh] = useState(0)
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
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      const nextUserId = nextSession?.user.id ?? null
      const userChanged = nextUserId !== userIdRef.current
      userIdRef.current = nextUserId
      setSession(nextSession)
      if (userChanged) {
        setFamily(null)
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
    void supabase.from('families').select('id,name').limit(1).maybeSingle().then(({ data, error }) => {
      if (!active) return
      if (error) setFamilyError('Nepodarilo sa načítať rodinný priestor. Over databázovú migráciu a RLS politiky.')
      setFamily(data as Family | null)
      setFamilyLoading(false)
    })
    return () => { active = false }
  }, [session?.user.id, refresh])

  if (!supabase || new URLSearchParams(window.location.search).get('demo') === '1') return <>{children}</>
  if (loading) return <AuthFrame><p className="auth-copy">Overujem prihlásenie…</p></AuthFrame>
  if (!session) return <AuthFrame><SignIn onSignedIn={setSession} /></AuthFrame>
  if (familyLoading) return <AuthFrame><p className="auth-copy">Načítavam rodinný priestor…</p></AuthFrame>
  if (familyError) return <AuthFrame><p className="auth-error" role="alert">{familyError}</p><button className="primary-button" type="button" onClick={() => setRefresh((value) => value + 1)}>Skúsiť znova</button></AuthFrame>
  if (!family) return <AuthFrame><CreateFamily user={session.user} onCreated={() => setRefresh((value) => value + 1)} /></AuthFrame>
  return <CloudContext.Provider value={{ client: supabase, user: session.user, family }}>{children}</CloudContext.Provider>
}


