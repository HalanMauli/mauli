import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { useCloudSession } from '../components/CloudGate'

type EventItem = { id: string; title: string; startsAt: string }
type Member = { id: string; userId: string; displayName: string }
type MemberGroup = { id: string; name: string; memberIds: string[] }
type Post = { id: string; family_id?: string; title: string; body: string; created_by: string; created_at: string; updated_at?: string; image_file_id: string | null; visible_to_all: boolean; recipients: string[]; imageUrl?: string }
type BoardComment = { id: string; post_id: string; author_member_id: string; body: string; created_at: string }
type FileRow = { id: string; object_path: string; size_bytes: number; created_at: string }
const bucket = 'family-private'
const demoPostsKey = 'mauli.family-board.v1'
const demoCommentsKey = 'mauli.family-board-comments.v1'
const eventSelectionKey = 'mauli.dashboard-events.v1'

function displayDate(value: string) { return new Date(value).toLocaleString('sk-SK', { dateStyle: 'medium', timeStyle: 'short' }) }
function readLocalPosts(): Post[] {
  try { const data = localStorage.getItem(demoPostsKey); return data ? (JSON.parse(data) as Post[]).map((post) => ({ ...post, visible_to_all: post.visible_to_all ?? post.recipients.length === 0 })) : [] } catch { return [] }
}
function readLocalComments(): BoardComment[] {
  try { return JSON.parse(localStorage.getItem(demoCommentsKey) ?? '[]') as BoardComment[] } catch { return [] }
}
function readSelectedEvents(userId: string) {
  try { const data = JSON.parse(localStorage.getItem(eventSelectionKey) ?? '{}') as Record<string, string[]>; return data[userId] ?? [] } catch { return [] }
}
function formatCountdown(target: string, now: number) {
  const delta = Math.max(0, new Date(target).getTime() - now)
  const days = Math.floor(delta / 86400000)
  const hours = Math.floor(delta / 3600000) % 24
  const minutes = Math.floor(delta / 60000) % 60
  const seconds = Math.floor(delta / 1000) % 60
  return days ? `${days} d ${hours} h ${minutes} min` : `${hours} h ${minutes} min ${seconds} s`
}

export function DashboardCountdown({ events }: { events: EventItem[] }) {
  const cloud = useCloudSession()
  const [selected, setSelected] = useState<string[]>([])
  const [now, setNow] = useState(Date.now())
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const userId = cloud?.user.id ?? 'demo'
  const upcoming = useMemo(() => events.filter((event) => new Date(event.startsAt).getTime() > Date.now()).sort((a, b) => a.startsAt.localeCompare(b.startsAt)), [events])

  useEffect(() => {
    let active = true
    if (!cloud) { setSelected(readSelectedEvents(userId)); return }
    void cloud.client.from('member_dashboard_events').select('event_id').eq('family_id', cloud.family.id).eq('user_id', cloud.user.id)
      .then(({ data, error: loadError }) => { if (!active) return; if (loadError) setError('Výber udalostí sa nepodarilo načítať.'); else setSelected((data ?? []).map((row) => row.event_id)) })
    return () => { active = false }
  }, [cloud?.family.id, cloud?.user.id])
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer) }, [])

  const toggle = async (id: string) => {
    const next = selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]
    setError('')
    if (cloud) {
      if (next.includes(id)) {
        const { error: saveError } = await cloud.client.from('member_dashboard_events').insert({ family_id: cloud.family.id, user_id: cloud.user.id, event_id: id })
        if (saveError && saveError.code !== '23505') { setError('Udalosť sa nepodarilo pridať na nástenku.'); return }
      } else {
        const { error: saveError } = await cloud.client.from('member_dashboard_events').delete().eq('family_id', cloud.family.id).eq('user_id', cloud.user.id).eq('event_id', id)
        if (saveError) { setError('Udalosť sa nepodarilo odobrať z nástenky.'); return }
      }
    } else {
      try { const saved = JSON.parse(localStorage.getItem(eventSelectionKey) ?? '{}') as Record<string, string[]>; localStorage.setItem(eventSelectionKey, JSON.stringify({ ...saved, [userId]: next })) } catch { setError('Výber sa nepodarilo uložiť v tomto prehliadači.'); return }
    }
    setSelected(next)
  }
  const selectedEvents = upcoming.filter((event) => selected.includes(event.id))
  return <article className="card countdown-card">
    <div className="section-heading"><h2>Čoskoro nás čaká</h2><button className="text-button" type="button" onClick={() => setOpen((value) => !value)}>{open ? 'Hotovo' : 'Vybrať udalosti'}</button></div>
    <p className="card-subtitle">Na dashboard si môžeš pripnúť viac rodinných udalostí.</p>
    {open && <div className="countdown-picker">{upcoming.length ? upcoming.map((event) => <label className="countdown-option" key={event.id}><input type="checkbox" checked={selected.includes(event.id)} onChange={() => void toggle(event.id)} /><span><strong>{event.title}</strong><small>{displayDate(event.startsAt)}</small></span></label>) : <p className="empty-note">Najprv pridaj udalosť do kalendára.</p>}</div>}
    {selectedEvents.length ? <ul className="countdown-list">{selectedEvents.map((event) => <li key={event.id}><span><strong>{event.title}</strong><small>{displayDate(event.startsAt)}</small></span><b>{formatCountdown(event.startsAt, now)}</b></li>)}</ul> : <p className="empty-note">Zatiaľ nemáš vybraté žiadne blížiace sa udalosti.</p>}
    {error && <p className="auth-error" role="status">{error}</p>}
  </article>
}

