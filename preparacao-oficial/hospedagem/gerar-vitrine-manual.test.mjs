import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {renderManualStore} from './gerar-vitrine-manual.mjs';
const data=Buffer.concat([Buffer.from('RIFF0000WEBP'),Buffer.alloc(30)]).toString('base64');
const source=['AM','ph','vM','dh'].map(k=>'var '+k+'="data:image/webp;base64,'+data+'";').join('')+'<script>firebase site antigo #admin</script>';
const rendered=renderManualStore(source);
test('keeps only images from the old page and emits a storefront with no admin, Firebase or checkout',()=>{
 assert.match(rendered,/Moda Fitness|MODA FITNESS/);
 assert.match(rendered,/rel="manifest" href="\.\/manifest.webmanifest"/);
 assert.match(rendered,/Prévia da vitrine/);
 assert.doesNotMatch(rendered,/#admin|firebase|mercado.?pago/i);
 assert.equal(rendered.match(/src="data:image\/webp/g).length,4);
 assert.throws(()=>renderManualStore('invalid'),/Imagem da vitrine/);
});
function customer(query){
 const el={hidden:true},a={dataset:{category:'Feminino'}};
 runInNewContext(rendered.match(/<script>([\s\S]*?)<\/script>/)[1],{URL,encodeURIComponent,
  location:{href:'https://vitrine.example.test/'+query},
  document:{getElementById:()=>el,querySelectorAll:()=>[a]}});
 return {el,a,url:new URL(a.href)};
}
test('retains one valid affiliate code only as an unconfirmed note in the order chat',()=>{
 const {el,url}=customer('?ref=thaysa02');
 assert.match(el.textContent,/THAYSA02.*confere/);
 assert.equal(url.origin,'https://wa.me');
 assert.equal(url.pathname,'/5548988574816');
 assert.match(url.searchParams.get('text'),/Feminino.*THAYSA02/);
 for(const bad of ['?ref=ELIANA01&ref=THAYSA02','?ref=%3Cscript%3E','']){
  const {el,url}=customer(bad);assert.equal(el.hidden,true);assert.doesNotMatch(url.searchParams.get('text'),/indicação/);
 }
});
