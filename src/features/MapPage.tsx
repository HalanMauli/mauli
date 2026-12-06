import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { useCloudSession } from '../components/CloudGate'

type Area = { id: string; name: string; area_type: 'floor' | 'room' | 'outside' | 'other' }
type Plan = { id: string; area_id: string | null; floor_label: string; stored_file_id: string; object_path: string; url: string; image_width: number | null; image_height: number | null; version?: number }
type Marker = { id: string; property_plan_id: string; x_fraction: number; y_fraction: number; label: string }
type Point = { x: number; y: number }
type Wall = { from: Point; to: Point }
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
  const [editingMarkerId, setEditingMarkerId] = useState('')
  const [selectedMarkerId, setSelectedMarkerId] = useState('')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [panMode, setPanMode] = useState(false)
  const [panStart, setPanStart] = useState<{ pointerX: number; pointerY: number; x: number; y: number } | null>(null)
  const suppressMapClick = useRef(false)
  const [drawing, setDrawing] = useState(false)
  const [walls, setWalls] = useState<Wall[]>([])
  const [lineStart, setLineStart] = useState<Point | null>(null)
  const [linePreview, setLinePreview] = useState<Point | null>(null)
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
        cloud.client.from('property_plans').select('id,area_id,floor_label,stored_file_id,image_width,image_height,version,stored_files(object_path)').eq('family_id', cloud.family.id).eq('property_id', property.data.id).order('created_at', { ascending: false }),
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
      const legacyLabels = [...new Set(hydrated.filter((plan) => !plan.area_id && !loadedAreas.some((area) => area.name === plan.floor_label)).map((plan) => plan.floor_label))]
      const legacyAreas = legacyLabels.map((name) => ({ id: `legacy:${name}`, name, area_type: 'floor' as const }))
      setPropertyId(property.data.id); setAreas([...loadedAreas, ...legacyAreas]); setPlans(hydrated); setMarkers((markersResult.data ?? []) as Marker[])
      setAreaId((prev) => prev || (areasResult.data?.[0]?.id ?? ''))
    })().catch(() => { if (active) setError('Pôdorys alebo miestnosti sa nepodarilo načítať. Over oprávnenia a súkromné úložisko.') })
    return () => { active = false }
  }, [cloud?.family.id])

  const currentArea = areas.find((area) => area.id === areaId)
  const areaLabel = currentArea?.name ?? areaName.trim() ?? 'Domov'
  const isLegacyArea = Boolean(currentArea?.id.startsWith('legacy:'))
  const current = plans.find((plan) => currentArea ? (plan.area_id === currentArea.id || (isLegacyArea && !plan.area_id && plan.floor_label === currentArea.name)) : plan.floor_label === areaLabel)
  const drawingViewWidth = current?.image_width && current.image_height ? Math.round(current.image_width / current.image_height * 700) : 1000
  const currentMarkers = markers.filter((marker) => marker.property_plan_id === current?.id)
  const selectedMarker = currentMarkers.find((marker) => marker.id === selectedMarkerId)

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
    let uploadedPath = ''
    let uploadedFileId = ''
    let planSaved = false
    try {
      const image = new Image()
      const imageUrl = URL.createObjectURL(selected)
      image.src = imageUrl
      const dimensions = await new Promise<{ width: number; height: number }>((resolve, reject) => { image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight }); image.onerror = reject })
      URL.revokeObjectURL(imageUrl)
      const ext = selected.type === 'image/png' ? 'png' : selected.type === 'image/webp' ? 'webp' : 'jpg'
      const path = `${cloud.family.id}/properties/${crypto.randomUUID()}.${ext}`
      const uploaded = await cloud.client.storage.from('family-private').upload(path, selected, { contentType: selected.type, upsert: false })
      if (uploaded.error) throw uploaded.error
      uploadedPath = path
      const metadata = await cloud.client.from('stored_files').insert({ family_id: cloud.family.id, object_path: path, module_key: 'properties', purpose: 'floorplan', mime_type: selected.type, size_bytes: selected.size }).select('id').single()
      if (metadata.error) throw metadata.error
      uploadedFileId = metadata.data.id
      let uploadArea = currentArea
      if (currentArea.id.startsWith('legacy:')) {
        const area = await cloud.client.from('property_areas').insert({ family_id: cloud.family.id, property_id: propertyId, name: currentArea.name, area_type: currentArea.area_type }).select('id,name,area_type').single()
        if (area.error) throw area.error
        uploadArea = area.data as Area; setAreas((items) => items.map((item) => item.id === currentArea.id ? uploadArea : item)); setAreaId(uploadArea.id)
      }
      const nextVersion = Math.max(0, ...plans.filter((plan) => plan.area_id === uploadArea.id || (isLegacyArea && !plan.area_id && plan.floor_label === uploadArea.name)).map((plan) => plan.version ?? 0)) + 1
      const signed = await cloud.client.storage.from('family-private').createSignedUrl(path, 300)
      if (signed.error) throw signed.error
      const planResult = current
        ? await cloud.client.from('property_plans').update({ stored_file_id: metadata.data.id, floor_label: uploadArea.name, version: nextVersion, image_width: dimensions.width, image_height: dimensions.height }).eq('family_id', cloud.family.id).eq('id', current.id).select('id,area_id,floor_label,stored_file_id,image_width,image_height,version').single()
        : await cloud.client.from('property_plans').insert({ family_id: cloud.family.id, property_id: propertyId, area_id: uploadArea.id, stored_file_id: metadata.data.id, floor_label: uploadArea.name, layer_name: 'default', version: nextVersion, image_width: dimensions.width, image_height: dimensions.height }).select('id,area_id,floor_label,stored_file_id,image_width,image_height,version').single()
      if (planResult.error) throw planResult.error
      planSaved = true
      const nextPlan = { ...planResult.data, object_path: path, url: signed.data.signedUrl } as Plan
      setPlans((items) => [...items.filter((plan) => plan.id !== nextPlan.id && plan.area_id !== uploadArea.id && !(isLegacyArea && !plan.area_id && plan.floor_label === uploadArea.name)), nextPlan])
      if (current?.stored_file_id) {
        const oldFile = await cloud.client.from('stored_files').delete().eq('family_id', cloud.family.id).eq('id', current.stored_file_id).select('object_path').maybeSingle()
        if (!oldFile.error && oldFile.data?.object_path) await cloud.client.storage.from('family-private').remove([oldFile.data.object_path])
      }
      setMessage(current ? `Podklad pôdorysu „${currentArea.name}“ bol aktualizovaný. Označené body zostali zachované.` : `Pôdorys pre „${currentArea.name}“ je uložený v súkromnom úložisku.`)
    } catch (err) {
      if (!planSaved) {
        if (uploadedFileId) await cloud.client.from('stored_files').delete().eq('family_id', cloud.family.id).eq('id', uploadedFileId)
        if (uploadedPath) await cloud.client.storage.from('family-private').remove([uploadedPath])
      }
      const detail = err instanceof Error ? ` (${err.message})` : ''
      setError(`Nahratie alebo aktualizácia sa nepodarila. Skontroluj súkromný bucket a oprávnenia.${detail}`)
    }
    finally { setBusy(false) }
  }

  const addMarker = (event: MouseEvent<HTMLDivElement>) => {
    if (!current || panMode || drawing) return
    if (suppressMapClick.current) { suppressMapClick.current = false; return }
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - bounds.left - bounds.width / 2 - pan.x) / (bounds.width * zoom) + 0.5
    const y = (event.clientY - bounds.top - bounds.height / 2 - pan.y) / (bounds.height * zoom) + 0.5
    const point = { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) }
    setPendingPoint(point)
    if (editingMarkerId) setMessage('Kliknutím na pôdorys vyber novú polohu bodu.')
    else { setLabel(''); setSelectedMarkerId('') }
  }
  const saveMarker = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!current || !pendingPoint || !label.trim()) return
    setBusy(true); setError('')
    try {
      if (editingMarkerId) {
        const existing = currentMarkers.find((item) => item.id === editingMarkerId)
        if (!existing) throw new Error('Označený bod sa už nenašiel.')
        const row = { ...existing, x_fraction: pendingPoint.x, y_fraction: pendingPoint.y, label: label.trim() }
        if (cloud) {
          const saved = await cloud.client.from('property_plan_markers').update({ x_fraction: row.x_fraction, y_fraction: row.y_fraction, label: row.label }).eq('family_id', cloud.family.id).eq('id', row.id).select('id,property_plan_id,x_fraction,y_fraction,label').single()
          if (saved.error) throw saved.error
        }
        setMarkers((items) => items.map((item) => item.id === row.id ? row : item))
        setSelectedMarkerId(row.id); setMessage(`Bod „${row.label}“ bol upravený.`)
      } else {
        const row = { id: crypto.randomUUID(), property_plan_id: current.id, x_fraction: pendingPoint.x, y_fraction: pendingPoint.y, label: label.trim() }
        if (cloud) {
          const saved = await cloud.client.from('property_plan_markers').insert({ family_id: cloud.family.id, property_id: propertyId, area_id: current.area_id, property_plan_id: row.property_plan_id, x_fraction: row.x_fraction, y_fraction: row.y_fraction, label: row.label }).select('id,property_plan_id,x_fraction,y_fraction,label').single()
        if (saved.error) throw saved.error
        row.id = saved.data.id
        }
        setMarkers((items) => [...items, row]); setSelectedMarkerId(row.id); setMessage(`Bod „${row.label}“ bol uložený.`)
      }
      setPendingPoint(null); setEditingMarkerId(''); setLabel('')
    } catch (err) { const detail = err instanceof Error ? ` (${err.message})` : ''; setError(`Bod sa nepodarilo uložiť. Skontroluj oprávnenia a skús to znova.${detail}`) }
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
  const deleteArea = async () => {
    if (!currentArea) return
    const linkedPlans = plans.filter((plan) => plan.area_id === currentArea.id || (isLegacyArea && !plan.area_id && plan.floor_label === currentArea.name))
    const linkedPoints = markers.filter((marker) => linkedPlans.some((plan) => plan.id === marker.property_plan_id))
    const detail = linkedPlans.length ? ` Spolu s tým sa vymaže ${linkedPlans.length} pôdorys(y) a ${linkedPoints.length} označených bod(ov).` : ''
    if (!window.confirm(`Naozaj vymazať priestor „${currentArea.name}“?${detail}`)) return
    setBusy(true); setError(''); setMessage('')
    try {
      if (cloud) {
        for (const plan of linkedPlans) {
          const removedPlan = await cloud.client.from('property_plans').delete().eq('family_id', cloud.family.id).eq('id', plan.id).select('stored_file_id').single()
          if (removedPlan.error) throw removedPlan.error
          const removedFile = await cloud.client.from('stored_files').delete().eq('family_id', cloud.family.id).eq('id', removedPlan.data.stored_file_id).select('object_path').single()
          if (removedFile.error) throw removedFile.error
          const storageResult = await cloud.client.storage.from('family-private').remove([removedFile.data.object_path])
          if (storageResult.error) throw storageResult.error
        }
        if (!isLegacyArea) {
          const removedArea = await cloud.client.from('property_areas').delete().eq('family_id', cloud.family.id).eq('property_id', propertyId).eq('id', currentArea.id)
          if (removedArea.error) throw removedArea.error
        }
      }
      setPlans((items) => items.filter((plan) => !linkedPlans.some((linked) => linked.id === plan.id)))
      setMarkers((items) => items.filter((marker) => !linkedPoints.some((linked) => linked.id === marker.id)))
      const remaining = areas.filter((area) => area.id !== currentArea.id)
      setAreas(remaining); setAreaId(remaining[0]?.id ?? ''); setPendingPoint(null); setDemoUrl(''); setDrawing(false)
      setMessage(`Priestor „${currentArea.name}“ bol vymazaný${detail ? ' spolu s pôdorysom a bodmi' : ''}.`)
    } catch (err) {
      const detailError = err instanceof Error ? ` (${err.message})` : ''
      setError(`Priestor sa nepodarilo úplne vymazať. Over oprávnenie properties.delete.${detailError}`)
    }
    finally { setBusy(false) }
  }
  const deleteMarker = async (marker: Marker) => {
    if (!window.confirm(`Naozaj vymazať bod „${marker.label}“?`)) return
    setBusy(true); setError(''); setMessage('')
    try {
      if (cloud) {
        const removed = await cloud.client.from('property_plan_markers').delete().eq('family_id', cloud.family.id).eq('id', marker.id)
        if (removed.error) throw removed.error
      }
      setMarkers((items) => items.filter((item) => item.id !== marker.id)); setSelectedMarkerId((id) => id === marker.id ? '' : id); setMessage(`Bod „${marker.label}“ bol vymazaný.`)
    } catch (err) {
      const detailError = err instanceof Error ? ` (${err.message})` : ''
      setError(`Bod sa nepodarilo vymazať. Over oprávnenie properties.delete.${detailError}`)
    }
    finally { setBusy(false) }
  }
  const beginMarkerEdit = (marker: Marker) => { setEditingMarkerId(marker.id); setSelectedMarkerId(marker.id); setPendingPoint({ x: Number(marker.x_fraction), y: Number(marker.y_fraction) }); setLabel(marker.label); setMessage('Uprav názov alebo klikni na plán na zmenu polohy.') }
  const beginPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!panMode || zoom <= 1) return
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId)
    setPanStart({ pointerX: event.clientX, pointerY: event.clientY, x: pan.x, y: pan.y })
  }
  const movePan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!panStart) return
    const dx = event.clientX - panStart.pointerX; const dy = event.clientY - panStart.pointerY
    if (Math.abs(dx) + Math.abs(dy) > 3) suppressMapClick.current = true
    setPan({ x: panStart.x + dx, y: panStart.y + dy })
  }
  const endPan = () => setPanStart(null)
  const changeZoom = (change: number) => { setZoom((value) => { const next = Math.max(1, Math.min(4, value + change)); if (next === 1) setPan({ x: 0, y: 0 }); return next }) }
  const resetPlanView = () => { setZoom(1); setPan({ x: 0, y: 0 }); setPanMode(false) }
  const pointFromSvg = (event: ReactPointerEvent<SVGSVGElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: Math.max(0, Math.min(drawingViewWidth, (event.clientX - rect.left) / rect.width * drawingViewWidth)), y: Math.max(0, Math.min(700, (event.clientY - rect.top) / rect.height * 700)) }
  }
  const drawClick = (event: React.PointerEvent<SVGSVGElement>) => {
    const point = pointFromSvg(event)
    if (!lineStart) { setLineStart(point); setLinePreview(point) }
    else { setWalls((items) => [...items, { from: lineStart, to: point }]); setLineStart(null); setLinePreview(null) }
  }
  const saveDrawing = async () => {
    if (!walls.length || !currentArea) return
    const outputWidth = 1200; const outputHeight = Math.round(outputWidth * 700 / drawingViewWidth)
    const lineSvg = walls.map((line) => `<line x1="${line.from.x}" y1="${line.from.y}" x2="${line.to.x}" y2="${line.to.y}" stroke="#34402f" stroke-width="8" stroke-linecap="square"/>`).join('')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${outputWidth}" height="${outputHeight}" viewBox="0 0 ${drawingViewWidth} 700"><rect width="${drawingViewWidth}" height="700" fill="#fff"/><defs><pattern id="grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M 25 0 L 0 0 0 25" fill="none" stroke="#e9ede4" stroke-width="1"/></pattern></defs><rect width="${drawingViewWidth}" height="700" fill="url(#grid)"/>${lineSvg}</svg>`
    try {
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
      const image = new Image(); image.src = url; await image.decode()
      const canvas = document.createElement('canvas'); canvas.width = outputWidth; canvas.height = outputHeight
      const context = canvas.getContext('2d'); if (!context) throw new Error('Canvas nie je dostupný')
      context.drawImage(image, 0, 0); URL.revokeObjectURL(url)
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error('PNG sa nepodarilo vytvoriť')), 'image/png'))
      await upload(new File([blob], `${currentArea.name}.png`, { type: 'image/png' }))
      setDrawing(false); setWalls([]); setLineStart(null)
    } catch { setError('Nakreslený pôdorys sa nepodarilo pripraviť. Skús to znova.') }
  }

  return <>
    <header className="page-title"><div><p className="date-label">NEHNUTEĽNOSŤ</p><h1>Mapa domova</h1><p className="welcome-copy">Vytvor si ľubovoľné priestory – celý dom, podlažie, miestnosť aj exteriér.</p></div><span className="demo-label">{cloud ? 'SÚKROMNÉ' : 'UKÁŽKA'}</span></header>
    {error && <p className="auth-error" role="alert">{error}</p>}{message && <p className="notice-message" role="status">{message}</p>}
    <section className="card area-manager"><form className="area-create-form" onSubmit={addArea}><label>Názov priestoru<input value={areaName} onChange={(event) => setAreaName(event.target.value)} placeholder="Napríklad Celý dom, 1. NP, Kuchyňa" maxLength={120} required /></label><label>Typ<select value={areaType} onChange={(event) => setAreaType(event.target.value as Area['area_type'])}>{areaTypes.map((type) => <option value={type.value} key={type.value}>{type.label}</option>)}</select></label><button className="primary-button" disabled={busy}>{busy ? 'Ukladám…' : 'Pridať priestor'}</button></form></section>
    {areas.length > 0 && <div className="floor-tabs" role="tablist" aria-label="Priestory">{areas.map((area) => <button key={area.id} type="button" role="tab" aria-selected={areaId === area.id} className={areaId === area.id ? 'floor-tab floor-tab--active' : 'floor-tab'} onClick={() => { setAreaId(area.id); setPendingPoint(null); setEditingMarkerId(''); setSelectedMarkerId(''); setDemoUrl(''); resetPlanView() }}>{area.name}</button>)}</div>}
    <div className="map-layout">
      <section className="card floor-plan"><div className="section-heading"><h2>{currentArea?.name ?? 'Vyber priestor'}</h2><span className="demo-label">{current || demoUrl ? 'PÔDORYS' : 'BEZ PLÁNU'}</span></div>
        {drawing && <div className="floor-drawing"><p className="card-subtitle">Klikni na začiatok a koniec každej rovnej steny. Plocha má rovnaký pomer strán a veľkosť ako náhľad pôdorysu.</p><div className="floor-drawing-stage" style={{ aspectRatio: `${drawingViewWidth} / 700` }}><svg className="floor-drawing-canvas" viewBox={`0 0 ${drawingViewWidth} 700`} onPointerDown={drawClick} onPointerMove={(event) => lineStart && setLinePreview(pointFromSvg(event))} role="application" aria-label="Kreslenie rovných stien"><defs><pattern id="draw-grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M 25 0 L 0 0 0 25" fill="none" stroke="#e1e7db" strokeWidth="1" /></pattern></defs><rect width={drawingViewWidth} height="700" fill="#fff" /><rect width={drawingViewWidth} height="700" fill="url(#draw-grid)" />{walls.map((line, index) => <line key={index} x1={line.from.x} y1={line.from.y} x2={line.to.x} y2={line.to.y} stroke="#34402f" strokeWidth="8" strokeLinecap="square" />)}{lineStart && <circle cx={lineStart.x} cy={lineStart.y} r="8" fill="#b9855c" />}{lineStart && linePreview && <line x1={lineStart.x} y1={lineStart.y} x2={linePreview.x} y2={linePreview.y} stroke="#71845d" strokeWidth="5" strokeDasharray="10 8" />}</svg></div><div className="drawing-controls"><span>{walls.length} stien · {lineStart ? 'vyber koniec steny' : 'vyber začiatok steny'}</span><button type="button" className="text-button" onClick={() => { setWalls((items) => items.slice(0, -1)); setLineStart(null) }} disabled={!walls.length}>Späť</button><button type="button" className="text-button" onClick={() => { setWalls([]); setLineStart(null) }} disabled={!walls.length}>Vymazať čiary</button><button type="button" className="primary-button" onClick={() => void saveDrawing()} disabled={busy || !walls.length}>{busy ? 'Ukladám…' : 'Uložiť pôdorys'}</button><button type="button" className="text-button" onClick={() => { setDrawing(false); setWalls([]); setLineStart(null) }}>Zrušiť</button></div></div>}
        {(current?.url || demoUrl) ? <>
          <div className="plan-view-controls" aria-label="Ovládanie pôdorysu">
            <button type="button" className="secondary-button" onClick={() => changeZoom(-0.25)} disabled={zoom <= 1} aria-label="Oddialiť pôdorys">−</button><span>{Math.round(zoom * 100)} %</span><button type="button" className="secondary-button" onClick={() => changeZoom(0.25)} disabled={zoom >= 4} aria-label="Priblížiť pôdorys">+</button><button type="button" className={panMode ? 'secondary-button plan-pan-active' : 'secondary-button'} onClick={() => { setPanMode((value) => !value); setPendingPoint(null); setEditingMarkerId('') }} disabled={zoom <= 1}>{panMode ? 'Posúvanie zapnuté' : 'Posúvať plán'}</button><button type="button" className="text-button" onClick={resetPlanView}>Vrátiť celý plán</button>
          </div>
          <div className={panMode && zoom > 1 ? 'plan-image-wrap plan-image-wrap--pan' : 'plan-image-wrap'} onClick={addMarker} onPointerDown={beginPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan} onWheel={(event) => { if (!current) return; event.preventDefault(); changeZoom(event.deltaY < 0 ? 0.2 : -0.2) }} aria-label="Pôdorys s označenými bodmi">
            <div className="plan-image-zoom" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}><img className="plan-image" src={current?.url ?? demoUrl} alt={`Pôdorys ${currentArea?.name ?? ''}`} />{currentMarkers.map((marker) => <button type="button" className={selectedMarkerId === marker.id ? 'plan-marker plan-marker--selected' : 'plan-marker'} key={marker.id} style={{ left: `${Number(marker.x_fraction) * 100}%`, top: `${Number(marker.y_fraction) * 100}%` }} title={marker.label} aria-pressed={selectedMarkerId === marker.id} onClick={(event) => { event.stopPropagation(); setSelectedMarkerId(marker.id); setEditingMarkerId(''); setPendingPoint(null) }}>{marker.label}</button>)}</div>
          </div>
        </> : <div className="plan-empty"><span>⌂</span><strong>{currentArea ? `Pôdorys pre „${currentArea.name}“ ešte nie je nahratý` : 'Najprv pridaj vlastný priestor'}</strong><small>Obrázok sa uloží iba do súkromného rodinného úložiska.</small></div>}
        <div className="plan-actions"><label className="upload-plan">{busy ? 'Nahrávam pôdorys…' : current ? `Nahradiť podklad · ${currentArea?.name ?? ''}` : `Nahrať pôdorys${currentArea ? ` · ${currentArea.name}` : ''}`}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void upload(event.target.files?.[0] ?? null)} disabled={busy || (!currentArea && Boolean(cloud))} /></label><button className="secondary-button" type="button" onClick={() => { setDrawing((value) => !value); setWalls([]); setLineStart(null) }} disabled={busy || !currentArea}>{drawing ? 'Zavrieť kreslenie' : 'Nakresliť pôdorys'}</button>{currentArea && <button className="text-button danger-text" type="button" onClick={() => void deleteArea()} disabled={busy}>Vymazať priestor</button>}</div>
        {current && <button className="text-button danger-text plan-delete-button" type="button" onClick={() => void deletePlan()} disabled={busy}>Vymazať tento pôdorys</button>}
        {(current || demoUrl) && <p className="card-footnote">Kliknutím na pôdorys pridaj označený bod. Obrázok sa nepridáva do verejného repozitára.</p>}
      </section>
        <aside className="card room-detail"><p className="date-label">MIESTNOSTI A BODY</p><h2>{currentMarkers.length ? `${currentMarkers.length} označené miesta` : 'Zatiaľ bez bodov'}</h2>{currentMarkers.map((marker) => <div className={selectedMarkerId === marker.id ? 'map-marker-row map-marker-row--selected' : 'map-marker-row'} key={marker.id}><button type="button" className="map-marker-select" onClick={() => { setSelectedMarkerId(marker.id); setEditingMarkerId(''); setPendingPoint(null) }}>{marker.label}</button><small>{Math.round(Number(marker.x_fraction) * 100)} %, {Math.round(Number(marker.y_fraction) * 100)} %</small><div className="map-marker-actions"><button type="button" className="text-button" onClick={() => beginMarkerEdit(marker)} disabled={busy}>Upraviť</button><button type="button" className="text-button danger-text" onClick={() => void deleteMarker(marker)} disabled={busy}>Vymazať</button></div></div>)}{selectedMarker && <p className="selected-marker-note">Vybrané: <strong>{selectedMarker.label}</strong> · klikni na značku alebo použi „Upraviť“.</p>}{pendingPoint && <form className="marker-form" onSubmit={saveMarker}><label>{editingMarkerId ? 'Upraviť názov bodu' : 'Názov bodu'}<input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Napríklad vodomer" maxLength={120} required autoFocus /></label>{editingMarkerId && <small>Ak chceš zmeniť polohu, klikni na nové miesto v pôdoryse.</small>}<div><button className="primary-button" disabled={busy}>{busy ? 'Ukladám…' : editingMarkerId ? 'Uložiť zmeny' : 'Uložiť bod'}</button><button type="button" className="text-button" onClick={() => { setPendingPoint(null); setEditingMarkerId(''); setLabel('') }}>Zrušiť</button></div></form>}<small>{panMode ? 'Potiahni prstom alebo myšou na posunutie priblíženého plánu.' : editingMarkerId ? 'Kliknutím na plán zmeň polohu vybraného bodu.' : 'Klikni na prázdne miesto v pláne a pridaj bod.'}</small></aside>
    </div>
  </>
}

