# Homologação de cupons de afiliadas

Este pacote é apenas para os ambientes de teste. Não publique o Worker na integração de produção e não abra a leitura pública da coleção de afiliadas. O Worker de teste divulga somente código válido e desconto, nunca nome, contato ou percentual de comissão.

## Como aplicar
1. Faça backup do código atual do Worker de pagamento. Confirme em /health que a versão atual é v6.2-teste.
2. Salve uma cópia do código atual como worker-v6.2.mjs nesta pasta, fora do controle de versão. Aplique worker-v6.2.patch com `patch -p0 < worker-v6.2.patch`. Confira `node --check worker-v6.2.mjs` e `node worker.test.mjs`. Não cadastre segredos no repositório.
3. Publique o Worker no ambiente de teste. Somente então publique as páginas de teste. Entre no painel de teste como administrador e configure **Desconto ao cliente (%)** separadamente da **Comissão (%)**. Sem desconto cadastrado, o código ativo identifica a indicação sem dar desconto.
4. Na loja de teste, valide um cupom ativo, um inválido, um inativo e um checkout sem cupom. Confira o valor com frete antes de seguir ao checkout. Use apenas credenciais de comprador e pagamento de teste. Após a aprovação, compare o código, desconto, valor pago e comissão no painel de teste. Não considere a baixa de estoque validada nesta etapa.

O desconto incide apenas nos produtos. A comissão de pedidos novos usa o subtotal dos produtos após o desconto, sem frete, e a taxa congelada na criação da preferência. Essa etapa não revisa a cotação do frete no servidor, estornos nem baixa de estoque. A loja oficial e as regras do Firebase ficam intactas.

Para repetir o teste de navegador com serviços simulados, rode `node loja-teste/validacao-cupons/checkout.test.cjs` da raiz, com Playwright e Chromium instalados.
