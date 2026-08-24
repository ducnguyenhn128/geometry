import { describe, expect, it, vi } from 'vitest';
import { HistoryManager } from './history';
import type { CreationRecord, HistoryOp } from './types';

const record = (uid: string): CreationRecord => ({
  uid,
  elType: 'point',
  jxgType: 'point',
  parentIds: [],
  params: {},
});

const create = (uid: string): HistoryOp => ({ type: 'create', record: record(uid) });
const remove = (uid: string): HistoryOp => ({ type: 'remove', uid });
const move = (uid: string, from: [number, number], to: [number, number]): HistoryOp => ({
  type: 'move',
  uid,
  from: { x: from[0], y: from[1] },
  to: { x: to[0], y: to[1] },
});

describe('HistoryManager', () => {
  it('push/undo/redo dịch cursor đúng', () => {
    const h = new HistoryManager();
    h.push(create('A'));
    h.push(create('B'));
    expect(h.canUndo).toBe(true);
    expect(h.canRedo).toBe(false);
    expect(h.appliedOps()).toHaveLength(2);

    h.undo();
    expect(h.appliedOps()).toHaveLength(1);
    expect(h.canUndo).toBe(true);
    expect(h.canRedo).toBe(true);

    h.undo();
    expect(h.appliedOps()).toHaveLength(0);
    expect(h.canUndo).toBe(false);

    h.redo();
    h.redo();
    expect(h.canRedo).toBe(false);
    expect(h.lastOp).toEqual(create('B'));
    expect(h.nextOp).toBeUndefined();
  });

  it('undo/redo ở biên là no-op', () => {
    const replay = vi.fn();
    const h = new HistoryManager(replay);
    h.push(create('A'));
    h.redo();
    h.undo();
    h.undo();
    expect(replay).toHaveBeenCalledTimes(1);
    expect(h.appliedOps()).toHaveLength(0);
  });

  it('push cắt đuôi redo', () => {
    const h = new HistoryManager();
    h.push(create('A'));
    h.push(create('B'));
    h.undo();
    h.push(create('C'));
    expect(h.canRedo).toBe(false);
    expect(h.serializeOps()).toEqual([create('A'), create('C')]);
  });

  it('coalesce chuỗi move cùng uid liên tiếp thành 1 op', () => {
    const h = new HistoryManager();
    h.push(move('A', [0, 0], [1, 0]));
    h.push(move('A', [1, 0], [2, 3]));
    h.push(move('A', [2, 3], [5, 5]));
    const ops = h.serializeOps();
    expect(ops).toHaveLength(1);
    expect(ops[0]).toEqual({ type: 'move', uid: 'A', from: { x: 0, y: 0 }, to: { x: 5, y: 5 } });
  });

  it('move khác uid hoặc xen op khác thì không gộp', () => {
    const h = new HistoryManager();
    h.push(move('A', [0, 0], [1, 1]));
    h.push(move('B', [0, 0], [1, 1]));
    h.push(move('A', [1, 1], [2, 2]));
    expect(h.serializeOps()).toHaveLength(3);

    const h2 = new HistoryManager();
    h2.push(move('A', [0, 0], [1, 1]));
    h2.push(create('X'));
    h2.push(move('A', [1, 1], [2, 2]));
    expect(h2.serializeOps()).toHaveLength(3);
  });

  it('GĐ10: style op liên tiếp cùng uid KHÔNG gộp — mỗi lần tô màu 1 bước undo', () => {
    const h = new HistoryManager();
    h.push(create('P'));
    const fillRed: HistoryOp = { type: 'style', uid: 'P', style: { fillColor: '#dc2626' } };
    const fillBlue: HistoryOp = { type: 'style', uid: 'P', style: { fillColor: '#2563eb' } };
    h.push(fillRed);
    h.push(fillBlue);
    expect(h.serializeOps()).toEqual([create('P'), fillRed, fillBlue]);

    h.undo(); // bỏ lần tô xanh
    expect(h.appliedOps()).toEqual([create('P'), fillRed]);
  });

  it('squash cặp create→remove cùng uid (giao điểm thăm dò)', () => {
    const h = new HistoryManager();
    h.push(create('tmp'));
    h.push(remove('tmp'));
    expect(h.serializeOps()).toHaveLength(0);
    expect(h.canUndo).toBe(false);

    const h2 = new HistoryManager();
    h2.push(create('A'));
    h2.push(create('tmp'));
    h2.push(remove('tmp'));
    expect(h2.serializeOps()).toEqual([create('A')]);
  });

  it('không squash khi remove uid khác hoặc xen giữa op khác', () => {
    const h = new HistoryManager();
    h.push(create('A'));
    h.push(create('B'));
    h.push(remove('A'));
    expect(h.serializeOps()).toHaveLength(3);

    const h2 = new HistoryManager();
    h2.push(create('A'));
    h2.push(move('A', [0, 0], [1, 1]));
    h2.push(remove('A'));
    expect(h2.serializeOps()).toHaveLength(3);
  });

  it('không ghi op trong lúc callback replay chạy', () => {
    const ref: { h?: HistoryManager } = {};
    const h = new HistoryManager(() => {
      ref.h?.push(create('noise'));
    });
    ref.h = h;
    h.push(create('A'));
    h.undo();
    expect(h.appliedOps()).toHaveLength(0);
    expect(h.serializeOps()).toHaveLength(1);
    h.redo();
    expect(h.appliedOps()).toHaveLength(1);
  });

  it('replaceAll + serializeOps giữ nguyên dữ liệu (round-trip)', () => {
    const source = [create('A'), remove('A'), move('B', [0, 0], [3, 4])];
    const json = JSON.parse(JSON.stringify(source)) as HistoryOp[];

    const h = new HistoryManager();
    h.replaceAll(json);
    expect(h.canUndo).toBe(true);
    expect(h.canRedo).toBe(false);
    expect(h.appliedOps()).toEqual(source);
    expect(h.serializeOps()).toEqual(source);
  });

  it('clear xóa trắng lịch sử', () => {
    const h = new HistoryManager();
    h.push(create('A'));
    h.push(create('B'));
    h.clear();
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(false);
    expect(h.serializeOps()).toHaveLength(0);
  });

  it('subscribe nhận thông báo mỗi lần lịch sử đổi', () => {
    const h = new HistoryManager();
    const listener = vi.fn();
    const unsub = h.subscribe(listener);
    h.push(create('A'));
    h.undo();
    h.redo();
    expect(listener).toHaveBeenCalledTimes(3);
    unsub();
    h.clear();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('gom cascade xóa thành 1 batch — undo trọn đơn vị', () => {
    const h = new HistoryManager();
    h.push(create('A'));
    h.push(create('B'));
    h.beginBatch();
    h.push(remove('A'));
    h.push(remove('B'));
    h.endBatch();

    expect(h.serializeOps()).toHaveLength(3); // cA, cB, batch(2 remove)
    expect(h.appliedOps()).toHaveLength(4); // flatten: 2 create + 2 remove đang áp dụng

    h.undo(); // MỘT lần undo hủy cả cụm xóa
    expect(h.appliedOps()).toHaveLength(2);
    expect(h.canRedo).toBe(true);

    h.undo(); // hủy create B
    expect(h.appliedOps()).toHaveLength(1);
    h.undo(); // hủy create A
    expect(h.appliedOps()).toHaveLength(0);
  });

  it('squash + coalesce vẫn chạy trong batch', () => {
    const h = new HistoryManager();
    h.beginBatch();
    h.push(create('tmp'));
    h.push(remove('tmp')); // squash trong batch
    h.push(move('A', [0, 0], [1, 0]));
    h.push(move('A', [1, 0], [2, 0])); // coalesce trong batch
    h.endBatch();
    // batch chỉ còn 1 move → unwrap thành push thường, không bọc batch
    expect(h.serializeOps()).toEqual([move('A', [0, 0], [2, 0])]);
  });

  it('batch rỗng là no-op, batch lồng bị bỏ qua', () => {
    const h = new HistoryManager();
    h.beginBatch();
    h.endBatch();
    expect(h.canUndo).toBe(false);

    h.beginBatch();
    h.beginBatch(); // bỏ qua
    h.push(create('A'));
    h.endBatch(); // chốt batch ngoài
    h.endBatch(); // thừa
    expect(h.serializeOps()).toEqual([create('A')]);
  });

  it('bracket ngoài giữ 1 đơn vị dù trong có các cặp begin/end riêng (Xóa tất cả)', () => {
    const h = new HistoryManager();
    h.beginBatch(); // outer: removeAllObjects
    h.beginBatch();
    h.push(remove('A'));
    h.push(remove('B'));
    h.endBatch(); // factory.remove() #1 tự bọc
    h.beginBatch();
    h.push(remove('C'));
    h.endBatch(); // factory.remove() #2 tự bọc
    h.endBatch(); // outer

    expect(h.serializeOps()).toHaveLength(1);
    expect(h.serializeOps()[0].type).toBe('batch');
    expect(h.appliedOps()).toHaveLength(3); // flatten 3 removes đang áp dụng
    h.undo();
    expect(h.appliedOps()).toHaveLength(0); // MỘT undo khôi phục tất cả
  });
});
