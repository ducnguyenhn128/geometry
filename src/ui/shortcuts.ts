import { TOOL_DESCRIPTORS } from '../tools/registry';
import type { BaseTool } from '../tools/base-tool';

export interface ShortcutHandlers {
  getActiveTool(): BaseTool | undefined;
  selectTool(toolId: string): void;
  deleteSelection(): void;
  duplicateSelection(): void;
  cancelActiveTool(): void;
  undo(): void;
  redo(): void;
  save(): void;
  open(): void;
  selectAll(): void;
}

export const installKeyboardShortcuts = (handlers: ShortcutHandlers): void => {
  const shortcutMap = new Map<string, string>();
  for (const d of TOOL_DESCRIPTORS) shortcutMap.set(d.shortcut, d.id);

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }

    if (e.key === 'Escape') {
      handlers.cancelActiveTool();
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      handlers.deleteSelection();
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter') {
      handlers.getActiveTool()?.onKey('Enter');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      handlers.duplicateSelection();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handlers.redo();
      else handlers.undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      handlers.redo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      handlers.save();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      handlers.open();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      handlers.selectAll();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const toolId = shortcutMap.get(e.key.toLowerCase());
    if (toolId) handlers.selectTool(toolId);
  });
};
