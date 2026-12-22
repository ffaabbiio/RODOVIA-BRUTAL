import * as T from 'three';
import { FISICA, AMIGOS, PERSONAGEM_PADRAO, ARMAS, COMBATE, MOTOS,
  NIVEIS_DIFICULDADE, nivelEm, proximoMarco, velocidadeBase } from './config.js';
import { criarParticulas } from './armas.js';
import { criarRivais } from './rivais.js';
import { criarCombate } from './combate.js';
import { criarRagdolls } from './ragdoll.js';
import { carregarPersonagem } from './personagem.js';
import { criarControles } from './controles.js';
import { criarMoto } from './moto.js';
import { criarEstrada } from './estrada.js';
import { criarUI, criarGaragem } from './ui.js';
import { liberarAudio, sinal, estadoAudio, atualizarMotor, tempoAudio, pouso, batida } from './audio.js';
import { criarClima } from './ceu.js';

const porId = id => document.getElementById(id);
const tela = porId('jogo');
const cena = new T.Scene();
const camera = new T.PerspectiveCamera(49,1,.1,365);
const render = new T.WebGLRenderer({ canvas:tela, antialias:true, alpha:false, powerPreference:'high-performance' });
cena.fog = new T.FogExp2(0xf29295,.0098);
const sol = new T.DirectionalLight(0xffd396,2.27);
sol.position.set(7,9,-6);
const recorte = new T.DirectionalLight(0xff7468,1.2);
recorte.position.set(-5,3,-4);
const ambiente=new T.HemisphereLight(0xfff0ff,0xbba5f7,1.74);
cena.add(sol,recorte,ambiente);
const clima=criarClima(cena,sol,ambiente,recorte,NIVEIS_DIFICULDADE);
const poeira=criarParticulas(cena), rodaTraseira=new T.Vector3();

const estrada = criarEstrada(cena);
const parametros = new URLSearchParams(location.search);

const TELA_INICIAL = 'TELA_INICIAL', SELECAO = 'SELECAO', CORRIDA = 'CORRIDA', PAUSADO = 'PAUSADO';
const FIM='FIM_DE_CORRIDA', PLACAR='PLACAR';
const padrao = AMIGOS.find(a => a.id===parametros.get('piloto')) ?? PERSONAGEM_PADRAO;
const preferida = MOTOS.find(m => m.nome===parametros.get('moto')) ?? padrao.moto;
const fisica = criarRagdolls(cena);
const combate = criarCombate(cena,fisica);
const garagem = criarGaragem();
const vitrine = await criarMoto(PERSONAGEM_PADRAO.corMoto,MOTOS[0]);
const luzVitrine = new T.DirectionalLight(0xffebdf,2.85);
luzVitrine.position.set(-3,5,4);
cena.add(vitrine.raiz,luzVitrine);

let estado, moto, rivais, montagem, versao=0, preparando=false;
let anterior=0, distancia=0, impacto=0, dica=7, passeio=0, largada=0;
let usouAtalho=false;
const carga = porId('carga'), aviso = porId('carregando'), contagem = porId('contagem');
const ui = criarUI(padrao,preferida,{ abrir, montar, correr, pausar, continuar, sair, repetir, verPlacar });
const controles = criarControles(tela,navegar,()=>estado===CORRIDA,modo=>{
  porId('touch').hidden = modo!=='toque';
  porId('dica').innerHTML = {
    teclado:'<kbd>←</kbd><kbd>→</kbd> Pilotar <span></span> <kbd>Z</kbd><kbd>X</kbd> Atacar',
    toque:'', controle:'Analógico ou direcional <span></span> LB / RB para atacar'
  }[modo];
  ui.modo(modo);
  dica=7;
},()=>!!moto?.arma);

