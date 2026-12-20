import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

// Usa PostgreSQL em memória; nunca aponta para um projeto Supabase.
const dep = process.env.PGLITE_MODULE
const { PGlite } = await import(dep ? pathToFileURL(dep).href : '@electric-sql/pglite')
const db = new PGlite()
const origem = '00000000-0000-4000-8000-000000000101'
const destino = '00000000-0000-4000-8000-000000000102'
const outra = '00000000-0000-4000-8000-000000000103'
const cliente = '00000000-0000-4000-8000-000000000201'
const projeto = '00000000-0000-4000-8000-000000000301'
const ficha = {
  titulo: 'Fachada', referencia: 'G-1', cliente_id: cliente, cliente_nome: 'Cliente teste',
  data_projeto: '2026-12-20', valor_centavos: 5000, execucao: 'Descrição intacta',
  custos: [{ nome: 'Material', quantidadeCentesimos: 100, unitarioCentavos: 500 }],
  fotos: { antes: ['data:image/jpeg;base64,ABCD'], depois: ['data:image/jpeg;base64,DCBA'] },
}
async function execFile(relative) {
  await db.exec(await readFile(new URL(relative, import.meta.url), 'utf8'))
}
const role = async (workspace, membership) => {
  await db.query("select set_config('app.test_user',$1,false),set_config('app.test_role',$2,false)", [workspace, membership])
  await db.exec('set role authenticated')
}
const salvar = async (versao) => db.query('select * from public.salvar_projeto_amei($1,$2,$3)', [projeto, versao, JSON.stringify(ficha)])
const estado = async (versao, acao) => (await db.query('select public.mudar_estado_projeto_amei($1,$2,$3) as versao', [projeto, versao, acao])).rows[0].versao
const faturar = async (versao) => db.query("select public.faturar_projeto_amei($1,$2,current_date + 3,'pix')", [projeto, versao])
const consulta = async () => (await db.query('select versao,faturado_em is not null as faturado,inativo_em is not null as inativo,fotos,execucao,valor_centavos,custo_centavos from public.projetos_amei where id=$1', [projeto])).rows[0]
const anexar = async (sufixo) => db.query(
  "insert into storage.objects (bucket_id,name) values ('projetos-amei-fotos',$1)",
  [[origem, projeto, sufixo.repeat(64) + '.jpg'].join('/')],
)
const fin = async () => {
  await db.exec('reset role')
  return (await db.query('select (select count(*)::int from faturas) as faturas, (select count(*)::int from producao_cards) as producao, (select count(*)::int from contas_pagar) as despesas')).rows[0]
}

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('app.test_user',true),'')::uuid$$;
    create function public.current_workspace_owner_id() returns uuid language sql stable as $$select auth.uid()$$;
    create function public.current_workspace_role() returns text language sql stable as $$select current_setting('app.test_role',true)$$;
    grant usage on schema auth to authenticated;
    create table public.clientes (id uuid primary key,user_id uuid,nome text);
    create table public.faturas (id uuid primary key,user_id uuid,numero text,cliente_id uuid,data_emissao date,data_vencimento date,forma_pagamento text,itens jsonb,subtotal bigint,total bigint,observacoes text,status text);
    create table public.producao_cards (id uuid primary key,user_id uuid,fatura_id uuid,cliente_id uuid,titulo text,etapa text,data_entrega date);
    create table public.contas_pagar (id uuid primary key,user_id uuid,descricao text,categoria text,data_vencimento date,valor bigint,status text,data_pagamento date);
    create function public.proximo_numero_documento(text) returns text language sql as $$select '1'::text$$;
  `)
  await execFile('../../supabase/migrations/20261127022454_projetos_amei.sql')
  await db.exec(`
    create schema storage;
    create table storage.objects (bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant insert on storage.objects to authenticated;
    create policy projetos_amei_fotos_anexa on storage.objects for insert to authenticated with check (true);
  `)
  await execFile('../../supabase/migrations/20261220000200_projetos_amei_lixeira.sql')
  await db.query('insert into auth.users (id) values ($1),($2),($3)', [origem, destino, outra])
  await db.query("insert into public.clientes values ($1,$2,'Cliente teste')", [cliente, origem])
  await role(origem, 'owner')
  await salvar(0)
  await anexar('a')
  assert.equal(await estado(1,'lixeira'), 2)
  const naLixeira = await consulta()
  assert.equal(naLixeira.inativo, true)
  assert.equal(naLixeira.faturado, false)
  assert.deepEqual(naLixeira.fotos, ficha.fotos)
  assert.equal(naLixeira.execucao, ficha.execucao)
  await assert.rejects(() => estado(1,'restaurar'), /Reabra/)
  await assert.rejects(() => estado(2,'desarquivar'), /Reabra/)
  await assert.rejects(() => salvar(2), /Restaure/)
  await assert.rejects(() => anexar('b'), /row-level security/)
  await assert.rejects(() => faturar(2), /Restaure/)
  assert.deepEqual(await fin(), { faturas: 0, producao: 0, despesas: 0 })

  await role(origem, 'member')
  assert.equal(await consulta(), undefined)
  await assert.rejects(() => estado(2,'restaurar'), /proprietário/)
  await role(destino, 'owner')
  assert.equal(await consulta(), undefined)
  await assert.rejects(() => estado(2,'restaurar'), /Reabra/)
  await db.exec('set role anon')
  await assert.rejects(() => estado(2,'restaurar'), /permission denied/)
  await role(origem, 'owner')
  assert.equal(await estado(2,'restaurar'), 3)
  await anexar('b')
  await faturar(3)
  await assert.rejects(() => estado(4,'lixeira'), /Reabra/)
  assert.equal(await estado(4,'arquivar'), 5)
  await assert.rejects(() => anexar('c'), /row-level security/)
  assert.equal((await consulta()).faturado, true)
  assert.equal((await consulta()).inativo, true)
  assert.equal(await estado(5,'desarquivar'), 6)
  assert.equal((await consulta()).inativo, false)
  assert.deepEqual((await consulta()).fotos, ficha.fotos)
  assert.deepEqual(await fin(), { faturas: 1, producao: 1, despesas: 1 })
  console.log('OK: lixeira/restauração, arquivamento/desarquivamento, concorrência, papéis, fotos e financeiro preservados.')
} finally {
  await db.close()
}
