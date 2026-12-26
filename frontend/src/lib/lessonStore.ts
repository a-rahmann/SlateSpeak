"use client";

import type { LessonData } from "@/data/demoLesson";
import type { DoubtRecord } from "@/components/StudyPackModal";

export interface SavedLessonRecord {
  id: string;
  title: string;
  updatedAt: number;
  language: "en" | "hi" | "te";
  lesson: LessonData;
  doubts: DoubtRecord[];
}

const DB_NAME = "slatespeak-db";
const DB_VERSION = 1;
const STORE_NAME = "lessons";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB"));
  });
}

export async function saveLessonRecord(record: SavedLessonRecord): Promise<void> {
  try {
    const db = await openDb();
    const toStore: SavedLessonRecord = {
      ...record,
      updatedAt: record.updatedAt || Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(toStore);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB errors in restricted/SSR contexts
  }
}

export async function listLessonRecords(): Promise<SavedLessonRecord[]> {
  try {
    const db = await openDb();
    const records = await new Promise<SavedLessonRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as SavedLessonRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return records.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function deleteLessonRecord(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}
