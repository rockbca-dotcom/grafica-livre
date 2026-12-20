const SIDE = "https://tgxknduihvgpuuxutgpp.supabase.co";
const SOURCE = "https://apmecmuthcxssitoghse.supabase.co";
const SITE = "https://grafica-amei-catalogo.vercel.app";
const ADMIN = "https://grafica-rapida.vercel.app";
const LEGACY = SIDE + "/functions/v1/vitrine-hml";
const srv = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const pub = Deno.env.get("GRAFICA_LIVRE_PUBLISHABLE_KEY") || "";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const digits = (v:unknown) => (Number.isSafeInteger(Number(v)) && Number(v) >= 0 ? Number(v) : 0);
async function req(base:string, path:string, key:string, jwt:string, options:RequestInit={}){
  const r=await fetch(base+path,{...options,redirect:"error",signal:AbortSignal.timeout(7000),
    headers:{apikey:key,Authorization:"Bearer "+jwt,"Content-Type":"application/json",...(options.headers||{})}});
  if(!r.ok)throw Object.assign(new Error("Não consegui consultar o catálogo."),{http:r.status});
  return r.status===204?null:r.json();
}
async function limitBody(r: Request, maxBytes = 1700000){
  if(!r.body) throw new Error("Sem conteúdo de foto");
  const rd=r.body.getReader(), decoder=new TextDecoder();
  let used=0, body="";
  for (;;) {
    const c=await rd.read(); if(c.done) break;
    used+=c.value.byteLength;
    if(used>maxBytes){await rd.cancel();throw Object.assign(new Error("Arquivo excede o limite."),{http:413});}
    body+=decoder.decode(c.value,{stream:true});
  }
  return body+decoder.decode();
}
Deno.serve(async r=>{
  const url=new URL(r.url), mode=url.searchParams.get("modo"), origin=r.headers.get("Origin");
  const headers=new Headers({"Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"});
  const allow=mode==="publico"||mode==="foto"?SITE:ADMIN;
  if(origin===allow){
    headers.set("Access-Control-Allow-Origin",allow);
    headers.set("Access-Control-Allow-Headers","authorization,content-type");
    headers.set("Access-Control-Allow-Methods","GET,POST,OPTIONS");
  }
  function reply(code:number, body:unknown){
    headers.set("Content-Type","application/json; charset=utf-8");
    return new Response(JSON.stringify(body),{status:code,headers});
  }
  if(origin!==null&&origin!==allow)return reply(403,{erro:"Origem não autorizada."});
  if(r.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(!srv || !pub || Deno.env.get("SUPABASE_URL")!==SIDE)return reply(503,{erro:"Catálogo não configurado."});
  try{
    if(r.method==="GET"&&mode==="publico"){
      const list=await req(SIDE,"/rest/v1/rpc/amei_catalogo_listar",srv,srv,{method:"POST",body:"{}"});
      if(list===null)return reply(404,{erro:"Primeira atualização pendente."});
      headers.set("Cache-Control","public, max-age=30");
      return reply(200,list);
    }
    if(r.method==="GET"&&mode==="foto"){
      const hash=url.searchParams.get("id")||"";
      if(!/^[a-f0-9]{32}$/.test(hash))return reply(404,{erro:"Foto não publicada."});
      const photo=await req(SIDE,"/rest/v1/rpc/amei_catalogo_foto",srv,srv,{method:"POST",body:JSON.stringify({p_hash:hash})});
      if(typeof photo!=="string"||!photo.startsWith("data:image/webp;base64,")||photo.length>320022)return reply(404,{erro:"Foto não publicada."});
      const bytes=Uint8Array.from(atob(photo.slice(23)),c=>c.charCodeAt(0));
      headers.set("Content-Type","image/webp");
      headers.set("Cache-Control","public, max-age=60");
      return new Response(bytes,{headers});
    }
    const bearer=r.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9._-]{60,6000})$/)?.[1];
    if(!bearer)return reply(401,{erro:"Entre com o login de proprietário."});
    if(origin!==ADMIN)return reply(403,{erro:"Abra pelo painel do Gráfica Livre."});
    const [role,workspace,setup] = await Promise.all([
      req(SOURCE,"/rest/v1/rpc/current_workspace_role",pub,bearer),
      req(SOURCE,"/rest/v1/rpc/current_workspace_owner_id",pub,bearer),
      req(SIDE,"/rest/v1/amei_catalogo_site?singleton=eq.true&select=workspace_id",srv,srv),
    ]);
    if(role!=="owner"||typeof workspace!=="string"||workspace!==setup[0]?.workspace_id)return reply(403,{erro:"Ação restrita ao proprietário da Gráfica Amei."});
    if(mode==="visibilidade"){
      const filter = "/rest/v1/amei_vitrine_selecao?workspace_id=eq."+workspace;
      if(r.method==="GET"){
        const visiveis = await req(SIDE,filter+"&select=item_id&order=item_id.asc",srv,srv,{headers:{Range:"0-999"}});
        if(!Array.isArray(visiveis)||visiveis.length>=1000)return reply(409,{erro:"Não foi possível carregar toda a seleção."});
        return reply(200,{visiveis:visiveis.map(row=>row.item_id)});
      }
      if(r.method!=="POST")return reply(405,{erro:"Operação inválida."});
      const id=url.searchParams.get("item")||"";
      if(!uuid.test(id))return reply(400,{erro:"Item inválido."});
      if(!r.body)return reply(400,{erro:"Seleção inválida."});
      const body=await limitBody(r,128);
      let visivel:unknown;
      try { visivel=JSON.parse(body)?.visivel; } catch { return reply(400,{erro:"Seleção inválida."}); }
      if(typeof visivel!=="boolean")return reply(400,{erro:"Seleção inválida."});
      const q=new URLSearchParams({select:"id",id:"eq."+id,user_id:"eq."+workspace,categoria:"in.(produto,servico)"});
      const fonte=await req(SOURCE,"/rest/v1/itens?"+q,pub,bearer);
      if(!Array.isArray(fonte)||fonte.length!==1)return reply(404,{erro:"Item não encontrado no catálogo da gráfica."});
      if(!visivel){
        await req(SIDE,filter+"&item_id=eq."+id,srv,srv,{method:"DELETE",headers:{Prefer:"return=minimal"}});
      }else{
        await req(SIDE,"/rest/v1/amei_vitrine_selecao",srv,srv,{
          method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=minimal"},
          body:JSON.stringify({workspace_id:workspace,item_id:id})
        });
      }
      return reply(200,{item:id,visivel});
    }
    if(mode==="sync"&&r.method==="POST"){
      const q = new URLSearchParams({select:"id,nome,categoria,segmento,preco_unitario,preco_m2",user_id:"eq."+workspace,categoria:"in.(produto,servico)",order:"nome.asc,id.asc"});
      const rows=await req(SOURCE,"/rest/v1/itens?"+q,pub,bearer,{headers:{Range:"0-999"}});
      if(!Array.isArray(rows)||rows.length>=1000)return reply(409,{erro:"O catálogo precisa de paginação antes de atualizar."});
      const itens=rows.filter(x=>uuid.test(x.id)&&typeof x.nome==="string"&&x.nome.trim()&&["produto","servico"].includes(x.categoria)).map(x=>({
        id:x.id,nome:x.nome.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,144),
        categoria:x.categoria,segmento:typeof x.segmento==="string"?x.segmento.slice(0,64):null,
        unit:digits(x.preco_unitario),area:digits(x.preco_m2)
      }));
      await req(SIDE,"/rest/v1/amei_catalogo_site?singleton=eq.true&workspace_id=eq."+workspace,srv,srv,{
        method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({itens,atualizado_em:new Date().toISOString()})
      });
      return reply(200,{quantidade:itens.length});
    }
    const id=url.searchParams.get("item")||"";
    if(mode||!uuid.test(id)||!["GET","POST"].includes(r.method))return reply(400,{erro:"Operação inválida."});
    if((+r.headers.get("Content-Length")!||0)>1700000)return reply(413,{erro:"Limite de fotos excedido."});
    const f=await fetch(LEGACY+"?item="+id,{method:r.method,headers:{Authorization:"Bearer "+bearer,"Content-Type":"application/json"},
      body:r.method==="POST"?await limitBody(r):undefined,redirect:"error",signal:AbortSignal.timeout(20000)});
    const result=await f.json();
    if(f.ok&&r.method==="POST"&&Number.isInteger(result.registro?.revisao)){
      const allowed=await req(SIDE,"/rest/v1/rpc/amei_site_liberar_foto",srv,srv,{method:"POST",body:JSON.stringify({
        p_workspace:workspace,p_item:id,p_revisao:result.registro.revisao
      })});
      if(allowed!==true)return reply(409,{erro:"A foto foi salva; reabra a ficha antes de liberar."});
    }
    return reply(f.status,result);
  }catch(e){
    return reply((e as {http?:number}).http===401?401:(e as {http?:number}).http===413?413:503,{erro:"Catálogo indisponível. O cadastro original não é alterado."});
  }
});