async function prepareThumbnail(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Vyber obrázok.')
  const image = await createImageBitmap(file)
  const scale = Math.min(1, 480 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Obrázok sa nepodarilo spracovať.')
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height); image.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.78))
  if (!blob) throw new Error('Miniatúru sa nepodarilo pripraviť.')
  if (blob.size > 400 * 1024) throw new Error('Obrázok je príliš veľký aj po zmenšení. Skús inú fotografiu.')
  return blob
}
function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Miniatúru sa nepodarilo načítať.')); reader.onerror = () => reject(new Error('Miniatúru sa nepodarilo načítať.')); reader.readAsDataURL(blob) })
}

export default function FamilyBoard() {
  const cloud = useCloudSession()
  const [posts, setPosts] = useState<Post[]>([])
  const [comments, setComments] = useState<BoardComment[]>([])
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({})
  const [members, setMembers] = useState<Member[]>([])
  const [currentMemberId, setCurrentMemberId] = useState('')
  const [canComment, setCanComment] = useState(false)
  const [groups, setGroups] = useState<MemberGroup[]>([])
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([])
  const [visibleToAll, setVisibleToAll] = useState(false)
  const drawingCanvas = useRef<HTMLCanvasElement>(null)
  const drawingInProgress = useRef(false)
  const [hasDrawing, setHasDrawing] = useState(false)
  const [strokeWidth, setStrokeWidth] = useState(4)
  const [files, setFiles] = useState<FileRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Post | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    if (!cloud) {
      const local = readLocalPosts()
      const demoMembers = [{ id: 'demo-matej', userId: 'demo-matej', displayName: 'Ukážkový člen 1' }, { id: 'demo-rodina', userId: 'demo-rodina', displayName: 'Ukážkový člen 2' }]
      setPosts(local); setComments(readLocalComments().filter((comment) => local.some((post) => post.id === comment.post_id))); setMembers(demoMembers); setCurrentMemberId('demo-matej'); setCanComment(true); setGroups([{ id: 'demo-family', name: 'Celá domácnosť', memberIds: demoMembers.map((member) => member.id) }]); setFiles([]); setLoading(false); return
    }
    const [{ data: rows, error: postsError }, { data: fileRows, error: filesError }, roster, groupRows, commentRows, commentAccess] = await Promise.all([
      cloud.client.from('family_board_posts').select('id,title,body,created_by,created_at,updated_at,image_file_id,visible_to_all,family_board_recipients(member_id)').eq('family_id', cloud.family.id).order('created_at', { ascending: false }),
      cloud.client.from('stored_files').select('id,object_path,size_bytes,created_at').eq('family_id', cloud.family.id).eq('module_key', 'dashboard').eq('purpose', 'family_board_thumbnail').order('created_at', { ascending: false }),
      cloud.client.rpc('get_board_family_identities', { p_family_id: cloud.family.id }),
      cloud.client.rpc('get_board_family_groups', { p_family_id: cloud.family.id }),
      cloud.client.from('family_board_comments').select('id,post_id,author_member_id,body,created_at').eq('family_id', cloud.family.id).order('created_at'),
      cloud.client.rpc('can_comment_on_family_board', { p_family_id: cloud.family.id }),
    ])
    if (postsError || filesError || roster.error || groupRows.error || commentRows.error || commentAccess.error) { setError('Nástenku sa nepodarilo načítať. Skontroluj migráciu a oprávnenia.'); setLoading(false); return }
    const fileMap = new Map((fileRows ?? []).map((file) => [file.id, file as FileRow]))
    const signed = await Promise.all((rows ?? []).map(async (row) => {
      const imageFile = row.image_file_id ? fileMap.get(row.image_file_id) : undefined
      if (!imageFile) return { ...row, recipients: (row.family_board_recipients ?? []).map((item: { member_id: string }) => item.member_id) } as Post
      const { data } = await cloud.client.storage.from(bucket).createSignedUrl(imageFile.object_path, 3600)
      return { ...row, recipients: (row.family_board_recipients ?? []).map((item: { member_id: string }) => item.member_id), imageUrl: data?.signedUrl } as Post
    }))
    const identities = (roster.data ?? []) as { member_id: string; user_id: string; display_name: string }[]
    setPosts(signed); setComments((commentRows.data ?? []) as BoardComment[]); setFiles((fileRows ?? []) as FileRow[])
    setMembers(identities.map((member) => ({ id: member.member_id, userId: member.user_id, displayName: member.display_name })))
    setCurrentMemberId(identities.find((member) => member.user_id === cloud.user.id)?.member_id ?? '')
    setCanComment(Boolean(commentAccess.data))
    setGroups((groupRows.data ?? []).map((group: { group_id: string; group_name: string; member_ids: string[] }) => ({ id: group.group_id, name: group.group_name, memberIds: group.member_ids })))
    setLoading(false)
  }, [cloud?.family.id, cloud?.user.id])

  useEffect(() => { void load() }, [load])
  const memberNames = useMemo(() => new Map(members.map((member) => [member.id, member.displayName])), [members])
  const userNames = useMemo(() => new Map(members.map((member) => [member.userId, member.displayName])), [members])

  const uploadImage = async (file: File) => {
    if (!cloud) return null
    const blob = await prepareThumbnail(file)
    const id = crypto.randomUUID(); const path = `${cloud.family.id}/dashboard/${id}.jpg`
    const { error: uploadError } = await cloud.client.storage.from(bucket).upload(path, blob, { contentType: 'image/jpeg', upsert: false })
    if (uploadError) throw uploadError
    const { data, error: insertError } = await cloud.client.from('stored_files').insert({ family_id: cloud.family.id, bucket_id: bucket, object_path: path, module_key: 'dashboard', purpose: 'family_board_thumbnail', mime_type: 'image/jpeg', size_bytes: blob.size }).select('id').single()
    if (insertError) { await cloud.client.storage.from(bucket).remove([path]); throw insertError }
    return { id: data.id as string, path, size: blob.size }
  }

  const addComment = async (postId: string) => {
    const body = (commentDrafts[postId] ?? '').trim()
    if (!body || body.length > 1200 || !canComment) return
    if (cloud && !currentMemberId) { setError('Tvoj člen domácnosti sa nepodarilo overiť. Obnov nástenku.'); return }
    setBusy(true); setError('')
    try {
      if (!cloud) {
        const next: BoardComment = { id: crypto.randomUUID(), post_id: postId, author_member_id: currentMemberId, body, created_at: new Date().toISOString() }
        const all = [...comments, next]
        localStorage.setItem(demoCommentsKey, JSON.stringify(all)); setComments(all)
      } else {
        const { data, error: insertError } = await cloud.client.from('family_board_comments').insert({ family_id: cloud.family.id, post_id: postId, author_member_id: currentMemberId, body }).select('id,post_id,author_member_id,body,created_at').single()
        if (insertError) throw insertError
        setComments((current) => [...current, data as BoardComment])
      }
      setCommentDrafts((current) => ({ ...current, [postId]: '' }))
    } catch (reason) { setError(reason instanceof Error ? `Komentár sa nepodarilo pridať: ${reason.message}` : 'Komentár sa nepodarilo pridať.') }
    finally { setBusy(false) }
  }

  const deleteComment = async (comment: BoardComment) => {
    if (!window.confirm('Odstrániť tento komentár?')) return
    setBusy(true); setError('')
    try {
      if (cloud) {
        const { error: deleteError } = await cloud.client.from('family_board_comments').delete().eq('id', comment.id).eq('family_id', cloud.family.id)
        if (deleteError) throw deleteError
      } else {
        const next = comments.filter((item) => item.id !== comment.id)
        localStorage.setItem(demoCommentsKey, JSON.stringify(next))
      }
      setComments((current) => current.filter((item) => item.id !== comment.id))
    } catch (reason) { setError(reason instanceof Error ? `Komentár sa nepodarilo odstrániť: ${reason.message}` : 'Komentár sa nepodarilo odstrániť.') }
    finally { setBusy(false) }
  }

  const clearDrawing = () => {
    const canvas = drawingCanvas.current
    if (canvas) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
    drawingInProgress.current = false
    setHasDrawing(false)
  }

  const drawPointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = drawingCanvas.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const bounds = canvas.getBoundingClientRect()
    const x = (event.clientX - bounds.left) * canvas.width / bounds.width
    const y = (event.clientY - bounds.top) * canvas.height / bounds.height
    if (event.type === 'pointerdown') {
      canvas.setPointerCapture(event.pointerId)
      drawingInProgress.current = true
      context.beginPath()
      context.moveTo(x, y)
      context.lineWidth = strokeWidth
      context.strokeStyle = '#000000'
      context.lineCap = 'round'
      context.lineJoin = 'round'
      context.lineTo(x + 0.1, y + 0.1)
      context.stroke()
      setHasDrawing(true)
    } else if (event.type === 'pointermove' && drawingInProgress.current) {
      context.lineTo(x, y)
      context.stroke()
    } else if (event.type === 'pointerup' || event.type === 'pointercancel') {
      drawingInProgress.current = false
      context.closePath()
    }
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form)
    const title = String(data.get('title') ?? '').trim(); const body = String(data.get('body') ?? '').trim()
    const recipients = selectedRecipients.filter((id) => memberNames.has(id))
    const image = data.get('image')
    let imageFile = image instanceof File && image.size ? image : null
    if (!imageFile && hasDrawing && drawingCanvas.current) {
      const canvas = drawingCanvas.current
      const exportCanvas = document.createElement('canvas')
      exportCanvas.width = canvas.width
      exportCanvas.height = canvas.height
      const exportContext = exportCanvas.getContext('2d')
      if (exportContext) exportContext.fillStyle = '#ffffff'
      exportContext?.fillRect(0, 0, exportCanvas.width, exportCanvas.height)
      exportContext?.drawImage(canvas, 0, 0)
      const drawingBlob = exportContext ? await new Promise<Blob | null>((resolve) => exportCanvas.toBlob(resolve, 'image/jpeg', 0.9)) : null
      if (drawingBlob) imageFile = new File([drawingBlob], 'mauli-kresba.jpg', { type: 'image/jpeg' })
    }
    if (!title || !body) return
    if (!visibleToAll && recipients.length === 0) { setError('Vyber aspoň jedného adresáta alebo celú domácnosť.'); return }
    setBusy(true); setError('')
    try {
      if (!cloud) {
        const demoImage = imageFile ? await blobToDataUrl(await prepareThumbnail(imageFile)) : data.get('removeImage') === 'on' ? undefined : editing?.imageUrl
        const next: Post = editing ? { ...editing, title, body, updated_at: new Date().toISOString(), visible_to_all: visibleToAll, recipients, imageUrl: demoImage } : { id: crypto.randomUUID(), title, body, created_by: 'demo-matej', created_at: new Date().toISOString(), image_file_id: null, visible_to_all: visibleToAll, recipients, imageUrl: demoImage }
        const all = editing ? posts.map((post) => post.id === editing.id ? next : post) : [next, ...posts]
        localStorage.setItem(demoPostsKey, JSON.stringify(all)); setPosts(all)
      } else {
        let uploaded: { id: string; path: string; size: number } | null = null
        if (imageFile) uploaded = await uploadImage(imageFile)
        const imageId = uploaded?.id ?? (data.get('removeImage') === 'on' ? null : editing?.image_file_id ?? null)
        if (editing) {
          const { error: updateError } = await cloud.client.from('family_board_posts').update({ title, body, image_file_id: imageId, visible_to_all: visibleToAll, updated_at: new Date().toISOString() }).eq('id', editing.id).eq('family_id', cloud.family.id)
          if (updateError) { if (uploaded) { await cloud.client.storage.from(bucket).remove([uploaded.path]); await cloud.client.from('stored_files').delete().eq('id', uploaded.id) } throw updateError }
          await cloud.client.from('family_board_recipients').delete().eq('post_id', editing.id).eq('family_id', cloud.family.id)
          if (recipients.length) { const { error: recipientError } = await cloud.client.from('family_board_recipients').insert(recipients.map((member_id) => ({ family_id: cloud.family.id, post_id: editing.id, member_id }))); if (recipientError) throw recipientError }
          const replaced = uploaded ? files.find((item) => item.id === editing.image_file_id) : data.get('removeImage') === 'on' ? files.find((item) => item.id === editing.image_file_id) : undefined
          if (replaced) { const { error: storageError } = await cloud.client.storage.from(bucket).remove([replaced.object_path]); if (!storageError) await cloud.client.from('stored_files').delete().eq('id', replaced.id) }
        } else {
          const { data: created, error: insertError } = await cloud.client.from('family_board_posts').insert({ family_id: cloud.family.id, title, body, image_file_id: imageId, visible_to_all: visibleToAll }).select('id').single()
          if (insertError) { if (uploaded) { await cloud.client.storage.from(bucket).remove([uploaded.path]); await cloud.client.from('stored_files').delete().eq('id', uploaded.id) } throw insertError }
          if (recipients.length) { const { error: recipientError } = await cloud.client.from('family_board_recipients').insert(recipients.map((member_id) => ({ family_id: cloud.family.id, post_id: created.id, member_id }))); if (recipientError) throw recipientError }
        }
        await load()
      }
      form.reset(); setEditing(null); setSelectedRecipients([]); setVisibleToAll(false); clearDrawing()
    } catch (reason) { setError(reason instanceof Error ? `Záznam sa nepodarilo uložiť: ${reason.message}` : 'Záznam sa nepodarilo uložiť.') }
    finally { setBusy(false) }
  }

  const deletePost = async (post: Post) => {
    if (!window.confirm(`Naozaj odstrániť odkaz „${post.title}“ aj jeho obrázok?`)) return
    setBusy(true); setError('')
    try {
      if (!cloud) { const all = posts.filter((item) => item.id !== post.id); const remainingComments = comments.filter((item) => item.post_id !== post.id); localStorage.setItem(demoPostsKey, JSON.stringify(all)); localStorage.setItem(demoCommentsKey, JSON.stringify(remainingComments)); setPosts(all); setComments(remainingComments) }
      else {
        const imageFile = files.find((file) => file.id === post.image_file_id)
        const { error: deleteError } = await cloud.client.from('family_board_posts').delete().eq('id', post.id).eq('family_id', cloud.family.id)
        if (deleteError) throw deleteError
        if (imageFile) { const { error: storageError } = await cloud.client.storage.from(bucket).remove([imageFile.object_path]); if (storageError) throw new Error('Odkaz bol odstránený, ale obrázok zostal na serveri. Odstráň ho v správe miniatúr.'); const { error: metadataError } = await cloud.client.from('stored_files').delete().eq('id', imageFile.id); if (metadataError) throw new Error('Obrázok bol odstránený zo Storage, metadáta sa nepodarilo upratať.') }
        await load()
      }
      if (editing?.id === post.id) { setEditing(null); setVisibleToAll(false); setSelectedRecipients([]) }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Odkaz sa nepodarilo odstrániť.') }
    finally { setBusy(false) }
  }

  const removeThumbnail = async (file: FileRow) => {
    setBusy(true); setError('')
    try {
      if (!cloud) return
      const parent = posts.find((post) => post.image_file_id === file.id)
      if (parent) { const { error: updateError } = await cloud.client.from('family_board_posts').update({ image_file_id: null }).eq('id', parent.id).eq('family_id', cloud.family.id); if (updateError) throw updateError }
      const { error: storageError } = await cloud.client.storage.from(bucket).remove([file.object_path]); if (storageError) throw storageError
      const { error: metadataError } = await cloud.client.from('stored_files').delete().eq('id', file.id); if (metadataError) throw metadataError
      await load()
    } catch (reason) { setError(reason instanceof Error ? `Miniatúru sa nepodarilo odstrániť: ${reason.message}` : 'Miniatúru sa nepodarilo odstrániť.') }
    finally { setBusy(false) }
  }

  const toggleMemberRecipient = (id: string) => { setVisibleToAll(false); setSelectedRecipients((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]) }
  const toggleGroupRecipients = (group: MemberGroup) => { setVisibleToAll(false); setSelectedRecipients((current) => {
    const ids = group.memberIds.filter((id) => memberNames.has(id))
    if (ids.length && ids.every((id) => current.includes(id))) return current.filter((id) => !ids.includes(id))
    return [...new Set([...current, ...ids])]
  }) }

  return <>
    <section className="page-title"><div><p className="date-label">RODINNÝ PRIESTOR</p><h1>Nástenka</h1><p className="welcome-copy">Odkazy a malé pozdravy pre celú rodinu. Uvidia ich členovia s prístupom k dashboardu.</p></div></section>
    <div className="board-layout">
      <section className="card page-card"><div className="section-heading"><h2>Rodinné odkazy</h2><span className="demo-label">{cloud ? 'SÚKROMNÉ' : 'DEMO'}</span></div>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {loading ? <p className="empty-note">Načítavam nástenku…</p> : posts.length ? <ul className="board-list">{posts.map((post) => {
          const postComments = comments.filter((comment) => comment.post_id === post.id)
          return <li className="board-post" key={post.id}>
            <div className="board-post__content">
              <div className="board-post__meta"><strong>{userNames.get(post.created_by) ?? 'Člen domácnosti'}</strong><time>{displayDate(post.created_at)}{post.updated_at && post.updated_at !== post.created_at ? ' · upravené' : ''}</time></div>
              <h3>{post.title}</h3>
              {post.imageUrl && <a className="board-post__image" href={post.imageUrl} target="_blank" rel="noreferrer"><img src={post.imageUrl} alt={`Miniatúra: ${post.title}`} /></a>}
              <p>{post.body}</p>
              <span className="board-post__audience">Pre: {post.visible_to_all ? 'celú domácnosť' : post.recipients.map((id) => memberNames.get(id) ?? 'Člen domácnosti').join(', ')}</span>
              <section className="board-comments" aria-label={`Komentáre k odkazu ${post.title}`}>
                <div className="board-comments__heading"><strong>Komentáre</strong><span>{postComments.length}</span></div>
                {postComments.length ? <ul className="board-comment-list">{postComments.map((comment) => <li key={comment.id}>
                  <div className="board-comment__meta"><strong>{memberNames.get(comment.author_member_id) ?? 'Bývalý člen domácnosti'}</strong><time>{displayDate(comment.created_at)}</time></div>
                  <p>{comment.body}</p>
                  {comment.author_member_id === currentMemberId && <button className="text-button danger-text" type="button" disabled={busy} onClick={() => void deleteComment(comment)}>Odstrániť komentár</button>}
                </li>)}</ul> : <p className="board-comments__empty">Zatiaľ bez komentárov.</p>}
                {canComment && <form className="board-comment-form" onSubmit={(event) => { event.preventDefault(); void addComment(post.id) }}>
                  <label htmlFor={`comment-${post.id}`}>Pridať komentár<textarea id={`comment-${post.id}`} value={commentDrafts[post.id] ?? ''} onChange={(event) => setCommentDrafts((current) => ({ ...current, [post.id]: event.target.value }))} maxLength={1200} rows={2} placeholder="Napíš krátku odpoveď…" /></label>
                  <button className="secondary-button" type="submit" disabled={busy || !(commentDrafts[post.id] ?? '').trim()}>Odoslať</button>
                </form>}
              </section>
            </div>
            <div className="board-post__actions"><button className="text-button" type="button" onClick={() => { setEditing(post); setSelectedRecipients(post.recipients); setVisibleToAll(post.visible_to_all) }}>Upraviť</button><button className="text-button danger-text" type="button" disabled={busy} onClick={() => void deletePost(post)}>Vymazať</button></div>
          </li>
        })}</ul> : <p className="empty-note">Zatiaľ tu nie je odkaz. Pridaj prvý pozdrav alebo poznámku.</p>}
      </section>
      <form className="card form-card board-form" onSubmit={(event) => void submit(event)}>
        <h2>{editing ? 'Upraviť odkaz' : 'Nový odkaz'}</h2><p className="card-subtitle">Môžeš vybrať viacerých adresátov a pridať malú fotku.</p>
        <label>Nadpis<input key={`title-${editing?.id ?? 'new'}`} name="title" defaultValue={editing?.title ?? ''} maxLength={100} placeholder="Napríklad Dobré ráno" required /></label>
        <label>Odkaz<textarea key={`body-${editing?.id ?? 'new'}`} name="body" defaultValue={editing?.body ?? ''} maxLength={1200} rows={4} placeholder="Čo chceš rodine povedať?" required /></label>
        <fieldset className="recipient-picker"><legend>Komu je určený?</legend>
          {groups.length > 0 && <div className="recipient-group-list"><strong>Skupiny</strong>{groups.map((group) => { const ids = group.memberIds.filter((id) => memberNames.has(id)); const checked = ids.length > 0 && ids.every((id) => selectedRecipients.includes(id)); return <label className="recipient-option recipient-group-option" key={group.id}><input type="checkbox" checked={checked} onChange={() => toggleGroupRecipients(group)} /><span><strong>{group.name}</strong><small>{ids.length} {ids.length === 1 ? 'člen' : ids.length < 5 ? 'členovia' : 'členov'}</small></span></label> })}</div>}
          <label className="recipient-option recipient-group-option"><input type="checkbox" checked={visibleToAll} onChange={(event) => { const checked = event.currentTarget.checked; setVisibleToAll(checked); if (checked) setSelectedRecipients([]) }} /><span><strong>Celá domácnosť</strong><small>Odkaz uvidia všetci členovia domácnosti</small></span></label>
          <div className="recipient-member-list"><strong>Jednotliví členovia</strong>{members.map((member) => <label className="recipient-option" key={member.id}><input type="checkbox" checked={selectedRecipients.includes(member.id)} onChange={() => toggleMemberRecipient(member.id)} />{member.displayName}</label>)}</div>
        </fieldset>
        <label>Miniatúra<input name="image" type="file" accept="image/*" capture="environment" /><small>Automaticky zmenšíme obrázok na max. 480 px. Ukladá sa súkromne.</small></label>
        <div className="board-drawing"><div className="section-heading"><strong>Nakresliť odkaz</strong><button className="text-button" type="button" onClick={clearDrawing}>Vymazať kresbu</button></div><p className="card-subtitle">Kresli prstom alebo myšou. Používa sa iba ceruzka.</p><label>Hrúbka čiary<select value={strokeWidth} onChange={(event) => setStrokeWidth(Number(event.currentTarget.value))}><option value={2}>Tenká</option><option value={4}>Stredná</option><option value={7}>Hrubá</option></select></label><canvas ref={drawingCanvas} className="board-drawing__canvas" width={720} height={360} aria-label="Plocha na kreslenie odkazu" onPointerDown={drawPointer} onPointerMove={drawPointer} onPointerUp={drawPointer} onPointerCancel={drawPointer} /></div>
        {editing?.imageUrl && <label className="recipient-option"><input name="removeImage" type="checkbox" />Odstrániť existujúcu fotku pri uložení</label>}
        <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Ukladám…' : editing ? 'Uložiť zmeny' : 'Pridať na nástenku'}</button>
        {editing && <button className="text-button" type="button" onClick={() => { setEditing(null); setSelectedRecipients([]); setVisibleToAll(false) }}>Zrušiť úpravy</button>}
      </form>
      {cloud && <section className="card page-card thumbnail-manager"><div className="section-heading"><h2>Správa miniatúr</h2><span className="demo-label">{files.length} obrázkov</span></div><p className="card-subtitle">Spolu {(files.reduce((sum, file) => sum + file.size_bytes, 0) / 1024).toFixed(0)} kB v súkromnom úložisku.</p>
        {files.length ? <ul className="thumbnail-list">{files.map((file) => { const post = posts.find((item) => item.image_file_id === file.id); return <li key={file.id}><span>{post?.title ?? 'Nepoužitá miniatúra'} · {(file.size_bytes / 1024).toFixed(0)} kB</span><button className="text-button danger-text" type="button" disabled={busy} onClick={() => void removeThumbnail(file)}>Vymazať obrázok</button></li> })}</ul> : <p className="empty-note">Zatiaľ nie sú uložené žiadne miniatúry.</p>}
      </section>}
    </div>
  </>
}

