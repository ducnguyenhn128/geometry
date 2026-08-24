import type JXG from 'jsxgraph';
import type { GeometryFactory } from '../engine/factory';
import { TYPE_LABELS_VI } from '../engine/types';
import { elTypeIconSvg } from './icons/tool-icons';

export class ObjectListUI {
  private listEl: HTMLElement;
  /** Perf GĐ5: coalesce N notify liền nhau → đúng 1 render/frame. */
  private refreshRafId = 0;

  constructor(
    container: HTMLElement,
    private readonly factory: GeometryFactory,
    private onRowClick: (el: JXG.GeometryElement) => void,
  ) {
    const existing = container.querySelector('.object-list');
    if (existing) existing.remove();
    this.listEl = document.createElement('ul');
    this.listEl.className = 'object-list';
    container.appendChild(this.listEl);

    factory.onCreated(() => this.scheduleRefresh());
    factory.onRemoved(() => this.scheduleRefresh());
    this.refresh();
  }

  /**
   * Hàng đợi 1 lần refresh trong frame kế tiếp — load/undo/xóa-cascade phát
   * N event liên tiếp chỉ tốn 1 lần dựng lại DOM; render đọc state hiện tại
   * nên trạng thái hiển thị luôn khớp cuối cùng.
   */
  scheduleRefresh(): void {
    if (this.refreshRafId) return;
    this.refreshRafId = requestAnimationFrame(() => {
      this.refreshRafId = 0;
      this.refresh();
    });
  }

  refresh(): void {
    const items = [...this.factory.getAllManaged()];
    this.listEl.innerHTML = '';
    for (const m of items) {
      const el = m.element;
      const row = document.createElement('li');
      row.className = 'object-row';
      row.dataset.uid = m.uid;

      const icon = document.createElement('span');
      icon.className = 'object-icon';
      icon.innerHTML = elTypeIconSvg(m.record.elType);

      const label = document.createElement('span');
      label.className = 'object-name';
      label.textContent =
        m.record.elType === 'point' || m.record.elType === 'glider'
          ? el.name
          : TYPE_LABELS_VI[m.record.elType];

      const eyeBtn = document.createElement('button');
      eyeBtn.className = 'btn-eye';
      eyeBtn.innerHTML = `<i class="fas ${el.visProp.visible !== false ? 'fa-eye' : 'fa-eye-slash'}"></i>`;
      eyeBtn.title = 'Ẩn/hiện';
      eyeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const visible = el.visProp.visible !== false;
        el.setAttribute({ visible: !visible });
        this.refresh();
      });

      row.append(icon, label, eyeBtn);
      row.addEventListener('click', () => this.onRowClick(el));
      this.listEl.appendChild(row);
    }

    const count = document.getElementById('objectCount');
    if (count) count.textContent = `${items.length} đối tượng`;
  }
}
