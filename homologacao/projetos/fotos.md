# Fotos da ficha de projeto

O Registro fotográfico aceita até 12 fotos em Antes e 12 em Depois. É possível selecionar várias de uma vez. Os originais enviados à interface são reduzidos para JPEG antes do envio. As fichas já salvas continuam com as fotos existentes. Ao salvar na nuvem, só as novas fotos são enviadas ao bucket privado `projetos-amei-fotos`; a ficha guarda o caminho de cada arquivo, não uma URL pública. O modo local continua com fotos compactadas dentro da ficha.

A visualização, o relatório de execução e o relatório financeiro usam as fotos da ficha. A exportação JSON incorpora as imagens compactadas, sem links ou caminhos do bucket, e o JSON pode ser importado novamente. A exportação ou impressão não prossegue se uma foto não for recuperada.

## Implantação e verificação

- Aplicar a migração aditiva no projeto da aplicação em homologação antes do frontend. Não é uma alteração no banco separado da vitrine. A migração não regrava fichas.
- Testar entrar como proprietário e como colaborador, abrir um registro antigo, testar lotes de 12 e 13 fotos, salvar/reabrir duas fichas, exportar JSON e imprimir com dados fictícios.
- Teste de banco local: `PGLITE_MODULE=/caminho/do/pglite node homologacao/projetos/fotos-banco.mjs`.
- As fotos novas são imutáveis no bucket para evitar que outra ação remova uma imagem de uma ficha ou relatório. Remover uma foto da ficha remove apenas a associação. Os uploads anteriores a uma tentativa de salvar que falhou podem ficar no bucket; repetir o envio reutiliza o arquivo de mesmo conteúdo. Uma eventual limpeza deve verificar referências de fichas ativas, na lixeira e faturadas antes de remover qualquer objeto. Não há remoção automática nesta entrega.
