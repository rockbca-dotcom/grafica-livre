import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Item } from '../types'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import {
  Button, Card, ConfirmDialog, DataTable, EmptyState, Field, Modal,
  MoneyInput, PageHeader, SearchBox, inputClass,
} from '../components/ui'
import { VitrineEditor } from '../features/vitrine/VitrineEditor'
import { PILOT_ENABLED, listVitrine, saveVitrine } from '../features/vitrine/pilotStore'
import ItemVitrine, { atualizarCatalogoSite, listarVisiveis, salvarVisibilidade, vitrineAtiva } from '../features/vitrine/ItemVitrine'
import { formatCents } from '../lib/money'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../data/supabaseClient'
import { rotuloSegmento, SEGMENTOS, segmentoValido } from '../lib/segmentos'

export function novoItem(): Item {
  return {
    id: crypto.randomUUID(),
    nome: '',
    categoria: 'produto',
    precoM2: 0,
    precoUnitario: 0,
    descricao: '',
    favorito: false,
  }
}

export function ItemFormFields({
  item,
  onChange,
}: {
  item: Item
  onChange: (i: Item) => void
}) {
  const set = (patch: Partial<Item>) => onChange({ ...item, ...patch })
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Nome *">
        <input
          required
          className={inputClass}
          value={item.nome}
          onChange={(e) => set({ nome: e.target.value })}
          placeholder="Ex.: Lona 440g"
        />
      </Field>
      <Field label="Tipo do item">
        <select
          className={inputClass}
          value={item.categoria}
          onChange={(e) => set({ categoria: e.target.value as Item['categoria'] })}
        >
          <option value="produto">Produto</option>
          <option value="servico">Serviço</option>
        </select>
      </Field>
      <Field label="Categoria do produto">
        <select className={inputClass} value={item.segmento ?? ''} onChange={(e) => set({ segmento: segmentoValido(e.target.value) })}>
          <option value="">Sem classificação</option>
          {SEGMENTOS.map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}
        </select>
      </Field>
      <Field label="Preço por m² (R$)">
        <MoneyInput valueCents={item.precoM2} onChangeCents={(v) => set({ precoM2: v })} />
      </Field>
      <Field label="Preço unitário (R$)">
        <MoneyInput
          valueCents={item.precoUnitario}
          onChangeCents={(v) => set({ precoUnitario: v })}
        />
      </Field>
      <Field label="Descrição" className="sm:col-span-2">
        <textarea
          className={`${inputClass} min-h-20`}
          value={item.descricao}
          onChange={(e) => set({ descricao: e.target.value })}
        />
      </Field>
    </div>
  )
}