function mudar(proximo) {
  estado=proximo;
  estadoAudio(estado===CORRIDA);
  anterior=0;
  controles.limpar();
  porId('inicio').hidden=estado!==TELA_INICIAL;
  porId('garagem').hidden=estado!==SELECAO && estado!==PLACAR;
  porId('corrida').hidden=estado!==CORRIDA;
  porId('menu').hidden=estado!==PAUSADO && estado!==FIM && estado!==PLACAR;
  if (estado!==PLACAR) porId('menu').classList.remove('placar');
  vitrine.raiz.visible=luzVitrine.visible=estado===TELA_INICIAL;
}
function navegar(acao) {
  if (preparando) return;
  if (estado===TELA_INICIAL) abrir();
  else if (estado===CORRIDA) {
    if (acao==='pausa') pausar();
  } else ui.navegar(acao,estado===PAUSADO || estado===FIM || estado===PLACAR);
}
function abrir() {
  if (estado!==TELA_INICIAL) return;
  liberarAudio();
  mudar(SELECAO);
  ui.abrir();
}
function verPlacar() {
  if (estado!==SELECAO || preparando) return;
  liberarAudio();
  mudar(PLACAR);
  ui.verPlacar();
}
function pausar() {
  if (estado!==CORRIDA) return;
  mudar(PAUSADO);
  ui.pausar();
}
function continuar() {
  if (estado===PAUSADO) mudar(CORRIDA);
  else if (estado===PLACAR) mudar(SELECAO);
}
function descartarPrevia() {
  montagem?.moto.descartar();
  montagem=null;
  garagem.limpar();
}
function sair() {
  if (preparando) return;
  fisica.limpar();
  versao++;
  pendente=null;
  descartarPrevia();
  rivais?.descartar();
  moto?.descartar();
  rivais=moto=null;
  distancia=impacto=passeio=largada=0;
  poeira.limpar();
  clima.atualizar(NIVEIS_DIFICULDADE[2],0,true);
  dica=7;
  combate.reiniciar();
  estrada.reiniciar();
  estrada.atualizar(0,0,null);
  mudar(TELA_INICIAL);
  redimensionar();
  carga.hidden=true;
}

// Apenas a última troca pode substituir a prévia, mesmo com respostas
// de rede fora de ordem. Geometrias e texturas dos GLBs ficam no cache.
let pendente;
function montar(amigo,modelo) {
  const pedido=++versao;
  aviso.hidden=false;
  aviso.textContent='Carregando…';
  pendente=(async()=>{
    let nova;
    try {
      nova=await criarMoto(amigo.corMoto,modelo);
      if (pedido!==versao) { nova.descartar(); return; }
      const piloto=await carregarPersonagem(amigo.arquivoGlb,nova.banco,cena);
      nova.definirPiloto(piloto);
      if (pedido!==versao) { nova.descartar(); return; }
      descartarPrevia();
      montagem={ moto:nova,amigo,modelo };
      garagem.exibir(nova,piloto);
      aviso.hidden=true;
      return montagem;
    } catch (erro) {
      nova?.descartar();
      if (pedido===versao) aviso.textContent='Falha ao carregar. Troque a seleção.';
      console.error(erro);
    }
  })();
}

async function correr() {
  if (estado!==SELECAO || preparando) return;
  liberarAudio();
  preparando=true;
  porId('garagem').inert=true;
  carga.textContent='Preparando a largada…';
  carga.hidden=false;
  try {
    const escolhida=await pendente;
    if (!escolhida) return;
    rivais=await criarRivais(cena,escolhida.amigo,n=>{
      carga.textContent='Preparando pilotos · '+(n+1)+' / '+AMIGOS.length;
    },escolhida.modelo);
    // Transfere o próprio conjunto exibido no palco para a pista.
    moto=escolhida.moto;
    moto.amigo=escolhida.amigo;
    montagem=pendente=null;
    garagem.limpar();
    cena.add(moto.raiz);
    repetir();
  } catch (erro) {
    console.error(erro);
    aviso.hidden=false;
    aviso.textContent='Erro na largada. Tente novamente.';
  } finally {
    preparando=false;
    porId('garagem').inert=false;
    carga.hidden=true;
  }
}

// Uma nova tentativa reutiliza as motos, os pilotos e a pista já carregados.
function repetir() {
  fisica.limpar();
  distancia=impacto=0;
  usouAtalho=false;
  dica=7;
  largada=3;
  contagem.textContent='';
  contagem.hidden=false;
  poeira.limpar();
  combate.reiniciar();
  moto.reiniciar();
  rivais.reiniciar();
  estrada.reiniciar();
  ui.nivel(estrada.nivel,false);
  clima.atualizar(estrada.nivel,0,true);
  const nova=estado!==FIM;
  mudar(CORRIDA);
  if (nova) redimensionar();
  estrada.atualizar(0,0,moto);
  hud(0,{},rivais.renderizar(0,0,estrada));
  posicionarCamera(0);
  render.render(cena,camera);
  if (document.hidden) pausar();
}

function avancarNivel() {
  const destino=proximoMarco(estrada.nivel);
  if (distancia>=destino) return;
  const proximo=nivelEm(destino);
  usouAtalho=true;
  distancia=destino;
  impacto=0;
  poeira.limpar();
  estrada.reiniciar(distancia,proximo);
  rivais.reiniciar(distancia);
  moto.avancarNivel(velocidadeBase(distancia));
  ui.nivel(proximo,true,destino);
}

