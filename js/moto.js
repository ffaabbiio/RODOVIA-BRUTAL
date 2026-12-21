import { coleta, quebra } from './audio.js';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LIMITE_TRILHO, FISICA as F, COMBATE, ARMAS, RAMPA } from './config.js';
import { formas, sombra } from './formas.js';

const preto = 0x13142a, pneu = 0x151423, grafite = 0x32344a, prata = 0xa5aec3;
const vermelho = 0xff192b, vinho = 0xa00b2b, branco = 0xfff4df;

function criarRoda(z) {
  const f = formas();
  f.incluir(new T.TorusGeometry(.265, .112, 12, 36).scale(1,1,1.33), pneu, 0,0,0,0,Math.PI/2);
  f.tubo(grafite, [-.098,0,0], [.098,0,0], .212,.212,32);
  for (const s of [-1,1]) {
    f.incluir(new T.TorusGeometry(.208,.015,6,32), vermelho, s*.113,0,0,0,Math.PI/2);
    f.tubo(prata,[s*.11,0,0],[s*.124,0,0],.105);
    for (let i = 0; i < 26; i++) {
      const ang = i*Math.PI/13;
      const ponto = (x, r, a) => [x*s, r*Math.sin(a), r*Math.cos(a)];
      f.tubo(0x090919, ponto(.024,.375,ang), ponto(.104,.346,ang+.135), .007,.011,4);
    }
  }
  const roda = f.malha();
  roda.position.set(0,.373,z);
  return roda;
}

function carenagem() {
  const f = formas(), pintura = formas();
  f.oval(preto,0,.56,-.12,.305,.35,.54);
  pintura.oval(0xffffff,0,.91,-.41,.345,.265,.46,-.19);
  f.oval(preto,0,.869,.12,.31,.095,.41);
  f.oval(vinho,0,.86,.57,.29,.101,.37,.11);
  pintura.oval(0xffffff,0,.95,.56,.31,.086,.35,-.12);
  f.caixa(preto,0,.819,.754,.46,.109,.26,-.15);
  f.tubo(grafite,[-.54,1.056,-.55],[.54,1.056,-.55],.037);
  f.oval(0x233048,0,1.08,-.86,.315,.25,.15,.48);
  for (const s of [-1,1]) {
    f.tubo(prata,[s*.15,.36,-.76],[s*.15,1.046,-.54],.046);
    f.tubo(grafite,[s*.162,.38,.755],[s*.17,.48,-.19],.068,.1,6);
    f.tubo(prata,[s*.15,.38,.74],[s*.212,.38,.74],.04);
    f.tubo(grafite,[s*.14,.53,-.25],[s*.44,.39,.138],.03);
    f.tubo(preto,[s*.29,.99,-.71],[s*.615,1.22,-.59],.018);
    f.caixa(grafite,s*.639,1.225,-.58,.203,.117,.075,0,s*.3,s*.21);
    f.caixa(0xdcb4c8,s*.639,1.228,-.534,.16,.08,.016,0,s*.3,s*.21);
    pintura.caixa(0xffffff,s*.3,.745,-.46,.127,.39,.71,.32,0,s*.07);
    pintura.caixa(0xffffff,s*.246,.894,.497,.14,.181,.68,-.19,-s*.14,s*.27);
    f.caixa(branco,s*.297,.89,.525,.052,.063,.61,-.19,-s*.14,s*.18);
    // Ponteiras duplas e protetores de calor.
    f.tubo(prata,[s*.21,.226,.06],[s*.349,.493,.53],.048,.063);
    f.tubo(grafite,[s*.34,.478,.46],[s*.373,.662,.97],.123,.116,8);
    f.tubo(prata,[s*.37,.634,.89],[s*.377,.665,.984],.121,.113,8);
    f.tubo(0x080818,[s*.373,.662,.978],[s*.38,.679,1.003],.086,.088,12);
    f.tubo(prata,[s*.337,.513,.51],[s*.341,.535,.58],.126,.125,8);
    f.caixa(preto,s*.303,.776,.856,.12,.06,.073);
    f.caixa(0xff8e21,s*.31,.782,.896,.09,.041,.018);
  }
  const luz = formas();
  for (const s of [-1,1]) {
    luz.caixa(0xff002f,s*.129,.889,.916,.266,.102,.04,0,0,s*.18);
    luz.caixa(0xffdbb2,s*.13,.897,.94,.224,.034,.014,0,0,s*.18);
  }
  const corpo = f.malha();
  corpo.add(pintura.malha());
  corpo.add(luz.malha(new T.MeshBasicMaterial({ vertexColors: true })));
  return corpo;
}

