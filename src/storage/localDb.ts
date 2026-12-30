import {
  DEFAULT_CRITICAL_MINUTES,
  DEFAULT_NFC_DEBOUNCE_SECONDS,
  DEFAULT_SECTORS,
  DEFAULT_WARNING_MINUTES,
} from '../constants';
import type { AccessAppState } from '../types';

const DB_NAME = 'control-acceso-db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const STATE_KEY = 'singleton';
const LS_FALLBACK_KEY = 'control_acceso_state_v1';

export function buildDefaultState(): AccessAppState {
  const envUrl = import.meta.env.VITE_SUPABASE_URL ?? '';
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';
  return {
    volunteers: [],
    eraCatalog: [],
    incidents: [],
    activeIncidentId: null,
    entries: [],
    settings: {
      warningMinutes: DEFAULT_WARNING_MINUTES,
      criticalMinutes: DEFAULT_CRITICAL_MINUTES,
      soundEnabled: true,
      alertSoundEnabled: true,
      nfcDebounceSeconds: DEFAULT_NFC_DEBOUNCE_SECONDS,
      operatorName: '',
      companyName: 'Séptima Compañía',
      defaultSector: DEFAULT_SECTORS[0],
    },
    cloudConfig: {
      supabaseUrl: envUrl,
      supabaseAnonKey: envKey,
      enabled: Boolean(envUrl && envKey),
      lastSyncAt: null,
      lastError: null,
    },
    outbox: [],
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function normalizeLoadedState(
  raw: Partial<AccessAppState> | null | undefined,
): AccessAppState {
  const defaults = buildDefaultState();
  if (!raw) return defaults;
  return {
    volunteers: Array.isArray(raw.volunteers) ? raw.volunteers : [],
    eraCatalog: Array.isArray(raw.eraCatalog) ? raw.eraCatalog : [],
    incidents: Array.isArray(raw.incidents) ? raw.incidents : [],
    activeIncidentId:
      typeof raw.activeIncidentId === 'string' ? raw.activeIncidentId : null,
    entries: Array.isArray(raw.entries) ? raw.entries : [],
    settings: { ...defaults.settings, ...(raw.settings ?? {}) },
    cloudConfig: {
      ...defaults.cloudConfig,
      ...(raw.cloudConfig ?? {}),
      supabaseUrl:
        raw.cloudConfig?.supabaseUrl || defaults.cloudConfig.supabaseUrl,
      supabaseAnonKey:
        raw.cloudConfig?.supabaseAnonKey || defaults.cloudConfig.supabaseAnonKey,
    },
    outbox: Array.isArray(raw.outbox) ? raw.outbox : [],
  };
}

export async function loadAppState(): Promise<AccessAppState> {
  try {
    const db = await openDb();
    const loaded = await new Promise<Partial<AccessAppState> | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(STATE_KEY);
        req.onsuccess = () =>
          resolve(req.result as Partial<AccessAppState> | undefined);
        req.onerror = () => reject(req.error);
      },
    );
    db.close();
    if (loaded) {
      return normalizeLoadedState(loaded);
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      return normalizeLoadedState(JSON.parse(raw) as Partial<AccessAppState>);
    }
  } catch {
    // Ignore parse errors
  }

  return buildDefaultState();
}

export async function saveAppState(state: AccessAppState): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // Mirror in localStorage as safety net
  }

  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
  } catch {
    // Quota exceeded or unavailable
  }
}
