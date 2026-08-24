import JXG from 'jsxgraph';

export interface GeoBoardOptions {
  /** [xMin, yMax, xMax, yMin] theo hệ toạ độ toán */
  boundingBox?: [number, number, number, number];
}

const DEFAULT_BOUNDING_BOX: [number, number, number, number] = [-10, 10, 14, -8];
const GRID_STEP_WORLD = 1;

/** Nhạy scroll: exp(-deltaY_px·s) → 1 notch chuột (~100px) ≈ ×1.2. */
const ZOOM_WHEEL_SENSITIVITY = 0.002;
/** Chặn bước zoom/lần event để trackpad inertia không bị giật cục. */
const ZOOM_STEP_MIN = 0.85;
const ZOOM_STEP_MAX = 1.35;
/** Trần zoom so với mức gốc — khớp mặc định JSXGraph. */
const ZOOM_LIMIT_MAX = 1e4;
const ZOOM_LIMIT_MIN = 1e-4;

/** Cast các phần tử trục mặc định sang element thật (d.ts của JSXGraph khai thiếu). */
type DefaultAxes = { x: JXG.Line; y: JXG.Line };

/**
 * Wrapper quanh JXG.Board: khởi tạo grid/axes/pan/zoom, quản lý snap,
 * cung cấp tọa độ con trỏ cho status bar.
 */
export class GeoBoard {
  readonly jxgBoard: JXG.Board;

  private snapEnabled = false;
  private onZoomChangedCb?: (factor: number) => void;
  private readonly containerEl: HTMLElement;
  private readonly handleWheel: (evt: WheelEvent) => void;
  /** Phiên pan đang kéo (px màn hình lần trước) — undefined = không pan. */
  private panSession?: { lastClientX: number; lastClientY: number };

  constructor(containerId: string, options: GeoBoardOptions = {}) {
    this.containerEl =
      (document.getElementById(containerId) as HTMLElement | null) ?? document.body;
    this.handleWheel = this.createWheelHandler();
    this.jxgBoard = JXG.JSXGraph.initBoard(containerId, {
      boundingbox: options.boundingBox ?? DEFAULT_BOUNDING_BOX,
      keepaspectratio: true,
      axis: true,
      grid: true,
      showCopyright: false,
      showNavigation: false,
      pan: { enabled: true },
      // Tự quản wheel-zoom (bindWheelZoom bên dưới): built-in của JSXGraph chỉ
      // nghe event legacy mousewheel/DOMMouseScroll và mặc định cần Shift
      // (zoom.needShift:true) → scroll thường không zoom.
      zoom: { enabled: true, wheel: false, pinchHorizontal: true, pinchVertical: true },
      registerEvents: true,
      // Text/label render trong SVG (<text>) chứ không phải overlay HTML —
      // để export PNG/SVG giữ nguyên chữ (what you see is what you export).
      // d.ts của JSXGraph khai thiếu 2 key này → cast (quy ước cast cô lập ở đây).
      label: { display: 'internal' },
      text: { display: 'internal' },
      // GĐ9: cho kéo NHÃN ĐIỂM độc lập với điểm cha (mặc định true = bấm vào
      // nhãn luôn kéo điểm). Vị trí sau kéo nằm ở relativeCoords của nhãn —
      // chỉ tạm trong session, undo/load trả về offset mặc định.
      ignoreLabels: false,
    } as never);
    this.applyGridTheme();
    this.bindWheelZoom();
  }

  /**
   * Zoom bằng lăn chuột TẠI CON TRỎ (kiểu GeoGebra): listener chuẩn `wheel`
   * với passive:false để chặn trang cuộn theo; Ctrl+scroll (pinch trackpad)
   * cũng zoom. JSXGraph zoomIn/zoomOut đọc attr.zoom.factorx/factory lúc gọi →
   * đặt tạm giá trị mong muốn rồi trả về mức gốc cho nút +/-.
   */
  private createWheelHandler(): (evt: WheelEvent) => void {
    return (evt: WheelEvent): void => {
      evt.preventDefault();
      // Chuẩn hóa deltaY về pixel: deltaMode 1 = dòng (Firefox), 2 = trang.
      const dy =
        evt.deltaMode === 1 ? evt.deltaY * 33 : evt.deltaMode === 2 ? evt.deltaY * 400 : evt.deltaY;
      if (dy === 0) return;
      const raw = Math.exp(-dy * ZOOM_WHEEL_SENSITIVITY);
      const factor = Math.min(ZOOM_STEP_MAX, Math.max(ZOOM_STEP_MIN, raw));
      this.zoomAtCursor(factor, evt);
    };
  }

