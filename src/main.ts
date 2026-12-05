import './styles/jsxgraph.css';
import './styles/app.css';
import type JXG from 'jsxgraph';
import { GeoBoard } from './engine/board';
import { FONT_SCALE_PRESETS, GeometryFactory } from './engine/factory';
import { HistoryManager } from './engine/history';
import { NameRegistry } from './engine/naming';
import { SmartPicker, selectableOf } from './tools/picker';
import type { PickTarget } from './tools/picker';
import { PreviewPool } from './tools/preview';
import type { BaseTool, ToolHost } from './tools/base-tool';
import { TOOL_DESCRIPTORS } from './tools/registry';
import { SelectionManager } from './tools/pointer-tool';
import { installDragTracking } from './tools/drag-tracking';
import { installKeyboardShortcuts } from './ui/shortcuts';
import { ContextMenuUI } from './ui/context-menu';
import type { MenuItem } from './ui/context-menu';
import { ObjectListUI } from './ui/object-list';
import { PropertyPanelUI } from './ui/property-panel';
import { ToolbarUI } from './ui/toolbar';
import { TextEditorUI } from './ui/text-editor';
import { TYPE_LABELS_VI } from './engine/types';
import type { CreationRecord, HistoryOp } from './engine/types';
import {
  ProjectLoadError,
  downloadTextFile,
  parseProjectFile,
  projectFileName,
  serializeProject,
} from './io/project-io';
import { downloadPngImage, downloadSvgImage } from './io/image-export';
import { TikZPanelUI } from './ui/tikz-panel';
import { TikZPreviewService } from './tikzjax-preview';
import { exportTikZ } from './tikz/exporter';
import type { ExportOptions } from './tikz/types';
import { TEMPLATES } from './templates';
import type { TemplateDescriptor } from './templates';

const $id = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Thiếu phần tử #${id}`);
  return el as T;
};

declare global {
  interface Window {
    __geoDraw?: {
      factory: GeometryFactory;
      history: HistoryManager;
      selection: SelectionManager;
      projectToJson(): string;
      loadFromText(text: string, label: string): void;
      /** Debug/e2e GĐ9: hệ số cỡ chữ tổng thể (1 = 100%) */
      fontScale(): number;
      exportTikZ(options?: Partial<ExportOptions>): string;
      /** Debug/perf: pick tại tọa độ thế giới, trả tóm tắt target + thời gian (ms) */
      pickAt(x: number, y: number): { target: string; ms: number };
      /** Debug/perf: đổi tọa độ màn hình (px trong #jxgbox) sang thế giới */
      screenToWorld(sx: number, sy: number): { x: number; y: number };
      /** Debug/e2e GĐ6: mức zoom hiện tại (1 = 100%) */
  boardZoom(): number;
  /** Debug/e2e GĐ6: bề rộng khung nhìn tính theo đơn vị thế giới */
  viewSpan(): number;
  /** Debug/e2e GĐ8: chèn mẫu hình theo id (không confirm) */
  insertTemplateById(id: string): void;
  /** Debug/e2e GĐ8: danh sách mẫu hình {id, label} */
  templates(): { id: string; label: string }[];
  /** Debug: truy cập GeoBoard wrapper (zoom trace, test...) */
  board: GeoBoard;
    };
  }
}

const formatCoord = (n: number): string =>
  Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');

const describePickTarget = (target: PickTarget): string => {
  if (target.point) return `point ${target.point.name || target.point.id}`;
  if (target.intersection)
    return `intersection ${target.intersection.a.id}×${target.intersection.b.id}`;
  if (target.object) {
    const managed = factory.findManaged(target.object);
    const type = managed?.record.elType ?? target.object.elType ?? 'object';
    return `${type} ${target.object.id}`;
  }
  return 'none';
};

const board = new GeoBoard('jxgbox');
const history = new HistoryManager(() => factory.rebuildFromHistory(history));
const names = new NameRegistry();
const factory = new GeometryFactory(board, history, names);
const picker = new SmartPicker(board, factory);
const preview = new PreviewPool(factory);

