export interface MenuItem {
  label: string;
  icon?: string;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  action: () => void;
}

/**
 * Menu ngữ cảnh dạng fixed-position, clamp trong viewport.
 * Component thuần UI: caller dựng items và xử lý hành động.
 * Tự đóng khi click ngoài, Esc (chặn lan tới shortcuts), resize.
 */
export class ContextMenuUI {
  private readonly root: HTMLDivElement;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'context-menu';
    this.root.hidden = true;
    document.body.appendChild(this.root);

    window.addEventListener('pointerdown', this.onOutsidePointerDown, true);
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('resize', this.close);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(x: number, y: number, items: MenuItem[]): void {
    this.root.replaceChildren();
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `context-menu-item${item.danger ? ' danger' : ''}`;
      btn.disabled = item.disabled === true;
      const icon = document.createElement('i');
      icon.className = `fas ${item.icon ?? 'fa-angle-right'} context-menu-icon`;
      const label = document.createElement('span');
      label.className = 'context-menu-label';
      label.textContent = item.label;
      btn.append(icon, label);
      if (item.shortcut) {
        const kbd = document.createElement('kbd');
        kbd.textContent = item.shortcut;
        btn.append(kbd);
      }
      btn.addEventListener('click', () => {
        this.close();
        item.action();
      });
      this.root.append(btn);
    }
    this.root.hidden = false;
    const rect = this.root.getBoundingClientRect();
    const left = Math.min(x, window.innerWidth - rect.width - 8);
    const top = Math.min(y, window.innerHeight - rect.height - 8);
    this.root.style.left = `${Math.max(4, left)}px`;
    this.root.style.top = `${Math.max(4, top)}px`;
  }

  close = (): void => {
    this.root.hidden = true;
    this.root.replaceChildren();
  };

  private onOutsidePointerDown = (e: PointerEvent): void => {
    if (!this.isOpen) return;
    if (e.target instanceof Node && this.root.contains(e.target)) return;
    this.close();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.isOpen || e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    this.close();
  };
}
