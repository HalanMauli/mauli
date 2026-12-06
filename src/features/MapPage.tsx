import { useEffect, useState, type FormEvent, type MouseEvent } from 'react'
import { useCloudSession } from '../components/CloudGate'

type Plan = { id: string; floor_label: string; stored_file_id: string; object_path: string; url: string; image_width: number | null; image_height: number | null }
type Marker = { id: string; property_plan_id: string; x_fraction: number; y_fraction: number; label: string }
const floors = ['1. NP', '2. NP']

export default function MapPage() {
  const cloud = useCloudSession()
  const [propertyId, setPropertyId] = useState('')
  const [plans, setPlans] = useState<Plan[]>([])
  const [markers, setMarkers] = useState<Marker[]>([])
  const [floor, setFloor] = useState(floors[0])
  const [pendingPoint, setPendingPoint] = useState<{ x: number; y: number } | null>(null)
  const [demoUrl, setDemoUrl] = useState('')
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!cloud) return
    let active = true
    void (async () => {
      const property = await cloud.client.from('properties').select('id').eq('family_id', cloud.family.id).limit(1).maybeSingle()
      if (property.error) throw property.error
      if (!property.data) { if (active) setPropertyId(''); return }
      const [plansResult, markersResult] = await Promise.all([
        cloud.client.from('property_plans').select('id,floor_label,stored_file_id,image_width,image_height,stored_files(object_path)').eq('family_id', cloud.family.id).eq('property_id', property.data.id).order('created_at'),
        cloud.client.from('property_plan_markers').select('id,property_plan_id,x_fraction,y_fraction,label').eq('family_id', cloud.family.id).eq('property_id', property.data.id),
      ])
      if (plansResult.error) throw plansResult.error
      if (markersResult.error) throw markersResult.error
      const hydrated = await Promise.all((plansResult.data ?? []).map(async (item) => {
        const fileRow = Array.isArray(item.stored_files) ? item.stored_files[0] : item.stored_files
        const path = fileRow?.object_path ?? ''
        const signed = path ? await cloud.client.storage.from('family-private').createSignedUrl(path, 300) : { data: null, error: null }
        if (signed.error) throw signed.error
        return { ...item, object_path: path, url: signed.data?.signedUrl ?? '' } as Plan
      }))
      if (!active) return
      setPropertyId(property.data.id); setPlans(hydrated); setMarkers((markersResult.data ?? []) as Marker[])
    })().catch(() => { if (active) setError('Pôdorys sa nepodarilo načítať. Over súkromný Storage bucket a oprávnenia.') })
    return () => { active = false }
  }, [cloud?.family.id])

  const current = plans.find((plan) => plan.floor_label === floor)
  const currentMarkers = markers.filter((marker) => marker.property_plan_id === current?.id)

  const upload = async (selected: File | null) => {
    setError(''); setMessage('')
    if (!selected) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(selected.type) || selected.size > 20 * 1024 * 1024) { setError('Vyber PNG, JPEG alebo WebP do 20 MB.'); return }
    if (!cloud) { const url = URL.createObjectURL(selected); setDemoUrl(url); setMessage('Ukážkový pôdorys zobrazený iba v tomto prehliadači.') ; return }
    setBusy(true)
    try {
      let nextPropertyId = propertyId
      if (!nextPropertyId) {
        const created = await cloud.client.from('properties').insert({ family_id: cloud.family.id, name: 'Domov', property_type: 'house' }).select('id').single()
        if (created.error) throw created.error
        nextPropertyId = created.data.id; setPropertyId(nextPropertyId)
      }
      const ext = selected.type === 'image/png' ? 'png' : selected.type === 'image/webp' ? 'webp' : 'jpg'
      const path = `${cloud.family.id}/properties/${crypto.randomUUID()}.${ext}`
      const uploaded = await cloud.client.storage.from('family-private').upload(path, selected, { contentType: selected.type, upsert: false })
      if (uploaded.error) throw uploaded.error
      const metadata = await cloud.client.from('stored_files').insert({ family_id: cloud.family.id, object_path: path, module_key: 'properties', purpose: 'floorplan', mime_type: selected.type, size_bytes: selected.size }).select('id').single()
      if (metadata.error) { await cloud.client.storage.from('family-private').remove([path]); throw metadata.error }
      const image = new Image(); const dimensions = await new Promise<{ width: number; height: number }>((resolve, reject) => { image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight }); image.onerror = reject; image.src = URL.createObjectURL(selected) })
      const createdPlan = await cloud.client.from('property_plans').insert({ family_id: cloud.family.id, property_id: nextPropertyId, stored_file_id: metadata.data.id, floor_label: floor, layer_name: 'default', version: (plans.filter((plan) => plan.floor_label === floor).length + 1), image_width: dimensions.width, image_height: dimensions.height }).select('id,floor_label,stored_file_id,image_width,image_height').single()
      if (createdPlan.error) throw createdPlan.error
      const signed = await cloud.client.storage.from('family-private').createSignedUrl(path, 300)
      if (signed.error) throw signed.error
      setPlans((items) => [...items.filter((plan) => plan.floor_label !== floor), { ...createdPlan.data, object_path: path, url: signed.data.signedUrl } as Plan])
      setMessage(`${floor} bol nahratý do súkromného úložiska rodiny.`)
    } catch { setError('Nahratie sa nepodarilo. Skontroluj súkromný bucket, rodinné oprávnenia a typ súboru.') }
    finally { setBusy(false) }
  }

  const addMarker = async (event: MouseEvent<HTMLDivElement>) => {
    if (!current) return
    const bounds = event.currentTarget.getBoundingClientRect()
    setPendingPoint({ x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)), y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)) })
  }
  const saveMarker = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!current || !pendingPoint || !label.trim()) return
    setBusy(true); setError('')
    try {
      const row = { id: crypto.randomUUID(), property_plan_id: current.id, x_fraction: pendingPoint.x, y_fraction: pendingPoint.y, label: label.trim() }
      if (cloud) {
        const saved = await cloud.client.from('property_plan_markers').insert({ family_id: cloud.family.id, property_id: propertyId, ...row }).select('id,property_plan_id,x_fraction,y_fraction,label').single()
        if (saved.error) throw saved.error
        row.id = saved.data.id
      }
      setMarkers((items) => [...items, row]); setPendingPoint(null); setLabel('')
    } catch { setError('Bod sa nepodarilo uložiť. Skontroluj oprávnenie na úpravu pôdorysu.') }
    finally { setBusy(false) }
  }

  return <>
    <header className="page-title"><div><p className="date-label">NEHNUTEĽNOSŤ</p><h1>Mapa domova</h1><p className="welcome-copy">Pôdorysy zostávajú v súkromnom úložisku a sú prístupné len členom rodiny.</p></div><span className="demo-label">{cloud ? 'SÚKROMNÉ' : 'UKÁŽKA'}</span></header>
    {error && <p className="auth-error" role="alert">{error}</p>}{message && <p className="notice-message" role="status">{message}</p>}
    <div className="floor-tabs" role="tablist" aria-label="Poschodie">{floors.map((name) => <button key={name} type="button" role="tab" aria-selected={floor === name} className={floor === name ? 'floor-tab floor-tab--active' : 'floor-tab'} onClick={() => { setFloor(name); setPendingPoint(null); setDemoUrl('') }}>{name}</button>)}</div>
    <div className="map-layout">
      <section className="card floor-plan"><div className="section-heading"><h2>Dom · {floor}</h2><span className="demo-label">{current || demoUrl ? 'PÔDORYS' : 'BEZ PLÁNU'}</span></div>
        {(current?.url || demoUrl) ? <div className="plan-image-wrap" onClick={(event) => void addMarker(event)} role="button" tabIndex={0} aria-label="Kliknutím pridaj bod do pôdorysu"><img className="plan-image" src={current?.url ?? demoUrl} alt={`Súkromný pôdorys ${floor}`} />{currentMarkers.map((marker) => <span className="plan-marker" key={marker.id} style={{ left: `${Number(marker.x_fraction) * 100}%`, top: `${Number(marker.y_fraction) * 100}%` }} title={marker.label}>{marker.label}</span>)}</div> : <div className="plan-empty"><span>⌂</span><strong>Pôdorys {floor} ešte nie je nahratý</strong><small>Vyber súbor z počítača. Zverejnená stránka ho uloží len do súkromného rodinného úložiska.</small></div>}
        <label className="upload-plan">{busy ? 'Nahrávam pôdorys…' : `Nahrať pôdorys ${floor}`}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void upload(event.target.files?.[0] ?? null)} disabled={busy} /></label>
        {(current || demoUrl) && <p className="card-footnote">Kliknutím na pôdorys pridaj označený bod. Obrázok sa nikdy nepridáva do verejného GitHub repozitára.</p>}
      </section>
      <aside className="card room-detail"><p className="date-label">MIESTNOSTI A BODY</p><h2>{currentMarkers.length ? `${currentMarkers.length} označené miesta` : 'Zatiaľ bez bodov'}</h2>{currentMarkers.map((marker) => <div className="reading-row" key={marker.id}><span>{marker.label}</span><small>{Math.round(Number(marker.x_fraction) * 100)} %, {Math.round(Number(marker.y_fraction) * 100)} %</small></div>)}{pendingPoint && <form className="marker-form" onSubmit={saveMarker}><label>Názov bodu<input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Napríklad vodomer" maxLength={120} required autoFocus /></label><div><button className="primary-button" disabled={busy}>Uložiť bod</button><button type="button" className="text-button" onClick={() => setPendingPoint(null)}>Zrušiť</button></div></form>}<small>Posuň plán po kliknutí na bod, ktorý chceš označiť.</small></aside>
    </div>
  </>
}