const host: ToolHost = {
  board,
  factory,
  picker,
  preview,
  selection: undefined as unknown as SelectionManager,
  textEditor: undefined as unknown as TextEditorUI,
  setStatus: (msg: string) => {
    $id<HTMLSpanElement>('statusMessage').textContent = msg;
  },
};

const selection = new SelectionManager(host);
host.selection = selection;

let activeTool: BaseTool | undefined;
let activeToolId = 'pointer';

const tools = new Map<string, BaseTool>();
const selectTool = (toolId: string): void => {
  const descriptor = TOOL_DESCRIPTORS.find((d) => d.id === toolId);
  if (!descriptor) return;

  activeTool?.deactivate();
  textEditor.close();
  let tool = tools.get(toolId);
  if (!tool) {
    tool = descriptor.create(host);
    tools.set(toolId, tool);
  }
  activeTool = tool;
  activeToolId = toolId;
  factory.setInteractivity(toolId === 'pointer');
  toolbar.setActive(toolId);
  tool.activate();
};

const canvasEl = $id<HTMLDivElement>('jxgbox');

// --- GĐ11: editor chữ nổi trên canvas ---
// World → px trong #jxgbox (bb = [xmin, ymax, xmax, ymin]).
const worldToCanvasPx = (wx: number, wy: number): { x: number; y: number } => {
  const bb = board.jxgBoard.getBoundingBox();
  const w = canvasEl.clientWidth || 1;
  const h = canvasEl.clientHeight || 1;
  const spanX = bb[2] - bb[0] || 1;
  const spanY = bb[1] - bb[3] || 1;
  return { x: ((wx - bb[0]) / spanX) * w, y: ((bb[1] - wy) / spanY) * h };
};

const textEditor = new TextEditorUI(
  canvasEl.parentElement ?? document.body,
  ({ x, y }) => worldToCanvasPx(x, y),
  () => factory.globalFontScale,
);
host.textEditor = textEditor;

/** Mở editor để SỬA một phần tử text có sẵn (double-click / property panel). */
const openTextEdit = (el: JXG.Text): void => {
  const managed = factory.findManaged(el);
  if (!managed) return;
  const fontSizeBase = Math.round(factory.readFontSize(el) / factory.globalFontScale);
  textEditor.openEdit(
    el,
    { content: String(managed.record.params.content ?? ''), fontSizeBase },
    { x: el.X(), y: el.Y() },
    {
      onCommit: ({ content, fontSizePx }) => {
        factory.updateTextContent(el, content);
        // Đổi cỡ chữ kèm theo (nếu có): style.fontSize lưu px HIỆU LỰC.
        const effective = Math.round(fontSizePx * factory.globalFontScale);
        if (factory.readFontSize(el) !== effective) {
          factory.setStyle(el, { fontSize: effective });
        }
        host.setStatus('Đã sửa văn bản');
      },
      onDelete: () => {
        factory.remove(el);
        host.setStatus('Đã xóa văn bản');
      },
    },
  );
};

// --- GĐ7: pan bằng kéo chuột ---
// Tool Chọn + kéo vùng trống = pan (giống GeoGebra); chuột giữa = pan ở mọi
// tool. Shift+kéo vẫn là pan built-in của JSXGraph (không đụng). Khi đang pan,
// pointermove KHÔNG qua pick/tool để preview không nhảy theo.
canvasEl.addEventListener('mousedown', (e) => {
  // Chặn autoscroll trình duyệt khi bấm chuột giữa trên canvas
  if (e.button === 1) e.preventDefault();
});

const beginCanvasPan = (e: PointerEvent): void => {
  board.beginPan(e);
  canvasEl.classList.add('panning');
  try {
    canvasEl.setPointerCapture(e.pointerId);
  } catch {
    /* pointer đã nhả trước khi capture — bỏ qua, move/up trên window vẫn bắt */
  }
};

const endCanvasPan = (): void => {
  if (!board.isPanning) return;
  board.endPan();
  canvasEl.classList.remove('panning');
};

