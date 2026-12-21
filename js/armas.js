import * as T from 'three';
import { ARMAS } from './config.js';
import { formas } from './formas.js';

// Todas as peças apontam para +X e têm a origem no centro da empunhadura.
// Reutilizamos a mesma geometria na mão e nas cópias flutuantes da pista.
const modelos = new Map();
const ferro = 0x39384d, aco = 0xb9cce0, luz = 0xf8f9ff, couro = 0x271b30;
function construir(tipo) {
  const f = formas();
  const haste = (cor,x1,x2,r,r2=r) => f.tubo(cor,[x1,0,0],[x2,0,0],r,r2,14);
  switch (tipo) {
    case 'bastao':
      haste(0xcd772c,-.16,-.111,.063,.051);
      haste(couro,-.115,.217,.04);
      for (let i=0;i<9;i++) {
        f.incluir(new T.TorusGeometry(.039,.006,5,14),0xa46a49,-.091+i*.035,0,0,.14,1.42,0);
      }
      haste(0xffbc60,.21,.68,.042,.084);
      haste(0xffcf84,.68,1.024,.084,.088);
      haste(0xc15224,.69,.714,.086);
      haste(0xc15224,.74,.752,.087);
      f.oval(0xf9ae51,1.025,0,0,.038,.088,.088);
      break;
    case 'cabra': {
      const vermelho = 0xe02733;
      haste(ferro,-.17,.16,.039);
      haste(vermelho,.16,.803,.044);
      haste(aco,.17,.207,.046);
      f.caixa(aco,-.183,-.012,0,.09,.042,.085,0,0,.34);
      f.incluir(new T.TorusGeometry(.115,.044,8,14,Math.PI*.89),
        vermelho,.8,-.115,0,0,0,-Math.PI*.39);
      for (const s of [-1,1]) {
        f.tubo(ferro,[.846,-.222,s*.022],[.742,-.259,s*.04],.037,.026,6);
        f.caixa(aco,.713,-.267,s*.042,.092,.021,.053,0,0,.3);
      }
      break;
    }
    case 'chave':
      f.caixa(0x8795b2,.34,0,0,.89,.125,.074);
      f.incluir(new T.TorusGeometry(.066,.029,8,16),aco,-.124,0,0);
      for (const s of [-1,1]) {
        f.caixa(0x596886,.337,0,s*.04,.63,.055,.01);
        f.caixa(luz,.34,s*.052,0,.76,.016,.086);
      }
      f.tubo(aco,[.698,0,-.065],[.698,0,.065],.161,.161,8);
      f.caixa(aco,.809,-.126,0,.338,.093,.135,0,0,.032);
      f.caixa(luz,.809,.118,0,.308,.083,.135,0,0,-.05);
      f.caixa(ferro,.753,0,0,.085,.19,.14);
      f.caixa(aco,.76,0,0,.083,.151,.145);
      for (let i=0;i<6;i++) f.tubo(i%2?ferro:aco,[.667,-.074+i*.026,0],[.667,-.048+i*.026,0],.077);
      break;
    case 'caibro':
      f.caixa(0xb45a27,.49,0,0,1.37,.14,.109);
      f.caixa(0xffb262,.492,.067,0,1.37,.02,.11);
      for (let i=0;i<7;i++) {
        const y = .016*i-.051;
        for (const s of [-1,1]) f.caixa(i%2?0xda883e:0x843c23,.26+i*.092,y,s*.055,
          .53+Math.sin(i)*.26,.007,.003,0,0,Math.sin(i)*.022);
        f.caixa(i%2?0xe59a4f:0xbc6a37,1.155,y,0,.067+.055*Math.cos(i),.018,.11);
      }
      for (const x of [.22,1.02]) f.tubo(ferro,[x,.02,-.06],[x,.02,.06],.023);
      break;
    default: throw new Error('Arma desconhecida: '+tipo);
  }
  const metal = tipo==='chave' || tipo==='cabra';
  const modelo = f.malha(new T.MeshPhongMaterial({
    vertexColors:true, specular:metal ? 0xd5e6ff : 0x432b17, shininess:metal ? 48 : 12
  }));
  modelo.name = ARMAS[tipo].nome;
  return modelo;
}
export function criarArma(tipo) {
  if (!modelos.has(tipo)) modelos.set(tipo,construir(tipo));
  return modelos.get(tipo).clone();
}

