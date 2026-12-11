import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHandler} from '../supabase/functions/vitrine-hml/core.ts';
const ORIGIN='https://grafica-amei-vitrine-previa.vercel.app';
const PAINEL='https://grafica-livre-interno.example.test';
const workspace='323eb654-cc25-4c80-b31c-d49d54c1f232';
const id='50b9437a-d685-4ee3-9ac1-cc5866128901';
const foreign='8a34bd26-f9ba-4472-9e10-7d148ace609a';
let state=null, role='owner', livePrice=4200, count=0, currentWorkspace=workspace;
const deps={
 origin:ORIGIN,extraOrigins:[PAINEL],
 authorize:async ()=>role==='owner'?currentWorkspace:null,
 items:async (_,ids)=>ids.includes(id)?[{id,nome:'Caneca teste',preco_unitario:livePrice}]:[],
 get:async (w,item,active)=>w===workspace&&state&&(!item||item===id)&&(!active||state.selecionado)?[state]:[],
 save:async (w, item, revision, selecionado, fotos)=>{
  assert.equal(w,workspace);assert.equal(item,id);
  if(revision!==(state?.revisao??0))return {erro:'conflito'};
  count++;
  state={item_id:id,revisao:revision+1,atualizado_em:'2026-12-11',selecionado,fotos};
  return state;
 }
};
const handler=createHandler(deps);
const b64=(file)=>'data:image/webp;base64,'+fs.readFileSync(file).toString('base64');
const photo={imagem:b64('/tmp/amei-square.webp'),alt:'Capa'};
const invoke=async(query='',body,auth=true,origin=ORIGIN)=>{
 const r=await handler(new Request('https://isolado.example.test/vitrine-hml?'+query,{
   method:body===undefined?'GET':'POST',headers:{Origin:origin,...(auth?{Authorization:'Bearer '+ 'a'.repeat(100)}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body),
 }));
 return [r.status,await r.json(),r.headers];
};
assert.equal((await invoke('modo=previa',undefined,false))[0],401);
const painel=await invoke('modo=previa',undefined,true,PAINEL);
assert.equal(painel[0],200);
assert.equal(painel[2].get('Access-Control-Allow-Origin'),PAINEL);
assert.equal((await invoke('modo=previa',undefined,false,PAINEL))[0],401);
assert.equal((await invoke('modo=previa',undefined,true,'https://externo.example.test'))[0],403);
role='member';assert.equal((await invoke('modo=previa'))[0],403);role='owner';
assert.equal((await invoke('item='+foreign))[0],404);
const param='item='+id;
assert.equal((await invoke(param))[1].registro,null);
assert.equal((await invoke(param,{revisao:0,selecionado:true,fotos:[{imagem:b64('/tmp/amei-wrong.webp'),alt:'Errada'}]}))[0],400);
assert.equal((await invoke(param,{revisao:0,selecionado:true,fotos:[photo,photo,photo,photo,photo,photo]}))[0],400);
assert.equal((await invoke(param,{revisao:0,selecionado:true,fotos:[photo]}))[0],200);
assert.equal((await invoke(param,{revisao:0,selecionado:true,fotos:[]}))[0],409);
assert.equal(count,1);
assert.equal((await invoke('modo=previa'))[1].itens[0].item.preco_unitario,4200);
livePrice=4900;assert.equal((await invoke('modo=previa'))[1].itens[0].item.preco_unitario,4900);
currentWorkspace='3c5333e2-a2e7-4aca-9b12-b1346729ee8d';assert.deepEqual((await invoke('modo=previa'))[1].itens,[]);currentWorkspace=workspace;
assert.equal((await invoke(param,{revisao:1,selecionado:false,fotos:[photo]}))[0],200);
assert.deepEqual((await invoke('modo=previa'))[1].itens,[]);
assert.equal((await invoke(param))[1].registro.fotos.length,1);
assert.equal((await invoke(param))[2].get('cache-control'),'private, no-store');
console.log('16 verificações: autenticação, escopo, foto quadrada, concorrência, isolamento, seleção e leitura de preço atual.');
