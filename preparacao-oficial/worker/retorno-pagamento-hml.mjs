export const HML_WORKER_ORIGIN = 'https://itaenergyfit-homologacao.itaenergyfit.workers.dev';
const path = '/retorno-pagamento/';
export const HML_PAYMENT_RETURN_URLS = Object.freeze({
  success: HML_WORKER_ORIGIN + path + 'sucesso',
  failure: HML_WORKER_ORIGIN + path + 'falha',
  pending: HML_WORKER_ORIGIN + path + 'pendente'
});

const guidance = new Map([
  [path + 'sucesso', 'Você voltou do checkout. Consulte o pedido antes de considerar o pagamento aprovado.'],
  [path + 'falha', 'Confira o pedido antes de tentar de novo, para não repetir um pagamento.'],
  [path + 'pendente', 'Aguarde a confirmação do pagamento antes de fazer outra tentativa.']
]);
const returnHeaders = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow'
};

// This page makes no payment decision and never renders provider query parameters.
export function retornoPagamentoHml(request) {
  const url = new URL(request.url);
  const detail = guidance.get(url.pathname);
  if (request.method !== 'GET' || url.origin !== HML_WORKER_ORIGIN || !detail) return null;
  if (url.search) return new Response(null, {status: 303, headers: {...returnHeaders, Location: url.pathname}});
  return new Response(`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Retorno do checkout de teste | ItaEnergyFit</title>
</head>
<body>
<main>
<p>ItaEnergyFit · Ambiente de teste</p>
<h1>Retorno do checkout</h1>
<p>${detail}</p>
<p>Esta página não confirma pagamento. A confirmação do pedido é feita pelo sistema.</p>
</main>
</body>
</html>`, {headers: {...returnHeaders, 'Content-Type': 'text/html; charset=utf-8'}});
}
