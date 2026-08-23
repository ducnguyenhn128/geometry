import './styles/jsxgraph.css';
import './styles/app.css';
import { GeoBoard } from './engine/board';
import { ConstructionLog } from './engine/construction-log';
import { GeometryFactory } from './engine/factory';
import { NameRegistry } from './engine/naming';
import { SmartPicker } from './tools/picker';
import { PreviewPool } from './tools/preview';
import type { BaseTool, ToolHost } from './tools/base-tool';
import { TOOL_DESCRIPTORS } from './tools/registry';
import { SelectionManager } from './tools/pointer-tool';
import { installKeyboardShortcuts } from './ui/shortcuts';
import { ObjectListUI } from './ui/object-list';
import { PropertyPanelUI } from './ui/property-panel';
import { ToolbarUI } from './ui/toolbar';

const $id = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Thiếu phần tử #${id}`);
  return el as T;
};

declare global {
  interface Window {
    __geoDraw?: { factory: GeometryFactory };
  }
}

const formatCoord = (n: number): string =>
  Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');

const board = new GeoBoard('jxgbox');
const log = new ConstructionLog();
const names = new NameRegistry();
const factory = new GeometryFactory(board, log, names);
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

window.__geoDraw = { factory };

selectTool('pointer');