window.addEventListener('pointerup', endCanvasPan);
window.addEventListener('pointercancel', endCanvasPan);

// GĐ12: tool cần biết nhả chuột (pen chốt nét tự do) — nghe trên WINDOW để
// rê ra ngoài canvas rồi nhả vẫn đúng; pos=null khi bị ngắt bất thường.
window.addEventListener('pointerup', (e) => {
  if (!board.isPanning && e.button === 0 && activeTool) {
    activeTool.onRelease(board.pointerWorldPosition(e));
  }
});
window.addEventListener('pointercancel', () => {
  if (!board.isPanning) activeTool?.onRelease(null);
});

canvasEl.addEventListener('pointerdown', (e) => {
  if (!activeTool) return;
  if (e.button === 1) {
    beginCanvasPan(e);
    return;
  }
  if (e.button !== 0) return;
  // GĐ11: tool Chọn bấm vào CHỮ → chọn phần tử (pick hình học không thấy text).
  if (activeToolId === 'pointer') {
    const textHit = picker.pickTextAt(e);
    if (textHit) {
      if (e.shiftKey) selection.toggle(textHit);
      else if (!selection.isSelected(textHit)) selection.set([textHit]);
      return; // không pan, không bỏ chọn khi bấm đúng chữ
    }
  }
  const pos = board.pointerWorldPosition(e);
  const target = picker.pick(pos);
  const hitEmpty =
    !target.point && !target.intersection && !target.object;
  if (activeToolId === 'pointer' && hitEmpty && !e.shiftKey) {
    // GĐ9: bấm vào NHÃN ĐIỂM — để JSXGraph tự kéo nhãn (ignoreLabels:false),
    // không mở pan và không deselect.
    if (picker.pickLabelAt(e)) return;
    // Vẫn gọi onPress để giữ hành vi cũ (bấm vùng trống = bỏ chọn),
    // rồi mở phiên pan — nhả ngay không kéo thì không có gì đổi.
    activeTool.onPress(target, { shift: false });
    beginCanvasPan(e);
    return;
  }
  activeTool.onPress(target, { shift: e.shiftKey });
});

// Perf GĐ5: coalesce pointermove theo rAF — chuột polling 125–1000Hz nhưng chỉ
// cần pick 1 lần/frame với vị trí MỚI NHẤT. pointerdown vẫn pick đồng bộ
// (không qua rAF) để lúc click không lệch 1 frame.
let pendingMoveEvent: PointerEvent | null = null;
let moveRafId = 0;

const handlePointerMove = (e: PointerEvent): void => {
  const pos = board.pointerWorldPosition(e);
  $id<HTMLDivElement>('coordDisplay').textContent = `X: ${formatCoord(pos.x)}, Y: ${formatCoord(
    pos.y,
  )}`;
  if (!activeTool) return;
  const target = picker.pick(pos);
  activeTool.onMove(target);
  if (activeToolId !== 'pointer') {
    const hasHint =
      target.point || target.intersection || target.object;
    if (!hasHint && activeToolId !== 'point') preview.hideSnapMarker();
  }
};

canvasEl.addEventListener('pointermove', (e) => {
  // GĐ7: đang pan — dịch khung nhìn rồi thoát, không pick/tool
  if (board.isPanning) {
    board.movePan(e);
    const pos = board.pointerWorldPosition(e);
    $id<HTMLDivElement>('coordDisplay').textContent = `X: ${formatCoord(pos.x)}, Y: ${formatCoord(
      pos.y,
    )}`;
    return;
  }
  pendingMoveEvent = e;
  if (moveRafId) return;
  moveRafId = requestAnimationFrame(() => {
    moveRafId = 0;
    const evt = pendingMoveEvent;
    pendingMoveEvent = null;
    if (evt) handlePointerMove(evt);
  });
});

