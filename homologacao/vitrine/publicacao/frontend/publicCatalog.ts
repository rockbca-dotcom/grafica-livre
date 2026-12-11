import { replaceCatalog } from "./sharedSnapshot"

export async function loadPublicCatalog() {
  try {
    const flags: RequestInit = { cache:"no-cache", credentials:"omit", signal:AbortSignal.timeout(7000) }
    let response = await fetch("https://tgxknduihvgpuuxutgpp.supabase.co/functions/v1/catalogo-site?modo=publico", flags)
    // 404 is the function's deliberate state until the first owner sync.
    if (response.status === 404) response = await fetch("/catalogo.json", flags)
    if (!response.ok) throw new Error("catalog unavailable")
    const data: unknown = await response.json()
    if (!data || typeof data !== "object" || !("rows" in data) || !Array.isArray(data.rows)) throw new Error("bad catalog")
    const safeRows=data.rows.filter(r=>r && typeof r==="object").map(r=>({
      ...r, id:typeof r.id==="string"&&/^[a-f0-9]{32}$/.test(r.id) ? r.id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5") : r.id
    }))
    replaceCatalog(safeRows.slice(0,1000))
  } catch {
    // Never fall back to test products on the public URL.
    replaceCatalog([])
  }
}
