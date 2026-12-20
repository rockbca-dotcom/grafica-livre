const assert = require('node:assert/strict')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

const base = 'http://127.0.0.1:4398'
const source = 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co'
const edge = 'https://tgxknduihvgpuuxutgpp.supabase.co'
const id = '76f59131-82cb-4c1e-bc64-84f803acfd08'
const user = {id:'a5e059c4-afe4-4c32-9b06-13d2f55d46f4',aud:'authenticated',role:'authenticated',email:'qa@example.test',app_metadata:{},user_metadata:{}}
const items = [
  {id,nome:'Caneca personalizada (exemplo)',categoria:'produto',preco_unitario:4200,preco_m2:0,favorito:false},
  {id:'76f59131-82cb-4c1e-bc64-84f803acfd09',nome:'Cartão de visita (exemplo)',categoria:'produto',preco_unitario:5000,preco_m2:0,favorito:true},
]
const auth = {access_token:'a'.repeat(103),expires_in:7200,token_type:'bearer',refresh_token:'synthetic-only',user}
const h = {'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'}
let oculto = false, indisponivel = false, alterações = 0, ediçõesNoSistema = 0
const text = 'Exibir Caneca personalizada (exemplo) na vitrine'
;(async () => {
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_BINARY,args:['--no-sandbox']})
  try {
    async function entrar(width, role) {
      const page = await browser.newPage({viewport:{width,height:800}})
      page.setDefaultTimeout(6000)
      await page.route(source+'/**',async route => {
        const r = route.request(), path = new URL(r.url()).pathname
        if (r.method()==='OPTIONS')return route.fulfill({status:204,headers:h})
        if(!['GET','HEAD'].includes(r.method())&&!path.includes('/rpc/')&&!path.includes('/auth/'))ediçõesNoSistema++
        const json = path.endsWith('/token') ? auth :
          path.endsWith('/ensure_workspace_membership') ? user.id :
          path.endsWith('/current_workspace_role') ? role :
          path.endsWith('/itens') ? items : path.endsWith('/empresa') ? null : []
        return route.fulfill({status:200,json,headers:h})
      })
      await page.route(edge+'/**',async route => {
        const r=route.request(), u = new URL(r.url())
        if (r.method()==='OPTIONS')return route.fulfill({status:204,headers:h})
        assert.equal(u.searchParams.get('modo'),'visibilidade')
        assert.equal(r.headers().authorization,'Bearer '+auth.access_token)
        if(indisponivel)return route.fulfill({status:503,json:{},headers:h})
        if(r.method()==='GET')return route.fulfill({status:200,json:{visiveis:oculto?[items[1].id]:[id,items[1].id]},headers:h})
        assert.equal(u.searchParams.get('item'),id)
        const {visivel}=r.postDataJSON()
        oculto=!visivel
        alterações++
        return route.fulfill({status:200,json:{item:id,visivel},headers:h})
      })
      await page.goto(base+'/#/login')
      await page.locator('input[type="email"]').fill(user.email)
      await page.locator('input[type="password"]').fill('synthetic-only')
      await page.getByRole('button',{name:'Entrar',exact:true}).click()
      if(width<768)await page.getByRole('button',{name:'Menu',exact:true}).click()
      await page.getByRole('link',{name:/Produtos/}).click()
      await page.getByText(items[0].nome,{exact:true}).waitFor()
      return page
    }
    const desktop=await entrar(1440,'owner')
    const option = page => page.getByRole('button',{name:text})
    const status = (page, label) => option(page).and(page.getByText(label,{exact:true})).waitFor()
    await status(desktop,'Visível')
    await option(desktop).click()
    await status(desktop,'Oculto')
    assert.equal(await option(desktop).getAttribute('aria-pressed'),'false')
    assert.equal(await desktop.getByRole('button',{name:'Remover Cartão de visita (exemplo) dos favoritos do PDV'}).getAttribute('aria-pressed'),'true')
    await desktop.reload()
    await status(desktop,'Oculto')
    if(process.env.SCREENSHOT)await desktop.screenshot({path:process.env.SCREENSHOT,fullPage:true})
    const mobile=await entrar(390,'owner')
    await status(mobile,'Oculto')
    await option(mobile).click()
    await status(mobile,'Visível')
    assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true)
    indisponivel=true
    await option(mobile).click()
    await mobile.getByText(/Não foi possível carregar a visibilidade/).waitFor()
    indisponivel=false
    await mobile.getByRole('button',{name:'Tentar novamente'}).click()
    await status(mobile,'Visível')
    const member=await entrar(1100,'member')
    assert.equal(await option(member).count(),0)
    assert.equal(alterações,2)
    assert.equal(ediçõesNoSistema,0)
    console.log('Tela Produtos: desktop e celular, ocultar e exibir, persistência, recuperação de erro e acesso de proprietário OK.')
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
