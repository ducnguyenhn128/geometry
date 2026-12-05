import type JXG from 'jsxgraph';
import { BaseTool } from './base-tool';
import type { PressModifiers, ToolHost } from './base-tool';
import { selectableOf, type PickTarget } from './picker';
import { THEME } from '../engine/factory';

interface SavedStyle {
  strokeColor?: string;
  strokeWidth?: number;
  fillColor?: string;
  size?: number;
}

const POINT_LIKE_TYPES = ['point', 'glider', 'intersection', 'midpoint'];

export class SelectionManager {
  private selected = new Set<string>();
  private savedStyles = new Map<string, SavedStyle>();
  private changeListeners = new Set<() => void>();

  constructor(private readonly host: ToolHost) {}

  onSelectionChange(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  private emitChange(): void {
    this.changeListeners.forEach((l) => l());
  }

  get elements(): JXG.GeometryElement[] {
    const out: JXG.GeometryElement[] = [];
    for (const id of this.selected) {
      const m = this.host.factory.getAllManaged().find((e) => e.uid === id);
      if (m) out.push(m.element);
    }
    return out;
  }

  get isEmpty(): boolean {
    return this.selected.size === 0;
  }

  isSelected(el: JXG.GeometryElement): boolean {
    return this.selected.has(el.id);
  }

  set(els: JXG.GeometryElement[]): void {
    this.clear();
    for (const el of els) this.add(el);
  }

  toggle(el: JXG.GeometryElement): void {
    if (this.selected.has(el.id)) this.remove(el);
    else this.add(el);
  }

  add(el: JXG.GeometryElement): void {
    if (this.selected.has(el.id)) return;
    this.selected.add(el.id);
    this.applyHighlight(el);
    this.emitChange();
  }

  remove(el: JXG.GeometryElement): void {
    if (!this.selected.delete(el.id)) return;
    this.restoreStyle(el);
    this.emitChange();
  }

  clear(): void {
    for (const id of [...this.selected]) {
      const el = this.elements.find((e) => e.id === id);
      if (el) this.restoreStyle(el);
    }
    this.selected.clear();
    this.emitChange();
  }

  deleteSelected(): void {
    const els = this.elements;
    this.selected.clear();
    for (const el of els) {
      this.savedStyles.delete(el.id);
      this.host.factory.remove(el);
    }
    this.emitChange();
  }

  duplicateSelected(): JXG.GeometryElement[] {
    const els = this.elements;
    const created: JXG.GeometryElement[] = [];
    for (const el of els) {
      const m = this.host.factory.findManaged(el);
      if (!m) continue;
      if (m.record.elType === 'point' && m.record.parentIds.length === 0) {
        const p = el as JXG.Point;
        created.push(this.host.factory.createFreePoint(p.X() + 0.5, p.Y() - 0.5));
      } else if (m.record.elType === 'text') {
        const pos = el as unknown as { X(): number; Y(): number };
        created.push(
          this.host.factory.createText(
            pos.X() + 0.5,
            pos.Y() - 0.5,
            String(m.record.params.content ?? ''),
          ),
        );
      }
    }
    if (created.length > 0) this.set(created);
    return created;
  }

  private applyHighlight(el: JXG.GeometryElement): void {
    // Fix GĐ11: phần tử CHỮ (text + measurement cùng jxgType 'text') không nhuộm
    // màu khi chọn — strokeColor của text là màu chữ, đổi sẽ cam cả dòng chữ.
    if (el.elType === 'text') return;
    const vp = el.visProp as Record<string, unknown>;
    const saved: SavedStyle = {};
    if ('strokeColor' in vp) saved.strokeColor = evaluate(vp.strokeColor);
    if ('strokeWidth' in vp) saved.strokeWidth = Number(vp.strokeWidth ?? 2);
    if ('fillColor' in vp) saved.fillColor = evaluate(vp.fillColor);
    if ('size' in vp) saved.size = Number(vp.size ?? 0);
    this.savedStyles.set(el.id, saved);

    const isPoint = POINT_LIKE_TYPES.includes(el.elType ?? '');
    // GĐ10: KHÔNG nhuộm fillColor khi highlight — miền tô giữ nguyên màu người
    // dùng (nếu ghi đè thì đổi màu lúc đang chọn rồi bỏ chọn sẽ bị hoàn ngược).
    const attrs: Record<string, unknown> = isPoint
      ? { strokeColor: THEME.selection, fillColor: THEME.selection, size: (saved.size ?? 3) + 1 }
      : { strokeColor: THEME.selection, strokeWidth: (saved.strokeWidth ?? 2) + 1 };
    el.setAttribute(attrs as never);
  }

  private restoreStyle(el: JXG.GeometryElement): void {
    const saved = this.savedStyles.get(el.id);
    if (!saved) return;
    const attrs: Record<string, unknown> = {};
    if (saved.strokeColor !== undefined) attrs.strokeColor = saved.strokeColor;
    if (saved.strokeWidth !== undefined) attrs.strokeWidth = saved.strokeWidth;
    if (saved.fillColor !== undefined) attrs.fillColor = saved.fillColor;
    if (saved.size !== undefined && POINT_LIKE_TYPES.includes(el.elType ?? '')) {
      attrs.size = saved.size;
    }
    el.setAttribute(attrs as never);
    this.savedStyles.delete(el.id);
  }
}

export class PointerTool extends BaseTool {
  readonly id = 'pointer';
  readonly icon = 'fa-mouse-pointer';
  readonly title = 'Chọn / Di chuyển';
  readonly shortcut = 'v';

  onPress(target: PickTarget, modifiers: PressModifiers): void {
    const hit = selectableOf(target);
    if (!hit) {
      if (!modifiers.shift) this.host.selection.clear();
      return;
    }
    if (modifiers.shift) {
      this.host.selection.toggle(hit);
    } else if (!this.host.selection.isSelected(hit)) {
      this.host.selection.set([hit]);
    }
  }
}

const evaluate = (v: unknown): string | undefined =>
  typeof v === 'function' ? undefined : (v as string);
