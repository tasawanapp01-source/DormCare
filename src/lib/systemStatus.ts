/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from 'react';
import { doc, getDocFromServer } from 'firebase/firestore';
import { db } from './firebase';

export type SystemConnectionStatus = 'online' | 'offline' | 'quota_exceeded';

export interface SystemStatusState {
  status: SystemConnectionStatus;
  message: string;
  updatedAt: string;
}

let currentState: SystemStatusState = {
  status: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online',
  message: '',
  updatedAt: new Date().toISOString(),
};

const listeners = new Set<(state: SystemStatusState) => void>();

function notify() {
  for (const listener of listeners) {
    listener(currentState);
  }
}

export function getSystemStatus(): SystemStatusState {
  return currentState;
}

export function subscribeSystemStatus(listener: (state: SystemStatusState) => void): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

export function useSystemStatus(): SystemStatusState {
  const [state, setState] = useState<SystemStatusState>(currentState);

  useEffect(() => {
    return subscribeSystemStatus(setState);
  }, []);

  return state;
}

export function reportSystemIssue(
  status: 'offline' | 'quota_exceeded',
  message: string = ''
): void {
  // Quota exceeded takes precedence over generic offline when already detected
  if (currentState.status === 'quota_exceeded' && status === 'offline') {
    return;
  }
  if (currentState.status === status && currentState.message === message) {
    return;
  }
  currentState = {
    status,
    message,
    updatedAt: new Date().toISOString(),
  };
  notify();
}

export function clearSystemIssue(): void {
  if (currentState.status === 'online' && !currentState.message) {
    return;
  }
  currentState = {
    status: 'online',
    message: '',
    updatedAt: new Date().toISOString(),
  };
  notify();
}

export function classifyFirestoreError(error: unknown): 'offline' | 'quota_exceeded' | null {
  if (!error) return null;

  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';

  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : JSON.stringify(error);

  const lowerMsg = message.toLowerCase();

  if (
    code === 'resource-exhausted' ||
    code === 'firestore/resource-exhausted' ||
    /quota\s*exceeded|resource[-_ ]exhausted|free daily read units/i.test(lowerMsg)
  ) {
    return 'quota_exceeded';
  }

  if (
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    code === 'unavailable' ||
    code === 'firestore/unavailable' ||
    /the client is offline|client is offline|failed to get document because the client is offline|network error|failed to fetch|offline/i.test(
      lowerMsg
    )
  ) {
    return 'offline';
  }

  return null;
}

export function checkAndReportFirestoreError(error: unknown): 'offline' | 'quota_exceeded' | null {
  const kind = classifyFirestoreError(error);
  if (kind === 'quota_exceeded') {
    reportSystemIssue(
      'quota_exceeded',
      'โควต้าการใช้งานฐานข้อมูลประจำวันเต็มแล้ว กรุณารอการรีเซ็ตในวันถัดไป'
    );
  } else if (kind === 'offline') {
    reportSystemIssue(
      'offline',
      'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต'
    );
  }
  return kind;
}

export async function checkDatabaseConnectivity(): Promise<SystemConnectionStatus> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    reportSystemIssue('offline', 'อุปกรณ์ไม่ได้เชื่อมต่ออินเทอร์เน็ต');
    return 'offline';
  }

  if (!db) {
    reportSystemIssue('offline', 'ไม่พบการกำหนดค่าฐานข้อมูลในระบบ');
    return 'offline';
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('client is offline (connection timeout)'));
      }, 7000);
    });

    await Promise.race([
      getDocFromServer(doc(db, 'test', 'connection')),
      timeoutPromise,
    ]);

    if (timer) clearTimeout(timer);
    clearSystemIssue();
    return 'online';
  } catch (error) {
    if (timer) clearTimeout(timer);

    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code || '').toLowerCase()
        : '';

    // permission-denied means the server actually responded, so network & quota are working
    if (code === 'permission-denied' || code === 'firestore/permission-denied') {
      clearSystemIssue();
      return 'online';
    }

    const kind = checkAndReportFirestoreError(error);
    if (kind) {
      return kind;
    }

    clearSystemIssue();
    return 'online';
  }
}

let networkListenersInitialized = false;

export function initNetworkListeners(): () => void {
  if (typeof window === 'undefined' || networkListenersInitialized) {
    return () => {};
  }
  networkListenersInitialized = true;

  const handleOffline = () => {
    reportSystemIssue('offline', 'การเชื่อมต่ออินเทอร์เน็ตขาดหาย');
  };

  const handleOnline = () => {
    checkDatabaseConnectivity().catch(() => {});
  };

  window.addEventListener('offline', handleOffline);
  window.addEventListener('online', handleOnline);

  if (navigator.onLine === false) {
    handleOffline();
  }

  return () => {
    window.removeEventListener('offline', handleOffline);
    window.removeEventListener('online', handleOnline);
    networkListenersInitialized = false;
  };
}
