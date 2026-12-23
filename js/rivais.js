import * as T from 'three';
import { AMIGOS, ARMAS, COMBATE, FISICA, LIMITE_TRILHO, PISTA, velocidadeBase } from './config.js';
import { criarMoto } from './moto.js';
import { carregarPersonagem } from './personagem.js';

const { clamp, damp, smoothstep } = T.MathUtils;
const faixa = PISTA.larguraFaixa;
const limite = LIMITE_TRILHO-.52;
const grid = [.42,2.7,9,16,24,34,45,56,69,-9,-17,-26,-36,-47,-59,-72,-86];
const armas=Object.keys(ARMAS);

// Uma textura por piloto. Só se redesenha quando muda a barra ou o aviso.
function criarPlaca(amigo) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 88;
  const ctx = canvas.getContext('2d');
  const mapa = new T.CanvasTexture(canvas);
  mapa.colorSpace = T.SRGBColorSpace;
  mapa.generateMipmaps = false;
  mapa.minFilter = T.LinearFilter;
  const sprite = new T.Sprite(new T.SpriteMaterial({map:mapa,depthWrite:false,fog:false}));
  const cor = '#'+new T.Color(amigo.corMoto).lerp(new T.Color(0xffffff),.16).getHexString();
  let ultimoValor, ultimoAviso;
  function pintar(vida,aviso) {
    const valor = Math.ceil(vida);
    if (ultimoValor===valor && ultimoAviso===aviso) return;
    ultimoValor = valor;
    ultimoAviso = aviso;
    ctx.clearRect(0,0,256,88);
    ctx.fillStyle = aviso ? '#ba2317' : '#100d23e6';
    ctx.beginPath();
    ctx.roundRect(3,3,250,82,19);
    ctx.fill();
    ctx.strokeStyle = aviso ? '#fff165' : '#ffffff66';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = aviso ? '#fff165' : '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'italic 900 38px Arial';
    ctx.fillText((aviso?'!  ':'')+amigo.nome,126,45,215);
    ctx.fillStyle = '#494562';
    ctx.fillRect(23,58,210,10);
    ctx.fillStyle = valor<33 ? '#ff4c41' : cor;
    ctx.fillRect(23,58,2.1*valor,10);
    mapa.needsUpdate = true;
  }
  return { sprite, pintar };
}

async function criarRival(amigo,indice,cena,modelo) {
  const moto = await criarMoto(amigo.corMoto,modelo);
  const placa = criarPlaca(amigo);
  moto.raiz.name = amigo.nome;
  moto.raiz.add(placa.sprite);
  cena.add(moto.raiz);
  return { moto, amigo, placa, indice };
}

function prepararRival(r,metros) {
  const i = r.indice;
  r.metros = metros;
  r.lado = i%2 ? 1 : -1;
  r.x = i===0 ? -1.46 : i===1 ? 2.88 : r.lado*(2.2+i%3*.95);
  // Há carros a apenas seis metros destas duas posições na largada.
  if (i===5 || i===8) r.x=r.lado*1.65;
  r.velocidade = FISICA.inicial;
  r.vida = 100;
  r.ataque = r.queda = r.impulso = null;
  r.creditoCarro=r.esperaRaspao=0;
  r.protecaoRetorno=0;
  r.vx = r.aviso = r.emPar = r.recuperacao = r.semDano = r.revanche = 0;
  r.espera = i%3*.55;
  r.tempoPose = .15;
  r.moto.chassi.rotation.set(0,0,0);
  r.moto.reiniciarSalto();
  r.arma=null;
  r.nivel=0;
  r.piloto.reiniciar();
}

