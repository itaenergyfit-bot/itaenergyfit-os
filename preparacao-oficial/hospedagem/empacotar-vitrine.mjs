import * as fs from 'node:fs/promises';
import {basename, dirname, isAbsolute, join, relative, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const files = ['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
const maxFile = 25 * 1024 * 1024;
const pngHeader = Buffer.from([137,80,78,71,13,10,26,10]);
const invalid = message => { throw new Error(message); };
const legacy = /itaenergyfit-bot\.github\.io|\/itaenergyfit-os\//i;
// Preflight only: conservative markers found in the old bundled storefront.
// A successful preflight is not a code review or approval to publish.
function assertPublicHtml(html) {
 if (!/^\s*<!doctype html\s*>/i.test(html)) invalid('Esperado um arquivo HTML completo da vitrine.');
 if (/(#admin\b|\/sistema(?:-teste)?\/|\/loja-teste\/|firebase-admin|BEGIN (?:RSA )?PRIVATE KEY)/i.test(html))
  invalid('O HTML contém painel, ambiente de teste ou credencial. Use uma versão exclusiva da vitrine.');
 if (legacy.test(html)) invalid('O HTML ainda contém caminhos do endereço antigo.');
 if (/serviceWorker.{0,100}register\s*\(/is.test(html))
  invalid('Não publique o cache antigo. Revise o service worker para a nova origem primeiro.');
 if (!/<link\b[^>]*\brel=["']manifest["'][^>]*\bhref=["']\.\/manifest\.webmanifest["']/i.test(html))
  invalid('A vitrine deve anunciar o manifesto relativo ./manifest.webmanifest.');
}
function portableManifest(buffer) {
 let m;
 try { m = JSON.parse(buffer.toString('utf8')); } catch { invalid('Manifesto inválido.'); }
 if (!m || typeof m.name !== 'string' || !m.name.length || !Array.isArray(m.icons) || m.icons.length!==3 ||
     new Set(m.icons.map(i=>i.src)).size!==3 || m.icons.some(i=>!files.slice(2).includes(i?.src)))
  invalid('Manifesto sem nome ou com ícones não autorizados.');
 const {name,short_name,display,background_color,theme_color,lang,icons} = m;
 return Buffer.from(JSON.stringify({name,short_name,display,background_color,theme_color,lang,start_url:'./',scope:'./',
  icons:icons.map(({src,sizes,type,purpose})=>({src,sizes,type,purpose}))},null,2)+'\n');
}
const isInside = (parent, child) => {
 const p=relative(parent, child);
 return !p || (!p.startsWith('..') && !isAbsolute(p));
};
async function entry(path) {
 try { return await fs.lstat(path); } catch(e) { if(e.code!=='ENOENT')throw e; return null; }
}
export async function buildStorefront(input, output) {
 if(!input||!output) invalid('Informe a pasta de entrada revisada e a pasta de saída nova.');
 const from = await fs.realpath(input);
 const to = join(await fs.realpath(dirname(resolve(output))),basename(resolve(output)));
 if (isInside(from,to) || isInside(to,from) || await entry(to)) invalid('A saída deve ser uma nova pasta externa à entrada.');
 const payload = {};
 for (const name of files) {
  const path = join(from,name), st = await entry(path);
  if (!st?.isFile() || !st.size || st.size>maxFile) invalid('Arquivo ausente ou fora dos limites: '+name);
  payload[name] = await fs.readFile(path);
  if (!payload[name].length || payload[name].length>maxFile) invalid('Arquivo fora dos limites: '+name);
  if (name.endsWith('.png') && !payload[name].subarray(0,8).equals(pngHeader)) invalid('Ícone PNG inválido: '+name);
 }
 assertPublicHtml(payload['index.html'].toString('utf8'));
 payload['manifest.webmanifest']=portableManifest(payload['manifest.webmanifest']);
 // Destination was checked above; require a new directory atomically, never overwrite.
 await fs.mkdir(to, {mode:0o755});
 try {
  for(const name of files) await fs.writeFile(join(to,name),payload[name],{flag:'wx'});
 } catch(e) {
  // A partial output must not be mistaken for a sound deployment bundle.
  await fs.writeFile(join(to,'PACOTE_INCOMPLETO_NAO_PUBLICAR'),'',{flag:'wx'}).catch(()=>{});
  throw e;
 }
 return {files,bytes:Object.values(payload).reduce((n,x)=>n+x.length,0)};
}
if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try {
  const built=await buildStorefront(process.argv[2],process.argv[3]);
  console.log('Pacote local revisável: '+built.files.length+' arquivos / '+built.bytes+' bytes. Nada foi publicado.');
 } catch(e) { console.error(e.message); process.exitCode=1; }
}
