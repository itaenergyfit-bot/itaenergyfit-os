# Preparação do estoque oficial: não publicada

Esta pasta contém uma proposta executável do fluxo de estoque. Ela usa nomes
do catálogo oficial para espelhar a estrutura, mas só foi executada num
emulador com projeto `demo-ita-estoque-oficial`. Não há chamada a estas
funções na loja ou no sistema oficial, nem credenciais neste código.

## Descoberta no repositório

- A loja oficial cria `pedidos` com status inicial **Aguardando Pagamento**.
  Seus itens podem chegar com produto e tamanho no formato `produto::PP`.
  O catálogo usa `produtos/{id}.tamanhos`. O teste usa um formato normalizado
  também aceito pelo módulo.
- O painel oficial ainda não tem a tela de embalagem conectada aos pedidos
  do Firestore. O fluxo de Embalagens já validado grava apenas registros
  fictícios por pedido de teste. Ele não deve ser copiado com esses dados.

## Fluxo proposto

1. O servidor identifica o comprador, confere catálogo, desconto e frete e
   congela itens e valor em centavos. Antes de criar qualquer cobrança,
   reserva a quantidade em uma transação. O estoque físico não muda.
2. O Mercado Pago só recebe a cobrança se a reserva tiver sucesso. A
   preferência deve ser criada de forma idempotente. Uma segunda compra não
   consegue reservar a mesma última peça enquanto a primeira estiver ativa.
3. A integração de pagamento consulta o pagamento oficial no provedor e
   grava prova inacessível ao navegador. Deve vincular o pagamento à mesma
   preferência, pedido, vendedor oficial, moeda, valor e chave de reserva.
   O texto “Pago” no pedido, sozinho, não é prova.
4. Ao confirmar a embalagem, o servidor verifica a identidade e permissão do
   administrador, valida a prova financeira e desconta do estoque físico
   por produto e tamanho. A baixa e o movimento são gravados juntos; repetir
   a confirmação não desconta de novo.
5. Libere uma reserva não embalada só depois de o provedor confirmar que a
   cobrança não pode mais ser paga, ou que houve estorno integral antes do
   envio. Depois de embalar, a reposição precisa de conferência física. Não
   liberar automaticamente uma cobrança aberta só porque o prazo local venceu.

## Antes de ativar

- Ligar o pagamento oficial, inclusive a confirmação do provedor e a criação
  idempotente da cobrança. Cobrir Pix, espera, cobrança vencida, cancelamento,
  estorno, tentativa tardia e falhas entre a reserva e o link. Adotar limites
  por comprador e expiração coordenada com o provedor para não prender estoque.
- Impedir que ajustes manuais façam o saldo físico ficar abaixo das reservas
  ativas e definir como exibir saldo disponível na loja.
- Integrar a tela ao servidor autenticado e confirmar no ambiente de
  homologação. Não abrir regras de escrita para as coleções auxiliares.
- Fazer a ativação com aprovação expressa do proprietário e plano de retorno.
  Pedidos de teste ou oficiais antigos não são migrados automaticamente.

## Reproduzir

Node 22+ e Java 21+. Rode `npm install` e `npm test` nesta pasta. O teste
recusa executar fora do emulador local. As regras do emulador não devem ser
publicadas no projeto real.