canvasEl.addEventListener('dblclick', (e) => {
  // GĐ11: double-click vào CHỮ ở tool Chọn → sửa nội dung; còn lại về tool.
  if (activeToolId === 'pointer') {
    const hitText = picker.pickTextAt(e);
    if (hitText) {
      selection.set([hitText]);
      openTextEdit(hitText);
      return;
    }
  }
  activeTool?.onDoubleClick();
});

const toolbar = new ToolbarUI($id<HTMLDivElement>('toolGroup'), selectTool);

new ObjectListUI($id<HTMLDivElement>('objectListPanel'), factory, (el) => {
  if (activeToolId === 'pointer') selection.set([el]);
});

new PropertyPanelUI($id<HTMLDivElement>('propertyPanel'), factory, selection, openTextEdit);

// --- GĐ3: undo/redo (replay-rebuild) ---
const describeOp = (op?: HistoryOp): string => {
  if (!op) return '';
  switch (op.type) {
    case 'create': {
      const label = TYPE_LABELS_VI[op.record.elType];
      return op.record.name ? `${label} ${op.record.name}` : label;
    }
    case 'remove':
    case 'batch':
      return 'xóa đối tượng';
    case 'move': {
      const el = factory.getElementById(op.uid);
      return el?.name ? `di chuyển ${el.name}` : 'di chuyển';
    }
    case 'style':
      return 'đổi kiểu hiển thị';
    case 'rename':
      return `đổi tên ${op.from} → ${op.to}`;
    case 'content':
      return 'sửa nội dung chữ';
  }
};

const performUndo = (): void => {
  const op = history.lastOp;
  if (!op) return;
  activeTool?.cancel();
  selection.clear();
  history.undo();
  host.setStatus(`Hoàn tác: ${describeOp(op)}`);
};

const performRedo = (): void => {
  const op = history.nextOp;
  if (!op) return;
  activeTool?.cancel();
  selection.clear();
  history.redo();
  host.setStatus(`Làm lại: ${describeOp(op)}`);
};

const undoBtn = $id<HTMLButtonElement>('undoBtn');
const redoBtn = $id<HTMLButtonElement>('redoBtn');
undoBtn.addEventListener('click', performUndo);
redoBtn.addEventListener('click', performRedo);
const refreshHistoryUI = (): void => {
  undoBtn.disabled = !history.canUndo;
  redoBtn.disabled = !history.canRedo;
  undoBtn.title = history.canUndo
    ? `Hoàn tác: ${describeOp(history.lastOp)} (Ctrl+Z)`
    : 'Hoàn tác (Ctrl+Z)';
  redoBtn.title = history.canRedo
    ? `Làm lại: ${describeOp(history.nextOp)} (Ctrl+Y)`
    : 'Làm lại (Ctrl+Y)';
};
history.subscribe(refreshHistoryUI);
refreshHistoryUI();

installDragTracking(canvasEl, {
  board,
  factory,
  picker,
  isPointerActive: () => activeToolId === 'pointer',
});

// --- GĐ3: lưu/mở dự án .json ---
const openInput = $id<HTMLInputElement>('openProjectInput');

const loadFromText = (text: string, label: string): void => {
  try {
    const project = parseProjectFile(text);
    activeTool?.cancel();
    selection.clear();
    // GĐ9: đặt default cỡ chữ tổng thể TRƯỚC khi dựng lại record — record
    // thiếu style.fontSize vẫn ra đúng cỡ nhờ default nhân scale.
    factory.applyFontScaleDefault(project.fontScale ?? 1);
    factory.restoreRecords(project.records);
    // Load có thể diễn ra khi đang ở tool vẽ — đồng bộ lại fixed cho toàn bộ
    // phần tử + nhãn vừa dựng (setInteractivity quét cả label con).
    factory.setInteractivity(activeToolId === 'pointer');
    // Gieo history bằng create-op của hình vừa mở để undo hành động đầu tiên
    // quay về đúng TRẠNG THÁI ĐÃ MỞ thay vì board rỗng.
    history.replaceAll(
      project.records.map((record) => ({ type: 'create', record }) as HistoryOp),
    );
    host.setStatus(`Đã mở ${project.records.length} đối tượng từ ${label}`);
  } catch (err) {
    const msg =
      err instanceof ProjectLoadError ? err.message : `lỗi không xác định (${String(err)})`;
    host.setStatus(`Không mở được ${label}: ${msg}`);
  }
};

