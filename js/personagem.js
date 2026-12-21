import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { AMIGOS } from './config.js';
import { criarArma, criarParticulas } from './armas.js';

// Metros a partir do banco e graus em relação à pose de origem.
// Os alvos fixos só são usados pela moto reserva.
export const AJUSTES = {
  altura: 2.08, escala: 1, offsetPosicao: [0, .18, .048],
  quadril: -15, tronco: -50, cabeca: 6,
  pulso: [.43, .19, -.485], tornozelo: [.419, -.4, .16],
  cotovelo: [1, -.45, .82], joelho: [.55, .06, -1]
};

// Vetores indicam a direção de dobra, espelhada para o lado esquerdo.
export const POSTURAS = {
  esportiva: { tronco:-54, quadril:-21, cabeca:4, cotovelo:[.65,-.74,1], joelho:[.48,.16,-1], bota:.44 },
  motocross: { tronco:-24, quadril:-12, cabeca:2, cotovelo:[1.3,-.22,.76], joelho:[.44,.12,-1], bota:.32 },
  chopper:   { tronco:-7, quadril:-6, cabeca:0, cotovelo:[.48,-1,.44], joelho:[.54,.54,-1], bota:.21 },
  urbana:    { tronco:-19, quadril:-10, cabeca:2, cotovelo:[.68,-.95,.6], joelho:[.48,.14,-1], bota:.3 },
  vespa:     { tronco:-6, quadril:-5, cabeca:0, cotovelo:[.52,-.88,.51], joelho:[.27,.28,-1], bota:.64 }
};

const A = AJUSTES;
const rad = T.MathUtils.degToRad;
const V = T.Vector3, Q = T.Quaternion;
const suavizar = x => T.MathUtils.smoothstep(x,0,1);

// Normaliza prefixos de armaduras e aceita nomes como LeftArm, upper_arm.L e DEF-thigh.R.
function localizarOssos(modelo) {
  const ossos = [];
  modelo.traverse(o => { if (o.isBone) ossos.push(o); });
  console.log('Ossos encontrados (' + ossos.length + '):', ossos.map(o => o.name));
  const normalizar = s => s.toLowerCase().replace(/[^a-z0-9]/g,'')
    .replace(/^(?:armature|rig(?!ht)|def|org|mixamorig\d*)+/,'');
  const indice = new Map(ossos.map(o => [normalizar(o.name),o]));
  function buscar(nomes, lado = '') {
    const prefixos = lado ? [lado,lado[0]] : [''];
    for (const nome of nomes) {
      for (const p of prefixos) {
        const osso = indice.get(p+nome) || indice.get(nome+p);
        if (osso) return osso;
      }
    }
  }
  function necessario(nomes, lado) {
    const o = buscar(nomes,lado);
    if (!o) throw new Error('Osso ausente: ' + (lado || '') + ' ' + nomes[0]);
    return o;
  }
  const membros = ['left','right'].map((lado,i) => ({
    sinal: i ? 1 : -1,
    ombro: buscar(['shoulder','clavicle','collar'],lado),
    braco: necessario(['arm','upperarm','uparm'],lado),
    antebraco: necessario(['forearm','lowerarm'],lado),
    mao: necessario(['hand','wrist'],lado),
    dedo: buscar(['handindex1','index01','index1','handmiddle1'],lado),
    coxa: necessario(['upleg','thigh','upperleg'],lado),
    canela: necessario(['leg','shin','calf','lowerleg'],lado),
    pe: necessario(['foot','ankle'],lado),
    ponta: buscar(['toebase','toe','ball'],lado)
  }));
  return {
    quadril: necessario(['hips','pelvis','hip']),
    coluna: necessario(['spine','spine0','spine01']),
    meio: buscar(['spine1','spine001','spine02']),
    peito: buscar(['spine2','spine002','spine03','chest','upperchest']),
    pescoco: buscar(['neck','neck01']),
    cabeca: necessario(['head']), membros
  };
}