// À distância, pneus, farol e escapamentos formam uma só malha. A segunda
// malha mantém a mesma pintura da carenagem detalhada.
function modeloDistante() {
  const base = formas(), tinta = formas();
  for (const z of [-.764,.764]) base.tubo(pneu,[-.135,.375,z],[.135,.375,z],.375,.375,12);
  base.caixa(preto,0,.59,0,.53,.54,1.46);
  base.caixa(0xff6048,0,.88,.94,.48,.09,.055);
  base.caixa(grafite,0,1.1,-.8,.5,.34,.27);
  tinta.caixa(0xffffff,0,.94,.56,.61,.18,.72,-.12);
  tinta.caixa(0xffffff,0,.81,-.44,.65,.57,.74,.24);
  for (const s of [-1,1]) {
    base.tubo(grafite,[s*.31,.44,.23],[s*.38,.65,1],.11,.12,6);
    base.caixa(prata,s*.38,.65,1,.17,.17,.02);
    base.caixa(preto,s*.38,.65,1.02,.12,.12,.02);
    base.caixa(grafite,s*.6,1.21,-.59,.17,.11,.07);
  }
  const grupo = base.malha();
  grupo.add(tinta.malha());
  return grupo;
}

const carregador = new GLTFLoader();
const modelos = new Map();

// Os encaixes e eixos são irmãos no GLB. O banco fica fora do visual
// detalhado para manter o piloto visível ao trocar o nível de detalhe.
async function carregarMoto(modelo,banco) {
  const caminho = modelo.arquivo;
  if (!modelos.has(caminho)) modelos.set(caminho,carregador.loadAsync(caminho));
  const casco = (await modelos.get(caminho)).scene.clone();
  const ponto = nome => casco.getObjectByName(nome);
  const assento = ponto('Banco').position;
  const rodas = [ponto('RodaDianteira'),ponto('RodaTraseira')];
  if (rodas.some(r => !(r?.userData.raio>0))) throw new Error('Eixo inválido');
  // Na Vespa os marcadores originais ficam no piso. Alinha cada um
  // ao topo do pedal correspondente na cópia usada pela garagem e pela pista.
  if (modelo.nome==='vespa') {
    ponto('PedaleiraEsquerda').position.set(-.232,.489,.441);
    ponto('PedaleiraDireita').position.set(.232,.310,.154);
  }
  const lados = ['Esquerda','Direita'].map(lado => ({
    mao:ponto('Manopla'+lado).position.clone().sub(assento),
    pe:ponto('Pedaleira'+lado).position.clone().sub(assento)
  }));
  banco.position.copy(assento);
  banco.userData = { modelo, lados };
  return { casco, rodas };
}

