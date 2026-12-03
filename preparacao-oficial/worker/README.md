# Worker separado para homologação: preparação sem deploy

O Worker `itaenergyfit-homologacao` já pode ser compilado, mas **não tem
checkout, webhook nem baixa de estoque habilitados**. Apenas `GET /health`
responde. A configuração não cria domínio público ou URL de prévia por
padrão. Este código não deve substituir nenhum Worker já em uso.

## O que foi verificado

- A ponte Firestore usa transações HTTP, sem SDK gRPC no Worker. Foi testada
  na jornada existente dos emuladores do Firebase.
- A variante de homologação recusa o projeto oficial e qualquer destino que
  não seja o Firestore do Google para um projeto com prefixo
  `itaenergyfit-hml-`. A conta de serviço deve pertencer ao mesmo projeto.
- O OAuth usa RSA/SHA-256, uma única renovação concorrente e o escopo do
  Datastore. Os testes assinam com chave fictícia e simulam a resposta do
  Google. Não foi usado nenhum segredo de conta real.
- O teste de roteamento confirma que checkout, webhook e embalagem
  retornam 503. A compilação `--dry-run` não envia nada ao Cloudflare.

## Reproduzir

Com Node 22+, rode `node worker-homologacao.test.mjs` nesta pasta.
Para compilar sem publicar: `npx wrangler@4.170.0 deploy --dry-run`.
Em `../homologacao`, `npm run test:rest` verifica a leitura, reserva e baixa
no projeto demo através da mesma implementação transacional.

## Antes de conectar

1. Confirmar projeto Firebase de homologação e permissões mínimas da conta
   de serviço, sem modificar o Firebase atual.
2. Preparar verificação dos tokens reais do Firebase e conexão ao vendedor
   de teste do Mercado Pago, com controles separados para produção e teste.
3. Ligar as rotas no Worker separado somente depois de revisar a identidade
   do vendedor, assinatura de webhook, cotação do servidor e restrições do
   projeto. Testar Pix pendente e cancelamento antes de liberar reservas.

Nomes de configuração previstos: `FIREBASE_PROJECT_ID_HML`,
`FIREBASE_CLIENT_EMAIL_HML` e `FIREBASE_PRIVATE_KEY_HML`. Guardar
credenciais no painel seguro do Cloudflare, nunca no GitHub nem no chat.

Referências: [OAuth de conta de serviço](https://developers.google.com/identity/protocols/oauth2/service-account), [API REST do Firestore](https://firebase.google.com/docs/firestore/reference/rest/) e [segredos do Cloudflare](https://developers.cloudflare.com/workers/configuration/secrets/).
