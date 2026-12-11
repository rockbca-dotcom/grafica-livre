export const COLUNAS = "id,nome,categoria,segmento,descricao,preco_unitario,preco_m2";
const MAX_BODY = 1_700_000;
const MAX_PHOTO = 240_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIME = "data:image/webp;base64,";
type Foto = { imagem: string; alt: string };
type Registro = { item_id: string; fotos: Foto[]; selecionado: boolean; revisao: number; atualizado_em: string };
type Item = { id: string; [key: string]: unknown };
export type Dependencias = {
  origin: string;
  extraOrigins?: readonly string[];
  authorize: (token: string) => Promise<string | null>;
  items: (token: string, ids: string[]) => Promise<Item[]>;
  get: (workspace: string, item?: string, onlySelected?: boolean) => Promise<Registro[]>;
  save: (workspace: string, item: string, revisao: number, selecionado: boolean, fotos: Foto[]) => Promise<Record<string, unknown>>;
};

function errorMessage(status: number, msg: string): never {
  throw Object.assign(new Error(msg), { status });
}
async function jsonLimit(req: Request) {
  const len = Number(req.headers.get("Content-Length") ?? "0");
  if (len > MAX_BODY) errorMessage(413,"Lote de fotos acima do limite.");
  if (!req.body) errorMessage(400,"Envie os dados do item.");
  const reader = req.body.getReader(), decoder = new TextDecoder();
  let n=0, raw="";
  try {
    while (true) {
      const chunk=await reader.read();
      if (chunk.done) break;
      n+=chunk.value.byteLength;
      if(n>MAX_BODY) { await reader.cancel(); errorMessage(413,"Lote de fotos acima do limite."); }
      raw+=decoder.decode(chunk.value,{stream:true});
    }
    raw+=decoder.decode();
    try { return JSON.parse(raw); } catch { errorMessage(400,"Dados inválidos."); }
  } finally { reader.releaseLock(); }
}
function dimensions(b: Uint8Array) {
  const ascii=(i:number,n:number)=>String.fromCharCode(...b.slice(i,i+n));
  const u16=(o:number)=>b[o]+256*b[o+1];
  const u24=(o:number)=>u16(o)+65536*b[o+2];
  const u32=(o:number)=>u24(o)+16777216*b[o+3];
  if(b.length<30||ascii(0,4)!=="RIFF"||ascii(8,4)!=="WEBP"||u32(4)+8!==b.length)return null;
  const chunk=ascii(12,4);
  const chunkLength=u32(16);
  if(chunkLength<=0||20+chunkLength>b.length)return null;
  if(chunk==="VP8X" && chunkLength===10 && !(b[20]&2))return [u24(24)+1,u24(27)+1];
  if(chunk==="VP8 " && chunkLength>=10 && b[23]===157 && b[24]===1 && b[25]===42)return [u16(26)&16383,u16(28)&16383];
  if(chunk==="VP8L" && chunkLength>=5 && b[20]===47)return [1+b[21]+((b[22]&63)<<8),1+(b[22]>>6)+(b[23]<<2)+((b[24]&15)<<10)];
  return null;
}
function fotoValida(p: unknown): Foto {
  if(!p||typeof p!=="object") errorMessage(400,"Foto inválida.");
  const f=p as Partial<Foto>;
  if(typeof f.alt!=="string"||f.alt.length>120||typeof f.imagem!=="string"||!f.imagem.startsWith(MIME)) errorMessage(400,"Envie somente fotos WebP recortadas.");
  const content=f.imagem.slice(MIME.length);
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(content)||content.length>Math.ceil(MAX_PHOTO/3)*4) errorMessage(413,"Foto acima do limite depois do recorte.");
  let decoded:string;
  try { decoded=atob(content); } catch { errorMessage(400,"Foto inválida."); }
  if(decoded.length>MAX_PHOTO) errorMessage(413,"Foto acima do limite depois do recorte.");
  const size=dimensions(Uint8Array.from(decoded,c=>c.charCodeAt(0)));
  if(!size||size[0]!==1600||size[1]!==1600) errorMessage(400,"A foto recortada deve ter 1600 × 1600 px.");
  return {imagem:f.imagem,alt:f.alt.trim()};
}

export function createHandler(deps: Dependencias) {
  return async (req: Request): Promise<Response> => {
    const origin=req.headers.get("Origin");
    const headers=new Headers({
      "Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store",
      "Referrer-Policy":"no-referrer","Vary":"Origin",
    });
    const allowed = origin !== null && (origin === deps.origin || deps.extraOrigins?.includes(origin) === true);
    if (allowed) {
      headers.set("Access-Control-Allow-Origin",origin);
      headers.set("Access-Control-Allow-Headers","authorization,content-type");
      headers.set("Access-Control-Allow-Methods","GET,POST,OPTIONS");
    }
    const send=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
    if(origin && !allowed) return send(403,{erro:"Origem não autorizada."});
    if(req.method==="OPTIONS") return new Response(null,{status:204,headers});
    if(req.method!=="GET"&&req.method!=="POST") return send(405,{erro:"Método não permitido."});
    const bearer=req.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9._-]{60,6000})$/)?.[1];
    if(!bearer) return send(401,{erro:"Entre com a conta de gestão do Gráfica Livre."});
    try {
      const workspace=await deps.authorize(bearer);
      if(!workspace || !UUID.test(workspace)) return send(403,{erro:"A operação exige a conta de proprietário do Gráfica Livre."});
      const url=new URL(req.url);
      const id=url.searchParams.get("item");
      if(id && !UUID.test(id)) return send(400,{erro:"Item inválido."});
      if(req.method==="GET" && url.searchParams.get("modo")==="previa") {
        const saved=await deps.get(workspace,undefined,true);
        const real = saved.length ? await deps.items(bearer,saved.map(r=>r.item_id)) : [];
        const match=new Map(real.map(i=>[i.id,i]));
        return send(200,{itens:saved.flatMap(r=>match.has(r.item_id)?[{item:match.get(r.item_id),capa:r.fotos[0]??null,fotos:r.fotos.length}]:[])});
      }
      if(!id) return send(400,{erro:"Escolha um item do sistema."});
      const real=await deps.items(bearer,[id]);
      if(!real.some(x=>x.id===id)) return send(404,{erro:"Este item não está disponível no seu catálogo."});
      if(req.method==="GET") return send(200,{registro:(await deps.get(workspace,id))[0]??null});
      const body=await jsonLimit(req);
      if(!body||typeof body.selecionado!=="boolean"||!Number.isInteger(body.revisao)||body.revisao<0||body.revisao>=2147483647||
         !Array.isArray(body.fotos)||body.fotos.length>5) return send(400,{erro:"A revisão, seleção ou lista de fotos está inválida."});
      const result=await deps.save(workspace,id,body.revisao,body.selecionado,body.fotos.map(fotoValida));
      if(result.erro==="conflito") return send(409,{erro:"Outra pessoa alterou este item. Reabra a ficha para ver a versão mais recente."});
      if(result.erro==="limite") return send(409,{erro:"A homologação comporta 12 itens configurados."});
      return send(200,{registro:result});
    } catch(e) {
      const err=e as {status?:number;message?:string};
      return err.status?send(err.status,{erro:err.message}):send(503,{erro:"Não consegui consultar ou salvar na homologação. Tente novamente."});
    }
  };
}
