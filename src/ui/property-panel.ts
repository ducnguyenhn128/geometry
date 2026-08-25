import type JXG from 'jsxgraph';
import { FONT_SIZE_MAX, FONT_SIZE_MIN } from '../engine/factory';
import type { GeometryFactory } from '../engine/factory';
import type { SelectionManager } from '../tools/pointer-tool';
import { TEXT_SIZE_PRESETS, nearestPreset } from '../tools/text-symbols';
import type { GeoElementType, ManagedElement } from '../engine/types';

const POINT_LIKE: GeoElementType[] = ['point', 'glider', 'intersection', 'midpoint'];
const CURVE_LIKE: GeoElementType[] = [
  'segment',
  'line',
  'ray',
  'circle',
  'arc',
  'perpendicular',
  'perpbisector',
  'parallel',
  'bisector',
  'tangent',
  'stroke',
];
const FILL_LIKE: GeoElementType[] = ['polygon', 'circle', 'angle'];
/** Đối tượng có chữ trên canvas — hỗ trợ đổi cỡ chữ (GĐ7). */
const FONT_LIKE: GeoElementType[] = [...POINT_LIKE, 'text', 'measurement'];
const COLORS = ['#2563eb', '#dc2626', '#16a34a', '#f59e0b', '#7c3aed', '#0f172a'];
const DASH_OPTIONS: [number, string][] = [
  [0, 'Liền'],
  [2, 'Đứt'],
  [1, 'Chấm'],
];
const FILL_OPACITIES = [0, 0.12, 0.3, 0.6];

/**
 * Panel thuộc tính GĐ2: đổi tên nhãn, màu/nét/fill, ẩn-hiện, hiển thị đo
 * (độ dài, số đo góc, dấu góc vuông, dấu bằng cạnh).
 */
export class PropertyPanelUI {
  private root: HTMLElement;
  /** Perf GĐ5: coalesce N notify liền nhau → đúng 1 render/frame. */
  private renderRafId = 0;

  constructor(
    container: HTMLElement,
    private readonly factory: GeometryFactory,
    private readonly selection: SelectionManager,
    /** GĐ11: mở editor sửa nội dung chữ (main.ts cung cấp). */
    private readonly onEditText?: (el: JXG.Text) => void,
  ) {
    const existing = container.querySelector('.property-panel');
    if (existing) existing.remove();
    this.root = document.createElement('div');
    this.root.className = 'property-panel';
    container.appendChild(this.root);

    selection.onSelectionChange(() => this.scheduleRender());
    factory.onCreated(() => this.scheduleRender());
    factory.onRemoved(() => this.scheduleRender());
    this.render();
  }

  /**
   * Hàng đợi 1 lần render trong frame kế tiếp — nhiều event (created/removed/
   * selection) trong cùng frame chỉ dựng lại panel một lần; render đọc state
   * hiện tại nên nội dung luôn khớp trạng thái cuối.
   */
  private scheduleRender(): void {
    if (this.renderRafId) return;
    this.renderRafId = requestAnimationFrame(() => {
      this.renderRafId = 0;
      this.render();
    });
  }

  private render(): void {
    const els = this.selection.elements;
    this.root.innerHTML = '';
    if (els.length === 0) {
      const p = document.createElement('p');
      p.className = 'placeholder';
      p.textContent = 'Chọn đối tượng để xem thuộc tính';
      this.root.appendChild(p);
      return;
    }
    if (els.length === 1) this.renderSingle(els[0]);
    else this.renderMulti(els);
  }

  private renderSingle(el: JXG.GeometryElement): void {
    const managed = this.factory.findManaged(el);
    if (!managed) return;
    const type = managed.record.elType;

    if (POINT_LIKE.includes(type)) this.appendRenameField(el);
    this.appendColorSwatches([el], type);
    this.appendVisibilityToggle([el]);
    if (type === 'text') {
      // GĐ11: text có nút sửa nội dung + chip 5 cỡ chữ preset (thay stepper).
      if (this.onEditText) this.appendTextEditButton(el);
      this.appendTextSizeChips([el]);
    } else if (FONT_LIKE.includes(type)) {
      this.appendFontSize([el]);
    }
    if (CURVE_LIKE.includes(type)) {
      this.appendStrokeWidth([el]);
      this.appendDashStyle([el]);
    }
    if (type === 'polygon') this.appendFillColor([el]);
    if (FILL_LIKE.includes(type)) this.appendFillOpacity([el]);
    if (type === 'segment') this.appendSegmentMeasurement(el, managed);
    if (type === 'angle') this.appendAngleMeasurement(el, managed);
  }

