# Projetos: revisão em homologação

- **Fotos:** 12 em Antes e 12 em Depois. Fotos antigas são mantidas no registro, novos uploads ficam no bucket privado. PDF e JSON continuam incluindo as imagens. Veja [validação de fotos](fotos.md).
- **Orçamentos:** criar uma ficha com um orçamento ou vincular a uma existente. A ficha preserva cliente, valor e itens comerciais em uma cópia. Os custos continuam manuais. Aplicar um orçamento não cria cobrança. Se o orçamento já foi faturado, o vínculo serve apenas como referência. Alterações comerciais no orçamento exigem revisão e nova aplicação antes de faturar pelo projeto.
- **Organização:** rascunhos vão para a Lixeira e podem ser restaurados. Faturados podem ser arquivados e desarquivados. Nenhuma dessas ações exclui arquivos, faturas ou pagamentos.

## Condições para publicar

1. Em instância isolada de homologação, validar login do proprietário e de colaborador. Não usar dados reais para criar fichas ou faturas durante testes.
2. Validar backup no banco certo (Gráfica Livre, não o banco separado da vitrine) e conferir se existem faturas duplicadas por orçamento, sem corrigi-las automaticamente:
   ```sql
   select count(*) as orcamentos_com_duplicidade
   from (select user_id,orcamento_id from public.faturas
     where orcamento_id is not null group by 1,2 having count(*)>1) d;
   ```
3. Aplicar, em ordem, as migrações 20261220000100, 20261220000200 e 20261220000300. Quando confirmadas, publicar a versão do painel. Não desfazer lançamentos ou apagar o bucket para reverter o frontend.
4. Em produção, conferir a abertura de uma ficha já existente sem salvá-la, e o fluxo de orçamento e fotos somente com a autorização apropriada. A implantação deste módulo não altera a vitrine comercial.

Os testes em `homologacao/projetos` usam registros sintéticos. Os testes SQL exigem PGlite separado; o teste de navegador exige Chromium, Playwright e uma instância Vite em 4399 com URL Supabase fictícia `https://bbbbbbbbbbbbbbbbbbbb.supabase.co`.
