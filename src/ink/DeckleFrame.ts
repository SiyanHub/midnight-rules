import { H, THEME, W } from '../data/theme';
import { makeLayer } from './PaperTexture';
import { fbm1D, hash2D } from './SeededNoise';

export function createDeckleFrame(): HTMLCanvasElement {
  const { canvas, ctx } = makeLayer();
  const edges = [[34, 26, W - 34, 26, 0, 1], [W - 34, 26, W - 34, H - 26, -1, 0],
    [W - 34, H - 26, 34, H - 26, 0, -1], [34, H - 26, 34, 26, 1, 0]];
  const hole = new Path2D();
  const full = new Path2D();
  full.rect(0, 0, W, H);
  let distance = 0;
  for (const [x, y, endX, endY, nx, ny] of edges) {
    const count = Math.ceil(Math.hypot(endX - x, endY - y) / 8);
    for (let step = 0; step < count; step++, distance += 8) {
      const corner = Math.max(0, 1 - Math.min(step, count - step) / 3) * (4 + 4 * hash2D(distance, 8));
      const offset = fbm1D(distance * 0.035, 901) * 7.5 + fbm1D(distance * 0.14, 402, 2) * 2.5 + corner;
      const px = x + (endX - x) * step / count + nx * offset;
      const py = y + (endY - y) * step / count + ny * offset;
      if (distance === 0) hole.moveTo(px, py);
      else hole.lineTo(px, py);
    }
  }
  hole.closePath();
  full.addPath(hole);
  ctx.fillStyle = THEME.outerVoid;
  ctx.fill(full, 'evenodd');
  ctx.strokeStyle = 'rgba(15,16,18,0.22)';
  ctx.lineWidth = 3;
  ctx.stroke(hole);
  return canvas;
}