  private renderMulti(els: JXG.GeometryElement[]): void {
    const label = document.createElement('p');
    label.className = 'placeholder';
    label.textContent = `${els.length} đối tượng được chọn`;
    this.root.appendChild(label);
    this.appendColorSwatches(els);
    this.appendVisibilityToggle(els);
    const polyEls = els.filter((el) => {
      const m = this.factory.findManaged(el);
      return m !== undefined && m.record.elType === 'polygon';
    });
    if (polyEls.length > 0) this.appendFillColor(polyEls);
    const fontEls = els.filter((el) => {
      const managed = this.factory.findManaged(el);
      return managed !== undefined && FONT_LIKE.includes(managed.record.elType);
    });
    if (fontEls.length > 0) this.appendFontSize(fontEls);
  }

  private childOfType(parentUid: string, elType: GeoElementType): ManagedElement | undefined {
    return this.factory
      .getAllManaged()
      .find((m) => m.record.elType === elType && m.record.parentIds.includes(parentUid));
  }

  private appendRenameField(el: JXG.GeometryElement): void {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'prop-input';
    input.value = el.name;
    input.addEventListener('change', () => {
      const ok = this.factory.renameElement(el, input.value.trim());
      if (!ok) input.value = el.name;
    });
    this.appendRow('Tên', [input]);
  }

  private appendColorSwatches(els: JXG.GeometryElement[], type?: GeoElementType): void {
    const row = document.createElement('div');
    row.className = 'btn-row';
    for (const color of COLORS) {
      const b = document.createElement('button');
      b.className = 'color-swatch';
      b.style.background = color;
      b.title = color;
      b.addEventListener('click', () => {
        for (const el of els) {
          const isPoint = type
            ? POINT_LIKE.includes(type)
            : (POINT_LIKE as string[]).includes(el.elType ?? '');
          this.factory.setStyle(el, isPoint ? { strokeColor: color, fillColor: color } : { strokeColor: color });
        }
      });
      row.appendChild(b);
    }
    this.appendRow('Màu nét', [row]);
  }

  private appendVisibilityToggle(els: JXG.GeometryElement[]): void {
    const visible = els.every((el) => el.getAttribute('visible') !== false);
    const btn = document.createElement('button');
    btn.className = 'btn btn-secondary btn-sm';
    btn.innerHTML = `<i class="fas ${visible ? 'fa-eye' : 'fa-eye-slash'}"></i> ${visible ? 'Ẩn' : 'Hiện'}`;
    btn.addEventListener('click', () => {
      for (const el of els) el.setAttribute({ visible: !visible } as never);
      this.render();
    });
    this.appendRow('', [btn]);
  }

  private appendStrokeWidth(els: JXG.GeometryElement[]): void {
    const row = document.createElement('div');
    row.className = 'btn-row';
    for (const w of [1, 2, 3]) {
      const b = document.createElement('button');
      b.className = 'btn btn-sm btn-secondary';
      b.textContent = String(w);
      b.addEventListener('click', () => {
        for (const el of els) this.factory.setStyle(el, { strokeWidth: w });
      });
      row.appendChild(b);
    }
    this.appendRow('Độ rộng nét', [row]);
  }

  private appendDashStyle(els: JXG.GeometryElement[]): void {
    const row = document.createElement('div');
    row.className = 'btn-row';
    for (const [dash, label] of DASH_OPTIONS) {
      const b = document.createElement('button');
      b.className = 'btn btn-sm btn-secondary';
      b.textContent = label;
      b.addEventListener('click', () => {
        for (const el of els) this.factory.setStyle(el, { dash });
      });
      row.appendChild(b);
    }
    this.appendRow('Kiểu nét', [row]);
  }

