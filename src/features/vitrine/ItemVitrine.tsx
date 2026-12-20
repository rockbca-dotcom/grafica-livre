import { useEffect, useRef, useState } from 'react'
import { Button, inputClass } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../data/supabaseClient'
import { decodePhoto, renderPhoto, squareCrop } from './connectedPhoto'

type Foto = { imagem: string; alt: string }
type Config = { selecionado: boolean; revisao: number; fotos: Foto[] }
const empty: Config = { selecionado: false, revisao: 0, fotos: [] }
const envUrl = import.meta.env.VITE_VITRINE_API_URL as string | undefined
// Conservative opt-in: a dedicated staging deployment may activate it; default builds do not.
const endpoint = envUrl === 'https://tgxknduihvgpuuxutgpp.supabase.co/functions/v1/catalogo-site' ? envUrl : ''
export const vitrineAtiva = Boolean(endpoint)
export async function atualizarCatalogoSite(): Promise<number> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token
  if (!endpoint || !token) throw new Error('Entre com a conta de proprietário para atualizar a loja.')
  const r = await fetch(endpoint+'?modo=sync', {
    method:'POST',headers:{Authorization:'Bearer '+token},credentials:'omit',cache:'no-store',
    redirect:'error',signal:AbortSignal.timeout(22_000)
  })
  const json = await r.json()
  if (!r.ok || !Number.isSafeInteger(json.quantidade)) throw new Error('Não foi possível atualizar a loja agora.')
  return json.quantidade
}

async function visibilidade(signal: AbortSignal, item?: { id: string; visivel: boolean }) {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token
  if (!endpoint || !token) throw new Error('Entre com a conta de proprietário para gerenciar a vitrine.')
  signal.throwIfAborted()
  const query = new URLSearchParams({ modo: 'visibilidade' })
  if (item) query.set('item', item.id)
  const response = await fetch(`${endpoint}?${query}`, {
    method: item ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(item ? { 'Content-Type': 'application/json' } : {}) },
    body: item ? JSON.stringify({ visivel: item.visivel }) : undefined,
    credentials: 'omit', cache: 'no-store', redirect: 'error', signal,
  })
  if (!response.ok) throw new Error('Não foi possível confirmar a visibilidade na vitrine.')
  return response.json()
}

export async function listarVisiveis(signal: AbortSignal): Promise<Set<string>> {
  const data = await visibilidade(signal)
  if (!Array.isArray(data.visiveis) || data.visiveis.some((id: unknown) => typeof id !== 'string')) {
    throw new Error('Não foi possível carregar a seleção da vitrine.')
  }
  return new Set(data.visiveis)
}

export async function salvarVisibilidade(id: string, visivel: boolean) {
  const data = await visibilidade(AbortSignal.timeout(14_000), { id, visivel })
  if (data.item !== id || data.visivel !== visivel) {
    throw new Error('A seleção da vitrine não foi confirmada.')
  }
}

async function request(itemId: string, signal: AbortSignal, draft?: Config): Promise<Config> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token
  if (!endpoint || !token) throw new Error('Entre com a conta de proprietário para gerenciar a vitrine.')
  signal.throwIfAborted()
  const data = await fetch(`${endpoint}?item=${encodeURIComponent(itemId)}`, {
    method: draft ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(draft ? { 'Content-Type': 'application/json' } : {}) },
    body: draft ? JSON.stringify(draft) : undefined, credentials: 'omit', cache: 'no-store', redirect: 'error', signal,
  })
  const payload = await data.json()
  if (!data.ok) throw new Error(payload.erro || 'Serviço da vitrine indisponível.')
  if (!payload.registro) return empty
  // The write API replies with revision and selection; its successful upload is already in draft.
  return { ...draft, ...payload.registro } as Config
}

