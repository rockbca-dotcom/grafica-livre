// Only for the isolated browser pilot. No request to the management database.
export const PILOT_ENABLED = import.meta.env.VITE_VITRINE_PILOTO === '1'
const DB = 'amei-vitrine-piloto-v1'
const BUCKET = 'itens'

export type Photo = { key: string; alt: string; blob: Blob }
export type PreviewItem = {
  id: string; nome: string; descricao: string; tipo: 'produto' | 'servico'
  unitCents: number; areaCents: number
}
export type VitrineRecord = { item: PreviewItem; visible: boolean; photos: Photo[] }

export const seedItems: PreviewItem[] = [
  { id: 'p01', nome: 'Caneca Personalizada', descricao: 'Caneca para personalizar; condições confirmadas no atendimento.', tipo: 'produto', unitCents: 4200, areaCents: 0 },
  { id: 'p19', nome: 'Letreiro PVC / Acrilico', descricao: 'Letreiro sob medida em PVC ou acrílico.', tipo: 'produto', unitCents: 0, areaCents: 10_000 },
  { id: 'p20', nome: 'Criação de arte gráfica', descricao: 'Exemplo de serviço sob consulta para homologação.', tipo: 'servico', unitCents: 0, areaCents: 0 },
]
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(BUCKET, { keyPath: 'item.id' })
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('Feche as outras abas da prévia e tente novamente.'))
    req.onsuccess = () => resolve(req.result)
  })
}
export async function listVitrine(): Promise<VitrineRecord[]> {
  const db = await openDatabase()
  try {
    return await new Promise<VitrineRecord[]>((resolve, reject) => {
      const req = db.transaction(BUCKET, 'readonly').objectStore(BUCKET).getAll()
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  } finally { db.close() }
}
export async function saveVitrine(value: VitrineRecord): Promise<void> {
  const db = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BUCKET, 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('Não foi possível guardar as fotos.'))
      tx.onerror = () => reject(tx.error)
      tx.objectStore(BUCKET).put(value)
    })
  } finally { db.close() }
}
