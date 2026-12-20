import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { PGlite } = require(process.env.PGLITE_MODULE || '@electric-sql/pglite')
const db = new PGlite()
const owner = '11111111-1111-4111-8111-111111111111'
const outra = '22222222-2222-4222-8222-222222222222'
const projeto = '33333333-3333-4333-8333-333333333333'
const outroProjeto = '44444444-4444-4444-8444-444444444444'
const antiga = 'data:image/jpeg;base64,/9j/'
const path = (user, id, i) => user + '/' + id + '/' + i.toString(16).padStart(64, '0') + '.jpg'
const inserir = (nome) => db.query("insert into storage.objects (bucket_id, name) values ('projetos-amei-fotos',$1)", [nome])
const salvar = (id, versao, antes, depois) => db.query('select (public.salvar_projeto_amei($1,$2,$3)).fotos', [
  id, versao, { titulo: 'Ficha fictícia', cliente_nome: 'Cliente de teste', data_projeto: '2026-12-20',
    referencia: 'TESTE', valor_centavos: 10000, custos: [], fotos: { antes, depois } },
])

try {
  await db.exec(`
    create role authenticated; create role anon;
    create schema auth; create schema storage;
    grant usage on schema auth, storage to authenticated, anon;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${owner}'), ('${outra}');
    create function auth.uid() returns uuid language sql stable as
      $$ select current_setting('x.t_uid', true)::uuid $$;
    create function public.current_workspace_owner_id() returns uuid language sql stable as
      $$ select current_setting('x.t_workspace', true)::uuid $$;
    create function public.current_workspace_role() returns text language sql stable as
      $$ select current_setting('x.t_role', true) $$;
    create table public.clientes(id uuid, user_id uuid, nome text);
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text, name text, primary key(bucket_id,name));
    alter table storage.objects enable row level security;
    grant select, insert, update, delete on storage.objects to authenticated, anon;
    set x.t_uid = '${owner}'; set x.t_workspace = '${owner}'; set x.t_role = 'owner';
  `)
  const migration = name => readFile(new URL('../../supabase/migrations/' + name, import.meta.url), 'utf8')
  await db.exec(await migration('20261127022454_projetos_amei.sql'))
  await db.exec('set role authenticated')
  assert.deepEqual((await salvar(projeto, 0, [antiga], [])).rows[0].fotos, { antes: [antiga], depois: [] })
  await db.exec('reset role')
  await db.exec(await migration('20261220000100_projetos_amei_fotos.sql'))
  assert.equal((await db.query("select public, file_size_limit from storage.buckets where id='projetos-amei-fotos'")).rows[0].public, false)
  await inserir(path(outra, projeto, 1))
  await db.exec('set role authenticated')
  const arr = Array.from({ length: 23 }, (_, i) => path(owner, projeto, i + 1))
  for (const foto of arr) await inserir(foto)
  await assert.rejects(inserir(path(outra, projeto, 99)), /row-level security/)
  assert.equal((await db.query('select count(*)::int as n from storage.objects')).rows[0].n, 23)
  await assert.rejects(salvar(projeto, 1, Array(13).fill(antiga), []), /limite de fotos/)
  await assert.rejects(salvar(projeto, 1, [path(owner, projeto, 99)], []), /fotos inválidas/)
  await assert.rejects(salvar(projeto, 1, [path(outra, projeto, 1)], []), /fotos inválidas/)
  await assert.rejects(salvar(outroProjeto, 0, [arr[0]], []), /fotos inválidas/)
  const antes = [antiga, ...arr.slice(0, 11)]
  const depois = arr.slice(11)
  assert.deepEqual((await salvar(projeto, 1, antes, depois)).rows[0].fotos, { antes, depois })
  assert.deepEqual((await db.query('select fotos from public.projetos_amei where id=$1',[projeto])).rows[0].fotos, { antes, depois })
  await db.exec('reset role; set role anon')
  assert.equal((await db.query('select count(*)::int as n from storage.objects')).rows[0].n, 0)
  await db.exec("reset role; set role authenticated; set x.t_role = 'member'")
  assert.equal((await db.query('select count(*)::int as n from storage.objects')).rows[0].n, 0)
  await assert.rejects(inserir(path(owner, projeto, 99)), /row-level security/)
  await assert.rejects(salvar(projeto, 2, antes, depois), /gestão pode salvar/)
  await db.exec("reset role; set x.t_role = 'owner'")
  await db.query('update public.projetos_amei set faturado_em=now() where id=$1', [projeto])
  await db.exec('set role authenticated')
  await assert.rejects(inserir(path(owner, projeto, 99)), /row-level security/)
  await assert.rejects(salvar(projeto, 2, antes, depois), /mudou em outra sessão/)
  console.log('Fotos de Projetos: 12 por grupo, legado, armazenamento privado, escopo e faturados validados em banco isolado.')
} finally {
  await db.close()
}
