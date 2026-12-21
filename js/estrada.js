import * as T from 'three';
import { PISTA as P, COMBATE, RAMPA, NIVEIS_DIFICULDADE, velocidadeBase } from './config.js';
import { criarColetavel } from './armas.js';
import { formas, sombra } from './formas.js';

const borda = P.faixas * P.larguraFaixa / 2;
const margem = borda + P.acostamento;
const fim = (P.trechos - 3) * P.trecho;
const luzPropria = new T.MeshBasicMaterial({ vertexColors: true });
const fosco = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
let curvas=1, relevo=1;
const asfaltoBase = new T.MeshBasicMaterial();
const luzCarro = new T.MeshBasicMaterial({vertexColors:true});

// A textura reúne as faixas, marcas dos pneus e zebras em uma única superfície.
function asfalto() {
  const tela = document.createElement('canvas');
  const n = tela.width = tela.height = 1024;
  const ctx = tela.getContext('2d');
  const dados = ctx.createImageData(n,n);
  for (let i=0; i<n*n; i++) {
    const x = (i%n/n-.5)*2*margem;
    const trilha = Math.abs(x - P.larguraFaixa*Math.round(x/P.larguraFaixa));
    const tom = Math.random()*19 - 9 + Math.cos(x*.98)*2 -
      8*Math.exp(-(((trilha-.82)*3)**2)) + (Math.abs(x)>borda ? 13 : 0);
    dados.data[4*i] = 54+tom;
    dados.data[4*i+1] = 49+tom;
    dados.data[4*i+2] = 72+tom;
    dados.data[4*i+3] = 255;
  }
  ctx.putImageData(dados,0,0);
  ctx.scale(n/(2*margem),n/P.trecho);
  ctx.translate(margem,0);
  for (const lado of [-1,1]) {
    ctx.fillStyle = '#fff1d7';
    ctx.fillRect(lado*P.larguraFaixa/2-.087,0,.174,5.1);
    ctx.fillStyle = '#ffbc36';
    ctx.fillRect(lado*borda-.095,0,.19,P.trecho);
    ctx.fillRect(lado*(borda+.215)-.028,0,.056,P.trecho);
    for (let i=0; i<4; i++) {
      ctx.fillStyle = i%2 ? '#ff4b3b' : '#fff1cf';
      ctx.fillRect(lado*(margem-.25)-.25,i*3,.5,3);
    }
  }
  // Sombra suave das defensas, já incorporada ao piso.
  for (const l of [-1,1]) {
    const g = ctx.createLinearGradient(margem*l,0,(margem-1.65)*l,0);
    g.addColorStop(0,'#150c33a0');
    g.addColorStop(1,'#150c3300');
    ctx.fillStyle = g;
    ctx.fillRect(-margem,0,margem*2,P.trecho);
  }
  const tex = new T.CanvasTexture(tela);
  tex.wrapT = T.RepeatWrapping;
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Posição da pista em relação à tangente sob a moto. Evita perder precisão
// em corridas longas e mantém as rodas apoiadas inclusive em aclives.
function ondulacao(amplitude, periodo, fase, distancia, d) {
  const a = distancia/periodo+fase;
  return amplitude*(Math.sin(a+d/periodo)-Math.sin(a)-d/periodo*Math.cos(a));
}
const centro = (s,d) => curvas*(ondulacao(15,83,-.85,s,d)+ondulacao(6,51,2.9,s,d));
const altura = (s,d) => relevo*(ondulacao(4.2,75,-.64,s,d)+ondulacao(1.45,49,-.72,s,d));

function corredor(cena) {
  const passo = P.trecho/4;
  const linhas = P.trechos*4+1;
  const perfil = [[-margem,0,margem,0,0xffffff]];
  for (const l of [-1,1]) {
    const a = l*(margem+.18), b = a+l*.14;
    perfil.push(
      [margem*l,0,l*(margem+3),-.11,0x806172],
      [l*(margem+3),-.11,l*(margem+3),-2.6,0x473853],
      [a,.28,a,.38,0x494760], [a,.38,b,.53,0xaaa2b6],
      [b,.53,a,.66,0x666888], [a,.66,a,.78,0xffdbc6],
      [a,.78,b+.08*l,.78,0xffebcc]
    );
  }
  const g = new T.BufferGeometry(), indices = [], cores = [], uv = [];
  const xyz = new T.BufferAttribute(new Float32Array(linhas*perfil.length*6),3).setUsage(T.DynamicDrawUsage);
  const largura = perfil.length*2;
  for (let j=0; j<perfil.length; j++) {
    const tinta = new T.Color(perfil[j][4]);
    for (let i=0; i<linhas; i++) {
      const k = i*largura+2*j;
      uv[2*k] = 0; uv[2*k+2] = 1;
      uv[2*k+1] = uv[2*k+3] = i/4;
      tinta.toArray(cores,3*k);
      tinta.toArray(cores,3*k+3);
      if (i<linhas-1) indices.push(k,k+1,k+largura,k+1,k+1+largura,k+largura);
    }
  }
  g.setIndex(indices);
  g.setAttribute('position',xyz);
  g.setAttribute('color',new T.Float32BufferAttribute(cores,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const chao = (linhas-1)*6;
  g.addGroup(0,chao,0);
  g.addGroup(chao,indices.length-chao,1);
  asfaltoBase.map=asfalto();
  const estrada = new T.Mesh(g,[
    asfaltoBase,
    new T.MeshBasicMaterial({ vertexColors:true,side:T.DoubleSide })
  ]);
  estrada.frustumCulled = false;
  cena.add(estrada);

  return s => {
    for (let i=0; i<linhas; i++) {
      const d = i*passo - P.trecho - s%P.trecho;
      const x = centro(s,d), y = altura(s,d);
      for (let j=0; j<perfil.length; j++) {
        const p = perfil[j], k = i*largura+2*j;
        xyz.setXYZ(k,x+p[0],y+p[1],-d);
        xyz.setXYZ(k+1,x+p[2],y+p[3],-d);
      }
    }
    xyz.needsUpdate = true;
  };
}

function palmeira(f,x,z,h,angulo) {
  const dx = Math.cos(angulo)*h*.13;
  f.tubo(0x39243d,[x,-.4,z],[x+dx*.23,h*.54,z],.24,.164,7);
  f.tubo(0x502d44,[x+dx*.23,h*.54,z],[x+dx,h,z],.165,.119,7);
  for (let i=0; i<12; i++) {
    const a = angulo+i*2.4, raio = h*(i%2 ? .435 : .34);
    const caida = i%2 ? .32 : -.08;
    const pts = [];
    // Cada folha tem uma nervura e quatro segmentos dobrados.
    function ponto(t,l) {
      const r = t*raio, lateral = l*Math.sin(t*Math.PI)*raio*.133;
      return [x+dx+r*Math.cos(a)+lateral*Math.sin(a),
        h+raio*(Math.sin(t*Math.PI)*.25-t*caida)-Math.abs(lateral)*.48,
        z+r*Math.sin(a)-lateral*Math.cos(a)];
    }
    for (let j=0; j<4; j++) {
      const t = j/4, u = (j+1)/4;
      for (const l of [-1,1]) {
        pts.push(...ponto(t,0),...ponto(t,l),...ponto(u,l),...ponto(t,0),...ponto(u,l),...ponto(u,0));
      }
    }
    const folha = new T.BufferGeometry();
    folha.setAttribute('position',new T.Float32BufferAttribute(pts,3));
    folha.computeVertexNormals();
    f.incluir(folha,[0x12364a,0x155355,0x152642,0x286057][i%4],0,0,0);
  }
}

function paisagem(i) {
  const f = formas(), luz = formas();
  for (const l of [-1,1]) {
    for (const z of [-4,0,4]) {
      f.caixa(0x535470,l*(margem+.33),.33,z,.15,.77,.17);
      luz.caixa(0xffb932,l*(margem+.15),.61,z,.08,.18,.105);
    }
    const x = (margem+1.24)*l;
    if ((i+(l===1?1:0))%3 === 0) {
      f.tubo(0x32324b,[x,-.3,0],[x,6.66,0],.115,.063,8);
      f.tubo(0x32324b,[x,6.66,0],[x-l*1.72,7.42,0],.07);
      f.caixa(0x222038,x-l*2.14,7.42,0,1.17,.171,.37);
      luz.caixa(0xfff3bd,x-l*2.14,7.32,0,1.11,.064,.346);
      luz.caixa(0xff9933,x,1.09,0,.22,.285,.22);
    } else {
      palmeira(f,x+l*(i%4)*.32,-1.35,5.3+(i*7%5)*1.04,i*l);
      if (i%3 === 1) palmeira(f,x+1.55*l,3.9,4.8,i+1);
    }
    if (i%5===2) {
      const placa = l*(margem+.76);
      f.caixa(0x3b354b,placa,.92,3,.108,1.98,.096);
      f.caixa(0x201d38,placa,1.83,3,1.08,1.17,.12);
      for (const s of [-1,1]) luz.caixa(0xffcb28,placa,1.83+s*.201,3.076,.68,.192,.034,0,0,s*l*.69);
    }
    for(let j=0; j<5; j++) {
      const tam = .32+((j*9+i)%5)*.115;
      const pedra = new T.DodecahedronGeometry(tam).scale(1.64,.91,1.39);
      f.incluir(pedra,[0x313659,0x514367,0x24545e][(j+i)%3],x+l*.91,.03,j*2.44-4.8,0,i+j,.2);
    }
  }
  const grupo = f.malha(fosco);
  grupo.add(luz.malha(luzPropria));
  return grupo;
}

function carro(cor) {
  const f = formas(), luz = formas();
  f.caixa(0x1e1c30,0,.35,0,1.89,.34,4.14);
  f.caixa(cor,0,.713,0,1.99,.557,4.08);
  f.caixa(0x292841,0,1.203,.053,1.75,.57,2.34);
  f.caixa(0x353150,0,1.2,1.28,1.72,.643,.203,-.62);
  f.caixa(0x453551,0,1.19,-1.233,1.711,.67,.22,.64);
  f.caixa(cor,0,1.49,.07,1.79,.105,2.27);
  f.caixa(0x19182b,0,.774,2.058,1.92,.243,.052);
  f.caixa(0xffdbac,0,.51,2.064,.54,.158,.025);
  f.caixa(cor,0,.965,1.947,2.015,.102,.257);
  for (const s of [-1,1]) {
    f.caixa(cor,s*.876,1.217,1.281,.098,.687,.141,-.61);
    f.caixa(cor,s*.873,1.245,-.06,.066,.489,.128);
    f.caixa(cor,s*1.044,1.03,-.82,.237,.149,.23);
    luz.caixa(0xff2330,s*.606,.778,2.102,.647,.156,.048);
    luz.caixa(0xfff5cf,s*.584,.8,-2.065,.63,.23,.062);
    for (const z of [-1.326,1.326]) {
      f.tubo(0x131228,[s*.736,.34,z],[s*1.018,.34,z],.345,.345,14);
      f.tubo(0x91879a,[s*1.018,.34,z],[s*1.037,.34,z],.207);
    }
  }
  const m = f.malha();
  const seta=new T.Mesh(new T.BoxGeometry(.32,.2,.055),new T.MeshBasicMaterial({color:0xffac00}));
  seta.visible=false;
  seta.name='Seta';
  m.add(luz.malha(luzCarro),sombra(3.59,6.42),seta);
  return m;
}

function obstaculo(tipo) {
  if (tipo==='cavalete') return cavalete();
  const f=formas();
  if (tipo==='cone') {
    f.caixa(0x241e26,0,.055,0,.81,.11,.81);
    f.tubo(0xff520a,[0,.1,0],[0,1,0],.36,.055,10);
    for (const y of [.31,.62]) {
      const r=.407-y*.335;
      f.tubo(0xfff8dd,[0,y,0],[0,y+.13,0],r,r-.044,10);
    }
  } else {
    f.oval(0x09091a,0,.024,0,1.25,.021,1.73);
    f.oval(0x100d26,.69,.026,.92,.65,.023,.89);
    f.oval(0x514990,-.36,.045,.11,.29,.008,1);
    f.oval(0x4da3ac,.43,.043,.51,.12,.01,.56);
  }
  return f.malha(luzPropria);
}

function criarRampa() {
  const f=formas(), luz=formas(), {largura:l,tamanho:t,altura:h}=RAMPA;
  const ang=Math.atan2(h,t);
  // A origem é a borda de saída. O início da chapa toca o asfalto.
  f.caixa(0x414758,0,h/2-.051,t/2,l,.12,Math.hypot(h,t),ang);
  f.caixa(0x1c2031,0,h/2,0,l,h,.12);
  for (const lado of [-1,1]) {
    const x=lado*(l/2-.17);
    f.caixa(0x12121a,x,h/2+.025,t/2,.34,.045,t,ang);
    luz.caixa(0x41faff,lado*(l/2-.025),h/2+.067,t/2,.06,.063,t,ang);
    for (let j=0;j<12;j++) {
      const z=(j+.5)*t/12;
      luz.caixa(0xffc014,x,h*(1-z/t)+.07,z,.31,.045,.32,ang,.32*lado);
    }
    for (let j=1;j<=3;j++) {
      const z=t*j/4;
      luz.caixa(0xffdd25,lado*.47,h*(1-z/t)+.059,z,1.13,.058,.36,ang,-lado*.55);
    }
  }
  const m=f.malha(fosco);
  m.add(luz.malha(luzPropria));
  return m;
}

function cavalete() {
  const f = formas();
  for (const s of [-1,1]) {
    f.caixa(0x252539,.72*s,.104,0,.373,.19,.96);
    f.caixa(0xd1bdab,.72*s,.58,0,.115,1.07,.116);
    f.oval(0xff9417,.72*s,1.24,0,.118,.169,.118);
  }
  f.caixa(0xffede1,0,.783,0,2.06,.589,.142);
  for (let i=-2;i<=2;i++) f.caixa(0xff421b,.375*i,.785,.08,.213,.596,.021,0,0,-.36);
  const m = f.malha();
  m.add(sombra(3.2,1.29));
  return m;
}

export function criarEstrada(cena) {
  const piso = corredor(cena);
  const laterais = Array.from({length:P.trechos},(_,i) => paisagem(i));
  const cores = [0xffbf1c,0x2099cf,0xec5353,0xece5cd,0x7243d9,0xf48228,0x46cfb6];
  const moldes=cores.map(carro);
  let teste=null;
  function carroTeste(s,x) {
    teste ??= moldes[0].clone();
    teste.userData={x,metros:s+3.1};
    cena.add(teste);
    posicionar(teste,s,3.1,x);
    return {x,z:-3.1,velocidade:13};
  }
  const tipos=['cone','oleo','cavalete','cone','oleo'];
  const maximo=NIVEIS_DIFICULDADE.at(-1);
  const objetos=[], rampas=[];
  let nivel=NIVEIS_DIFICULDADE[0], noite=0;
  function registrar(tipo,modelo,raio,alto,largura) {
    modelo.visible=false;
    cena.add(modelo);
    const o={ tipo,modelo,raio,alto,largura,velocidade:0,atingido:true,metros:Infinity,
      seta:modelo.getObjectByName('Seta') };
    objetos.push(o);
    return o;
  }
  const veiculo=i=>registrar('carro',moldes[i%cores.length].clone(),3.04,1.56,1.365);
  const trafego=Array.from({length:maximo.carros},(_,i)=>veiculo(i));
  const obstaculos=tipos.map(tipo=>registrar(tipo,obstaculo(tipo),tipo==='oleo'?1.55:1.16,
    tipo==='oleo'?.05:tipo==='cone'?1:1.38,tipo==='cone'?.78:1.32));
  const moldeRampa=criarRampa();
  for(let i=0;i<2;i++) {
    const modelo=moldeRampa.clone();
    cena.add(modelo);
    rampas.push({modelo,par:[veiculo(i+1),veiculo(i+4)]});
  }
  const itens = Array.from({length:Math.ceil((fim+8)/COMBATE.intervaloColeta)},criarColetavel);
  cena.add(...itens.map(item => item.raiz));
  let relogio, proximaColeta;

  function sortearItem(item,primeiro = false) {
    item.metros = proximaColeta;
    item.x = primeiro ? 0 : (Math.floor(Math.random()*P.faixas)-1)*P.larguraFaixa;
    item.sortear();
    item.raiz.visible = false;
    proximaColeta += COMBATE.intervaloColeta + Math.random()*COMBATE.variacaoColeta;
  }

  function atualizarItens(s,dt,moto) {
    relogio += dt;
    for (const item of itens) {
      const d = item.metros-s;
      if (d < -8) { sortearItem(item); continue; }
      item.raiz.visible = d < fim;
      if (!item.raiz.visible) continue;
      // Mantém a aura paralela ao piso mesmo nas subidas.
      item.raiz.position.set(centro(s,d)+item.x,altura(s,d),-d);
      item.raiz.rotation.x = altura(s,d+.5)-altura(s,d-.5);
      item.animar(relogio);
      if (!moto.caindo && moto.altura<1.55 && Math.abs(d)<1.65 && Math.abs(item.x-moto.raiz.position.x)<1.24) {
        moto.equipar(item.tipo);
        sortearItem(item);
      }
    }
  }

  const faixa=P.larguraFaixa;
  const sortearFaixa=()=>Math.floor(Math.random()*3)-1;
  const faixaCarro=()=>nivel.contramao ? Math.floor(Math.random()*2) : sortearFaixa();
  function colocar(o,metros,pista,velocidade=0) {
    o.metros=metros;
    o.x=pista*faixa;
    o.velocidade=velocidade;
    o.atingido=false;
    o.mudanca=null;
    o.podeMudar=velocidade>0 && Math.random()<nivel.troca;
    if (o.seta) o.seta.visible=false;
  }
  function agendarRampa(r,metros,primeira=false) {
    r.metros=metros;
    r.x=(primeira ? 0 : nivel.numero>=3 ? Math.floor(Math.random()*2) : sortearFaixa())*faixa;
    r.fechado=nivel.numero>=3 && (primeira || Math.random()<.76);
    for (const o of r.par) { o.atingido=true; o.metros=Infinity; }
  }
  // A dupla avança à velocidade da fila. Calcula a posição de encontro
  // no alto do salto, deixando a faixa da esquerda para uma possível fuga.
  function fecharTrecho(r,s) {
    r.fechado=false;
    const ritmo=velocidadeBase(r.metros);
    const alvo=r.metros+(ritmo-13)*.44-(r.metros-s)*13/ritmo;
    let metros=alvo;
    for (const o of trafego) {
      if (o.atingido || o.velocidade<0) continue;
      if (Math.abs(o.metros-alvo)<8) metros=o.metros+(o.metros<alvo?8:-8);
    }
    r.par.forEach((o,i)=>{
      colocar(o,metros,i,13);
      o.comboio=true;
      o.podeMudar=false;
    });
  }
  function definirNivel(novo,s,reinicio=false) {
    const anterior=nivel;
    nivel=novo;
    if (reinicio) {
      curvas=nivel.curvas; relevo=nivel.relevo;
      for (const o of objetos) { o.atingido=true; o.metros=Infinity; o.modelo.visible=false; }
    }
    const mesma=nivel.carros-nivel.contramao;
    for(let i=0;i<nivel.carros;i++) {
      // Reserva o fim da lista para a contramão. Nenhum carro visível
      // troca de sentido ou desaparece ao cruzar um marco de distância.
      const contra=i>=mesma;
      const o=trafego[contra ? trafego.length-1-(i-mesma) : i];
      if (!reinicio && Number.isFinite(o.metros)) {
        if (!contra && nivel.contramao && (o.x<0 || o.mudanca?.destino<0)) {
          o.podeMudar=true;
        }
        continue;
      }
      let d=contra ? 75+(i-mesma)*fim/nivel.contramao : 40+i*fim/mesma;
      const pista=contra ? -1 : i===0 ? 1 : i===1 ? (nivel.contramao?0:-1) : faixaCarro();
      if (!reinicio) {
        d=Math.max(145,d);
        while (trafego.some(a=>Math.abs(a.metros-s-d)<22 && Math.abs(a.x-pista*faixa)<1.8)) d+=22;
      }
      colocar(o,s+d,pista,contra?-17:13);
      // As duas primeiras faixas laterais deixam a aterrissagem livre.
      if (reinicio && i<3 && !contra) {
        o.x=(i===1 && !nivel.contramao ? -1 : 1)*faixa;
        o.podeMudar=false;
      }
      if (reinicio && i===3 && nivel.troca) o.podeMudar=true;
    }
    for (let i=0;i<nivel.obstaculos;i++) {
      if (reinicio || i>=anterior.obstaculos) colocar(obstaculos[i],s+148+i*79,i%2 ? 0 : -1);
    }
    if (reinicio) {
      agendarRampa(rampas[0],s+76,true);
      agendarRampa(rampas[1],s+76+nivel.intervaloRampa);
    } else {
      // Preserva rampas que já entraram no campo de visão.
      const primeira=rampas[0].metros<rampas[1].metros ? rampas[0] : rampas[1];
      if (primeira.metros>s+fim) agendarRampa(primeira,s+fim);
      const outra=primeira===rampas[0]?rampas[1]:rampas[0];
      if (outra.metros>s+fim) agendarRampa(outra,primeira.metros+nivel.intervaloRampa);
    }
  }

  function reiniciar(s=0,novo=NIVEIS_DIFICULDADE[0]) {
    teste?.removeFromParent();
    relogio=0;
    // Na faixa central a primeira arma fica logo depois do pouso.
    proximaColeta=s+93+velocidadeBase(s)*1.1;
    itens.forEach((item,i)=>sortearItem(item,i===0));
    definirNivel(novo,s,true);
  }
  reiniciar();

  function posicionar(grupo,s,d,x) {
    grupo.position.set(centro(s,d)+x,altura(s,d),-d);
    grupo.rotation.x=altura(s,d+.5)-altura(s,d-.5);
    grupo.rotation.y=centro(s,d-.5)-centro(s,d+.5);
  }

  function trocarFaixa(o,d,dt) {
    const liberarEsquerda=nivel.contramao && o.x<0;
    if (!o.mudanca && o.podeMudar && (liberarEsquerda || d<Math.max(95,velocidadeBase(o.metros)*2.65))) {
      o.podeMudar=false;
      const lado=o.x>0 ? -1 : o.x<0 || nivel.contramao ? 1 : Math.random()<.5 ? 1 : -1;
      const destino=o.x+lado*faixa;
      const livre=d>30 && !objetos.some(a=>a!==o && !a.atingido &&
        Math.abs(a.metros-o.metros)<19 && Math.abs(a.x-destino)<1.8);
      if (livre) {
        o.mudanca={origem:o.x,destino,tempo:0};
        o.seta.position.set(lado*.81,.79,2.15);
      }
    }
    const m=o.mudanca;
    if (!m) return;
    m.tempo+=dt;
    o.seta.visible=m.tempo<1.88 && m.tempo%.32<.19;
    o.x=T.MathUtils.lerp(m.origem,m.destino,T.MathUtils.smoothstep(m.tempo,1,1.9));
    if (m.tempo>=1.9) o.mudanca=null;
  }

  function reciclar(o,s) {
    const carro=o.tipo==='carro';
    const fila=carro?trafego:obstaculos;
    const limite=carro?nivel.carros:nivel.obstaculos;
    let ultimo=s+210;
    for (const outro of fila) {
      if (Number.isFinite(outro.metros) && outro.velocidade===o.velocidade) ultimo=Math.max(ultimo,outro.metros);
    }
    const total=carro ? (o.velocidade<0?nivel.contramao:nivel.carros-nivel.contramao) : limite;
    const metros=ultimo+(fim+16)/total;
    let pista=carro ? (o.velocidade<0?-1:faixaCarro()) : sortearFaixa();
    if (!carro && rampas.some(r=>Math.abs(r.metros-metros)<60)) pista=-1;
    colocar(o,metros,pista,o.velocidade);
  }
  function avancarSalto(moto,metros,x,ritmo,dt) {
    if (moto.caindo) return false;
    const rampa=rampas.find(r=>metros>=r.metros-RAMPA.tamanho && metros<r.metros &&
      Math.abs(r.x-x)<RAMPA.largura*.5);
    return moto.atualizarSalto(dt,metros,rampa,ritmo);
  }

  // Mesma caixa para os 17 pilotos. A roda dianteira alinhada à carroceria
  // bate de frente. Só a ponta do guidão ou um toque na porta são raspões.
  function contatoCarro(metros,x,alturaMoto,velocidade,dt,empurrado=false) {
    let lateral=null;
    for (const carro of objetos) {
      if (carro.tipo!=='carro' || carro.atingido || alturaMoto>=carro.alto) continue;
      const d=carro.metros-metros, dx=x-carro.x;
      if (Math.abs(d)>carro.raio || Math.abs(dx)>=carro.largura) continue;
      // Recupera a face de entrada mesmo a 350 km/h contra o trânsito.
      const antes=d+(velocidade-carro.velocidade)*dt;
      const dianteira=antes>=carro.raio || d>=2.05 || (d>=0 && Math.abs(dx)<.77);
      const lado=Math.sign(dx) || (x>0 ? -1 : 1);
      if (dianteira && (Math.abs(dx)<=1 || empurrado)) {
        carro.podeMudar=false;
        carro.mudanca=null;
        carro.seta.visible=false;
        return {carro,lado,direto:true};
      }
      lateral={carro,lado,direto:false};
    }
    return lateral;
  }

  function atualizar(s,dt,moto,escuro=0) {
    noite=escuro;
    curvas=moto?T.MathUtils.damp(curvas,nivel.curvas,1.4,dt):1;
    relevo=moto?T.MathUtils.damp(relevo,nivel.relevo,1.4,dt):1;
    asfaltoBase.color.setRGB(1-.68*noite,1-.63*noite,1-.5*noite);
    luzCarro.color.setScalar(1+noite*2.5);
    piso(s);
    for (let i=0;i<laterais.length;i++) {
      const d=(i*P.trecho-s%(P.trechos*P.trecho)+P.trechos*P.trecho+12)%(P.trechos*P.trecho)-12;
      laterais[i].position.set(centro(s,d),altura(s,d),-d);
      laterais[i].visible=d<fim;
    }
    for (const r of rampas) {
      if (r.metros<s-80) {
        const ultima=Math.max(rampas[0].metros,rampas[1].metros);
        agendarRampa(r,ultima+nivel.intervaloRampa*(.87+.26*Math.random()));
      }
      const d=r.metros-s;
      if (moto && r.fechado && d<fim) fecharTrecho(r,s);
      r.modelo.visible=!!moto && d<fim && d>-10;
      if (r.modelo.visible) posicionar(r.modelo,s,d,r.x);
    }
    if (!moto) {
      for (const o of objetos) o.modelo.visible=false;
      for (const item of itens) item.raiz.visible=false;
      return false;
    }
    const pousou=avancarSalto(moto,s,moto.raiz.position.x,moto.velocidade,dt);
    moto.iluminar(noite);
    atualizarItens(s,dt,moto);
    let impacto=false;
    let ejecao=null, raspao=null;
    if (teste?.parent) {
      const dados=teste.userData;
      dados.metros+=13*dt;
      posicionar(teste,s,dados.metros-s,dados.x);
      if (!moto.caindo) teste.removeFromParent();
    }
    for (const o of objetos) {
      o.metros+=dt*o.velocidade;
      let d=o.metros-s;
      if (d < -14 && !o.comboio) {
        reciclar(o,s);
        d=o.metros-s;
      }
      o.modelo.visible=d<fim && d>-14 && !o.atingido;
      if (!o.modelo.visible) continue;
      if (o.velocidade>0) trocarFaixa(o,d,dt);
      posicionar(o.modelo,s,d,o.x);
      if (o.velocidade<0) o.modelo.rotation.y+=Math.PI;
    }
    if (!moto.caindo && !moto.invencivel && !moto.quedaTrilho) {
      const velocidade=moto.velocidade;
      const contato=contatoCarro(s,moto.raiz.position.x,moto.altura,velocidade,dt);
      if (contato?.direto) {
        const {carro,lado}=contato;
        // Mantém a malha e a caixa do Cannon na posição do primeiro impacto.
        carro.metros=s+carro.raio;
        posicionar(carro.modelo,s,carro.raio,carro.x);
        if (carro.velocidade<0) carro.modelo.rotation.y+=Math.PI;
        moto.baterNoCarro();
        impacto=true;
        ejecao={tipo:'carro',velocidade,lado,
          carro:{x:carro.x,z:-carro.raio,velocidade:carro.velocidade}};
      } else if (contato) {
        if (moto.rasparCarro(contato.lado)) raspao=contato;
      } else {
        // Uma colisão não pode cobrar também o dano de um obstáculo sob o carro.
        for (const o of obstaculos) {
          if (o.atingido || moto.altura>=o.alto || Math.abs(o.metros-s)>=o.raio ||
              Math.abs(o.x-moto.raiz.position.x)>=o.largura) continue;
          if (o.tipo==='cavalete') impacto=moto.colidir() || impacto;
          else moto.obstaculo(o.tipo);
          o.atingido=true;
          o.modelo.visible=false;
        }
      }
    }
    return {impacto,pousou,ejecao,raspao};
  }
  return {
    atualizar, reiniciar, objetos, definirNivel, avancarSalto, posicionar, carroTeste, contatoCarro,
    get nivel() { return nivel; }, get noite() { return noite; },
    curva: s => T.MathUtils.clamp(centro(s,42)/2.45,-1,1),
    direcao: s => curvas*(15/83*Math.cos(s/83-.85)+6/51*Math.cos(s/51+2.9))
  };
}