// Avalia os obstáculos no espaço da pista, sem raycasts. Considera o tempo
// até alcançar a traseira do carro e também a faixa de saída.
function desviar(r,alvo,objetos) {
  let proximo, menor = Infinity;
  for (const o of objetos) {
    if (o.atingido) continue;
    const d = o.metros-r.metros;
    if (d < -o.raio-.6 || d>Math.max(8,(r.velocidade-o.velocidade)*.85+4)) continue;
    if (Math.abs(o.x-alvo)>1.64 && Math.abs(o.x-r.x)>1.62) continue;
    if (d<menor) { menor = d; proximo = o; }
  }
  if (!proximo) return alvo;
  const x = proximo.x;
  let lado = Math.sign(r.x-x) || r.lado;
  if (Math.abs(x+lado*2.25)>limite) lado *= -1;
  const destino = x+lado*2.28;
  for (const o of objetos) {
    if (o===proximo || o.atingido || Math.abs(o.metros-proximo.metros)>7) continue;
    if (Math.abs(o.x-destino)<1.5 && Math.abs(x-lado*2.15)<limite) return x-lado*2.15;
  }
  return destino;
}

function pilotar(r,dt,s,moto,estrada,lista,tempo,vantagem) {
  const d = r.metros-s;
  const x = moto.raiz.position.x;
  // Mesmo quem estava ultrapassando volta a buscar o jogador após apanhar.
  const nivel=estrada.nivel;
  const duelo = r.posto<(nivel.numero===1 ? 1 : 2) || r.revanche>0;
  const variacao = Math.sin(tempo*.79+r.indice*2);
  const meta = duelo ? .13+variacao*.55 : grid[r.posto]+variacao*3-vantagem;
  // O erro de distância corrige o ritmo, preservando a velocidade de cada amigo.
  const ganho = duelo ? .96+.49*nivel.agressividade : .54;
  const ajuste = clamp((meta-d)*ganho,-12,16);
  const ritmo = moto.velocidade*(duelo ? 1 : r.amigo.velocidade);
  const recuperar = moto.recuperando ? -3.1 : 0;
  const desejada = clamp(ritmo+ajuste+recuperar+3*r.moto.turbo,7,Math.max(FISICA.maxima,ritmo)+16);
  r.velocidade = damp(r.velocidade,desejada,duelo ? 5 : 2.4,dt);
  r.metros += r.velocidade*dt;
  r.recuperacao = Math.max(0,r.recuperacao-dt);
  if (r.impulso) return;
  let alvo = r.lado*faixa + variacao*1.32;
  if (duelo || Math.abs(d)<4) {
    if (Math.abs(d)>2.8) r.lado = Math.sign(r.x-x) || r.lado;
    if (Math.abs(x+r.lado*1.2)>limite && Math.abs(d)>2.3) r.lado *= -1;
    alvo = x+r.lado*(duelo ? 1.28-.09*nivel.agressividade : 2.3);
  } else if (Math.sin(tempo*.31+r.indice)> .57) {
    alvo = variacao*1.25;
  }
  if (nivel.numero>=4 && r.posto===2 && d>3 && d<13) alvo=x;
  if (r.moto.altura<.25) alvo = desviar(r,alvo,estrada.objetos);
  for (const outro of lista) {
    if (outro===r || outro.queda || Math.abs(outro.metros-r.metros)>2.55) continue;
    const separacao = r.x-outro.x;
    if (Math.abs(separacao)<1.37) alvo = outro.x+(Math.sign(separacao)||r.lado)*1.47;
  }
  if (r.recuperacao>0) alvo = r.x;
  const anterior = r.x;
  const passo = (duelo?8.3:6.5)*dt;
  r.x += clamp((alvo-r.x)*(1-Math.exp(-8*dt)),-passo,passo);
  // Conserva o lado durante o emparelhamento para não atravessar o jogador.
  if (Math.abs(d)<2.15) {
    const lado = Math.sign(anterior-x)||r.lado;
    if ((r.x-x)*lado<1.09) {
      // Sem espaço junto à defensa, freia e deixa a moto do jogador passar.
      if (Math.abs(x+lado*1.09)>LIMITE_TRILHO) {
        r.velocidade = Math.max(5,moto.velocidade-6);
        r.lado = -lado;
      }
      r.x = x+lado*1.09;
    }
  }
  r.x = clamp(r.x,-LIMITE_TRILHO,LIMITE_TRILHO);
  r.vx = damp(r.vx,(r.x-anterior)/dt,10,dt);
}

