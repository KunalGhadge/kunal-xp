// Shared zero-dependency world math & buffer builders (used in both world-worker.js off-thread and world.js fallback).
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const GROUND0 = -262;
export function groundY(x, z) {
  const d = -z;
  let h = 300 * smooth(-900, 5400, d);
  h += -Math.tanh(x / 3200) * 120 * smooth(-500, 5000, d);
  h += 14 * Math.sin(x * 0.0017 + d * 0.0009) + 9 * Math.sin(x * 0.0043 - d * 0.0021 + 1.3);
  const over = Math.max(0, d - 5600); h -= over * over * 0.00009;
  return GROUND0 + h;
}

const fract = (x) => x - Math.floor(x);
function hash12JS(px, py) {
  let x = fract(px * 0.1031), y = fract(py * 0.1031), z = x;
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
  x += d; y += d; z += d;
  return fract((x + y) * z);
}
function noiseJS(px, py) {
  const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash12JS(ix, iy), b = hash12JS(ix + 1, iy), c = hash12JS(ix, iy + 1), d = hash12JS(ix + 1, iy + 1);
  return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uy;
}
function fbmJS(px, py) {
  let a = 0.5, s = 0;
  for (let i = 0; i < 5; i++) { s += a * noiseJS(px, py); px = px * 2.03 + 17.1; py = py * 2.03 + 9.2; a *= 0.5; }
  return s;
}

export function buildTerrainData() {
  const NX = 420, NZ = 300;
  const xs = 30000, z0 = 1500, zspan = 17000;
  const vCount = (NX + 1) * (NZ + 1);
  const pos = new Float32Array(vCount * 3);
  let k = 0;
  for (let j = 0; j <= NZ; j++) {
    const u = j / NZ;
    const z = z0 - zspan * Math.pow(u, 1.9);
    for (let i = 0; i <= NX; i++) {
      const v = i / NX * 2 - 1;
      const x = Math.sign(v) * Math.pow(Math.abs(v), 1.6) * xs / 2;
      pos[k++] = x; pos[k++] = groundY(x, z); pos[k++] = z;
    }
  }
  const idx = new Uint32Array(NX * NZ * 6);
  const norm = new Float32Array(vCount * 3);
  let ii = 0;
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i, b = a + 1, c = a + (NX + 1), d = c + 1;
      idx[ii++] = a; idx[ii++] = c; idx[ii++] = b;
      idx[ii++] = b; idx[ii++] = c; idx[ii++] = d;
    }
  }
  // Exact match to THREE.BufferGeometry.computeVertexNormals()
  for (let t = 0; t < idx.length; t += 3) {
    const ia = idx[t] * 3, ib = idx[t + 1] * 3, ic = idx[t + 2] * 3;
    const ax = pos[ia], ay = pos[ia + 1], az = pos[ia + 2];
    const bx = pos[ib], by = pos[ib + 1], bz = pos[ib + 2];
    const cx = pos[ic], cy = pos[ic + 1], cz = pos[ic + 2];
    const cbx = cx - bx, cby = cy - by, cbz = cz - bz;
    const abx = ax - bx, aby = ay - by, abz = az - bz;
    const nx = cby * abz - cbz * aby;
    const ny = cbz * abx - cbx * abz;
    const nz = cbx * aby - cby * abx;
    norm[ia] += nx; norm[ia + 1] += ny; norm[ia + 2] += nz;
    norm[ib] += nx; norm[ib + 1] += ny; norm[ib + 2] += nz;
    norm[ic] += nx; norm[ic + 1] += ny; norm[ic + 2] += nz;
  }
  for (let i = 0; i < norm.length; i += 3) {
    const x = norm[i], y = norm[i + 1], z = norm[i + 2];
    const len = Math.hypot(x, y, z);
    if (len > 0) { const inv = 1 / len; norm[i] = x * inv; norm[i + 1] = y * inv; norm[i + 2] = z * inv; }
  }
  return { pos, norm, idx };
}

