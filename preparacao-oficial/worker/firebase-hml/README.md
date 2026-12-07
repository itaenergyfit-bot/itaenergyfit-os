# Configuração do Firebase separado

Este arquivo não substitui as regras do projeto oficial. Não copie clientes,
pedidos, estoque, usuários ou segredos reais. Cadastre apenas dados fictícios.

1. Confirme que o ID informado na visão geral é o do projeto separado: geralmente `itaenergyfit-hml-…`; a grafia `itaenergyfit-html-AAAA` também é aceita.
2. Crie o Cloud Firestore padrão, sem faturamento, no projeto separado.
   Use modo de produção ao criar o banco (sem acesso público inicial).
3. Instale as regras desta pasta **somente nesse projeto**. Confirme o ID
   no cabeçalho do Console antes de publicar. O cliente Web não lê nem grava
   o Firestore; o Worker usa uma conta própria com permissões IAM.
4. Habilite Firebase Authentication com e-mail/senha no projeto separado.
   Use contas fictícias, sem reaproveitar a senha do administrador da loja.
5. Configure contas de serviço distintas para login e Firestore. A conta de
   autenticação só precisa de `firebaseauth.users.get`; a conta de dados
   recebe somente os acessos mínimos para o backend de teste. Guarde as chaves
   como segredos do Worker e não as compartilhe no chat ou no GitHub.

O arquivo `firebase.json` alinha as portas dos emuladores e aponta para as
regras com bloqueio total ao SDK cliente. Não há arquivo `.firebaserc` nem
comando automático de deploy. Valide os emuladores usando um ID `demo-...`
antes de qualquer operação com credenciais reais.
