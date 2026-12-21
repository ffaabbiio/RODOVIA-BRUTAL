// Um único contexto para o motor, os efeitos e as gravações opcionais.
const chave='rodoviaBrutal.mudo';
let ctx, master, ruido, motor, corrida=false, mudo=false, pitch=1;
let voz, geracao=0, proximaVoz=0, ultimaBatida=-1;
const gravacoes=new Map();
try { mudo=localStorage.getItem(chave)==='1'; } catch {}
const audivel=()=>corrida && !document.hidden && !mudo;
const pronto=()=>audivel() && ctx?.state==='running';

function volume() {
  if (!ctx) return;
  master.gain.setTargetAtTime(audivel() ? .72 : 0,ctx.currentTime,.012);
  if (!audivel()) {
    geracao++;
    voz?.stop();
    voz=null;
    proximaVoz=0;
    motor.nivel.gain.cancelScheduledValues(ctx.currentTime);
    motor.nivel.gain.setTargetAtTime(0,ctx.currentTime,.012);
  }
}
export function estadoAudio(ativo) {
  corrida=ativo;
  if (!ativo) pitch=1;
  volume();
}
function botoes() {
  for (const b of document.querySelectorAll('.som')) {
    b.setAttribute('aria-pressed',String(mudo));
    b.title=mudo?'Ativar som':'Silenciar';
    b.setAttribute('aria-label',b.title);
    b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 9h4l5-4v14l-5-4H3Z" fill="currentColor"/><path d="'+
      (mudo?'M16 9l6 6m0-6-6 6':'M16 8q4 4 0 8M19 5q7 7 0 14')+'"/></svg>';
    b.onclick=alternar;
  }
}
function alternar() {
  liberarAudio();
  mudo=!mudo;
  try { localStorage.setItem(chave,mudo?'1':'0'); } catch {}
  volume();
  botoes();
}
botoes();
document.addEventListener('visibilitychange',volume);
window.addEventListener('keydown',e=>{
  if (e.code==='KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey &&
      (corrida || !document.getElementById('menu').hidden)) alternar();
});

// Executar diretamente no gesto, inclusive ao voltar de uma interrupção do iOS.
export function liberarAudio() {
  const Contexto=window.AudioContext || window.webkitAudioContext;
  if (!Contexto || ctx?.state==='running') return;
  try {
    if (!ctx) {
      ctx=new Contexto();
      master=ctx.createGain();
      master.gain.value=0;
      master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
      ruido=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
      const dados=ruido.getChannelData(0);
      for(let i=0;i<dados.length;i++) dados[i]=Math.random()*2-1;
      motor=criarMotor();
      volume();
    }
    ctx.resume().catch(()=>{});
    const pulso=ctx.createBufferSource();
    pulso.buffer=ctx.createBuffer(1,1,ctx.sampleRate);
    pulso.connect(master);
    pulso.start();
  } catch { /* O jogo continua em navegadores sem áudio disponível. */ }
}
for (const evento of ['touchend','click','keydown']) {
  document.addEventListener(evento,liberarAudio,{capture:true,passive:true});
}

function criarMotor() {
  const filtro=ctx.createBiquadFilter(), nivel=ctx.createGain();
  nivel.gain.value=0;
  filtro.type='lowpass';
  filtro.frequency.value=380;
  filtro.connect(nivel).connect(master);
  function camada(tipo,ganho) {
    const fonte=tipo?ctx.createOscillator():ctx.createBufferSource();
    if (tipo) fonte.type=tipo;
    else { fonte.buffer=ruido; fonte.loop=true; }
    const g=ctx.createGain();
    g.gain.value=ganho;
    fonte.connect(g).connect(filtro);
    fonte.start();
    return fonte;
  }
  camada(null,.48);
  return {filtro,nivel,grave:camada('triangle',.82),ronco:camada('sawtooth',.54)};
}

export function tempoAudio(escala) { pitch=.76+.24*escala; }

export function atualizarMotor(moto) {
  if (!pronto()) return;
  const t=ctx.currentTime, km=moto.velocidade*3.6;
  const marcha=Math.min(5,Math.floor(km/60));
  const giro=moto.caindo ? 32+5*Math.sin(t*21) :
    44+km*.41-marcha*15+(moto.noAr?15:0)+Math.sin(t*9)*.8;
  motor.grave.frequency.setTargetAtTime(giro*pitch,t,.065);
  motor.ronco.frequency.setTargetAtTime(giro*2.01*pitch,t,.065);
  motor.filtro.frequency.setTargetAtTime(190+giro*3,t,.08);
  const nivel=moto.caindo ? .038+.024*Math.sin(t*29) : .135;
  motor.nivel.gain.setTargetAtTime(nivel,t,.04);
}

