(() => {
  'use strict';
  const url = new URL(window.location.href);
  const returns = url.searchParams.getAll('retorno');
  const hints = new Map([
    ['sucesso', 'Volte à tela onde iniciou o teste e confira o status do pedido.'],
    ['pendente', 'Volte à tela do pedido e aguarde a confirmação antes de pagar novamente.'],
    ['falha', 'Antes de tentar novamente, volte à tela do pedido e confira se já existe um pagamento em andamento.']
  ]);
  const hint = returns.length === 1 ? hints.get(returns[0]) : undefined;
  const target = document.getElementById('orientacao');
  if (hint && target) target.textContent = hint;
  // Do not retain provider IDs, buyer data, or third-party destinations from the query.
  if (url.search || url.hash) {
    try { window.history.replaceState(null, '', url.origin + url.pathname); } catch {}
  }
})();
