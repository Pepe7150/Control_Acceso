import {
  CBC_CONTROL_POSTS,
  CBC_FREQUENCIES,
  CBC_SIDES,
  DEFAULT_CRITICAL_MINUTES,
  DEFAULT_NFC_DEBOUNCE_SECONDS,
  DEFAULT_PRESSURE_UNIT,
  DEFAULT_RADIO_CHECK_MINUTES,
  DEFAULT_WARNING_MINUTES,
} from '../constants';
import type { AccessAppState, AccessEntry, Incident } from '../types';
import { formatSectorLabel } from '../utils/accessHelpers';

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
      pressureUnit: DEFAULT_PRESSURE_UNIT,
      radioCheckMinutes: DEFAULT_RADIO_CHECK_MINUTES,
      warningMinutes: DEFAULT_WARNING_MINUTES,
      criticalMinutes: DEFAULT_CRITICAL_MINUTES,
      requireEppCheck: false,
      soundEnabled: true,
      alertSoundEnabled: true,
      nfcDebounceSeconds: DEFAULT_NFC_DEBOUNCE_SECONDS,
      operatorName: '',
      companyName: 'Séptima Compañía',
      defaultSide: CBC_SIDES[0],
      defaultSector: CBC_SIDES[0],
      defaultFrequency: CBC_FREQUENCIES[0],
      defaultControlPost: CBC_CONTROL_POSTS[0],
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

function normalizeIncident(raw: Partial<Incident>): Incident {
  return {
    id: raw.id ?? '',
    code: raw.code ?? '',
    title: raw.title ?? 'Emergencia sin título',
    location: raw.location ?? '',
    incidentType: raw.incidentType ?? '10-0-1 Casa habitación',
    status: raw.status === 'Cerrado' ? 'Cerrado' : 'Activo',
    commander: raw.commander ?? '',
    obac: raw.obac ?? raw.commander ?? '',
    safetyChief: raw.safetyChief ?? '',
    companySafetyOfficer: raw.companySafetyOfficer ?? '',
    radioFrequency: raw.radioFrequency ?? CBC_FREQUENCIES[0],
    controlPost: raw.controlPost ?? CBC_CONTROL_POSTS[0],
    pressureUnit: raw.pressureUnit === 'bar' ? 'bar' : DEFAULT_PRESSURE_UNIT,
    radioCheckMinutes:
      typeof raw.radioCheckMinutes === 'number'
        ? raw.radioCheckMinutes
        : DEFAULT_RADIO_CHECK_MINUTES,
    warningMinutes:
      typeof raw.warningMinutes === 'number'
        ? raw.warningMinutes
        : DEFAULT_WARNING_MINUTES,
    criticalMinutes:
      typeof raw.criticalMinutes === 'number'
        ? raw.criticalMinutes
        : DEFAULT_CRITICAL_MINUTES,
    hasAccidentOrNovelty: Boolean(raw.hasAccidentOrNovelty),
    noveltySummary: raw.noveltySummary ?? '',
    maydayEvents: Array.isArray(raw.maydayEvents) ? raw.maydayEvents : [],
    evacuationEvents: Array.isArray(raw.evacuationEvents)
      ? raw.evacuationEvents
      : [],
    startedAt: raw.startedAt ?? new Date().toISOString(),
    closedAt: raw.closedAt ?? null,
    notes: raw.notes ?? '',
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
  };
}

function normalizeEntry(raw: Partial<AccessEntry>): AccessEntry {
  const side = raw.sectorSide ?? raw.sector ?? CBC_SIDES[0];
  const quadrant = raw.sectorQuadrant ?? '';
  const floor = raw.sectorFloor ?? '';
  const entryP =
    raw.entryPressure !== undefined
      ? raw.entryPressure
      : raw.entryPressureBar !== undefined
        ? raw.entryPressureBar
        : null;
  const exitP =
    raw.exitPressure !== undefined
      ? raw.exitPressure
      : raw.exitPressureBar !== undefined
        ? raw.exitPressureBar
        : null;

  return {
    id: raw.id ?? '',
    incidentId: raw.incidentId ?? '',
    volunteerId: raw.volunteerId ?? null,
    volunteerName: raw.volunteerName ?? 'Voluntario',
    volunteerRegistry: raw.volunteerRegistry ?? '',
    volunteerCompany: raw.volunteerCompany ?? '',
    volunteerNfcUid: raw.volunteerNfcUid ?? '',
    unitName: raw.unitName ?? '',
    eraEquipmentId: raw.eraEquipmentId ?? null,
    eraInternalNumber: raw.eraInternalNumber ?? '',
    eraSerialNumber: raw.eraSerialNumber ?? '',
    eraNfcUid: raw.eraNfcUid ?? '',
    eraStatusSnapshot: raw.eraStatusSnapshot ?? '',
    sector: raw.sector || formatSectorLabel(side, quadrant, floor),
    sectorSide: side,
    sectorQuadrant: quadrant,
    sectorFloor: floor,
    task: raw.task ?? '',
    eppVerified: Boolean(raw.eppVerified),
    radioVerified: Boolean(raw.radioVerified),
    pressureUnit: raw.pressureUnit === 'bar' ? 'bar' : DEFAULT_PRESSURE_UNIT,
    entryPressure: entryP,
    lastPressure: raw.lastPressure !== undefined ? raw.lastPressure : entryP,
    lastPressureAt: raw.lastPressureAt ?? raw.enteredAt ?? null,
    exitPressure: exitP,
    entryPressureBar: raw.entryPressureBar ?? null,
    exitPressureBar: raw.exitPressureBar ?? null,
    radioChecks: Array.isArray(raw.radioChecks) ? raw.radioChecks : [],
    lastRadioCheckAt: raw.lastRadioCheckAt ?? null,
    missedRadioCalls:
      typeof raw.missedRadioCalls === 'number' ? raw.missedRadioCalls : 0,
    status: raw.status === 'Fuera' ? 'Fuera' : 'Dentro',
    enteredAt: raw.enteredAt ?? new Date().toISOString(),
    exitedAt: raw.exitedAt ?? null,
    observations: raw.observations ?? '',
    recordedBy: raw.recordedBy ?? '',
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
    synced: raw.synced,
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
    incidents: Array.isArray(raw.incidents)
      ? raw.incidents.map((i) => normalizeIncident(i))
      : [],
    activeIncidentId:
      typeof raw.activeIncidentId === 'string' ? raw.activeIncidentId : null,
    entries: Array.isArray(raw.entries)
      ? raw.entries.map((e) => normalizeEntry(e))
      : [],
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
