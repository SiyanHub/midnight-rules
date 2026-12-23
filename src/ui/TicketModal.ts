import type { EndingId, PlaythroughStats } from '../core/types';
import { endings } from '../data/copywriting';
import { renderInkTicket, ticketFilename } from '../ink/InkTicketRenderer';
import { makeButton } from './HUDController';

export class TicketModal {
  private readonly dialog = document.createElement('dialog');
  private readonly image = document.createElement('img');
  private readonly status = document.createElement('p');
  private readonly download = document.createElement('a');
  private opener: HTMLElement | null = null;
  private url: string | null = null;
  private revision = 0;

  constructor() {
    this.dialog.className = 'ticket-modal';
    this.dialog.setAttribute('aria-labelledby', 'ticket-heading');
    const heading = document.createElement('h2');
    heading.id = 'ticket-heading';
    heading.textContent = '我的末班车票';
    const close = makeButton('关闭', 'ticket-close');
    close.autofocus = true;
    close.addEventListener('click', () => this.dialog.close());
    const header = document.createElement('header');
    header.append(heading, close);
    const preview = document.createElement('div');
    preview.className = 'ticket-preview';
    this.status.setAttribute('role', 'status');
    this.image.width = 900;
    this.image.height = 1400;
    this.image.hidden = true;
    preview.append(this.status, this.image);
    this.download.className = 'ink-action ticket-download';
    this.download.textContent = '下载 PNG 车票';
    this.download.hidden = true;
    const actions = document.createElement('footer');
    actions.append(this.download);
    this.dialog.append(header, preview, actions);
    this.dialog.addEventListener('click', event => { if (event.target === this.dialog) this.dialog.close(); });
    this.dialog.addEventListener('close', () => {
      if (this.dialog.open) return;
      this.revision++;
      this.clearImage();
      this.opener?.focus({ preventScroll: true });
      this.opener = null;
    });
    document.body.append(this.dialog);
  }

  async open(ending: EndingId, stats: PlaythroughStats): Promise<void> {
    if (this.dialog.open) return;
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const revision = ++this.revision;
    this.clearImage();
    this.status.hidden = false;
    this.status.textContent = '正在生成车票…';
    this.dialog.showModal();
    try {
      const blob = await renderInkTicket(ending, { ...stats });
      if (revision !== this.revision || !this.dialog.open) return;
      this.url = URL.createObjectURL(blob);
      this.image.src = this.url;
      this.image.alt = `${endings[ending].title} · 宣纸水墨纪念车票`;
      this.download.href = this.url;
      this.download.download = ticketFilename(ending);
      this.image.hidden = this.download.hidden = false;
      this.status.hidden = true;
    } catch {
      if (revision === this.revision && this.dialog.open) this.status.textContent = '车票生成失败，请关闭后再试一次。';
    }
  }

  private clearImage(): void {
    this.image.hidden = this.download.hidden = true;
    this.image.removeAttribute('src');
    this.download.removeAttribute('href');
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
  }
}
