# Fotos da vitrine · Gráfica Livre

O botão **Fotos da vitrine** está na lista Produtos. No piloto, a equipe pode selecionar um item, enviar até cinco fotos JPG/PNG/WebP (8 MB por original), ajustar o recorte quadrado, escolher a capa e mostrar ou ocultar o item na loja. A exportação do recorte é WebP 1600 × 1600; não se preservam metadados do arquivo de origem.

## Isolamento

O botão só é habilitado com `VITE_VITRINE_PILOTO=1` e sem conexão Supabase. O ponto de entrada piloto também se recusa a iniciar se detectar conexão configurada. O build normal de produção permanece sem a funcionalidade. A rota piloto armazena metadados e fotos no IndexedDB do navegador; apenas a vitrine da mesma origem lê a amostra para mostrar o resultado. Não é armazenamento compartilhado, não acessa credenciais ou custos, não toca no Supabase e não é o catálogo público.

## Rodar a prévia

1. Instalar com `npm ci`, sem configurar variáveis Supabase.
2. Executar `VITE_VITRINE_PILOTO=1 npx vite --config vite.vitrine.config.ts` e abrir `/painel-vitrine.html`.
3. Para gerar arquivo estático: `VITE_VITRINE_PILOTO=1 npx vite build --config vite.vitrine.config.ts`. O diretório de saída é `dist-vitrine/`.
4. A demonstração hospedada monta o painel e a loja no mesmo domínio protegido; construir esse painel isoladamente não inclui a loja.

Antes da operação compartilhada, substituir o armazenamento local por serviço autorizado em ambiente separado, validar gestão por espaço de trabalho, privacidade e exclusão de mídias, e manter na vitrine somente os campos autorizados. Não usar a credencial de serviço do banco atual no navegador. As aprovações e fotos do piloto não são migradas automaticamente.
