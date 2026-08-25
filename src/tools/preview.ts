import type JXG from 'jsxgraph';
import { circumcircleOf } from '../geometry/math';
import type { Vec2 } from '../geometry/math';
import type { GeometryFactory } from '../engine/factory';

const PREVIEW_STYLE = {
  strokeColor: '#60a5fa',
  strokeWidth: 1.5,
  dash: 2,
  highlight: false,
  fixed: true,
  layer: 8,
} as const;

/**
 * Quản lý các phần tử preview (nháp) khi đang thao tác với tool:
 * tái sử dụng ghost point + element để tránh tạo/xóa liên tục.
 */
export class PreviewPool {
  private ghosts: JXG.Point[] = [];
  private shapes = new Map<string, JXG.GeometryElement>();
  private marker?: JXG.Point;

  constructor(private readonly factory: GeometryFactory) {}

  showSnapMarker(pos: Vec2, isIntersection = false): void {
    if (!this.marker) {
      this.marker = this.factory.jxgBoard.create('point', [pos.x, pos.y], {
        name: '',
        visible: false,
        fixed: true,
        highlight: false,
        layer: 9,
        size: 2,
        strokeColor: '#f59e0b',
        fillColor: '#f59e0b',
      });
    }
    const m = this.marker;
    m.setAttribute({
      visible: true,
      fillColor: isIntersection ? '#f97316' : '#f59e0b',
      strokeColor: isIntersection ? '#f97316' : '#f59e0b',
    });
    this.factory.moveGhost(m, pos.x, pos.y);
  }

  hideSnapMarker(): void {
    if (this.marker) this.marker.setAttribute({ visible: false });
  }

  showSegment(a: Vec2, b: Vec2): void {
    const [ga, gb] = this.ensureGhosts(2);
    this.ensureShape('segment', () =>
      this.factory.jxgBoard.create('segment', [ga, gb], PREVIEW_STYLE),
    );
    this.moveGhosts([a, b]);
  }

  showLine(a: Vec2, b: Vec2): void {
    const [ga, gb] = this.ensureGhosts(2);
    this.ensureShape('line', () =>
      this.factory.jxgBoard.create('line', [ga, gb], PREVIEW_STYLE),
    );
    this.moveGhosts([a, b]);
  }

  showCircle(center: Vec2, boundary: Vec2): void {
    const [gc, gp] = this.ensureGhosts(2);
    this.ensureShape('circle', () =>
      this.factory.jxgBoard.create('circle', [gc, gp], PREVIEW_STYLE),
    );
    this.moveGhosts([center, boundary]);
  }

  showArc3(start: Vec2, through: Vec2, end: Vec2): void {
    const cc = circumcircleOf(start, through, end);
    if (!cc) return;
    this.showCircle(cc.c, through);
  }

  showAngle(armStart: Vec2, vertex: Vec2, armEnd: Vec2): void {
    const [g0, g1, g2] = this.ensureGhosts(3);
    try {
      this.ensureShape('angle', () =>
        this.factory.jxgBoard.create(
          'angle',
          [g0, g1, g2],
          {
            ...PREVIEW_STYLE,
            radius: 'auto',
            fillColor: '#60a5fa',
            fillOpacity: 0.15,
          },
        ),
      );
      this.moveGhosts([armStart, vertex, armEnd]);
    } catch {
      this.moveGhosts([armStart, vertex, armEnd]);
    }
  }

  showPolygon(points: Vec2[], cursor?: Vec2): void {
    if (points.length === 0 && !cursor) return;
    const all = cursor ? [...points, cursor] : points;
    if (all.length < 2) return;
    const ghostsNeeded = Math.max(all.length, 3);
    const ghosts = this.ensureGhosts(ghostsNeeded);
    this.removeShape('polygon');
    if (all.length === 2) {
      this.ensureShape('polygon', () =>
        this.factory.jxgBoard.create('segment', [ghosts[0], ghosts[1]], PREVIEW_STYLE),
      );
    } else {
      this.ensureShape('polygon', () =>
        this.factory.jxgBoard.create(
          'polygon',
          all.map((_, i) => ghosts[i]),
          {
            ...PREVIEW_STYLE,
            fillColor: '#93c5fd',
            fillOpacity: 0.12,
            borders: { ...PREVIEW_STYLE },
          },
        ),
      );
    }
    this.moveGhosts(all);
  }

  /**
   * GĐ12: nét vẽ tự do đang kéo — dựng lại curve ghost mỗi lần gọi (cùng
   * pattern showPolygon); nét <2 điểm thì không vẽ gì.
   */
  showFreehand(pts: readonly Vec2[]): void {
    if (pts.length < 2) return;
    this.removeShape('freehand');
    this.ensureShape('freehand', () =>
      this.factory.jxgBoard.create(
        'curve',
        [pts.map((p) => p.x), pts.map((p) => p.y)],
        PREVIEW_STYLE,
      ),
    );
  }

  clear(): void {
    for (const el of this.shapes.values()) {
      this.factory.jxgBoard.removeObject(el);
    }
    this.shapes.clear();
    this.hideSnapMarker();
    for (const g of this.ghosts) {
      g.setAttribute({ visible: false });
    }
  }

  private ensureShape(key: string, create: () => JXG.GeometryElement): JXG.GeometryElement {
    let el = this.shapes.get(key);
    if (!el || !el.board) {
      if (el) this.factory.jxgBoard.removeObject(el);
      el = create();
      this.shapes.set(key, el);
    }
    return el;
  }

  private removeShape(key: string): void {
    const el = this.shapes.get(key);
    if (el) {
      this.factory.jxgBoard.removeObject(el);
      this.shapes.delete(key);
    }
  }

  private ensureGhosts(n: number): JXG.Point[] {
    while (this.ghosts.length < n) {
      const g = this.factory.createGhostPoint(9999, 9999);
      this.ghosts.push(g);
    }
    return this.ghosts.slice(0, n);
  }

  private moveGhosts(positions: Vec2[]): void {
    positions.forEach((p, i) => {
      const g = this.ghosts[i];
      if (g) this.factory.moveGhost(g, p.x, p.y);
    });
  }
}
