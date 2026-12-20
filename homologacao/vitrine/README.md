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

## Gestão sem página adicional

Na tela de produtos e serviços, a edição do item inclui **Fotos na loja**. O proprietário usa a sessão que já tem; novos produtos/serviços precisam ser salvos para adquirir um ID reconhecido antes de aceitar fotos. Salvar o cadastro e salvar a vitrine são operações independentes: indisponibilidade do armazenamento não bloqueia o cadastro. A API da vitrine continua usando somente leituras do sistema original para autorizar e projetar os itens; as fotos e a seleção ficam no ambiente separado. Este painel grava a mesma seleção que a vitrine protegida já lê.

A funcionalidade vem desligada: só ativar `VITE_VITRINE_API_URL` em um ambiente especificamente aprovado, com o endereço da função no projeto de homologação separado. Configure `VITRINE_PAINEL_ORIGIN` na função para permitir a origem HTTPS exata desse painel sem retirar o acesso da prévia existente. Não configurar na produção antes de revisão. Não há nova migração no banco do Gráfica Livre.

Antes de ligar a loja pública, definir e habilitar um catálogo separado contendo apenas dados comerciais aprovados. O comprador não deve consultar o banco interno nem precisar do login de gestão. Não vincular DNS ou trocar a loja atual nesta fase.

### Testar as fotos na tela de gestão

Copie `tests/native/vitrine-native-test.{html,tsx}` temporariamente para a raiz da aplicação, em uma cópia local. Inicie Vite na porta 4398 com `VITE_VITRINE_API_URL` igual à função do projeto separado, `VITE_SUPABASE_URL=https://bbbbbbbbbbbbbbbbbbbb.supabase.co` e `VITE_SUPABASE_ANON_KEY=synthetic_testing_only`. Execute `tests/native/browser.cjs` com Playwright e uma imagem PNG de pelo menos 400 px (`PHOTO_FIXTURE`). O teste intercepta as duas APIs; não use credenciais reais. Ele cobre upload, recorte, gravação, leitura em uma segunda sessão, proprietário vs. membro, indisponibilidade e independência do formulário principal.

## Selecionar itens da vitrine pública

Em **Produtos → Vitrine**, o proprietário alterna **Visível/Oculto** por item.
É uma ação independente de **PDV**, **Editar**, **Excluir** e **Exibir capa no site**.
A seleção é salva separadamente, e atualizar o catálogo não desfaz as escolhas.
Os itens que já aparecem não somem quando o controle é instalado: por padrão,
a primeira instalação mantém a seleção dos itens que já estão no catálogo público. Itens novos começam ocultos até o proprietário incluí-los. A vitrine atual
recarrega a lista pública ao abrir a página; consultas em cache podem levar até
30 segundos para atualizar a lista e 60 segundos para deixar de servir uma capa.

Para publicar, após aprovação: conferir o catálogo público atual; aplicar
`publicacao/backend/visibilidade.sql` **apenas** no projeto da vitrine separado,
depois de `catalogo.sql`; publicar a versão revisada de `catalogo-site.ts` nesse
mesmo projeto; finalmente implantar o painel. Não reaplicar a versão anterior
das funções SQL por cima da migração. O botão só deve ser apresentado como ativo
depois de a API confirmar a leitura para o proprietário. Não gravar no banco
do Gráfica Livre nem trocar domínio. Não altere itens reais na verificação
pós-implantação sem aprovação específica.

Teste isolado do fluxo (com PGlite instalado fora das dependências do app):
`node homologacao/vitrine/tests/visibilidade.mjs`.
Para conferir a tela nativa sem dados reais, execute `tests/native/visibilidade-browser.cjs`
com Vite em `127.0.0.1:4398` e as mesmas variáveis sintéticas do teste acima, usando a
URL de `catalogo-site` em `VITE_VITRINE_API_URL`. As chamadas de catálogo e autenticação
são interceptadas pelo teste.