window.addEventListener('keydown', e => {
  if (estado!==CORRIDA || largada>0 || !moto.integridade || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code==='KeyR' && !moto.caindo) {
    controles.limpar();
    const x=moto.raiz.position.x;
    combate.ejetarJogador(moto,{tipo:'carro',velocidade:220/3.6,teste:true,
      lado:x>0?-1:1,carro:estrada.carroTeste(distancia,x)});
  }
  if (e.code==='KeyH') moto.registrarAcertoArma();
  if (e.code==='KeyN') avancarNivel();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pausar(); });
tela.addEventListener('webglcontextlost', () => {
  pausar();
  carga.hidden=false;
  carga.textContent='Restaurando a pista…';
});
tela.addEventListener('webglcontextrestored', () => {
  carga.hidden=true;
  redimensionar();
});

let resolucao, teto, tempoQuadros = 0, amostras = 0;
function redimensionar() {
  camera.aspect = innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  moto?.enquadrar(camera.aspect);
  clima.redimensionar(camera.aspect,estado===TELA_INICIAL || estado===SELECAO);
  teto = Math.min(devicePixelRatio,1.7,Math.sqrt(2300000/(innerWidth*innerHeight)));
  resolucao = teto;
  render.setPixelRatio(resolucao);
  render.setSize(innerWidth,innerHeight,false);
  if (estado===SELECAO) garagem.enquadrar();
  if (estado===PAUSADO || estado===FIM) render.render(cena,camera);
}
window.addEventListener('resize',redimensionar);

// Ajusta apenas a resolução do WebGL. HUD e controles continuam em resolução nativa.
function ajustarQualidade(delta) {
  tempoQuadros += delta;
  if (++amostras < 90) return;
  const media = tempoQuadros/amostras;
  const fator = media > .0205 ? .85 : media < .0173 ? 1.06 : 1;
  const nova = T.MathUtils.clamp(resolucao*fator,teto*.6,teto);
  if (nova !== resolucao) render.setPixelRatio(resolucao = nova);
  tempoQuadros = amostras = 0;
}

function hud(dt,entrada,posicao) {
  ui.estadoMoto(moto,dt);
  const lugar = posicao+'º';
  if (porId('lugar').textContent!==lugar) porId('lugar').textContent = lugar;
  const nome = ARMAS[moto.arma]?.nome ?? 'Mãos Livres';
  const usos = moto.arma ? moto.usosRestantes+'/'+COMBATE.usos : 'Toque: Soco | Segure: Chute';
  if (porId('equipamento').textContent !== nome) {
    porId('equipamento').textContent = nome;
    porId('combate').classList.toggle('armado',!!moto.arma);
  }
  if (porId('usos').textContent !== usos) porId('usos').textContent = usos;
  if (entrada.ataque || entrada.eixo) dica = Math.min(dica,1.6);
  dica -= dt;
  porId('dica').style.opacity = dica>0 ? 1 : 0;
  porId('impacto').style.opacity = moto.caindo ? 0 : Math.max(impacto*impacto*.86,combate.alerta);
  const velocidade = largada>0 ? '0' : String(Math.round(moto.velocidade*3.6));
  const km = (distancia/1000).toFixed(2).replace('.',',');
  if (porId('velocidade').textContent !== velocidade) {
    porId('velocidade').textContent = velocidade;
  }
  if (porId('distancia').textContent !== km) porId('distancia').textContent = km;
  porId('nivel').style.clipPath = 'inset(0 ' + Math.max(0,100-100*(largada>0?0:moto.velocidade)/FISICA.maxima) + '% 0 0)';
}


function abertura(dt) {
  passeio+=dt*.38;
  const a=Math.sin(passeio), largura=camera.aspect;
  const raio=Math.max(3.89,2.96/largura);
  const x=a*raio*.22;
  camera.position.set(x,.97+.16*Math.cos(passeio),raio-.23*Math.cos(passeio));
  camera.lookAt(0,.61+raio*.106,0);
  vitrine.raiz.rotation.y=-1.97+.17*a;
  cena.background.offset.x=.07-a*.049;
  render.render(cena,camera);
}

