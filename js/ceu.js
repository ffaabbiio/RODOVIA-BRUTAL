import * as T from 'three';

// Panorama pintado uma vez a cada mudança de proporção, independente da malha da pista.
export function criarCeu(aspecto, abertura = false, periodo = 2) {
  const dia=periodo===0, noite=periodo===3;
  const tela = document.createElement('canvas');
  // Margem lateral para o panorama acompanhar a mudança de direção.
  const w = tela.width = Math.min(abertura?2560:1920, Math.round((abertura?1440:1000)*aspecto/.86));
  const h = tela.height = Math.round(w*.86/aspecto);
  const ctx = tela.getContext('2d');
  let semente = 414;
  const sorte = () => (semente = (semente*16807)%2147483647)/2147483647;
  function gradiente(y, fim, cores) {
    const g = ctx.createLinearGradient(0,y,0,fim);
    cores.forEach(([p, cor]) => g.addColorStop(p,cor));
    ctx.fillStyle = g;
    ctx.fillRect(0,y,w,fim-y);
  }
  const linha = h*(abertura ? .524 : .356);
  const solX = w*(abertura ? .724 : .648), solY = linha-h*(abertura ? .089 : .115);
  const raio = Math.min(w*.095,h*(abertura ? .105 : .087));
  gradiente(0,linha,dia ? [[0,'#1588e7'],[.6,'#59caff'],[1,'#ffe9b5']] :
    noite ? [[0,'#070e2a'],[.5,'#182452'],[1,'#665882']] : [[0,'#413688'],[.27,'#9754ae'],[.55,'#fa7194'],[.78,'#ff965e'],[1,'#ffe694']]);
  const brilho = ctx.createRadialGradient(solX,solY,raio*.7,solX,solY,h*.38);
  brilho.addColorStop(0,noite?'#98ceff60':'#ffe26ace');
  brilho.addColorStop(.35,noite?'#7277fc22':dia?'#fffddd66':'#ff954365');
  brilho.addColorStop(1,'#ff996600');
  ctx.fillStyle = brilho;
  ctx.fillRect(0,0,w,linha);
  for (let i=0; i<96; i++) {
    ctx.fillStyle = 'rgba(255,255,255,' + sorte()*.7 + ')';
    ctx.fillRect(sorte()*w,sorte()*h*.16,1+sorte()*1.8,1.4);
  }
  // Bancos finos de nuvens iluminados pelo horizonte.
  for (let i=0; i<26; i++) {
    const x = sorte()*w, y = (.08+sorte()*.21)*h;
    for (let j=0; j<6; j++) {
      ctx.fillStyle = dia ? '#ffffff80' : noite ? '#8087b722' : j%3 ? '#ff9a9d48' : '#ffce9470';
      const dx = x + sorte()*.16*h, dy = y+sorte()*.017*h;
      ctx.beginPath();
      ctx.ellipse(dx,dy,(.015+sorte()*.115)*h,h*(.0006+sorte()*.0025),-.012,0,Math.PI*2);
      ctx.fill();
    }
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(solX,solY,raio,0,Math.PI*2);
  ctx.clip();
  gradiente(solY-raio,solY+raio,noite ? [[0,'#ffffff'],[1,'#9fcdff']] : [[0,'#ffffec'],[.53,'#fffdb3'],[1,'#ffb64e']]);
  ctx.fillStyle = '#ff9661';
  if (!noite && !dia) for (let i=0; i<6; i++) ctx.fillRect(solX-raio,solY+raio*(.02+i*.17),2*raio,raio*(.019+i*.011));
  ctx.restore();

  for (let j=0; j<3; j++) {
    ctx.beginPath();
    ctx.moveTo(0,linha+1);
    for (let x=0; x<=w+12; x+=10) {
      const altura = .032+.036*Math.sin(x/h*13+3*j)+.012*Math.sin(x/h*41+j)+sorte()*.008;
      const borda = Math.min(1,Math.abs(x/w-.56)*3);
      ctx.lineTo(x,linha-h*(.018+Math.max(.001,altura)*borda)*(1-j*.26));
    }
    ctx.lineTo(w,linha+1);
    ctx.fillStyle = (dia ? ['#bdd8dc','#96baca','#6795ac'] : noite ? ['#363461','#2e284e','#26234a'] : ['#e37781','#aa5786','#754679'])[j];
    ctx.fill();
  }
  // Silhueta da orla. A abertura à direita deixa visível o reflexo do sol.
  for (let camada=0; camada<2; camada++) {
    for (let x=-10; x<w; ) {
      const larg = h*(.009+sorte()*.028);
      const pico = .115*Math.exp(-(((x/w-.27)*7)**2))+.09*Math.exp(-(((x/w-.946)*10)**2));
      const alt = h*(.009 + (pico+.01)*sorte())*(1-camada*.37);
      const topo = linha-alt;
      ctx.fillStyle = dia ? (camada?'#436a91':'#739cbb') : noite ? (camada?'#12162d':'#212047') : camada ? '#382f61' : '#5f4279';
      ctx.fillRect(x,topo,larg,alt+1);
      if (alt>h*.069) {
        ctx.fillRect(x+larg*.24,topo-h*.012,larg*.51,h*.012);
        ctx.fillRect(x+larg*.48,topo-h*.031,2,h*.029);
        ctx.fillStyle = '#ffc581';
        ctx.fillRect(x+larg*.48,topo-h*.031,2,3);
      }
      ctx.fillStyle = noite ? '#67517d' : '#ff926e';
      ctx.fillRect(x+larg-1,topo,1,alt);
      for (let y=topo+4; y<linha; y+=6) {
        ctx.fillStyle = sorte()>.5 ? '#ffb277bc' : '#f885a04f';
        if (sorte()>.49) ctx.fillRect(x+larg*.15,y,larg*.7,1.5);
      }
      x += larg*(.83+sorte()*.46);
    }
  }
  gradiente(linha,h,dia ? [[0,'#a4eaff'],[.2,'#3385b7'],[1,'#133a72']] :
    noite ? [[0,'#464768'],[.15,'#192340'],[1,'#0c122e']] : [[0,'#ee839b'],[.037,'#975c9e'],[.15,'#453f88'],[1,'#211c46']]);
  for (let i=0; i<1700; i++) {
    const x = sorte()*w, y = sorte()**2;
    ctx.fillStyle = noite?'#809bd450':dia?'#fffbde77':Math.abs(x-solX)<raio*(.15+sorte()*1.42) ? '#ffca8099' : '#ff91b76e';
    ctx.fillRect(x,linha+y*.21*h,sorte()*h*.04,1+y*2);
  }
  ctx.save();
  ctx.translate(w*.5,linha);
  ctx.scale(1,.35);
  const nevoa = ctx.createRadialGradient(0,0,0,0,0,h*.41);
  nevoa.addColorStop(0,noite?'#4e487e99':dia?'#ffefc999':'#feaa8fcc');
  nevoa.addColorStop(.62,noite?'#6b65831c':'#f9908b40');
  nevoa.addColorStop(1,'#f9908b00');
  ctx.fillStyle = nevoa;
  ctx.fillRect(-w/2,-h/2,w,h);
  ctx.restore();
  const textura = new T.CanvasTexture(tela);
  textura.repeat.x = .86;
  textura.colorSpace = T.SRGBColorSpace;
  return textura;
}



// O céu de tarde mistura dia e pôr do sol. À noite o mesmo panorama
// recebe a neblina do último nível. Nenhum canvas é repintado por quadro.
const tons = [
  [0xa3d4ec,0xfff7e7,0xedfaff,0xffe3c1,2.4,1.95],
  [0xffbf93,0xffdeaa,0xffeff0,0xffa974,2.35,1.8],
  [0xfa9167,0xffbc77,0xffe2dd,0xff7240,2.25,1.69],
  [0x363861,0xb6cbff,0xbecaff,0x8278ff,1.19,1.27],
  [0x505f7c,0xbcd7ff,0x9fbfef,0x9288ff,1.12,1.25]
].map(linha=>linha.map((v,i)=>i<4?new T.Color(v):v));

export function criarClima(cena,sol,ambiente,recorte,niveis) {
  const u={dia:{value:null},tarde:{value:null},noite:{value:null},
    fase:{value:0},deslocamento:{value:.07},corFog:{value:cena.fog.color}};
  const material=new T.ShaderMaterial({
    uniforms:u, depthTest:false, depthWrite:false,
    vertexShader:`varying vec2 vUv;
      void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }`,
    fragmentShader:`varying vec2 vUv;
      uniform sampler2D dia,tarde,noite;
      uniform float fase,deslocamento;
      uniform vec3 corFog;
      void main(){
        vec2 p=vec2(vUv.x*.86+deslocamento,vUv.y);
        vec3 cor;
        if(fase<2.) cor=mix(texture2D(dia,p).rgb,texture2D(tarde,p).rgb,fase*.5);
        else cor=mix(texture2D(tarde,p).rgb,texture2D(noite,p).rgb,min(1.,fase-2.));
        float bruma=max(0.,fase-3.)*(1.-smoothstep(.61,1.,p.y)*.84);
        gl_FragColor=vec4(mix(cor,corFog,bruma),1.);
        #include <colorspace_fragment>
      }`
  });
  const panorama=new T.Mesh(new T.PlaneGeometry(2,2),material);
  panorama.frustumCulled=false;
  panorama.renderOrder=-100;
  cena.add(panorama);
  function redimensionar(aspecto,abertura) {
    panorama.visible=!abertura;
    cena.background?.dispose();
    cena.background=abertura ? criarCeu(aspecto,true) : null;
    for (const [chave,periodo] of [['dia',0],['tarde',2],['noite',3]]) {
      u[chave].value?.dispose();
      u[chave].value=abertura?null:criarCeu(aspecto,false,periodo);
    }
  }
  function atualizar(nivel,dt,imediato=false) {
    const alvo=nivel.numero-1;
    const fase=u.fase.value=imediato ? alvo : T.MathUtils.damp(u.fase.value,alvo,1.15,dt);
    const i=Math.min(3,Math.floor(fase)),t=fase-i;
    const a=tons[i],b=tons[i+1];
    cena.fog.color.lerpColors(a[0],b[0],t);
    cena.fog.density=T.MathUtils.lerp(niveis[i].nevoa,niveis[i+1].nevoa,t);
    sol.color.lerpColors(a[1],b[1],t);
    ambiente.color.lerpColors(a[2],b[2],t);
    recorte.color.lerpColors(a[3],b[3],t);
    sol.intensity=T.MathUtils.lerp(a[4],b[4],t);
    ambiente.intensity=T.MathUtils.lerp(a[5],b[5],t);
    return T.MathUtils.smoothstep(fase,2,3);
  }
  return {redimensionar,atualizar,deslocar(x){u.deslocamento.value=T.MathUtils.clamp(x,0,.14);}};
}
