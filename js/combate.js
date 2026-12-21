import * as som from './audio.js';
import * as T from 'three';
import { ARMAS, COMBATE, FISICA, LIMITE_TRILHO } from './config.js';
import { criarParticulas } from './armas.js';

// A medida do golpe vai até a ponta do punho, pé ou arma. Some a largura
// do corpo que recebe o contato, sem exigir que as motos se atravessem.
const raioCorpo = .43;
const janela = 1.48;
const clamp = T.MathUtils.clamp;

// Uma única textura reutilizada na colisão, sem iluminação ou sombras extras.
function criarFumaca(cena) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d');
  for (let i=0;i<12;i++) {
    const x=48+Math.sin(i*2.4)*21, y=48+Math.cos(i*2.4)*16;
    const g=ctx.createRadialGradient(x,y,0,x,y,27);
    g.addColorStop(0,'#d2d8e393');
    g.addColorStop(1,'#8a93a500');
    ctx.fillStyle=g;
    ctx.fillRect(0,0,96,96);
  }
  const mapa=new T.CanvasTexture(canvas);
  mapa.colorSpace=T.SRGBColorSpace;
  const nuvem=new T.Sprite(new T.SpriteMaterial({map:mapa,depthWrite:false}));
  nuvem.visible=false;
  cena.add(nuvem);
  let idade=0;
  return {
    emitir(ponto) {
      nuvem.position.copy(ponto);
      nuvem.visible=true;
      idade=0;
    },
    atualizar(dt) {
      if (!nuvem.visible) return;
      idade+=dt;
      nuvem.position.y+=dt*1.3;
      nuvem.position.z+=dt*2;
      nuvem.scale.setScalar(.65+idade*3.5);
      nuvem.material.opacity=.65*Math.max(0,1-idade/.73);
      nuvem.visible=idade<.73;
    },
    limpar() { nuvem.visible=false; }
  };
}
function aoAlcance(r, moto, metros, lado, alcance) {
  const dx = (r.x-moto.raiz.position.x)*lado;
  return !r.queda && Math.abs(r.moto.altura-moto.altura)<.85 &&
    dx>0 && dx<=alcance+raioCorpo && Math.abs(r.metros-metros)<janela;
}