export default function Itens() {
  const { db, saveItem, deleteItem } = useData()
  const { cloudMode, role } = useAuth()
  const vitrinePiloto = PILOT_ENABLED && !cloudMode
  const [vitrineItem, setVitrineItem] = useState<Item | null>(null)
  const podeVerCusto = !cloudMode || role === 'owner'
  const podeGerenciarVitrine = vitrineAtiva && cloudMode && role === 'owner'
  const { showToast } = useToast()
  const [sincronizandoSite, setSincronizandoSite] = useState(false)
  const [search, setSearch] = useState('')
  const [visiveis, setVisiveis] = useState<Set<string> | null>(null)
  const [erroVitrine, setErroVitrine] = useState(false)
  const [versaoVitrine, setVersaoVitrine] = useState(0)
  const [alterandoVitrine, setAlterandoVitrine] = useState<string | null>(null)
  const alteracaoEmCurso = useRef(false)

  useEffect(() => {
    if (!podeGerenciarVitrine) return
    const ctrl = new AbortController()
    void listarVisiveis(AbortSignal.any([ctrl.signal, AbortSignal.timeout(12_000)])).then((lista) => {
      if (!ctrl.signal.aborted) setVisiveis(lista)
    }).catch(() => {
      if (!ctrl.signal.aborted) setErroVitrine(true)
    })
    return () => ctrl.abort()
  }, [podeGerenciarVitrine, versaoVitrine])

  const recarregarVitrine = () => {
    setVisiveis(null)
    setErroVitrine(false)
    setVersaoVitrine((v) => v + 1)
  }

  const alternarVitrine = async (item: Item) => {
    if (!podeGerenciarVitrine || !visiveis || alteracaoEmCurso.current) return
    const visivel = !visiveis.has(item.id)
    alteracaoEmCurso.current = true
    setAlterandoVitrine(item.id)
    try {
      await salvarVisibilidade(item.id, visivel)
      setVisiveis((prev) => {
        const next = new Set(prev)
        if (visivel) next.add(item.id)
        else next.delete(item.id)
        return next
      })
      showToast(visivel ? 'Item marcado para exibir na vitrine.' : 'Item ocultado da vitrine.')
    } catch {
      showToast('A alteração não foi confirmada. Confira o status antes de tentar novamente.', 'error')
      recarregarVitrine()
    } finally {
      alteracaoEmCurso.current = false
      setAlterandoVitrine(null)
    }
  }

  const sincronizarSite = async (manual = false) => {
    if (!podeGerenciarVitrine || sincronizandoSite) return
    setSincronizandoSite(true)
    try {
      const quantidade = await atualizarCatalogoSite()
      if (manual) showToast(`Vitrine atualizada: ${quantidade} itens.`)
    } catch {
      showToast('A loja não foi atualizada. O cadastro continua salvo. Use Atualizar catálogo do site para tentar novamente.', 'error')
    } finally { setSincronizandoSite(false) }
  }
  const [editing, setEditing] = useState<Item | null>(null)
  const [deleting, setDeleting] = useState<Item | null>(null)
  const [saving, setSaving] = useState(false)
  const [custo, setCusto] = useState<number | undefined>(undefined)
  const [carregandoCusto, setCarregandoCusto] = useState(false)
  const [erroCusto, setErroCusto] = useState(false)

  const abrir = async (item: Item, novo = false) => {
    setEditing({ ...item })
    setCusto(!cloudMode ? item.custoCentavosLocal : undefined)
    setErroCusto(false)
    if (!cloudMode || !podeVerCusto || novo || !supabase) return
    setCarregandoCusto(true)
    try {
      const { data, error } = await supabase.from('itens_custos').select('custo_centavos').eq('item_id',item.id).maybeSingle()
      if (error) throw error
      if (data) setCusto(Number(data.custo_centavos))
    } catch { setErroCusto(true) }
    finally { setCarregandoCusto(false) }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!editing || carregandoCusto) return
    if (custo !== undefined && (!Number.isSafeInteger(custo) || custo < 0 || custo > 999_999_999_999)) {
      showToast('Informe um custo válido, maior ou igual a zero.', 'error'); return
    }
    const manterParaFotos = podeGerenciarVitrine && !db.itens.some((i) => i.id === editing.id)
    setSaving(true)
    try {
      await saveItem(editing, podeVerCusto && !erroCusto ? custo : undefined)
      showToast(manterParaFotos ? 'Item salvo. Agora você pode adicionar as fotos.' : 'Item salvo com sucesso!')
      if (!manterParaFotos) setEditing(null)
      void sincronizarSite()
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Produtos"
        subtitle="Catálogo de produtos e serviços. Marque a estrela dos itens que devem aparecer primeiro no PDV da equipe."
        actions={
          <>
            <SearchBox value={search} onChange={setSearch} placeholder="Buscar produto..." />
            <Button onClick={() => void abrir(novoItem(), true)}>+ Novo Produto</Button>
            {podeGerenciarVitrine && <Button variant="secondary" disabled={sincronizandoSite} onClick={() => void sincronizarSite(true)}>
              {sincronizandoSite ? 'Atualizando catálogo…' : 'Atualizar catálogo do site'}
            </Button>}
          </>
        }
      />

      {podeGerenciarVitrine && (
        <div className="mb-3 text-sm text-slate-600">
          Clique em <strong>Visível</strong> ou <strong>Oculto</strong> para escolher o que aparece na vitrine. Itens novos começam ocultos. O cadastro, os preços e o PDV não mudam.
          {erroVitrine && <p role="alert" className="mt-2">
            Não foi possível carregar a visibilidade. <Button small variant="secondary" onClick={recarregarVitrine}>Tentar novamente</Button>
          </p>}
        </div>
      )}
      <Card>
        <DataTable
          rows={db.itens}
          searchText={search}
          searchFields={(i) => [i.nome, i.descricao, i.categoria, rotuloSegmento(i.segmento)]}
          empty={
            <EmptyState
              icon="📦"
              title="Nenhum produto cadastrado"
              hint="Cadastre lonas, adesivos, placas e serviços com preço por m² ou unitário."
            />
          }
          columns={[
            {
              key: 'nome',
              header: 'Nome',
              sortValue: (i) => i.nome.toLowerCase(),
              render: (i) => (
                <div>
                  <span className="font-medium text-slate-800">{i.nome}</span>
                  {i.descricao && (
                    <p className="max-w-md truncate text-xs text-slate-400">{i.descricao}</p>
                  )}
                </div>
              ),
            },
            ...(podeGerenciarVitrine ? [{
              key: 'vitrine',
              header: 'Vitrine',
              render: (i: Item) => {
                if (!visiveis) return <span className="text-xs text-slate-500">{erroVitrine ? 'Indisponível' : 'Carregando…'}</span>
                const visivel = visiveis.has(i.id)
                return (
                  <button type="button" aria-label={`Exibir ${i.nome} na vitrine`} aria-pressed={visivel}
                    disabled={alterandoVitrine !== null}
                    onClick={() => void alternarVitrine(i)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-violet-600 disabled:opacity-60 ${visivel ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                    {alterandoVitrine === i.id ? 'Salvando…' : visivel ? 'Visível' : 'Oculto'}
                  </button>
                )
              },
            }] : []),
            {
              key: 'categoria',
              header: 'Tipo',
              sortValue: (i) => i.categoria,
              render: (i) => (i.categoria === 'servico' ? 'Serviço' : 'Produto'),
            },
            {
              key: 'segmento',
              header: 'Categoria',
              sortValue: (i) => rotuloSegmento(i.segmento),
              render: (i) => rotuloSegmento(i.segmento),
            },
            {
              key: 'favorito',
              header: 'PDV',
              className: 'text-center',
              render: (i) => (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await saveItem({ ...i, favorito: !i.favorito })
                      showToast(i.favorito ? 'Removido dos favoritos do PDV.' : 'Adicionado aos favoritos do PDV.')
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : String(err), 'error')
                    }
                  }}
                  className={`rounded px-2 py-1 text-xl transition hover:bg-amber-50 ${i.favorito ? 'text-amber-500' : 'text-slate-300 hover:text-amber-500'}`}
                  aria-label={i.favorito ? `Remover ${i.nome} dos favoritos do PDV` : `Favoritar ${i.nome} no PDV`}
                  aria-pressed={i.favorito}
                  title={i.favorito ? 'Favorito do PDV' : 'Adicionar aos favoritos do PDV'}
                >
                  {i.favorito ? '★' : '☆'}
                </button>
              ),
            },
            {
              key: 'precoM2',
              header: 'Preço/m²',
              sortValue: (i) => i.precoM2,
              className: 'text-right',
              render: (i) => (i.precoM2 ? formatCents(i.precoM2) : '-'),
            },
            {
              key: 'precoUnitario',
              header: 'Preço unit.',
              sortValue: (i) => i.precoUnitario,
              className: 'text-right',
              render: (i) => (i.precoUnitario ? formatCents(i.precoUnitario) : '-'),
            },
            {
              key: 'acoes',
              header: '',
              className: 'text-right whitespace-nowrap',
              render: (i) => (
                <div className="flex flex-wrap justify-end gap-1.5">
                  {vitrinePiloto && <Button small variant="secondary" aria-label={`Fotos da vitrine: ${i.nome}`} onClick={() => setVitrineItem(i)}>Fotos da vitrine</Button>}
                  <Button small variant="secondary" onClick={() => void abrir(i)}>
                    Editar
                  </Button>
                  <Button small variant="danger" onClick={() => setDeleting(i)}>
                    Excluir
                  </Button>
                </div>
              ),
            },
          ]}
        />
      </Card>

      {vitrinePiloto && vitrineItem && <VitrineEditor key={vitrineItem.id} item={vitrineItem} onClose={() => setVitrineItem(null)} />}

      <Modal
        open={editing !== null}
        title={editing && db.itens.some((i) => i.id === editing.id) ? 'Editar Produto' : 'Novo Produto'}
        onClose={() => { if (!carregandoCusto && !saving) setEditing(null) }}
        footer={
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" disabled={carregandoCusto || saving} onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button type="submit" form="item-form" disabled={saving || carregandoCusto}>
              {saving ? 'Salvando...' : podeGerenciarVitrine ? 'Salvar cadastro' : 'Salvar'}
            </Button>
          </div>
        }
      >
        {editing && (
          <form id="item-form" onSubmit={handleSubmit}>
            <ItemFormFields item={editing} onChange={setEditing} />
            {podeVerCusto && <div className="mt-4 max-w-xs">
              <Field label="Custo do produto (R$)">
                <MoneyInput key={editing.id} valueCents={custo ?? 0} onChangeCents={setCusto} disabled={carregandoCusto || erroCusto || saving} />
              </Field>
              <p className="mt-1 text-xs text-slate-500">{erroCusto ? 'Não foi possível consultar o custo. Salvá-lo aqui está indisponível.' : carregandoCusto ? 'Carregando custo…' : 'Visível apenas para a gestão. Não altera o preço de venda.'}</p>
            </div>}
          </form>
        )}
        {editing && podeGerenciarVitrine && (
          <ItemVitrine key={editing.id} id={editing.id} nome={editing.nome} salvo={db.itens.some((i) => i.id === editing.id)} />
        )}
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="Excluir produto"
        message={`Excluir "${deleting?.nome}" do catálogo?`}
        confirmLabel="Excluir"
        danger
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) {
            if (vitrinePiloto) {
              const row = (await listVitrine()).find((x) => x.item.id === deleting.id)
              await saveVitrine({
                item: row?.item ?? {
                  id: deleting.id, nome: deleting.nome, descricao: deleting.descricao,
                  tipo: deleting.categoria, unitCents: deleting.precoUnitario, areaCents: deleting.precoM2,
                },
                visible: false, photos: [],
              })
            }
            await deleteItem(deleting.id)
            showToast('Item excluído.')
            void sincronizarSite()
          }
          setDeleting(null)
        }}
      />
    </div>
  )
}

