import {isHomologationProject} from './projeto-hml.mjs';
// Shared HTTP transaction implementation; callers own the environment and credential checks.
const ID=/^[A-Za-z0-9_-]{1,120}$/;
const KEY=/^[A-Za-z_][A-Za-z0-9_]{0,199}$/;
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
function pack(x){
 if(x===null)return{nullValue:null};
 if(typeof x==='string')return{stringValue:x};
 if(typeof x==='boolean')return{booleanValue:x};
 if(Number.isSafeInteger(x))return{integerValue:String(x)};
 if(typeof x==='number'&&Number.isFinite(x))return{doubleValue:x};
 if(x instanceof Date)return{timestampValue:x.toISOString()};
 if(Array.isArray(x))return{arrayValue:{values:x.map(pack)}};
 if(object(x))return{mapValue:{fields:fields(x)}};
 fail('firestore-tipo','Tipo de dado não suportado.');
}
function fields(x){
 if(!object(x))fail('firestore-dados','Documento inválido.');
 return Object.fromEntries(Object.entries(x).map(([k,v])=>{
  if(!KEY.test(k))fail('firestore-campo','Campo inválido.');
  return [k,pack(v)];
 }));
}
function unpack(x){
 if(Object.hasOwn(x,'nullValue'))return null;
 if(Object.hasOwn(x,'stringValue'))return x.stringValue;
 if(Object.hasOwn(x,'booleanValue'))return x.booleanValue;
 if(Object.hasOwn(x,'integerValue')){
  const n=Number(x.integerValue);if(Number.isSafeInteger(n))return n;
  fail('firestore-tipo','Inteiro fora dos limites.');
 }
 if(Object.hasOwn(x,'doubleValue')&&Number.isFinite(x.doubleValue))return x.doubleValue;
 if(x.timestampValue)return new Date(x.timestampValue);
 if(x.arrayValue)return (x.arrayValue.values??[]).map(unpack);
 if(x.mapValue)return data(x.mapValue.fields);
 fail('firestore-tipo','Tipo retornado não suportado.');
}
const data=x=>Object.fromEntries(Object.entries(x??{}).map(([k,v])=>[k,unpack(v)]));
const exists=doc=>Object.freeze({exists:true,data:()=>data(doc.fields)});
const missing=()=>Object.freeze({exists:false,data:()=>undefined});
const checkId=x=>{if(typeof x!=='string'||!ID.test(x))fail('firestore-id','Identificador de documento inválido.');};
export function createFirestoreRestClient({projectId,origin,accessToken,fetchImpl=fetch}={}){
 if(typeof fetchImpl!=='function'||typeof accessToken!=='function'||!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId??''))throw Error('Cliente Firestore não configurado.');
 const demo=projectId==='demo-ita-homologacao'&&origin==='http://127.0.0.1:8092';
 const hml=isHomologationProject(projectId)&&origin==='https://firestore.googleapis.com';
 if(!demo&&!hml)throw Error('Credenciais só podem ser usadas no emulador ou no Firestore de homologação.');
 const root='projects/'+projectId+'/databases/(default)/documents', base=origin+'/v1/'+root;
 const refs=new WeakSet();
 async function call(s,body){
  const token=await accessToken();
  if(typeof token!=='string'||!token||/\s/.test(token))fail('firestore-auth','Credencial indisponível.');
  const res=await fetchImpl(base+s,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{})});
  if(res.status===204)return null;
  let v;try{v=await res.json();}catch{
    if(!res.ok)fail('firestore-http','Firestore não respondeu à operação.');
    fail('firestore-retorno','Retorno do Firestore não reconhecido.');
  }
  if(!res.ok)fail(v?.error?.status??'firestore-http','O Firestore rejeitou a operação.');
  return v;
 }
 const pathOf=ref=>{if(!refs.has(ref))fail('firestore-ref','Referência de documento inválida.');return ref.path;};
 function collection(name){
  checkId(name);
  return Object.freeze({doc(id){
   checkId(id);const path='/'+name+'/'+id;
   const ref=Object.freeze({path,async get(){try{return exists(await call(path));}catch(e){if(e.code==='NOT_FOUND')return missing();throw e;}}});
   refs.add(ref);return ref;
  }});
 }
 async function runTransaction(work){
  for(let attempt=0;attempt<6;attempt++){
   let tid;
   const writes=[];
   try{
    const opened=await call(':beginTransaction',{options:{readWrite:{}}});
    tid=opened?.transaction;
    if(typeof tid!=='string'||!tid)fail('firestore-retorno','Transação não aberta.');
    function write(kind,ref,values){
     const f=fields(values),name=root+pathOf(ref),update={name,fields:f};
     if(kind==='create')writes.push({update,currentDocument:{exists:false}});
     else if(kind==='update')writes.push({update,updateMask:{fieldPaths:Object.keys(f)},currentDocument:{exists:true}});
     else writes.push({update});
    }
    const result=await work({
     async get(ref){
      if(writes.length)fail('firestore-ordem','Faça as leituras antes das gravações.');
      const name=root+pathOf(ref);
      const rows=await call(':batchGet',{documents:[name],transaction:tid});
      if(!Array.isArray(rows))fail('firestore-retorno','Leitura transacional inválida.');
      const row=rows.find(x=>x.found?.name===name||x.missing===name);
      if(!row)fail('firestore-retorno','Documento não localizado na resposta.');
      return row.found?exists(row.found):missing();
     },
     create:(ref,x)=>write('create',ref,x),
     set:(ref,x)=>write('set',ref,x),
     update:(ref,x)=>write('update',ref,x)
    });
    if(writes.length)await call(':commit',{transaction:tid,writes});
    else await call(':rollback',{transaction:tid});
    return result;
   }catch(e){
    if(tid)await call(':rollback',{transaction:tid}).catch(()=>{});
    // Network failure may have happened after a commit. Do not retry automatically.
    if(!['ABORTED','ALREADY_EXISTS'].includes(e.code)||attempt===5)throw e;
    await new Promise(resolve=>setTimeout(resolve,25*(attempt+1)+Math.floor(Math.random()*40)));
   }
  }
 }
 return Object.freeze({collection,runTransaction});
}
