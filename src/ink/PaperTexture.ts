import { H, THEME, W } from '../data/theme';
import { hash2D, signedHash } from './SeededNoise';

export function makeLayer(width: number = W, height: number = H) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  return { canvas, ctx };
}

export function createPaperTexture(width: number = W, height: number = H): HTMLCanvasElement {
  const { canvas, ctx } = makeLayer(width, height);
  ctx.fillStyle = THEME.paperBase;
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.scale(width / W, height / H);
  const patina = ctx.createRadialGradient(680, 365, 125, 720, 405, 815);
  patina.addColorStop(0, 'rgba(180,170,150,0)');
  patina.addColorStop(0.55, 'rgba(180,170,150,0.035)');
  patina.addColorStop(1, 'rgba(180,170,150,0.22)');
  ctx.fillStyle = patina;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 1600; i++) {
    const x = hash2D(i, 1, 23) * W, y = hash2D(i, 2, 23) * H;
    const length = 8 + hash2D(i, 3, 23) * 20, rise = signedHash(i, 4, 23) * length;
    ctx.strokeStyle = i % 2 ? 'rgba(130,120,102,0.055)' : 'rgba(255,255,252,0.18)';
    ctx.lineWidth = 0.5 + hash2D(i, 5, 23) * 0.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + length * 0.55, y + rise * 0.5 + 2, x + length, y + rise);
    ctx.stroke();
  }
  for (let i = 0; i < 2200; i++) {
    const x = hash2D(i, 1, 73) * W, y = hash2D(i, 2, 73) * H;
    const alpha = 0.03 + hash2D(i, 3, 73) * 0.05;
    ctx.fillStyle = i % 2 ? `rgba(67,58,45,${alpha})` : `rgba(255,255,250,${alpha * 2})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.4 + hash2D(i, 4, 73), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return canvas;
}