const saveProject = (): void => {
  const records = factory.getAllManaged().map((m) => m.record);
  if (records.length === 0) {
    host.setStatus('Chưa có gì để lưu');
    return;
  }
  const filename = projectFileName();
  const json = JSON.stringify(
    serializeProject(records, { fontScale: factory.globalFontScale }),
  );
  downloadTextFile(filename, json);
  host.setStatus(`Đã lưu ${records.length} đối tượng vào ${filename}`);
};

const openProjectDialog = (): void => {
  if (
    factory.getAllManaged().length > 0 &&
    !window.confirm('Mở tệp sẽ thay thế hình hiện tại. Tiếp tục?')
  ) {
    return;
  }
  openInput.value = '';
  openInput.click();
};

openInput.addEventListener('change', () => {
  const file = openInput.files?.[0];
  openInput.value = '';
  if (!file) return;
  file
    .text()
    .then((t) => loadFromText(t, file.name))
    .catch((e: unknown) =>
      host.setStatus(`Không đọc được ${file.name}: ${e instanceof Error ? e.message : String(e)}`),
    );
});

$id<HTMLButtonElement>('saveBtn').addEventListener('click', saveProject);
$id<HTMLButtonElement>('openBtn').addEventListener('click', openProjectDialog);

// --- GĐ3-B5: export ảnh ---
const exportSvgHandler = (): void => {
  try {
    downloadSvgImage();
    host.setStatus('Đã xuất SVG');
  } catch (e) {
    host.setStatus(`Lỗi xuất SVG: ${e instanceof Error ? e.message : String(e)}`);
  }
};

const exportPngHandler = (): void => {
  downloadPngImage()
    .then(() => host.setStatus('Đã xuất PNG (nền trắng, ×2)'))
    .catch((e: unknown) =>
      host.setStatus(`Lỗi xuất PNG: ${e instanceof Error ? e.message : String(e)}`),
    );
};

$id<HTMLButtonElement>('exportSvgBtn').addEventListener('click', exportSvgHandler);
$id<HTMLButtonElement>('exportPngBtn').addEventListener('click', exportPngHandler);

// --- GĐ4: panel mã TikZ ---
const pointResolver = (uid: string): { x: number; y: number } => {
  const el = factory.getElementById(uid) as unknown as
    | { X(): number; Y(): number }
    | undefined;
  if (!el || typeof el.X !== 'function' || typeof el.Y !== 'function') {
    throw new Error(`Không đọc được tọa độ của ${uid}`);
  }
  return { x: el.X(), y: el.Y() };
};

const tikzRecords = (): CreationRecord[] =>
  factory.getAllManaged().map((m) => m.record);

let tikzRefreshTimer = 0;
const scheduleTikzRefresh = (): void => {
  window.clearTimeout(tikzRefreshTimer);
  tikzRefreshTimer = window.setTimeout(() => tikzPanel.refresh(), 200);
};

const tikzPreviewService = new TikZPreviewService();

const tikzPanel = new TikZPanelUI($id<HTMLDivElement>('tikzPanel'), {
  generate: (options: ExportOptions) => exportTikZ(tikzRecords(), pointResolver, options),
  records: tikzRecords,
  resolver: pointResolver,
  setStatus: (msg) => host.setStatus(msg),
  compilePreview: async (source, container) => {
    await tikzPreviewService.render(source, container);
  },
});
factory.onCreated(scheduleTikzRefresh);
factory.onRemoved(scheduleTikzRefresh);
history.subscribe(scheduleTikzRefresh);

// --- GĐ3-B4: hành động chung cho shortcuts + context menu ---
const deleteSelectedObjects = (): void => {
  if (selection.isEmpty) return;
  selection.deleteSelected();
  host.setStatus('Đã xóa đối tượng được chọn');
};