function animarQueda(r,dt,s,estrada,velocidade) {
  const q = r.queda;
  const t = q.tempo += dt;
  const {chassi,raiz} = r.moto;
  r.placa.sprite.visible = false;
  // Conserva a inércia no primeiro instante. O atrito passa a dominar na aterrissagem.
  if (t<.67 && !q.bateuNoCarro) r.velocidade = Math.max(0,velocidade-1.6);
  else r.velocidade *= Math.exp(-dt*2.8);
  r.metros += r.velocidade*dt;
  r.x = clamp(r.x+q.lado*dt*3*Math.exp(-t*2),-LIMITE_TRILHO,LIMITE_TRILHO);
  const d = r.metros-s;
  estrada.posicionar(raiz,s,d,r.x);
  chassi.rotation.z = -q.lado*1.52*smoothstep(t,0,.38);
  chassi.rotation.y = q.lado*t*1.1;
  const levantar=q.bateuNoCarro ? .46*Math.sin(Math.PI*Math.min(1,t/.34)) : 0;
  chassi.rotation.x=-levantar;
  chassi.position.y = Math.max(.22*smoothstep(t,0,.38)+.78*Math.sin(levantar),q.altura-11*t*t);
  raiz.visible = d > -5.2 && t<1.7;
  if (t>=3.25) {
    // Volta fora do enquadramento, mantendo os metros efetivamente perdidos.
    prepararRival(r,Math.min(s-10,r.metros));
    r.protecaoRetorno=FISICA.invencibilidade;
    r.velocidade = Math.max(13,velocidade*.82);
    raiz.visible = false;
  }
}

function desenhar(r,dt,s,estrada,velocidade) {
  if (r.queda) { animarQueda(r,dt,s,estrada,velocidade); return; }
  const d = r.metros-s;
  const {raiz,chassi} = r.moto;
  raiz.visible = d>-3.45 && d<96;
  if (!raiz.visible) return;
  r.moto.simplificar(d>23);
  r.moto.iluminar(estrada.noite);
  estrada.posicionar(raiz,s,d,r.x);
  const tombar = clamp(-r.vx*.055-estrada.curva(r.metros)*.14,-.54,.54);
  chassi.rotation.z = damp(chassi.rotation.z,tombar,12,dt);
  chassi.rotation.y = clamp(-r.vx*.018,-.18,.18);
  r.moto.girarRodas(r.velocidade*dt);
  r.tempoPose += dt;
  const intervalo = d<12 ? 0 : d<28 ? 1/22 : 1/8;
  if (r.tempoPose>=intervalo) {
    r.piloto.atualizar(r.tempoPose,chassi.rotation.z,r.ataque);
    r.tempoPose = 0;
  }
  const placa = r.placa.sprite;
  placa.visible = d<26 && d>-2.5;
  if (placa.visible) {
    const alerta = r.aviso>0 || !!r.ataque;
    r.placa.pintar(r.vida,alerta);
    const largura = clamp((6.35+d)*Math.max(.122,56/innerHeight),.71,2.04)*(alerta ? 1.17 : 1);
    placa.position.set(-Math.sin(chassi.rotation.z)*r.piloto.altura, r.moto.altura+r.piloto.altura+.09+largura*.18,0);
    placa.scale.set(largura,largura*.344,1);
    placa.material.opacity = (1-smoothstep(d,16,26))*smoothstep(d,-2.5,-1.3);
  }
}

