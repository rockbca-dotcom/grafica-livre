// Connected to the already-authenticated admin catalog. No new credentials are stored by this module.
export function attachPublicacao({area, auth, endpoint}) {
  const master = document.createElement("section");
  master.className = "sheet";
  master.hidden = true;
  master.setAttribute("aria-label","Vitrine compartilhada");
  area.insertAdjacentElement("afterend",master);
  let record = null, item = null, requestVersion = 0, pending = false;

  const node=(tag,label,cls) => {
    const el=document.createElement(tag);
    if(label)el.textContent=label;
    if(cls)el.className=cls;
    return el;
  };
  const button=(label,click,cls)=>{
    const b=node("button",label,cls);b.type="button";b.onclick=click;return b;
  };
  function close(){master.dispatchEvent(new Event("vitrine-close"));requestVersion++;item=null;record=null;pending=false;master.hidden=true;master.replaceChildren();}
  async function ask(params, body) {
    if(!endpoint)throw Error("O armazenamento separado ainda não foi ativado.");
    const token=auth();if(!token)throw Error("Entre novamente com sua conta do Gráfica Livre.");
    const fetched=await fetch(endpoint+"?"+new URLSearchParams(params),{
      method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,...(body?{"Content-Type":"application/json"}:{})},
      body:body?JSON.stringify(body):undefined,cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(20000),
    });
    const payload=await fetched.json();
    if(!fetched.ok)throw Error(payload.erro||"Não foi possível consultar a homologação.");
    return payload;
  }
  async function open(row) {
    close();const here=requestVersion;item=row;master.hidden=false;
    master.append(node("h2",row.nome),node("p","Lendo o rascunho compartilhado…"));
    master.scrollIntoView({block:"start"});
    try {
      const data=await ask({item:row.id});
      if(here!==requestVersion)return;
      record=data.registro??{selecionado:false,fotos:[],revisao:0};
      paint();
    } catch(e){if(here===requestVersion)master.replaceChildren(node("h2",row.nome),node("p",e.message),button("Fechar",close,"alt"));}
  }
  function paint(message="") {
    master.replaceChildren(node("h2",item.nome),node("p","Fotos e seleção compartilhadas apenas na homologação. O site público não será alterado."));
    const live=node("p",message);live.setAttribute("role","status");master.append(live);
    const select=node("label","Mostrar na vitrine de homologação","vitrine-choice");
    const checkbox=node("input");checkbox.type="checkbox";checkbox.checked=record.selecionado;
    checkbox.onchange=()=>{record.selecionado=checkbox.checked;live.textContent="Alterações não salvas.";};
    select.prepend(checkbox);master.append(select);
    const grid=node("ul",null,"grid");
    for(const [index,photo] of record.fotos.entries()){
      const li=node("li"),img=new Image();img.alt=photo.alt;img.src=photo.imagem;img.width=1600;img.height=1600;img.className="vitrine-photo";
      li.append(img,node("span",index?"Foto adicional":"Capa"));
      if(index)li.append(button("Usar como capa",()=>{
        record.fotos=[photo,...record.fotos.filter((_,i)=>i!==index)];paint("Selecione Salvar para aplicar a capa.");
      },"alt"));
      li.append(button("Remover foto "+(index+1),()=>{
        record.fotos=record.fotos.filter((_,i)=>i!==index);paint("Selecione Salvar para aplicar a remoção.");
      },"alt"));
      grid.append(li);
    }
    master.append(grid);
    if(record.fotos.length<5){
      const label=node("label","Adicionar foto (JPG, PNG ou WebP de até 8 MB)");
      const input=node("input");input.type="file";input.accept="image/jpeg,image/png,image/webp";
      label.append(input);master.append(label);
      input.onchange=async()=>{
        const f=input.files?.[0];if(!f)return;input.value="";
        const here=requestVersion;input.disabled=true;pending=true;
        const staticButtons=[...master.querySelectorAll("button")];
        staticButtons.forEach(b=>b.disabled=true);
        try{
          if(!["image/jpeg","image/png","image/webp"].includes(f.type)||f.size>8*1024*1024||f.size===0)throw Error("Use JPG, PNG ou WebP de até 8 MB.");
          const img=await createImageBitmap(f);
          if(here!==requestVersion){img.close();return;}
          if(Math.min(img.width,img.height)<400||img.width*img.height>40_000_000){img.close();throw Error("Use uma imagem de pelo menos 400 px por lado, com até 40 megapixels.");}
          const canvas=node("canvas");canvas.width=canvas.height=1600;
          canvas.setAttribute("aria-label","Prévia do recorte quadrado");canvas.className="vitrine-crop";
          const picker=node("input");picker.type="range";picker.value="50";
          const pos=node("label",img.width>=img.height?"Posição horizontal":"Posição vertical");
          pos.append(picker);
          const alt=node("input");alt.type="text";alt.maxLength=120;alt.placeholder=item.nome;
          const description=node("label","Descrição da imagem");description.append(alt);
          const ctx=canvas.getContext("2d");
          const redraw=()=>{
            const size=Math.min(img.width,img.height);
            ctx.fillStyle="#fff";ctx.fillRect(0,0,1600,1600);
            ctx.imageSmoothingQuality="high";ctx.drawImage(img,(img.width-size)*Number(picker.value)/100,(img.height-size)*Number(picker.value)/100,size,size,0,0,1600,1600);
          };
          picker.oninput=redraw;redraw();
          const box=node("div",null,"sheet vitrine-crop-box");
          box.append(canvas,pos,description);
          const done=()=>{
            master.removeEventListener("vitrine-close",dispose);
            img.close();pending=false;box.remove();input.disabled=false;staticButtons.forEach(b=>b.disabled=false);
          };
          const dispose=()=>img.close();
          master.addEventListener("vitrine-close",dispose,{once:true});
          box.append(button("Usar recorte",()=>{
            let photo="";
            for(const quality of [.84,.72,.58,.45,.32,.24]){
              photo=canvas.toDataURL("image/webp",quality);
              if(photo.startsWith("data:image/webp;base64,") && photo.length<320000)break;
            }
            if(!photo.startsWith("data:image/webp;base64,")||photo.length>=320000){live.textContent="A foto ficou acima de 240 KB após o recorte. Escolha outra imagem.";return;}
            record.fotos.push({imagem:photo,alt:alt.value.trim()||item.nome});done();
            paint("Foto incluída no rascunho. Selecione Salvar para compartilhar.");
          }),button("Cancelar foto",done,"alt"));
          master.append(box);
          save.disabled=true;
          const end=box.remove.bind(box);
          box.remove=()=>{end();if(here===requestVersion) save.disabled=false;};
          box.scrollIntoView({block:"nearest"});
        }catch(e){if(here===requestVersion){pending=false;input.disabled=false;staticButtons.forEach(b=>b.disabled=false);live.textContent=e.message;}}
      };
    }
    const save=button("Salvar na homologação",async()=>{
      if(pending)return;
      const here=requestVersion;save.disabled=true;
      try {
        const {registro}=await ask({item:item.id},{revisao:record.revisao,selecionado:record.selecionado,fotos:record.fotos});
        if(here!==requestVersion)return;
        record={...record,...registro};
        paint("Alterações salvas na homologação compartilhada.");
      }catch(e){if(here===requestVersion){live.textContent=e.message;save.disabled=false;}}
    });
    master.append(save,button("Fechar ficha",()=>{close();},"alt"));
  }
  async function preview() {
    close();const here=requestVersion;master.hidden=false;
    master.append(node("h2","Vitrine compartilhada"),node("p","Atualizando dados comerciais direto do Gráfica Livre…"));
    master.scrollIntoView({block:"start"});
    try{
      const {itens}=await ask({modo:"previa"});
      if(here!==requestVersion)return;
      const ul=node("ul",null,"grid");
      const store=button("Abrir no catálogo da loja",async()=>{
        store.disabled=true;status.textContent="Buscando os preços atuais…";
        try{
          const {itens:fresh}=await ask({modo:"previa"});
          if(here!==requestVersion)return;
          if(!fresh.length){status.textContent="Selecione ao menos um item para abrir o catálogo.";return;}
          // No session token, workspace ID, or unpublished data goes to the storefront.
          const rows=fresh.slice(0,12).map(({item,capa})=>({
            id:item.id,nome:item.nome,descricao:item.descricao,categoria:item.categoria,segmento:item.segmento,
            unit:item.preco_unitario,area:item.preco_m2,
            capa:capa?{imagem:capa.imagem,alt:capa.alt}:null
          }));
          const snapshot=JSON.stringify({expires:Date.now()+15*60*1000,rows});
          if(snapshot.length>4_100_000)throw Error("O catálogo está grande demais para este teste. Selecione menos produtos e tente novamente.");
          sessionStorage.setItem("amei.hml.snapshot.v1",snapshot);
          for(const k of ["cart","favorites","notes"])sessionStorage.removeItem("amei.hml."+k);
          location.assign("/produtos?homologacao=1");
        }catch(e){if(here===requestVersion)status.textContent=e.name==="QuotaExceededError"?"O navegador não conseguiu guardar a prévia. Selecione menos produtos.":e.message;}
        finally{if(here===requestVersion)store.disabled=false;}
      });
      const status=node("p");status.setAttribute("role","status");
      for(const x of itens){
        const li=node("li");
        if(x.capa){
          const img=new Image();img.src=x.capa.imagem;img.alt=x.capa.alt;img.className="vitrine-photo";li.append(img);
        }
        const p=x.item;
        const rate=Number(p.preco_unitario)>0?[Number(p.preco_unitario)," / un."]:Number(p.preco_m2)>0?[Number(p.preco_m2)," / m²"]:null;
        li.append(node("h3",p.nome),node("p",rate?new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(rate[0]/100)+rate[1]:"Sob consulta"));
        ul.append(li);
      }
      master.replaceChildren(node("h2","Vitrine compartilhada"),node("p",itens.length?itens.length+" itens selecionados, preços lidos agora.":"Nenhum item selecionado ainda."),ul,...(itens.length?[store,status]:[]),button("Voltar",close,"alt"));
    }catch(e){if(here===requestVersion)master.replaceChildren(node("h2","Vitrine compartilhada"),node("p",e.message),button("Voltar",close,"alt"));}
  }
  return {open,preview,close};
}
