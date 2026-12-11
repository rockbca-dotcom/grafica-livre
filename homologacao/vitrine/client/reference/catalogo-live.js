const URL_BASE = "https://apmecmuthcxssitoghse.supabase.co";
const PUBLISHABLE_KEY = "__SUPABASE_PUBLISHABLE_KEY__";
const ONLY = "id,nome,descricao,categoria,segmento,preco_unitario,preco_m2";
const PAGE_SIZE = 24;
const CHUNK = 200;
const byId = (id) => document.getElementById(id);
const status = byId("notice");
const form = byId("access");
let rows = [], token = "", expiresTimer = 0, page = 0, generation = 0;
const fmt = new Intl.NumberFormat("pt-BR", {style:"currency", currency:"BRL"});
const normalize = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const msg = (value = "") => { status.textContent = value; };

class QueryError extends Error {
  constructor(code) { super("Falha de consulta"); this.code = code; }
}
async function request(path, {method = "GET", auth = "", data} = {}) {
  const h = {apikey: PUBLISHABLE_KEY, Accept:"application/json"};
  if (auth) h.Authorization = "Bearer " + auth;
  if (data) h["Content-Type"] = "application/json";
  const response = await fetch(URL_BASE + path, {
    method, headers:h, ...(data ? {body:JSON.stringify(data)} : {}),
    cache:"no-store", credentials:"omit", redirect:"error", referrerPolicy:"no-referrer",
    signal:AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new QueryError(response.status);
  if (response.status === 204) return null;
  return response.json();
}
async function revoke(old) {
  if (old) await request("/auth/v1/logout?scope=local",{method:"POST",auth:old}).catch(() => {});
}
function lock(message, {logout = false} = {}) {
  const old = token;
  token = ""; generation++; clearTimeout(expiresTimer);
  rows = []; page = 0; byId("query").value = ""; byId("type").value = "";
  byId("results").replaceChildren(); byId("source").textContent = "";
  byId("catalog").hidden = true; byId("login").hidden = false;
  msg(message);
  if (logout) void revoke(old);
}
async function checkOwner(bearer) {
  const role = await request("/rest/v1/rpc/current_workspace_role", {auth:bearer});
  if (role !== "owner") throw new QueryError(403);
}
function rowMessage(e) {
  if (e instanceof QueryError && e.code === 403) return "A consulta exige uma conta de proprietário ativa no Gráfica Livre.";
  if (e instanceof QueryError && e.code === 401) return "A sessão expirou ou não tem acesso. Entre novamente.";
  return "Não consegui consultar o catálogo agora. Tente novamente em instantes.";
}
async function readCatalog(bearer) {
  await checkOwner(bearer);
  const all = [];
  for (let offset = 0; offset < 10_000; offset += CHUNK) {
    const qs = new URLSearchParams({select:ONLY, order:"nome.asc,id.asc", offset:String(offset), limit:String(CHUNK)});
    const out = await request("/rest/v1/itens?" + qs,{auth:bearer});
    if (!Array.isArray(out)) throw new Error("Resposta de catálogo inválida");
    all.push(...out);
    if (out.length < CHUNK) return all;
  }
  throw new Error("Volume maior que o limite da homologação");
}
function addText(p,tag,txt,cls="") {
  const node=document.createElement(tag);
  node.textContent=txt;
  if(cls) node.className=cls;
  p.append(node);
}
function draw() {
  const q = normalize(byId("query").value.trim());
  const type = byId("type").value;
  const visible = rows.filter(x => (!type || x.categoria === type) && normalize(x.nome+" "+(x.descricao??"")).includes(q));
  const count = Math.ceil(visible.length/PAGE_SIZE);
  page = Math.min(Math.max(page,0),Math.max(0,count-1));
  byId("total").textContent = !visible.length ? "Nenhum item encontrado com esses filtros." : `${visible.length} de ${rows.length} itens`;
  byId("results").replaceChildren();
  for (const r of visible.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE)) {
    const el=document.createElement("li");
    addText(el,"span",(r.categoria==="servico" ? "Serviço" : "Produto")+(r.segmento ? " · "+r.segmento : ""),"kind");
    addText(el,"h3",r.nome);
    if(r.descricao) addText(el,"p",r.descricao,"desc");
    const prices=[];
    if(Number(r.preco_unitario)>0) prices.push(fmt.format(Number(r.preco_unitario)/100)+" / un.");
    if(Number(r.preco_m2)>0) prices.push(fmt.format(Number(r.preco_m2)/100)+" / m²");
    addText(el,"p",prices.length ? prices.join(" · ") : "Sob consulta","price");
    byId("results").append(el);
  }
  byId("pages").hidden=count<=1;
  byId("previous").disabled=page===0;
  byId("next").disabled=page>=count-1;
  byId("page").textContent=`Página ${page+1} de ${count}`;
}
async function refresh() {
  const stamp = generation;
  byId("refresh").disabled = true;
  msg("Consultando produtos e serviços…");
  try {
    const next = await readCatalog(token);
    if (stamp !== generation) return;
    rows=next; page=0;
    const services=rows.filter(x=>x.categoria==="servico").length;
    byId("source").textContent=`Origem: Gráfica Livre · ${rows.length-services} produtos · ${services} serviços. Atualizado em ${new Date().toLocaleTimeString("pt-BR")}.`;
    byId("login").hidden = true;byId("catalog").hidden = false;
    msg();draw();
  } catch(e) {
    if(stamp===generation) lock(rowMessage(e),{logout:true});
  } finally { byId("refresh").disabled=false; }
}
form.addEventListener("submit",async e=>{
  e.preventDefault();
  const {value:email}=form.elements.namedItem("email");
  const password=form.elements.namedItem("password");
  const given=password.value;
  password.value="";
  byId("enter").disabled=true;
  msg("Validando acesso…");
  try {
    const result=await request("/auth/v1/token?grant_type=password",{method:"POST",data:{email:email.trim(),password:given}});
    if(!result?.access_token) throw new QueryError(401);
    token=result.access_token;
    const seconds=Number(result.expires_in);
    clearTimeout(expiresTimer);
    expiresTimer=setTimeout(()=>lock("A sessão terminou. Entre novamente."), Number.isFinite(seconds) ? Math.max(0,Math.min(seconds-10,3600))*1000 : 900_000);
    await refresh();
  } catch(e) {
    lock(e instanceof QueryError && (e.code===400||e.code===401) ? "Não consegui entrar. Confira o e-mail e a senha do Gráfica Livre." : "O login não respondeu. Tente novamente em instantes.");
  } finally {byId("enter").disabled=false;}
});
byId("refresh").addEventListener("click",()=>void refresh());
byId("leave").addEventListener("click",()=>{form.reset();lock("Você saiu da consulta.",{logout:true});});
for(const [id,event] of [["query","input"],["type","change"]]) byId(id).addEventListener(event,()=>{page=0;draw()});
byId("previous").addEventListener("click",()=>{page--;draw();});
byId("next").addEventListener("click",()=>{page++;draw();});
