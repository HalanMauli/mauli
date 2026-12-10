import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { useCloudSession } from '../components/CloudGate'

type Utility = 'water' | 'gas' | 'electricity'
type Meter = { id: string; name: string; utility_type: Utility; unit: string; status: string }
type Reading = { id: string; meter_id: string; value: number; unit: string; read_at: string; entry_method: string; photo_file_id?: string | null }
type Tariff = { meter_id: string; valid_from: string; unit_rate: number }
type DemoData = { meters: Meter[]; readings: Reading[]; tariffs: Tariff[] }
type Region = { x: number; y: number; width: number; height: number }
type NumericCandidate = { id: string; text: string; confidence: number; region: Region }
const demoKey = 'mauli.consumption.v1'
const kinds: { id: Utility; label: string; unit: string; icon: string }[] = [
  { id: 'electricity', label: 'Elektrina', unit: 'kWh', icon: 'ϟ' },
  { id: 'gas', label: 'Plyn', unit: 'm³', icon: '♨' },
  { id: 'water', label: 'Voda', unit: 'm³', icon: '≈' },
]
const databaseUnit = (unit: string) => unit === 'm³' ? 'm3' : unit
const displayUnit = (unit: string) => unit === 'm3' ? 'm³' : unit
function errorText(error: unknown) {
  if (error instanceof Error) return error.message
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') return error.message
  return 'Neznáma chyba databázy.'
}
function demoRead(): DemoData {
  try { return JSON.parse(localStorage.getItem(demoKey) ?? '{"meters":[],"readings":[],"tariffs":[]}') as DemoData }
  catch { return { meters: [], readings: [], tariffs: [] } }
}
function shortDate(value: string) { return new Date(value).toLocaleDateString('sk-SK', { day: 'numeric', month: 'short', year: 'numeric' }) }
function csvCell(value: string) { return `"${value.replace(/"/g, '""')}"` }
function downloadCsv(filename: string, rows: string[][]) {
  const content = `\uFEFF${rows.map((row) => row.map(csvCell).join(';')).join('\r\n')}`
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url)
}
function parseCsvLine(line: string, delimiter: string) {
  const cells: string[] = []; let cell = ''; let quoted = false
  for (let i = 0; i < line.length; i++) {
    const char = line[i]
    if (char === '"' && quoted && line[i + 1] === '"') { cell += '"'; i++ }
    else if (char === '"') quoted = !quoted
    else if (char === delimiter && !quoted) { cells.push(cell.trim()); cell = '' }
    else cell += char
  }
  if (quoted) throw new Error('CSV obsahuje neukončenú úvodzovku.')
  cells.push(cell.trim()); return cells
}
function csvDate(value: string) {
  const text = value.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return new Date(`${text}T12:00:00`).toISOString()
  const sk = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/)
  const date = sk ? new Date(Number(sk[3]), Number(sk[2]) - 1, Number(sk[1]), Number(sk[4] ?? 12), Number(sk[5] ?? 0), Number(sk[6] ?? 0)) : new Date(text)
  if (!Number.isFinite(date.getTime())) throw new Error(`Neplatný dátum alebo čas „${text}“.`)
  return date.toISOString()
}
function chartPoints(readings: Reading[], width = 620, height = 190) {
  if (!readings.length) return []
  const values = readings.map((reading) => Number(reading.value))
  const min = Math.min(...values); const max = Math.max(...values); const span = max - min || 1
  const times = readings.map((reading) => new Date(reading.read_at).getTime())
  const firstTime = Math.min(...times); const timeSpan = Math.max(...times) - firstTime
  return readings.map((reading, index) => ({
    reading,
    x: timeSpan ? 12 + (times[index] - firstTime) / timeSpan * (width - 24) : 12 + index * (width - 24) / Math.max(readings.length - 1, 1),
    y: height - 12 - (Number(reading.value) - min) / span * (height - 28),
  }))
}
async function createNumericOcrWorker(onProgress: (progress: number) => void) {
  const [tesseract, workerAsset, coreAsset] = await Promise.all([
    import('tesseract.js'),
    import('tesseract.js/dist/worker.min.js?url'),
    import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'),
  ])
  const worker = await tesseract.createWorker('eng', 1, {
    workerPath: workerAsset.default,
    corePath: coreAsset.default,
    langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0',
    logger: (message) => { if (message.status === 'recognizing text') onProgress(message.progress) },
  })
  await worker.setParameters({ tessedit_char_whitelist: '0123456789.,', classify_bln_numeric_mode: '1', user_defined_dpi: '300', preserve_interword_spaces: '1' })
  return { worker, PSM: tesseract.PSM }
}
function prepareOcrVariants(source: CanvasImageSource, width: number, height: number) {
  const scale = Math.min(1, 2200 / Math.max(width, height))
  const w = Math.max(1, Math.round(width * scale)); const h = Math.max(1, Math.round(height * scale))
  const base = document.createElement('canvas'); base.width = w; base.height = h
  const ctx = base.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is not available')
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(source, 0, 0, w, h)
  const pixels = ctx.getImageData(0, 0, w, h)
  const gray = new Uint8Array(w * h); const histogram = new Uint32Array(256)
  for (let i = 0, p = 0; i < pixels.data.length; i += 4, p++) {
    const value = Math.round(pixels.data[i] * .299 + pixels.data[i + 1] * .587 + pixels.data[i + 2] * .114)
    gray[p] = value; histogram[value]++
  }
  let total = 0; for (let i = 0; i < 256; i++) total += i * histogram[i]
  let sum = 0, background = 0, threshold = 127, best = -1
  for (let t = 0; t < 256; t++) { background += histogram[t]; if (!background) continue; const foreground = w * h - background; if (!foreground) break; sum += t * histogram[t]; const diff = sum / background - (total - sum) / foreground; const score = background * foreground * diff * diff; if (score > best) { best = score; threshold = t } }
  const make = (mode: 'contrast' | 'threshold' | 'inverse') => {
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
    const out = canvas.getContext('2d'); if (!out) throw new Error('Canvas is not available')
    const data = out.createImageData(w, h)
    for (let p = 0; p < gray.length; p++) {
      const v = gray[p]
      const value = mode === 'contrast' ? Math.max(0, Math.min(255, (v - 128) * 1.8 + 128)) : mode === 'threshold' ? (v < threshold ? 0 : 255) : (v < threshold ? 255 : 0)
      const i = p * 4; data.data[i] = value; data.data[i + 1] = value; data.data[i + 2] = value; data.data[i + 3] = 255
    }
    out.putImageData(data, 0, 0); return canvas
  }
  return { variants: [make('contrast'), make('threshold'), make('inverse')], scale }
}
function normalizedRegion(x0: number, y0: number, x1: number, y1: number, imageWidth: number, imageHeight: number, padding = 0.02): Region {
  const left = Math.max(0, Math.min(x0, x1) / imageWidth - padding)
  const top = Math.max(0, Math.min(y0, y1) / imageHeight - padding)
  const right = Math.min(1, Math.max(x0, x1) / imageWidth + padding)
  const bottom = Math.min(1, Math.max(y0, y1) / imageHeight + padding)
  return { x: left, y: top, width: Math.max(0.01, right - left), height: Math.max(0.01, bottom - top) }
}

