import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { AuthProvider, useAuth } from './src/context/AuthContext'
import ItemVitrine from './src/features/vitrine/ItemVitrine'
import './src/index.css'
const id='76f59131-82cb-4c1e-bc64-84f803acfd08'
function Test() {
  const auth=useAuth()
  const [closed,setClosed]=useState(false)
  return <main className="m-4">
    <button onClick={()=>void auth.signIn('qa@example.test','only-synthetic')}>Entrar em teste</button>
    <button onClick={()=>setClosed(v=>!v)}>Alternar ficha</button>
    <form onSubmit={e=>{e.preventDefault();e.currentTarget.dataset.saved='yes'}} id="item-form"><button>Salvar cadastro</button></form>
    {!closed && <ItemVitrine id={id} nome="Caneca QA" salvo />}
  </main>
}
createRoot(document.getElementById('root')!).render(<AuthProvider><Test /></AuthProvider>)
