import type { CreationRecord } from '../engine/types';
import type { ExportOptions, PointResolver, TikZMode } from '../tikz/types';

export interface TikZPanelHost {
  /** Sinh mã từ trạng thái hiện tại — có thể throw TikZExportError. */
  generate(options: ExportOptions): string;
  records(): CreationRecord[];
  resolver: PointResolver;
  setStatus(msg: string): void;
}

const $id = <T extends HTMLElement>(root: ParentNode, id: string): T => {
  const el = root.querySelector(`#${id}`);
  if (!el) throw new Error(`Thiếu phần tử #${id} trong panel TikZ`);
  return el as T;
};

/** Panel phải: điều khiển options + hiển thị mã + copy/tải .tex. */
export class TikZPanelUI {
  private readonly root: HTMLElement;
  private readonly host: TikZPanelHost;

  constructor(root: HTMLElement, host: TikZPanelHost) {
    this.root = root;
    this.host = host;
    this.wire();
    this.refresh();
  }

  currentOptions(): ExportOptions {
    return {
      mode: $id<HTMLSelectElement>(this.root, 'tikzMode').value as TikZMode,
      standalone: $id<HTMLInputElement>(this.root, 'tikzStandalone').checked,
      comments: $id<HTMLInputElement>(this.root, 'tikzComments').checked,
      labels: $id<HTMLInputElement>(this.root, 'tikzLabels').checked,
      measurements: $id<HTMLInputElement>(this.root, 'tikzMeasurements').checked,
      scale: Number($id<HTMLInputElement>(this.root, 'tikzScale').value) || 1,
    };
  }

  refresh(): void {
    const codeEl = $id<HTMLElement>(this.root, 'tikzCode');
    const records = this.host.records();
    if (records.length === 0) {
      codeEl.textContent = 'Vẽ hình để sinh mã TikZ…';
      return;
    }
    try {
      codeEl.textContent = this.host.generate(this.currentOptions());
    } catch (e) {
      codeEl.textContent = `Không xuất được mã: ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  private wire(): void {
    for (const id of [
      'tikzMode',
      'tikzStandalone',
      'tikzComments',
      'tikzLabels',
      'tikzMeasurements',
      'tikzScale',
    ]) {
      const el = $id<HTMLElement>(this.root, id);
      el.addEventListener('change', () => this.refresh());
      el.addEventListener('input', () => this.refresh());
    }
    $id<HTMLButtonElement>(this.root, 'tikzRefreshBtn').addEventListener('click', () => {
      this.refresh();
      this.host.setStatus('Đã sinh lại mã TikZ');
    });
    $id<HTMLButtonElement>(this.root, 'tikzCopyBtn').addEventListener('click', () => {
      void this.copy();
    });
    $id<HTMLButtonElement>(this.root, 'tikzDownloadBtn').addEventListener('click', () =>
      this.download(),
    );
  }

  private async copy(): Promise<void> {
    const codeEl = $id<HTMLElement>(this.root, 'tikzCode');
    const text = codeEl.textContent ?? '';
    if (!text || text.startsWith('Vẽ hình') || text.startsWith('Không xuất được')) {
      this.host.setStatus('Chưa có mã để copy');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      this.host.setStatus('Đã copy mã TikZ vào clipboard');
    } catch {
      this.host.setStatus('Trình duyệt chặn clipboard — hãy chọn thủ công trong khung mã');
    }
  }

  private download(): void {
    let text: string;
    try {
      text = this.host.generate(this.currentOptions());
    } catch (e) {
      this.host.setStatus(`Không tải được .tex: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, '')
      .replace('T', '-')
      .slice(0, 15);
    const blob = new Blob([text], { type: 'text/x-tex;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tikz-${stamp}.tex`;
    a.click();
    URL.revokeObjectURL(url);
    this.host.setStatus(`Đã tải ${a.download}`);
  }
}
