import { useEffect, useRef, useState } from 'react'
import { Button, Modal } from '../../components/ui'
import type { Item } from '../../types'
import { decodePhoto, squareCrop, webp } from './photo'
import { listVitrine, saveVitrine, seedItems, type Photo, type VitrineRecord } from './pilotStore'

const MAX_PHOTOS = 5

function Thumbnail({ photo }: { photo: Photo }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const created = URL.createObjectURL(photo.blob)
    setUrl(created)
    return () => URL.revokeObjectURL(created)
  }, [photo.blob])
  return url ? <img src={url} alt={photo.alt} width={1600} height={1600} className="aspect-square w-full rounded-lg object-cover" /> : null
}

export function VitrineEditor({ item, onClose }: { item: Item; onClose: () => void }) {
  const [photos, setPhotos] = useState<Photo[]>([])
  const [visible, setVisible] = useState(false)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState<ImageBitmap | null>(null)
  const [x, setX] = useState(50)
  const [y, setY] = useState(50)
  const [alt, setAlt] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    let active = true
    void listVitrine().then((rows) => {
      if (!active) return
      const current = rows.find((row) => row.item.id === item.id)
      setPhotos(current?.photos ?? [])
      setVisible(current?.visible ?? seedItems.some((row) => row.id === item.id))
      setReady(true)
    }).catch(() => { if (active) setError('Não consegui acessar o armazenamento da prévia neste navegador.') })
    return () => { active = false; mounted.current = false }
  }, [item.id])

  useEffect(() => () => pending?.close(), [pending])
  useEffect(() => {
    if (pending && canvas.current) squareCrop(canvas.current, pending, x, y)
  }, [pending, x, y])

  const choose = async (file: File) => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const bitmap = await decodePhoto(file)
      if (!mounted.current) { bitmap.close(); return }
      setX(50); setY(50); setAlt('')
      setPending(bitmap)
    } catch (err) { if (mounted.current) setError(err instanceof Error ? err.message : 'Não foi possível abrir a foto.') }
    finally { if (mounted.current) setBusy(false) }
  }

  const add = async () => {
    if (!pending || !canvas.current || busy || photos.length >= MAX_PHOTOS) return
    setBusy(true)
    setError('')
    try {
      const blob = await webp(canvas.current)
      if (blob.size > 1024 * 1024) throw new Error('A foto ficou grande após a conversão. Tente uma imagem menos detalhada.')
      setPhotos((current) => [...current, { key: crypto.randomUUID(), blob, alt: alt.trim() || item.nome }])
      setPending(null)
      setMessage('Foto adicionada. Salve para aplicar na prévia.')
    } catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível adicionar a foto.') }
    finally { setBusy(false) }
  }

  const save = async () => {
    if (!ready || busy || pending) return
    setBusy(true)
    setError('')
    try {
      const row: VitrineRecord = {
        item: { id: item.id, nome: item.nome, descricao: item.descricao, tipo: item.categoria, unitCents: item.precoUnitario, areaCents: item.precoM2 },
        visible,
        photos,
      }
      await saveVitrine(row)
      setMessage('Salvo na prévia deste navegador.')
    } catch {
      setError('Não consegui guardar as alterações. Confira o espaço do navegador e tente novamente.')
    } finally { setBusy(false) }
  }
  const changed = () => { setMessage('Alteração pendente. Salve para aplicar na prévia.'); setError('') }
  const buttonClass = 'rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50'

  return <Modal open title="Fotos da vitrine" onClose={() => { if (!busy) onClose() }}
    footer={<div className="grid w-full gap-2 sm:flex sm:justify-end">
      <a href="/produtos" className={buttonClass} target="_blank" rel="noreferrer">Ver vitrine piloto</a>
      <Button type="button" onClick={() => void save()} disabled={!ready || busy || !!pending}>Salvar na prévia</Button>
    </div>}>
    <div className="space-y-4">
      <div><p className="font-semibold text-slate-900">{item.nome}</p>
        <p className="text-sm text-slate-600">Use fotos quadradas de 1600 × 1600 px. Até {MAX_PHOTOS} fotos, em JPG, PNG ou WebP, de até 8 MB cada.</p>
      </div>
      <label className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm font-medium">
        <input type="checkbox" checked={visible} disabled={!ready || busy} onChange={(e) => { setVisible(e.target.checked); changed() }} />
        Mostrar na vitrine piloto
      </label>
      <p className="text-xs leading-relaxed text-slate-600">A configuração e as fotos ficam apenas neste navegador. Nada é enviado ao sistema real, à loja pública ou ao WhatsApp.</p>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{message}</p>}
      {photos.length > 0 && <ol aria-label="Fotos selecionadas" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {photos.map((p, i) => <li key={p.key} className="space-y-2 rounded-xl border border-slate-200 p-2">
          <Thumbnail photo={p} />
          <p className="break-words text-xs text-slate-700">{i === 0 ? 'Capa' : 'Foto adicional'} · {p.alt}</p>
          <div className="grid gap-1.5">
            {i !== 0 && <button type="button" className={buttonClass} disabled={busy} onClick={() => {
              setPhotos((cur) => [p, ...cur.filter((q) => q.key !== p.key)]); changed()
            }}>Usar como capa</button>}
            <button type="button" className={buttonClass} disabled={busy} onClick={() => {
              setPhotos((cur) => cur.filter((q) => q.key !== p.key)); changed()
            }} aria-label={`Remover foto ${p.alt}`}>Remover foto</button>
          </div>
        </li>)}
      </ol>}
      {!pending && photos.length < MAX_PHOTOS && <label className="block text-sm font-medium">
        Adicionar foto
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={!ready || busy}
          className="mt-1 block max-w-full rounded-lg border border-slate-300 p-2 text-sm"
          onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (file) void choose(file) }} />
      </label>}
      {pending && <div className="space-y-3 rounded-xl border border-slate-200 p-3">
        <p className="font-medium">Prévia do recorte quadrado</p>
        <canvas ref={canvas} aria-label="Foto recortada" className="mx-auto block aspect-square w-full max-w-56 rounded-lg" />
        {pending.width !== pending.height && <label className="block text-sm">
          Posição {pending.width > pending.height ? 'horizontal' : 'vertical'}
          <input type="range" className="block w-full" min={0} max={100} value={pending.width > pending.height ? x : y}
            onChange={(e) => (pending.width > pending.height ? setX : setY)(Number(e.target.value))} />
        </label>}
        <label className="block text-sm">Descrição da foto (acessibilidade)
          <input className="mt-1 block w-full rounded-lg border border-slate-300 p-2" maxLength={120} value={alt} onChange={(e) => setAlt(e.target.value)} placeholder={item.nome} />
        </label>
        <div className="grid gap-2 sm:flex">
          <Button type="button" onClick={() => void add()} disabled={busy}>Usar este recorte</Button>
          <button type="button" className={buttonClass} disabled={busy} onClick={() => setPending(null)}>Cancelar foto</button>
        </div>
      </div>}
    </div>
  </Modal>
}
