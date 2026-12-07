# Vitrine pública fora do GitHub Pages — plano de migração

**Sem deploy ou alteração de `main`.** Fonte auditada: `main` em `9aad5968feeb6e09743ad07a1b80fb502855c005`.

[GitHub Pages não permite hospedar e-commerce](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). O repositório continua no GitHub. A opção inicial é hospedagem estática gratuita na Cloudflare, sem trocar os Workers de frete e de pagamento. O plano Firebase Spark é alternativa, com [10 GB/mês de transferência de Hosting gratuita](https://firebase.google.com/docs/hosting/usage-quotas-pricing). Confirme conta, domínio e permissões antes de escolher ou publicar. [Cloudflare: solicitações estáticas](https://developers.cloudflare.com/pages/functions/pricing/) e [limites dos arquivos](https://developers.cloudflare.com/pages/platform/limits/).

## Inventário candidato ao pacote público

| Raiz | Bytes no GitHub |
| --- | ---: |
| index.html | 2.814.492 |
| manifest.json | 409 |
| manifest.webmanifest | 622 |
| sw.js | 1.050 |
| icon-192.png | 24.986 |
| icon-512.png | 91.213 |
| icon-maskable-512.png | 68.591 |
| **Total** | **3.001.363** |

O maior arquivo é inferior a 25 MiB. Não publique o repositório inteiro: deixe fora `sistema/`, `sistema-teste/`, `loja-teste/`, `config/` e páginas de diagnóstico. O HTML da raiz ainda inclui um botão e código de admin, e não anuncia manifesto no HTML inspecionado. Separe o painel da cópia pública antes de liberar, em vez de simplesmente camuflar o link. Se houver instalação PWA na vitrine nova, escolha um manifesto só, torne `start_url` e `scope` relativos e teste instalação e cache no novo host. O `manifest.json` legado ainda aponta para `/itaenergyfit-os/`.

## Conferências antes de divulgar

1. Gere uma prévia sem acesso a dados de clientes, sem compras reais e sem alterar o endereço da loja atual. Confira vitrine, fotos, preço e WhatsApp no celular e no notebook.
2. Verifique autenticação, origens permitidas no Firebase e no Worker de frete, e destinos separados do checkout e webhook. Inclua só a origem exata do novo ambiente; não use curingas. Não reutilize a conta de teste no site público.
3. A loja de teste exige a origem e o caminho antigos. Os crachás do painel de teste montam `/loja-teste/?ref=<cupom>`; também existem links antigos para a raiz com `?ref=`. Verifique se algum crachá foi impresso ou distribuído. Se a manutenção de um redirecionamento for permitida, preserve só o `ref` validado para o destino fixo da nova loja. Caso contrário, gere QRs substitutos. Não mude links atuais até o teste e a aprovação.
4. Teste Eliana e Thaysa separadamente: QR → cupom correto → pedido → pagamento aceito → uma comissão da afiliada certa. Pagamento pendente não comissiona. Confira links de divulgação e ensaie reversão no novo host antes da troca.

## Teste local dos links

O teste `node --test preparacao-oficial/hospedagem/links-afiliadas.test.mjs` cobre os dois endereços antigos, um destino novo fixo, a perda intencional de parâmetros alheios ao cupom e a cotação separada para Eliana e Thaysa com cadastros fictícios. Isso não confirma pagamento nem comissão. Não existe redirecionamento publicado. A vitrine pode ler o código, mas só o servidor valida se o cupom existe e está ativo; valores inválidos ou ambíguos nunca reaproveitam uma afiliada anterior.

## Repetir o teste que falhou na confirmação visual

O QR da Thaysa foi escaneado no celular e enviou para a raiz antiga, `https://itaenergyfit-bot.github.io/itaenergyfit-os/?ref=THAYSA02`, sem indicar na tela se o cupom foi reconhecido. Reproduza esse caso e escaneie um QR novo de cada afiliada. No carrinho, exiba o cupom e o desconto só depois da cotação validada pelo servidor. No painel, confira uma comissão da afiliada certa após o pagamento confirmado, e nenhuma enquanto estiver pendente. A distribuição de crachás impressos ainda não foi confirmada.

## Gerar um pacote local antes de ativar a hospedagem

`node empacotar-vitrine.mjs ./vitrine-revisada ./pacote-estatico` inclui apenas cinco arquivos públicos, fixa o manifesto relativo e bloqueia o painel antigo, caminhos legados e o cache anterior. Use somente HTML público já revisado e autossuficiente; o comando nunca conecta, publica ou troca endereço. A versão atual de `main` foi conferida e corretamente recusada por misturar código de administração. Três testes locais passaram (`node --test empacotar-vitrine.test.mjs`). A etapa seguinte é produzir o HTML só da vitrine e usar o pacote em uma prévia, sem ativar checkout ou anunciar o endereço. A lista é uma proteção adicional, não substitui revisão do código antes do lançamento.

## Prévia manual da nova vitrine

A prévia reaproveita somente quatro imagens da loja antiga. O novo HTML não usa Firebase nem traz o painel, checkout, catálogo de estoque ou preços. Mostra as coleções e prepara uma conversa no WhatsApp, sem dispará-la. Um `ref` único e bem formado aparece como indicação não confirmada. Desconto e comissão não são calculados. O `noindex` não torna a página privada: não hospede antes de obter aprovação e acesso ao destino de prévia.

Em uma pasta de trabalho, copie apenas `manifest.webmanifest` e os três ícones da lista pública de `main` para `vitrine-revisada/`. Rode `node gerar-vitrine-manual.mjs /caminho/main/index.html ./vitrine-revisada/index.html`, depois use o empacotador. O teste em `main` fixado no inventário gerou cinco arquivos, total 1.324.968 bytes. Dois testes ficaram verdes (`node --test gerar-vitrine-manual.test.mjs`). Layout ainda precisa de revisão visual em celular e notebook antes da divulgação.