// Envelope curto com varredura de frequência, tonal ou de ruído filtrado.
function nota(hz,fim,duracao,forca,atraso=0,tipo='sine') {
  if (!pronto()) return;
  const t=ctx.currentTime+atraso, d=duracao/pitch;
  const g=ctx.createGain();
  const fonte=tipo==='ruido'?ctx.createBufferSource():ctx.createOscillator();
  let freq;
  if (tipo==='ruido') {
    fonte.buffer=ruido;
    fonte.loop=true;
    const filtro=ctx.createBiquadFilter();
    filtro.type='bandpass';
    filtro.Q.value=.85;
    fonte.connect(filtro).connect(g);
    freq=filtro.frequency;
  } else {
    fonte.type=tipo;
    fonte.connect(g);
    freq=fonte.frequency;
  }
  freq.setValueAtTime(hz*pitch,t);
  freq.exponentialRampToValueAtTime(fim*pitch,t+d);
  g.gain.setValueAtTime(0,t);
  g.gain.linearRampToValueAtTime(forca,t+.004);
  g.gain.exponentialRampToValueAtTime(.0001,t+d);
  g.connect(master);
  fonte.start(t);
  fonte.stop(t+d+.01);
}
const sopro=(hz,fim,d,v,a)=>nota(hz,fim,d,v,a,'ruido');
export function sinal(vai) {
  const f=vai?1046:523;
  nota(f,f,vai ? .46 : .18,.16,0,'triangle');
}
export function coleta() {
  [523,784,1046].forEach((f,i)=>nota(f,f,.21,.2,i*.055,'triangle'));
}
export function pouso() {
  nota(139,46,.18,.48);
  sopro(1300,230,.13,.46);
}
function metal(arma) { return arma==='chave'||arma==='cabra'; }
export function golpe(tipo,arma) {
  if (arma) {
    nota(160,49,.23,.48);
    if (metal(arma)) {
      sopro(4100,1100,.11,.46);
      [595,936,1580,2380].forEach((f,i)=>nota(f,f*.97,.68-i*.1,.18/(i+1)));
    } else {
      nota(354,178,.14,.36,0,'triangle');
      sopro(2350,520,.18,.83);
    }
  } else if (tipo==='chute') {
    sopro(520,1800,.19,.49);
    nota(152,39,.32,.68,.055);
    sopro(920,260,.16,.6,.055);
  } else {
    nota(207,62,.14,.54);
    sopro(1620,380,.105,.78);
  }
}
export function quebra(arma) {
  for(let i=0;i<5;i++) {
    const t=.06+i*.042;
    if (metal(arma)) nota(1350+i*415,1210+i*390,.32,.14,t);
    sopro(metal(arma)?5500:2400,450,.1,.55,t);
  }
}
export function batida(leve=false) {
  if (!pronto() || ctx.currentTime-ultimaBatida<.18) return;
  ultimaBatida=ctx.currentTime;
  if (!leve) {
    nota(178,36,.48,.82);
    sopro(2900,200,.5,.93);
    nota(505,166,.25,.32,.045,'triangle');
  }
  sopro(3200,950,leve ? .29 : .87,.45,.04);
  nota(1420,870,.38,.06,.08);
}

// Só carrega cada arquivo uma vez. Falhas de rede ou MP3 inválidos viram silêncio.
export async function tocarGritoAmigo(amigo) {
  if (!pronto() || !amigo?.audioQueda || voz || ctx.currentTime<proximaVoz) return;
  const url=amigo.audioQueda, pedido=geracao;
  if (!gravacoes.has(url)) {
    gravacoes.set(url,fetch(url).then(r=>r.ok?r.arrayBuffer():null)
      .then(buf=>buf?ctx.decodeAudioData(buf):null).catch(()=>null));
  }
  const inicio=ctx.currentTime;
  const buffer=await gravacoes.get(url);
  if (!buffer || !pronto() || pedido!==geracao || voz || ctx.currentTime-inicio>1.2 ||
      ctx.currentTime<proximaVoz) return;
  const fonte=ctx.createBufferSource();
  fonte.buffer=buffer;
  fonte.connect(master);
  fonte.onended=()=>{if (voz===fonte) voz=null;};
  voz=fonte;
  proximaVoz=ctx.currentTime+1.6;
  fonte.start(0,0,Math.min(4,buffer.duration));
}
export function queda(amigo,colisao) {
  if (!pronto()) return;
  if (colisao) batida();
  else pouso();
  nota(110,38,.32,.37,.44);
  sopro(710,170,.36,.45,.44);
  tocarGritoAmigo(amigo);
}