const duplicateSelectedObjects = (): void => {
  if (selection.isEmpty) return;
  const created = selection.duplicateSelected();
  host.setStatus(
    created.length > 0
      ? `Đã nhân bản ${created.length} đối tượng`
      : 'Chỉ nhân bản được điểm hoặc văn bản tự do',
  );
};

const selectAllObjects = (): void => {
  selectTool('pointer');
  const els = factory
    .getAllManaged()
    .filter((m) => !factory.isGhost(m.element) && m.element.visProp.visible !== false)
    .map((m) => m.element);
  selection.set(els);
  host.setStatus(els.length > 0 ? `Đã chọn ${els.length} đối tượng` : 'Không có gì để chọn');
};

const focusRenameInput = (): void => {
  const input = document.querySelector<HTMLInputElement>('.property-panel .prop-input');
  input?.focus();
  input?.select();
};

const toggleVisibilityOfSelection = (): void => {
  const els = selection.elements;
  if (els.length === 0) return;
  const hide = els[0].getAttribute('visible') !== false;
  for (const el of els) factory.setStyle(el, { visible: !hide });
  host.setStatus(hide ? `Đã ẩn ${els.length} đối tượng` : `Đã hiện ${els.length} đối tượng`);
};

/** GĐ8: xóa mọi đối tượng managed — dùng chung cho "Xóa tất cả" và chèn mẫu hình. */
const removeEverything = (): void => {
  for (const m of [...factory.getAllManaged()]) factory.remove(m.element);
};

/** Nhóm elType có tọa độ điểm thật — dùng để tính bbox tâm khung khi chèn mẫu. */
const POINT_LIKE_EL_TYPES = ['point', 'glider', 'intersection', 'midpoint'];

const removeAllObjects = (): void => {
  const total = factory.getAllManaged().length;
  if (total === 0 || !window.confirm(`Xóa toàn bộ ${total} đối tượng?`)) return;
  history.beginBatch();
  try {
    removeEverything();
  } finally {
    history.endBatch();
  }
  host.setStatus(`Đã xóa tất cả (${total} đối tượng)`);
};

// --- GĐ8: mẫu hình có sẵn ---
const insertTemplate = (template: TemplateDescriptor): void => {
  if (
    factory.getAllManaged().length > 0 &&
    !window.confirm('Chèn mẫu sẽ thay thế hình hiện tại. Tiếp tục?')
  ) {
    return;
  }
  activeTool?.cancel();
  selection.clear();
  history.beginBatch();
  try {
    removeEverything();
    template.build(factory);
  } finally {
    history.endBatch();
  }
  if (template.zoom) {
    // Canh tâm khung theo bbox các ĐIỂM của hình vừa tạo rồi đặt zoom chính xác.
    // Lọc theo elType của record — KHÔNG dùng typeof element.X (segment/angle
    // cũng có method X trong bundle, gọi không đối số trả NaN làm nhiễm bbox).
    const pts = factory
      .getAllManaged()
      .filter((m) => POINT_LIKE_EL_TYPES.includes(m.record.elType))
      .map((m) => m.element as JXG.Point);
    const center =
      pts.length > 0
        ? {
            x: (Math.min(...pts.map((p) => p.X())) + Math.max(...pts.map((p) => p.X()))) / 2,
            y: (Math.min(...pts.map((p) => p.Y())) + Math.max(...pts.map((p) => p.Y()))) / 2,
          }
        : undefined;
    board.setZoom(template.zoom, center);
  } else {
    board.zoomFit();
  }
  host.setStatus(`Đã chèn mẫu "${template.label}"`);
};

// --- GĐ3-B4: context menu trên canvas ---
const contextMenu = new ContextMenuUI();