// Trabalhamos no espaço do quadril. Cada junta guarda uma rotação relativa
// à pose original, independente dos eixos locais usados pelo exportador.
function junta(osso, anterior = null) {
  const origem = osso.getWorldPosition(new V());
  const base = osso.getWorldQuaternion(new Q());
  const inversa = osso.parent.getWorldQuaternion(new Q()).invert();
  const pos = origem.clone(), giro = new Q(), euler = new T.Euler();
  const elo = anterior && origem.clone().sub(anterior.origem);
  function posicionar() {
    if (anterior) pos.copy(elo).applyQuaternion(anterior.giro).add(anterior.pos);
    return pos;
  }
  function aplicar() {
    const q = osso.quaternion;
    if (anterior) q.copy(anterior.giro).invert().multiply(giro);
    else q.copy(giro);
    q.premultiply(inversa).multiply(base).normalize();
  }
  function girar(x,y,z) {
    posicionar();
    giro.setFromEuler(euler.set(x,y,z,'YXZ'));
    aplicar();
  }
  return { origem, giro, base, pos, posicionar, aplicar, girar };
}

// Cinemática inversa analítica de dois segmentos. A lei dos cossenos
// determina a dobra e o vetor de referência escolhe o lado do cotovelo/joelho.
function cadeia(pai, primeiro, segundo, fim, ponta, sinal, referencia, clavicula) {
  const ombro = clavicula && junta(clavicula,pai);
  const a = junta(primeiro,ombro || pai), b = junta(segundo,a), c = junta(fim,b);
  const ab = b.origem.clone().sub(a.origem), bc = c.origem.clone().sub(b.origem);
  const l1 = ab.length(), l2 = bc.length();
  ab.normalize(); bc.normalize();
  const eixo = new V(), dobra = new V(), segmento = new V();
  const polo = new V(...referencia);
  polo.x *= sinal;
  const eixoFinal = ponta && ponta.getWorldPosition(new V()).sub(c.origem);
  const tamanho = eixoFinal?.length() || 0;
  eixoFinal?.normalize();
  const lateral = ombro && a.origem.clone().sub(ombro.origem).normalize();
  const ajuste = new Q();
  // Deixa a clavícula avançar gradualmente quando o guidão fica longe.
  function posicionar(alvo) {
    if (ombro) {
      ombro.posicionar();
      ombro.giro.copy(pai.giro);
      const distancia = a.posicionar().distanceTo(alvo);
      const avancar = T.MathUtils.clamp((distancia/(l1+l2)-.8)*2.2,0,.81);
      eixo.subVectors(alvo,ombro.pos).normalize();
      segmento.copy(lateral).applyQuaternion(pai.giro);
      ajuste.setFromUnitVectors(segmento,eixo).multiply(pai.giro);
      ombro.giro.slerp(ajuste,avancar);
      ombro.aplicar();
    }
    return a.posicionar();
  }
  const dedos = [];
  // Alguns amigos têm os dedos unidos, outros têm quatro cadeias e polegar.
  for (const dedo of fim.children.filter(o => o.isBone && /index|middle|ring|pinky/i.test(o.name))) {
    let osso = dedo, paiDedo = c;
    for (const angulo of [.42,1.38,2.22]) {
      if (!osso) break;
      paiDedo = junta(osso,paiDedo);
      dedos.push({ juntaDedo:paiDedo, angulo });
      osso = osso.children.find(filho => filho.isBone);
    }
  }
  function resolver(alvo, direcao, fechar = 0) {
    posicionar(alvo);
    eixo.subVectors(alvo,a.pos);
    const d = T.MathUtils.clamp(eixo.length(),Math.abs(l1-l2)+.001,l1+l2-.0001);
    eixo.normalize();
    const x = (l1*l1-l2*l2+d*d)/(2*d);
    const h = Math.sqrt(Math.max(0,l1*l1-x*x));
    dobra.copy(polo).addScaledVector(eixo,-polo.dot(eixo)).normalize();
    segmento.copy(eixo).multiplyScalar(x).addScaledVector(dobra,h);
    a.giro.setFromUnitVectors(ab,segmento.normalize());
    a.aplicar();
    b.posicionar();
    segmento.copy(eixo).multiplyScalar(d-x).addScaledVector(dobra,-h);
    b.giro.setFromUnitVectors(bc,segmento.normalize());
    b.aplicar();
    c.posicionar();
    if (eixoFinal) c.giro.setFromUnitVectors(eixoFinal,direcao.normalize());
    else c.giro.copy(b.giro);
    c.aplicar();
    if (dedos.length) {
      eixo.set(direcao.z,0,-direcao.x).normalize();
      for (const {juntaDedo,angulo} of dedos) {
        juntaDedo.giro.setFromAxisAngle(eixo,angulo*fechar).multiply(c.giro);
        juntaDedo.aplicar();
      }
    }
    return c.pos;
  }
  return { resolver, posicionar, inicio:a, extremidade:c, comprimento:l1+l2, tamanho };
}

