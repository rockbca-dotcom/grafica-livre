const assert = require('node:assert/strict')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const base = 'http://127.0.0.1:4399'
const source = 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co'
const cliente = { id:'20000000-0000-4000-8000-000000000001', nome:'Cliente demonstração' }
const item = { descricao:'Sinalização em ACM', qtd:2, total:150000, valorUnit:75000 }
const orc = { id:'30000000-0000-4000-8000-000000000001',numero:'ORC-DEMO',cliente_id:cliente.id,
  data:'2026-12-20',status:'pendente',subtotal:150000,total:155000,frete:5000,itens:[item] }
const user = {id:'a5e059c4-afe4-4c32-9b06-13d2f55d46f4',aud:'authenticated',role:'authenticated',
  email:'qa@example.test',app_metadata:{},user_metadata:{}}
const auth = {access_token:'a'.repeat(103),expires_in:7200,token_type:'bearer',refresh_token:'synthetic-only',user}
const headers = {'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'*',
  'Access-Control-Allow-Methods':'GET,POST,OPTIONS'}
;(async () => {
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_BINARY,args:['--no-sandbox']})
  try {
    async function testar(width) {
      const page=await browser.newPage({viewport:{width,height:900},locale:'pt-BR'})
      page.setDefaultTimeout(9000)
      let projeto, saves=0
      const writes=[]
      const uploads = new Set()
      let jpeg
      await page.route('**/*', async route => {
        const r=route.request(), u=new URL(r.url())
        if(u.origin===base)return route.continue()
        if(u.origin!==source)return route.abort()
        if (r.method()==='OPTIONS')return route.fulfill({status:204,headers})
        const path=u.pathname
        if (path.startsWith('/storage/v1/object/')) {
          const chave=path.split('/').slice(-3).join('/')
          if (r.method()==='POST') {
            assert.ok(chave.startsWith(user.id+'/'))
            uploads.add(chave)
            return route.fulfill({status:200,json:{Key:chave},headers})
          }
          assert.ok(uploads.has(chave))
          return route.fulfill({status:200,body:jpeg,headers:{...headers,'Content-Type':'image/jpeg'}})
        }
        let json = path.endsWith('/user') ? user : path.endsWith('/token') ? auth
          : path.endsWith('/ensure_workspace_membership') ? user.id
          : path.endsWith('/current_workspace_role') ? 'owner'
          : path.endsWith('/clientes') ? [cliente]
          : path.endsWith('/orcamentos') ? [orc]
          : path.endsWith('/current_workspace_owner_id') ? user.id
          : path.endsWith('/empresa') ? null : []
        if (path.endsWith('/projetos_amei')) json=u.searchParams.has('id')?projeto:(projeto?[projeto]:[])
        if (path.endsWith('/salvar_projeto_com_orcamento_amei')) {
          const data=r.postDataJSON()
          assert.equal(data.p_orcamento,orc.id)
          assert.equal(data.p_dados.valor_centavos,orc.total)
          assert.equal(data.p_dados.cliente_id,cliente.id)
          assert.equal(data.p_dados.custos.length,3)
          assert.equal(data.p_dados.custos.reduce((sum,c)=>sum+c.unitarioCentavos,0),0)
          assert.equal(data.p_reaplicar,true)
          if(width>1000) {
            assert.equal(data.p_dados.fotos.antes.length,12)
            assert.equal(data.p_dados.fotos.depois.length,12)
            assert.ok([...data.p_dados.fotos.antes,...data.p_dados.fotos.depois].every(x=>uploads.has(x)))
          }
          projeto={...data.p_dados,id:data.p_id,versao:++saves,custo_centavos:0,orcamento_id:orc.id,
            orcamento_snapshot:{numero:orc.numero,total:orc.total,cliente_id:orc.cliente_id,itens:orc.itens}}
          json=projeto
        }
        if (path.endsWith('/mudar_estado_projeto_amei')) {
          const data=r.postDataJSON()
          assert.equal(data.p_id,projeto.id)
          assert.equal(data.p_versao,projeto.versao)
          assert.ok(['lixeira','restaurar'].includes(data.p_acao))
          projeto={...projeto,inativo_em:data.p_acao==='lixeira'?'2026-12-20T11:00:00Z':null,versao:projeto.versao+1}
          json=projeto.versao
        }
        if (r.method()==='POST')writes.push(path.split('/').at(-1))
        return route.fulfill({status:200,json,headers})
      })
      await page.goto(base+'/#/login')
      await page.locator('input[type=email]').fill(user.email)
      await page.locator('input[type=password]').fill('conta-ficticia')
      await page.getByRole('button',{name:'Entrar',exact:true}).click()
      if(width<768)await page.getByRole('button',{name:'Menu',exact:true}).click()
      await page.getByRole('link',{name:/Projetos/}).click()
      await page.getByRole('button',{name:'Criar projeto a partir de um orçamento',exact:true}).click()
      await page.getByLabel('Selecione o orçamento').selectOption(orc.id)
      await page.getByRole('button',{name:'Aplicar orçamento',exact:true}).click()
      await page.getByRole('region',{name:'Orçamento vinculado'}).getByText(/2 × Sinalização em ACM/).waitFor()
      assert.equal(await page.getByLabel('Nome do projeto').inputValue(),'Sinalização em ACM')
      assert.equal(await page.getByLabel('Valor cobrado (R$)').inputValue(),'1550')
      assert.equal(saves,0)
      if(width>1000) {
        const fotos = await page.evaluate(() => Array.from({length:24}, (_,i) => {
          const canvas=document.createElement('canvas')
          canvas.width=80; canvas.height=60
          const ctx=canvas.getContext('2d')
          ctx.fillStyle='hsl('+i*13+', 70%, 50%)'
          ctx.fillRect(0,0,80,60); ctx.fillStyle='white'; ctx.fillText(String(i+1),20,20)
          return canvas.toDataURL('image/jpeg').split(',')[1]
        }))
        jpeg=Buffer.from(fotos[0],'base64')
        const fichas=fotos.map((x,i)=>({name:'teste-'+i+'.jpg',mimeType:'image/jpeg',buffer:Buffer.from(x,'base64')}))
        await page.getByLabel('Anexar fotos antes').setInputFiles(fichas.slice(0,12))
        await page.getByRole('img',{name:'Antes 12',exact:true}).waitFor()
        await page.getByLabel('Anexar fotos depois').setInputFiles(fichas.slice(12))
        await page.getByRole('img',{name:'Depois 12',exact:true}).waitFor()
        assert.equal(await page.getByText('12/12',{exact:true}).count(),2)
      }
      await page.getByRole('button',{name:'Salvar rascunho',exact:true}).click()
      await page.getByText('Projeto salvo.',{exact:true}).waitFor()
      await page.getByRole('button',{name:'Voltar à lista',exact:true}).click()
      await page.getByRole('button',{name:'Abrir',exact:true}).click()
      await page.getByRole('region',{name:'Orçamento vinculado'}).getByText(/ORC-DEMO/).waitFor()
      assert.equal(saves,1)
      assert.equal(writes.includes('faturar_projeto_amei'),false)
      assert.equal(writes.includes('orcamentos'),false)
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true)
      if (width>1000 && process.env.SCREENSHOT) {
        await page.getByRole('region',{name:'Orçamento vinculado'}).scrollIntoViewIfNeeded()
        await page.screenshot({path:process.env.SCREENSHOT})
      }
      if(width>1000) {
        await page.getByRole('img',{name:'Antes 12',exact:true}).waitFor()
        await page.getByRole('img',{name:'Depois 12',exact:true}).waitFor()
        assert.equal(uploads.size,24)
        await page.getByRole('button',{name:'Mover para a lixeira',exact:true}).click()
        await page.getByRole('button',{name:'Confirmar',exact:true}).click()
        await page.getByText('Projeto movido para a lixeira.',{exact:true}).waitFor()
        await page.getByRole('button',{name:'Abrir',exact:true}).click()
        await page.getByRole('button',{name:'Restaurar projeto',exact:true}).click()
        await page.getByRole('button',{name:'Confirmar',exact:true}).click()
        await page.getByText('Projeto restaurado.',{exact:true}).waitFor()
        assert.equal(projeto.inativo_em,null)
        assert.equal(projeto.fotos.antes.length,12)
        assert.equal(projeto.fotos.depois.length,12)
      }
      await page.close()
    }
    await testar(1440)
    await testar(390)
    console.log('Projetos: orçamento, 24 fotos privadas, restauração de rascunho, desktop e celular: OK')
  } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1})
