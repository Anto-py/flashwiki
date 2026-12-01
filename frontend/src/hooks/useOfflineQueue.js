import { useEffect, useState, useCallback } from 'react';
import { rateCard, isRetriableError } from '../api/client.js';

const DB_NAME = 'flash-wiki';
const STORE = 'pending-ratings';
const VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbAdd(entry) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).add(entry);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function dbAll() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => { db.close(); resolve(req.result); };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}

async function dbDelete(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function flushQueue() {
  const entries = await dbAll();
  for (const entry of entries) {
    // Supprimer avant d'envoyer : deux flush concurrents ne peuvent pas
    // rejouer la même entrée deux fois.
    await dbDelete(entry.id);
    try {
      await rateCard(entry.cardId, entry.rating, entry.reviewedAt);
    } catch (err) {
      if (isRetriableError(err)) {
        await dbAdd({ cardId: entry.cardId, rating: entry.rating, reviewedAt: entry.reviewedAt });
        console.warn('[offline-queue] flush failed, entry kept', entry.cardId, err);
        break;
      }
      console.warn('[offline-queue] dropping entry rejected by server', entry.cardId, err);
    }
  }
}

export function useOfflineQueue() {
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      flushQueue().catch((e) => console.warn('[offline-queue] flush error:', e));
    };
    const handleOffline = () => setOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if (navigator.onLine) {
      flushQueue().catch((e) => console.warn('[offline-queue] initial flush error:', e));
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const enqueue = useCallback(async (entry) => {
    await dbAdd(entry);
  }, []);

  return { online, enqueue };
}
