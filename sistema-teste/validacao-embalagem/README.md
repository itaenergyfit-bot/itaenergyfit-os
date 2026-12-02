# Ensaio isolado: baixa ao confirmar embalagem

Rode `node confirmar-embalagem.test.mjs` nesta pasta. O teste usa um simulador
local de transações com detecção de concorrência; não conecta ao Firebase.
O módulo não foi ligado à tela de Embalagem e esta branch não deve ser
publicada como uma integração concluída.

| Situação do pedido simulado (2 peças PP) | Saldo esperado |
| --- | ---: |
| Antes do pagamento | 5 |
| Após pagamento aprovado | 5 |
| Após confirmar embalagem | 3 |
| Ao repetir a confirmação | 3 |

Também verifica duas confirmações simultâneas, pedido pendente/estornado,
saldo insuficiente em um segundo produto e linhas duplicadas do mesmo tamanho.
O registro da baixa e o saldo mudam juntos. Materiais de embalagem não são
o mesmo estoque que as peças e não entram neste ensaio.

Próxima integração: testar em emulador do Firestore ou projeto dedicado,
com regras de acesso para os registros isolados. Só então ligar o botão da
tela de teste, com leituras/escritas separadas da coleção `produtos`.
Não reutilizar dados pessoais da compra aprovada nem fazer outra compra
para rodar este ensaio.
