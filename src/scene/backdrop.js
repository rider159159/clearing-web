import * as THREE from 'three';
import { NOISE_GLSL } from '../gl/noise.glsl.js';
import { ATMOS_GLSL } from './atmos.glsl.js';
import { FOREST_GLSL } from './forest.glsl.js';

// 遠景：包住整個場景的一顆球，每個方向看出去是空地四周的樹林。只看方向、不看鏡頭位置，所以鏡頭怎麼移它都在無限遠。
export function createBackdrop(shared) {
  const mat = new THREE.ShaderMaterial({
    uniforms: shared,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){
        vDir = position;
        vec4 p = viewMatrix * vec4(position, 0.0);
        gl_Position = projectionMatrix * vec4(p.xyz, 1.0);
        gl_Position.z = gl_Position.w * 0.99999;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vDir;
      ${NOISE_GLSL}
      ${ATMOS_GLSL}
      ${FOREST_GLSL}
      void main(){
        gl_FragColor = vec4(forestColor(normalize(vDir)), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 5), mat);
  mesh.frustumCulled = false;
  return mesh;
}
