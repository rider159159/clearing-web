import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// 畫面管線（從「凝」搬過來，拿掉手的遮罩與鏡頭模式）：
// 1. 遠景（空地四周的樹林）先畫到較小的畫布，做一次「鏡頭散景」模糊：對焦在自己種的樹上，背景自然是糊的
// 2. 把糊掉的遠景當底，再畫前景的樹、草、地面（全解析度＋反鋸齒）
// 3. 泛光 → 暗角／色散 → 底片式色調映射 → 顆粒
const FSQ_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export function createPipeline(canvas, { bgScene, fgScene, camera }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const rtOpts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const bgRT = new THREE.WebGLRenderTarget(4, 4, rtOpts);
  const blurRT = new THREE.WebGLRenderTarget(4, 4, rtOpts);

  const fsGeo = new THREE.PlaneGeometry(2, 2);
  const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const blurMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: bgRT.texture }, uRadius: { value: 0.017 }, uAspect: { value: 1 } },
    vertexShader: FSQ_VERT,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tDiffuse; uniform float uRadius, uAspect; varying vec2 vUv;
      const int N = 56;
      void main(){
        vec3 acc = vec3(0.0); float wsum = 0.0;
        for(int i=0;i<N;i++){
          float fi = float(i) + 0.5;
          float r = sqrt(fi/float(N));
          float a = fi*2.399963;
          vec2 o = vec2(cos(a), sin(a)) * r * uRadius * vec2(1.0/uAspect, 1.0);
          vec3 c = texture2D(tDiffuse, vUv + o).rgb;
          // 亮點權重高一點，散景的光斑才會浮出來
          float w = 1.0 + min(dot(c, vec3(0.3,0.5,0.2)), 40.0)*0.35;
          acc += c*w; wsum += w;
        }
        gl_FragColor = vec4(acc/wsum, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  const blurScene = new THREE.Scene(); blurScene.add(new THREE.Mesh(fsGeo, blurMat));

  // 前景場景的背景板：糊掉的遠景
  const backdrop = new THREE.Mesh(fsGeo, new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: blurRT.texture } },
    vertexShader: FSQ_VERT,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tDiffuse; varying vec2 vUv;
      void main(){
        vec3 col = texture2D(tDiffuse, vUv).rgb;
        // 太亮的地方（太陽本體）先壓一下，不然泛光會在太陽周圍畫出一圈有邊的圓頂
        float pk = max(col.r, max(col.g, col.b));
        if(pk > 4.0) col *= (4.0 + (pk - 4.0)/(1.0 + (pk - 4.0)*0.12)) / pk;
        gl_FragColor = vec4(col, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  }));
  backdrop.frustumCulled = false; backdrop.renderOrder = -100;
  fgScene.add(backdrop);

  const composerRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, composerRT);
  composer.addPass(new RenderPass(fgScene, camera));
  // 保險：任何一顆壞掉的像素（NaN）經過泛光都會把整張畫面染黑，先清掉；順便把極亮的點壓一下
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        if(any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
        gl_FragColor = vec4(clamp(c, 0.0, 64.0), 1.0);
      }`,
  }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.75, 0.9);
  // 門檻改成漸進的：預設幾乎是一刀切，平滑的太陽光暈會被切出一圈有邊的亮盤
  bloom.highPassUniforms.smoothWidth.value = 1.6;
  composer.addPass(bloom);
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uVignette: { value: 0.42 }, uCA: { value: 0.0010 }, uAspect: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform float uVignette, uCA, uAspect; varying vec2 vUv;
      void main(){
        vec2 c = vUv - 0.5;
        float r2 = dot(c*vec2(uAspect,1.0), c*vec2(uAspect,1.0));
        vec2 off = c * r2 * uCA * 6.0;
        vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
        col *= mix(1.0, 1.0 - uVignette, smoothstep(0.05, 0.75, r2));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  const grain = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.032 }, uRes: { value: new THREE.Vector2(1, 1) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform float uTime, uGrain; uniform vec2 uRes; varying vec2 vUv;
      float h(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
      void main(){
        vec3 col = texture2D(tDiffuse, vUv).rgb;
        vec2 px = floor(vUv*uRes/1.5);
        float n = h(px + fract(uTime*7.13)*917.0) + h(px*1.7 + fract(uTime*3.31)*431.0) - 1.0;
        float l = dot(col, vec3(0.299,0.587,0.114));
        col += n * uGrain * (1.0 - l*0.6);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  composer.addPass(grain);

  let bgScaleOverride = null;
  function resize(w, h, pr) {
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    // 遠景反正會被散景糊掉，高解析螢幕上不需要畫到全尺寸
    const bs = bgScaleOverride ?? (pr >= 1.5 ? 0.4 : 0.5);
    const bw = Math.max(2, Math.round(w * pr * bs)), bh = Math.max(2, Math.round(h * pr * bs));
    bgRT.setSize(bw, bh); blurRT.setSize(bw, bh);
    blurMat.uniforms.uAspect.value = w / h;
    grade.uniforms.uAspect.value = w / h;
    grain.uniforms.uRes.value.set(w * pr, h * pr);
  }
  function render(time) {
    grain.uniforms.uTime.value = time;
    renderer.setRenderTarget(bgRT);
    renderer.render(bgScene, camera);
    renderer.setRenderTarget(blurRT);
    renderer.render(blurScene, orthoCam);
    renderer.setRenderTarget(null);
    composer.render();
  }
  return { renderer, composer, bloom, grade, grain, blurMat, resize, render, setBgScale: (s) => { bgScaleOverride = s; } };
}
