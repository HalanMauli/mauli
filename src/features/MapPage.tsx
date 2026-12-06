import { useEffect, useState, type FormEvent, type MouseEvent } from 'react'
import { useCloudSession } from '../components/CloudGate'

type Area = { id: string; name: string; area_type: 'floor' | 'room' | 'outside' | 'other' }
type Plan = { id: string; area_id: string | null; floor_label: string; stored_file_id: string; object_path: string; url: string; image_width: number | null; image_height: number | null }
type Marker = { id: string; property_plan_id: string; x_fraction: number; y_fraction: number; label: string }
const areaTypes: { value: Area['area_type']; label: string }[] = [{ value: 'other', label: 'Celý dom / objekt' }, { value: 'floor', label: 'Podlažie' }, { value: 'room', label: 'Miestnosť' }, { value: 'outside', label: 'Exteriér' }]

export default function MapPage() {
  const cloud = useCloudSession()
  const [propertyId, setPropertyId] = useState('')
  const [areas, setAreas] = useState<Area[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [markers, setMarkers] = useState<Marker[]>([])
  const [areaId, setAreaId] = useState('')
  const [areaName, setAreaName] = useState('')
  const [areaType, setAreaType] = useState<Area['area_type']>('floor')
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
      if (!property.data) { if (active) { setPropertyId(''); setAreas([]); setPlans([]); setMarkers([]) }; return }
      const [areasResult, plansResult, markersResult] = await Promise.all([
        cloud.client.from('property_areas').select('id,name,area_type').eq('family_id', cloud.family.id).eq('property_id', property.data.id).order('created_at'),
        cloud.client.from('property_plans').select('id,area_id,floor_label,stored_file_id,image_width,image_height,stored_files(object_path)').eq('family_id', cloud.family.id).eq('property_id', property.data.id).order('created_at'),
        cloud.client.from('property_plan_markers').select('id,property_plan_id,x_fraction,y_fraction,label').eq('family_id', cloud.family.id).eq('property_id', property.data.id),
      ])
      if (areasResult.error) throw areasResult.error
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
      const loadedAreas = (areasResult.data ?? []) as Area[]
      const legacyAreas = hydrated.filter((plan) => !plan.area_id && !loadedAreas.some((area) => area.name === plan.floor_label)).map((plan) => ({ id: `legacy:${plan.floor_label}`, name: plan.floor_label, area_type: 'floor' as const }))
      setPropertyId(property.data.id); setAreas([...loadedAreas, ...legacyAreas]); setPlans(hydrated); setMarkers((markersResult.data ?? []) as Marker[])
      setAreaId((prev) => prev || (areasResult.data?.[0]?.id ?? ''))
    })().catch(() => { if (active) setError('Pôdorys alebo miestnosti sa nepodarilo načítať. Over oprávnenia a súkromné úložisko.') })
    return () => { active = false }
  }, [cloud?.family.id])

  const currentArea = areas.find((area) => area.id === areaId)
  const areaLabel = currentArea?.name ?? areaName.trim() ?? 'Domov'
  const isLegacyArea = Boolean(currentArea?.id.startsWith('legacy:'))
  const current = plans.find((plan) => currentArea ? (plan.area_id === currentArea.id || (isLegacyArea && !plan.area_id && plan.floor_label === currentArea.name)) : plan.floor_label === areaLabel)
  const currentMarkers = markers.filter((marker) => marker.property_plan_id === current?.id)

  const addArea = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const name = areaName.trim()
    if (!name) return
    setError(''); setMessage(''); setBusy(true)
    try {
      if (!cloud) {
        const local = { id: crypto.randomUUID(), name, area_type: areaType } as Area
        setAreas((items) => [...items, local]); setAreaId(local.id); setAreaName(''); setMessage(`Priestor „${name}“ je pripravený.`); return
      }
      let nextPropertyId = propertyId
      if (!nextPropertyId) {
        const created = await cloud.client.from('properties').insert({ family_id: cloud.family.id, name: 'Domov', property_type: 'house' }).select('id').single()
        if (created.error) throw created.error
        nextPropertyId = created.data.id; setPropertyId(nextPropertyId)
      }
      const createdArea = await cloud.client.from('property_areas').insert({ family_id: cloud.family.id, property_id: nextPropertyId, name, area_type: areaType }).select('id,name,area_type').single()
      if (createdArea.error) throw createdArea.error
      setAreas((items) => [...items, createdArea.data as Area]); setAreaId(createdArea.data.id); setAreaName(''); setMessage(`Priestor „${name}“ je uložený.`)
    } catch { setError('Priestor sa nepodarilo vytvoriť. Skontroluj oprávnenie na vytváranie nehnuteľnosti.') }
    finally { setBusy(false) }
  }

  const upload = async (selected: File | null) => {
    setError(''); setMessage('')
    if (!selected) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(selected.type) || selected.size > 20 * 1024 * 1024) { setError('Vyber PNG, JPEG alebo WebP do 20 MB.'); return }
    if (!cloud) { setDemoUrl(URL.createObjectURL(selected)); setMessage('Ukážkový pôdorys zobrazený iba v tomto prehliadači.'); return }
    if (!propertyId || !currentArea) { setError('Najprv vytvor a vyber priestor, ku ktorému patrí tento pôdorys.'); return }
    setBusy(true)
    try {
      const ext = selected.type === 'image/png' ? 'png' : selected.type === 'image/webp' ? 'webp' : 'jpg'
      const path = `${cloud.family.id}/properties/${crypto.randomUUID()}.${ext}`
      const uploaded = await cloud.client.storage.from('family-private').upload(path, selected, { contentType: selected.type, upsert: false })
      if (uploaded.error) throw uploaded.error
      const metadata = await cloud.client.from('stored_files').insert({ family_id: cloud.family.id, object_path: path, module_key: 'properties', purpose: 'floorplan', mime_type: selected.type, size_bytes: selected.size }).select('id').single()
      if (metadata.error) { await cloud.client.storage.from('family-private').remove([path]); throw metadata.error }
      const image = new Image(); const dimensions = await new Promise<{ width: number; height: number }>((resolve, reject) => { image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight }); image.onerror = reject; image.src = URL.createObjectURL(selected) })
      let uploadArea = currentArea
      if (currentArea.id.startsWith('legacy:')) {
        const area = await cloud.client.from('property_areas').insert({ family_id: cloud.family.id, property_id: propertyId, name: currentArea.name, area_type: currentArea.area_type }).select('id,name,area_type').single()
        if (area.error) throw area.error
        uploadArea = area.data as Area; setAreas((items) => items.map((item) => item.id === currentArea.id ? uploadArea : item)); setAreaId(uploadArea.id)
      }
      const createdPlan = await cloud.client.from('property_plans').insert({ family_id: cloud.family.id, property_id: propertyId, area_id: uploadArea.id, stored_file_id: metadata.data.id, floor_label: uploadArea.name, layer_name: 'default', version: (plans.length + 1), image_width: dimensions.width, image_height: dimensions.height }).select('id,area_id,floor_label,stored_file_id,image_width,image_height').single()
      if (createdPlan.error) throw createdPlan.error
      const signed = await cloud.client.storage.from('family-private').createSignedUrl(path, 300)
      if (signed.error) throw signed.error
      setPlans((items) => [...items.filter((plan) => plan.area_id !== uploadArea.id && !(isLegacyArea && !plan.area_id && plan.floor_label === uploadArea.name)), { ...createdPlan.data, object_path: path, url: signed.data.signedUrl } as Plan])
      setMessage(`Pôdorys pre „${currentArea.name}“ je uložený v súkromnom úložisku.`)
    } catch { setError('Nahratie sa nepodarilo. Skontroluj súkromný bucket a oprávnenia.') }
    finally { setBusy(false) }
  }

  const addMarker = (event: MouseEvent<HTMLDivElement>) => {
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
        const saved = await cloud.client.from('property_plan_markers').insert({ family_id: cloud.family.id, property_id: propertyId, area_id: current.area_id, ...row }).select('id,property_plan_id,x_fraction,y_fraction,label').single()
        if (saved.error) throw saved.error
        row.id = saved.data.id
      }
      setMarkers((items) => [...items, row]); setPendingPoint(null); setLabel('')
    } catch { setError('Bod sa nepodarilo uložiť. Potrebuješ oprávnenie na vytváranie alebo úpravu pôdorysov.') }
    finally { setBusy(false) }
  }
  const deletePlan = async () => {
    if (!cloud || !current) { setDemoUrl(''); return }
    if (!window.confirm(`Naozaj vymazať pôdorys „${current.floor_label}“ aj všetky jeho označené body?`)) return
    setBusy(true); setError(''); setMessage('')
    try {
      const removedPlan = await cloud.client.from('property_plans').delete().eq('family_id', cloud.family.id).eq('id', current.id).select('stored_file_id').single()
      if (removedPlan.error) throw removedPlan.error
      const removedFile = await cloud.client.from('stored_files').delete().eq('family_id', cloud.family.id).eq('id', removedPlan.data.stored_file_id).select('object_path').single()
      if (removedFile.error) throw removedFile.error
      const storageResult = await cloud.client.storage.from('family-private').remove([removedFile.data.object_path])
      if (storageResult.error) throw storageResult.error
      setPlans((items) => items.filter((plan) => plan.id !== current.id)); setMarkers((items) => items.filter((marker) => marker.property_plan_id !== current.id)); setPendingPoint(null); setMessage('Pôdorys aj označené body boli vymazané.')
    } catch { setError('Pôdorys sa nepodarilo úplne vymazať. Over oprávnenie properties.delete a skús to znova.') }
    finally { setBusy(false) }
  }

  return <>
    <header className="page-title"><div><p className="date-label">NEHNUTEĽNOSŤ</p><h1>Mapa domova</h1><p className="welcome-copy">Vytvor si ľubovoľné priestory – celý dom, podlažie, miestnosť aj exteriér.</p></div><span className="demo-label">{cloud ? 'SÚKROMNÉ' : 'UKÁŽKA'}</span></header>
    {error && <p className="auth-error" role="alert">{error}</p>}{message && <p className="notice-message" role="status">{message}</p>}
    <section className="card area-manager"><form className="area-create-form" onSubmit={addArea}><label>Názov priestoru<input value={areaName} onChange={(event) => setAreaName(event.target.value)} placeholder="Napríklad Celý dom, 1. NP, Kuchyňa" maxLength={120} required /></label><label>Typ<select value={areaType} onChange={(event) => setAreaType(event.target.value as Area['area_type'])}>{areaTypes.map((type) => <option value={type.value} key={type.value}>{type.label}</option>)}</select></label><button className="primary-button" disabled={busy}>{busy ? 'Ukladám…' : 'Pridať priestor'}</button></form></section>
    {areas.length > 0 && <div className="floor-tabs" role="tablist" aria-label="Priestory">{areas.map((area) => <button key={area.id} type="button" role="tab" aria-selected={areaId === area.id} className={areaId === area.id ? 'floor-tab floor-tab--active' : 'floor-tab'} onClick={() => { setAreaId(area.id); setPendingPoint(null); setDemoUrl('') }}>{area.name}</button>)}</div>}
    <div className="map-layout">
      <section className="card floor-plan"><div className="section-heading"><h2>{currentArea?.name ?? 'Vyber priestor'}</h2><span className="demo-label">{current || demoUrl ? 'PÔDORYS' : 'BEZ PLÁNU'}</span></div>
        {(current?.url || demoUrl) ? <div className="plan-image-wrap" onClick={addMarker} role="button" tabIndex={0} aria-label="Kliknutím pridaj bod do pôdorysu"><img className="plan-image" src={current?.url ?? demoUrl} alt={`Pôdorys ${currentArea?.name ?? ''}`} />{currentMarkers.map((marker) => <span className="plan-marker" key={marker.id} style={{ left: `${Number(marker.x_fraction) * 100}%`, top: `${Number(marker.y_fraction) * 100}%` }} title={marker.label}>{marker.label}</span>)}</div> : <div className="plan-empty"><span>⌂</span><strong>{currentArea ? `Pôdorys pre „${currentArea.name}“ ešte nie je nahratý` : 'Najprv pridaj vlastný priestor'}</strong><small>Obrázok sa uloží iba do súkromného rodinného úložiska.</small></div>}
        <label className="upload-plan">{busy ? 'Nahrávam pôdorys…' : `Nahrať pôdorys${currentArea ? ` · ${currentArea.name}` : ''}`}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void upload(event.target.files?.[0] ?? null)} disabled={busy || (!currentArea && Boolean(cloud))} /></label>
        {current && <button className="text-button danger-text plan-delete-button" type="button" onClick={() => void deletePlan()} disabled={busy}>Vymazať tento pôdorys</button>}
        {(current || demoUrl) && <p className="card-footnote">Kliknutím na pôdorys pridaj označený bod. Obrázok sa nepridáva do verejného repozitára.</p>}
      </section>
      <aside className="card room-detail"><p className="date-label">MIESTNOSTI A BODY</p><h2>{currentMarkers.length ? `${currentMarkers.length} označené miesta` : 'Zatiaľ bez bodov'}</h2>{currentMarkers.map((marker) => <div className="reading-row" key={marker.id}><span>{marker.label}</span><small>{Math.round(Number(marker.x_fraction) * 100)} %, {Math.round(Number(marker.y_fraction) * 100)} %</small></div>)}{pendingPoint && <form className="marker-form" onSubmit={saveMarker}><label>Názov bodu<input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Napríklad vodomer" maxLength={120} required autoFocus /></label><div><button className="primary-button" disabled={busy}>Uložiť bod</button><button type="button" className="text-button" onClick={() => setPendingPoint(null)}>Zrušiť</button></div></form>}<small>Klikni na miesto na pláne, ktoré chceš označiť.</small></aside>
    </div>
  </>
}

