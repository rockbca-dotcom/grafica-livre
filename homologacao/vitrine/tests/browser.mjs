import assert from 'node:assert/strict';
import { createHandler } from '../supabase/functions/vitrine-hml/core.ts';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const { chromium }=require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const root='http://127.0.0.1:4378';
const system='https://apmecmuthcxssitoghse.supabase.co';
const edge='https://bbbbbbbbbbbbbbbbbbbb.supabase.co';
const id='3aa09a8b-75ad-4391-95ec-203e620eec92';
const workspace='381e6774-66cd-4fa2-b006-175295454497';
const token='a'.repeat(100);
let state=null,price=4200;
const item=()=>({id,nome:'Caneca teste',categoria:'produto',preco_unitario:price,preco_m2:0});
const handler=createHandler({origin:root,
 authorize:async t=>t===token?workspace:null,
 items:async (_,ids)=>ids.includes(id)?[item()]:[],
 get:async (w, _i, onlySelected)=>w===workspace&&state&&(!onlySelected||state.selecionado)?[state]:[],
 save:async (w,i,rev,sel,fotos)=>{
  assert.equal(w,workspace);assert.equal(i,id);
  if(rev!==(state?.revisao??0))return {erro:'conflito'};
  state={item_id:i,revisao:rev+1,selecionado:sel,fotos,atualizado_em:'2026-12-11'};
  return {item_id:i,revisao:rev+1,selecionado:sel};
 },
});
const b=await chromium.launch({executablePath:process.env.CHROME_BINARY,headless:true,args:['--no-sandbox']});
 
