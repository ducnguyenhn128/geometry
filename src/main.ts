import './styles/jsxgraph.css';
import './styles/app.css';
import { GeoBoard } from './engine/board';
import { GeometryFactory } from './engine/factory';
import { HistoryManager } from './engine/history';
import { NameRegistry } from './engine/naming';
import { SmartPicker } from './tools/picker';
import { PreviewPool } from './tools/preview';
import type { BaseTool, ToolHost } from './tools/base-tool';
import { TOOL_DESCRIPTORS } from './tools/registry';
import { SelectionManager } from './tools/pointer-tool';
import { installDragTracking } from './tools/drag-tracking';
import { installKeyboardShortcuts } from './ui/shortcuts';
import { ObjectListUI } from './ui/object-list';
import { PropertyPanelUI } from './ui/property-panel';
import { ToolbarUI } from './ui/toolbar';
import { TYPE_LABELS_VI } from './engine/types';
import type { HistoryOp } from './engine/types';
import {
  ProjectLoadError,
  downloadTextFile,
  parseProjectFile,
  projectFileName,
  serializeProject,
} from './io/project-io';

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
      projectToJson(): string;
      loadFromText(text: string, label: string): void;
    };
  }
}

const formatCoord = (n: number): string =>
  Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');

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

canvasEl.addEventListener('pointerdown', (e) => {
  if (!activeTool || e.button !== 0) return;
  const pos = board.pointerWorldPosition(e);
  const target = picker.pick(pos);
  activeTool.onPress(target, { shift: e.shiftKey });
});

canvasEl.addEventListener('pointermove', (e) => {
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
});

canvasEl.addEventListener('dblclick', () => {
  activeTool?.onDoubleClick();
});

const toolbar = new ToolbarUI($id<HTMLDivElement>('toolGroup'), selectTool);

new ObjectListUI($id<HTMLDivElement>('objectListPanel'), factory, (el) => {
  if (activeToolId === 'pointer') selection.set([el]);
});

new PropertyPanelUI($id<HTMLDivElement>('propertyPanel'), factory, selection);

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
    factory.restoreRecords(project.records);
    history.replaceAll([]);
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
  downloadTextFile(filename, JSON.stringify(serializeProject(records)));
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

installKeyboardShortcuts({
  getActiveTool: () => activeTool,
  selectTool,
  deleteSelection: () => {
    if (!selection.isEmpty) {
      selection.deleteSelected();
      host.setStatus('Đã xóa đối tượng được chọn');
    }
  },
  duplicateSelection: () => {
    if (selection.isEmpty) return;
    const created = selection.duplicateSelected();
    host.setStatus(
      created.length > 0
        ? `Đã nhân bản ${created.length} đối tượng`
        : 'Chỉ nhân bản được điểm hoặc văn bản tự do',
    );
  },
  cancelActiveTool: () => {
    activeTool?.cancel();
    selection.clear();
  },
  undo: performUndo,
  redo: performRedo,
  save: () => saveProject(),
  open: () => openProjectDialog(),
});

gridBtnHandler();
axesBtnHandler();
snapBtnHandler();
zoomHandlers();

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
  document.getElementById('jxgbox')?.addEventListener(
    'wheel',
    () => requestAnimationFrame(updateZoomDisplay),
    { passive: true },
  );
  updateZoomDisplay();
}

window.__geoDraw = {
  factory,
  history,
  projectToJson: (): string =>
    JSON.stringify(serializeProject(factory.getAllManaged().map((m) => m.record))),
  loadFromText,
};

selectTool('pointer');