  private appendFillOpacity(els: JXG.GeometryElement[]): void {
    const row = document.createElement('div');
    row.className = 'btn-row';
    for (const op of FILL_OPACITIES) {
      const b = document.createElement('button');
      b.className = 'btn btn-sm btn-secondary';
      b.textContent = `${Math.round(op * 100)}%`;
      b.addEventListener('click', () => {
        for (const el of els) this.factory.setStyle(el, { fillOpacity: op });
      });
      row.appendChild(b);
    }
    this.appendRow('Độ mờ tô', [row]);
  }

  /** Style đã ghi trong record (nguồn thật cho undo/reload/export) của el. */
  private readRecordStyle(el: JXG.GeometryElement): Record<string, unknown> {
    const managed = this.factory.findManaged(el);
    return ((managed?.record.params.style as Record<string, unknown> | undefined) ?? {});
  }

  /** GĐ10: tô màu toàn bộ diện tích đa giác — swatch active theo màu hiện có. */
  private appendFillColor(els: JXG.GeometryElement[]): void {
    const current = this.readRecordStyle(els[0]).fillColor;
    const row = document.createElement('div');
    row.className = 'btn-row';
    for (const color of COLORS) {
      const b = document.createElement('button');
      b.className = 'color-swatch';
      b.style.background = color;
      b.title = color;
      b.classList.toggle('active', current === color);
      b.addEventListener('click', () => {
        for (const el of els) {
          // Đang tô 0% thì nâng lên 25% kèm theo để màu thấy được
          const patch: Record<string, unknown> = { fillColor: color };
          if (this.readRecordStyle(el).fillOpacity === 0) patch.fillOpacity = 0.25;
          this.factory.setStyle(el, patch);
        }
        this.render();
      });
      row.appendChild(b);
    }
    this.appendRow('Màu tô', [row]);
  }

  /** GĐ9: đọc cỡ chữ hiệu lực — delegate factory (điểm qua nhãn con, còn lại trực tiếp). */
  private readFontSize(el: JXG.GeometryElement): number {
    return this.factory.readFontSize(el);
  }

  /** GĐ11: nút mở editor sửa nội dung text. */
  private appendTextEditButton(el: JXG.GeometryElement): void {
    const btn = document.createElement('button');
    btn.className = 'btn btn-secondary btn-sm';
    btn.innerHTML = '<i class="fas fa-pen-to-square"></i> Sửa nội dung…';
    btn.addEventListener('click', () => this.onEditText?.(el as JXG.Text));
    this.appendRow('Nội dung', [btn]);
  }

  /**
   * GĐ11: 5 chip cỡ chữ preset cho TEXT (px gốc × hệ số tổng thể khi áp).
   * Chip active = preset gần px gốc hiện tại nhất (effective / fontScale).
   */
  private appendTextSizeChips(els: JXG.GeometryElement[]): void {
    const scale = this.factory.globalFontScale;
    const currentPreset = nearestPreset(Math.round(this.readFontSize(els[0]) / scale));

    const row = document.createElement('div');
    row.className = 'btn-row';
    for (const preset of TEXT_SIZE_PRESETS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-sm btn-secondary';
      b.classList.toggle('active', preset.id === currentPreset.id);
      b.textContent = preset.shortLabel;
      b.title = `${preset.label} (${preset.px}px)`;
      b.addEventListener('click', () => {
        const effective = Math.round(preset.px * this.factory.globalFontScale);
        for (const el of els) this.factory.setStyle(el, { fontSize: effective });
        this.render();
      });
      row.appendChild(b);
    }
    this.appendRow('Cỡ chữ', [row]);
  }