try {
 const enter=async(width)=>{
  const p=await b.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
  p.setDefaultTimeout(8500);
  p.on('pageerror',e=>{throw e});
  await p.route(system+'/**',async route=>{
   const r=route.request(), url=new URL(r.url()), paths=['/auth/v1/token','/rest/v1/rpc/current_workspace_role','/rest/v1/itens','/auth/v1/logout'];
   assert.ok(paths.includes(url.pathname));
   if(url.pathname.startsWith('/rest/'))assert.equal(r.method(),'GET');
   return route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},
     json:url.pathname===paths[0]?{access_token:token,expires_in:3600}:url.pathname===paths[1]?'owner':url.pathname===paths[2]?[item()]:{}});
  });
  await p.route(edge+'/**',async route=>{
   const r=route.request();
   const q=await handler(new Request(r.url(),{method:r.method(),headers:{Origin:root,Authorization:r.headers().authorization??'',...(r.postData()?{'Content-Type':'application/json'}:{})},body:r.postData()??undefined}));
   return route.fulfill({status:q.status,headers:Object.fromEntries(q.headers),body:await q.text()});
  });
  await p.goto(root+'/catalogo-grafica-livre.html');
  await p.getByLabel('E-mail').fill('qa@example.test');
  await p.getByLabel('Senha').fill('synthetic-password');
  await p.getByText('Entrar e consultar',{exact:true}).click();
  await p.getByRole('heading',{name:'Caneca teste'}).waitFor();
  return p;
 };
 const mobile=await enter(390);
 await mobile.getByRole('button',{name:'Fotos e seleção: Caneca teste'}).click();
 await mobile.getByText('Mostrar na vitrine de homologação',{exact:true}).waitFor();
 await mobile.getByLabel('Adicionar foto (JPG, PNG ou WebP de até 8 MB)').setInputFiles('/tmp/vit-red.png');
 await mobile.getByRole('button',{name:'Usar recorte'}).click();
 await mobile.getByLabel('Mostrar na vitrine de homologação').check();
 await mobile.getByRole('button',{name:'Salvar na homologação'}).click();
 await mobile.getByText('Alterações salvas na homologação compartilhada.',{exact:true}).waitFor({timeout:8000});
 assert.equal(state.fotos.length,1);
 assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 // The second browser starts with no localStorage or IndexedDB from the first.
 price=4900;const desk=await enter(1440);
 await desk.getByRole('button',{name:'Vitrine compartilhada'}).click();
 const rendered=desk.getByRole('region',{name:'Vitrine compartilhada'});
 await rendered.getByText(/49,00/).waitFor();
 await rendered.getByRole('img',{name:'Caneca teste'}).waitFor();
 if (process.env.CONNECTED_STOREFRONT === "1") {
  const external=[];
  const watch = ctx => ctx.on("request",r=>{if(r.url().includes("wa.me")||r.url().includes("whatsapp.com"))external.push(r.url());});
  const storefront=await enter(390);
  watch(storefront.context());
  await storefront.getByRole("button",{name:"Vitrine compartilhada"}).click();
  await storefront.getByRole("button",{name:"Abrir no catálogo da loja"}).click();
  await storefront.waitForURL("**/produtos?homologacao=1");
  await storefront.getByText(/Produtos selecionados do Gráfica Livre/).waitFor();
  assert.equal(await storefront.getByText("Criação de arte gráfica",{exact:true}).count(),0);
  assert.equal(await storefront.evaluate(()=>sessionStorage.getItem("amei.hml.snapshot.v1").includes("a".repeat(100))),false);
  await storefront.getByRole("link",{name:"Caneca teste",exact:true}).last().click();
  await storefront.getByRole("heading",{name:"Caneca teste",exact:true,level:1}).waitFor();
  assert.ok(await storefront.locator('img[src^="data:image/webp;base64,"]').first().evaluate(el=>el.complete&&el.naturalWidth===1600));
  await storefront.getByRole("radio",{name:"Já possuo a arte pronta"}).check();
  await storefront.locator("#f-quantidade").fill("1");
  const [simulation]=await Promise.all([storefront.waitForEvent("popup"),storefront.getByRole("button",{name:"Solicitar pelo WhatsApp"}).click()]);
  await simulation.getByText("Nenhuma mensagem foi enviada.").waitFor();
  assert.match(await simulation.locator("pre").innerText(),/Caneca teste/);
  assert.match(await simulation.locator("pre").innerText(),/49,00/);
  assert.match(simulation.url(),/\/whatsapp-teste.html$/);
  await simulation.close();
  await storefront.getByRole("button",{name:"Adicionar ao carrinho",exact:true}).click();
  await storefront.getByRole("link",{name:"Finalizar",exact:true}).click();
  await storefront.waitForURL("**/finalizar");
  assert.match(await storefront.locator("main").innerText(),/Caneca teste/);
  assert.equal(await storefront.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await storefront.getByRole("link",{name:"Voltar ao painel da vitrine"}).click();
  assert.equal(await storefront.evaluate(()=>sessionStorage.getItem("amei.hml.snapshot.v1")),null);
  assert.equal(external.length,0);
  await desk.getByRole("button",{name:"Abrir no catálogo da loja"}).click();
  await desk.waitForURL("**/produtos?homologacao=1");
  await desk.getByRole("link",{name:"Caneca teste",exact:true}).last().waitFor();
  assert.equal(await desk.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await desk.evaluate(()=>{const k="amei.hml.snapshot.v1",s=JSON.parse(sessionStorage.getItem(k));s.expires=0;sessionStorage.setItem(k,JSON.stringify(s));});
  await desk.reload();
  await desk.getByText(/A prévia expirou/).waitFor();
  assert.equal(await desk.getByRole("link",{name:"Caneca teste",exact:true}).count(),0);
  assert.equal(await desk.getByText("Criação de arte gráfica",{exact:true}).count(),0);
  console.log("Catálogo conectado: foto e preço corretos em 390 e 1440 px, orçamento e carrinho locais, sem credencial, redirecionamento externo ou dados de exemplo.");
 }
 const manager=process.env.CONNECTED_STOREFRONT === "1"?await enter(1440):desk;
 await manager.getByRole('button',{name:'Fotos e seleção: Caneca teste'}).click();
 await manager.getByLabel('Mostrar na vitrine de homologação').uncheck();
 await manager.getByRole('button',{name:'Salvar na homologação'}).click();
 await manager.getByText('Alterações salvas na homologação compartilhada.',{exact:true}).waitFor();
 await mobile.getByRole('button',{name:'Vitrine compartilhada'}).click();
 await mobile.getByText('Nenhum item selecionado ainda.',{exact:true}).waitFor();
 console.log('Navegador 390 + 1440: envio, corte, aprovação, foto entre sessões independentes, preço atualizado e ocultação (serviços simulados).');
} finally { await b.close(); }
