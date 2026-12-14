// 空地四周的晨霧樹林：四層由遠到近的樹（樹幹、樹冠、矮叢），後面是被太陽照亮的霧。
// 從「凝」的樹林場景搬過來，把樹往外推出一塊空地；霧與太陽的顏色在 atmos.glsl.js。
// 背景最後會被失焦模糊，所以這裡求的是「大塊明暗對、葉縫裡有很多細碎亮點」：
// 亮點模糊之後會變成一顆顆散景光斑，照片感主要靠它。
export const FOREST_GLSL = /* glsl */ `
// 一顆顆分開的小圓點（不是連成一片的雜訊塊），模糊之後才會是圓的散景光斑
float forestDots(vec2 p, float density){
  vec2 c = floor(p);
  vec2 r = hash22(c);
  float on = step(1.0 - density, hash12(c + 17.0));
  float dd = length(fract(p) - 0.5 - (r - 0.5)*0.6);
  // 風吹葉子：每顆亮點各自慢慢明滅
  float tw = 0.62 + 0.38*sin(uSkyTime*(0.7 + 1.6*r.y) + r.x*40.0);
  return smoothstep(0.22, 0.08, dd) * on * (0.4 + 1.2*r.x) * tw;
}

vec3 forestColor(vec3 d){
  float hl = max(length(d.xz), 1e-4);
  float az = atan(d.x, -d.z);
  float te = d.y / hl;                         // 仰角的正切：同一棵樹幹在這個座標裡是直的
  float sd = max(dot(d, uSunDir), 0.0);
  float sunUp = smoothstep(-0.02, 0.06, uSunDir.y);
  vec2 sxz = normalize(uSunDir.xz);
  float front = max(dot(-d.xz/hl, sxz), 0.0);  // 背對太陽看過去：樹是被正面照亮的
  float back = pow(sd, 2.0);                   // 朝太陽看過去：葉子透光、邊緣發亮
  vec3 gold = forestGold();
  vec3 haze = forestHaze(d);
  float sunAz = atan(uSunDir.x, -uSunDir.z);

  vec3 col;
  float gdist = 1e5;
  if(te >= 0.0){
    // 樹後面的天：越高越亮，縫隙透出來的就是這個
    col = haze + vec3(0.26,0.34,0.33) * smoothstep(0.0, 0.55, te) * mix(0.35, 1.0, uDawn);
    // 最遠那片看不清的樹牆：一點一點的亮葉子
    col *= 0.55 + 0.75*smoothstep(0.25, 0.75, fbm(vec2(az*9.0, te*9.0 + 3.0)));
    col += gold * forestDots(vec2(az, te)*95.0, 0.16) * (0.5 + 5.0*back*back + 1.0*front) * sunUp;
    // 地平線附近是看不透的遠樹，壓暗一點，才不會有一條乾淨的地平線
    float wall = smoothstep(0.10, 0.0, te - 0.05*vnoise(vec2(az*30.0, 5.0)));
    col = mix(col, haze*0.55, wall*0.7);
    col += mix(gold, vec3(1.0,0.90,0.78), 0.5) * (0.0016/(1.0 - sd + 0.00018)) * sunUp;
  } else {
    // 地面：落葉與苔，遠處融進霧裡；陽光照到的地方有亮斑，朝太陽那條方向特別亮
    gdist = 1.6 / (-te);
    vec2 gp = vec2(sin(az), -cos(az)) * gdist;
    float n = fbm(gp*1.1);
    vec3 g = mix(vec3(0.020,0.015,0.009), vec3(0.018,0.034,0.011), smoothstep(0.35, 0.7, n));
    float sunPatch = smoothstep(0.46, 0.70, fbm(gp*0.20 + 4.1));
    float blade = forestDots(gp*14.0, 0.22) * exp(-gdist/16.0);
    float lane = pow(max(dot(d.xz/hl, sxz), 0.0), 40.0);
    g += vec3(0.16,0.15,0.05) * gold * sunPatch * sunUp * (0.25 + 1.2*back + 0.5*front);
    g += vec3(0.50,0.52,0.16) * gold * blade * sunUp * (sunPatch*1.2 + lane*4.0*back + 0.5*front);
    g += gold * lane * back * 0.10 * sunUp;
    col = mix(g, haze, 1.0 - exp(-gdist/34.0));
  }

  for(int i=0;i<4;i++){
    float fi = float(i);
    float D = i==0 ? 95.0 : (i==1 ? 60.0 : (i==2 ? 38.0 : 26.0));    // 這一層離我們多遠（公尺）；最近一層在空地的邊緣
    float f = i==0 ? 40.0 : (i==1 ? 28.0 : (i==2 ? 19.0 : 13.5));     // 每弧度幾棵樹（跟距離成比例，樹距才一樣）
    float aer = i==0 ? 0.86 : (i==1 ? 0.70 : (i==2 ? 0.52 : 0.40));   // 被霧吃掉多少
    if(D > gdist) continue;                                           // 這一層在地面交點的後面，看不到
    float ground = -1.6 / D;
    // ---- 樹幹 ----
    float x = az*f + fi*17.3;
    float cell = floor(x);
    float r1 = hash12(vec2(cell, fi*3.1)), r2 = hash12(vec2(cell, fi*3.1 + 9.0));
    float cx = cell + 0.5 + (r1 - 0.5)*0.55 + (r2 - 0.5)*0.06*(te - ground)*D*0.25;   // 稍微歪一點，樹根位置不動
    float w = (0.050 + 0.070*r2) * (i==3 ? 1.2 : 1.0);
    w *= 1.0 + 0.9*exp(-(te - ground)*D*1.4);                         // 樹根附近粗一點
    float present = step(i==3 ? 0.60 : 0.30, hash12(vec2(cell, fi*3.1 + 4.0)));
    // 最近兩層在太陽正前方留一個缺口，光才透得過來
    if(i >= 2) present *= smoothstep(0.03, 0.10, abs(cx/f - fi*17.3/f - sunAz));
    float sx = x - cx;
    float dx = abs(sx);
    float trunk = smoothstep(w, w*0.80, dx) * present * step(ground, te);
    float round_ = 1.0 - smoothstep(0.0, w, dx)*0.65;                 // 中間亮、邊緣暗，看得出是圓柱
    float bark = 0.65 + 0.7*vnoise(vec2(x*46.0, te*f*2.2));
    // 朝太陽那一側的邊緣會被打亮一條
    float side = sign(sunAz - az) * sx;
    float rim = smoothstep(w*0.45, w*0.95, side) * back;

    // ---- 樹冠 ----
    float hgt = 1.6 + te*D;
    vec2 fp = vec2(az*f*0.55 + fi*5.7, te*f*0.55);
    float fn = fbm(fp);
    float fine = vnoise(fp*8.0 + 3.0);
    float canopy = smoothstep(2.6, 7.5, hgt);
    float massv = fn*0.75 + canopy*0.36 + (fine - 0.5)*0.07 + (i==0 ? 0.06 : 0.0);
    float mass = smoothstep(0.50, 0.58, massv);
    float inner = smoothstep(0.52, 0.70, massv);                      // 越裡面越密
    float lace = smoothstep(0.34, 0.50, vnoise(fp*17.0 + 1.3) + inner*0.42);
    float leaf = mass * lace;
    // ---- 矮叢：貼著地面一排起伏，不高 ----
    float bn = vnoise(vec2(az*f*2.3 + fi*3.3, 1.0));
    float bushTop = ground + (0.10 + 0.55*bn*bn) * (1.0/D);
    float bush = smoothstep(0.0, 0.12/D, bushTop - te) * step(ground - 0.25/D, te) * (i==3 ? 0.0 : 1.0);
    bush *= smoothstep(0.30, 0.48, vnoise(fp*21.0 + 6.0) + 0.25);
    float green = max(leaf, bush);
    float m = max(trunk, green);
    if(m < 0.002) continue;

    float isLeaf = green >= trunk ? 1.0 : 0.0;
    float tone = hash12(vec2(cell, fi + 2.0));
    float hue = vnoise(fp*1.3 + 8.0);
    vec3 leafA = mix(vec3(0.018,0.050,0.014), vec3(0.060,0.085,0.016), hue);
    vec3 barkA = mix(vec3(0.030,0.022,0.016), vec3(0.055,0.040,0.028), tone);
    vec3 lc = isLeaf > 0.5
      ? leafA * (0.35 + 0.9*uDawn) * (0.45 + 1.1*fine)
      : barkA * (0.30 + 0.8*uDawn) * round_ * bark;
    // 順光：被太陽正面照到
    lc += mix(barkA*round_*bark, leafA*(0.3 + 1.4*fine), isLeaf) * gold * front * sunUp * 3.0;
    // 逆光：一片片被照透的葉子（細碎亮點），和樹幹邊緣的亮邊
    float spark = forestDots(fp*(i==3 ? 30.0 : 22.0) + 9.0, 0.20);
    lc += vec3(0.60,0.66,0.12) * gold * isLeaf * spark * sunUp * (0.6 + 7.0*back*back + 1.6*front);
    // 葉縫透出來的天光：樹冠邊緣比較稀疏的地方才有
    lc += vec3(0.85,0.95,0.90) * isLeaf * step(bush, leaf) * forestDots(fp*19.0 + 31.0, 0.10) * (1.0 - inner) * (0.5 + uDawn) * 1.2;
    lc += vec3(0.30,0.36,0.05) * gold * isLeaf * back * sunUp * (1.0 - inner) * 0.6;
    lc += gold * (1.0 - isLeaf) * rim * sunUp * 0.55 * bark;
    lc = mix(lc, haze, aer);
    col = mix(col, lc, m);
    // 遠的三層疊完之後，在最近那層前面加一道一道的光束
    if(i == 2){
      vec3 rt = normalize(cross(uSunDir, vec3(0.0,1.0,0.0)));
      vec3 upv = cross(rt, uSunDir);
      float ang = atan(dot(d, upv), dot(d, rt));
      float rays = 0.35 + 0.65*vnoise(vec2(ang*7.0, 2.0 + uSkyTime*0.02)) * (0.5 + vnoise(vec2(ang*19.0, 7.0)));
      col += gold * pow(sd, 6.0) * rays * 0.22 * sunUp;
    }
  }
  return col * uSkyGain;
}
`;
