const {chromium}=require('playwright');
const fs=require('node:fs');const assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
try {
const p=await b.newPage({viewport:{width:390,height:844}});
const root='https://itaenergyfit-bot.github.io/itaenergyfit-os/loja-teste/';
await p.route('**/*',async r=>{
const url=r.request().url();
if(url.startsWith(root))return r.fulfill({body:fs.readFileSync('loja-teste/index.html'), contentType:'text/html'});
if(url.includes('firebase-app.js'))return r.fulfill({body:'export const initializeApp = () => ({});',contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}});
if(url.includes('firebase-firestore.js'))return r.fulfill({body:'export const getFirestore = () => ({}); export const onSnapshot = ()=>{}; export const doc = ()=>({}); export const collection=()=>({});',contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'}});
if(url.endsWith('/cupom-teste')){
 const {cupom}=r.request().postDataJSON();
 return r.fulfill({status:cupom==='NOVO_03'?200:422,json:cupom==='NOVO_03'?{cupom,descontoPercentual:12.5}:{error:'Cupom inválido ou inativo.'},headers:{'Access-Control-Allow-Origin':'*'}});
}
return r.abort();
});
await p.goto(root+'?ref=novo_03',{waitUntil:'domcontentloaded'});
await p.waitForFunction(()=>typeof window.__ITA_CHECKOUT==='function');
await p.evaluate(()=>window.__ITA_CHECKOUT([{product:{id:'P1::M',name:'Produto',price:'100,00'},qty:1}]));
await p.waitForFunction(()=>document.querySelector('#ck_coupon')?.textContent.includes('12,5%'));
assert.match(await p.locator('#ck_tot').innerText(),/87,50/);
await p.locator('#ck_c').fill('ITAANTIGO');
assert.match(await p.locator('#ck_tot').innerText(),/100,00/);
await p.getByRole('button',{name:'Conferir cupom'}).click();
await p.waitForFunction(()=>document.querySelector('#ck_coupon').textContent.includes('inválido'));
assert.match(await p.locator('#ck_tot').innerText(),/100,00/);
console.log('OK: checkout HTML no Chromium móvel, QR aplica cupom válido, troca remove desconto, cupom inválido não aplica.');
}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
