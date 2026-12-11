const assert=require('node:assert/strict')
const {chromium}=require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const base='http://127.0.0.1:4398'
const old='https://bbbbbbbbbbbbbbbbbbbb.supabase.co'
const edge='https://tgxknduihvgpuuxutgpp.supabase.co'
const token='a'.repeat(103)
const item='76f59131-82cb-4c1e-bc64-84f803acfd08'
const user={id:'a5e059c4-afe4-4c32-9b06-13d2f55d46f4',aud:'authenticated',role:'authenticated',email:'qa@example.test',app_metadata:{},user_metadata:{}}
let row=null, down=false, saves=0
;(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BINARY,args:['--no-sandbox']})
 try {
  const enter=async(width,owner)=>{
   const p=await browser.newPage({viewport:{width,height:860}})
   p.setDefaultTimeout(8000)
   const errors=p.route(old+'/**',async route=>{
    const r=route.request(), path=new URL(r.url()).pathname
    const response=path.includes('/token')?{access_token:token,expires_in:7200,token_type:'bearer',refresh_token:'synthetic-only',user}
      :path.endsWith('/current_workspace_role')?owner?'owner':'member':null
    return route.fulfill({status:200,json:response,headers:{'Access-Control-Allow-Origin':base}})
   })
   await errors
   await p.route(edge+'/**',async route=>{
    const r=route.request(),url=new URL(r.url())
    assert.equal(url.pathname,'/functions/v1/vitrine-hml')
    assert.equal(url.searchParams.get('item'),item)
    assert.equal(r.headers().authorization,'Bearer '+token)
    if(down)return route.fulfill({status:503,json:{erro:'Serviço indisponível'},headers:{'Access-Control-Allow-Origin':base}})
    if(r.method()==='POST'){
      const body=r.postDataJSON()
      assert.equal(body.revisao,row?.revisao??0)
      assert.match(body.fotos[0].imagem,/^data:image\/webp;base64,/)
      assert.equal(body.fotos[0].alt,'Caneca personalizada')
      assert.equal(body.selecionado,true)
      row={...body,revisao:body.revisao+1};saves++
      return route.fulfill({status:200,json:{registro:{revisao:row.revisao,selecionado:row.selecionado}},headers:{'Access-Control-Allow-Origin':base}})
    }
    return route.fulfill({status:200,json:{registro:row},headers:{'Access-Control-Allow-Origin':base}})
   })
   await p.goto(base+'/vitrine-native-test.html')
   await p.getByText('Entrar em teste',{exact:true}).click()
   return p
  }
  const mobile=await enter(390,true)
  await mobile.getByLabel(/Adicionar foto/).setInputFiles(process.env.PHOTO_FIXTURE || '/tmp/vit-red.png')
  await mobile.getByLabel('Descrição da foto').fill('Caneca personalizada')
  await mobile.getByRole('button',{name:'Usar recorte'}).click()
  await mobile.getByLabel('Mostrar este item na vitrine').check()
  await mobile.getByRole('button',{name:'Salvar fotos e seleção'}).click()
  await mobile.getByRole('status').filter({hasText:'Fotos salvas. Item selecionado'}).waitFor()
  assert.equal(saves,1)
  assert.equal(await mobile.locator('#item-form').getAttribute('data-saved'),null)
  assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),true)
  const desktop=await enter(1440,true)
  await desktop.getByRole('img',{name:'Caneca personalizada'}).waitFor()
  assert.equal(await desktop.getByLabel('Mostrar este item na vitrine').isChecked(),true)
  await desktop.getByRole('button',{name:'Alternar ficha'}).click()
  down=true
  await desktop.getByRole('button',{name:'Alternar ficha'}).click()
  await desktop.getByRole('alert').filter({hasText:'O cadastro do item continua disponível'}).waitFor()
  await desktop.getByRole('button',{name:'Salvar cadastro'}).click()
  assert.equal(await desktop.locator('#item-form').getAttribute('data-saved'),'yes')
  down=false
  await desktop.getByRole('button',{name:'Tentar novamente'}).click()
  await desktop.getByRole('img',{name:'Caneca personalizada'}).waitFor()
  const member=await enter(390,false)
  await member.waitForTimeout(400)
  assert.equal(await member.getByRole('region',{name:'Fotos na loja'}).count(),0)
  console.log('Fotos no cadastro: 390/1440 px, envio, recorte, segunda sessão, dono somente, falha e recuperação, cadastro sem bloqueio.')
 } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1})
