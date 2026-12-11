import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { productById } from "./catalog"
import { sharedMode } from "./sharedSnapshot"
import { track } from "./analytics"

export interface CartItem {
  key: string
  productId: string
  qty: number
  config: Record<string, string>
  sizes?: Record<string, number>
  art: string
  notes: string
}

interface StoreCtx {
  cart: CartItem[]
  favorites: string[]
  orderNotes: string
  drawerOpen: boolean
  lastAdded: string | null
  setDrawerOpen: (v: boolean) => void
  addItem: (item: Omit<CartItem, "key">) => void
  updateItem: (key: string, item: Omit<CartItem, "key">) => void
  setQty: (key: string, qty: number) => void
  removeItem: (key: string) => void
  clearCart: () => void
  toggleFavorite: (id: string) => void
  setOrderNotes: (s: string) => void
  count: number
}

const Ctx = createContext<StoreCtx | null>(null)
const CART_KEY = "amei.cart.v1"
const FAV_KEY = "amei.favorites.v1"
const NOTES_KEY = "amei.notes.v1"

function storage() { return sharedMode.active ? sessionStorage : localStorage }
function storageKey(key: string) { return sharedMode.active ? key.replace("amei.", "amei.hml.").replace(".v1", "") : key }
function save(key: string, value: unknown) {
  try { storage().setItem(storageKey(key), JSON.stringify(value)) } catch { /* keep in memory */ }
}
function load<T>(key: string, fallback: T): T {
  try {
    const raw = storage().getItem(storageKey(key))
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export function itemKey(item: Omit<CartItem, "key" | "qty">) {
  return [item.productId, JSON.stringify(item.config), JSON.stringify(item.sizes ?? {}), item.art, item.notes].join("|")
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>(() => load(CART_KEY, []).filter((i: CartItem) => productById(i.productId)))
  const [favorites, setFavorites] = useState<string[]>(() => load(FAV_KEY, []))
  const [orderNotes, setOrderNotes] = useState<string>(() => load(NOTES_KEY, ""))
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [lastAdded, setLastAdded] = useState<string | null>(null)

  useEffect(() => save(CART_KEY,cart), [cart])
  useEffect(() => save(FAV_KEY,favorites), [favorites])
  useEffect(() => save(NOTES_KEY,orderNotes), [orderNotes])

  const addItem = useCallback((item: Omit<CartItem, "key">) => {
    const key = itemKey(item)
    setCart((c) => {
      const found = c.find((i) => i.key === key)
      if (found) return c.map((i) => (i.key === key ? { ...i, qty: i.qty + item.qty, sizes: mergeSizes(i.sizes, item.sizes) } : i))
      return [...c, { ...item, key }]
    })
    setLastAdded(key)
    setDrawerOpen(true)
    track("add_to_cart", { item_id: item.productId, quantity: item.qty })
  }, [])

  const updateItem = useCallback((key: string, item: Omit<CartItem, "key">) => {
    const nk = itemKey(item)
    setCart((c) => c.map((i) => (i.key === key ? { ...item, key: nk } : i)))
  }, [])

  const setQty = useCallback((key: string, qty: number) => {
    setCart((c) => c.map((i) => (i.key === key ? { ...i, qty: Math.max(1, qty) } : i)))
  }, [])

  const removeItem = useCallback((key: string) => {
    setCart((c) => {
      const it = c.find((i) => i.key === key)
      if (it) track("remove_from_cart", { item_id: it.productId })
      return c.filter((i) => i.key !== key)
    })
  }, [])

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((f) => {
      if (f.includes(id)) return f.filter((x) => x !== id)
      track("add_to_wishlist", { item_id: id })
      return [...f, id]
    })
  }, [])

  const value = useMemo<StoreCtx>(
    () => ({
      cart,
      favorites,
      orderNotes,
      drawerOpen,
      lastAdded,
      setDrawerOpen,
      addItem,
      updateItem,
      setQty,
      removeItem,
      clearCart: () => setCart([]),
      toggleFavorite,
      setOrderNotes,
      count: cart.length,
    }),
    [cart, favorites, orderNotes, drawerOpen, lastAdded, addItem, updateItem, setQty, removeItem, toggleFavorite],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

function mergeSizes(a?: Record<string, number>, b?: Record<string, number>) {
  if (!a && !b) return undefined
  const out: Record<string, number> = { ...(a ?? {}) }
  for (const [k, v] of Object.entries(b ?? {})) out[k] = (out[k] ?? 0) + v
  return out
}

export function useStore() {
  const c = useContext(Ctx)
  if (!c) throw new Error("useStore must be used inside StoreProvider")
  return c
}
