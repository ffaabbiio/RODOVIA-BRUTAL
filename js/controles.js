import { COMBATE } from './config.js';

const teclas = new Map([
  ['ArrowLeft', -1], ['KeyA', -1], ['ArrowRight', 1], ['KeyD', 1]
]);
const golpes = new Map([['KeyZ', -1], ['KeyJ', -1], ['KeyX', 1], ['KeyK', 1]]);

const atalhos = {
  ArrowUp:'cima', KeyW:'cima', ArrowDown:'baixo', KeyS:'baixo',
  ArrowLeft:'esquerda', KeyA:'esquerda', ArrowRight:'direita', KeyD:'direita',
  Enter:'confirmar', NumpadEnter:'confirmar', Space:'confirmar', Escape:'pausa', KeyP:'pausa'
};

export function criarControles(tela, navegar, emCorrida, informarModo, armado) {
  const pressionadas = new Set();
  const base = document.getElementById('analogico');
  const manopla = document.getElementById('manopla');
  const botoes = document.querySelectorAll('#ataques button');
  const anteriores = new Map();
  let guia = null, direcaoTouch = 0, ataque = null, modo;
  // Identificadores independentes preservam o multitouch. Uma pressão já
  // disparada sai do mapa, portanto a soltura nunca gera um segundo golpe.
  const segurando = new Map();
  function pressionar(id,lado,agora = performance.now()) {
    if (armado()) ataque = { lado, tipo:'arma' };
    else segurando.set(id,{ lado, inicio:agora });
  }
  function liberar(id,agora = performance.now()) {
    const botao = segurando.get(id);
    if (!botao) return;
    const longo = agora - botao.inicio >= COMBATE.limiteMs;
    ataque = { lado:botao.lado, tipo:armado() ? 'arma' : longo ? 'chute' : 'soco' };
    segurando.delete(id);
  }
  // Um PC também pode ter tela sensível ao toque. Verifique o tipo de
  // dispositivo antes de habilitar a interface do celular.
  const celular = navigator.userAgentData?.mobile ??
    /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(navigator.userAgent);
  const toqueDisponivel = celular && navigator.maxTouchPoints > 0;
  const padrao = () => toqueDisponivel && matchMedia('(pointer: coarse)').matches
    ? 'toque' : 'teclado';

  function mudar(novo) {
    if (novo === 'toque' && !toqueDisponivel) return;
    if (modo === novo) return;
    if (modo === 'toque') limpar();
    modo = novo;
    informarModo(modo);
  }
  mudar(padrao());

  function limpar() {
    soltar();
    for (const botao of botoes) botao.classList.remove('ativo');
    pressionadas.clear();
    segurando.clear();
    ataque = null;
  }

  window.addEventListener('keydown', e => {
    if (!emCorrida()) {
      if (!e.repeat) {
        mudar('teclado');
        navegar(e.code==='Tab' ? (e.shiftKey?'cima':'baixo') : atalhos[e.code] || 'outra');
      }
      if (atalhos[e.code] || e.code==='Tab') e.preventDefault();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) navegar('pausa');
      return;
    }
    if (!teclas.has(e.code) && !golpes.has(e.code)) return;
    e.preventDefault();
    mudar('teclado');
    if (teclas.has(e.code)) pressionadas.add(e.code);
    else if (!e.repeat) pressionar(e.code,golpes.get(e.code),e.timeStamp);
  });
  window.addEventListener('keyup', e => {
    pressionadas.delete(e.code);
    liberar(e.code,e.timeStamp);
  });
  window.addEventListener('blur', limpar);

  // Cada polegar mantém sua própria captura mesmo se sair do botão.
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') mudar('toque');
  });
  function mover(e) {
    if (guia !== e.pointerId) return;
    const r = base.getBoundingClientRect();
    const curso = r.width * .25;
    const x = Math.max(-1, Math.min(1, (e.clientX-r.left-r.width/2)/curso));
    direcaoTouch = Math.sign(x)*Math.max(0, (Math.abs(x)-.1)/.9);
    manopla.style.transform = 'translateX(' + x*curso + 'px)';
  }
  function soltar() {
    guia = null;
    direcaoTouch = 0;
    base.classList.remove('ativo');
    manopla.style.transform = '';
  }
  base.addEventListener('pointerdown', e => {
    if (guia !== null) return;
    guia = e.pointerId;
    base.setPointerCapture(guia);
    base.classList.add('ativo');
    mover(e);
  });
  base.addEventListener('pointermove', mover);
  for (const botao of botoes) {
    botao.addEventListener('pointerdown', e => {
      botao.setPointerCapture(e.pointerId);
      botao.classList.add('ativo');
      pressionar(e.pointerId,Number(botao.dataset.lado),e.timeStamp);
    });
  }
  for (const tipo of ['pointerup','pointercancel','lostpointercapture']) {
    base.addEventListener(tipo, e => { if (guia === e.pointerId) soltar(); });
    for (const botao of botoes) botao.addEventListener(tipo, e => {
      botao.classList.remove('ativo');
      if (tipo === 'pointerup') liberar(e.pointerId,e.timeStamp);
      else segurando.delete(e.pointerId);
    });
  }
  document.getElementById('touch').addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });
  window.addEventListener('gamepaddisconnected', e => {
    anteriores.delete(e.gamepad.index);
    for (let i=0;i<2;i++) segurando.delete('pad'+e.gamepad.index+'-'+i);
    if (modo === 'controle') mudar(padrao());
  });

  // Um navegador incorporado pode bloquear a API por política de permissões.
  // Nesse caso, teclado e toque continuam funcionando normalmente.
  let gamepadPermitido = typeof navigator.getGamepads === 'function';
  function listarControles() {
    if (!gamepadPermitido) return [];
    try {
      return navigator.getGamepads();
    } catch (erro) {
      gamepadPermitido = false;
      console.warn('Acesso aos controles indisponível.', erro);
      return [];
    }
  }

  // A mesma leitura atende corrida e menus. Botões agem na borda de
  // pressão, direções repetem com atraso para permitir percorrer a lista.
  function ler() {
    let esquerda = false, direita = false;
    for (const tecla of pressionadas) {
      if (teclas.get(tecla) < 0) esquerda = true;
      else direita = true;
    }
    let eixo = Number(direita) - Number(esquerda) || direcaoTouch;
    for (const pad of listarControles()) {
      if (!pad?.connected) continue;
      const botao = i => !!pad.buttons[i]?.pressed;
      const bruto = pad.axes[0] || 0;
      const analogico = Math.sign(bruto) * Math.max(0, (Math.abs(bruto) - .15) / .85);
      const direcao = Number(botao(15)) - Number(botao(14)) || analogico;
      const antes = anteriores.get(pad.index) || {};
      const botoes = Array.from(pad.buttons,b => b.pressed);
      const novo = i => botoes[i] && !antes.botoes?.[i];
      const vertical = Number(botao(13))-Number(botao(12)) || pad.axes[1] || 0;
      const seta = Math.abs(vertical)>.52 ? (vertical>0?'baixo':'cima')
        : Math.abs(direcao)>.48 ? (direcao>0?'direita':'esquerda') : null;
      const agora = performance.now();
      const repetir = seta && (seta!==antes.seta || agora>=antes.prazo);
      const prazo = repetir ? agora+(seta===antes.seta ? 175 : 380) : antes.prazo;
      const golpesPad = [botao(4)||botao(2),botao(5)||botao(1)];
      anteriores.set(pad.index,{ botoes, seta, prazo, golpesPad });
      if (seta || botoes.some(Boolean) || (emCorrida() && direcao)) mudar('controle');
      if (!emCorrida()) {
        if (novo(9)) navegar('start');
        else if (novo(0) || novo(2)) navegar('confirmar');
        else if (novo(1)) navegar('voltar');
        else if (botoes.some((_,i)=>novo(i) && (i<12 || i>15))) navegar('outra');
        else if (repetir) navegar(seta);
        continue;
      }
      if (novo(9)) { navegar('pausa'); continue; }
      if (Math.abs(direcao) > Math.abs(eixo)) eixo = direcao;
      for (let i=0;i<2;i++) {
        const id = 'pad'+pad.index+'-'+i;
        if (golpesPad[i] && !antes.golpesPad?.[i]) pressionar(id,i ? 1 : -1);
        if (!golpesPad[i] && antes.golpesPad?.[i]) liberar(id);
      }
    }
    const agora = performance.now();
    for (const [id,p] of segurando) {
      if (agora-p.inicio >= COMBATE.limiteMs) liberar(id,agora);
    }
    const estado = { eixo, ataque };
    ataque = null;
    return estado;
  }
  return { ler, limpar };
}
