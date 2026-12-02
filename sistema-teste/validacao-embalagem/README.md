# Homologação isolada da baixa na embalagem

Branch de teste. A aba Embalagens tem um quadro separado para consultar um pedido de teste aprovado, preparar saldo fictício e confirmar a embalagem. A compra original é consultada, mas nunca modificada. Não grava no catálogo `produtos`, em comissões, frete ou materiais de embalagem.

- `npm test`: simulação, incluindo saldo insuficiente e estorno.
- `npm run test:firestore`: emulador oficial, usando projeto `demo-ita-embalagem`; Node 22+ e Java 21+.
- O teste do emulador cobre o acesso do administrador verificado, bloqueio do público e de outras contas, duas confirmações simultâneas, os botões do painel e o pedido original intacto.
- Com 5 peças fictícias e 2 no pedido, o saldo fica 5 depois do pagamento, 3 na primeira confirmação e 3 após repetir.

## Antes de publicar a tela

1. Confira e faça backup das regras ativas do Firestore. Não envie senhas ou chaves.
2. Revise se há permissões genéricas sobrepostas às três coleções novas. Preserve as regras que atendem às coleções e clientes atuais.
3. Incorpore apenas o fragmento `regras-baixa-isolada.fragment` dentro de `match /databases/{database}/documents`. O arquivo `firestore.rules` desta pasta é exclusivamente para o emulador e nunca deve ser publicado no projeto real.
4. Confirme que a conta administradora do sistema tem o e-mail verificado antes do teste conectado.
5. Só após isso publique a página de teste. Na primeira passagem, use o pedido de teste pago de R$ 111,16 já existente, sem refazer o checkout. Confira o saldo inicial mostrado, confirme uma vez e confira se repetir mantém o mesmo saldo. Não movimente estoque pelo controle manual: ele usa o catálogo compartilhado.

Nenhuma regra ativa foi modificada durante a preparação desta branch.