export default function ItemVitrine({ id, nome, salvo }: { id: string; nome: string; salvo: boolean }) {
  const { cloudMode, role } = useAuth()
  const canEdit = vitrineAtiva && cloudMode && role === 'owner'
  const [draft, setDraft] = useState<Config | null>(null)
  const [stored, setStored] = useState<Config | null>(null)
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState(false)
  const [issue, setIssue] = useState('')
  const [message, setMessage] = useState('')
  const [version, setVersion] = useState(0)
  const [image, setImage] = useState<ImageBitmap | null>(null)
  const [pos, setPos] = useState(50)
  const [alt, setAlt] = useState('')
  const crop = useRef<HTMLCanvasElement>(null)
  const lifetime = useRef<AbortController | null>(null)
  useEffect(() => {
    if (!salvo || !canEdit) return
    const controller = new AbortController()
    lifetime.current = controller
    void request(id, AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)])).then((data) => {
      if (!controller.signal.aborted) { setDraft(data); setStored(data) }
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setIssue(error.message)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [id, salvo, canEdit, version])
  useEffect(() => {
    if (image && crop.current) squareCrop(crop.current, image, pos, pos)
  }, [image, pos])
  useEffect(() => () => image?.close(), [image])

  if (!canEdit) return null
  const changed = draft !== stored
  function reload() {
    setDraft(null); setLoading(true); setIssue(''); setMessage('')
    setVersion((value) => value + 1)
  }
  async function save() {
    if (!draft || !lifetime.current || working) return
    const controller = lifetime.current
    setWorking(true); setIssue(''); setMessage('')
    try {
      const next = await request(id, AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]), draft)
      if (controller.signal.aborted) return
      setDraft(next); setStored(next)
      setMessage(next.selecionado ? 'Fotos salvas. Capa liberada no site.' : 'Fotos salvas. Capa não exibida no site.')
    } catch (error) {
      if (!controller.signal.aborted) setIssue(error instanceof Error ? error.message : 'Não foi possível salvar as fotos.')
    } finally {
      if (!controller.signal.aborted) setWorking(false)
    }
  }
  return (
    <section aria-label="Fotos na loja" className="mt-5 space-y-3 rounded-lg border border-slate-200 p-4">
      <h3 className="font-semibold">Fotos na loja</h3>
      {!salvo ? <p className="text-sm text-slate-600">Salve este item antes de adicionar as fotos.</p>
        : loading ? <p role="status">Carregando fotos…</p>
        : !draft ? <><p role="alert">A vitrine não carregou. {issue} O cadastro do item continua disponível.</p><Button type="button" variant="secondary" onClick={reload}>Tentar novamente</Button></>
        : <>
          <p className="text-sm text-slate-600">Se o item estiver visível na vitrine, ele pode aparecer mesmo sem foto. Este controle muda só a capa, não a visibilidade do item.</p>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={draft.selecionado} disabled={working || !!image} onChange={(e) => setDraft({ ...draft, selecionado: e.target.checked })} />
            Exibir capa no site
          </label>
          {draft.fotos.length > 0 && <ul className="grid gap-3 sm:grid-cols-3">
            {draft.fotos.map((photo, index) => <li key={index} className="space-y-2 rounded-lg border border-slate-200 p-2">
              <img className="aspect-square w-full rounded object-cover" src={photo.imagem} alt={photo.alt || nome} width={1600} height={1600} />
              <p className="text-xs font-medium">{index === 0 ? 'Foto de capa' : `Foto ${index + 1}`}</p>
              <div className="flex flex-col gap-2">
                {index !== 0 && <Button type="button" variant="secondary" disabled={working || !!image} onClick={() => setDraft({ ...draft, fotos: [photo, ...draft.fotos.filter((_, i) => i !== index)] })}>Usar como capa</Button>}
                <Button type="button" variant="secondary" disabled={working || !!image} onClick={() => setDraft({ ...draft, fotos: draft.fotos.filter((_, i) => i !== index) })}>Remover foto {index + 1}</Button>
              </div>
            </li>)}
          </ul>}
          {!image && draft.fotos.length < 5 &&
            <label className="block space-y-1 text-sm font-medium"><span>Adicionar foto (JPG, PNG ou WebP de até 8 MB)</span>
              <input className={inputClass} type="file" accept="image/jpeg,image/png,image/webp" disabled={working} onChange={async (e) => {
                const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''
                if (!file || !lifetime.current) return
                const controller = lifetime.current
                setWorking(true); setIssue(''); setMessage('')
                try {
                  const decoded = await decodePhoto(file)
                  if (controller.signal.aborted) decoded.close()
                  else { setPos(50); setAlt(''); setImage(decoded) }
                } catch (error) {
                  if (!controller.signal.aborted) setIssue(error instanceof Error ? error.message : 'Foto inválida.')
                } finally {
                  if (!controller.signal.aborted) setWorking(false)
                }
              }} />
            </label>}
          {image && <div className="space-y-3 rounded-lg bg-slate-50 p-3">
            <canvas ref={crop} aria-label="Prévia do recorte" className="aspect-square w-full max-w-44 rounded" />
            <label className="block text-sm">Posição do recorte
              <input className="block w-full max-w-56" type="range" min={0} max={100} value={pos} onChange={(e) => setPos(+e.target.value)} />
            </label>
            <label className="block text-sm">Descrição da foto
              <input className={inputClass} value={alt} maxLength={120} onChange={(e) => setAlt(e.target.value)} placeholder={nome} />
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="button" onClick={() => {
                try {
                  const imagem = renderPhoto(image, pos)
                  setDraft({ ...draft, selecionado: draft.fotos.length === 0 ? true : draft.selecionado, fotos: [...draft.fotos, { imagem, alt: (alt.trim() || nome).slice(0, 120) }] })
                  setImage(null); setIssue('')
                } catch (error) { setIssue(error instanceof Error ? error.message : 'Falha ao recortar.') }
              }}>Usar recorte</Button>
              <Button type="button" variant="secondary" onClick={() => { setImage(null); setIssue('') }}>Cancelar foto</Button>
            </div>
          </div>}
          {issue && <p role="alert" className="text-sm text-red-700">{issue}</p>}
          <p role="status" className="text-sm text-slate-600">{message || (changed ? 'Fotos e seleção ainda não salvas.' : '')}</p>
          <Button type="button" disabled={!changed || working || !!image} onClick={() => void save()}>{working ? 'Aguarde…' : 'Salvar fotos e seleção'}</Button>
        </>}
    </section>
  )
}
