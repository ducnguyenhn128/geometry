import JXG from 'jsxgraph';

export interface GeoBoardOptions {
  /** [xMin, yMax, xMax, yMin] theo hệ toạ độ toán */
  boundingBox?: [number, number, number, number];
}

const DEFAULT_BOUNDING_BOX: [number, number, number, number] = [-10, 10, 14, -8];
const GRID_STEP_WORLD = 1;

/** Cast các phần tử trục mặc định sang element thật (d.ts của JSXGraph khai thiếu). */
type DefaultAxes = { x: JXG.Line; y: JXG.Line };

/**
 * Wrapper quanh JXG.Board: khởi tạo grid/axes/pan/zoom, quản lý snap,
 * cung cấp tọa độ con trỏ cho status bar.
 */
export class GeoBoard {
  readonly jxgBoard: JXG.Board;

  private snapEnabled = false;

  constructor(containerId: string, options: GeoBoardOptions = {}) {
    this.jxgBoard = JXG.JSXGraph.initBoard(containerId, {
      boundingbox: options.boundingBox ?? DEFAULT_BOUNDING_BOX,
      keepaspectratio: true,
      axis: true,
      grid: true,
      showCopyright: false,
      showNavigation: false,
      pan: { enabled: true },
      zoom: { wheel: true, pinchHorizontal: true, pinchVertical: true },
      registerEvents: true,
      // Text/label render trong SVG (<text>) chứ không phải overlay HTML —
      // để export PNG/SVG giữ nguyên chữ (what you see is what you export).
      // d.ts của JSXGraph khai thiếu 2 key này → cast (quy ước cast cô lập ở đây).
      label: { display: 'internal' },
      text: { display: 'internal' },
    } as never);
    this.applyGridTheme();
  }

  private applyGridTheme(): void {
    for (const g of this.getGridElements()) {
      g.setAttribute({ strokeColor: '#dbe3ee', strokeOpacity: 0.8 });
    }
  }

  /** Grid gồm 2 curve (major + minor) cùng elType 'grid'. */
  private getGridElements(): JXG.Curve[] {
    return this.jxgBoard.objectsList.filter(
      (o): o is JXG.Curve => (o as { elType?: string }).elType === 'grid',
    );
  }

  get isSnapEnabled(): boolean {
    return this.snapEnabled;
  }

  toggleGrid(): boolean {
    return this.setGridVisible(!this.gridVisible());
  }

  setGridVisible(visible: boolean): boolean {
    for (const g of this.getGridElements()) g.setAttribute({ visible });
    return visible;
  }

  gridVisible(): boolean {
    const grids = this.getGridElements();
    return grids.length === 0 || grids[0].visProp.visible === true;
  }

  toggleAxes(): boolean {
    return this.setAxesVisible(!this.axesVisible());
  }

  setAxesVisible(visible: boolean): boolean {
    const axes = this.jxgBoard.defaultAxes as unknown as DefaultAxes;
    axes.x.setAttribute({ visible });
    axes.y.setAttribute({ visible });
    return visible;
  }

  axesVisible(): boolean {
    const axes = this.jxgBoard.defaultAxes as unknown as DefaultAxes;
    return axes.x.visProp.visible === true;
  }

  toggleSnap(): boolean {
    this.snapEnabled = !this.snapEnabled;
    // Board-level attr làm mặc định cho phần tử tạo mới
    (this.jxgBoard.attr as { snapToGrid?: boolean }).snapToGrid = this.snapEnabled;
    this.jxgBoard.fullUpdate();
    return this.snapEnabled;
  }

  zoomIn(): void {
    this.jxgBoard.zoomIn();
  }

  zoomOut(): void {
    this.jxgBoard.zoomOut();
  }

  zoomReset(): void {
    this.jxgBoard.zoom100();
  }

  zoomFit(): void {
    this.jxgBoard.zoomAllPoints();
  }

  /** Zoom hiện tại so với mức gốc (1 = 100%). */
  getZoomFactor(): number {
    return this.jxgBoard.zoomX;
  }

  /** Đổi dung sai pixel sang khoảng cách thế giới theo zoom hiện tại. */
  worldTolerance(px: number): number {
    const bb = this.jxgBoard.getBoundingBox();
    const widthPx =
      (this.jxgBoard.containerObj as HTMLElement | undefined)?.clientWidth || 800;
    return ((bb[2] - bb[0]) / widthPx) * px;
  }

  /** Tọa độ thực (hệ toán) của sự kiện con trỏ, đã qua snap nếu bật. */
  pointerWorldPosition(evt: PointerEvent | MouseEvent): { x: number; y: number } {
    const [sx, sy] = this.jxgBoard.getUsrCoordsOfMouse(evt);
    const [x, y] = this.snapEnabled
      ? [
          Math.round(sx / GRID_STEP_WORLD) * GRID_STEP_WORLD,
          Math.round(sy / GRID_STEP_WORLD) * GRID_STEP_WORLD,
        ]
      : [sx, sy];
    return { x, y };
  }

  onPointerMove(handler: (pos: { x: number; y: number }) => void): void {
    this.jxgBoard.on('move', (evt: PointerEvent) => {
      handler(this.pointerWorldPosition(evt));
    });
  }

  destroy(): void {
    JXG.JSXGraph.freeBoard(this.jxgBoard);
  }
}