canvasEl.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const target = picker.pick(board.pointerWorldPosition(e));
  const hit = selectableOf(target);
  if (hit && !selection.isSelected(hit)) selection.set([hit]);
  if (!hit) selection.clear();
  const sel = selection.elements;

  if (sel.length === 0) {
    contextMenu.open(e.clientX, e.clientY, [
      {
        label: 'Chọn tất cả',
        icon: 'fa-object-group',
        shortcut: 'Ctrl+A',
        action: () => selectAllObjects(),
      },
      { label: 'Phóng vừa màn hình', icon: 'fa-expand', action: () => board.zoomFit() },
      {
        label: 'Xóa tất cả…',
        icon: 'fa-trash-can',
        danger: true,
        disabled: factory.getAllManaged().length === 0,
        action: removeAllObjects,
      },
    ]);
    return;
  }

  const hidden = sel[0].getAttribute('visible') === false;
  const items: MenuItem[] = [
    { label: 'Đổi tên…', icon: 'fa-pen', disabled: sel.length !== 1, action: focusRenameInput },
    {
      label: 'Nhân bản',
      icon: 'fa-clone',
      shortcut: 'Ctrl+D',
      action: duplicateSelectedObjects,
    },
    {
      label: hidden ? 'Hiện' : 'Ẩn',
      icon: hidden ? 'fa-eye' : 'fa-eye-slash',
      action: toggleVisibilityOfSelection,
    },
    { label: 'Xóa', icon: 'fa-trash-can', shortcut: 'Del', danger: true, action: deleteSelectedObjects },
  ];
  contextMenu.open(e.clientX, e.clientY, items);
});

// GĐ8: dropdown mẫu hình — TÁI DỤNG instance contextMenu duy nhất (tránh 2 menu
// .context-menu song song gây ambiguity cho e2e strict-mode).
$id<HTMLButtonElement>('templatesBtn').addEventListener('click', () => {
  const btn = $id<HTMLButtonElement>('templatesBtn');
  const rect = btn.getBoundingClientRect();
  contextMenu.open(
    rect.left,
    rect.bottom + 4,
    TEMPLATES.map((t) => ({
      label: t.label,
      icon: 'fa-shapes',
      action: () => insertTemplate(t),
    })),
  );
});

installKeyboardShortcuts({
  getActiveTool: () => activeTool,
  selectTool,
  deleteSelection: deleteSelectedObjects,
  duplicateSelection: duplicateSelectedObjects,
  cancelActiveTool: () => {
    activeTool?.cancel();
    selection.clear();
  },
  undo: performUndo,
  redo: performRedo,
  save: () => saveProject(),
  open: () => openProjectDialog(),
  selectAll: () => selectAllObjects(),
});

// --- GĐ5-B2: sidebar overlay ở màn hình nhỏ (≤768px) ---
const closeMobilePanels = (): void => {
  document.body.classList.remove('panel-left-open', 'panel-right-open');
};
$id<HTMLButtonElement>('toggleLeftPanel').addEventListener('click', () =>
  document.body.classList.toggle('panel-left-open'),
);
$id<HTMLButtonElement>('toggleRightPanel').addEventListener('click', () =>
  document.body.classList.toggle('panel-right-open'),
);
canvasEl.addEventListener('pointerdown', closeMobilePanels);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeMobilePanels();
});

gridBtnHandler();
axesBtnHandler();
snapBtnHandler();
zoomHandlers();
fontScaleHandlers();

// GĐ9: cụm A−/[100%]/A+ ở header — dịch bước trong FONT_SCALE_PRESETS và nhân
// lên mọi chữ hiện có trên canvas (setGlobalFontScale), không vào undo history.
function fontScaleHandlers(): void {
  const minus = $id<HTMLButtonElement>('fontScaleMinus');
  const plus = $id<HTMLButtonElement>('fontScalePlus');
  const display = $id<HTMLSpanElement>('fontScaleValue');
  const updateDisplay = (): void => {
    display.textContent = `${Math.round(factory.globalFontScale * 100)}%`;
  };
  const step = (dir: -1 | 1): void => {
    const cur = factory.globalFontScale;
    let idx = 0;
    let bestDist = Infinity;
    FONT_SCALE_PRESETS.forEach((preset, i) => {
      const d = Math.abs(preset - cur);
      if (d < bestDist) {
        bestDist = d;
        idx = i;
      }
    });
    const next = FONT_SCALE_PRESETS[
      Math.min(FONT_SCALE_PRESETS.length - 1, Math.max(0, idx + dir))
    ];
    if (next === cur) return;
    factory.setGlobalFontScale(next);
    updateDisplay();
    host.setStatus(`Cỡ chữ tổng thể: ${Math.round(next * 100)}%`);
  };
  minus.addEventListener('click', () => step(-1));
  plus.addEventListener('click', () => step(1));
  updateDisplay();
}

