import './styles/jsxgraph.css'; // copy từ node_modules/jsxgraph/distrib (package không export css)
import './styles/app.css';
import { GeoBoard } from './engine/board';

const $id = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Thiếu phần tử #${id}`);
  return el as T;
};

const formatCoord = (n: number): string =>
  Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');

const board = new GeoBoard('jxgbox');
const gridBtn = $id<HTMLButtonElement>('gridBtn');
const axesBtn = $id<HTMLButtonElement>('axesBtn');
const snapBtn = $id<HTMLButtonElement>('snapBtn');
const snapState = $id<HTMLSpanElement>('snapState');
const zoomLevel = $id<HTMLSpanElement>('zoomLevel');

gridBtn.addEventListener('click', () => {
  gridBtn.classList.toggle('active', board.toggleGrid());
});

axesBtn.addEventListener('click', () => {
  axesBtn.classList.toggle('active', board.toggleAxes());
});

snapBtn.addEventListener('click', () => {
  const enabled = board.toggleSnap();
  snapBtn.classList.toggle('active', enabled);
  snapState.textContent = `Snap: ${enabled ? 'bật' : 'tắt'}`;
});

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

board.onPointerMove((pos) => {
  $id<HTMLDivElement>('coordDisplay').textContent = `X: ${formatCoord(pos.x)}, Y: ${formatCoord(
    pos.y,
  )}`;
});

// Zoom bằng wheel do JSXGraph tự xử lý → bắt sự kiện để refresh hiển thị
document.getElementById('jxgbox')?.addEventListener(
  'wheel',
  () => requestAnimationFrame(updateZoomDisplay),
  { passive: true },
);

updateZoomDisplay();
