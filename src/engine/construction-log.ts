import type { CreationRecord } from './types';

type LogListener = () => void;

/**
 * Log tuần tự các phép dựng — nền cho undo/redo (GĐ3) và save/load.
 * Ghi nhận cả remove để sau này replay/truncate chính xác.
 */
export class ConstructionLog {
  private records: CreationRecord[] = [];
  private removals: CreationRecord['uid'][] = [];
  private listeners = new Set<LogListener>();

  add(record: CreationRecord): void {
    this.records.push(record);
    this.emit();
  }

  markRemoved(uid: string): void {
    this.records = this.records.filter((r) => r.uid !== uid);
    this.removals.push(uid);
    this.emit();
  }

  getAll(): readonly CreationRecord[] {
    return this.records;
  }

  getRemovals(): readonly string[] {
    return this.removals;
  }

  clear(): void {
    this.records = [];
    this.removals = [];
    this.emit();
  }

  subscribe(listener: LogListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    this.listeners.forEach((l) => l());
  }
}
