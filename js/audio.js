// Um único contexto para o motor, os efeitos, a trilha e as gravações opcionais.
const chaveMudo='rodoviaBrutal.mudo';
const chaveMusica='rodoviaBrutal.musica';
const URL_TRILHA='./assets/sons/trilha.mp3';

let ctx, master, compressor, ruido, motor, corrida=false, mudo=false, musicaAtiva=true, pitch=1;
let voz, geracao=0, proximaVoz=0, ultimaBatida=-1;
const gravacoes=new Map();

// Estado da trilha sonora (MP3 opcional ou rock anos 2000 sintetizado).
let musicaGanho, musicaSaida, guitarraBus, distorcaoGuitarra, baixoBus, bateriaBus;
let trilhaTimer=null, proximoPasso=0, passoAtual=0;
let mp3Estado='pendente'; // 'pendente' | 'carregando' | 'pronto' | 'ausente'
let mp3Buffer=null, mp3Fonte=null, mp3Inicio=0, mp3Pausa=0;

const VOLUME_MUSICA=.166; // 20% abaixo de .208

try { mudo=localStorage.getItem(chaveMudo)==='1'; } catch {}
try {
  const salvo=localStorage.getItem(chaveMusica);
  if (salvo==='0') musicaAtiva=false;
  else if (salvo==='1') musicaAtiva=true;
} catch {}

const audivel=()=>corrida && !document.hidden && !mudo;
const musicaAudivel=()=>!document.hidden && !mudo && musicaAtiva;
const pronto=()=>audivel() && ctx?.state==='running';

function volume() {
  if (!ctx) return;
  const agora=ctx.currentTime;
  master.gain.setTargetAtTime(audivel() ? .72 : 0,agora,.012);
  if (!audivel()) {
    geracao++;
    voz?.stop();
    voz=null;
    proximaVoz=0;
    motor.nivel.gain.cancelScheduledValues(agora);
    motor.nivel.gain.setTargetAtTime(0,agora,.012);
  }
  atualizarMusica();
}

export function estadoAudio(ativo) {
  corrida=ativo;
  if (!ativo) pitch=1;
  volume();
}

function botoesSom() {
  for (const b of document.querySelectorAll('.som')) {
    b.setAttribute('aria-pressed',String(mudo));
    b.title=mudo?'Ativar som':'Silenciar';
    b.setAttribute('aria-label',b.title);
    b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 9h4l5-4v14l-5-4H3Z" fill="currentColor"/><path d="'+
      (mudo?'M16 9l6 6m0-6-6 6':'M16 8q4 4 0 8M19 5q7 7 0 14')+'"/></svg>';
    b.onclick=alternarSom;
  }
}

function botoesMusica() {
  for (const b of document.querySelectorAll('.musica')) {
    b.setAttribute('aria-pressed',String(!musicaAtiva));
    b.title=musicaAtiva?'Desligar música':'Ligar música';
    b.setAttribute('aria-label',b.title);
    b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M9 18V5l12-2v13"/>' +
      '<circle cx="6" cy="18" r="3" fill="currentColor" stroke="none"/>' +
      '<circle cx="18" cy="16" r="3" fill="currentColor" stroke="none"/>' +
      (musicaAtiva?'':'<line x1="3" y1="3" x2="21" y2="21" stroke-width="2.4"/>') +
      '</svg>';
    b.onclick=alternarMusica;
  }
}

function alternarSom() {
  liberarAudio();
  mudo=!mudo;
  try { localStorage.setItem(chaveMudo,mudo?'1':'0'); } catch {}
  volume();
  botoesSom();
}

function alternarMusica() {
  liberarAudio();
  musicaAtiva=!musicaAtiva;
  try { localStorage.setItem(chaveMusica,musicaAtiva?'1':'0'); } catch {}
  atualizarMusica();
  botoesMusica();
}

