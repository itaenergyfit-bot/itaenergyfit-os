# Checkout oficial com reserva de estoque (preparação, não publicado)

Esta pasta não está ligada à loja, ao painel, ao Worker em uso nem ao Firebase
oficial. Os testes usam dados fictícios, Firestore Emulator e respostas
simuladas do Mercado Pago. Nenhuma cobrança foi criada.

## Fluxo implementado em preparação

- O servidor recota produtos e tamanhos, cupom e frete. O valor enviado pelo
  navegador não é considerado. Motoboy precisa de endereço e bairro
  confirmados, compatíveis com a tarifa. O desconto não reduz o frete.
- A preferência só é pedida ao Mercado Pago depois de reservar o saldo. A
  mesma tentativa não abre outra preferência se a primeira resposta for
  perdida; fica em revisão. A preferência recebe uma janela de vigência.
- Para aceitar um pagamento, o servidor consulta o pagamento e o pedido
  comercial, confere ambiente, vendedor, moeda, valor e associação à
  preferência da reserva. O evento e a página de retorno não são prova.
- A embalagem exige autenticação do administrador e nova conferência no
  provedor. Aprovação não baixa a peça; a confirmação produz uma única
  movimentação. Estorno ou contestação impede nova baixa e não repõe
  mercadoria automaticamente.
- O fluxo só libera uma reserva sem pagamento após encerramento definitivo
  comprovado. O adaptador real deixa essa decisão bloqueada por padrão até
  implementar e homologar a prova de encerramento, incluindo Pix pendente.
  Uma rejeição, expiração local ou resposta ambígua não libera estoque.

## Ainda não conectar ao ambiente oficial

1. O adaptador de cotação SEDEX/PAC já consulta o Worker de frete existente com CEP e medidas do catálogo; a chamada isolada ao SEDEX foi validada com um CEP público de demonstração. Não houve pedido, pagamento ou mudança no Worker. Antes de ligar ao checkout, conferir o CEP de origem no Worker, preencher peso e dimensões reais para o catálogo e homologar os pacotes principais. Não adivinhar medidas ausentes.
   Para motoboy, falta ligar o endereço verificado e o tarifário local privado. A opção fica bloqueada sem verificação independente do bairro; um CEP geral ou um endereço digitado não basta. [Consulta de CEP ViaCEP](https://viacep.com.br/).
2. Proteger o início do checkout por sessão do comprador, prova de acesso
   ao pedido e limites de reserva. Mostrar o valor validado antes da
   finalização e evitar que saída para WhatsApp inicie a mesma reserva.
3. O roteador de preparação já valida a identidade do comprador, vincula o pedido à sessão, restringe embalagem por UID autorizado e confere a assinatura do webhook. Está desligado por padrão. Ainda falta conectar o verificador real de tokens e revogação do Firebase, aprovar e configurar os operadores, ligar um controle de tráfego real, validar o Firebase Auth em homologação e integrar o cliente. O Worker atual não contém o adaptador transacional da API. Vincular a credencial do vendedor oficial só no servidor. Antes de trocar o checkout, preparar a retirada coordenada da criação pública legada de pedidos. Nenhum navegador deve gravar provas ou estados auxiliares.
4. Validar fechamento da preferência e dos pagamentos na prática, inclusive
   Pix pendente, pagamentos tardios, estorno parcial e resposta ambígua ao
   criar a preferência. Implementar rotina de revisão em vez de recriar
   preferência ou liberar saldo após timeout. Confirmar repasse da
   comissão e retorno para a loja em testes separados.
5. Fazer teste de homologação e mostrar o resultado antes de qualquer
   ativação na loja oficial.

Referências: [Checkout Pro via preferências](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/overview), [vigência da preferência](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/additional-settings/term-of-preference), [consulta de pedido comercial](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/merchant-orders/get-merchant-order/get).

## Reproduzir

Nesta pasta, com Node 22+ e Java 21+, execute `npm install` e `npm test`.
O teste de integração exige o emulador local usando
`demo-ita-checkout-oficial`. Não publicar as regras do emulador.

## Acesso e notificações

`npm run test:api` usa Firestore Emulator e identidades fictícias. O teste confere isolamento dos compradores, negativa a token inadequado, baixa concedida só ao operador autenticado, pagamentos verificados e clique repetido. O Webhook só dispara reconsultas, não aceita valor ou status do conteúdo recebido. A assinatura expira para reduzir reaproveitamento; ainda é necessário um processo de conciliação autenticado para eventos não entregues ou atrasados. O histórico de pedidos antigos não vira sessão nova automaticamente.

Referências: [Firebase Admin, verificar tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens) e [Mercado Pago, assinatura de webhooks](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/resources/notifications/webhooks).

O módulo `limites-oficiais.mjs` é um controle opcional de tentativas por usuário e rede com gravação atômica no Firestore, usando identificadores com HMAC. Não armazena IP em texto. Ainda exige uma identidade de rede verificada na entrada do servidor, proteção antes da autenticação e limite de reservas abertas por comprador. Não confie em `X-Forwarded-For` vindo do navegador. Antes de ligar o contador, configure retenção para `expiraEm` e confirme o impacto no plano escolhido. Nenhuma política de retenção foi ativada.
