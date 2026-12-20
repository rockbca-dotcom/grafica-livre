import { supabase } from './supabaseClient'
import { MAX_FOTO, MAX_FOTOS, type FotosProjeto, type Projeto } from '../lib/projetos'

const bucket = 'projetos-amei-fotos'
const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'
const caminhoFoto = new RegExp('^' + uuid + '/' + uuid + '/[a-f0-9]{64}\\.jpg$')
const jpegEmbutido = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/
const grupos = ['antes', 'depois'] as const

async function mapearFotos(fotos: FotosProjeto, fn: (foto: string) => Promise<string>): Promise<FotosProjeto> {
  const resultado: FotosProjeto = { antes: [], depois: [] }
  for (const grupo of grupos) {
    for (let i = 0; i < fotos[grupo].length; i += 4) {
      resultado[grupo].push(...await Promise.all(fotos[grupo].slice(i, i + 4).map(fn)))
    }
  }
  return resultado
}

function blobJpeg(foto: string): Blob {
  if (foto.length > MAX_FOTO || !jpegEmbutido.test(foto)) throw new Error('Há uma foto com formato inválido.')
  const pixels = Uint8Array.from(atob(foto.slice('data:image/jpeg;base64,'.length)), c => c.charCodeAt(0))
  if (pixels[0] !== 255 || pixels[1] !== 216 || pixels[2] !== 255) throw new Error('Há uma foto com formato inválido.')
  return new Blob([pixels], { type: 'image/jpeg' })
}

function lerJpeg(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader()
    leitor.onload = () => {
      const foto = leitor.result
      if (typeof foto === 'string' && jpegEmbutido.test(foto)) resolve(foto)
      else reject(new Error('Uma foto armazenada está com o formato inválido.'))
    }
    leitor.onerror = () => reject(new Error('Não foi possível recuperar uma foto armazenada.'))
    leitor.readAsDataURL(blob.slice(0, blob.size, 'image/jpeg'))
  })
}

// Os rascunhos locais continuam portáveis. Na nuvem, somente fotos novas vão
// para o bucket privado; as fotos embutidas legadas são preservadas como estão.
export async function prepararFotosProjeto(p: Projeto): Promise<FotosProjeto> {
  const client = supabase
  for (const grupo of grupos) {
    if (p.fotos[grupo].length > MAX_FOTOS) throw new Error('O limite é de 12 fotos por grupo.')
  }
  if (!client) return p.fotos
  const todas = [...p.fotos.antes, ...p.fotos.depois]
  if (!todas.some(foto => !caminhoFoto.test(foto))) return p.fotos
  const { data: auth, error: erroAuth } = await client.auth.getUser()
  if (erroAuth || !auth.user) throw new Error('Entre novamente para anexar fotos ao projeto.')
  const prefixo = auth.user.id + '/' + p.id + '/'
  let legadas = new Set<string>()
  if (p.versao > 0) {
    const { data, error } = await client.from('projetos_amei').select('fotos')
      .eq('id', p.id).eq('versao', p.versao).single()
    if (error || !data) throw new Error('Reabra o projeto antes de salvar as fotos. A ficha pode ter mudado.')
    const salvas = data.fotos as FotosProjeto
    legadas = new Set([...salvas.antes, ...salvas.depois])
  }

  const arquivos = client.storage.from(bucket)
  const pendentes = new Map<string, Promise<string>>()
  return mapearFotos(p.fotos, async foto => {
    if (legadas.has(foto) || caminhoFoto.test(foto)) return foto
    const upload = pendentes.get(foto)
    if (upload) return upload
    const gravar = (async () => {
      const blob = blobJpeg(foto)
      // Caminho estável por conteúdo, para reutilizar uploads após uma nova tentativa de salvar.
      const bytes = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
      const chave = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
      const caminho = prefixo + chave + '.jpg'
      const { error } = await arquivos.upload(caminho, blob, { contentType: 'image/jpeg', upsert: false })
      if (error) {
        const existe = await arquivos.exists(caminho)
        if (existe.error || existe.data !== true) throw new Error('Não foi possível enviar uma das fotos. A ficha não foi salva; tente novamente.')
      }
      return caminho
    })()
    pendentes.set(foto, gravar)
    return gravar
  })
}

export async function carregarFotosProjeto(fotos: FotosProjeto): Promise<FotosProjeto> {
  const client = supabase
  const downloads = new Map<string, Promise<string>>()
  return mapearFotos(fotos, async foto => {
    if (jpegEmbutido.test(foto)) return foto
    if (!client || !caminhoFoto.test(foto)) throw new Error('Uma foto do projeto não pôde ser carregada.')
    const pendente = downloads.get(foto)
    if (pendente) return pendente
    const baixar = (async () => {
      const { data, error } = await client.storage.from(bucket).download(foto)
      if (error || !data || data.size > 180_000) throw new Error('Uma foto do projeto não pôde ser carregada. Tente novamente.')
      return lerJpeg(data)
    })()
    downloads.set(foto, baixar)
    return baixar
  })
}