export async function criarRivais(cena,jogador,progresso,modelo=jogador.moto) {
  let carregados = 0;
  // Se o jogador escolher a moto de um amigo, os dois trocam de moto.
  const lista = await Promise.all(AMIGOS.filter(a => a.id!==jogador.id).map(async (a,i) => {
    const r = await criarRival(a,i,cena,a.moto===modelo ? jogador.moto : a.moto);
    r.piloto = await carregarPersonagem(r.amigo.arquivoGlb,r.moto.banco,cena);
    progresso(++carregados);
    return r;
  }));
  let tempo, troca, vez, vantagem, sofreuImpacto, velocidade;
  function reiniciar(s=0) {
    tempo = vez = vantagem = 0;
    sofreuImpacto = false;
    velocidade = velocidadeBase(s);
    troca = 5.8;
    for (const r of lista) {
      r.posto = r.indice;
      prepararRival(r,s+grid[r.indice]);
      r.velocidade=velocidade;
    }
  }
  reiniciar();
  function atualizar(dt,s,moto,estrada) {
    tempo += dt;
    velocidade = moto.velocidade;
    // Um trecho limpo permite ultrapassar a fila inteira. O efeito elástico
    // limita as diferenças sem reservar uma colocação fixa para o jogador.
    if (moto.recuperando && !sofreuImpacto) vantagem -= 16;
    sofreuImpacto = moto.recuperando;
    const nivel=estrada.nivel;
    vantagem = clamp(vantagem+dt*(velocidade-velocidadeBase(s)+3)*.15,-24,35);
    // Alterna quem disputa cada lado, trazendo gente do fundo e da frente.
    if (tempo>=troca) {
      const anterior = lista.find(r=>r.posto===vez%2);
      const entrada = lista.find(r=>r.posto===2+((vez*7+7)%(lista.length-2)));
      [anterior.posto,entrada.posto] = [entrada.posto,anterior.posto];
      entrada.lado = vez%2 ? 1 : -1;
      troca += 5.7-1.45*nivel.agressividade;
      vez++;
    }
    for (const r of lista) {
      if (r.queda) continue;
      if (r.nivel!==nivel.numero) {
        r.nivel=nivel.numero;
        if (!r.arma && !r.ataque && (r.indice*7)%lista.length<nivel.armados) {
          r.arma=armas[r.indice%armas.length];
          r.usos=COMBATE.usos;
          r.piloto.equipar(r.arma,false);
        }
      }
      pilotar(r,dt,s,moto,estrada,lista,tempo,vantagem);
      estrada.avancarSalto(r.moto,r.metros,r.x,r.velocidade,dt);
    }
  }
  function renderizar(dt,s,estrada) {
    let posicao = 1;
    for (const r of lista) {
      desenhar(r,dt,s,estrada,velocidade);
      if (r.metros>s) posicao++;
    }
    return posicao;
  }
  // Prioridade para quem está perto. Evita desenhar dois nomes no mesmo
  // espaço e corta etiquetas parciais nas bordas de uma tela estreita.
  const ordem = [...lista], visiveis = [], ponto = new T.Vector3();
  for (const r of lista) r.caixa = new T.Box2();
  function enquadrarPlacas(camera,seguirQueda) {
    camera.updateMatrixWorld();
    visiveis.length = 0;
    ordem.sort((a,b) => a.metros-b.metros);
    for (const r of ordem) {
      const placa = r.placa.sprite;
      if (seguirQueda) {
        placa.visible=false;
        // A câmera da queda pode passar por dentro do pelotão.
        if (r.moto.raiz.visible && !r.queda) {
          ponto.copy(r.moto.raiz.position);
          ponto.y+=1;
          ponto.applyMatrix4(camera.matrixWorldInverse);
          if (ponto.z>-5.8 && Math.abs(ponto.x)<1.15 && Math.abs(ponto.y)<1.7) r.moto.raiz.visible=false;
        }
        continue;
      }
      if (!r.moto.raiz.visible || !placa.visible) continue;
      placa.getWorldPosition(ponto).applyMatrix4(camera.matrixWorldInverse);
      const w = placa.scale.x*camera.projectionMatrix.elements[0]/(-2*ponto.z);
      const h = w*camera.aspect*.344;
      ponto.applyMatrix4(camera.projectionMatrix);
      r.caixa.min.set(ponto.x-w,ponto.y-h);
      r.caixa.max.set(ponto.x+w,ponto.y+h);
      if (Math.abs(ponto.x)+w>1 || visiveis.some(c=>c.intersectsBox(r.caixa))) placa.visible = false;
      else visiveis.push(r.caixa);
    }
  }
  function descartar() {
    for (const r of lista) {
      r.piloto.descartar();
      r.moto.descartar();
      r.placa.sprite.material.map.dispose();
      r.placa.sprite.material.dispose();
    }
  }
  return { lista, atualizar, renderizar, reiniciar, enquadrarPlacas, descartar };
}
