# Homologação isolada, de ponta a ponta

Ambiente local sem credenciais do usuário, sem pedidos reais e sem publicação. O servidor
vincula apenas ao loopback, exige os dois emuladores locais e usa o projeto
`demo-ita-homologacao`. Não envia pagamento ao Mercado Pago. Os valores e as
identidades são fictícios. As regras desta pasta são só para o emulador.

## Testes

Com Node 22+ e Java 21+, instale com `npm install` nesta pasta.

- `npm test`: HTTP, tokens emitidos pelo Firebase Auth emulado e Firestore emulado com Admin SDK.
- `npm run test:rest`: a mesma jornada com o adaptador Firestore via HTTP, como passo para um Worker. O adaptador recusa qualquer projeto ou host diferente do emulador.
- `npm run test:frete`: teste REST com uma consulta ao Worker de frete existente. Só envia o CEP público 01001000 e as medidas fictícias do pacote; não cria etiqueta, pedido externo nem cobrança. O preço exato pode variar.

A jornada cria dois compradores anônimos e um operador verificado, reserva uma única peça,
recusa o acesso cruzado aos pedidos, testa a assinatura do webhook, conserva a reserva com
pagamento pendente, marca a aprovação sem mexer no estoque físico e baixa uma só vez após
a confirmação do operador. O pagamento pendente e a aprovação são simulados; não são uma
homologação financeira com credenciais reais.

## Antes da etapa conectada

Não usar os tokens sem assinatura, os segredos de demonstração ou o acesso `Bearer owner`
fora dos emuladores. Preparar um Worker separado e desativado por padrão, com credenciais
de serviço e verificação real de token, banco de homologação separado e vendedor de teste.
Ligar o painel e a loja de homologação a esse ambiente. Validar Pix real de teste e
encerramento da cobrança antes de liberar estoque; o simulador não autoriza isso sozinho.
A configuração de produção deve continuar intocada até aprovação explícita.

Referências: [Emulador do Firebase Auth](https://firebase.google.com/docs/emulator-suite/connect_auth) e [API REST do Firestore](https://firebase.google.com/docs/firestore/reference/rest/).