function criarRastro() {
  const grupo = new T.Group();
  for (let i=0; i<3; i++) {
    const r = 1.06-i*.123;
    const arco = new T.Mesh(new T.RingGeometry(r-.074,r,24,1,-1.08+i*.13,1.08-i*.13),
      new T.MeshBasicMaterial({color:[0xfffae0,0xffbc26,0xff6015][i],
        side:T.DoubleSide, transparent:true, depthWrite:false}));
    arco.rotation.x = Math.PI/2+.41;
    grupo.add(arco);
  }
  grupo.visible = false;
  return grupo;
}

function preparar(modelo, ossos) {
  const corpo = new T.Group();
  corpo.name = 'Piloto';
  corpo.add(modelo);
  corpo.updateMatrixWorld(true);
  const altura = new T.Box3().setFromObject(modelo,true).getSize(new V()).y;
  if (!(altura > 0)) throw new Error('Altura inválida no modelo do piloto.');
  modelo.scale.multiplyScalar(A.altura*A.escala/altura);
  // O eixo lateral do esqueleto alinha a frente do personagem com -Z.
  const [esq,dir] = ossos.membros;
  const lateral = dir.braco.getWorldPosition(new V()).sub(esq.braco.getWorldPosition(new V()));
  modelo.rotateY(Math.atan2(lateral.z,lateral.x));
  modelo.position.sub(ossos.quadril.getWorldPosition(new V()));
  corpo.updateMatrixWorld(true);
  modelo.traverse(o => {
    // A pose muda a cada quadro e o jogador permanece perto da câmera.
    if (!o.isSkinnedMesh) return;
    o.frustumCulled = false;
    // O arquivo veio com metalicidade máxima. Use iluminação difusa na pele
    // e tecido, com preenchimento da própria textura nas áreas de sombra.
    const materiais = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of materiais) {
      if (!mat.isMeshStandardMaterial) continue;
      mat.metalness = 0;
      mat.roughness = .87;
      mat.emissiveMap = mat.map;
      mat.emissive.setScalar(.24);
    }
  });
  return corpo;
}

