import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';

const main = new URL('../../homologacao-automacao/', import.meta.url);
const read = (name) => readFileSync(new URL(name, main), 'utf8');
const html = read('index.html'), src = read('retorno.js');
const worker = readFileSync(new URL('./mercado-pago-hml.mjs', import.meta.url), 'utf8');
const link = 'https://itaenergyfit-bot.github.io/itaenergyfit-os/homologacao-automacao/';
const defaultText = /<p id="orientacao">([^<]+)<\/p>/.exec(html)[1];
function render(tail){
 const target={textContent:defaultText}, replace=[];
 runInNewContext(src,{
  window:{location:{href:link+tail},history:{replaceState:(...a)=>replace.push(a)}},
  document:{getElementById:id=>{assert.equal(id,'orientacao');return target;}},URL
 });
 return {msg:target.textContent,replace};
}
test('all three fixed return paths render guidance, not a decision',()=>{
 assert.ok(worker.includes(link));
 assert.match(render('?retorno=sucesso&status=approved').msg,/confira o status/);
 assert.match(render('?retorno=pendente').msg,/aguarde a confirmação/);
 assert.match(render('?retorno=falha').msg,/Antes de tentar novamente/);
 assert.match(html,/Esta página não confirma pagamento/);
 assert.match(html,/Ambiente de teste/);
 assert.match(html,/name="viewport"/);
 assert.match(html,/name="referrer" content="no-referrer"/);
});
test('ignores duplicate, arbitrary status, HTML, and off-site redirect inputs',()=>{
 for(const tail of ['?retorno=sucesso&retorno=falha','?status=approved','?retorno=%3Cscript%3E','?redirect=https://example.com','#dados']){
  const result=render(tail);
  assert.equal(result.msg,defaultText);
  assert.deepEqual(result.replace,[[null,'',link]]);
 }
 assert.deepEqual(render('?retorno=sucesso&payment_id=123#dados').replace,[[null,'',link]]);
 assert.deepEqual(render('').replace,[]);
});
