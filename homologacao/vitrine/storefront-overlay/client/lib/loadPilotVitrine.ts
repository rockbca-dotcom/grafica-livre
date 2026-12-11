import { PRODUCTS, type Product } from "./catalog"
import { listVitrine } from "./vitrinePilotStore"
import { loadSharedSnapshot } from "./sharedSnapshot"
import { assetPath } from "./assetPath"

export async function loadPilotVitrine() {
  if (loadSharedSnapshot()) return
  // Same-origin preview only. If the browser does not support local storage,
  // keep the original demo catalog and never make a network request.
  try {
    const snapshots = await listVitrine()
    const products = new Map(PRODUCTS.map((p) => [p.id, p]))
    for (const { item, visible, photos } of snapshots) {
      if (!visible) { products.delete(item.id); continue }
      const existing = products.get(item.id)
      const gallery = photos.filter((p) => p.blob?.type === "image/webp" && p.blob.size <= 1024 * 1024)
        .slice(0, 5).map((p) => ({ src: URL.createObjectURL(p.blob), alt: p.alt || item.nome }))
      const isUnit = item.tipo !== "servico" && Number.isSafeInteger(item.unitCents) && item.unitCents > 0
      const isArea = !isUnit && item.tipo !== "servico" && Number.isSafeInteger(item.areaCents) && item.areaCents > 0
      const rate = isUnit ? item.unitCents : isArea ? item.areaCents : undefined
      const kind = isArea ? "letreiro" : isUnit ? (existing?.kind === "caneca" ? "caneca" : "unidade") : "servico"
      const next: Product = {
        id: item.id,
        slug: existing?.slug ?? `item-${item.id}`,
        code: existing?.code ?? "AMEI",
        name: item.nome,
        short: item.descricao || "Condições a confirmar com a gráfica.",
        description: item.descricao || "Condições a confirmar com a gráfica.",
        category: existing?.category ?? "comunicacao-visual",
        image: gallery[0]?.src ?? existing?.image ?? assetPath("vitrine/arte.svg"),
        alt: gallery[0]?.alt ?? existing?.alt ?? "Ilustração indicativa da Gráfica Amei",
        gallery,
        kind,
        overrides: existing?.kind === kind ? existing.overrides : undefined,
        priceType: rate ? "fixed" : "quote",
        price: rate ? rate / 100 : undefined,
        rateUnit: isUnit ? "un" : isArea ? "m2" : undefined,
        source: existing?.source ?? "editorial",
        specs: [["Preço de referência", isUnit ? "Por unidade" : isArea ? "Por metro quadrado" : "Sob consulta"]],
        material: existing?.material ?? "A confirmar",
        finish: existing?.finish ?? "A confirmar",
        application: existing?.application ?? "Conforme o projeto",
        tags: existing?.tags ?? ["empresa", "divulgar"],
        addedOrder: existing?.addedOrder ?? 100,
        published: true,
      }
      products.set(item.id, next)
    }
    PRODUCTS.splice(0, PRODUCTS.length, ...products.values())
  } catch {
    // The pilot must continue to work even when IndexedDB is unavailable.
  }
}