// Uma textura radial com dois aros e brilho difuso. Toda a aura ocupa um plano.
function texturaAura() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128,128,0,128,128,128);
  g.addColorStop(0,'#21fffab0');
  g.addColorStop(.51,'#12b9ff55');
  g.addColorStop(.7,'#00ffcdb0');
  g.addColorStop(.735,'#ffffff');
  g.addColorStop(.78,'#20eaffaa');
  g.addColorStop(1,'#00faff00');
  ctx.fillStyle = g;
  ctx.fillRect(0,0,256,256);
  ctx.strokeStyle = '#adfff7';
  ctx.lineWidth = 4;
  ctx.setLineDash([27,12]);
  ctx.beginPath();
  ctx.arc(128,128,108,0,Math.PI*2);
  ctx.stroke();
  const mapa = new T.CanvasTexture(c);
  mapa.colorSpace = T.SRGBColorSpace;
  return mapa;
}

export function criarColetavel() {
  const raiz = new T.Group(), giro = new T.Group();
  const anel = new T.Mesh(new T.PlaneGeometry(2.64,2.64),new T.MeshBasicMaterial({
    map:texturaAura(), blending:T.AdditiveBlending, transparent:true, depthWrite:false
  }));
  anel.rotation.x = -Math.PI/2;
  anel.position.y = .03;
  const brilho = new T.Mesh(new T.CylinderGeometry(.82,.94,1.72,20,1,true),
    new T.MeshBasicMaterial({color:0x25ffdd,transparent:true,opacity:.105,depthWrite:false,blending:T.AdditiveBlending}));
  brilho.position.y = .86;
  raiz.add(anel,brilho,giro);
  const opcoes = Object.keys(ARMAS);
  const modelos = opcoes.map(tipo => {
    const m = criarArma(tipo);
    m.rotation.z = .88;
    m.scale.setScalar(1.42);
    m.position.set(-.36,-.43,0);
    giro.add(m);
    return m;
  });
  let tipo;
  function sortear() {
    const i = Math.floor(Math.random()*opcoes.length);
    tipo = opcoes[i];
    modelos.forEach((m,j) => m.visible = j===i);
  }
  function animar(t) {
    giro.position.y = 1.12+Math.sin(t*4)*.108;
    giro.rotation.y = t*2.65;
    anel.rotation.z = t;
    anel.scale.setScalar(1+.064*Math.sin(t*6));
  }
  return { raiz, animar, sortear, get tipo() { return tipo; } };
}

// Um lote de fragmentos reutilizado para coleta e quebra. As posições
// são calculadas a partir da origem do evento, sem criar objetos por quadro.
export function criarParticulas(cena) {
  const total = 22;
  const lote = new T.InstancedMesh(new T.BoxGeometry(1,1,1),
    new T.MeshBasicMaterial(),total);
  lote.visible = false;
  lote.frustumCulled = false;
  cena.add(lote);
  const centro = new T.Vector3(), peca = new T.Object3D(), tinta = new T.Color();
  let idade = 0;
  function emitir(pos,cor) {
    centro.copy(pos);
    idade = 0;
    for (let i=0;i<total;i++) lote.setColorAt(i,tinta.setHex(i%3 ? cor : 0xfff5cb));
    lote.instanceColor.needsUpdate = true;
    lote.visible = true;
    atualizar(0);
  }
  function atualizar(dt) {
    if (!lote.visible) return;
    idade += dt;
    const escala = Math.max(0,1-idade/.48);
    if (!escala) { lote.visible = false; return; }
    for (let i=0;i<total;i++) {
      const a = i*2.4, r = idade*(1.5+i%5);
      peca.position.set(centro.x+r*Math.cos(a), centro.y+idade*(i%7-1-7*idade),
        centro.z+r*Math.sin(a)+idade*1.8);
      peca.rotation.set(a+idade*8,a,idade*14);
      peca.scale.set(.05*escala,.156*escala,.042*escala);
      peca.updateMatrix();
      lote.setMatrixAt(i,peca.matrix);
    }
    lote.instanceMatrix.needsUpdate = true;
  }
  return { emitir, atualizar, limpar() { lote.visible = false; },
    descartar() {
      lote.removeFromParent();
      lote.dispose();
      lote.geometry.dispose();
      lote.material.dispose();
    }
  };
}
