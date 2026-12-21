const PLACAR_API_URL = 'https://script.google.com/macros/s/AKfycbwNbB_pvvNFlASiyDyQLOAK_hwWwnAJp7v5nN49dVRrAfh6hX8vYuowRYyIR8bBqStNcw/exec';
const STORAGE_KEY = 'rodovia_brutal_placar_v1';
let versao=0;
export let offline=false;

function top10(lista) {
  if (!Array.isArray(lista)) throw new Error('Resposta inválida');
  return lista.map(item=>{
    const {nome,distancia,nivel,derrubadas}=item;
    if (typeof nome!=='string' || ![distancia,nivel,derrubadas].every(v=>Number.isFinite(Number(v)))) {
      throw new Error('Registro inválido');
    }
    return {nome,distancia:Number(distancia),nivel:Number(nivel),derrubadas:Number(derrubadas)};
  }).sort((a,b)=>b.distancia-a.distancia).slice(0,10);
}

async function consultar(opcoes) {
  const pedido=++versao;
  const controle=new AbortController();
  const limite=setTimeout(()=>controle.abort(),12000);
  try {
    const resposta=await fetch(PLACAR_API_URL,{...opcoes,signal:controle.signal});
    if (!resposta.ok) throw new Error('Placar indisponível');
    const lista=top10(await resposta.json());
    // Uma leitura antiga não pode desfazer o resultado de um envio.
    if (pedido===versao) {
      offline=false;
      try { localStorage.setItem(STORAGE_KEY,JSON.stringify(lista)); } catch {}
    }
    return lista;
  } finally { clearTimeout(limite); }
}

export async function carregarPlacar() {
  try { return await consultar({method:'GET',cache:'no-store'}); }
  catch {
    offline=true;
    try { return top10(JSON.parse(localStorage.getItem(STORAGE_KEY))); }
    catch { return []; }
  }
}

export async function salvarRecorde(nome,distancia,nivel,derrubadas) {
  return consultar({
    method:'POST',
    headers:{'Content-Type':'text/plain;charset=utf-8'},
    body:JSON.stringify({nome,distancia,nivel,derrubadas})
  });
}
