import { useCallback, useEffect, useState } from 'react';

export const OFFLINE_QUEUE_STORAGE_KEY = 'c28_offline_queue_v1';
const QUEUE_CHANGED_EVENT = 'c28:offline-queue-changed';

export type OfflineHttpMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface OfflineQueueItem {
  id: string;
  method: OfflineHttpMethod;
  url: string;
  body?: unknown;
  createdAt: string;
  label: string;
}

export interface FlushResult {
  synced: number;
  remaining: number;
  stoppedOnNetworkError: boolean;
}

let activeFlushPromise: Promise<FlushResult> | null = null;

function notifyQueueChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(QUEUE_CHANGED_EVENT));
  }
}

function saveOfflineQueue(items: OfflineQueueItem[]): void {
  try {
    localStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota or private-mode errors
  }
  notifyQueueChanged();
}

export function getOfflineQueue(): OfflineQueueItem[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineQueueItem =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.method === 'string' &&
        typeof item.url === 'string' &&
        typeof item.createdAt === 'string' &&
        typeof item.label === 'string'
    );
  } catch {
    return [];
  }
}

export function getPendingCount(): number {
  return getOfflineQueue().length;
}

export function enqueueOfflineRequest(params: {
  method: OfflineHttpMethod;
  url: string;
  body?: unknown;
  label: string;
}): OfflineQueueItem {
  const item: OfflineQueueItem = {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    method: params.method,
    url: params.url,
    body: params.body,
    createdAt: new Date().toISOString(),
    label: params.label,
  };

  const current = getOfflineQueue();
  saveOfflineQueue([...current, item]);
  return item;
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  if (err instanceof TypeError) {
    return true;
  }
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    if (
      msg.includes('failed to fetch') ||
      msg.includes('networkerror') ||
      msg.includes('load failed') ||
      msg.includes('network request failed')
    ) {
      return true;
    }
  }
  return false;
}

async function runFlush(): Promise<FlushResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      synced: 0,
      remaining: getPendingCount(),
      stoppedOnNetworkError: true,
    };
  }

  let synced = 0;
  let stoppedOnNetworkError = false;

  while (true) {
    const queue = getOfflineQueue();
    if (queue.length === 0) break;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      stoppedOnNetworkError = true;
      break;
    }

    const head = queue[0];
    try {
      const hasBody = head.body !== undefined;
      const res = await fetch(head.url, {
        method: head.method,
        credentials: 'include',
        headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
        body: hasBody ? JSON.stringify(head.body) : undefined,
      });

      if (res.ok) {
        const latest = getOfflineQueue().filter((entry) => entry.id !== head.id);
        saveOfflineQueue(latest);
        synced += 1;
        continue;
      }

      // Stop on auth or transient server errors so items can be retried later
      if (res.status === 401 || res.status === 403 || res.status >= 500) {
        stoppedOnNetworkError = true;
        break;
      }

      // Drop unrecoverable 4xx (e.g. 404 already deleted) so FIFO queue never deadlocks
      const latest = getOfflineQueue().filter((entry) => entry.id !== head.id);
      saveOfflineQueue(latest);
    } catch {
      stoppedOnNetworkError = true;
      break;
    }
  }

  return {
    synced,
    remaining: getPendingCount(),
    stoppedOnNetworkError,
  };
}

export function flushOfflineQueue(): Promise<FlushResult> {
  if (!activeFlushPromise) {
    activeFlushPromise = runFlush().finally(() => {
      activeFlushPromise = null;
    });
  }
  return activeFlushPromise;
}

export interface OfflineSyncState {
  isOnline: boolean;
  pendingCount: number;
  isSyncing: boolean;
  syncNow: () => Promise<void>;
}

export function useOfflineSync(onSynced?: () => void): OfflineSyncState {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingCount, setPendingCount] = useState<number>(() => getPendingCount());
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const syncNow = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (getPendingCount() === 0) return;

    setIsSyncing(true);
    try {
      const result = await flushOfflineQueue();
      setPendingCount(result.remaining);
      if (result.synced > 0 && onSynced) {
        onSynced();
      }
    } finally {
      setIsSyncing(false);
    }
  }, [onSynced]);

  useEffect(() => {
    const refreshCount = () => setPendingCount(getPendingCount());

    const handleOnline = () => {
      setIsOnline(true);
      void syncNow();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === OFFLINE_QUEUE_STORAGE_KEY) {
        refreshCount();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(QUEUE_CHANGED_EVENT, refreshCount);
    window.addEventListener('storage', handleStorage);

    // Flush any leftover queued items on mount when online
    if (navigator.onLine && getPendingCount() > 0) {
      void syncNow();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(QUEUE_CHANGED_EVENT, refreshCount);
      window.removeEventListener('storage', handleStorage);
    };
  }, [syncNow]);

  return { isOnline, pendingCount, isSyncing, syncNow };
}