export function buildGrassData({ count, camZ, seed = 7, halfFov = 0.75 }) {
  const rng = mulberry32(seed);
  const BX = 2, BZ = 6, NBUCKETS = BX * BZ;
  // Cap per bucket generously then shrink cleanly to compact Float32Arrays
  const cap = Math.ceil(count / NBUCKETS * 1.35) + 256;
  const buckets = Array.from({ length: NBUCKETS }, (_, bi) => ({
    iz: Math.floor(bi / BX),
    n: 0, cap,
    mat: new Float32Array(cap * 16),
    col: new Float32Array(cap * 3),
    mix: new Float32Array(cap * 4),
    mnx: 1e9, mny: 1e9, mnz: 1e9, mxx: -1e9, mxy: -1e9, mxz: -1e9,
  }));
  const grow = (bk) => {
    const nc = bk.cap * 2;
    const nm = new Float32Array(nc * 16); nm.set(bk.mat); bk.mat = nm;
    const nl = new Float32Array(nc * 3); nl.set(bk.col); bk.col = nl;
    const nx = new Float32Array(nc * 4); nx.set(bk.mix); bk.mix = nx;
    bk.cap = nc;
  };
  const Lmin = 430, Lmax = 7400;
  const uMin = 1 / Lmax, uSpan = 1 / Lmin - uMin;
  for (let i = 0; i < count; i++) {
    const uFrac = rng();
    const u = uMin + uSpan * uFrac;
    const L = 1 / u;
    const z = camZ - L;
    const halfW = L * halfFov + 260;
    const x = (rng() * 2 - 1) * halfW;
    const y = groundY(x, z);
    const f = Math.max(0.85, Math.pow(L / 1250, 0.62));
    const h = (11 + rng() * 15 + (rng() < 0.08 ? 10 : 0)) * f;
    const w = (1.7 + rng() * 1.5) * f;
    const rx = (rng() - 0.5) * 0.7, ry = rng() * Math.PI * 2, rz = (rng() - 0.5) * 0.7;
    const b = 0.78 + rng() * 0.42;
    const hueShift = (rng() - 0.5) * 0.16;
    const cr = b * (1 + hueShift), cg = b, cb = b * (1 - hueShift * 1.5);
    const n1 = fbmJS(x * 0.00105 + 3.7, z * 0.00105 + 1.1);
    const n2 = fbmJS(x * 0.0039 + 7.3, z * 0.0039 + 2.9);
    const n4 = fbmJS(x * 0.0021 + 3.1, z * 0.0021 + 8.4);
    const ix = Math.min(BX - 1, Math.max(0, Math.floor(((x / halfW) * 0.5 + 0.5) * BX)));
    const iz = Math.min(BZ - 1, Math.max(0, Math.floor((1 - uFrac) * BZ)));
    const bk = buckets[iz * BX + ix];
    if (bk.n >= bk.cap) grow(bk);
    const idx = bk.n++;
    // Exact XYZ Euler -> Quaternion -> Matrix4.compose(p, q, s)
    const c1 = Math.cos(rx * 0.5), c2 = Math.cos(ry * 0.5), c3 = Math.cos(rz * 0.5);
    const s1 = Math.sin(rx * 0.5), s2 = Math.sin(ry * 0.5), s3 = Math.sin(rz * 0.5);
    const qx = s1 * c2 * c3 + c1 * s2 * s3;
    const qy = c1 * s2 * c3 - s1 * c2 * s3;
    const qz = c1 * c2 * s3 + s1 * s2 * c3;
    const qw = c1 * c2 * c3 - s1 * s2 * s3;
    const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
    const xx = qx * x2, xy = qx * y2, xz = qx * z2;
    const yy = qy * y2, yz = qy * z2, zz = qz * z2;
    const wx = qw * x2, wy = qw * y2, wz = qw * z2;
    const mo = idx * 16, te = bk.mat;
    te[mo]      = (1 - (yy + zz)) * w; te[mo + 1]  = (xy + wz) * w;       te[mo + 2]  = (xz - wy) * w;       te[mo + 3]  = 0;
    te[mo + 4]  = (xy - wz) * h;       te[mo + 5]  = (1 - (xx + zz)) * h; te[mo + 6]  = (yz + wx) * h;       te[mo + 7]  = 0;
    te[mo + 8]  = (xz + wy) * w;       te[mo + 9]  = (yz - wx) * w;       te[mo + 10] = (1 - (xx + yy)) * w; te[mo + 11] = 0;
    te[mo + 12] = x;                   te[mo + 13] = y - 1.5 * f;         te[mo + 14] = z;                   te[mo + 15] = 1;
    const co = idx * 3;
    bk.col[co] = cr; bk.col[co + 1] = cg; bk.col[co + 2] = cb;
    const xo = idx * 4;
    bk.mix[xo]     = smooth(0.28, 0.60, n1);
    bk.mix[xo + 1] = smooth(0.52, 0.80, n2) * 0.65;
    bk.mix[xo + 2] = smooth(0.60, 0.86, n4) * 0.42;
    bk.mix[xo + 3] = 0.80 + 0.26 * smooth(0.25, 0.7, n2);
    const pad = h * 1.2 + 10;
    const by = y - 1.5 * f;
    if (x - pad < bk.mnx) bk.mnx = x - pad; if (by - pad < bk.mny) bk.mny = by - pad; if (z - pad < bk.mnz) bk.mnz = z - pad;
    if (x + pad > bk.mxx) bk.mxx = x + pad; if (by + pad > bk.mxy) bk.mxy = by + pad; if (z + pad > bk.mxz) bk.mxz = z + pad;
  }
  return buckets.filter((bk) => bk.n > 0).map((bk) => ({
    iz: bk.iz,
    n: bk.n,
    mat: bk.mat.slice(0, bk.n * 16),
    col: bk.col.slice(0, bk.n * 3),
    mix: bk.mix.slice(0, bk.n * 4),
    mnx: bk.mnx, mny: bk.mny, mnz: bk.mnz,
    mxx: bk.mxx, mxy: bk.mxy, mxz: bk.mxz,
  }));
}
