# Worker separado para homologação: preparação sem deploy

O Worker `itaenergyfit-homologacao` já pode ser compilado, mas **não tem
checkout, webhook nem baixa de estoque habilitados**. Por padrão apenas `GET /health` responde. A configuração não cria domínio público ou URL de prévia por
padrão. Este código não deve substituir nenhum Worker já em uso.

## O que foi verificado

- A ponte Firestore usa transações HTTP, sem SDK gRPC no Worker. Foi testada
  na jornada existente dos emuladores do Firebase.
- A variante de homologação recusa o projeto oficial e qualquer destino que
  não seja o Firestore do Google para um projeto com prefixo
  `itaenergyfit-hml-` ou a grafia `itaenergyfit-html-AAAA`. A conta de serviço deve pertencer ao mesmo projeto.
- O OAuth usa RSA/SHA-256, uma única renovação concorrente e o escopo do
  Datastore. Os testes assinam com chave fictícia e simulam a resposta do
  Google. Não foi usado nenhum segredo de conta real.
- O login de homologação verifica assinatura RS256, projeto, validade,
  conta desativada e revogação. Testado com chaves e contas fictícias; ainda
  falta validar com uma conta real de homologação.
- O teste de roteamento confirma que checkout, webhook e embalagem
  retornam 503. A compilação `--dry-run` não envia nada ao Cloudflare.

## Reproduzir

Com Node 22+, rode `node --test *.test.mjs` nesta pasta.
Para compilar sem publicar: `npx wrangler@4.170.0 deploy --dry-run`.
Em `../homologacao`, `npm run test:rest` verifica a leitura, reserva e baixa
no projeto demo através da mesma implementação transacional.

## Antes de conectar

1. Confirmar projeto Firebase de homologação e permissões mínimas da conta
   de serviço, sem modificar o Firebase atual.
2. Verificar o login usando o projeto separado e conectar o vendedor
   de teste do Mercado Pago, sem liberar transações de produção.
3. Ligar as rotas no Worker separado somente depois de revisar a identidade
   do vendedor, assinatura de webhook, cotação do servidor e restrições do
   projeto. Testar Pix pendente e cancelamento antes de liberar reservas.

Nomes de configuração previstos: `FIREBASE_PROJECT_ID_HML`,
`FIREBASE_CLIENT_EMAIL_HML` e `FIREBASE_PRIVATE_KEY_HML`. Guardar
credenciais no painel seguro do Cloudflare, nunca no GitHub nem no chat.

Referências: [OAuth de conta de serviço](https://developers.google.com/identity/protocols/oauth2/service-account), [API REST do Firestore](https://firebase.google.com/docs/firestore/reference/rest/) e [segredos do Cloudflare](https://developers.cloudflare.com/workers/configuration/secrets/).

Para o login: use uma conta de serviço separada no mesmo projeto, com `firebaseauth.users.get` e escopo OAuth `identitytoolkit`. Variáveis: `FIREBASE_AUTH_CLIENT_EMAIL_HML` e `FIREBASE_AUTH_PRIVATE_KEY_HML`. As chaves públicas do Google são obtidas por HTTPS; somente contas ativas com sessão válida seguem para a autorização do aplicativo.


## Mercado Pago de teste

`mercado-pago-hml.mjs` ainda não é usado por rotas publicadas. Exige
`MP_TEST_SELLER_ID` e `MP_ACCESS_TOKEN_HML`. Antes de chamar as Preferências,
confere ID, país e domínio de e-mail da conta de teste no provedor. Valida
novamente o coletor retornado pelo Mercado Pago antes de aceitar qualquer
link ou pagamento. Usa somente os destinos de retorno e notificação de
homologação; não substitui os endereços já publicados. O campo `live_mode`
nunca é reescrito. O teste conectado precisa confirmar seu valor com a conta
de teste e o comportamento do Pix pendente antes de habilitar o fluxo.

Leia [Contas de teste do Checkout Pro](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/test-accounts) e [Compras de teste](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/integration-test/test-purchases). Use a conta de teste compradora e nunca dados de cartão reais.


## Checagem de login carregada, mas desligada por padrão

`GET /diagnostico/login` é opcional e só existe se `HML_DIAGNOSTICS_ENABLED=true`, no endereço exato do Worker separado e com credenciais desse Firebase de teste. Retorna somente se o login foi verificado, sem consultar estoque, criar pedidos, mostrar dados do comprador ou aceitar chamadas de outros sites. Não exponha tokens ou a senha do usuário. O Worker não foi publicado. Após uma prévia autorizada, valide primeiro o login; só depois avance para pagamentos.

## Retorno da compra no Worker de teste

Os três retornos do adaptador de homologação usam o domínio do Worker de
teste, com os caminhos fixos `/retorno-pagamento/sucesso`,
`/retorno-pagamento/falha` e `/retorno-pagamento/pendente`. O caminho
anterior do GitHub Pages retornou 404 em 08/12/2026. Nenhum endereço oficial
foi trocado.

A versão preparada mantém o retorno desligado por padrão. Depois de
aprovar uma implantação de teste, habilite `HML_RETURN_ENABLED=true`
somente no Worker separado. Verifique as três páginas de retorno e o
redirecionamento sem parâmetros antes de criar a primeira preferência.
Revise a retenção de logs da hospedagem: o Mercado Pago pode incluir IDs
na URL inicial, embora a página não os exiba nem os encaminhe.
O retorno não consulta nem altera pedidos e não confirma pagamento.
A notificação assinada e a consulta ao provedor continuam separadas.
O adaptador não cria preferências enquanto o retorno estiver desligado.

Para o editor do painel, a versão preparada é `dashboard/worker-com-retorno.js`. Preserve as variáveis do Worker separado. Não substitua os Workers oficiais.

## Teste de login pelo navegador

A variante de painel `dashboard/worker-com-teste-navegador.js` mantém
retorno e pagamentos desligados por padrão. Só no Worker separado, com o
diagnóstico habilitado, GET /diagnostico/testar-login serve uma página sem
armazenamento local. Ela envia a senha fictícia diretamente ao serviço
Firebase e usa apenas o token temporário no diagnóstico do mesmo Worker.
Nenhuma credencial de serviço é incluída; não se usa senha real.
Após o teste, desative HML_DIAGNOSTICS_ENABLED e confirme que ambas as
rotas de diagnóstico voltaram a responder 503. Não use essa página na
loja oficial.
