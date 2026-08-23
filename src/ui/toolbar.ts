import { TOOL_DESCRIPTORS } from '../tools/registry';

export class ToolbarUI {
  private buttons = new Map<string, HTMLButtonElement>();

  constructor(
    private readonly container: HTMLElement,
    private readonly onSelect: (toolId: string) => void,
  ) {
    this.render();
  }

  private render(): void {
    for (const desc of TOOL_DESCRIPTORS) {
      const btn = document.createElement('button');
      btn.className = 'tool-btn';
      btn.title = `${desc.title} (${desc.shortcut.toUpperCase()})`;
      btn.dataset.tool = desc.id;
      btn.innerHTML = `<i class="fas ${desc.icon}"></i>`;
      btn.addEventListener('click', () => this.onSelect(desc.id));
      this.container.appendChild(btn);
      this.buttons.set(desc.id, btn);
    }
  }

  setActive(toolId: string): void {
    for (const [id, btn] of this.buttons) {
      btn.classList.toggle('active', id === toolId);
    }
  }
}