const pontoQueda=new T.Vector3(), olharQueda=new T.PerspectiveCamera();
function posicionarCamera(agora) {
  const retrato = T.MathUtils.clamp((1-camera.aspect)*1.85,0,1);
  const tremer = Math.sin(agora*.084)*(impacto*.084+combate.tremor*.052);
  const x = moto.raiz.position.x;
  const destaque = T.MathUtils.smoothstep(combate.lenta,0,.42)*
    T.MathUtils.smoothstep(combate.duracaoLenta-combate.lenta,0,.21);
  const deslocamento = (combate.foco-x)*destaque;
  // No retrato a câmera acompanha a vítima. Em telas largas cabem as duas motos.
  camera.position.set(x*(.84+.14*retrato)+tremer+deslocamento*(.42+.42*retrato),
    2.64+retrato*.81+tremer+moto.altura*.78,6.28+retrato*2.28-destaque*.34+moto.altura*.3);
  camera.rotation.set(-.133+.019*destaque-.021*moto.altura,-deslocamento*.022,tremer*.21);
  if (moto.caindo) {
    const t=moto.tempoRealQueda, alvo=moto.focoQueda;
    const peso=T.MathUtils.smoothstep(t,0,.57)*(1-T.MathUtils.smoothstep(t,FISICA.retornoQueda-.45,FISICA.retornoQueda));
    // Mantém o carro fora da linha de visão e recua antes da remontagem.
    pontoQueda.set(alvo.x+moto.ladoQueda*2.55,2.8+alvo.y*.73,alvo.z+4.6+retrato*1.7);
    camera.position.lerp(pontoQueda,peso);
    olharQueda.position.copy(camera.position);
    olharQueda.lookAt(alvo);
    camera.quaternion.slerp(olharQueda.quaternion,peso);
  }
  rivais.enquadrarPlacas(camera,moto.caindo);
  clima.deslocar(.07 + estrada.direcao(distancia)*.18);
}

function contar(delta) {
  const texto=largada>0 ? String(Math.ceil(largada)) : 'VAI!';
  if (contagem.textContent!==texto) {
    contagem.textContent=texto;
    sinal(largada<=0);
    contagem.animate([{transform:'scale(1.32)'},{transform:'scale(1)'}],{duration:190});
  }
  largada-=delta/.7;
  if (largada<=-.84) contagem.hidden=true;
}

function quadro(agora) {
  const entrada=controles.ler();
  if (estado===PAUSADO || estado===FIM || estado===PLACAR) return;
  const delta=anterior ? Math.min(.1,(agora-anterior)*.001) : 1/60;
  anterior=agora;
  if (delta<=0) return;
  ajustarQualidade(delta);
  if (estado===TELA_INICIAL) return abertura(delta);
  if (estado===SELECAO) return garagem.desenhar(render,delta);
  if (!contagem.hidden) {
    const parado=largada>0;
    contar(delta);
    if (parado) {
      render.render(cena,camera);
      return;
    }
  }
  // Limitar o avanço também evita atravessar um obstáculo em um quadro lento.
  const escala = combate.relogio(delta);
  tempoAudio(escala);
  const dt = Math.min(delta,1/30) * escala;
  moto.atualizar(dt,entrada,estrada.curva(distancia),velocidadeBase(distancia),delta);
  const distanciaAnterior=distancia;
  distancia += moto.velocidade*dt;
  const nivel=nivelEm(distancia);
  if (nivel!==estrada.nivel) {
    estrada.definirNivel(nivel,distancia);
    ui.nivel(nivel,true);
  } else if (nivel.inicioMaxima!=null && distanciaAnterior<nivel.inicioMaxima && distancia>=nivel.inicioMaxima) {
    ui.nivel(nivel,true,nivel.inicioMaxima);
  }
  const noite=clima.atualizar(nivel,delta);
  fisica.atualizar(dt,distancia-distanciaAnterior,distancia,estrada);
  impacto = Math.max(0,impacto-dt*2.6);
  const eventos=estrada.atualizar(distancia,dt,moto,noite);
  const ejecao=moto.quedaTrilho || eventos.ejecao;
  if (ejecao) combate.ejetarJogador(moto,ejecao);
  poeira.atualizar(dt);
  if (eventos.raspao) {
    batida(true);
    poeira.emitir(rodaTraseira.set(moto.raiz.position.x-eventos.raspao.lado*.32,.4,0),0xffad29);
  }
  if (eventos.pousou) {
    pouso();
    poeira.emitir(rodaTraseira.set(moto.raiz.position.x,.05,.82),0xffc65a);
    impacto=Math.max(impacto,.44);
  }
  if (eventos.impacto) impacto=1;
  rivais.atualizar(dt,distancia,moto,estrada);
  combate.atualizar(dt,moto,distancia,rivais.lista,estrada);
  const posicao = rivais.renderizar(dt,distancia,estrada);

  atualizarMotor(moto);
  posicionarCamera(agora);
  hud(dt,entrada,posicao);
  render.render(cena,camera);
  if (moto.integridade===0 && (!moto.caindo || moto.tempoRealQueda>=.8)) {
    fisica.limpar();
    ui.resultado(distancia,nivel,combate.derrubados,usouAtalho);
    ui.pausar(true);
    mudar(FIM);
  }
}
sair();
render.setAnimationLoop(quadro);
