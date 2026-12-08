// Node 22+: node verificar-implantacao.mjs [--diagnostico-habilitado]
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const origin = 'https://itaenergyfit-homologacao.itaenergyfit.workers.dev';
const request = (fetchImpl, path) => fetchImpl(origin + path, {
  method: 'GET',
  redirect: 'error',
  cache: 'no-store',
  signal: AbortSignal.timeout(10000)
});

export async function verificar({ fetchImpl = fetch, diagnosticoHabilitado = false } = {}) {
  const [health, login, home] = await Promise.all(
    ['/health', '/diagnostico/login', '/'].map(path => request(fetchImpl, path))
  );
  assert.equal(health.status, 200, '/health precisa responder 200');
  assert.deepEqual(await health.json(), {
    ok: true, ambiente: 'homologacao', operacional: false, projetoSeparadoConfigurado: true
  }, '/health deve identificar apenas a homologacao com projeto separado');
  assert.match(health.headers.get('cache-control') ?? '', /\bno-store\b/, '/health nao pode vir de cache');
  assert.equal(home.status, 503, 'A rota inicial deve continuar fechada');
  if (diagnosticoHabilitado) {
    assert.equal(login.status, 401, 'O diagnostico deve recusar requisicao sem token');
    assert.deepEqual(await login.json(), { loginVerificado: false });
  } else {
    assert.equal(login.status, 503, 'O diagnostico deve continuar desligado');
    assert.match((await login.json()).erro ?? '', /homologação conectada/, 'A resposta deve ser a do Worker de diagnostico');
  }
  return { health: health.status, diagnosticoSemToken: login.status, inicio: home.status };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--diagnostico-habilitado')) {
    console.error('Uso: node verificar-implantacao.mjs [--diagnostico-habilitado]');
    process.exitCode = 2;
  } else {
    try {
      console.log(JSON.stringify(await verificar({ diagnosticoHabilitado: args.length === 1 })));
    } catch (error) {
      console.error('Verificacao nao passou:', error.message);
      process.exitCode = 1;
    }
  }
}
