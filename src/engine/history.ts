import type { HistoryOp } from './types';

type HistoryListener = () => void;

const MAX_OPS = 1000;

/**
 * Op list + cursor — nền cho undo/redo theo mô hình replay-rebuild.
 * undo/redo chỉ dịch cursor rồi gọi callback replay; việc dựng lại hình
 * do GeometryFactory.rebuildFromHistory đảm nhiệm.
 *
 * push() tự xử lý nhiễu ở mọi tầng (kể cả trong batch):
 * - squash: cặp create→remove liền kề cùng uid (giao điểm thăm dò) triệt tiêu.
 * - coalesce: chuỗi move cùng uid liên tiếp gộp thành 1 op (1 gesture = 1 op).
 *
 * beginBatch/endBatch gom nhiều op của MỘT hành động người dùng (vd xóa
 * cascade) thành 1 {type:'batch'} — undo/redo nhảy trọn đơn vị.
 */
export class HistoryManager {
  private ops: HistoryOp[] = [];
  private cursor = 0;
  private listeners = new Set<HistoryListener>();
  private replaying = false;
  /** Độ sâu batch: chỉ bracket NGOÀI CÙNG sở hữu việc commit. */
  private batchDepth = 0;
  private batchOps: HistoryOp[] | null = null;

  constructor(private readonly replay?: () => void) {}

  get canUndo(): boolean {
    return this.cursor > 0;
  }

  get canRedo(): boolean {
    return this.cursor < this.ops.length;
  }

  /** Op vừa áp dụng cuối cùng — mô tả cho nút undo. */
  get lastOp(): HistoryOp | undefined {
    return this.cursor > 0 ? this.ops[this.cursor - 1] : undefined;
  }

  /** Op sẽ áp dụng nếu redo — mô tả cho nút redo. */
  get nextOp(): HistoryOp | undefined {
    return this.canRedo ? this.ops[this.cursor] : undefined;
  }

  /** Các op đang áp dụng, đã trải phẳng batch — đầu vào cho rebuild. */
  appliedOps(): HistoryOp[] {
    const out: HistoryOp[] = [];
    const expand = (ops: HistoryOp[]): void => {
      for (const op of ops) {
        if (op.type === 'batch') expand(op.ops);
        else out.push(op);
      }
    };
    expand(this.ops.slice(0, this.cursor));
    return out;
  }

  push(op: HistoryOp): void {
    if (this.replaying) return;
    if (this.batchDepth > 0 && this.batchOps) {
      this.appendTo(this.batchOps, op);
      return;
    }
    this.commit(() => this.appendTo(this.ops, op));
  }

  /**
   * Mở 1 đơn vị undo. Gọi LỒNG nhau an toàn: chỉ cặp ngoài cùng
   * (khi batchDepth về 0 ở endBatch) mới chốt batch.
   */
  beginBatch(): void {
    if (this.replaying) return;
    this.batchDepth++;
    if (this.batchOps === null) this.batchOps = [];
  }

  endBatch(): void {
    if (this.replaying || this.batchDepth === 0) return;
    this.batchDepth--;
    if (this.batchDepth > 0) return;
    const collected = this.batchOps;
    this.batchOps = null;
    if (!collected || collected.length === 0) return;
    if (collected.length === 1) {
      this.commit(() => this.appendTo(this.ops, collected[0]));
      return;
    }
    this.commit(() => {
      this.ops.push({ type: 'batch', ops: collected });
    });
  }

  undo(): void {
    if (!this.canUndo || this.replaying) return;
    this.cursor--;
    this.runReplay();
    this.emit();
  }

  redo(): void {
    if (!this.canRedo || this.replaying) return;
    this.cursor++;
    this.runReplay();
    this.emit();
  }

  /** Thay toàn bộ lịch sử (load file) — cursor đặt ở cuối. */
  replaceAll(ops: readonly HistoryOp[]): void {
    this.ops = [...ops];
    this.cursor = this.ops.length;
    this.emit();
  }

  clear(): void {
    this.replaceAll([]);
  }

  serializeOps(): HistoryOp[] {
    return JSON.parse(JSON.stringify(this.ops)) as HistoryOp[];
  }

  subscribe(listener: HistoryListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private commit(write: () => void): void {
    this.ops.length = this.cursor;
    write();
    if (this.ops.length > MAX_OPS) this.ops.shift();
    this.cursor = this.ops.length;
    this.emit();
  }

  private appendTo(list: HistoryOp[], op: HistoryOp): void {
    const last = list[list.length - 1];
    if (op.type === 'remove' && last?.type === 'create' && last.record.uid === op.uid) {
      list.pop();
      return;
    }
    if (op.type === 'move' && last?.type === 'move' && last.uid === op.uid) {
      last.to = op.to;
      return;
    }
    list.push(op);
  }

  private runReplay(): void {
    if (!this.replay) return;
    this.replaying = true;
    try {
      this.replay();
    } finally {
      this.replaying = false;
    }
  }

  private emit(): void {
    this.listeners.forEach((l) => l());
  }
}
