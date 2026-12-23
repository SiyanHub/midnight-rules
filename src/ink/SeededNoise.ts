export function hash2D(x: number, y: number, seed = 1337): number {
  let h = Math.imul(x ^ seed, 374761393) + Math.imul(y ^ (seed * 31), 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export const signedHash = (x: number, y: number, seed = 1337) => hash2D(x, y, seed) * 2 - 1;

export function smoothValueNoise2D(x: number, y: number, seed = 1337): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2D(xi, yi, seed), b = hash2D(xi + 1, yi, seed);
  const c = hash2D(xi, yi + 1, seed), d = hash2D(xi + 1, yi + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

export function fbm1D(t: number, seed = 1337, octaves = 3): number {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * (smoothValueNoise2D(t * freq, i * 17.3, seed) * 2 - 1);
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return sum / norm;
}
