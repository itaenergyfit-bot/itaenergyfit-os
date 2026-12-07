import * as fs from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const images={
 hero:['AM','Modelo usando conjunto fitness verde em estúdio escuro'],
 feminino:['ph','Imagem da coleção Feminino ItaEnergyFit'],
 masculino:['vM','Imagem da coleção Masculino ItaEnergyFit'],
 lifestyle:['dh','Imagem da coleção Lifestyle ItaEnergyFit']
};
function extract(html,key){
 const pattern=new RegExp('\\bvar '+key+'="(data:image/webp;base64,([A-Za-z0-9+/]+={0,2}))"','g');
 const found=[...html.matchAll(pattern)];
 if(found.length!==1)throw Error('Imagem da vitrine não reconhecida: '+key);
 const bytes=Buffer.from(found[0][2],'base64');
 if(bytes.length<32||bytes.length>1024*1024||bytes.subarray(0,4).toString()!=='RIFF'||
  bytes.subarray(8,12).toString()!=='WEBP')throw Error('Arquivo WebP inválido: '+key);
 return found[0][1];
}
const number='5548988574816';
const categories=[['feminino','Feminino'],['masculino','Masculino'],['lifestyle','Lifestyle']];
export function renderManualStore(oldHtml){
 const src=Object.fromEntries(Object.entries(images).map(([k,[code]])=>[k,extract(oldHtml,code)]));
 const tile=([k,name])=>'<article><img src="'+src[k]+'" alt="'+images[k][1]+'" loading="lazy"><h3>'+name+'</h3><a class="sub" data-category="'+name+'" href="https://wa.me/'+number+'">Consultar '+name+' no WhatsApp</a></article>';
 return '<!doctype html>'+String.raw`
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; manifest-src 'self'; base-uri 'none'; form-action 'none'">
<link rel="manifest" href="./manifest.webmanifest"><title>ItaEnergyFit | Vitrine de prévia</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#101716;color:#f2f9f5;font:16px/1.55 system-ui,sans-serif}a{color:inherit}a:focus-visible{outline:3px solid #c3ffd9;outline-offset:4px}header,main,footer{max-width:1180px;margin:auto}
header{display:flex;flex-wrap:wrap;gap:1rem;align-items:center;justify-content:space-between;padding:1rem clamp(1rem,4vw,2.75rem);border-bottom:1px solid #2d453b}header strong{font-weight:850;letter-spacing:.09em}header a{text-decoration:none}
main{padding:clamp(1rem,3vw,2.5rem)}.preview{color:#bbd6c8;margin:0 0 .8rem}.hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);overflow:hidden;border:1px solid #385346;border-radius:1.3rem;background:#192b23}.hero>div{padding:clamp(1.3rem,5vw,4rem)}.hero img{width:100%;height:100%;object-fit:cover;min-height:23rem}.eyebrow{letter-spacing:.14em;color:#79f3b1;font-weight:750}
h1{font-size:clamp(2.1rem,5.5vw,4.4rem);line-height:.97;margin:.5rem 0 1.3rem;letter-spacing:-.055em}h2{font-size:clamp(1.6rem,4vw,2.3rem);margin:2rem 0 1rem}h3{margin:1rem 1rem .3rem}.cta{display:inline-block;padding:.7rem 1.1rem;margin-top:.2rem;font-weight:800;background:#77edaa;color:#10251a;border-radius:.6rem;text-decoration:none}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem}article{background:#192b23;border:1px solid #385346;border-radius:1rem;overflow:hidden;padding-bottom:1rem}article img{width:100%;aspect-ratio:4/3;object-fit:cover}.sub{display:inline-block;margin:0 1rem;color:#b6ffcf}.fine,footer{color:#bbd6c8}footer{padding:1rem clamp(1rem,4vw,2.75rem) 2rem}
@media(max-width:720px){.hero,.grid{grid-template-columns:1fr}.hero img{min-height:0;height:15rem}.grid{gap:.8rem}article img{aspect-ratio:16/10}}
</style>
</head><body>
<header><strong>ITAENERGYFIT</strong><a href="#colecoes">Ver coleções</a></header>
<main>
<p class="preview">Prévia da vitrine. Pagamento automático não habilitado.</p>
<section class="hero" aria-labelledby="titulo"><div><p class="eyebrow">MODA FITNESS PREMIUM</p><h1 id="titulo">Sua energia em alta performance.</h1><p>Consulte peças, tamanhos disponíveis e entrega com a ItaEnergyFit pelo WhatsApp.</p><a class="cta" data-category="" href="https://wa.me/NUMBER">Consultar pelo WhatsApp</a><p id="indicacao" class="fine" hidden></p></div><img src="HERO" alt="HEROALT"></section>
<section id="colecoes"><h2>Explore as coleções</h2><div class="grid">TILES</div></section>
</main><footer>ItaEnergyFit · Atendimento pelo WhatsApp</footer>
<script>
(() => {
 const values=new URL(location.href).searchParams.getAll('ref');
 const code=values.length===1&&/^[A-Za-z0-9_-]{3,24}$/.test(values[0])?values[0].toUpperCase():'';
 if(code){const el=document.getElementById('indicacao');el.textContent='Código informado: '+code+'. A loja confere a indicação.';el.hidden=false;}
 for(const link of document.querySelectorAll('[data-category]')){
  const category=link.dataset.category;
  const msg='Olá! Quero consultar peças e tamanhos da ItaEnergyFit'+(category?' na coleção '+category:'')+'.'+(code?' Código de indicação: '+code+'.':'');
  link.href='https://wa.me/NUMBER?text='+encodeURIComponent(msg);
 }
})();
</script></body></html>`.replaceAll('NUMBER',number).replace('HEROALT',images.hero[1]).replace('HERO',src.hero).replace('TILES',categories.map(tile).join(''));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  if(process.argv.length!==4)throw Error('Informe o HTML de origem e um arquivo de saída novo.');
  const old=await fs.readFile(process.argv[2],'utf8');
  await fs.writeFile(process.argv[3],renderManualStore(old),{flag:'wx'});
 }catch(e){console.error(e.message);process.exitCode=1;}
}