function gridBtnHandler(): void {
  const btn = $id<HTMLButtonElement>('gridBtn');
  btn.addEventListener('click', () => btn.classList.toggle('active', board.toggleGrid()));
}

function axesBtnHandler(): void {
  const btn = $id<HTMLButtonElement>('axesBtn');
  btn.addEventListener('click', () => btn.classList.toggle('active', board.toggleAxes()));
}

function snapBtnHandler(): void {
  const btn = $id<HTMLButtonElement>('snapBtn');
  const state = $id<HTMLSpanElement>('snapState');
  btn.addEventListener('click', () => {
    const enabled = board.toggleSnap();
    btn.classList.toggle('active', enabled);
    state.textContent = `Snap: ${enabled ? 'bật' : 'tắt'}`;
  });
}

function zoomHandlers(): void {
  const zoomLevel = $id<HTMLSpanElement>('zoomLevel');
  const updateZoomDisplay = (): void => {
    zoomLevel.textContent = `${Math.round(board.getZoomFactor() * 100)}%`;
  };
  $id<HTMLButtonElement>('zoomIn').addEventListener('click', () => {
    board.zoomIn();
    updateZoomDisplay();
  });
  $id<HTMLButtonElement>('zoomOut').addEventListener('click', () => {
    board.zoomOut();
    updateZoomDisplay();
  });
  $id<HTMLButtonElement>('zoomFit').addEventListener('click', () => {
    board.zoomFit();
    updateZoomDisplay();
  });
  // GĐ6: mọi đường zoom (scroll tại con trỏ, nút ±, Fit) đều phát onZoomChanged.
  board.onZoomChanged(() => updateZoomDisplay());
  updateZoomDisplay();
}

window.__geoDraw = {
  factory,
  history,
  selection,
  projectToJson: (): string =>
    JSON.stringify(
      serializeProject(factory.getAllManaged().map((m) => m.record), {
        fontScale: factory.globalFontScale,
      }),
    ),
  loadFromText,
  /** GĐ9: hệ số cỡ chữ tổng thể hiện tại (1 = 100%) — debug/e2e */
  fontScale: (): number => factory.globalFontScale,
  exportTikZ: (options?: Partial<ExportOptions>): string =>
    exportTikZ(tikzRecords(), pointResolver, options),
  pickAt: (x: number, y: number): { target: string; ms: number } => {
    const t0 = performance.now();
    const target = picker.pick({ x, y });
    return { target: describePickTarget(target), ms: performance.now() - t0 };
  },
  screenToWorld: (sx: number, sy: number): { x: number; y: number } => {
    const rect = canvasEl.getBoundingClientRect();
    return board.pointerWorldPosition({
      clientX: rect.left + sx,
      clientY: rect.top + sy,
    } as MouseEvent);
  },
  boardZoom: (): number => board.getZoomFactor(),
  viewSpan: (): number => {
    const bb = board.jxgBoard.getBoundingBox();
    return bb[2] - bb[0];
  },
  insertTemplateById: (id: string): void => {
    const template = TEMPLATES.find((t) => t.id === id);
    if (!template) {
      host.setStatus(`Không có mẫu hình id=${id}`);
      return;
    }
    insertTemplate(template);
  },
  templates: (): { id: string; label: string }[] =>
    TEMPLATES.map(({ id, label }) => ({ id, label })),
  board,
};

selectTool('pointer');
