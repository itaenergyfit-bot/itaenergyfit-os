import { preparePacking, confirmPreparedPacking, packingView, userIsAdmin } from './ensaio-embalagem.mjs';

export function bindPackingPanel({doc=document, auth, db}){
  const pick=doc.getElementById('ita-pack-real-order'), prep=doc.getElementById('ita-pack-preparar-ensaio');
  const confirm=doc.getElementById('ita-pack-confirmar-ensaio'), msg=doc.getElementById('ita-pack-ensaio-aviso'), rows=doc.getElementById('ita-pack-ensaio-saldos');
  let selected='', revision=0, busy=false, view=null, blocked=false;
  const draw=()=>{
    prep.disabled=busy||blocked||!selected||!!view;
    confirm.disabled=busy||blocked||!selected||!view;
    rows.replaceChildren();
    for(const [i,r] of (view?.rows??[]).entries()){
      const li=doc.createElement('li');
      li.textContent=(i+1)+'. Tamanho '+r.tamanho+' · antes: '+r.antes+' · saldo atual: '+r.saldo+' · peças do pedido: '+r.quantidade;
      rows.appendChild(li);
    }
  };
  const check=async()=>{
    const u=auth.currentUser;
    if(!u||!userIsAdmin((await u.getIdTokenResult()).claims))throw Error('Entre com a conta de administrador e verifique o e-mail.');
  };
  const error=e=>e.code==='permission-denied'?'O Firebase bloqueou a operação de teste. Nenhum saldo foi alterado.':e.message;
  const choose=async()=>{
    const stamp=++revision;
    selected=pick.value;view=null;blocked=false;busy=!!selected;draw();
    msg.textContent=selected?'Consultando saldo fictício…':'Selecione um pedido para consultar.';
    if(!selected)return;
    try{
      await check();
      const data=await packingView(db,selected);
      if(stamp!==revision)return;
      view=data;
      msg.textContent=!view?'Clique em Preparar estoque fictício para criar o saldo inicial.':
        view.confirmado?'Embalagem confirmada. Se confirmar de novo, o saldo não muda.':'Saldo preparado. Confira os números e confirme a embalagem de teste.';
    }catch(e){if(stamp===revision){blocked=true;msg.textContent=error(e);}}
    finally{if(stamp===revision){busy=false;draw();}}
  };
  async function action(f){
    if(busy||blocked||!selected||selected!==pick.value)return;
    const id=selected,stamp=revision;busy=true;draw();msg.textContent='Registrando no estoque fictício…';
    try{
      await check();
      const result=await f(db,id);
      if(stamp!==revision)return;
      const data=await packingView(db,id);
      if(stamp!==revision)return;
      view=data;
      msg.textContent=({preparado:'Saldo preparado. Agora confirme a embalagem de teste.','ja-preparado':'O saldo já foi preparado. Nada foi reiniciado.',confirmada:'Embalagem confirmada. Saldo descontado uma vez.','ja-confirmada':'Já estava confirmada. O saldo não mudou.'})[result.status];
    }catch(e){if(stamp===revision)msg.textContent=error(e);}
    finally{if(stamp===revision){busy=false;draw();}}
  }
  pick.addEventListener('change',choose);
  prep.addEventListener('click',()=>action(preparePacking));
  confirm.addEventListener('click',()=>action(confirmPreparedPacking));
  // The HTML's existing query replaces options. Clear the old control state after that replacement.
  new MutationObserver(choose).observe(pick,{childList:true});
  void choose();
}
if(typeof document!=='undefined'){
  const init=()=>{if(!window.firebase?.apps?.length){document.getElementById('ita-pack-ensaio-aviso').textContent='Firebase não conectado. Recarregue e entre no sistema.';return;}
    bindPackingPanel({auth:firebase.auth(),db:firebase.firestore()});
  };
  if(document.readyState==='complete')init();else window.addEventListener('load',init,{once:true});
}
