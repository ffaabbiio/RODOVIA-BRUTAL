import * as C from 'cannon-es';
import * as T from 'three';
import { PISTA } from './config.js';
import { sombra } from './formas.js';

const V = T.Vector3, Q = T.Quaternion;
const Y = new V(0,1,0);
const vetor = v => new C.Vec3(v.x,v.y,v.z);
const giro = q => new C.Quaternion(q.x,q.y,q.z,q.w);
const limite = PISTA.faixas*PISTA.larguraFaixa/2 + PISTA.acostamento + .14;
const MAX_ATIVOS = 3;

// O Cannon escolhe tangentes locais arbitrárias para medir a torção. Em GLBs
// espelhados elas podem apontar em sentidos opostos já no primeiro quadro.
// Usamos a mesma referência mundial nos dois lados da junta na pose de impacto.
class Junta extends C.ConeTwistConstraint {
  constructor(a,b,pivo,eixoA,eixoB,angulo,torcao) {
    const ponto=vetor(pivo);
    super(a,b,{
      pivotA:a.pointToLocalFrame(ponto), pivotB:b.pointToLocalFrame(ponto),
      axisA:a.vectorToLocalFrame(vetor(eixoA)), axisB:b.vectorToLocalFrame(vetor(eixoB)),
      angle:angulo, twistAngle:torcao, collideConnected:false
    });
    const normal=new V().crossVectors(eixoA,eixoB);
    if (normal.lengthSq()<1e-6) normal.crossVectors(eixoA,Math.abs(eixoA.y)<.9?Y:new V(1,0,0));
    const ref=vetor(normal.normalize());
    this.refA=a.vectorToLocalFrame(ref);
    this.refB=b.vectorToLocalFrame(ref);
  }
  update() {
    super.update();
    this.bodyA.vectorToWorldFrame(this.refA,this.twistEquation.axisA);
    this.bodyB.vectorToWorldFrame(this.refB,this.twistEquation.axisB);
  }
}

