// 整個場景共用的光：太陽的顏色、霧的顏色、光量體（樹冠擋掉多少陽光）、風。
// 遠景（forest.glsl.js）跟前景的樹、草、地面都用這一份，兩邊才會像在同一個地方。
export const ATMOS_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform float uSkyTime;
uniform float uDawn;       // 0 = 日出前，1 = 太陽升起
uniform float uSkyGain;    // 整個遠景的亮度倍率

vec3 forestGold(){ return mix(vec3(1.0,0.60,0.26), vec3(1.0,0.84,0.58), smoothstep(0.0, 0.25, uSunDir.y)); }

// 霧的顏色：朝太陽的方向是一大片暖光，其餘是偏綠的暗霧
vec3 forestHaze(vec3 d){
  float sd = max(dot(d, uSunDir), 0.0);
  float sa = 1.0 - sd;
  vec3 mist = mix(vec3(0.022,0.040,0.034), vec3(0.070,0.110,0.085), uDawn);
  mist *= 1.0 + 1.4*smoothstep(-0.1, 0.6, d.y);
  float glow = 0.014/(sa + 0.022) + pow(sd, 3.0)*0.16;
  return mist + forestGold() * glow * mix(0.6, 1.0, uDawn);
}
`;

// 前景物件的打光。光量體是一張 3D 貼圖：R = 陽光穿過樹冠後剩多少，G = 頭上的天光剩多少。
export const LIGHT_GLSL = /* glsl */ `
uniform sampler3D tVol;
uniform vec3 uVolMin;
uniform vec3 uVolInv;
uniform float uSunPower;
uniform float uAmbPower;
uniform float uFogLen;

vec2 volLight(vec3 wp){
  vec3 u = (wp - uVolMin) * uVolInv;
  vec3 e = min(u, 1.0 - u);
  float inside = step(0.0, min(e.x, min(e.y, e.z)));
  vec2 v = texture(tVol, clamp(u, 0.0, 1.0)).rg;
  return mix(vec2(1.0), v, inside);
}
vec3 sunColor(){ return forestGold() * uSunPower; }
// 天光從上面來偏冷綠，地面反上來的光偏暗黃綠
vec3 ambientLight(vec3 n){
  float h = n.y*0.5 + 0.5;
  return mix(vec3(0.050,0.060,0.032), vec3(0.150,0.200,0.170), h) * uAmbPower;
}
vec3 applyFog(vec3 col, vec3 wp){
  vec3 v = wp - cameraPosition;
  float d = length(v);
  float f = 1.0 - exp(-d / uFogLen);
  return mix(col, forestHaze(v/d) * uSkyGain, f);
}
`;

// 風：整棵樹照高度一起彎（位置相同的枝跟葉算出來的位移一樣，葉才不會離開枝）
export const WIND_GLSL = /* glsl */ `
uniform float uTime;
uniform vec3 uWind;        // xy = 風向（xz 平面），z = 強度
vec3 sway(vec3 p){
  float gust = 0.55 + 0.45*sin(uTime*0.31 + p.x*0.07 + p.z*0.05);
  float a = 0.5 + 0.6*sin(uTime*1.25 + p.x*0.42 + p.z*0.36) + 0.25*sin(uTime*2.7 + p.x*1.3 - p.z*0.9);
  float h = max(p.y, 0.0);
  float amt = uWind.z * gust * (0.0036*h*h*a + 0.022*h*sin(uTime*2.2 + p.x*3.1 + p.z*2.7));
  return vec3(uWind.x, 0.0, uWind.y) * amt;
}
`;
