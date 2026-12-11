import { useEffect } from "react"
import { Link, NavLink, Outlet, useLocation } from "react-router-dom"
import { Home, LayoutGrid, Heart, ShoppingBag } from "lucide-react"
import { WhatsAppIcon } from "@/components/WhatsAppIcon"
import { Header } from "./Header"
import { Footer } from "./Footer"
import { CartDrawer } from "./CartDrawer"
import { useStore } from "@/lib/store"
import { whatsappLink } from "@/lib/config"
import { sharedMode, exitSnapshot } from "@/lib/sharedSnapshot"
import { track } from "@/lib/analytics"

export function Layout() {
  const { pathname } = useLocation()
  const { count, setDrawerOpen } = useStore()
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pathname])
  const productPage = pathname.startsWith("/produto/")

  return (
    <div className="min-h-screen bg-background" data-oid="0d5f5f8f53" data-oid-component-root="true" data-oid-callsite-deletable="true" data-oid-callsite-single="true" data-oid-text-editable="false">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-ds-md focus:py-ds-sm" data-oid="eb5c638e52">Pular para o conteúdo</a>
      <p className="m-0 bg-foreground px-4 py-2 text-center text-xs font-semibold text-primary">
        {sharedMode.active ? "Prévia privada • Produtos selecionados do Gráfica Livre • WhatsApp em simulação." : "Prévia privada • Catálogo piloto • Valores e opções sujeitos à confirmação."}
        {" "}<a onClick={exitSnapshot} className="inline-block underline underline-offset-2" href="/catalogo-grafica-livre.html">Voltar ao painel da vitrine</a>
      </p>
      {sharedMode.empty && <p role="status" className="m-0 bg-primary px-4 py-3 text-center text-sm font-semibold">A prévia expirou. Volte ao painel para abrir os produtos selecionados novamente.</p>}
      <Header />
      <div id="conteudo" className="pb-16 lg:pb-0" data-oid="73f03469f6">
        <Outlet />
      </div>
      <Footer />
      <CartDrawer />

      {!productPage && (
        <a href={whatsappLink()} target="_blank" rel="noreferrer" onClick={() => track("whatsapp_click", { location: "floating" })} aria-label="Falar no WhatsApp" className="fixed bottom-20 right-ds-md z-30 flex h-14 w-14 items-center justify-center rounded-full border-2 border-foreground bg-[#25D366] text-[#ffffff] shadow-[4px_4px_0_0_var(--foreground)] hover:-translate-y-0.5 lg:bottom-ds-lg lg:right-ds-lg" data-oid="eade04581e">
          <WhatsAppIcon className="h-7 w-7" />
        </a>
      )}

      <nav aria-label="Navegação inferior" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t-2 border-foreground bg-background lg:hidden" data-oid="84ba34735f">
        <NavLink to="/" end className="flex flex-col items-center gap-0.5 py-ds-sm font-caption text-[11px] text-foreground aria-[current=page]:bg-primary" data-oid="4f6cb80105"><Home className="h-5 w-5" data-oid="a65b145a3a" />Início</NavLink>
        <NavLink to="/produtos" className="flex flex-col items-center gap-0.5 py-ds-sm font-caption text-[11px] text-foreground aria-[current=page]:bg-primary" data-oid="1dac844c66"><LayoutGrid className="h-5 w-5" data-oid="09eb05ce71" />Categorias</NavLink>
        <Link to="/favoritos" className="flex flex-col items-center gap-0.5 py-ds-sm font-caption text-[11px] text-foreground" data-oid="9ca3b2e8cb"><Heart className="h-5 w-5" data-oid="be943e3970" />Favoritos</Link>
        <button type="button" onClick={() => setDrawerOpen(true)} className="relative flex flex-col items-center gap-0.5 py-ds-sm font-caption text-[11px] text-foreground" data-oid="97a5270289" data-oid-text-editable="false"><ShoppingBag className="h-5 w-5" data-oid="c8e94c4f3e" />Carrinho ({count})</button>
      </nav>
    </div>
  )
}
