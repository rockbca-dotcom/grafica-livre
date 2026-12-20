import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

if (!process.env.PGLITE_MODULE) throw Error('Defina PGLITE_MODULE para uma cópia local do PGlite.')
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href)
const db = new PGlite()
const source = file => readFile(new URL('../../supabase/' + file, import.meta.url), 'utf8')
const schema = await source('schema.sql')
const getTable = name => {
  const match = schema.match(new RegExp('create table if not exists public\\.' + name + ' \\([\\s\\S]*?\\n\\);'))
  assert.ok(match, name)
  return match[0]
}
const owner='10000000-0000-4000-8000-000000000001', other='10000000-0000-4000-8000-000000000002'
const cliente='20000000-0000-4000-8000-000000000001'
const ids = n => '30000000-0000-4000-8000-' + String(n).padStart(12,'0')
const dados = { titulo:'Fachada fictícia', cliente_id:cliente, cliente_nome:'Teste',
  data_projeto:'2026-12-20', referencia:'TESTE-001', valor_centavos:15500, execucao:'',
  custos:[{nome:'Material',quantidadeCentesimos:100,unitarioCentavos:1000}], fotos:{antes:[],depois:[]} }
await db.exec(`
  create role authenticated; create role anon; create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('amei.usuario',true),'')::uuid $$;
  create function public.current_workspace_owner_id() returns uuid language sql stable as $$ select auth.uid() $$;
  create function public.current_workspace_role() returns text language sql stable
    as $$ select current_setting('amei.role',true) $$;
  create sequence numero_teste;
  create function public.proximo_numero_documento(text) returns integer language sql
    as $$select nextval('public.numero_teste')::integer$$;
  insert into auth.users values ('${owner}'),('${other}');
  ${['clientes','orcamentos','faturas','contas_pagar','producao_cards'].map(getTable).join('\n')}
  select set_config('amei.usuario','${owner}',false),set_config('amei.role','owner',false);
  insert into public.clientes(id,user_id,nome) values ('${cliente}','${owner}','Cliente de teste');
`)
await db.exec(await source('migrations/20261127022454_projetos_amei.sql'))
// Exercita também as migrações irmãs quando presentes na cópia integrada.
{
  const { readdir } = await import('node:fs/promises')
  const dir = new URL('../../supabase/migrations/', import.meta.url)
  const names = (await readdir(dir)).filter(n => /^20261220000[12]/.test(n)).sort()
  await db.exec(`create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text);
    create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;`)
  for (const name of names) await db.exec(await source('migrations/' + name))
}
await db.exec(await source('migrations/20261220000300_projetos_orcamentos.sql'))
const q = (sql,params) => db.query(sql,params).then(x=>x.rows)
const linha=[{descricao:'Fachada',qtd:2,total:15000,valorUnit:7500}]
async function criarOrc(n, status='aprovado', loja=owner) {
  await q('insert into orcamentos(id,user_id,numero,cliente_id,data,itens,subtotal,frete,total,status) values ($1,$2,$3,$4,current_date,$5,15000,500,15500,$6)',
    [ids(n),loja,'ORC-'+n,cliente,JSON.stringify(linha),status])
}
const salvar = (n,orc,versao=0,reaplicar=false,p=dados) => q(
  'select p.* from salvar_projeto_com_orcamento_amei($1,$2,$3,$4,$5) p',
  [ids(n),versao,JSON.stringify(p),orc===null?null:ids(orc),reaplicar])
const faturar = (n,versao=1) => q(
  "select faturar_projeto_amei($1,$2,current_date+10,'pix') as resultado",
  [ids(n),versao]).then(([r])=>r.resultado)

await criarOrc(1)
await criarOrc(2,'pendente')
await criarOrc(3,'aprovado',other)
assert.equal((await salvar(11,1))[0].orcamento_snapshot.numero,'ORC-1')
assert.equal((await q('select count(*)::int n from faturas'))[0].n,0,'vínculo não fatura')
assert.equal((await q('select status from orcamentos where id=$1',[ids(1)]))[0].status,'aprovado','vínculo não altera orçamento')
await assert.rejects(salvar(12,3),/orçamento válido desta gráfica/)
assert.equal((await q('select count(*)::int n from projetos_amei'))[0].n,1,'inserção revertida')
await salvar(12,2)
await q("update orcamentos set status='recusado' where id=$1",[ids(2)])
await assert.rejects(faturar(12),/não está disponível/)
await salvar(13,1)
await q("update orcamentos set prazo_entrega='sem alteração financeira', condicoes_pagamento='Atualizadas' where id=$1",[ids(1)])
await assert.rejects(faturar(11),/Reaplique o orçamento/)
await salvar(11,1,1,true)
const emitida=await faturar(11,2)
assert.ok(emitida.fatura_numero)
assert.equal((await faturar(11,2)).fatura_numero,emitida.fatura_numero,'repetição usa a mesma fatura')
await assert.rejects(faturar(13),/já foi faturado/)
const [fatura] = await q('select orcamento_id,itens,frete::int,total::int from faturas')
assert.deepEqual(fatura,{orcamento_id:ids(1),itens:linha,frete:500,total:15500})
assert.equal((await q('select status from orcamentos where id=$1',[ids(1)]))[0].status,'faturado')
assert.equal((await q('select count(*)::int n from contas_pagar'))[0].n,1)
await assert.rejects(q("insert into faturas(id,user_id,numero,orcamento_id,cliente_id,data_emissao,data_vencimento) values ($1,$2,'F-DUP',$3,$4,current_date,current_date+7)",[ids(80),owner,ids(1),cliente]), /duplicate key/)
await criarOrc(4)
await q("insert into faturas(id,user_id,numero,orcamento_id,cliente_id,data_emissao,data_vencimento) values ($1,$2,'F-ANTIGA',$3,$4,current_date,current_date+7)",[ids(81),owner,ids(4),cliente])
await salvar(14,4)
await assert.rejects(faturar(14),/F-ANTIGA/)
assert.equal((await salvar(14,null,1))[0].orcamento_id,null)
await q("select set_config('amei.role','member',false)")
await assert.rejects(salvar(20,null),/Apenas a gestão/)
await assert.rejects(faturar(12),/Apenas a gestão/)
await db.close()
console.log('Vínculo, permissões, dados comerciais, faturamento atômico e proteção contra duplicidade: OK')
