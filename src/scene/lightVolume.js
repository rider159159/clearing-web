import * as THREE from 'three';

// 光量體：把空地切成一格一格，記下每一格裡有多少葉子與枝幹，再沿著太陽的方向往下累加，
// 得到「陽光走到這一格還剩多少」。結果是一張 3D 貼圖，樹、草、地面、空氣裡的灰塵都查它：
// 樹冠背光那一側自然變暗、地上自然有樹影，而且樹長大影子跟著長，不用另外算陰影貼圖。
export class LightVolume {
  constructor() {
    this.nx = 64; this.ny = 28; this.nz = 64; this.cell = 0.72;
    this.min = [-this.nx * this.cell / 2, 0, -this.nz * this.cell / 2];
    this.size = [this.nx * this.cell, this.ny * this.cell, this.nz * this.cell];
    const n = this.nx * this.ny * this.nz;
    this.dens = new Float32Array(n);      // 每一格裡的葉面積（平方公尺）
    this.sunAcc = new Float32Array(n);
    this.skyAcc = new Float32Array(n);
    this.data = new Uint8Array(n * 2).fill(255);
    const tex = new THREE.Data3DTexture(this.data, this.nx, this.ny, this.nz);
    tex.format = THREE.RGFormat;
    tex.type = THREE.UnsignedByteType;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.tex = tex;
    this.kSun = 1.0;
    this.kSky = 0.8;
  }
  clear() { this.dens.fill(0); }
  // 在世界座標 (x, y, z) 放一塊面積 area 的遮擋物，分給周圍八格
  deposit(x, y, z, area) {
    const { nx, ny, nz, cell, min, dens } = this;
    const gx = (x - min[0]) / cell - 0.5, gy = (y - min[1]) / cell - 0.5, gz = (z - min[2]) / cell - 0.5;
    const x0 = Math.floor(gx), y0 = Math.floor(gy), z0 = Math.floor(gz);
    const fx = gx - x0, fy = gy - y0, fz = gz - z0;
    for (let dz = 0; dz < 2; dz++) {
      const zz = z0 + dz; if (zz < 0 || zz >= nz) continue;
      const wz = dz ? fz : 1 - fz;
      for (let dy = 0; dy < 2; dy++) {
        const yy = Math.max(0, y0 + dy); if (yy >= ny) continue;
        const wy = dy ? fy : 1 - fy;
        for (let dx = 0; dx < 2; dx++) {
          const xx = x0 + dx; if (xx < 0 || xx >= nx) continue;
          dens[xx + yy * nx + zz * nx * ny] += area * wz * wy * (dx ? fx : 1 - fx);
        }
      }
    }
  }
  // 沿太陽方向一層一層往下累加（最上面那層沒有東西擋）
  solve(sunDir) {
    const { nx, ny, nz, cell, dens, sunAcc, skyAcc, data } = this;
    const sy = Math.max(sunDir.y, 0.12);
    const sx = sunDir.x / sy, sz = sunDir.z / sy;           // 往上一層，太陽那邊的來源格橫向偏幾格
    const invVol = 1 / (cell * cell * cell);
    const sunPath = cell / sy * 0.5 * invVol;                // 0.5：葉子朝向是亂的，平均只擋一半
    const skyPath = cell * 0.5 * invVol;
    const layer = nx * ny;
    const at = (arr, x, y, z) => (x < 0 || x >= nx || z < 0 || z >= nz) ? 0 : arr[x + y * nx + z * layer];
    for (let y = ny - 1; y >= 0; y--) {
      for (let z = 0; z < nz; z++) {
        for (let x = 0; x < nx; x++) {
          const i = x + y * nx + z * layer;
          let upSun = 0, upSky = 0;
          if (y + 1 < ny) {
            const ux = x + sx, uz = z + sz;
            const x0 = Math.floor(ux), z0 = Math.floor(uz), fx = ux - x0, fz = uz - z0;
            upSun = (at(sunAcc, x0, y + 1, z0) * (1 - fx) + at(sunAcc, x0 + 1, y + 1, z0) * fx) * (1 - fz)
                  + (at(sunAcc, x0, y + 1, z0 + 1) * (1 - fx) + at(sunAcc, x0 + 1, y + 1, z0 + 1) * fx) * fz;
            // 天光是一整片從上面灑下來的，往旁邊也看一點
            upSky = 0.5 * skyAcc[i + nx] + 0.125 * (at(skyAcc, x - 1, y + 1, z) + at(skyAcc, x + 1, y + 1, z) + at(skyAcc, x, y + 1, z - 1) + at(skyAcc, x, y + 1, z + 1));
          }
          const ownSun = dens[i] * sunPath, ownSky = dens[i] * skyPath;
          sunAcc[i] = upSun + ownSun;
          skyAcc[i] = upSky + ownSky;
          // 存進貼圖的是「走到這一格的正中間」：自己這一格只算一半，葉子才不會被自己擋黑
          data[i * 2] = 255 * Math.exp(-this.kSun * (upSun + ownSun * 0.5));
          data[i * 2 + 1] = 255 * Math.exp(-this.kSky * (upSky + ownSky * 0.5));
        }
      }
    }
    this.tex.needsUpdate = true;
  }
}
