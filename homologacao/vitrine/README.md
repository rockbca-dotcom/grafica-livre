# Vitrine compartilhada da Gráfica Amei · homologação

Este módulo publica a seleção comercial **somente dentro da prévia privada**. O Supabase do Gráfica Livre é consultado por GET com o JWT do próprio proprietário e a chave publicável existente. As fotos, a seleção, os rascunhos e a revisão ficam em outro projeto. Não aplique a migração no banco administrativo.

O projeto separado guarda até 12 itens configurados, cada um com até 5 fotos WebP de 1600 × 1600 px e 240 KB por foto após o recorte. As fotos ficam junto ao rascunho, numa única transação. Nenhum arquivo é aberto publicamente; a função exige a sessão do proprietário para ler ou alterar. Os preços continuam no Gráfica Livre e são consultados novamente ao abrir a lista aprovada em homologação. O serviço não realiza gravações no sistema administrativo.

Dependências da implantação: Supabase de homologação ativo, a função com as variáveis de origem Gráfica Livre (URL e chave publicável), segredo próprio do Supabase de homologação disponível apenas no ambiente de servidor, e o projeto protegido da Vercel. A função verifica independentemente a organização, o perfil autorizado e se o item ainda pertence ao catálogo autenticado. Configuração das páginas: usar o script `client/prepare.py` para gerar os arquivos da Vercel com a URL da função de homologação.

Não publica na loja oficial, não configura DNS e não é sincronização agendada sem operador. Para a etapa futura de publicação pública, criar uma projeção aprovada independente e decidir o mecanismo de atualização em segundo plano antes da ativação.

## Retomar a homologação

1. Selecionar um projeto Supabase separado com capacidade e autorização. Nada neste diretório pertence à implantação do banco atual.
2. Aplicar a migração exclusivamente no projeto separado; configurar `GRAFICA_LIVRE_URL`, `GRAFICA_LIVRE_PUBLISHABLE_KEY` e, se necessário, `VITRINE_PILOT_ORIGIN` nos segredos da função de homologação. A chave administrativa nativa pertence apenas a esse ambiente novo e nunca vai no cliente.
3. Implantar a função com verificação pelo próprio código: a origem do token é a do Gráfica Livre, não a do projeto que hospeda a função. O endpoint usa RPCs estáveis da origem para verificar o perfil e o espaço, e lê apenas os campos de catálogo do item selecionado.
4. Gerar o frontend com `GRAFICA_LIVRE_PUBLISHABLE_KEY=… python client/prepare.py <pasta-saida> client/reference <id-homologacao>` e atualizar somente a prévia privada.
5. Para testar localmente: gerar as mídias com `python tests/fixtures.py` (Pillow), rodar `node --experimental-strip-types tests/contract.mjs` e `node tests/sql-local.mjs` (PGlite). `tests/browser.mjs` usa Playwright e serviços interceptados; o frontend de teste deve ser gerado para o host fictício `bbbbbbbbbbbbbbbbbbbb` e servido em localhost:4378. Nenhum teste exige dados reais.


## Abrir os itens no layout da loja

Em **Vitrine compartilhada → Abrir no catálogo da loja**, o painel relê os preços e leva somente os itens selecionados e suas capas para a mesma aba. A cópia temporária não inclui credenciais nem identificador do workspace; ao voltar ao painel, ela é removida. Em um recarregamento após 15 minutos, é necessário abrir novamente pelo painel. O carrinho de teste não se mistura com o catálogo de exemplo. Os botões de WhatsApp da prévia abrem uma tela de simulação local e não enviam mensagens.

Para recompor a implantação, sobreponha `storefront-overlay/client/` e `storefront-overlay/public/` à adaptação Vite da exportação do Firefly. Faça o build com `VITE_VITRINE_PILOTO=1`, acrescente a saída de `client/prepare.py`, e use `storefront-overlay/vercel.json` no projeto já protegido da Vercel. Para testar ponta a ponta localmente, use `CONNECTED_STOREFRONT=1` com `tests/browser.mjs` e sirva tanto os arquivos do painel de teste como os do build Vite na mesma origem. A integração pública, revisão das imagens licenciadas e DNS não fazem parte desta entrega.
