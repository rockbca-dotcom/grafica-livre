"""Copy only the four changed assets over the existing, protected Vercel deployment."""
from pathlib import Path
import json, os, re, sys
release = Path(sys.argv[1])
source = Path(sys.argv[2])
project = sys.argv[3]
if not re.fullmatch(r"[a-z]{20}", project) or project == "apmecmuthcxssitoghse":
    raise SystemExit("A função deve ficar em um projeto de homologação separado.")
release.mkdir(parents=True,exist_ok=True)
path=Path(__file__).parent
html=(source/"catalogo-grafica-livre.html").read_text()
html=html.replace("img-src 'self';", "img-src 'self' data:;").replace("connect-src https://apmecmuthcxssitoghse.supabase.co;", "connect-src https://apmecmuthcxssitoghse.supabase.co https://"+project+".supabase.co;")
html=html.replace('<button id="refresh"', '<button id="stagePreview" class="alt" type="button">Vitrine compartilhada</button><button id="refresh"')
(release/"catalogo-grafica-livre.html").write_text(html)
js=(source/"catalogo-live.js").read_text()
if "__SUPABASE_PUBLISHABLE_KEY__" in js:
    api_key = os.environ.get("GRAFICA_LIVRE_PUBLISHABLE_KEY", "")
    if not re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]+", api_key):
        raise SystemExit("Informe somente a chave publicável do Gráfica Livre.")
    js = js.replace("__SUPABASE_PUBLISHABLE_KEY__", api_key)

js='import { attachPublicacao } from "./publicacao.js";\n'+js
js=js.replace('const normalize =', 'const publish=attachPublicacao({area:byId("catalog"),auth:()=>token,endpoint:'+json.dumps("https://"+project+".supabase.co/functions/v1/vitrine-hml")+"});\nconst normalize =")
js=js.replace('function lock(message, {logout = false} = {}) {','function lock(message, {logout = false} = {}) {\n  publish.close();')
js=js.replace('    byId("results").append(el);','    const edit=document.createElement("button");\n    edit.type="button";edit.className="alt";edit.textContent="Fotos e seleção";\n    edit.setAttribute("aria-label","Fotos e seleção: "+r.nome);edit.onclick=()=>publish.open(r);\n    el.append(edit);byId("results").append(el);')
js+='\nbyId("stagePreview").addEventListener("click",()=>void publish.preview());\n'
(release/"catalogo-live.js").write_text(js)
(release/"catalogo-live.css").write_text((source/"catalogo-live.css").read_text()+'\n'+(path/"publicacao.css").read_text())
(release/"publicacao.js").write_text((path/"publicacao.js").read_text())