export function criarCombate(cena,fisica) {
  const faiscas = criarParticulas(cena), impacto = criarParticulas(cena);
  const fumaca=criarFumaca(cena), faiscasRival=criarParticulas(cena);
  const ponto = new T.Vector3();
  const aviso = document.getElementById('aviso');
  const setas = [document.getElementById('esquerda'),document.getElementById('direita')];
  let lenta, tremor, foco, mensagem, alerta, atraso, derrubados, escalaMinima, duracaoLenta, jogadorCaindo;

  function reiniciar() {
    derrubados = lenta = tremor = foco = mensagem = alerta = 0;
    atraso = 3.9;
    escalaMinima=.25;
    duracaoLenta=1.38;
    faiscas.limpar();
    fumaca.limpar();
    faiscasRival.limpar();
    impacto.limpar();
    aviso.hidden = true;
    for (const seta of setas) seta.hidden = true;
  }
  reiniciar();

  // A duração da câmera lenta e os avisos são contados no relógio real.
  function relogio(real) {
    lenta = Math.max(0,lenta-real);
    mensagem = Math.max(0,mensagem-real);
    tremor = Math.max(0,tremor-real*2.6);
    alerta = Math.max(0,alerta-real*2.5);
    aviso.hidden = mensagem<=0;
    return 1-(1-escalaMinima)*T.MathUtils.smoothstep(lenta,0,.38);
  }

  function ejetarJogador(moto,evento) {
    if (moto.caindo) return;
    lenta=duracaoLenta=1.38;
    escalaMinima=.25;
    tremor=evento.carro ? 2.6 : 1;
    foco=moto.raiz.position.x;
    som.tempoAudio(escalaMinima);
    som.queda(moto.amigo,true);
    moto.ejetar(fisica,{...evento,jogador:true});
    faiscas.emitir(ponto.set(foco,.45,evento.carro ? -.93 : 0),0xffad29);
    if (evento.carro) fumaca.emitir(ponto);
  }

  function derrubar(r,motivo,s,estrada,carro=null,lado=r.ladoImpacto) {
    const credito=!carro || r.creditoCarro>0;
    if (credito) {
      derrubados++;
      const nome = r.amigo.nome.toUpperCase();
      aviso.textContent = motivo==='trilho' ? nome+' FOI PRO GUARD-RAIL!' :
        carro ? nome+' VOOU POR CIMA DO CARRO!' : 'NOCAUTE EM '+nome+'!';
      aviso.hidden = false;
      mensagem = 1.63;
      if (!jogadorCaindo) {
        escalaMinima=carro ? .3 : .25;
        lenta=duracaoLenta=carro ? 1.18 : 1.38;
        tremor=1;
        foco=r.x;
      }
    }
    r.queda = { tempo:0, lado:motivo==='trilho' ? -lado : lado,
      altura:r.moto.altura, bateuNoCarro:!!carro };
    r.ataque = r.impulso = null;
    r.aviso = 0;
    // O impulso já deslocou a moto neste quadro, antes da renderização.
    estrada.posicionar(r.moto.raiz,s,r.metros-s,r.x);
    if (credito && !jogadorCaindo) som.tempoAudio(escalaMinima);
    som.queda(r.amigo,motivo!=='equilibrio');
    r.piloto.cair(fisica,{tipo:motivo==='equilibrio'?r.tipoImpacto:motivo,
      lado,velocidade:r.velocidade,credito,
      origemPista:{x:r.moto.raiz.position.x-r.x,y:r.moto.raiz.position.y},
      carro:carro && {x:carro.x,z:s-carro.metros,velocidade:carro.velocidade}});
    if (carro) r.velocidade=Math.max(4,carro.velocidade);
    r.moto.reiniciarSalto();
    ponto.copy(r.moto.raiz.position);
    ponto.y += .45;
    if (carro) ponto.z-=.93;
    if (ponto.z<6 && ponto.z>-85) faiscasRival.emitir(ponto,0xffad29);
  }

  function atingir(r,golpe,moto,s,estrada) {
    golpe.acertou = true;
    if (golpe.arma) moto.registrarAcertoArma();
    const arma = ARMAS[golpe.arma];
    const chute = golpe.tipo === 'chute';
    const duracao = arma ? .34 : chute ? .64 : .28;
    r.ladoImpacto = golpe.lado;
    r.tipoImpacto = golpe.tipo;
    r.creditoCarro=FISICA.creditoCarro;
    // Armas desgastam o equilíbrio. O chute mantém a função de arremessar
    // contra obstáculos. Uma raspada de arma não elimina um piloto saudável.
    r.impulso = { tempo:0, duracao, derrubaNaColisao:chute,
      velocidade:golpe.lado*golpe.forca*(arma ? 4.15 : chute ? 9.25 : 7.6) };
    r.vida = Math.max(0,r.vida-(arma?.dano ?? Math.round(27*golpe.forca)));
    r.recuperacao = duracao+.06;
    r.semDano = r.aviso = r.emPar = 0;
    r.ataque = null;
    r.espera = r.recuperacao;
    r.revanche = 3.6;
    ponto.copy(r.moto.raiz.position);
    ponto.y += r.moto.altura+(golpe.tipo==='chute' ? 1.05 : 1.47);
    impacto.emitir(ponto,0xffce52);
    if (!r.vida) derrubar(r,'equilibrio',s,estrada);
    som.golpe(golpe.tipo,golpe.arma);
  }

  function deslocar(r,dt,s,estrada) {
    const p = r.impulso;
    if (!p) return;
    const passo = Math.min(dt,p.duracao-p.tempo);
    const v = p.velocidade*(1-(p.tempo+passo/2)/p.duracao);
    p.tempo += passo;
    r.x += v*passo;
    r.vx = v;
    if (Math.abs(r.x)>=LIMITE_TRILHO) {
      r.x = Math.sign(r.x)*LIMITE_TRILHO;
      r.impulso = null;
      if (p.derrubaNaColisao) derrubar(r,'trilho',s,estrada);
      else faiscas.emitir(ponto.set(r.x,.48,r.moto.raiz.position.z),0xffb443);
      return;
    }
    if (p.tempo>=p.duracao) r.impulso = null;
  }

  // Verifica o trânsito mesmo quando o rival não está recebendo um golpe.
  function transito(r,dt,s,estrada) {
    r.protecaoRetorno=Math.max(0,r.protecaoRetorno-dt);
    r.esperaRaspao=Math.max(0,r.esperaRaspao-dt);
    if (r.protecaoRetorno>0) return;
    const contato=estrada.contatoCarro(r.metros,r.x,r.moto.altura,r.velocidade,dt,!!r.impulso);
    if (!contato) return;
    const {carro,lado,direto}=contato;
    if (direto) {
      r.metros=carro.metros-carro.raio;
      derrubar(r,'carro',s,estrada,carro,lado);
    } else if (!r.esperaRaspao) {
      r.esperaRaspao=.5;
      r.impulso=null;
      r.x=clamp(carro.x+lado*(carro.largura+.13),-LIMITE_TRILHO,LIMITE_TRILHO);
      r.vx=lado*4;
      r.velocidade*=.94;
      r.vida=Math.max(1,r.vida-6);
      r.semDano=0;
      r.recuperacao=.18;
      if (Math.abs(r.metros-s)<35) {
        ponto.copy(r.moto.raiz.position);
        ponto.y+=.4;
        faiscasRival.emitir(ponto,0xffb443);
      }
    }
  }

  function contraAtacar(r,moto,s,dt,agressividade) {
    r.espera = Math.max(0,r.espera-dt);
    r.revanche = Math.max(0,r.revanche-dt);
    const lado = Math.sign(r.x-moto.raiz.position.x);
    const alcance = ARMAS[r.arma]?.alcance ?? COMBATE.chute.alcance;
    const perto = !moto.caindo && !r.recuperacao && aoAlcance(r,moto,s,lado,alcance);
    if (r.ataque) {
      const a = r.ataque;
      const dados = ARMAS[a.arma] ?? COMBATE[a.tipo];
      a.fase += dt/(dados.duracao ?? FISICA.ataque);
      if (!a.acertou && a.fase>=.32 && a.fase<=.61 && perto &&
          aoAlcance(r,moto,s,-a.lado,dados.alcance)) {
        a.acertou = true;
        if (moto.receberGolpe(a.lado,dados.forca)) {
          som.golpe(a.tipo,a.arma);
          if (a.arma && --r.usos===0) {
            som.quebra(a.arma);
            r.arma=null;
            r.piloto.equipar(null);
          }
          alerta = .8;
          tremor = .52;
          impacto.emitir(ponto.set(moto.raiz.position.x,1.32,0),0xff5733);
        }
      }
      if (a.fase>=1) r.ataque = null;
      return;
    }
    if (!perto || (r.aviso && r.ladoAviso!==lado)) {
      r.emPar = r.aviso = 0;
      return;
    }
    r.emPar += dt;
    if (r.aviso>0) {
      r.aviso = Math.max(0,r.aviso-dt);
      if (!r.aviso) {
        const soco = aoAlcance(r,moto,s,lado,COMBATE.soco.alcance) && Math.random()>.46;
        r.ataque = { tipo:r.arma?'arma':soco?'soco':'chute', arma:r.arma, lado:-lado, fase:0 };
        r.espera = 2.7/(.6+agressividade);
        r.revanche = 0;
        r.emPar = 0;
      }
    } else if (!r.espera && (r.revanche>0 ||
        (r.emPar>1.4/(.4+agressividade) && !atraso && Math.random() < dt*r.amigo.agressividade*3.9*agressividade))) {
      // Resposta garantida ao recuperar o alcance, com aviso para o desvio.
      r.aviso = r.revanche>0 ? .34 : .48;
      r.ladoAviso = lado;
      atraso = 2/(.44+agressividade);
    }
  }

  function atualizar(dt,moto,s,rivais,estrada) {
    jogadorCaindo=moto.caindo;
    faiscas.atualizar(dt);
    fumaca.atualizar(dt);
    faiscasRival.atualizar(dt);
    impacto.atualizar(dt);
    atraso = Math.max(0,atraso-dt);
    if (moto.tempoQueda>=.21 && moto.tempoQueda<.88 && moto.tempoQueda%.21<dt) {
      faiscas.emitir(ponto.set(moto.raiz.position.x,.1,.4),0xffad29);
    }
    if (moto.raspou && !moto.caindo) {
      som.batida();
      tremor = .74;
      alerta = .7;
      faiscas.emitir(ponto.set(moto.raspou*LIMITE_TRILHO,.57,.2),0xffb63c);
    }
    const golpe = moto.golpeAtual;
    let alvo = null, melhor = Infinity;
    for (const r of rivais) {
      if (r.queda) {
        const t=r.queda.tempo;
        if (r.queda.bateuNoCarro && r.moto.raiz.visible && t>=.2 && t<.8 && t%.2<dt) {
          ponto.copy(r.moto.raiz.position);
          ponto.y+=.12;
          faiscasRival.emitir(ponto,0xffad29);
        }
        continue;
      }
      r.creditoCarro=Math.max(0,r.creditoCarro-dt);
      deslocar(r,dt,s,estrada);
      if (!r.queda) transito(r,dt,s,estrada);
      if (r.queda) continue;
      r.semDano += dt;
      if (r.semDano>5) r.vida = Math.min(100,r.vida+dt*4);
      if (!moto.caindo && golpe?.ativo && !golpe.acertou &&
          aoAlcance(r,moto,s,golpe.lado,golpe.alcance)) {
        const distancia = Math.abs(r.x-moto.raiz.position.x)+Math.abs(r.metros-s)*.4;
        if (distancia<melhor) { melhor = distancia; alvo = r; }
      }
    }
    if (alvo) atingir(alvo,golpe,moto,s,estrada);
    for (const r of rivais) if (!r.queda) contraAtacar(r,moto,s,dt,estrada.nivel.agressividade);

    const alcance = moto.arma ? ARMAS[moto.arma].alcance : COMBATE.chute.alcance;
    for (let i=0;i<2;i++) {
      const lado = i ? 1 : -1;
      const seta = setas[i];
      const perto = !moto.caindo && rivais.find(r => aoAlcance(r,moto,s,lado,alcance));
      seta.hidden = !perto || lenta>0;
      if (!perto) continue;
      const perigo = perto.aviso>0 || !!perto.ataque;
      seta.classList.toggle('perigo',perigo);
      const texto = perigo ? '!' : !moto.arma && !aoAlcance(perto,moto,s,lado,COMBATE.soco.alcance)
        ? 'Chute' : lado<0 ? '«' : '»';
      if (seta.textContent!==texto) seta.textContent = texto;
    }
  }
  return { reiniciar, relogio, atualizar, ejetarJogador, get derrubados() { return derrubados; },
    get duracaoLenta() { return duracaoLenta; },
    get foco() { return foco; }, get alerta() { return alerta; },
    get tremor() { return tremor; }, get lenta() { return lenta; } };
}
