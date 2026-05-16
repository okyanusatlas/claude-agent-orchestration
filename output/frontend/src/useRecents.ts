import { useState, useCallback } from 'react';

const STORAGE_KEY = 'urlShortener.recent';
const CAP = 20;

export interface RecentItem {
  code: string;
  shortUrl: string;
  originalUrl: string;
  createdAt: string;
}

function readStorage(): RecentItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed as RecentItem[];
  } catch {
    return [];
  }
}

function writeStorage(items: RecentItem[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export function useRecents() {
  const [recents, setRecents] = useState<RecentItem[]>(readStorage);

  const addRecent = useCallback((item: RecentItem) => {
    setRecents((prev) => {
      // Prepend newest first, dedupe by code, cap at 20
      const dedupedPrev = prev.filter((r) => r.code !== item.code);
      const next = [item, ...dedupedPrev].slice(0, CAP);
      writeStorage(next);
      return next;
    });
  }, []);

  return { recents, addRecent };
}