export default function ConsumptionPage({ utility }: { utility: Utility }) {
  const cloud = useCloudSession()
  const kind = kinds.find((item) => item.id === utility)!
  const [data, setData] = useState<DemoData>(demoRead)
  const [busy, setBusy] = useState(false)
  const [ocrBusy, setOcrBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [meterId, setMeterId] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [photoUrl, setPhotoUrl] = useState('')
  const [photoSize, setPhotoSize] = useState<{ width: number; height: number } | null>(null)
  const [region, setRegion] = useState<Region | null>(null)
  const [candidateWords, setCandidateWords] = useState<NumericCandidate[]>([])
  const [recognizedValues, setRecognizedValues] = useState<{ text: string; confidence: number }[]>([])
  const [dragAnchor, setDragAnchor] = useState<{ x: number; y: number } | null>(null)
  const [ocrText, setOcrText] = useState('')
  const [chartFrom, setChartFrom] = useState('')
  const [chartTo, setChartTo] = useState('')
  const [chartIndex, setChartIndex] = useState(0)

  useEffect(() => {
    if (!cloud) { localStorage.setItem(demoKey, JSON.stringify(data)); return }
    let active = true
    void (async () => {
      const { data: meters, error: metersError } = await cloud.client.from('meters')
        .select('id,name,utility_type,unit,status').eq('family_id', cloud.family.id).eq('utility_type', utility).eq('status', 'active').order('created_at')
      if (metersError) throw metersError
      const ids = (meters ?? []).map((meter) => meter.id)
      const [readingsResult, tariffsResult] = ids.length ? await Promise.all([
        cloud.client.from('meter_readings').select('id,meter_id,value,unit,read_at,entry_method,photo_file_id').eq('family_id', cloud.family.id).in('meter_id', ids).order('read_at'),
        cloud.client.from('utility_tariffs').select('meter_id,valid_from,unit_rate').eq('family_id', cloud.family.id).in('meter_id', ids).order('valid_from'),
      ]) : [{ data: [], error: null }, { data: [], error: null }]
      if (readingsResult.error) throw readingsResult.error
      if (tariffsResult.error) throw tariffsResult.error
      if (!active) return
      const next = { meters: meters ?? [], readings: readingsResult.data ?? [], tariffs: tariffsResult.data ?? [] }
      setData(next); setMeterId((selected) => ids.includes(selected) ? selected : ids[0] ?? '')
    })().catch(() => { if (active) setError('Nepodarilo sa načítať spotrebu. Skontroluj pripojenie a oprávnenia.') })
    return () => { active = false }
  }, [cloud?.family.id, utility])

  const meter = data.meters.find((item) => item.id === meterId) ?? data.meters[0]
  const readings = useMemo(() => data.readings.filter((item) => item.meter_id === meter?.id).slice().sort((a, b) => a.read_at.localeCompare(b.read_at)), [data.readings, meter?.id])
  const last = readings.at(-1)
  const deltas = readings.slice(1).map((item, index) => Math.max(0, Number(item.value) - Number(readings[index].value)))
  const chartReadings = readings.filter((item) => (!chartFrom || item.read_at.slice(0, 10) >= chartFrom) && (!chartTo || item.read_at.slice(0, 10) <= chartTo))
  const points = chartPoints(chartReadings)
  const chartPath = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ')
  const selectedChartIndex = Math.min(chartIndex, Math.max(0, points.length - 1))
  const selectedChartPoint = points[selectedChartIndex]
  const selectNearestChartPoint = (event: ReactPointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    if (!bounds.width || !points.length) return
    const x = (event.clientX - bounds.left) / bounds.width * 620
    setChartIndex(points.reduce((best, point, index) => Math.abs(point.x - x) < Math.abs(points[best].x - x) ? index : best, 0))
  }
  const latestTariff = data.tariffs.filter((item) => item.meter_id === meter?.id && item.valid_from <= (last?.read_at.slice(0, 10) ?? new Date().toISOString().slice(0, 10))).at(-1)
  const cost = last && readings.length > 1 && latestTariff ? deltas.at(-1)! * Number(latestTariff.unit_rate) : null

  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl) }, [photoUrl])

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    const form = event.currentTarget; const values = new FormData(form)
    const name = meter?.name ?? String(values.get('meterName') ?? '').trim(); const value = Number(String(values.get('value') ?? '').replace(',', '.'))
    const readAt = String(values.get('readAt') ?? '')
    if (!name || !Number.isFinite(value) || value < 0 || !readAt) { setBusy(false); setError('Skontroluj názov merača, dátum a číselnú hodnotu.'); return }
    if (last && value < Number(last.value)) { setBusy(false); setError('Nový odpočet je nižší než posledný. Zaznamenaj výmenu alebo pretočenie merača pred ďalším odpočtom.'); return }
    try {
      let selectedMeter = meter
      if (!selectedMeter) {
        if (cloud) {
          let { data: property, error: propertyError } = await cloud.client.from('properties').select('id').eq('family_id', cloud.family.id).limit(1).maybeSingle()
          if (propertyError) throw propertyError
          if (!property) {
            const result = await cloud.client.from('properties').insert({ family_id: cloud.family.id, name: 'Domov', property_type: 'house' }).select('id').single()
            if (result.error) throw result.error
            property = result.data
          }
           const result = await cloud.client.from('meters').insert({ family_id: cloud.family.id, property_id: property.id, name, utility_type: utility, unit: databaseUnit(kind.unit) }).select('id,name,utility_type,unit,status').single()
          if (result.error) throw result.error
          selectedMeter = result.data as Meter
        } else {
          selectedMeter = { id: crypto.randomUUID(), name, utility_type: utility, unit: kind.unit, status: 'active' }
        }
      }

      let storedFileId: string | null = null
      if (cloud && photo) {
        const path = `${cloud.family.id}/consumption/${crypto.randomUUID()}.${photo.type === 'image/png' ? 'png' : photo.type === 'image/webp' ? 'webp' : 'jpg'}`
        const upload = await cloud.client.storage.from('family-private').upload(path, photo, { contentType: photo.type, upsert: false })
        if (upload.error) throw upload.error
        const metadata = await cloud.client.from('stored_files').insert({ family_id: cloud.family.id, object_path: path, module_key: 'consumption', purpose: 'meter_photo', mime_type: photo.type, size_bytes: photo.size }).select('id').single()
        if (metadata.error) { await cloud.client.storage.from('family-private').remove([path]); throw metadata.error }
        storedFileId = metadata.data.id
      }
       const reading: Reading = { id: crypto.randomUUID(), meter_id: selectedMeter.id, value, unit: selectedMeter.unit, read_at: new Date(`${readAt}T12:00:00`).toISOString(), entry_method: ocrText ? 'ocr' : 'manual', photo_file_id: storedFileId }
      if (cloud) {
         const result = await cloud.client.from('meter_readings').insert({ family_id: cloud.family.id, meter_id: selectedMeter.id, value, unit: selectedMeter.unit, read_at: new Date(`${readAt}T12:00:00`).toISOString(), entry_method: ocrText ? 'ocr' : 'manual', photo_file_id: storedFileId }).select('id,meter_id,value,unit,read_at,entry_method,photo_file_id').single()
        if (result.error) throw result.error
        reading.id = result.data.id
      }
      setData((current) => ({ ...current, meters: current.meters.some((item) => item.id === selectedMeter!.id) ? current.meters : [...current.meters, selectedMeter!], readings: [...current.readings, reading] }))
      setMeterId(selectedMeter.id); setNotice('Odpočet je uložený a potvrdený.'); setPhoto(null); setPhotoUrl(''); setPhotoSize(null); setRegion(null); setCandidateWords([]); setRecognizedValues([]); setOcrText(''); form.reset()
     } catch (err) { setError(`Odpočet sa nepodarilo uložiť: ${errorText(err)}`) }
    finally { setBusy(false) }
  }

  const addMeter = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!cloud) { setError('V demo režime pridaj merač spolu s prvým odpočtom.'); return }
    setBusy(true); setError('')
    const form = event.currentTarget; const name = String(new FormData(form).get('name') ?? '').trim()
    try {
      let { data: property, error: propertyError } = await cloud.client.from('properties').select('id').eq('family_id', cloud.family.id).limit(1).maybeSingle()
      if (propertyError) throw propertyError
      if (!property) { const result = await cloud.client.from('properties').insert({ family_id: cloud.family.id, name: 'Domov', property_type: 'house' }).select('id').single(); if (result.error) throw result.error; property = result.data }
       const result = await cloud.client.from('meters').insert({ family_id: cloud.family.id, property_id: property.id, name, utility_type: utility, unit: databaseUnit(kind.unit) }).select('id,name,utility_type,unit,status').single()
      if (result.error) throw result.error
      setData((current) => ({ ...current, meters: [...current.meters, result.data as Meter] })); setMeterId(result.data.id); form.reset()
     } catch (err) { setError(`Merač sa nepodarilo pridať: ${errorText(err)}`) }
    finally { setBusy(false) }
  }

  const deleteReading = async (reading: Reading) => {
    if (!window.confirm(`Naozaj vymazať odpočet ${Number(reading.value).toLocaleString('sk-SK')} ${displayUnit(reading.unit)} z ${shortDate(reading.read_at)}?`)) return
    setBusy(true); setError(''); setNotice('')
    try {
      if (cloud) {
        const removed = await cloud.client.from('meter_readings').delete().eq('family_id', cloud.family.id).eq('id', reading.id).select('id').single()
        if (removed.error) throw removed.error
      }
      setData((current) => ({ ...current, readings: current.readings.filter((item) => item.id !== reading.id) }))
      let cleanupNote = ''
      if (cloud && reading.photo_file_id) {
        const file = await cloud.client.from('stored_files').select('object_path').eq('family_id', cloud.family.id).eq('id', reading.photo_file_id).maybeSingle()
        if (file.error) cleanupNote = ' Fotografia zostala v súkromnom úložisku a treba ju neskôr upratať.'
        else if (file.data?.object_path) {
          const object = await cloud.client.storage.from('family-private').remove([file.data.object_path])
          if (object.error) cleanupNote = ' Fotografia zostala v súkromnom úložisku a treba ju neskôr upratať.'
          else {
            const metadata = await cloud.client.from('stored_files').delete().eq('family_id', cloud.family.id).eq('id', reading.photo_file_id)
            if (metadata.error) cleanupNote = ' Záznam fotky zostal v úložisku a treba ho neskôr upratať.'
          }
        }
      }
      setNotice(`Odpočet bol vymazaný.${cleanupNote}`)
    } catch (err) { setError(`Odpočet sa nepodarilo vymazať: ${errorText(err)}`) }
    finally { setBusy(false) }
  }

  const deleteMeter = async () => {
    if (!meter) return
    const meterReadings = data.readings.filter((item) => item.meter_id === meter.id)
    if (meterReadings.length) { setError(`Merač má ${meterReadings.length} odpočtov. Najprv vymaž jednotlivé odpočty.`); return }
    if (!window.confirm(`Naozaj vymazať merač „${meter.name}“? Jeho tarify budú vymazané spolu s ním.`)) return
    setBusy(true); setError(''); setNotice('')
    try {
      if (cloud) {
        const removed = await cloud.client.from('meters').delete().eq('family_id', cloud.family.id).eq('id', meter.id).select('id').single()
        if (removed.error) throw removed.error
      }
      const nextMeterId = data.meters.find((item) => item.id !== meter.id)?.id ?? ''
      setData((current) => ({ ...current, meters: current.meters.filter((item) => item.id !== meter.id), tariffs: current.tariffs.filter((item) => item.meter_id !== meter.id) }))
      setMeterId(nextMeterId); setNotice(`Merač „${meter.name}“ bol vymazaný.`)
    } catch (err) { setError(`Merač sa nepodarilo vymazať: ${errorText(err)}`) }
    finally { setBusy(false) }
  }

  const addTariff = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!meter) { setError('Najskôr pridaj merač.'); return }
    const form = event.currentTarget; const values = new FormData(form)
    const tariff = { meter_id: meter.id, valid_from: String(values.get('validFrom')), unit_rate: Number(String(values.get('unitRate')).replace(',', '.')) }
    if (!Number.isFinite(tariff.unit_rate) || tariff.unit_rate < 0) { setError('Cena musí byť nezáporné číslo.'); return }
    setBusy(true); setError('')
    try {
      if (cloud) { const result = await cloud.client.from('utility_tariffs').insert({ family_id: cloud.family.id, ...tariff }); if (result.error) throw result.error }
      setData((current) => ({ ...current, tariffs: [...current.tariffs, tariff].sort((a, b) => a.valid_from.localeCompare(b.valid_from)) })); form.reset(); setNotice('Tarifa je uložená.')
    } catch { setError('Tarifu sa nepodarilo uložiť.') }
    finally { setBusy(false) }
  }

  const readPhoto = async (file: File | null) => {
    setPhoto(file); setOcrText(''); setRecognizedValues([]); setCandidateWords([]); setPhotoSize(null); setRegion(null); setError(''); setNotice('')
    if (!file) { setPhotoUrl(''); return }
    const nextUrl = URL.createObjectURL(file)
    setPhotoUrl(nextUrl)
    try {
      const image = new Image(); image.src = nextUrl
      await image.decode()
      setPhotoSize({ width: image.naturalWidth, height: image.naturalHeight })
      setRegion({ x: 0, y: 0, width: 1, height: 1 })
      setNotice('Fotka je pripravená. Označ výrez s číslicami alebo ich vyhľadaj automaticky.')
    } catch { setError('Fotografiu sa nepodarilo otvoriť. Skús ju odfotiť znova vo formáte JPEG alebo PNG.') }
  }

  const findNumbers = async () => {
    if (!photo || !photoSize) return
    setOcrBusy(true); setError(''); setNotice('Hľadám v obrázku oblasti s číslicami…')
    let worker: Awaited<ReturnType<typeof createNumericOcrWorker>>['worker'] | undefined
    try {
      const created = await createNumericOcrWorker((progress) => setNotice(`Hľadám číselné oblasti: ${Math.round(progress * 100)} %`))
      worker = created.worker
      const image = new Image(); image.src = photoUrl; await image.decode()
      const { variants, scale } = prepareOcrVariants(image, photoSize.width, photoSize.height)
      const words: { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }[] = []
      for (const [index, variant] of variants.entries()) {
        setNotice(`Hľadám číselné oblasti: spracovanie ${index + 1}/${variants.length}`)
        await worker.setParameters({ tessedit_pageseg_mode: created.PSM.SPARSE_TEXT })
        const result = await worker.recognize(variant, {}, { blocks: true })
        words.push(...(result.data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines.flatMap((line) => line.words))).filter((word) => (word.text.match(/\d/g)?.length ?? 0) >= 2 && word.confidence >= 8))
      }
      const unique = words
        .sort((a, b) => b.confidence - a.confidence)
        .filter((word, index, list) => list.findIndex((other) => Math.abs(other.bbox.x0 - word.bbox.x0) < 14 / scale && Math.abs(other.bbox.y0 - word.bbox.y0) < 14 / scale) === index)
        .slice(0, 16)
        .map((word, index) => ({
          id: `${index}-${word.bbox.x0}-${word.bbox.y0}`,
          text: word.text.replace(/[^\d.,]/g, ''),
          confidence: word.confidence,
          region: normalizedRegion(word.bbox.x0 / scale, word.bbox.y0 / scale, word.bbox.x1 / scale, word.bbox.y1 / scale, photoSize.width, photoSize.height, 0.035),
        }))
      setCandidateWords(unique)
      if (unique.length) {
        setRegion(unique[0].region)
        setNotice(`Našiel som ${unique.length} oblastí s číslicami. Vyber údaj merača a potom spusti čítanie výrezu.`)
      } else setNotice('Automaticky som nenašiel jasné čísla. Potiahni prstom po čísliciach na fotke a označ ich ručne.')
    } catch { setError('Vyhľadanie číslic zlyhalo. Označ oblasť ručne a skús OCR výrezu.') }
    finally { await worker?.terminate(); setOcrBusy(false) }
  }

  const recognizeRegion = async () => {
    if (!photoUrl || !photoSize || !region) return
    setOcrBusy(true); setError(''); setNotice('Zväčšujem a spracúvam iba označenú oblasť…')
    let worker: Awaited<ReturnType<typeof createNumericOcrWorker>>['worker'] | undefined
    try {
      const image = new Image(); image.src = photoUrl; await image.decode()
      const selectedX = Math.round(region.x * image.naturalWidth)
      const selectedY = Math.round(region.y * image.naturalHeight)
      const selectedWidth = Math.max(1, Math.round(region.width * image.naturalWidth))
      const selectedHeight = Math.max(1, Math.round(region.height * image.naturalHeight))
      // Hand-drawn selections are often tight around the digits. Extra margin prevents
      // clipping the first/last glyph and gives Tesseract enough line context.
      const marginX = Math.max(12, Math.round(selectedWidth * .12))
      const marginY = Math.max(12, Math.round(selectedHeight * .28))
      const sourceX = Math.max(0, selectedX - marginX)
      const sourceY = Math.max(0, selectedY - marginY)
      const sourceRight = Math.min(image.naturalWidth, selectedX + selectedWidth + marginX)
      const sourceBottom = Math.min(image.naturalHeight, selectedY + selectedHeight + marginY)
      const sourceWidth = Math.max(1, sourceRight - sourceX)
      const sourceHeight = Math.max(1, sourceBottom - sourceY)
      const scale = Math.min(5, Math.max(1.5, 2200 / Math.max(sourceWidth, sourceHeight)))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(sourceWidth * scale); canvas.height = Math.round(sourceHeight * scale)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas is not available')
      context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height)
      const { variants } = prepareOcrVariants(canvas, canvas.width, canvas.height)
      const created = await createNumericOcrWorker((progress) => setNotice(`Čítam iba označené číslice: ${Math.round(progress * 100)} %`))
      worker = created.worker
      const results: { text: string; confidence: number }[] = []
      for (const [index, variant] of variants.entries()) {
        for (const mode of [created.PSM.SINGLE_LINE, created.PSM.SINGLE_WORD, created.PSM.SINGLE_BLOCK]) {
          setNotice(`Čítam číslice · obrázok ${index + 1}/${variants.length}`)
          await worker.setParameters({ tessedit_pageseg_mode: mode })
          const result = await worker.recognize(variant)
          results.push({ text: result.data.text.trim(), confidence: result.data.confidence })
        }
      }
      const clean = (value: string) => value.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/[^\d.,\s]/g, '').replace(/(?<=\d)\s+(?=\d)/g, '').trim()
      const candidates = results.map((item) => {
        const text = clean(item.text)
        const runs = text.match(/\d+(?:[.,]\d+)?/g) ?? []
        return { text: runs.sort((a, b) => b.replace(/\D/g, '').length - a.replace(/\D/g, '').length)[0] ?? '', confidence: item.confidence }
      }).filter((item) => (item.text.match(/\d/g)?.length ?? 0) >= 2)
      const counts = new Map<string, number>()
      candidates.forEach((item) => counts.set(item.text, (counts.get(item.text) ?? 0) + 1))
      const ranked = [...new Map(candidates.map((item) => [item.text, { ...item, confidence: Math.max(...candidates.filter((other) => other.text === item.text).map((other) => other.confidence)), votes: counts.get(item.text) ?? 1 }])).values()]
        .sort((a, b) => (b.text.replace(/\D/g, '').length * 3 + b.confidence + b.votes * 5) - (a.text.replace(/\D/g, '').length * 3 + a.confidence + a.votes * 5))
      const raw = ranked[0]?.text ?? ''
      setRecognizedValues(ranked.slice(0, 5).map(({ text, confidence }) => ({ text, confidence })))
      setOcrText(raw)
      if (raw) { const input = document.querySelector<HTMLInputElement>('input[name="value"]'); if (input) input.value = raw.replace(',', '.') }
      setNotice(raw ? `Návrh z označeného výrezu: „${raw}“. Vyber úplné číslo a pred uložením ho skontroluj.` : 'V označenom výreze sa číslo nepodarilo prečítať. Skús označiť aj okraj displeja alebo vyber inú nájdenú oblasť.')
    } catch { setError('OCR výrezu zlyhalo. Skús označiť menšiu a ostrejšiu oblasť s číslicami.') }
    finally { await worker?.terminate(); setOcrBusy(false) }
  }

  const pointInPreview = (event: ReactPointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    return { x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)), y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)) }
  }
  const startRegionSelection = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!photoUrl || !photoSize) return
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId)
    const point = pointInPreview(event); setDragAnchor(point); setRegion({ x: point.x, y: point.y, width: 0.01, height: 0.01 })
  }
  const moveRegionSelection = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragAnchor || !photoSize) return
    const point = pointInPreview(event)
    setRegion(normalizedRegion(dragAnchor.x * photoSize.width, dragAnchor.y * photoSize.height, point.x * photoSize.width, point.y * photoSize.height, photoSize.width, photoSize.height, 0.012))
  }
  const finishRegionSelection = () => setDragAnchor(null)

  const exportReadings = () => {
    if (!meter) return
    downloadCsv(`mauli-odpocty-${meter.name.trim().replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'merac'}.csv`, [
      ['Dátum a čas', 'Hodnota'],
      ...readings.map((item) => [new Date(item.read_at).toISOString(), String(Number(item.value))]),
    ])
    setNotice(`Exportovalo sa ${readings.length} odpočtov.`); setError('')
  }

  const importReadings = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file || !meter) return
    setBusy(true); setError(''); setNotice('')
    try {
      const source = (await file.text()).replace(/^\uFEFF/, '')
      const lines = source.split(/\r?\n/).filter((line) => line.trim())
      if (lines.length < 2) throw new Error('CSV musí obsahovať hlavičku a aspoň jeden odpočet.')
      const first = lines[0]
      const delimiter = first.includes(';') ? ';' : first.includes('\t') ? '\t' : ','
      let rows = lines.map((line) => parseCsvLine(line, delimiter))
      const firstCells = rows[0].map((cell) => cell.toLocaleLowerCase('sk-SK'))
      if (firstCells.some((cell) => /dátum|datum|čas|cas|date|time/.test(cell)) && firstCells.some((cell) => /hodnota|stav|value|reading/.test(cell))) rows = rows.slice(1)
      if (!rows.length || rows.length > 1000) throw new Error('Importuj 1 až 1 000 riadkov s odpočtami.')
      const parsed = rows.map((cells, index) => {
        if (cells.length !== 2) throw new Error(`Riadok ${index + 2} musí mať presne dva stĺpce: dátum a čas, hodnota.`)
        const valueText = cells[1].replace(/\s/g, '').replace(',', '.')
        const value = Number(valueText)
        if (!Number.isFinite(value) || value < 0) throw new Error(`Riadok ${index + 2} obsahuje neplatnú hodnotu.`)
        return { read_at: csvDate(cells[0]), value }
      }).sort((a, b) => a.read_at.localeCompare(b.read_at))
      const existing = readings.map((item) => ({ read_at: item.read_at, value: Number(item.value) }))
      const byTime = new Map<string, number>()
      for (const item of existing) byTime.set(new Date(item.read_at).toISOString(), item.value)
      const incoming: typeof parsed = []
      for (const item of parsed) {
        const time = new Date(item.read_at).toISOString()
        const prior = byTime.get(time)
        if (prior !== undefined) {
          if (prior !== item.value) throw new Error(`Pre ${new Date(time).toLocaleString('sk-SK')} už existuje iná hodnota.`)
          continue
        }
        byTime.set(time, item.value); incoming.push({ ...item, read_at: time })
      }
      const timeline = [...existing, ...incoming].sort((a, b) => a.read_at.localeCompare(b.read_at))
      for (let i = 1; i < timeline.length; i++) if (timeline[i].value < timeline[i - 1].value) throw new Error(`Hodnota ${timeline[i].value} z ${new Date(timeline[i].read_at).toLocaleString('sk-SK')} je nižšia než predchádzajúci odpočet. Skontroluj poradie a hodnoty v CSV.`)
      if (!incoming.length) { setNotice('Všetky odpočty z CSV už v tomto merači sú.'); return }
      let inserted: Reading[]
      if (cloud) {
        const result = await cloud.client.from('meter_readings').insert(incoming.map((item) => ({ family_id: cloud.family.id, meter_id: meter.id, value: item.value, unit: meter.unit, read_at: item.read_at, entry_method: 'manual', photo_file_id: null }))).select('id,meter_id,value,unit,read_at,entry_method,photo_file_id')
        if (result.error) throw result.error
        inserted = (result.data ?? []) as Reading[]
      } else inserted = incoming.map((item) => ({ id: crypto.randomUUID(), meter_id: meter.id, value: item.value, unit: meter.unit, read_at: item.read_at, entry_method: 'manual' }))
      setData((current) => ({ ...current, readings: [...current.readings, ...inserted] }))
      setNotice(`Importovalo sa ${inserted.length} odpočtov do merača „${meter.name}“.`)
    } catch (err) { setError(`CSV sa nepodarilo importovať: ${errorText(err)}`) }
    finally { setBusy(false) }
  }

  return <>
    <header className="page-title"><div><p className="date-label">MERAČE A ODPOČTY</p><h1>Spotreba {kind.label.toLocaleLowerCase('sk-SK')}</h1><p className="welcome-copy">Odpočty, priebeh spotreby a náklady podľa zadanej tarify.</p></div><span className="demo-label">{cloud ? 'SÚKROMNÉ ÚDAJE' : 'UKÁŽKOVÝ REŽIM'}</span></header>
    {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="notice-message" role="status">{notice}</p>}
    <div className="utility-layout">
      <section className="card page-card utility-main">
        <div className="section-heading"><h2>{kind.icon} {kind.label}</h2><div className="meter-picker"><select aria-label="Vybrať merač" value={meter?.id ?? ''} onChange={(event) => setMeterId(event.target.value)} disabled={!data.meters.length}><option value="">{data.meters.length ? 'Vybrať merač' : 'Zatiaľ bez merača'}</option>{data.meters.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select>{meter && <button type="button" className="text-button danger-text" onClick={() => void deleteMeter()} disabled={busy}>Vymazať merač</button>}</div></div>
        <div className="utility-stat-grid"><article><small>Posledný odpočet</small><strong>{last ? `${Number(last.value).toLocaleString('sk-SK')} ${kind.unit}` : '—'}</strong><span>{last ? shortDate(last.read_at) : 'Zadaj prvú hodnotu'}</span></article><article><small>Posledné obdobie</small><strong>{deltas.length ? `${deltas.at(-1)!.toLocaleString('sk-SK')} ${kind.unit}` : '—'}</strong><span>{cost === null ? 'Pridaj tarifu na odhad nákladov' : `približne ${cost.toLocaleString('sk-SK', { style: 'currency', currency: 'EUR' })}`}</span></article></div>
        <h3>Stav merača v čase</h3>
        <div className="chart-range"><label>Od<input aria-label="Graf od dátumu" type="date" value={chartFrom} max={chartTo || undefined} onChange={(event) => setChartFrom(event.target.value)} /></label><label>Do<input aria-label="Graf do dátumu" type="date" value={chartTo} min={chartFrom || undefined} onChange={(event) => setChartTo(event.target.value)} /></label><button type="button" className="text-button" onClick={() => { setChartFrom(''); setChartTo('') }}>Celé obdobie</button></div>
        {points.length ? <div className="utility-chart"><svg viewBox="0 0 620 190" role="img" aria-label={`Stav merača ${kind.label.toLowerCase()} podľa dátumu`} tabIndex={0} onPointerMove={selectNearestChartPoint} onPointerDown={selectNearestChartPoint} onKeyDown={(event) => { if (event.key === 'ArrowLeft') setChartIndex((value) => Math.max(0, value - 1)); if (event.key === 'ArrowRight') setChartIndex((value) => Math.min(points.length - 1, value + 1)) }}><path d={chartPath} fill="none" stroke="#4D9BD1" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />{selectedChartPoint && <line className="chart-focus-line" x1={selectedChartPoint.x} x2={selectedChartPoint.x} y1="12" y2="178" />}{points.map((point, index) => <circle key={point.reading.id} cx={point.x} cy={point.y} r={index === selectedChartIndex ? 7 : 4} fill={index === selectedChartIndex ? '#3979A5' : '#8BC5EA'} />)}</svg><div className="chart-readout" aria-live="polite">{selectedChartPoint && <><strong>{Number(selectedChartPoint.reading.value).toLocaleString('sk-SK')} {displayUnit(selectedChartPoint.reading.unit)}</strong><span>{shortDate(selectedChartPoint.reading.read_at)}</span></>}</div><label className="chart-scrubber">Posun po časovej osi<input aria-label="Posun po časovej osi" type="range" min="0" max={Math.max(points.length - 1, 0)} value={selectedChartIndex} onChange={(event) => setChartIndex(Number(event.target.value))} /></label><div className="chart-dates"><span>{shortDate(chartReadings[0].read_at)}</span>{chartReadings.length > 1 && <span>{shortDate(chartReadings.at(-1)!.read_at)}</span>}</div></div> : <p className="empty-note">{readings.length ? 'V zvolenom období nie sú odpočty.' : 'Graf sa zobrazí po zadaní odpočtov.'}</p>}
        <div className="section-heading"><h3>História odpočtov</h3><div className="role-list-actions"><label className="text-button">Importovať CSV<input type="file" accept=".csv,text/csv" onChange={(event) => void importReadings(event)} disabled={!meter || busy} hidden /></label><button type="button" className="text-button" onClick={exportReadings} disabled={!meter || busy || !readings.length}>Exportovať CSV</button></div></div>
        {readings.slice().reverse().length ? <ul className="managed-list">{readings.slice().reverse().map((item) => <li className="managed-row" key={item.id}><div className="managed-date"><strong>{shortDate(item.read_at)}</strong><span>{item.entry_method === 'ocr' ? 'OCR · potvrdené' : 'Ručne'}</span></div><div className="managed-copy"><strong>{Number(item.value).toLocaleString('sk-SK')} {displayUnit(item.unit)}</strong></div><button type="button" className="text-button danger-text reading-delete" onClick={() => void deleteReading(item)} disabled={busy}>Vymazať</button></li>)}</ul> : <p className="empty-note">Zatiaľ nie sú uložené odpočty.</p>}
      </section>
      <div className="utility-aside">
        {!meter && <form className="card form-card" onSubmit={addMeter}><h2>Pridať merač</h2><p className="card-subtitle">Merač sa pripojí k domu v rodinnom priestore.</p><label>Názov<input name="name" placeholder={`Napríklad ${kind.label.toLowerCase()} · hlavný merač`} maxLength={120} required /></label><button className="primary-button" disabled={busy}>{busy ? 'Ukladám…' : 'Vytvoriť merač'}</button></form>}
        <form className="card form-card" onSubmit={save}>
          <h2>{meter ? 'Nový odpočet' : 'Prvý odpočet'}</h2>
          {meter && <p className="card-subtitle">{meter.name} · jednotka {kind.unit}</p>}
          {!meter && <label>Názov merača<input name="meterName" placeholder={`Napríklad ${kind.label.toLowerCase()} · hlavný merač`} maxLength={120} required /></label>}
          <label>Stav merača<input name="value" type="number" min="0" step="0.001" placeholder="0,000" required /></label>
          <label>Dátum odpočtu<input name="readAt" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></label>
          <label>Odfoť merač alebo vyber fotografiu<input type="file" accept="image/png,image/jpeg,image/webp" capture="environment" onChange={(event) => void readPhoto(event.target.files?.[0] ?? null)} /></label>
          {photoUrl && photoSize && <div className="ocr-crop-tool">
            <p className="card-subtitle">Potiahni prstom alebo myšou po čísliciach, ktoré chceš prečítať.</p>
            <div className="ocr-preview" onPointerDown={startRegionSelection} onPointerMove={moveRegionSelection} onPointerUp={finishRegionSelection} onPointerCancel={finishRegionSelection}>
              <img src={photoUrl} alt="Fotografia merača — potiahni po číselnom displeji" draggable={false} />
              {region && <span className="ocr-selection" style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.width * 100}%`, height: `${region.height * 100}%` }} />}
            </div>
            <div className="ocr-controls">
              <button type="button" className="secondary-button" onClick={() => void findNumbers()} disabled={ocrBusy}>Nájsť číslice automaticky</button>
              <button type="button" className="secondary-button" onClick={() => void recognizeRegion()} disabled={ocrBusy || !region}>Čítať označený výrez</button>
              <button type="button" className="text-button" onClick={() => setRegion({ x: 0, y: 0, width: 1, height: 1 })}>Celá fotka</button>
            </div>
            {candidateWords.length > 0 && <div className="ocr-candidates"><strong>Nájdené číselné oblasti — vyber údaj merača:</strong>{candidateWords.map((candidate) => <button key={candidate.id} type="button" className={region === candidate.region ? 'ocr-candidate ocr-candidate--active' : 'ocr-candidate'} onClick={() => setRegion(candidate.region)}>{candidate.text}<small>{Math.round(candidate.confidence)} %</small></button>)}</div>}
            {recognizedValues.length > 1 && <div className="ocr-candidates"><strong>Možné odpočty — vyber celý správny údaj:</strong>{recognizedValues.map((candidate) => <button key={`${candidate.text}-${candidate.confidence}`} type="button" className={ocrText === candidate.text ? 'ocr-candidate ocr-candidate--active' : 'ocr-candidate'} onClick={() => { setOcrText(candidate.text); const input = document.querySelector<HTMLInputElement>('input[name="value"]'); if (input) input.value = candidate.text.replace(',', '.') }}>{candidate.text}<small>{Math.round(candidate.confidence)} %</small></button>)}</div>}
          </div>}
          {ocrText && <p className="ocr-result"><strong>Rozpoznaný výrez:</strong> {ocrText}<br /><small>Rozpoznanie je návrh. Pred uložením skontroluj hodnotu merača.</small></p>}
          <button className="primary-button" disabled={busy || ocrBusy}>{busy ? 'Ukladám…' : ocrBusy ? 'Spracúvam fotografiu…' : 'Potvrdiť a uložiť odpočet'}</button>
        </form>
        {meter && <form className="card form-card" onSubmit={addTariff}><h2>Tarifa za jednotku</h2><label>Platí od<input name="validFrom" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></label><label>Cena za {kind.unit}<input name="unitRate" type="number" min="0" step="0.0001" placeholder="0,00 €" required /></label><button className="secondary-button" disabled={busy}>Uložiť tarifu</button></form>}
      </div>
    </div>
  </>
}