  private bindWheelZoom(): void {
    this.containerEl.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  /**
   * Zoom TẠI ĐIỂM CON TRỎ với hệ số `factor`, giữ nguyên tỉ lệ khung.
   *
   * Không dùng board.zoomIn(x,y): setBoundingBox(..., keepaspectratio:true)
   * pad khung về TÂM khi tỉ lệ bb ≠ tỉ lệ pixel → điểm neo trôi; gọi thiếu
   * mode thì mặc định "reset" (zoomX=1). Cách đúng: lấy KHUNG NHÌN HIỂN THỊ
   * thực (từ tọa độ 4 góc màn hình — luôn đúng tỉ lệ pixel), scale đều quanh
   * con trỏ rồi setBoundingBox(bb, true, 'update').
   */
  private zoomAtCursor(factor: number, evt: WheelEvent): void {
    const cur = this.getZoomFactor();
    if (cur * factor > ZOOM_LIMIT_MAX || cur * factor < ZOOM_LIMIT_MIN) return;

    const rect = this.containerEl.getBoundingClientRect();
    // Layout có thể đã đổi sau init (font/header load) — cache góc canvas của
    // JSXGraph phải cập nhật TRƯỚC khi đọc tọa độ, tránh neo lệch 1 lần đầu.
    (
      this.jxgBoard as unknown as { updateCoords?: () => unknown }
    ).updateCoords?.();
    const asMouseEvt = (clientX: number, clientY: number): MouseEvent =>
      ({ clientX, clientY } as MouseEvent);
    // Góc khung nhìn HIỂN THỊ theo tọa độ thế giới
    const [visXMin, visYMax] = this.jxgBoard.getUsrCoordsOfMouse(
      asMouseEvt(rect.left, rect.top),
    );
    const [visXMax, visYMin] = this.jxgBoard.getUsrCoordsOfMouse(
      asMouseEvt(rect.right, rect.bottom),
    );
    const visW = visXMax - visXMin;
    const visH = visYMax - visYMin;
    // Tỉ lệ vị trí con trỏ trong khung nhìn: fx từ trái, fy TỪ ĐỈNH
    // (y thế giới hướng lên nên đỉnh khung = ymax)
    const fx = (evt.clientX - rect.left) / rect.width;
    const fy = (evt.clientY - rect.top) / rect.height;

    const newW = visW / factor;
    const newH = visH / factor;
    const [ux, uy] = this.jxgBoard.getUsrCoordsOfMouse(evt);
    const xmin = ux - newW * fx;
    const xmax = xmin + newW;
    const ymax = uy + newH * fy;
    const ymin = ymax - newH;
    this.jxgBoard.setBoundingBox([xmin, ymax, xmax, ymin], true, 'update');
    this.onZoomChangedCb?.(this.getZoomFactor());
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
    this.onZoomChangedCb?.(this.getZoomFactor());
  }

  zoomOut(): void {
    this.jxgBoard.zoomOut();
    this.onZoomChangedCb?.(this.getZoomFactor());
  }

  zoomReset(): void {
    this.jxgBoard.zoom100();
    this.onZoomChangedCb?.(this.getZoomFactor());
  }

  zoomFit(): void {
    this.jxgBoard.zoomAllPoints();
    this.onZoomChangedCb?.(this.getZoomFactor());
  }

  /**
   * GĐ8: đặt mức zoom CHÍNH XÁC (2 = 200%) quanh tâm chỉ định (mặc định: tâm
   * khung nhìn hiện tại). Cùng cơ chế zoomAtCursor: bb hiện tại đã đúng tỉ lệ
   * pixel (keepaspectratio + mode 'update'), scale đều quanh tâm rồi
   * setBoundingBox(..., 'update') → zoomX nhân đúng k, không drift, không pad.
   */
  setZoom(targetFactor: number, center?: { x: number; y: number }): void {
    const cur = this.getZoomFactor();
    const k = targetFactor / cur;
    if (!Number.isFinite(k) || k <= 0) return;
    const bb = this.jxgBoard.getBoundingBox(); // [xmin, ymax, xmax, ymin]
    const cx = center?.x ?? (bb[0] + bb[2]) / 2;
    const cy = center?.y ?? (bb[1] + bb[3]) / 2;
    const w = (bb[2] - bb[0]) / k;
    const h = (bb[1] - bb[3]) / k;
    this.jxgBoard.setBoundingBox([cx - w / 2, cy + h / 2, cx + w / 2, cy - h / 2], true, 'update');
    this.onZoomChangedCb?.(this.getZoomFactor());
  }

  /** Đăng ký callback chạy sau mỗi lần zoom (scroll/nút/Fit) — cập nhật % UI. */
  onZoomChanged(cb: (factor: number) => void): void {
    this.onZoomChangedCb = cb;
  }

  /**
   * GĐ7: pan bằng kéo chuột — bắt phiên tại vị trí con trỏ.
   * Cùng cơ chế với zoomAtCursor: dựng bb từ trạng thái board rồi
   * setBoundingBox(bb, true, 'update') → không drift, % zoom giữ nguyên
   * (dịch thuần, width/height không đổi nên hệ số update = 1).
   */
  beginPan(evt: { clientX: number; clientY: number }): void {
    this.panSession = { lastClientX: evt.clientX, lastClientY: evt.clientY };
  }

  /** Dịch khung nhìn theo delta con trỏ từ lần move trước. */
  movePan(evt: { clientX: number; clientY: number }): void {
    const session = this.panSession;
    if (!session) return;
    const dxPx = evt.clientX - session.lastClientX;
    const dyPx = evt.clientY - session.lastClientY;
    if (dxPx === 0 && dyPx === 0) return;
    session.lastClientX = evt.clientX;
    session.lastClientY = evt.clientY;

    const rect = this.containerEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    // keepaspectratio:true ⇒ tỉ lệ world/px như nhau hai trục; tính riêng từng
    // trục vẫn an toàn nếu aspect bị pad.
    const bb = this.jxgBoard.getBoundingBox(); // [xmin, ymax, xmax, ymin]
    const sx = (bb[2] - bb[0]) / rect.width;
    const sy = (bb[1] - bb[3]) / rect.height;
    const dxWorld = -dxPx * sx; // kéo phải → nội dung trôi phải ⇒ bb dịch trái
    const dyWorld = dyPx * sy; // kéo xuống ⇒ ymax/ymin tăng (y thế giới hướng lên)
    this.jxgBoard.setBoundingBox(
      [bb[0] + dxWorld, bb[1] + dyWorld, bb[2] + dxWorld, bb[3] + dyWorld],
      true,
      'update',
    );
  }

  get isPanning(): boolean {
    return this.panSession !== undefined;
  }

  endPan(): void {
    this.panSession = undefined;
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
    this.containerEl.removeEventListener('wheel', this.handleWheel);
    JXG.JSXGraph.freeBoard(this.jxgBoard);
  }
}
