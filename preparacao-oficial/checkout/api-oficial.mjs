import {buildOfficialCheckout} from './checkout-oficial.mjs';
import {createOrderAccess} from './acesso-oficial.mjs';
import {createMercadoPagoWebhookVerifier} from './webhook-oficial.mjs';

const PAGE={
 '/checkout/preparar':'preparar',
 '/checkout/redirecionar':'cobrar',
 '/embalagens/confirmar':'embalar'
};
const MAX=16000;
const off=()=>Response.json({erro:'Integração ainda desligada.'},{status:503,headers:{'Cache-Control':'no-store'}});
const err=(code,message)=>{throw Object.assign(new Error(message),{code});};
async function readBody(request){
 const type=request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
 if(type!=='application/json'||!request.body)err('pedido-invalido','Use JSON.');
 const limit=Number(request.headers.get('Content-Length')??0);
 if(limit>MAX)err('pedido-grande','Pedido excede o limite.');
 const reader=request.body.getReader(),parts=[];
 let size=0;
 try{for(;;){
   const x=await reader.read();if(x.done)break;
   size+=x.value.byteLength;if(size>MAX){await reader.cancel();err('pedido-grande','Pedido excede o limite.');}
   parts.push(x.value);
 }}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let i=0;
 for(const part of parts){bytes.set(part,i);i+=part.byteLength;}
 try{
  const d=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if(!d||typeof d!=='object'||Array.isArray(d))throw Error();
  return d;
 }catch{err('pedido-invalido','JSON inválido.');}
}
const reportedError={
 'nao-autorizado':[403,'Operação não autorizada.'],
 'pedido-invalido':[400,'Confira os dados do pedido.'],
 'itens-invalidos':[400,'Confira os itens e tamanhos.'],
 'id-invalido':[400,'Confira o número do pedido.'],
 'pedido-grande':[413,'Pedido excede o limite.'],
 'estoque-insuficiente':[409,'Estoque indisponível para esse pedido.'],
 'pedido-inconsistente':[409,'Pedido diferente nesta tentativa.'],
 'pedido-alterado':[409,'Pedido mudou. Refaça a cotação.'],
 'pagamento-nao-verificado':[409,'Pagamento ainda não conferido.'],
 'reserva-inconsistente':[409,'Reserva indisponível.'],
 'bairro-nao-confirmado':[409,'Confira o bairro ou selecione outra entrega.'],
 'medidas-ausentes':[409,'Produto sem peso e dimensões cadastrados.'],
 'frete-invalido':[409,'Refaça a cotação de frete.'],
 'cupom-invalido':[409,'Confira o cupom.'],
 'limite':[429,'Aguarde antes de tentar de novo.']
};

export function createOfficialApi({enabled=false,allowedOrigins=[],admit,db,verifyIdToken,operatorUids,merchantEmail,projectId,
  webhookSecret,clock=Date.now,provider,quoteOfficial,collectorId}={}){
 if(enabled!==true)return async()=>off();
 if(typeof admit!=='function'||!Array.isArray(allowedOrigins)||!allowedOrigins.length||allowedOrigins.some(x=>typeof x!=='string'||!/^https:\/\/[a-z0-9.-]+$/.test(x)))
  throw Error('Controle de tráfego e origens são obrigatórios.');
 const access=createOrderAccess({db,verifyIdToken,operatorUids,merchantEmail,projectId,clock});
 const verifyHook=createMercadoPagoWebhookVerifier(webhookSecret,{clock});
 const verifiedWebhook=Object.freeze({});
 const ctl=buildOfficialCheckout({db,provider,quoteOfficial,collectorId,authorizeBuyer:access.authorizeBuyer,
   authorizeOperator:access.authorizeOperator,authorizeReconcile:async actor=>actor===verifiedWebhook});
 return async function handle(request){
  const path=new URL(request.url).pathname;
  const origin=request.headers.get('Origin');
  const cors=allowedOrigins.includes(origin)?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{};
  const reply=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...cors,...headers}});
  if(path==='/webhooks/mercado-pago'){
    if(request.method!=='POST')return reply({erro:'Método não permitido.'},405);
    const id=await verifyHook(request);
    if(!id)return reply({erro:'Assinatura inválida.'},401);
    try{
      const d=await readBody(request);
      if(d.type!=='payment')return reply({recebido:true});
      if(String(d.data?.id??'')!==id)return reply({erro:'Notificação inconsistente.'},400);
      await ctl.reconcilePayment(id,verifiedWebhook);
      return reply({recebido:true});
    }catch(e){
      if(e.code==='pedido-invalido'||e.code==='pedido-grande')return reply({erro:'Notificação inválida.'},400);
      return reply({erro:'Notificação ainda não conciliada.'},503);
    }
  }
  const action=Object.hasOwn(PAGE,path)?PAGE[path]:null;
  if(!action)return reply({erro:'Rota não encontrada.'},404);
  if(!allowedOrigins.includes(origin))return reply({erro:'Origem não autorizada.'},403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Idempotency-Key','Cache-Control':'no-store'}});
  if(request.method!=='POST')return reply({erro:'Método não permitido.'},405);
  try{
    const actor=await access.authenticate(request);
    if(await admit({action,uid:actor.uid,request})!==true)err('limite','Limite de tentativas.');
    const body=await readBody(request);
    if(action==='preparar')return reply(await access.stageDraft(actor,request.headers.get('X-Idempotency-Key'),body));
    if(Object.keys(body).length!==1||!Object.hasOwn(body,'pedidoId'))err('pedido-invalido','Envie somente o ID do pedido.');
    if(action==='cobrar')return reply(await ctl.start(body.pedidoId,actor));
    const packed=await ctl.pack(body.pedidoId,actor);
    return reply({status:packed.status});
  }catch(e){
    const [status,message]=reportedError[e.code]??[503,'Operação indisponível. Não tente pagar por outro link antes de conferir.'];
    return reply({erro:message},status);
  }
 };
}
