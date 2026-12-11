import { COLUNAS, createHandler } from "./core.ts";
const env=(key:string) => Deno.env.get(key) ?? "";
const prod=env("GRAFICA_LIVRE_URL");
const publicKey=env("GRAFICA_LIVRE_PUBLISHABLE_KEY");
const side=env("SUPABASE_URL");
const service=env("SUPABASE_SERVICE_ROLE_KEY");
const origin=env("VITRINE_PILOT_ORIGIN") || "https://grafica-amei-vitrine-previa.vercel.app";
// Never accept hostnames or secrets from an HTTP request.
const integratedOrigin=env("VITRINE_PAINEL_ORIGIN");
const extraOrigins = /^https:\/\/[a-z0-9.-]+$/i.test(integratedOrigin) ? [integratedOrigin] : [];
const habilitado = !!(prod && publicKey && side && service) && side==="https://tgxknduihvgpuuxutgpp.supabase.co" && prod!==side && prod=== "https://apmecmuthcxssitoghse.supabase.co";
async function call(base:string,path:string,key:string,bearer:string,body?:unknown) {
  const headers:Record<string,string>={apikey:key,Authorization:`Bearer ${bearer}`,Accept:"application/json"};
  if(body)headers["Content-Type"]="application/json";
  const r=await fetch(base+path,{headers,method:body?"POST":"GET",body:body?JSON.stringify(body):undefined,redirect:"error",signal:AbortSignal.timeout(8500)});
  if(!r.ok) {
    if(r.status===401||r.status===403)throw Object.assign(new Error("Sessão sem acesso."),{status:r.status});
    throw new Error("Serviço sem resposta.");
  }
  return r.json();
}
const production=(path:string,t:string)=>call(prod,path,publicKey,t);
const homologation=(path:string,payload?:unknown)=>call(side,path,service,service,payload);
Deno.serve(createHandler({
  origin, extraOrigins,
  authorize: async token=>{
    if(!habilitado)throw new Error("Homologação não configurada ou ambiente de origem inválido.");
    const [role,workspace]=await Promise.all([
      production("/rest/v1/rpc/current_workspace_role",token),
      production("/rest/v1/rpc/current_workspace_owner_id",token),
    ]);
    return role==="owner"&&typeof workspace==="string"?workspace:null;
  },
  items: (token,ids)=>production("/rest/v1/itens?"+new URLSearchParams({select:COLUNAS,id:"in.("+ids.join(",")+")"}),token),
  get: (workspace,id,onlySelected)=>{
    const q=new URLSearchParams({workspace_id:"eq."+workspace,select:"item_id,selecionado,fotos,revisao,atualizado_em",limit:"12",order:"atualizado_em.desc"});
    if(id)q.set("item_id","eq."+id);
    if(onlySelected)q.set("selecionado","eq.true");
    return homologation("/rest/v1/vitrine_hml?"+q);
  },
  save:(workspace,id,revisao,selecionado,fotos)=>homologation("/rest/v1/rpc/vitrine_hml_salvar",{
    p_workspace:workspace,p_item:id,p_revisao:revisao,p_selecionado:selecionado,p_fotos:fotos,
  }),
}));
