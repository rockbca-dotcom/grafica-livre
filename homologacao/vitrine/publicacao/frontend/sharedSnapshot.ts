import { CATEGORIES, PRODUCTS, type Product } from "./catalog"
import { assetPath } from "./assetPath"
const KEY = "amei.hml.snapshot.v1"
export const sharedMode = { active: false, empty: false }
type Row = {
  id: string; nome: string; descricao?: string; categoria?: string; segmento?: string
  unit?: number | string; area?: number | string; foto?: boolean; capa?: { imagem: string; alt?: string } | null
}
export function exitSnapshot() {
  try {
    sessionStorage.removeItem(KEY)
    for(const k of ["cart","favorites","notes"])sessionStorage.removeItem("amei.hml."+k)
  } catch { /* private browsing may disable storage */ }
}
function rate(value: unknown) {
  const n = (typeof value === "number" || typeof value === "string" && /^\d+$/.test(value)) ? Number(value) : 0
  return Number.isSafeInteger(n) && n > 0 ? n : 0
}
const normalized = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
function category(row: Row) {
  const v = normalized([row.segmento,row.nome].filter(s=>typeof s === "string").join(" "))
  for (const [words, slug] of [
    [/\b(caneca|copo|squeeze)\b/, "canecas-e-copos"],
    [/\b(camisa|camiseta|uniforme)\b/, "camisas-e-uniformes"],
    [/\bcartao de visita\b/, "cartoes-de-visita"],
    [/\b(panfleto|folder|flyer)\b/, "panfletos-e-folders"],
    [/\b(adesivo|etiqueta)\b/, "adesivos-e-etiquetas"],
    [/\b(banner|faixa|roll-up)\b/, "banners-e-faixas"],
    [/\b(carimbo)\b/, "carimbos"],
    [/\b(fachada|placa|letreiro|sinalizacao)\b/, "comunicacao-visual"]
  ] as const) if(words.test(v))return slug
  return "outros-produtos-e-servicos"
}
function product(row: Row, order: number): Product | null {
  if (!row || typeof row.id !== "string" || !/^[0-9a-f-]{36}$/i.test(row.id) || typeof row.nome !== "string" || !row.nome.trim()) return null
  const service = typeof row.categoria === "string" && normalized(row.categoria) === "servico"
  const unit = service ? 0 : rate(row.unit), area = service || unit ? 0 : rate(row.area)
  const online = import.meta.env.VITE_CATALOGO_PUBLICO === "1" && row.foto === true
  const publicPhoto = online ? "https://tgxknduihvgpuuxutgpp.supabase.co/functions/v1/catalogo-site?modo=foto&id=" + row.id.replace(/-/g, "") : ""
  const image = row.capa?.imagem
  const realPhoto = typeof image === "string" && image.length <= 320100 && /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(image)
  const description = typeof row.descricao === "string" && row.descricao.trim() || "Detalhes e disponibilidade a confirmar com a gráfica."
  return {
    id:row.id,slug:`item-${row.id}`,code:"AMEI",name:row.nome,short:description,description,
    category:category(row),image:publicPhoto || (realPhoto ? image : assetPath("vitrine/arte.svg")),
    alt:publicPhoto || realPhoto ? row.capa?.alt || row.nome : "Ilustração indicativa, sem foto cadastrada",
    kind:area ? "letreiro" : unit ? "unidade" : "servico",
    rateUnit:unit ? "un" : area ? "m2" : undefined,
    priceType:unit || area ? "fixed" : "quote",price:unit || area ? (unit || area)/100 : undefined,
    specs:[["Preço de referência",unit?"Por unidade":area?"Por metro quadrado":"Sob consulta"]],
    material:"A confirmar",finish:"A confirmar",application:"Conforme o projeto",
    tags:[],addedOrder:order,published:true,source:"grafica-livre"
  }
}
export function replaceCatalog(rows: unknown[]) {
  const selected=rows.map((row, i) => product(row as Row, i)).filter((p): p is Product => p !== null)
  if(selected.some(p=>p.category==="outros-produtos-e-servicos")&&!CATEGORIES.some(c=>c.slug==="outros-produtos-e-servicos"))CATEGORIES.push({
    slug:"outros-produtos-e-servicos",name:"Outros produtos e serviços",short:"Veja outros itens para personalizar",
    description:"Produtos e serviços sob medida.",image:assetPath("vitrine/arte.svg")
  })
  PRODUCTS.splice(0,PRODUCTS.length,...selected)
  return selected.length
}

export function loadSharedSnapshot() {
  if (import.meta.env.VITE_VITRINE_PILOTO !== "1") return false
  const requested = new URLSearchParams(location.search).get("homologacao") === "1"
  let selected: Product[] = []
  let present = false
  try {
    const raw=sessionStorage.getItem(KEY)
    present=Boolean(raw)
    const parsed=raw && raw.length <= 4_100_000 ? JSON.parse(raw) : null
    if(parsed && Number.isFinite(parsed.expires) && parsed.expires>Date.now() && Array.isArray(parsed.rows)){
      selected=parsed.rows.slice(0,12).map(product).filter((p: Product|null): p is Product=>p !== null)
    }
  } catch { /* fail closed when opening connected catalogue */ }
  if(!requested && !present)return false
  sharedMode.active=true
  sharedMode.empty=selected.length === 0
  if(sharedMode.empty)exitSnapshot()
  if(selected.some(p=>p.category==="outros-produtos-e-servicos"))CATEGORIES.push({
    slug:"outros-produtos-e-servicos",name:"Outros produtos e serviços",short:"Itens selecionados da gráfica",
    description:"Produtos e serviços sob medida.",image:assetPath("vitrine/arte.svg")
  })
  PRODUCTS.splice(0,PRODUCTS.length,...selected)
  return true
}
