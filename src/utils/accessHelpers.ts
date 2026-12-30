import type {
  AccessEntry,
  EraEquipmentRef,
  PressureUnit,
  Volunteer,
} from '../types';

export type TimerLevel = 'ok' | 'warning' | 'critical';

/** Normaliza un UID NFC eliminando separadores de presentación. */
export function normalizeNfcUid(raw: string): string {
  return raw.replace(/[^a-f\d]/gi, '').toUpperCase();
}

/** Formatea un UID NFC en pares separados por ":" para lectura rápida. */
export function displayNfcUid(raw: string): string {
  const norm = normalizeNfcUid(raw);
  if (!norm) return raw;
  return norm.match(/.{1,2}/g)?.join(':') ?? norm;
}

/** Normaliza códigos o números de registro para búsquedas sin espacios. */
export function normalizeCode(raw: string): string {
  return raw.replace(/\*/g, '').replace(/\s+/g, '').trim().toUpperCase();
}

/** Normaliza la URL de Supabase quedándose con el origin. */
export function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.origin;
  } catch {
    return trimmed.replace(/\/rest\/v1$/i, '');
  }
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-CL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function getElapsedMs(
  enteredAt: string,
  exitedAt?: string | null,
  nowMs = Date.now(),
): number {
  const start = new Date(enteredAt).getTime();
  if (Number.isNaN(start)) return 0;
  const end = exitedAt ? new Date(exitedAt).getTime() : nowMs;
  if (Number.isNaN(end)) return 0;
  return Math.max(0, end - start);
}

export function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function getTimerLevel(
  elapsedMs: number,
  warningMinutes: number,
  criticalMinutes: number,
): TimerLevel {
  const elapsedMinutes = elapsedMs / 60000;
  const warn = Math.max(1, warningMinutes);
  const crit = Math.max(warn + 1, criticalMinutes);
  if (elapsedMinutes >= crit) return 'critical';
  if (elapsedMinutes >= warn) return 'warning';
  return 'ok';
}

/** Formatea sectorización oficial CBC (Lado 1-4 / Cuadrante A-E / Piso). */
export function formatSectorLabel(
  side?: string,
  quadrant?: string,
  floor?: string,
): string {
  const parts: string[] = [];
  if (side?.trim()) parts.push(side.trim());
  if (quadrant?.trim()) parts.push(`Cuad. ${quadrant.trim()}`);
  if (floor?.trim()) parts.push(floor.trim());
  return parts.length > 0 ? parts.join(' · ') : 'Lado 1';
}

/** Formatea presión con su unidad (`psi` o `bar`). */
export function formatPressure(
  value: number | null | undefined,
  unit: PressureUnit = 'psi',
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value} ${unit}`;
}

/**
 * Calcula estado del monitoreo radial cada N minutos (CBC-IT-01-03 §4.3).
 * Retorna el tiempo restante (negativo si ya venció) y el nivel de urgencia.
 */
export function getRadioCheckStatus(
  entry: Pick<AccessEntry, 'enteredAt' | 'lastRadioCheckAt' | 'missedRadioCalls'>,
  radioCheckMinutes: number,
  nowMs = Date.now(),
): {
  elapsedMs: number;
  remainingMs: number;
  overdue: boolean;
  level: TimerLevel;
} {
  const baseIso = entry.lastRadioCheckAt || entry.enteredAt;
  const elapsedMs = getElapsedMs(baseIso, null, nowMs);
  const intervalMs = Math.max(1, radioCheckMinutes) * 60_000;
  const remainingMs = intervalMs - elapsedMs;
  const overdue = remainingMs <= 0;

  let level: TimerLevel = 'ok';
  if (entry.missedRadioCalls >= 2) {
    level = 'critical';
  } else if (entry.missedRadioCalls === 1 || overdue) {
    level = 'warning';
  }

  return { elapsedMs, remainingMs, overdue, level };
}

/** Determina si la presión más reciente se considera baja (umbral orientativo). */
export function isLowPressure(
  value: number | null | undefined,
  unit: PressureUnit,
): boolean {
  if (value === null || value === undefined || Number.isNaN(value)) return false;
  return unit === 'psi' ? value <= 1200 : value <= 80;
}

/** Devuelve la presión más baja registrada en un grupo de entradas activas. */
export function getUnitLowestPressure(
  group: AccessEntry[],
): { value: number | null; unit: PressureUnit; at: string | null } {
  let best: { value: number; unit: PressureUnit; at: string | null } | null = null;
  for (const e of group) {
    const val = e.lastPressure ?? e.entryPressure;
    if (val === null || val === undefined) continue;
    if (!best || val < best.value) {
      best = {
        value: val,
        unit: e.pressureUnit ?? 'psi',
        at: e.lastPressureAt ?? e.enteredAt,
      };
    }
  }
  return best ?? { value: null, unit: group[0]?.pressureUnit ?? 'psi', at: null };
}

export function findVolunteerByNfc(
  volunteers: Volunteer[],
  rawUid: string,
): Volunteer | undefined {
  const target = normalizeNfcUid(rawUid);
  if (!target) return undefined;
  return volunteers.find((v) =>
    v.nfcUids.some((uid) => normalizeNfcUid(uid) === target),
  );
}

export function findEraByNfc(
  catalog: EraEquipmentRef[],
  rawUid: string,
): EraEquipmentRef | undefined {
  const target = normalizeNfcUid(rawUid);
  if (!target) return undefined;
  return catalog.find((item) =>
    item.nfcUids.some((uid) => normalizeNfcUid(uid) === target),
  );
}

export function findActiveEntryForVolunteer(
  entries: AccessEntry[],
  incidentId: string,
  volunteerId: string | null,
  nfcUid?: string,
): AccessEntry | undefined {
  const normUid = nfcUid ? normalizeNfcUid(nfcUid) : '';
  return entries.find((e) => {
    if (e.incidentId !== incidentId || e.status !== 'Dentro') return false;
    if (volunteerId && e.volunteerId === volunteerId) return true;
    if (normUid && normalizeNfcUid(e.volunteerNfcUid) === normUid) return true;
    return false;
  });
}

export function findActiveEntryForEra(
  entries: AccessEntry[],
  incidentId: string,
  eraId: string | null,
  nfcUid?: string,
): AccessEntry | undefined {
  const normUid = nfcUid ? normalizeNfcUid(nfcUid) : '';
  return entries.find((e) => {
    if (e.incidentId !== incidentId || e.status !== 'Dentro') return false;
    if (eraId && e.eraEquipmentId === eraId) return true;
    if (normUid && normalizeNfcUid(e.eraNfcUid) === normUid) return true;
    return false;
  });
}

export function matchesVolunteerQuery(v: Volunteer, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const normUid = normalizeNfcUid(query);
  return (
    v.fullName.toLowerCase().includes(q) ||
    v.registryNumber.toLowerCase().includes(q) ||
    v.company.toLowerCase().includes(q) ||
    v.role.toLowerCase().includes(q) ||
    (normUid.length >= 2 &&
      v.nfcUids.some((u) => normalizeNfcUid(u).includes(normUid)))
  );
}
