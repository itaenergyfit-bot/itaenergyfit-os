# Ensaio isolado: baixa ao confirmar embalagem

Rode `node confirmar-embalagem.test.mjs` nesta pasta. O teste usa um simulador
local de transações com detecção de concorrência; não conecta ao Firebase.
Para validar também no emulador oficial do Firestore, use Node 22+ e Java 21+ e execute `npm install` e `npm run test:firestore` nesta pasta. O projeto `demo-ita-embalagem` e a validação de endereço local são intencionais. O teste usa um cliente de servidor; não valida permissões de um navegador. Não publique o arquivo de regras incluído aqui.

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

Próxima integração: validar login e regras de acesso dos registros isolados;
só então ligar o botão da tela de teste, com leituras e escritas separadas
da coleção `produtos`.
Não reutilizar dados pessoais da compra aprovada nem fazer outra compra
para rodar este ensaio.
