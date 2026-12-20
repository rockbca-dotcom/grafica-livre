import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { PGlite } = require(process.env.PGLITE_MODULE || '@electric-sql/pglite')
const db = new PGlite()
const workspace = 'd2189778-2657-4199-bbbc-4ad47e1b573e'
const items = ['c8910000-4242-42ad-b874-330000005500','c8910000-4242-42ad-b874-330000005501']
const side = 'https://tgxknduihvgpuuxutgpp.supabase.co'
const painel = 'https://grafica-rapida.vercel.app'
const prefix = side + '/functions/v1/catalogo-site?'
const stub = (data) => Response.json(data)
let handler, role = 'owner', origem = workspace, escritasNaOrigem = 0
const photo = 'data:image/webp;base64,AAAA'
const registros = items.map((id, i) => ({id,nome:`Item QA ${i+1}`,categoria:'produto',segmento:null,preco_unitario:4200,preco_m2:0}))
const runSql = (sql, params) => db.query(sql, params).then(r => r.rows[0].r)
try {
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;')
  const read = path => readFile(new URL(path, import.meta.url),'utf8')
  await db.exec(await read('../supabase/migrations/202612110001_vitrine_homologacao.sql'))
  await db.exec((await read('../publicacao/backend/catalogo.sql')).replace('__WORKSPACE__',workspace))
  await db.query('update public.amei_catalogo_site set itens=$1,atualizado_em=now()',[
    JSON.stringify(registros.map(i=>({id:i.id,nome:i.nome,categoria:i.categoria,unit:4200,area:0})))
  ])
  const migration=await read('../publicacao/backend/visibilidade.sql')
  await db.exec(migration)
  for (const role of ['anon','authenticated']) {
    await db.exec('set role '+role)
    await assert.rejects(db.query('select * from public.amei_vitrine_selecao'),/permission denied/i)
    await assert.rejects(db.query('select public.amei_catalogo_listar()'),/permission denied/i)
    await db.exec('reset role')
  }
  globalThis.Deno = { env:{get:(key)=>key==='SUPABASE_URL'?side:'fake-key'}, serve:(callback)=>{handler=callback} }
  globalThis.fetch = async (raw, options) => {
    const u = new URL(raw), path = u.pathname, params = u.searchParams
    if (u.origin !== side) {
      if(path.endsWith('current_workspace_role'))return stub(role)
      if(path.endsWith('current_workspace_owner_id'))return stub(origem)
      if(path.endsWith('/itens') && !options.method) {
        const id = params.get('id')?.slice(3)
        return stub(id ? registros.filter(i => i.id===id) : registros)
      }
      escritasNaOrigem++
      throw new Error('Tentativa inesperada de uso da origem')
    }
    await db.exec('set role service_role')
    try {
      if(path.endsWith('/amei_catalogo_site') && options.method==='PATCH'){
        const o=JSON.parse(options.body)
        await db.query('update public.amei_catalogo_site set itens=$1,atualizado_em=$2 where workspace_id=$3',[JSON.stringify(o.itens),o.atualizado_em,workspace])
        return new Response(null,{status:204})
      }
      if(path.endsWith('/amei_catalogo_site'))return stub([{workspace_id:workspace}])
      if(path.endsWith('/amei_vitrine_selecao')){
        if(options.method==='POST'){
          const o=JSON.parse(options.body)
          await db.query('insert into public.amei_vitrine_selecao values($1,$2) on conflict do nothing',[o.workspace_id,o.item_id])
        }else if(options.method==='DELETE'){
          await db.query('delete from public.amei_vitrine_selecao where workspace_id=$1 and item_id=$2',[workspace,params.get('item_id').slice(3)])
        }else{
          const result=await db.query('select item_id from public.amei_vitrine_selecao where workspace_id=$1',[workspace])
          return stub(result.rows)
        }
        return new Response(null,{status:204})
      }
      if(path.endsWith('/amei_catalogo_listar'))return stub(await runSql('select public.amei_catalogo_listar() as r'))
      if(path.endsWith('/amei_catalogo_foto'))return stub(await runSql('select public.amei_catalogo_foto($1) as r',[JSON.parse(options.body).p_hash]))
      throw new Error('Rota não simulada: '+path)
    }finally{await db.exec('reset role')}
  }
  await import('../publicacao/backend/catalogo-site.ts')
  const admin = (q, method='GET', body, token='a'.repeat(103)) => handler(new Request(prefix+q,{
    method,headers:{Origin:painel,Authorization:'Bearer '+token},body:body===undefined ? undefined : JSON.stringify(body),
  }))
  const pub = q => handler(new Request(prefix+q))
  const listing = async () => (await (await pub('modo=publico')).json()).rows
  const action = (id,visivel) => admin('modo=visibilidade&item='+id,'POST',{visivel})
  assert.equal((await admin('modo=sync','POST')).status,200)
  await db.query('insert into public.vitrine_hml (workspace_id,item_id,selecionado,revisao,site_revisao,fotos) values ($1,$2,true,1,1,$3)',[workspace,items[0],JSON.stringify([{imagem:photo,alt:'Capa QA'}])])
  const initial = await listing()
  assert.deepEqual(initial.map(x=>x.nome),['Item QA 1','Item QA 2'])
  assert.equal(initial[0].foto,true)
  assert.equal((await pub('modo=foto&id='+initial[0].id)).status,200)
  assert.equal((await admin('modo=visibilidade','GET',undefined,'sem-token')).status,401)
  role='member'
  assert.equal((await action(items[0],false)).status,403)
  role='owner'; origem=items[1]
  assert.equal((await action(items[0],false)).status,403)
  origem=workspace
  assert.equal((await action(workspace,false)).status,404)
  assert.equal((await action(items[0],'false')).status,400)
  assert.deepEqual(await (await action(items[0],false)).json(),{item:items[0],visivel:false})
  assert.equal((await action(items[0],false)).status,200)
  assert.deepEqual(await (await admin('modo=visibilidade')).json(),{visiveis:[items[1]]})
  assert.deepEqual((await listing()).map(x=>x.nome),['Item QA 2'])
  assert.equal((await pub('modo=foto&id='+initial[0].id)).status,404)
  registros.push({id:'c8910000-4242-42ad-b874-330000005502',nome:'Novo item QA',categoria:'produto',segmento:null,preco_unitario:4200,preco_m2:0})
  assert.equal((await admin('modo=sync','POST')).status,200)
  await db.exec(migration)
  assert.deepEqual((await listing()).map(x=>x.nome),['Item QA 2'])
  assert.equal((await action(items[0],true)).status,200)
  assert.deepEqual(await listing(),initial)
  assert.equal((await action(registros[2].id,true)).status,200)
  assert.deepEqual((await listing()).map(x=>x.nome),['Item QA 1','Item QA 2','Novo item QA'])
  assert.equal(escritasNaOrigem,0)
  console.log('Vitrine isolada: preservação inicial, ocultação, capa, sincronização, restauração, owner e nenhuma escrita na origem OK.')
}finally{await db.close()}