  private appendFontSize(els: JXG.GeometryElement[]): void {
    const current = Math.min(...els.map((el) => this.readFontSize(el)));

    const value = document.createElement('span');
    value.className = 'font-size-value';
    value.textContent = `${current}`;

    const makeStepButton = (delta: number, title: string): HTMLButtonElement => {
      const b = document.createElement('button');
      b.className = 'btn btn-sm btn-secondary';
      b.title = title;
      b.innerHTML = `<i class="fas ${delta < 0 ? 'fa-minus' : 'fa-plus'}"></i>`;
      b.addEventListener('click', () => {
        const next = Math.min(
          FONT_SIZE_MAX,
          Math.max(FONT_SIZE_MIN, this.readFontSize(els[0]) + delta),
        );
        if (next === this.readFontSize(els[0])) return;
        for (const el of els) this.factory.setStyle(el, { fontSize: next });
        value.textContent = `${next}`;
      });
      return b;
    };

    const row = document.createElement('div');
    row.className = 'btn-row font-size-row';
    row.appendChild(makeStepButton(-1, 'Giảm cỡ chữ'));
    row.appendChild(value);
    row.appendChild(makeStepButton(1, 'Tăng cỡ chữ'));
    this.appendRow('Cỡ chữ', [row]);
  }

  private appendSegmentMeasurement(el: JXG.GeometryElement, managed: ManagedElement): void {
    const existing = this.childOfType(managed.uid, 'measurement');
    const btn = document.createElement('button');
    btn.className = 'btn btn-secondary btn-sm';
    btn.textContent = existing ? 'Ẩn độ dài' : 'Hiện độ dài';
    btn.addEventListener('click', () => {
      if (existing) this.factory.remove(existing.element);
      else this.factory.createLengthMeasurement(el as JXG.Line);
    });

    const tick = this.childOfType(managed.uid, 'tickmark');
    const tickCount = Number(tick?.record.params.count ?? 0);
    const tickRow = document.createElement('div');
    tickRow.className = 'btn-row';
    for (const count of [0, 1, 2, 3]) {
      const b = document.createElement('button');
      b.className = 'btn btn-sm btn-secondary';
      b.classList.toggle('active', tickCount === count);
      b.textContent = String(count);
      b.addEventListener('click', () => {
        if (tick) this.factory.remove(tick.element);
        if (count > 0) this.factory.createTickMark(el as JXG.Line, count as 1 | 2 | 3);
      });
      tickRow.appendChild(b);
    }

    this.appendRow('Độ dài', [btn]);
    this.appendRow('Dấu bằng cạnh', [tickRow]);
  }

  private appendAngleMeasurement(el: JXG.GeometryElement, managed: ManagedElement): void {
    const existingVal = this.childOfType(managed.uid, 'measurement');
    const btnVal = document.createElement('button');
    btnVal.className = 'btn btn-secondary btn-sm';
    btnVal.textContent = existingVal ? 'Ẩn số đo' : 'Hiện số đo';
    btnVal.addEventListener('click', () => {
      if (existingVal) {
        this.factory.remove(existingVal.element);
        return;
      }
      const [aId, vId, eId] = managed.record.parentIds;
      const a = this.factory.getElementById(aId) as JXG.Point | undefined;
      const v = this.factory.getElementById(vId) as JXG.Point | undefined;
      const e = this.factory.getElementById(eId) as JXG.Point | undefined;
      if (a && v && e) this.factory.createAngleMeasurement(a, v, e, el as JXG.Angle);
    });

    const isSquare = el.getAttribute('type') === 'square';
    const btnSquare = document.createElement('button');
    btnSquare.className = 'btn btn-secondary btn-sm';
    btnSquare.classList.toggle('active', isSquare);
    btnSquare.textContent = 'Dấu vuông';
    btnSquare.addEventListener('click', () => {
      this.factory.setStyle(el, { type: isSquare ? 'sector' : 'square' });
      this.render();
    });

    this.appendRow('Góc', [btnVal, btnSquare]);
  }

  private appendRow(label: string, controls: HTMLElement[]): void {
    const row = document.createElement('div');
    row.className = 'prop-row';
    if (label) {
      const l = document.createElement('label');
      l.textContent = label;
      row.appendChild(l);
    }
    for (const c of controls) row.appendChild(c);
    this.root.appendChild(row);
  }
}
