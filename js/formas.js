import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Monta peças no carregamento e une suas geometrias por material.
// A cor vai nos vértices para que detalhes de pintura não custem chamadas de desenho.
export function formas() {
  const partes = [];
  function incluir(geo, cor, x, y, z, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz)));
    g.translate(x, y, z);
    const cores = new Float32Array(g.attributes.position.count * 3);
    const tinta = new T.Color(cor);
    for (let i = 0; i < cores.length; i += 3) tinta.toArray(cores, i);
    g.setAttribute('color', new T.BufferAttribute(cores, 3));
    partes.push(g);
  }
  function caixa(cor, x, y, z, l, a, p, ...rotacao) {
    incluir(new T.BoxGeometry(l, a, p), cor, x, y, z, ...rotacao);
  }
  function oval(cor, x, y, z, l, a, p, rx = 0, segmentos = 12) {
    incluir(new T.SphereGeometry(1, segmentos, 9).scale(l, a, p), cor, x, y, z, rx);
  }
  function tubo(cor, de, ate, raio, ponta = raio, lados = 10) {
    const a = new T.Vector3(...de), b = new T.Vector3(...ate);
    const g = new T.CylinderGeometry(ponta, raio, a.distanceTo(b), lados);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    incluir(g, cor, ...a.lerp(b, .5).toArray());
  }
  function malha(material = new T.MeshPhongMaterial({ vertexColors: true, shininess: 18 })) {
    return new T.Mesh(mergeGeometries(partes), material);
  }
  return { incluir, caixa, oval, tubo, malha };
}

let textura;
export function sombra(l, p, intensidade = .83) {
  if (!textura) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(32,32,0,32,32,32);
    grad.addColorStop(0, '#0b0921');
    grad.addColorStop(.55, '#0b0921ce');
    grad.addColorStop(1, '#0b092100');
    ctx.fillStyle = grad;
    ctx.fillRect(0,0,64,64);
    textura = new T.CanvasTexture(c);
    textura.colorSpace = T.SRGBColorSpace;
  }
  const m = new T.Mesh(new T.PlaneGeometry(l,p), new T.MeshBasicMaterial({
    map: textura, transparent: true, opacity: intensidade, depthWrite: false
  }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = .025;
  return m;
}