const draco = new DRACOLoader().setDecoderPath(
  'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
const loader = new GLTFLoader().setDRACOLoader(draco);
const modelos = new Map();

// Uma requisição por URL, inclusive para modelos ausentes. Cada cópia tem
// esqueleto próprio para que dois amigos nunca movimentem os mesmos ossos.
async function carregarModelo(arquivo) {
  const inicio = Math.max(0,AMIGOS.findIndex(a => a.arquivoGlb === arquivo));
  for (let i=0;i<AMIGOS.length;i++) {
    const caminho = i ? AMIGOS[(inicio+i)%AMIGOS.length].arquivoGlb : arquivo;
    if (!modelos.has(caminho)) {
      modelos.set(caminho,loader.loadAsync(caminho).catch(() => {
        console.warn('Modelo indisponível, tentando o próximo:',caminho);
        return null;
      }));
    }
    const glb = await modelos.get(caminho);
    if (glb) return clone(glb.scene);
  }
  throw new Error('Nenhum modelo disponível em assets/personagens.');
}

// Mede a sola sobre a área de cada pedal uma única vez, na montagem.
// Os alvos ficam no espaço do banco, inclusive quando a moto está girada.
function apoiarNosPedais(modelo,banco,partes) {
  const ateBanco = banco.matrixWorld.clone().invert();
  const local = new T.Matrix4(), ponto = new V();
  const folgas = [Infinity,Infinity];
  modelo.traverse(malha => {
    if (!malha.isSkinnedMesh) return;
    local.multiplyMatrices(ateBanco,malha.matrixWorld);
    for (let j=0;j<malha.geometry.attributes.position.count;j++) {
      malha.getVertexPosition(j,ponto).applyMatrix4(local);
      const i = ponto.x<0 ? 0 : 1;
      const pedal = banco.userData.lados[i].pe;
      if (Math.abs(ponto.x-pedal.x)<.07 && Math.abs(ponto.z-pedal.z)<.044) {
        folgas[i] = Math.min(folgas[i],ponto.y-pedal.y);
      }
    }
  });
  folgas.forEach((folga,i) => {
    if (Math.abs(folga)<.05) partes[i].tornozelo.y -= folga;
  });
}

export async function carregarPersonagem(arquivo, banco, cena) {
  const modelo = await carregarModelo(arquivo);
  const o = localizarOssos(modelo);
  const corpo = preparar(modelo,o);
  const quadril = junta(o.quadril);
  const coluna = junta(o.coluna,quadril);
  const meio = o.meio && junta(o.meio,coluna);
  const peito = o.peito && junta(o.peito,meio || coluna);
  const topo = peito || meio || coluna;
  const pescoco = o.pescoco && junta(o.pescoco,topo);
  const cabeca = junta(o.cabeca,pescoco || topo);
  const {modelo:ficha,lados} = banco.userData;
  const pose = ficha ? POSTURAS[ficha.categoria] : A;
  const offset = new V(...A.offsetPosicao);
  const partes = o.membros.map((m,i) => {
    const s = m.sinal;
    const espelhar = valores => new V(s*valores[0],valores[1],valores[2]).sub(offset);
    const braco = cadeia(topo,m.braco,m.antebraco,m.mao,m.dedo,s,pose.cotovelo,m.ombro);
    const perna = cadeia(quadril,m.coxa,m.canela,m.pe,m.ponta,s,pose.joelho);
    const pulso = espelhar(A.pulso), tornozelo = espelhar(A.tornozelo);
    if (lados) {
      // As referências no GLB ficam na palma e na sola, os ossos no pulso
      // e tornozelo. A compensação varia com o tamanho da mão e do pé.
      const palma = T.MathUtils.clamp(braco.tamanho*.79,.073,.125);
      pulso.copy(lados[i].mao).add(new V(-s*.01,.032,palma));
      tornozelo.copy(lados[i].pe);
      if (pose===POSTURAS.vespa) tornozelo.add(new V(s*.012,perna.tamanho*.62,.084));
      else tornozelo.add(new V(s*.018,perna.tamanho*.4,perna.tamanho*.31));
    }
    return {
      s, mao:m.mao, escalaMao: m.mao.getWorldScale(new V()).x, pulso, tornozelo, braco, perna
    };
  });
  function inclinarTronco(flexao,torcao,inclinar) {
    quadril.girar(rad(pose.quadril),0,0);
    coluna.girar(flexao*.78,torcao*.42,inclinar*.55);
    meio?.girar(flexao*.91,torcao*.72,inclinar*.76);
    peito?.girar(flexao,torcao,inclinar);
  }
  let tronco = pose.tronco + (ficha?.ajusteTronco || 0);
  let balanco = 1;
  if (lados) {
    const perna = partes[0].perna;
    offset.set(0, .106*perna.comprimento-perna.inicio.origem.y, 0);
    for (const p of partes) {
      p.pulso.sub(offset);
      p.tornozelo.sub(offset);
    }
    if (pose===POSTURAS.vespa) {
      // O pedal direito está mais baixo. Compensa o alcance dos pilotos de
      // pernas curtas na cópia do esqueleto, sem deslocar o quadril do banco.
      const giro = new Q().setFromAxisAngle(new V(1,0,0),rad(pose.quadril));
      const fator = Math.max(1,...partes.map(p => {
        const inicio = p.perna.inicio.origem.clone().applyQuaternion(giro);
        return inicio.distanceTo(p.tornozelo)/(.98*p.perna.comprimento);
      }));
      if (fator>1) o.membros.forEach((m,i) => {
        m.canela.position.multiplyScalar(fator);
        m.pe.position.multiplyScalar(fator);
        partes[i].perna = cadeia(quadril,m.coxa,m.canela,m.pe,m.ponta,m.sinal,pose.joelho);
      });
    }
    // Calibração executada apenas ao montar este par piloto/moto.
    // A menor flexão que alcança as duas manoplas preserva o estilo da moto.
    function alcanca(inclinacao,torcao=0,folga=.976) {
      inclinarTronco(rad(tronco),torcao,inclinacao);
      return partes.every(({braco,pulso}) =>
        braco.posicionar(pulso).distanceTo(pulso) < braco.comprimento*folga);
    }
    while (tronco > -58 && !(alcanca(-.15) && alcanca(.15))) tronco--;
    // Reserva alcance para a mão de apoio durante o golpe em curva.
    // Mantém o movimento integral do braço ou da perna que ataca.
    function apoia(s) {
      const limite = s*(.132+.16*balanco);
      return alcanca(limite,s*.36*balanco,.99) && alcanca(limite,-s*.13*balanco,.99);
    }
    while (balanco > 0 && !(apoia(1) && apoia(-1))) balanco = Math.max(0,balanco-.1);
  }
  const rastro = criarRastro();
  let particulas;
  const armas = new Map();
  const ponto = new V(), inversaMao = new Q(), orientacao = new Q();
  let arma = null, ladoArma = 1;
  corpo.add(rastro);

  function equipar(tipo,coletou=true) {
    arma?.removeFromParent();
    arma = null;
    rastro.visible = false;
    if (!tipo) return;
    if (coletou) particulas ??= criarParticulas(cena);
    if (!armas.has(tipo)) armas.set(tipo,criarArma(tipo));
    arma = armas.get(tipo);
    ladoArma = 1;
    // Atualiza a pose já no quadro da coleta.
    atualizar(0,curva,null);
    if (coletou) particulas.emitir(arma.getWorldPosition(ponto),0x30ffe6);
  }
  function quebrar(cor) {
    if (arma) particulas.emitir(arma.getWorldPosition(ponto),cor);
  }

  // Compensa a orientação de repouso e a escala do GLB. O cabo é filho
  // direto do osso e permanece na palma mesmo com a moto inclinada.
  function empunhar(parte, intensidade, angulo) {
    const {mao,braco,escalaMao,s} = parte;
    if (arma.parent !== mao) mao.add(arma);
    const juntaMao = braco.extremidade;
    inversaMao.copy(juntaMao.giro).multiply(juntaMao.base).invert();
    const tamanho = T.MathUtils.lerp(1,alcance,intensidade);
    const inclinacao = T.MathUtils.lerp(.99,-.1,intensidade);
    orientacao.setFromEuler(euler.set(0,-s*angulo,s*inclinacao,'YXZ'));
    arma.quaternion.copy(inversaMao).multiply(orientacao);
    arma.position.copy(direcao).multiplyScalar(.09/escalaMao).applyQuaternion(inversaMao);
    arma.scale.set(s*tamanho,1,tamanho).divideScalar(escalaMao);
    arma.visible = !queda;
    if (intensidade > 0) {
      rastro.position.copy(juntaMao.pos).addScaledVector(direcao,.09);
      rastro.quaternion.copy(orientacao);
      rastro.scale.set(s*tamanho,1,tamanho);
    }
  }
  const alvo = new V(), direcao = new V(), destino = new V();
  const euler = new T.Euler();
  let relogio=0, curva=0, queda=null, alcance=1;

  function montar() {
    queda?.liberar();
    queda=null;
    banco.add(corpo);
    corpo.visible=true;
    corpo.position.copy(offset);
    corpo.quaternion.identity();
    corpo.scale.setScalar(1);
    rastro.visible=false;
    relogio=curva=0;
    // A cinemática de pilotagem reescreve todas as juntas simuladas.
    atualizar(0,0,null);
  }
  function cair(fisica,evento) {
    if (queda) return;
    rastro.visible=false;
    particulas?.limpar();
    if (arma) arma.visible=false;
    queda=fisica.ativar(corpo,o,evento);
  }

  function atualizar(dt,inclinacao,ataque) {
    if (queda) return;
    particulas?.atualizar(dt);
    const { lado = 0, fase = 0, tipo } = ataque || {};
    const chute = tipo === 'chute';
    const soco = tipo === 'soco';
    if (tipo === 'arma') ladoArma = lado;
    relogio += dt;
    curva = T.MathUtils.damp(curva,inclinacao,9,dt);
    const golpe = suavizar(fase/.36)*suavizar((1-fase)/.44);
    const vibracao = .009*Math.sin(relogio*31) + .013*Math.sin(relogio*4);
    // Guidões largos deixam menos folga para deslocar o peito nas curvas.
    const inclinar = curva*(ficha?.categoria === 'vespa' ? .13 : .18) + vibracao - lado*golpe*.16*balanco;
    const flexao = rad(tronco) + vibracao;
    const torcao = lado*golpe*(chute ? .13 : soco ? -.27 : -.36)*balanco;
    inclinarTronco(flexao,torcao,inclinar);
    pescoco?.girar(flexao*.42,torcao,inclinar);
    cabeca.girar(rad(pose.cabeca)+vibracao*1.5,torcao*1.36,inclinar*.55);
    rastro.visible = false;

    for (const parte of partes) {
      const {s,perna,braco,pulso,tornozelo} = parte;
      const ataca = lado === s && golpe > 0;
      const segura = arma && ladoArma === s;
      alvo.copy(tornozelo);
      direcao.set(s*.1,-(pose.bota ?? .52),-1);
      if (chute && ataca) {
        // Levanta o joelho antes de estender a perna e recolhe pelo mesmo arco.
        const dobra = Math.sin(Math.PI*golpe);
        alvo.lerp(destino.set(s*1.09,.013,-.105),golpe);
        alvo.y += dobra*.14;
        alvo.z -= dobra*.22;
        direcao.lerp(destino.set(s,-.05,-.32),golpe);
      }
      const pe = perna.resolver(alvo,direcao);
      alvo.copy(pulso);
      direcao.set(s*.08,-.32,-1);
      let angulo = .44;
      if (segura) {
        alvo.set(s*.53,.26,-.14);
        direcao.set(s*.66,.42,-.21);
      }
      if (ataca && !chute) {
        const ombro = braco.posicionar(pulso);
        const arco = soco ? -.06 : -.95 + 1.85*suavizar((fase-.08)/.75);
        angulo = T.MathUtils.lerp(angulo,arco,golpe);
        destino.set(s*Math.cos(arco),soco ? .02 : -.16,Math.sin(arco));
        alvo.lerp(destino.multiplyScalar(braco.comprimento*.986).add(ombro),golpe);
        direcao.lerp(destino.set(s*Math.cos(arco),soco ? .02 : -.14,Math.sin(arco)),golpe);
      }
      const mao = braco.resolver(alvo,direcao,soco && ataca ? 1+golpe*.62 : 1);
      if (segura) empunhar(parte,ataca ? golpe : 0,angulo);
      if (ataca && !segura) {
        const tamanho = chute ? .52 : .31;
        rastro.position.copy(chute ? pe : mao);
        rastro.position.x -= s*(tamanho-(chute ? .37 : .2));
        rastro.rotation.set(0,0,s*(chute ? .08 : .16));
        rastro.scale.set(s*tamanho,tamanho,tamanho);
      }
      if (ataca) {
        rastro.visible = golpe > .26;
        for (const arco of rastro.children) arco.material.opacity = golpe*.93;
      }
    }
  }
  function reiniciar() {
    equipar(null);
    particulas?.limpar();
    montar();
  }
  reiniciar();
  // Atualiza também a matriz de bind da malha antes de medir o topo da cabeça.
  banco.updateWorldMatrix(true,false);
  corpo.updateMatrixWorld(true);
  if (pose===POSTURAS.vespa) {
    apoiarNosPedais(modelo,banco,partes);
    atualizar(0,0,null);
    corpo.updateMatrixWorld(true);
  }
  const altura = new T.Box3().setFromObject(modelo,true).max.y;
  return { corpo, altura, atualizar, reiniciar, equipar, quebrar, cair, montar, get caindo() { return !!queda; },
    get focoQueda() { return queda?.foco; },
    descartar() {
      queda?.liberar();
      corpo.removeFromParent();
      particulas?.descartar();
      modelo.traverse(obj => obj.skeleton?.dispose());
      for (const arco of rastro.children) {
        arco.geometry.dispose();
        arco.material.dispose();
      }
    },
    enquadrar(aspecto) { alcance = T.MathUtils.clamp(aspecto*1.44,.5,1); } };
}
