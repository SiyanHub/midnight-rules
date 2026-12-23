import type { EndingId, PlaythroughStats } from '../core/types';
import { endings } from '../data/copywriting';
import { H, THEME, W } from '../data/theme';
import { drawEndingIllustration } from './EndingIllustrations';
import { drawDryBrush, drawInkCircle, drawInkLine, drawInkRect, drawInkStamp } from './InkBrush';
import { createPaperTexture, makeLayer } from './PaperTexture';
import { hash2D, signedHash } from './SeededNoise';
import { text } from './TrainInterior';

const width = 900, height = 1400;
let paper: HTMLCanvasElement | undefined;

export const ticketFilename = (ending: EndingId) => `2359-last-train-ticket-${ending}.png`;

export async function renderInkTicket(ending: EndingId, stats: Readonly<PlaythroughStats>): Promise<Blob> {
  await document.fonts.ready;
  const { canvas, ctx } = makeLayer(width, height);
  paper ??= createPaperTexture(width, height);
  ctx.drawImage(paper, 0, 0);
  const destination = endings[ending];
  const red = '#a52a23';
  const ink = THEME.inkDeep;
  const thinInk = { width: 1.4, wobble: 1.5, alpha: .52 };
  drawInkRect(ctx, 33, 29, 834, 1342, { width: 3.1, wobble: 2.6 });
  drawInkRect(ctx, 45, 41, 810, 1318, { width: 1.1, wobble: 1.45, alpha: .47 });
  drawInkStamp(ctx, 81, 93, '末班', 38, -.07);
  text(ctx, '23:59 末班 · THE LAST TRAIN', 113, 85, 32, ink, 'left', false, 700);
  text(ctx, '都市深夜纪念车票', 113, 131, 21, THEME.inkWash, 'left');
  text(ctx, stats.ticketSerial, 832, 132, 19, red, 'right', true, 700);
  drawDryBrush(ctx, 58, 169, 840, 169, { bristles: 12, spread: 10, baseAlpha: .33 });
  drawInkLine(ctx, 62, 173, 837, 173, thinInk);

  drawInkRect(ctx, 60, 200, 780, 440, { width: 3.5, wobble: 3 });
  ctx.save();
  ctx.beginPath();
  ctx.rect(61, 201, 778, 438);
  ctx.clip();
  ctx.translate(60, 200);
  ctx.scale(780 / W, 440 / H);
  drawEndingIllustration(ctx, ending);
  ctx.restore();
  drawInkRect(ctx, 60, 200, 780, 440, { width: 1.7, wobble: 1.6, alpha: .52 });
  text(ctx, destination.title, 60, 691, 39, red, 'left', false, 700);
  text(ctx, destination.exit, 61, 742, 24, ink, 'left');
  text(ctx, '出站时间', 831, 678, 15, THEME.inkWash, 'right');
  text(ctx, '00:08', 833, 719, 35, ink, 'right', true);
  perforation(ctx, 771);

  const entries = [
    ['擦开夜雾', `${stats.fogClearedPct}%`],
    ['说出“我挺好的”', `${stats.iAmFineClicks >= 5 ? 1 : 0} 次`],
    ['劈碎的现实词条', `${stats.cardsShattered} 条`],
    ['看过的窗外灯箱', `${stats.elevatorsInspected} 座`],
    ['深夜慢呼吸', `${stats.breathsCompleted} 次`],
  ];
  for (const [i, [label, value]] of entries.entries()) {
    const y = 815 + 38 * i;
    text(ctx, label, 69, y, 22, ink, 'left');
    const labelEnd = 69 + ctx.measureText(label).width;
    text(ctx, value, 832, y, 21, ink, 'right', true);
    const end = 810 - ctx.measureText(value).width;
    for (let x = labelEnd + 22; x < end; x += 12) {
      drawInkLine(ctx, x, y + 3, x + 2, y + 3, { width: 1.45, alpha: .28, wobble: .5, seed: i + x });
    }
  }
  drawInkLine(ctx, 68, 994, 831, 996, { ...thinInk, taper: true });
  destination.poem.forEach((verse, index) => text(ctx, verse, 450, 1032 + index * 43, 23, ink));

  const date = new Date();
  const printed = `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
  text(ctx, printed, 74, 1233, 21, THEME.inkWash, 'left', true);
  let x = 77;
  const barcodeSeed = Array.from(stats.ticketSerial).reduce((value, char) => Math.imul(value, 31) + char.charCodeAt(0), 2359);
  for (let i = 0; i < 73; i++) {
    const width = 1 + hash2D(i, 26, barcodeSeed) * 4.4;
    drawInkLine(ctx, x, 1262 + signedHash(i, 7, barcodeSeed) * 3, x + signedHash(i, 12, barcodeSeed) * 1.5, 1320 + signedHash(i, 8, barcodeSeed) * 5,
      { width, wobble: .57, alpha: .56 + hash2D(i, 32, barcodeSeed) * .4, seed: i });
    x += width + 1.1 + hash2D(i, 32, barcodeSeed) * 3;
  }
  drawInkStamp(ctx, 771, 1278, '末班已达', 104, -.065);
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Ticket image encoding failed')), 'image/png');
  });
}

function perforation(ctx: CanvasRenderingContext2D, y: number): void {
  for (let x = 65; x <= 832; x += 15) {
    const dy = signedHash(x, 71) * 1.8;
    drawInkLine(ctx, x, y + dy, x + 7, y - dy + 1, { width: 1.8, wobble: .78, alpha: .49, seed: x });
  }
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (const x of [2, 898]) drawInkCircle(ctx, x, y, 51, { fillColor: '#000', width: 0, wobble: 2.9, seed: x });
  ctx.restore();
}
