import { createRoot } from 'react-dom/client'
import Itens from './pages/Itens'
import { AuthProvider } from './context/AuthContext'
import { DataProvider } from './context/DataContext'
import { ToastProvider } from './context/ToastContext'
import { isSupabaseConfigured } from './data/supabaseClient'
import { PILOT_ENABLED, seedItems } from './features/vitrine/pilotStore'
import './index.css'

function start() {
  const el = document.getElementById('root')!
  if (!PILOT_ENABLED || isSupabaseConfigured) {
    el.textContent = 'Este painel só pode abrir sem conexão com o banco em modo piloto.'
    return
  }
  // Only the separate Vercel pilot origin uses this data. No live accounts or credentials.
  if (!localStorage.getItem('graficaLivre')) {
    localStorage.setItem('graficaLivre', JSON.stringify({ itens: seedItems.map((x) => ({
      id: x.id, nome: x.nome, descricao: x.descricao, categoria: x.tipo,
      precoM2: x.areaCents, precoUnitario: x.unitCents, favorito: false,
    })) }))
  }
  createRoot(el).render(<AuthProvider><ToastProvider><DataProvider>
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto grid max-w-7xl gap-3 px-4 py-4 sm:flex sm:items-center sm:justify-between">
        <div><p className="text-xs font-bold tracking-widest text-indigo-700">GRÁFICA LIVRE</p>
          <p className="text-sm text-slate-600">Painel piloto · nenhuma conexão com o banco de produção</p></div>
        <a href="/produtos" className="rounded-lg border border-slate-300 px-4 py-2 text-center text-sm font-semibold">Ver vitrine piloto</a>
      </div>
    </header>
    <main className="mx-auto max-w-7xl px-4 py-5 sm:py-8"><Itens /></main>
  </DataProvider></ToastProvider></AuthProvider>)
}
start()
