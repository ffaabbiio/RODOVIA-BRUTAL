// Distâncias em metros, tempo em segundos e velocidades em m/s.
export const PISTA = {
  faixas: 3, larguraFaixa: 3.85, acostamento: 1.15,
  trecho: 12, trechos: 29
};

// Marcos em metros, faixa de cruzeiro em km/h. Intervalos medidos na pista.
export const NIVEIS_DIFICULDADE = [
  { numero:1, inicio:0, nome:'Dia ensolarado', min:130, max:160,
    carros:5, contramao:0, troca:0, obstaculos:0, intervaloRampa:920,
    curvas:.66, relevo:.62, agressividade:.32, armados:0, nevoa:.0068 },
  { numero:2, inicio:2000, nome:'Fim de tarde', min:160, max:190,
    carros:8, contramao:0, troca:.35, obstaculos:2, intervaloRampa:510,
    curvas:.88, relevo:.83, agressividade:.65, armados:0, nevoa:.008 },
  { numero:3, inicio:5000, nome:'Pôr do sol', min:190, max:220,
    carros:11, contramao:3, troca:.45, obstaculos:3, intervaloRampa:370,
    curvas:1.12, relevo:1.18, agressividade:1.12, armados:0, nevoa:.0098 },
  { numero:4, inicio:10000, nome:'Noite', min:220, max:250,
    carros:13, contramao:4, troca:.52, obstaculos:4, intervaloRampa:305,
    curvas:1.32, relevo:1.34, agressividade:1.48, armados:5, nevoa:.011 },
  { numero:5, inicio:20000, nome:'Modo brutal', min:250, max:350, inicioMaxima:35000,
    carros:16, contramao:6, troca:.62, obstaculos:5, intervaloRampa:240,
    curvas:1.58, relevo:1.54, agressividade:2, armados:10, nevoa:.018 }
];

export function nivelEm(metros) {
  for (let i=NIVEIS_DIFICULDADE.length-1;i>0;i--) {
    if (metros>=NIVEIS_DIFICULDADE[i].inicio) return NIVEIS_DIFICULDADE[i];
  }
  return NIVEIS_DIFICULDADE[0];
}

export function proximoMarco(nivel) {
  return NIVEIS_DIFICULDADE[nivel.numero]?.inicio ?? nivel.inicioMaxima;
}

export function velocidadeBase(metros) {
  const nivel = nivelEm(metros);
  const progresso = (metros-nivel.inicio)/(proximoMarco(nivel)-nivel.inicio);
  return (nivel.min+(nivel.max-nivel.min)*Math.min(1,progresso))/3.6;
}

export const RAMPA = { tamanho:7.5, altura:1.12, largura:3, gravidade:24 };
export const FISICA = {
  inicial: velocidadeBase(0), maxima: NIVEIS_DIFICULDADE.at(-1).max / 3.6, aceleracao: 10, integridade:3,
  lateral: 10.5, resposta: 12, inclinacao: 0.58,
  ataque: 0.46, protecao: 1.1,
  retornoQueda: 2.2, invencibilidade: 2, danoRaspao: .25, creditoCarro: 2.5
};

// Ordem das motos padrão dos amigos. Todas estão disponíveis no menu.
// O terceiro campo ajusta a inclinação do tronco em graus.
export const MOTOS = [
  ['street', 'esportiva'], ['bros', 'motocross'], ['chopper', 'chopper'],
  ['Titan 160', 'urbana'], ['crf450', 'motocross'], ['cruiser', 'chopper', -6],
  ['king', 'urbana'], ['mota', 'esportiva'], ['Moto-Cruiser', 'chopper', 5],
  ['vespa', 'vespa'], ['Police', 'urbana', -4], ['rx115', 'urbana'],
  ['shuriken', 'esportiva', 5], ['sport', 'urbana'], ['apocaliptica', 'chopper', -12],
  ['velha', 'urbana'], ['dt', 'motocross'], ['ossada', 'chopper', -5], ['ya-1', 'urbana']
].map(([nome,categoria,ajusteTronco=0]) => ({
  nome, categoria, ajusteTronco, arquivo:'./Motos/Preparadas/'+nome+'.glb'
}));

// O identificador também permite abrir a corrida com ?piloto=fabio&moto=street.
export const AMIGOS = [
  ['Claudio', 0xff192b, .55, 1.00], ['Fabio',   0x00d5ff, .68, 1.01],
  ['Jack',    0xffbb08, .82, 1.02], ['Joao',    0x8b52ff, .45,  .98],
  ['Luiz',    0x33e844, .57, 1.03], ['Maffe',   0xff4fa7, .74,  .99],
  ['Marcelo', 0x2855ff, .67, 1.01], ['Massaru', 0xff650e, .81, 1.00],
  ['Mussi',   0x07e7ae, .49, 1.02], ['Righi',   0xe9ef12, .76,  .97],
  ['Ross',    0x901039, .87, 1.01], ['Serjao',  0x18a0bd, .56, 1.03],
  ['Stan',    0xc343ff, .71, 1.02], ['Tads',    0xeff7ff, .60,  .98],
  ['Tig',     0xb7f333, .88, 1.00], ['Vitoss',  0x283353, .58, 1.03],
  ['Zaca',    0xff8368, .64,  .99], ['Zumpa',   0x76ff12, .76, 1.02]
].map(([nome,corMoto,agressividade,velocidade],i) => ({
  id:nome.toLowerCase(), nome, audioQueda:'./assets/sons/gritos/'+nome+'.mp3', arquivoGlb:'./assets/personagens/'+nome+'.glb',
  corMoto, agressividade, velocidade, moto:MOTOS[i]
}));

export const PERSONAGEM_PADRAO = AMIGOS[0];
export const LIMITE_TRILHO = PISTA.larguraFaixa*PISTA.faixas/2 + PISTA.acostamento - .54;

// Alcance lateral em metros e força relativa para o empurrão dos rivais.
export const COMBATE = {
  limiteMs: 200, usos: 5, intervaloColeta: 330, variacaoColeta: 60,
  soco: { duracao: .3, alcance: .86, forca: 1 },
  chute: { duracao: .51, alcance: 1.29, forca: 1.85 }
};
export const ARMAS = {
  // Dano de equilíbrio separado do impulso. Três acertos vencem 100 pontos.
  bastao: { nome: 'Bastão de Beisebol', alcance: 1.91, forca: 2.35, dano: 35, cor: 0xffbc55 },
  cabra: { nome: 'Pé de Cabra', alcance: 1.81, forca: 2.6, dano: 36, cor: 0xff4833 },
  chave: { nome: 'Chave Inglesa', alcance: 1.76, forca: 3.1, dano: 38, cor: 0xb4eaff },
  caibro: { nome: 'Caibro de Madeira', alcance: 2.03, forca: 2.1, dano: 34, cor: 0xe69954 }
};