botoesSom();
botoesMusica();
document.addEventListener('visibilitychange',volume);
window.addEventListener('keydown',e=>{
  if (e.code==='KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey) alternarSom();
});

// Executar diretamente no gesto, inclusive ao voltar de uma interrupção do iOS.
export function liberarAudio() {
  const Contexto=window.AudioContext || window.webkitAudioContext;
  if (!Contexto) return;
  try {
    if (!ctx) {
      ctx=new Contexto();
      ctx.onstatechange=()=>{ if (ctx?.state==='running') atualizarMusica(); };
      compressor=ctx.createDynamicsCompressor();
      compressor.connect(ctx.destination);
      master=ctx.createGain();
      master.gain.value=0;
      master.connect(compressor);
      ruido=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
      const dados=ruido.getChannelData(0);
      for(let i=0;i<dados.length;i++) dados[i]=Math.random()*2-1;
      motor=criarMotor();
      criarBarramentoMusica();
      volume();
    }
    if (ctx.state!=='running') {
      ctx.resume().then(()=>atualizarMusica()).catch(()=>{});
    }
    const pulso=ctx.createBufferSource();
    pulso.buffer=ctx.createBuffer(1,1,ctx.sampleRate);
    pulso.connect(compressor);
    pulso.start();
  } catch { /* O jogo continua em navegadores sem áudio disponível. */ }
}
// Tenta iniciar assim que o jogo carrega (funciona onde autoplay é permitido).
liberarAudio();
for (const evento of ['pointerdown','touchstart','touchend','click','keydown']) {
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

// ---------- TRILHA SONORA ROCK ANOS 2000 (~152 BPM) ----------
function curvaDistorcao(quantidade) {
  const n=1024, curva=new Float32Array(n);
  for (let i=0;i<n;i++) {
    const x=(i*2)/n-1;
    curva[i]=Math.tanh(x*quantidade)/Math.tanh(quantidade);
  }
  return curva;
}

function criarBarramentoMusica() {
  musicaSaida=ctx.createGain();
  musicaSaida.gain.value=.72;
  musicaSaida.connect(compressor);
  musicaGanho=ctx.createGain();
  musicaGanho.gain.value=0;
  musicaGanho.connect(musicaSaida);

  // Guitarra base com distorção suave + simulação de gabinete 4x12 (não estridente).
  guitarraBus=ctx.createGain();
  guitarraBus.gain.value=.52;
  const passaAlta=ctx.createBiquadFilter();
  passaAlta.type='highpass';
  passaAlta.frequency.value=105;
  distorcaoGuitarra=ctx.createWaveShaper();
  distorcaoGuitarra.curve=curvaDistorcao(4.6);
  distorcaoGuitarra.oversample='2x';
  const gabinete=ctx.createBiquadFilter();
  gabinete.type='lowpass';
  gabinete.frequency.value=1650;
  gabinete.Q.value=.95;
  const medio=ctx.createBiquadFilter();
  medio.type='peaking';
  medio.frequency.value=680;
  medio.Q.value=1.1;
  medio.gain.value=2.4;
  guitarraBus.connect(passaAlta).connect(distorcaoGuitarra).connect(medio).connect(gabinete).connect(musicaGanho);

  // Baixo marcante.
  baixoBus=ctx.createGain();
  baixoBus.gain.value=.58;
  const filtroBaixo=ctx.createBiquadFilter();
  filtroBaixo.type='lowpass';
  filtroBaixo.frequency.value=410;
  filtroBaixo.Q.value=.8;
  baixoBus.connect(filtroBaixo).connect(musicaGanho);

  // Bateria rock pulsante.
  bateriaBus=ctx.createGain();
  bateriaBus.gain.value=.92;
  bateriaBus.connect(musicaGanho);
}

const BPM=152;
const COLCHEIA=60/BPM/2; // ~0.1974s por passo (8 passos por compasso)
const TOTAL_PASSOS=16*8; // 16 compassos em loop

// Notas em Hz (afinação padrão para power chords rock/skate-punk em Mi menor).
const NOTAS={
  E2:82.41, G2:98.00, A2:110.00, B2:123.47, C2:65.41, C3:130.81, D2:73.42, D3:146.83
};

// 16 compassos divididos em 4 seções para variar e não enjoar rápido:
// 0-3: Intro/Drive (Em - C - G - D)
// 4-7: Verso rápido (Em - G - D - C)
// 8-11: Refrão aberto (C - D - Em - G)
// 12-15: Ponte/Turnaround (Am - C - D - B)
const ACORDES=[
  NOTAS.E2, NOTAS.C3, NOTAS.G2, NOTAS.D3,
  NOTAS.E2, NOTAS.G2, NOTAS.D3, NOTAS.C3,
  NOTAS.C3, NOTAS.D3, NOTAS.E2, NOTAS.G2,
  NOTAS.A2, NOTAS.C3, NOTAS.D3, NOTAS.B2
];

// Baixo acompanha uma oitava abaixo (mantendo peso grave entre ~41–73 Hz).
const BAIXOS=[
  NOTAS.E2*.5, NOTAS.C2, NOTAS.G2*.5, NOTAS.D2,
  NOTAS.E2*.5, NOTAS.G2*.5, NOTAS.D2, NOTAS.C2,
  NOTAS.C2, NOTAS.D2, NOTAS.E2*.5, NOTAS.G2*.5,
  NOTAS.A2*.5, NOTAS.C2, NOTAS.D2, NOTAS.B2*.5
];

function tocarPowerChord(freq,t,duracao,volumeChord,abafado=false) {
  const g=ctx.createGain();
  g.gain.setValueAtTime(0,t);
  g.gain.linearRampToValueAtTime(volumeChord,t+.006);
  const fim=t+duracao;
  if (abafado) {
    g.gain.exponentialRampToValueAtTime(.0008,fim);
  } else {
    g.gain.setValueAtTime(volumeChord*.86,t+duracao*.45);
    g.gain.exponentialRampToValueAtTime(.0008,fim);
  }
  g.connect(guitarraBus);

  // Fundamental + quinta + oitava leve com micro-desafinação (parede de guitarras).
  const vozes=[
    [freq,-5],
    [freq*1.498,4],
    [freq*2.0,-3]
  ];
  for (const [hz,cents] of vozes) {
    const osc=ctx.createOscillator();
    osc.type='sawtooth';
    osc.frequency.setValueAtTime(hz,t);
    osc.detune.setValueAtTime(cents,t);
    osc.connect(g);
    osc.start(t);
    osc.stop(fim+.015);
  }
}

function tocarBaixo(freq,t,duracao,forca=.65) {
  const g=ctx.createGain();
  g.gain.setValueAtTime(0,t);
  g.gain.linearRampToValueAtTime(forca,t+.008);
  g.gain.exponentialRampToValueAtTime(.001,t+duracao);
  g.connect(baixoBus);

  const osc1=ctx.createOscillator();
  osc1.type='sawtooth';
  osc1.frequency.setValueAtTime(freq,t);
  const osc2=ctx.createOscillator();
  osc2.type='triangle';
  osc2.frequency.setValueAtTime(freq,t);
  const g2=ctx.createGain();
  g2.gain.value=.55;
  osc1.connect(g);
  osc2.connect(g2).connect(g);
  osc1.start(t); osc2.start(t);
  osc1.stop(t+duracao+.015); osc2.stop(t+duracao+.015);
}

function tocarBumbo(t,forca=.95) {
  const g=ctx.createGain();
  g.gain.setValueAtTime(forca,t);
  g.gain.exponentialRampToValueAtTime(.001,t+.16);
  g.connect(bateriaBus);
  const osc=ctx.createOscillator();
  osc.type='sine';
  osc.frequency.setValueAtTime(155,t);
  osc.frequency.exponentialRampToValueAtTime(44,t+.085);
  osc.connect(g);
  osc.start(t);
  osc.stop(t+.17);
  // Estalo curto do batedor.
  const click=ctx.createBufferSource();
  click.buffer=ruido;
  const f=ctx.createBiquadFilter();
  f.type='bandpass';
  f.frequency.value=2600;
  f.Q.value=1.2;
  const gc=ctx.createGain();
  gc.gain.setValueAtTime(forca*.22,t);
  gc.gain.exponentialRampToValueAtTime(.001,t+.016);
  click.connect(f).connect(gc).connect(bateriaBus);
  click.start(t);
  click.stop(t+.02);
}

function tocarCaixa(t,forca=.68) {
  // Ruído forte da esteira.
  const src=ctx.createBufferSource();
  src.buffer=ruido;
  const filtro=ctx.createBiquadFilter();
  filtro.type='bandpass';
  filtro.frequency.value=1850;
  filtro.Q.value=.75;
  const g=ctx.createGain();
  g.gain.setValueAtTime(forca,t);
  g.gain.exponentialRampToValueAtTime(.001,t+.14);
  src.connect(filtro).connect(g).connect(bateriaBus);
  src.start(t);
  src.stop(t+.15);

  // Corpo da pele.
  const osc=ctx.createOscillator();
  osc.type='triangle';
  osc.frequency.setValueAtTime(215,t);
  osc.frequency.exponentialRampToValueAtTime(118,t+.065);
  const go=ctx.createGain();
  go.gain.setValueAtTime(forca*.55,t);
  go.gain.exponentialRampToValueAtTime(.001,t+.085);
  osc.connect(go).connect(bateriaBus);
  osc.start(t);
  osc.stop(t+.095);
}

function tocarChimbal(t,aberto=false,forca=.16) {
  const dur=aberto?.19:.048;
  const src=ctx.createBufferSource();
  src.buffer=ruido;
  const filtro=ctx.createBiquadFilter();
  filtro.type='highpass';
  filtro.frequency.value=aberto?5800:7600;
  const g=ctx.createGain();
  g.gain.setValueAtTime(forca,t);
  g.gain.exponentialRampToValueAtTime(.001,t+dur);
  src.connect(filtro).connect(g).connect(bateriaBus);
  src.start(t);
  src.stop(t+dur+.01);
}

function tocarCrash(t,forca=.26) {
  const src=ctx.createBufferSource();
  src.buffer=ruido;
  const filtro=ctx.createBiquadFilter();
  filtro.type='highpass';
  filtro.frequency.value=4800;
  const g=ctx.createGain();
  g.gain.setValueAtTime(forca,t);
  g.gain.exponentialRampToValueAtTime(.001,t+.85);
  src.connect(filtro).connect(g).connect(bateriaBus);
  src.start(t);
  src.stop(t+.86);
}

function agendarPasso(passo,t) {
  const compasso=Math.floor(passo/8);
  const col=passo%8; // 0..7 (tempos 1, 1&, 2, 2&, 3, 3&, 4, 4&)
  const secao=Math.floor(compasso/4); // 0: intro, 1: verso, 2: refrão, 3: ponte
  const raiz=ACORDES[compasso];
  const baixo=BAIXOS[compasso];
  const virada=(compasso===15 && col>=4);

  // Guitarra base por seção.
  if (secao===0) {
    // Drive com acentos abertos nos tempos fortes e palm-mute no restante.
    const aberto=(col===0 || col===3 || col===6);
    tocarPowerChord(raiz,t,aberto?COLCHEIA*1.45:COLCHEIA*.62,aberto?.36:.23,!aberto);
  } else if (secao===1) {
    // Skate-punk rápido com abafados marcando o ritmo.
    if (col===0 || col===4) tocarPowerChord(raiz,t,COLCHEIA*1.35,.34,false);
    else if (col===2 || col===3 || col===6 || col===7) tocarPowerChord(raiz,t,COLCHEIA*.58,.21,true);
  } else if (secao===2) {
    // Refrão aberto e energético.
    if (col===0 || col===3 || col===4 || col===6) tocarPowerChord(raiz,t,COLCHEIA*1.75,.4,false);
    else tocarPowerChord(raiz,t,COLCHEIA*.8,.24,true);
  } else {
    // Ponte crescente com preparação para voltar ao início.
    if (virada) {
      tocarPowerChord(raiz,t,COLCHEIA*.85,.35,false);
    } else if (col%2===0) {
      tocarPowerChord(raiz,t,COLCHEIA*1.55,.37,false);
    }
  }

  // Baixo seguindo o riff.
  if (col===0 || col===2 || col===4 || col===6 || (secao>=1 && col===7)) {
    tocarBaixo(baixo,t,COLCHEIA*(secao===2?1.2:.92),col===0?.74:.58);
  }

  // Bateria.
  if (virada) {
    // Virada de caixa no fim do 16º compasso.
    tocarCaixa(t,col===7?.82:.55+(col-4)*.08);
    if (col===4) tocarBumbo(t,.85);
    return;
  }

  // Crash abrindo seções (compassos 0, 4, 8, 12) e reforço no refrão.
  if (col===0 && (compasso%4===0 || (secao===2 && compasso%2===0))) {
    tocarCrash(t,secao===2?.3:.24);
  }

  // Bumbo seco e pulsante.
  if (col===0 || col===4 || (secao!==1 && col===5) || (secao===1 && col===3)) {
    tocarBumbo(t,col===0?.96:.82);
  }
  // Caixa forte nos tempos 2 e 4 (col 2 e 6).
  if (col===2 || col===6) {
    tocarCaixa(t,.72);
  }
  // Chimbal conduzindo (mais aberto no refrão).
  tocarChimbal(t,secao===2 && col%2===0,col%2===0?.2:.12);
}

function iniciarSynth() {
  if (trilhaTimer || !ctx) return;
  proximoPasso=Math.max(proximoPasso,ctx.currentTime+.04);
  trilhaTimer=setInterval(()=>{
    if (!ctx || !musicaAudivel() || ctx.state!=='running') {
      pararSynth();
      return;
    }
    const limite=ctx.currentTime+.16;
    while (proximoPasso<limite) {
      agendarPasso(passoAtual,proximoPasso);
      proximoPasso+=COLCHEIA;
      passoAtual=(passoAtual+1)%TOTAL_PASSOS;
    }
  },40);
}

function pararSynth() {
  if (trilhaTimer) {
    clearInterval(trilhaTimer);
    trilhaTimer=null;
  }
  proximoPasso=0;
}

async function tentarCarregarMp3() {
  if (mp3Estado!=='pendente') return;
  mp3Estado='carregando';
  try {
    const resp=await fetch(URL_TRILHA);
    if (!resp.ok) { mp3Estado='ausente'; return; }
    const buf=await resp.arrayBuffer();
    if (!ctx) { mp3Estado='ausente'; return; }
    mp3Buffer=await ctx.decodeAudioData(buf);
    mp3Estado='pronto';
    // Se já estiver em corrida com música ligada, troca suavemente para o MP3.
    if (musicaAudivel() && ctx.state==='running') {
      pararSynth();
      iniciarMp3();
    }
  } catch {
    mp3Estado='ausente';
  }
}

function iniciarMp3() {
  if (!mp3Buffer || mp3Fonte || !ctx) return;
  const fonte=ctx.createBufferSource();
  fonte.buffer=mp3Buffer;
  fonte.loop=true;
  fonte.connect(musicaGanho);
  const offset=mp3Pausa%mp3Buffer.duration;
  mp3Inicio=ctx.currentTime-offset;
  fonte.start(0,offset);
  mp3Fonte=fonte;
}

function pararMp3() {
  if (!mp3Fonte) return;
  if (ctx && mp3Buffer) {
    mp3Pausa=(ctx.currentTime-mp3Inicio)%mp3Buffer.duration;
  }
  try { mp3Fonte.stop(); } catch {}
  mp3Fonte.disconnect();
  mp3Fonte=null;
}

function atualizarMusica() {
  if (!ctx || !musicaGanho) return;
  const agora=ctx.currentTime;
  if (musicaAudivel() && ctx.state==='running') {
    if (mp3Estado==='pendente') tentarCarregarMp3();
    musicaGanho.gain.cancelScheduledValues(agora);
    musicaGanho.gain.setTargetAtTime(VOLUME_MUSICA,agora,.12);
    if (mp3Estado==='pronto') {
      pararSynth();
      iniciarMp3();
    } else {
      pararMp3();
      iniciarSynth();
    }
  } else {
    musicaGanho.gain.cancelScheduledValues(agora);
    musicaGanho.gain.setTargetAtTime(0,agora,.09);
    pararSynth();
    pararMp3();
  }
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