// Geometrias e materiais fixos compartilhados por todos os pilotos.
let molde, distante, rodaBase, sombraBase, contatoBase, farolBase;
// Uma projeção aditiva compartilhada, sem uma luz dinâmica por moto.
function coneFarol() {
  const tela = document.createElement('canvas');
  tela.width=128; tela.height=256;
  const ctx=tela.getContext('2d');
  for (let y=0;y<256;y++) {
    const t=y/255, raio=64-56*t;
    const g=ctx.createLinearGradient(64-raio,0,64+raio,0);
    g.addColorStop(0,'#fff0'); g.addColorStop(.5,'#fffad4'); g.addColorStop(1,'#fff0');
    ctx.globalAlpha=.67*t;
    ctx.fillStyle=g;
    ctx.fillRect(0,y,128,1);
  }
  const feixe=new T.Mesh(new T.PlaneGeometry(4.6,9),new T.MeshBasicMaterial({
    map:new T.CanvasTexture(tela), transparent:true, blending:T.AdditiveBlending, depthWrite:false
  }));
  feixe.rotation.x=-Math.PI/2;
  feixe.position.set(0,.058,-5.36);
  return feixe;
}
export async function criarMoto(cor = vermelho,modelo) {
  const raiz = new T.Group(), chassi = new T.Group(), banco = new T.Group();
  sombraBase ??= sombra(2.35,3.88);
  contatoBase ??= sombra(.72,1.26,1);
  distante ??= modeloDistante();
  const simples = distante.clone();
  const tinta = simples.children[0];
  tinta.material = tinta.material.clone();
  tinta.material.color.setHex(cor);
  simples.visible = false;
  banco.position.set(0,.922,.045);
  let piloto, casco, rodas;
  if (modelo) {
    try {
      ({casco,rodas} = await carregarMoto(modelo,banco));
      simples.scale.y = banco.position.y/.922;
    } catch (erro) {
      console.warn('Usando moto reserva para '+modelo.nome,erro);
    }
  }
  if (!casco) {
    molde ??= carenagem();
    rodaBase ??= criarRoda(.764);
    casco = molde.clone();
    casco.children[0].material = tinta.material;
    rodas = [rodaBase.clone(),rodaBase.clone()];
    rodas[1].position.z = -.764;
    chassi.add(...rodas);
  }
  chassi.add(casco,banco,simples);
  const contato = contatoBase.clone();
  contato.position.z = .76;
  farolBase ??= coneFarol();
  const farol=farolBase.clone();
  farol.visible=false;
  raiz.add(chassi,sombraBase.clone(),contato,farol);
  const limite = LIMITE_TRILHO;
  let vx, alvo, tempo, protecao, velocidade, empurrao, defesa, raspou;
  let altura, velocidadeY, noAr, pouso, turbo, derrapagem, integridade;
  let decolagem, rampaAtual;
  let queda=null, quedaTrilho=null;
  let invencibilidade=0, esperaRaspao=0;
  function reiniciarSalto() {
    altura=velocidadeY=turbo=derrapagem=pouso=decolagem=0;
    noAr=false;
    rampaAtual=null;
    chassi.position.y=chassi.rotation.x=0;
    chassi.scale.y=1;
    farol.visible=false;
  }
  function iluminar(intensidade) {
    farol.visible=intensidade>.01 && altura<.2 && !simples.visible && !piloto?.caindo;
    farol.material.opacity=intensidade;
    farol.rotation.z=chassi.rotation.y;
  }
  // A altura é relativa ao asfalto local. A raiz e a sombra seguem a pista.
  function atualizarSalto(dt,metros,rampa,ritmo) {
    pouso=Math.max(0,pouso-dt);
    turbo=Math.max(0,turbo-dt);
    let aterrissou=false;
    if (!noAr && rampa && !rampaAtual) rampaAtual=rampa;
    if (rampaAtual) {
      const progresso=1+(metros-rampaAtual.metros)/RAMPA.tamanho;
      altura=RAMPA.altura*T.MathUtils.clamp(progresso,0,1);
      chassi.rotation.x=.18*T.MathUtils.smoothstep(progresso,0,.62);
      if (progresso>=1) {
        rampaAtual=null;
        noAr=true;
        decolagem=velocidadeY=5.3+.089*ritmo;
      }
    }
    if (noAr) {
      altura+=velocidadeY*dt-.5*RAMPA.gravidade*dt*dt;
      velocidadeY-=RAMPA.gravidade*dt;
      chassi.rotation.x=T.MathUtils.clamp(.22*velocidadeY/decolagem,-.16,.22)
        *T.MathUtils.smoothstep(altura,0,.78);
      if (altura<=0) {
        altura=velocidadeY=0;
        noAr=false;
        pouso=.24;
        turbo=1;
        aterrissou=true;
      }
    }
    chassi.position.y=altura;
    chassi.scale.y=1-.061*Math.sin(Math.PI*pouso/.24);
    return aterrissou;
  }
  function simplificar(longe) {
    simples.visible = longe;
    casco.visible = rodas[0].visible = rodas[1].visible = contato.visible = !longe;
  }
  function receberGolpe(lado,forca) {
    if (defesa > 0 || invencibilidade>0 || piloto.caindo) return false;
    empurrao = lado * forca * 8;
    velocidade = Math.max(11,velocidade - forca*2.2);
    defesa = 1.45;
    return true;
  }
  function girarRodas(avanco) {
    for (const roda of rodas) roda.rotation.x -= avanco/(roda.userData.raio || .373);
  }
  let arma = null, usosRestantes = 0, golpe = null, proximo = null;

  function equipar(tipo) {
    arma = tipo;
    usosRestantes = tipo ? COMBATE.usos : 0;
    tempo = 0;
    golpe = proximo = null;
    piloto?.equipar(tipo);
    if (tipo) coleta();
  }

  // Único ponto de desgaste. O detector de colisões deve chamar
  // uma vez por contato confirmado, nunca no início ou no fim da animação.
  function registrarAcertoArma() {
    if (!arma || piloto.caindo) return false;
    if (--usosRestantes === 0) {
      quebra(arma);
      piloto.quebrar(ARMAS[arma].cor);
      equipar(null);
    }
    return true;
  }

  function reiniciar() {
    queda=quedaTrilho=null;
    invencibilidade=esperaRaspao=0;
    chassi.visible=true;
    reiniciarSalto();
    integridade=F.integridade;
    raspou = 0;
    vx = alvo = tempo = protecao = empurrao = defesa = 0;
    equipar(null);
    piloto?.reiniciar();
    velocidade = F.inicial;
    raiz.position.x = chassi.rotation.z = chassi.rotation.y = 0;
  }
  reiniciar();

  function ejetar(fisica,evento) {
    if (!piloto || queda) return;
    piloto.cair(fisica,evento);
    chassi.visible=true;
    invencibilidade=0;
    queda={tempo:0,real:0,carro:!!evento.carro,lado:evento.tipo==='trilho' ? -evento.lado : evento.lado,
      retorno:evento.teste ? velocidade : 11, altura, inclinacao:chassi.rotation.z};
    reiniciarSalto();
    velocidade=evento.carro ? Math.max(4,evento.carro.velocidade) : evento.velocidade*.53;
    tempo=vx=empurrao=0;
    golpe=proximo=null;
  }
  function remontar() {
    velocidade=queda.retorno;
    queda=null;
    protecao=0;
    invencibilidade=F.invencibilidade;
    defesa=esperaRaspao=0;
    alvo=raiz.position.x;
    chassi.rotation.set(0,0,0);
    chassi.position.y=0;
    piloto.montar();
  }
  function deslizar(dt,real) {
    queda.real+=real;
    const t=queda.tempo+=dt;
    const lado=queda.lado;
    velocidade*=Math.exp(-dt*2.55);
    girarRodas(velocidade*dt);
    raiz.position.x=T.MathUtils.clamp(raiz.position.x+lado*dt*4*Math.exp(-t*2.6),-limite,limite);
    const tombar=T.MathUtils.smoothstep(t,0,.42);
    chassi.rotation.z=T.MathUtils.lerp(queda.inclinacao,-lado*1.48,tombar);
    chassi.rotation.y=lado*(1-Math.exp(-t*1.7));
    // O eixo dianteiro segura a moto enquanto a roda traseira sobe.
    const levantar=queda.carro ? .46*Math.sin(Math.PI*Math.min(1,t/.34)) : 0;
    chassi.rotation.x=-levantar;
    chassi.position.y=Math.max(.22*tombar+.78*Math.sin(levantar),queda.altura-11*t*t);
    if (integridade>0 && queda.real>=F.retornoQueda) remontar();
  }

  function atualizar(dt, entrada, curva, cruzeiro=F.inicial, real=dt) {
    raspou = 0;
    quedaTrilho=null;
    if (queda) return deslizar(dt,real);
    invencibilidade=Math.max(0,invencibilidade-real);
    chassi.visible=!invencibilidade || invencibilidade%.22<.16;
    esperaRaspao=Math.max(0,esperaRaspao-dt);
    protecao = Math.max(0, protecao-dt);
    const meta=cruzeiro+5*T.MathUtils.smoothstep(turbo,0,.24);
    velocidade+=T.MathUtils.clamp(meta-velocidade,-dt*22,dt*(turbo ? 30 : F.aceleracao));
    const x = raiz.position.x;
    defesa = Math.max(0,defesa-dt);
    derrapagem=Math.max(0,derrapagem-dt);
    alvo += (entrada.eixo * F.lateral * (derrapagem ? .36 : 1) + empurrao) * dt;
    empurrao *= Math.exp(-5*dt);
    if (Math.abs(alvo)>=limite) {
      const lateral = Math.sign(alvo);
      const violento = Math.abs(empurrao) > 2;
      const antes=velocidade;
      if (colidir(violento)) {
        raspou = lateral;
        if (violento) quedaTrilho={tipo:'trilho',lado:lateral,velocidade:antes};
      }
      alvo = lateral*(limite-1.15);
      empurrao = -lateral*2;
    }
    alvo = T.MathUtils.clamp(alvo, -limite, limite);
    const passo = F.lateral * 1.6 * dt;
    raiz.position.x = T.MathUtils.clamp(T.MathUtils.damp(x,alvo,F.resposta,dt),x-passo,x+passo);
    vx = T.MathUtils.damp(vx,(raiz.position.x-x)/dt,14,dt);
    girarRodas(dt*velocidade);

    tempo = Math.max(0, tempo-dt);
    if (entrada.ataque) proximo = entrada.ataque;
    if (tempo === 0) golpe = null;
    if (proximo && !golpe) {
      const tipo = arma ? 'arma' : proximo.tipo === 'chute' ? 'chute' : 'soco';
      const dados = arma ? ARMAS[arma] : COMBATE[tipo];
      tempo = dados.duracao ?? F.ataque;
      golpe = { tipo, lado:proximo.lado, arma, alcance:dados.alcance, forca:dados.forca,
        duracao:tempo, fase:0, ativo:false };
      proximo = null;
    }
    let balanco = 0;
    if (golpe) {
      golpe.fase = 1-tempo/golpe.duracao;
      golpe.ativo = golpe.fase >= .32 && golpe.fase <= .61;
      const peso = golpe.tipo === 'chute' ? .19 : golpe.tipo === 'soco' ? .09 : .23;
      balanco = Math.sin(golpe.fase*Math.PI)*golpe.lado*peso;
    }
    const inclinacao = T.MathUtils.clamp(-vx*.052-curva*.16+balanco,-F.inclinacao,F.inclinacao);
    chassi.rotation.z = T.MathUtils.damp(chassi.rotation.z,inclinacao,12,dt);
    chassi.rotation.y = -vx*.012 + Math.sin(derrapagem*16)*derrapagem*.32;
    piloto?.atualizar(dt,chassi.rotation.z,golpe);
  }
  function colidir(forte=true) {
    if (protecao > 0 || invencibilidade>0 || piloto?.caindo) return false;
    if (forte) integridade=Math.max(0,integridade-1);
    turbo=0;
    velocidade = Math.max(11, velocidade*.48);
    protecao = F.protecao;
    return true;
  }
  function baterNoCarro() {
    integridade=Math.max(0,integridade-1);
    turbo=0;
  }
  function rasparCarro(lado) {
    if (esperaRaspao>0) return false;
    esperaRaspao=.5;
    integridade=Math.max(0,integridade-F.danoRaspao);
    alvo=T.MathUtils.clamp(raiz.position.x+lado*.78,-limite+.1,limite-.1);
    velocidade*=.94;
    empurrao=0;
    return true;
  }
  return {
    raiz, banco, chassi, girarRodas, simplificar, receberGolpe, atualizar, reiniciar, colidir, equipar, registrarAcertoArma,
    atualizarSalto, reiniciarSalto, iluminar, baterNoCarro, rasparCarro,
    get noAr() { return noAr; },
    get altura() { return altura; },
    get integridade() { return integridade; },
    get turbo() { return turbo; },
    avancarNivel(ritmo) { if (queda) remontar(); reiniciarSalto(); velocidade=ritmo; },
    obstaculo(tipo) {
      if (protecao || piloto?.caindo) return;
      if (tipo==='oleo') {
        derrapagem=.78;
        empurrao=(Math.sign(vx) || (raiz.position.x>0 ? -1 : 1))*11;
      } else {
        velocidade*=.8;
        turbo=0;
      }
    },
    descartar() {
      raiz.removeFromParent();
      tinta.material.dispose();
      piloto?.descartar();
    },
    get raspou() { return raspou; },
    get arma() { return arma; },
    get usosRestantes() { return usosRestantes; },
    get golpeAtual() { return golpe; },
    definirPiloto(personagem) { piloto = personagem; },
    enquadrar(aspecto) { piloto?.enquadrar(aspecto); },
    ejetar,
    get quedaTrilho() { return quedaTrilho; },
    get focoQueda() { return piloto?.focoQueda; },
    get tempoQueda() { return queda?.tempo ?? 0; },
    get tempoRealQueda() { return queda?.real ?? 0; },
    get invencivel() { return invencibilidade>0; },
    get ladoQueda() { return queda?.lado; },
    get recuperando() { return invencibilidade>0 || protecao > 0 || piloto?.caindo; },
    get caindo() { return piloto?.caindo; },
    get velocidade() { return velocidade; }
  };
}