export function criarRagdolls(cena) {
  const mundo=new C.World({gravity:new C.Vec3(0,-22,0)});
  mundo.solver.iterations=14;
  const ativos=new Set();
  const sombras=Array.from({length:MAX_ATIVOS},()=>sombra(1.75,2.1));
  const pele=new C.Material(), asfalto=new C.Material(), metal=new C.Material();
  mundo.addContactMaterial(new C.ContactMaterial(pele,asfalto,{friction:.54,restitution:.19}));
  mundo.addContactMaterial(new C.ContactMaterial(pele,metal,{friction:.24,restitution:.45}));
  function plano(x,angulo,material) {
    const b=new C.Body({mass:0,material,shape:new C.Plane(),position:new C.Vec3(x,0,0)});
    b.quaternion.setFromEuler(x ? 0 : -Math.PI/2,angulo,0);
    mundo.addBody(b);
  }
  plano(0,0,asfalto);
  plano(-limite,Math.PI/2,metal);
  plano(limite,-Math.PI/2,metal);

  // Corrige a folga residual após impactos rápidos sem elevar o número
  // de iterações do solver. As juntas estão ordenadas da raiz às pontas.
  const a=new C.Vec3(), b=new C.Vec3();
  mundo.addEventListener('postStep',()=>{
    for (const j of mundo.constraints) {
      j.bodyA.pointToWorldFrame(j.pivotA,a);
      j.bodyB.pointToWorldFrame(j.pivotB,b);
      a.vsub(b,a);
      j.bodyB.position.vadd(a,j.bodyB.position);
      j.bodyB.aabbNeedsUpdate=true;
    }
  });

  function remover(q) {
    if (!ativos.delete(q)) return;
    for (const j of q.juntas) mundo.removeConstraint(j);
    for (const p of q.pecas) mundo.removeBody(p.b);
    if (q.carro) mundo.removeBody(q.carro);
    q.pecas.length=q.juntas.length=0;
    q.carro=null;
    q.sombra.removeFromParent();
    q.corpo.visible=false;
    if (!ativos.size) mundo.accumulator=0;
  }

  function ativar(corpo,o,evento) {
    if (ativos.size===MAX_ATIVOS) {
      // O piloto local conserva a câmera. O rival mais antigo continua
      // contando o tempo de recuperação, sem custo físico ou de desenho.
      const rivais=[...ativos].filter(q=>!q.jogador);
      remover(rivais.find(q=>!q.credito) || rivais[0]);
    }
    let grupo=2;
    while ([...ativos].some(q=>q.grupo===grupo)) grupo*=2;
    cena.attach(corpo);
    corpo.updateWorldMatrix(true,true);
    const {lado,velocidade,carro,jogador,tipo}=evento;
    const frontal=!!carro;
    const lateral=tipo==='chute'?10.8:tipo==='arma'?9.8:tipo==='trilho'?8.6:6.5;
    const q={corpo,jogador,grupo,credito:evento.credito,pecas:[],juntas:[],foco:new V(),tempo:0,avanco:0,
      liberar:()=>remover(q)};
    q.sombra=sombras.find(s=>!s.parent);
    cena.add(q.sombra);
    // Os eixos longitudinais são locais a cada impacto. A filtragem isola
    // cada conjunto do próprio esqueleto e dos carros de outras quedas.
    const frente=frontal ? 9+velocidade*.31 : jogador ? velocidade*.26 : Math.min(velocidade,15);
    q.inercia=jogador ? 0 : Math.max(0,velocidade-frente);
    const impulso=new V(lado*(frontal?3.45:lateral),frontal?4.9+velocidade*.05:4.1,-frente);
    const giroInicial=new V(frontal?-(5.9+velocidade*.027):-2.4,Math.random()*3-1.5,
      -lado*(frontal?1.4:4.4+Math.random()*2));
    // Retira o deslocamento da curva e do aclive uma vez na ejeção.
    // A sincronização o reaplica em função da posição atual sobre a pista.
    const origem=new V(evento.origemPista?.x ?? 0,evento.origemPista?.y ?? 0,0);
    const pos=osso=>osso.getWorldPosition(new V()).sub(origem);
    const quadril=pos(o.quadril);
    q.foco.copy(quadril).add(origem);
    q.offsetRaiz=corpo.position.clone().sub(q.foco);

    // A caixa é centrada no segmento. O pivô do osso fica na extremidade.
    // O offset angular conserva a orientação original de cada exportador.
    function peca(osso,fim,massa,largura,espessura,extra=0) {
      const inicio=pos(osso), eixo=fim.clone().sub(inicio);
      const comprimento=eixo.length();
      eixo.normalize();
      const centro=inicio.clone().lerp(fim,.5);
      const rot=new Q().setFromUnitVectors(Y,eixo);
      const inv=rot.clone().invert();
      const v=new V().crossVectors(giroInicial,centro.clone().sub(quadril)).add(impulso);
      const b=new C.Body({mass:massa,material:pele,
        shape:new C.Box(new C.Vec3(largura,(comprimento+extra)/2,espessura)),
        position:vetor(centro),quaternion:giro(rot),velocity:vetor(v),angularVelocity:vetor(giroInicial),
        linearDamping:.12,angularDamping:.32,collisionFilterGroup:grupo,collisionFilterMask:1|16});
      const p={osso,b,eixo,inicio,offset:inv.clone().multiply(osso.getWorldQuaternion(new Q())),
        pivo:inicio.clone().sub(centro).applyQuaternion(inv)};
      mundo.addBody(b);
      q.pecas.push(p);
      return p;
    }
    function ligar(a,b,angulo,torcao,dobra=false) {
      // Joelhos e cotovelos partem com o cone centrado a meio caminho da extensão.
      const eixo=dobra ? a.eixo.clone().add(b.eixo).normalize() : b.eixo;
      q.juntas.push(new Junta(a.b,b.b,b.inicio,eixo,b.eixo,angulo,torcao));
    }

    // Dez corpos. Quadril e coluna formam um bloco, mantendo as rotações
    // relativas de Spine/Chest e das clavículas sob o controle do quadril.
    const tronco=peca(o.quadril,pos(o.pescoco || o.cabeca),27,.205,.145,.16);
    const topo=o.cabeca.children.find(f=>f.isBone && /top|end/i.test(f.name));
    const cabeca=pos(o.cabeca);
    const alto=topo ? pos(topo).sub(cabeca).normalize() : Y;
    ligar(tronco,peca(o.cabeca,cabeca.addScaledVector(alto,.305),5,.155,.16),.59,.55);
    for (const m of o.membros) {
      const braco=peca(m.braco,pos(m.antebraco),3,.075,.075);
      ligar(tronco,braco,1.55,1.12);
      ligar(braco,peca(m.antebraco,pos(m.mao),2,.066,.07,.11),1.18,.36,true);
      const coxa=peca(m.coxa,pos(m.canela),8,.108,.11);
      ligar(tronco,coxa,1.15,.65);
      ligar(coxa,peca(m.canela,pos(m.pe),4.5,.088,.092,.12),1.12,.29,true);
    }
    for (const j of q.juntas) mundo.addConstraint(j);
    if (frontal) {
      // Base e cabine compartilham um corpo cinemático e acompanham o trânsito.
      const b=q.carro=new C.Body({type:C.Body.KINEMATIC,material:metal,
        collisionFilterGroup:16,collisionFilterMask:grupo,
        position:new C.Vec3(carro.x,0,carro.z),velocity:new C.Vec3(0,0,-carro.velocidade+q.inercia)});
      b.addShape(new C.Box(new C.Vec3(.99,.39,2.05)),new C.Vec3(0,.59,0));
      b.addShape(new C.Box(new C.Vec3(.88,.29,1.26)),new C.Vec3(0,1.26,0));
      mundo.addBody(b);
    }
    ativos.add(q);
    return q;
  }

  const rot=new Q(), inversa=new Q(), pista=new T.Object3D();
  function sincronizar(q,s,estrada) {
    const raiz=q.pecas[0], b=raiz.b;
    const foco=q.foco.copy(raiz.pivo).applyQuaternion(rot.copy(b.interpolatedQuaternion))
      .add(b.interpolatedPosition);
    // A cena recicla o asfalto sob a moto. A física usa metros desde o
    // impacto e só na exibição recebe a curva e o relevo da pista.
    estrada.posicionar(pista,s,-foco.z-q.avanco,0);
    foco.x+=pista.position.x;
    foco.y+=pista.position.y;
    foco.z=pista.position.z;
    q.corpo.position.copy(foco).add(q.offsetRaiz);
    q.sombra.visible=q.corpo.visible=foco.z<7 && foco.z>-110;
    if (!q.corpo.visible) return;
    q.sombra.position.set(foco.x,pista.position.y+.032,foco.z);
    q.sombra.rotation.x=pista.rotation.x-Math.PI/2;
    q.sombra.material.opacity=.8/(1+Math.max(0,foco.y-pista.position.y)*.6);
    // Ordem do pai para os filhos. Só a raiz translada, assim nenhum
    // erro residual do solver pode alongar os ossos da malha.
    for (const p of q.pecas) {
      p.osso.parent.getWorldQuaternion(inversa).invert();
      p.osso.quaternion.copy(inversa).multiply(rot.copy(p.b.interpolatedQuaternion))
        .multiply(p.offset).normalize();
      p.osso.matrixWorldNeedsUpdate=true;
    }
  }

  function atualizar(dt,avanco,s,estrada) {
    if (!ativos.size) return;
    for (const q of ativos) {
      q.tempo+=dt;
      q.avanco+=avanco-q.inercia*dt;
      if (q.tempo>.55) {
        const antes=q.inercia;
        q.inercia*=Math.exp(-dt*5);
        if (q.carro) q.carro.velocity.z+=q.inercia-antes;
      }
      if (q.tempo>.78 && q.tempo-dt<=.78) {
        for (const p of q.pecas) p.b.linearDamping=.91;
      }
    }
    mundo.step(1/120,dt,5);
    for (const q of ativos) {
      sincronizar(q,s,estrada);
      if (!q.jogador && q.foco.z>8 && q.tempo>.8) remover(q);
    }
  }
  function limpar() {
    for (const q of ativos) remover(q);
  }
  return {ativar,atualizar,limpar,get ativos(){return ativos.size;}};
}
