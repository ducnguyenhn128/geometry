/**
 * Preview TikZ qua TikZJax (@rod2ik) — LAZY-LOAD CDN, không bundle (GPL-3.0).
 *
 * Giới hạn đã xác minh ở B0: runtime TikZJax KHÔNG bundle tkz-euclide
 * ⇒ chỉ biên dịch được output CHẾ ĐỘ TỌA ĐỘ (pure TikZ).
 */

const TIKZJAX_VERSION = '1.5.2';
const CDN = `https://cdn.jsdelivr.net/npm/@rod2ik/tikzjax@${TIKZJAX_VERSION}/dist`;

let loadPromise: Promise<void> | null = null;

/** Nạp runtime TikZJax đúng thứ tự config → fonts.css → bundle (chỉ 1 lần). */
export const loadTikzJax = (): Promise<void> => {
  if (loadPromise) return loadPromise;
  loadPromise = new Promise<void>((resolve, reject) => {
    try {
      (
        window as unknown as { TikzJaxOptions?: Record<string, unknown> }
      ).TikzJaxOptions = { renderTimeout: 60000, maxRetries: 1 };
    } catch {
      // không chặn nếu không set được options
    }
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = `${CDN}/fonts.min.css`;
    css.onerror = () => {
      loadPromise = null;
      reject(new Error('Không tải được fonts TikZJax từ CDN'));
    };
    document.head.appendChild(css);

    const script = document.createElement('script');
    script.src = `${CDN}/tikzjax.min.js`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loadPromise = null;
      reject(new Error('Không tải được runtime TikZJax từ CDN — kiểm tra mạng'));
    };
    document.head.appendChild(script);
  });
  return loadPromise;
};

const waitForSvg = (holder: HTMLElement, timeoutMs: number): Promise<Element> =>
  new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const tick = (): void => {
      const svg = holder.querySelector('svg');
      if (svg) {
        resolve(svg);
        return;
      }
      if (Date.now() - startedAt > timeoutMs) {
        reject(new Error('Biên dịch quá lâu hoặc mã có lỗi TeX'));
        return;
      }
      window.setTimeout(tick, 250);
    };
    tick();
  });

/** Dịch vụ render + cache theo nội dung nguồn trong phiên hiện tại. */
export class TikZPreviewService {
  private lastSource: string | null = null;

  constructor(private readonly timeoutMs = 90_000) {}

  /**
   * Render `source` (pure TikZ) vào container. Gọi lại với cùng source là no-op
   * (cache). Ném lỗi mạng/timeout — caller hiển thị thân thiện.
   */
  async render(source: string, container: HTMLElement): Promise<void> {
    if (this.lastSource === source && container.querySelector('svg')) return;
    await loadTikzJax();
    const holder = document.createElement('div');
    holder.className = 'tikzjax-holder';
    const script = document.createElement('script');
    script.type = 'text/tikz';
    script.textContent = source;
    holder.appendChild(script);
    container.replaceChildren(holder);
    await waitForSvg(holder, this.timeoutMs);
    this.lastSource = source;
  }

  resetCache(): void {
    this.lastSource = null;
  }
}
