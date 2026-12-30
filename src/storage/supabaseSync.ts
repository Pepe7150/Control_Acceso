import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AccessAppState,
  AccessEntry,
  CloudConfig,
  EraEquipmentRef,
  Incident,
  SyncOutboxItem,
  Volunteer,
} from '../types';
import { normalizeSupabaseUrl } from '../utils/accessHelpers';

let cachedKey = '';
let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(config: CloudConfig): SupabaseClient {
  const url = normalizeSupabaseUrl(config.supabaseUrl);
  const key = config.supabaseAnonKey.trim();
  const cacheKey = `${url}|${key}`;
  if (!cachedClient || cachedKey !== cacheKey) {
    cachedKey = cacheKey;
    cachedClient = createClient(url, key);
  }
  return cachedClient;
}

function toDbVolunteer(v: Volunteer) {
  return {
    id: v.id,
    full_name: v.fullName,
    registry_number: v.registryNumber,
    company: v.company,
    role: v.role,
    active: v.active,
    nfc_uids: v.nfcUids ?? [],
    notes: v.notes,
    updated_at: v.updatedAt || new Date().toISOString(),
  };
}

function fromDbVolunteer(row: Record<string, unknown>): Volunteer {
  return {
    id: String(row.id),
    fullName: String(row.full_name ?? ''),
    registryNumber: String(row.registry_number ?? ''),
    company: String(row.company ?? 'Séptima Compañía'),
    role: String(row.role ?? 'Voluntario'),
    active: row.active !== false,
    nfcUids: Array.isArray(row.nfc_uids) ? row.nfc_uids.map(String) : [],
    notes: String(row.notes ?? ''),
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
  };
}

function toDbIncident(i: Incident) {
  return {
    id: i.id,
    code: i.code,
    title: i.title,
    location: i.location,
    incident_type: i.incidentType,
    status: i.status,
    commander: i.commander,
    warning_minutes: i.warningMinutes,
    critical_minutes: i.criticalMinutes,
    started_at: i.startedAt,
    closed_at: i.closedAt,
    notes: i.notes,
    updated_at: i.updatedAt || new Date().toISOString(),
  };
}

function fromDbIncident(row: Record<string, unknown>): Incident {
  return {
    id: String(row.id),
    code: String(row.code ?? ''),
    title: String(row.title ?? ''),
    location: String(row.location ?? ''),
    incidentType: String(row.incident_type ?? 'Incendio estructural'),
    status: row.status === 'Cerrado' ? 'Cerrado' : 'Activo',
    commander: String(row.commander ?? ''),
    warningMinutes: Number(row.warning_minutes ?? 15),
    criticalMinutes: Number(row.critical_minutes ?? 20),
    startedAt: row.started_at ? String(row.started_at) : new Date().toISOString(),
    closedAt: row.closed_at ? String(row.closed_at) : null,
    notes: String(row.notes ?? ''),
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
  };
}

function toDbEntry(e: AccessEntry) {
  return {
    id: e.id,
    incident_id: e.incidentId,
    volunteer_id: e.volunteerId,
    volunteer_name: e.volunteerName,
    volunteer_registry: e.volunteerRegistry,
    volunteer_company: e.volunteerCompany,
    volunteer_nfc_uid: e.volunteerNfcUid,
    era_equipment_id: e.eraEquipmentId,
    era_internal_number: e.eraInternalNumber,
    era_serial_number: e.eraSerialNumber,
    era_nfc_uid: e.eraNfcUid,
    era_status_snapshot: e.eraStatusSnapshot,
    sector: e.sector,
    task: e.task,
    entry_pressure_bar: e.entryPressureBar,
    exit_pressure_bar: e.exitPressureBar,
    status: e.status,
    entered_at: e.enteredAt,
    exited_at: e.exitedAt,
    observations: e.observations,
    recorded_by: e.recordedBy,
    updated_at: e.updatedAt || new Date().toISOString(),
  };
}

function fromDbEntry(row: Record<string, unknown>): AccessEntry {
  return {
    id: String(row.id),
    incidentId: String(row.incident_id ?? ''),
    volunteerId: row.volunteer_id ? String(row.volunteer_id) : null,
    volunteerName: String(row.volunteer_name ?? ''),
    volunteerRegistry: String(row.volunteer_registry ?? ''),
    volunteerCompany: String(row.volunteer_company ?? ''),
    volunteerNfcUid: String(row.volunteer_nfc_uid ?? ''),
    eraEquipmentId: row.era_equipment_id ? String(row.era_equipment_id) : null,
    eraInternalNumber: String(row.era_internal_number ?? ''),
    eraSerialNumber: String(row.era_serial_number ?? ''),
    eraNfcUid: String(row.era_nfc_uid ?? ''),
    eraStatusSnapshot: String(row.era_status_snapshot ?? ''),
    sector: String(row.sector ?? 'Sector Alfa'),
    task: String(row.task ?? ''),
    entryPressureBar:
      row.entry_pressure_bar === null || row.entry_pressure_bar === undefined
        ? null
        : Number(row.entry_pressure_bar),
    exitPressureBar:
      row.exit_pressure_bar === null || row.exit_pressure_bar === undefined
        ? null
        : Number(row.exit_pressure_bar),
    status: row.status === 'Fuera' ? 'Fuera' : 'Dentro',
    enteredAt: row.entered_at ? String(row.entered_at) : new Date().toISOString(),
    exitedAt: row.exited_at ? String(row.exited_at) : null,
    observations: String(row.observations ?? ''),
    recordedBy: String(row.recorded_by ?? ''),
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
    synced: true,
  };
}

function fromDbEraEquipment(row: Record<string, unknown>): EraEquipmentRef {
  return {
    id: String(row.id),
    type: String(row.type ?? ''),
    model: String(row.model ?? ''),
    serialNumber: String(row.serial_number ?? ''),
    internalNumber: String(row.internal_number ?? ''),
    nfcUids: Array.isArray(row.nfc_uids) ? row.nfc_uids.map(String) : [],
    status: (row.status as EraEquipmentRef['status']) ?? 'Por Revisar',
    location: String(row.location ?? ''),
    observations: String(row.observations ?? ''),
  };
}

export interface SyncResult {
  nextState: AccessAppState;
  pushed: number;
  pulledEra: number;
  eraWarning: string | null;
}

/**
 * Sincroniza la cola local (outbox) hacia las tablas access_* de Supabase
 * y luego descarga el estado actualizado + lectura opcional de solo lectura de era_equipment.
 */
export async function syncWithSupabase(state: AccessAppState): Promise<SyncResult> {
  const { cloudConfig } = state;
  if (!cloudConfig.enabled || !cloudConfig.supabaseUrl || !cloudConfig.supabaseAnonKey) {
    throw new Error('Configura la URL y Anon Key de Supabase en Ajustes.');
  }

  const supabase = getSupabaseClient(cloudConfig);
  let pushed = 0;

  // 1. Procesar cola FIFO (solo tablas access_*, nunca toca era_*)
  const remainingOutbox: SyncOutboxItem[] = [];
  for (let i = 0; i < state.outbox.length; i++) {
    const item = state.outbox[i];
    try {
      if (item.entity === 'volunteer') {
        const v = item.payload as Volunteer;
        if (item.operation === 'delete') {
          const { error } = await supabase
            .from('access_volunteers')
            .delete()
            .eq('id', v.id);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('access_volunteers')
            .upsert(toDbVolunteer(v), { onConflict: 'id' });
          if (error) throw error;
        }
      } else if (item.entity === 'incident') {
        const inc = item.payload as Incident;
        if (item.operation === 'delete') {
          const { error } = await supabase
            .from('access_incidents')
            .delete()
            .eq('id', inc.id);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('access_incidents')
            .upsert(toDbIncident(inc), { onConflict: 'id' });
          if (error) throw error;
        }
      } else if (item.entity === 'entry') {
        const entry = item.payload as AccessEntry;
        if (item.operation === 'delete') {
          const { error } = await supabase
            .from('access_entries')
            .delete()
            .eq('id', entry.id);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('access_entries')
            .upsert(toDbEntry(entry), { onConflict: 'id' });
          if (error) throw error;
        }
      }
      pushed += 1;
    } catch {
      remainingOutbox.push(...state.outbox.slice(i));
      break;
    }
  }

  if (remainingOutbox.length > 0) {
    throw new Error(
      `No se pudieron subir ${remainingOutbox.length} cambios pendientes. Se mantienen guardados offline.`,
    );
  }

  // 2. Descargar tablas access_*
  const [volRes, incRes, entRes] = await Promise.all([
    supabase.from('access_volunteers').select('*').order('full_name'),
    supabase
      .from('access_incidents')
      .select('*')
      .order('started_at', { ascending: false })
      .limit(100),
    supabase
      .from('access_entries')
      .select('*')
      .order('entered_at', { ascending: false })
      .limit(500),
  ]);

  if (volRes.error) throw volRes.error;
  if (incRes.error) throw incRes.error;
  if (entRes.error) throw entRes.error;

  // 3. Lectura opcional de solo lectura de era_equipment (Bitácora ERA)
  let nextEraCatalog = state.eraCatalog;
  let pulledEra = 0;
  let eraWarning: string | null = null;
  try {
    const eraRes = await supabase
      .from('era_equipment')
      .select('id,type,model,serial_number,internal_number,nfc_uids,status,location,observations');
    if (eraRes.error) {
      eraWarning = 'No se pudo leer era_equipment (verifica que la tabla exista y tenga permiso SELECT).';
    } else if (Array.isArray(eraRes.data)) {
      nextEraCatalog = eraRes.data.map((r) =>
        fromDbEraEquipment(r as Record<string, unknown>),
      );
      pulledEra = nextEraCatalog.length;
    }
  } catch {
    eraWarning = 'Catálogo ERA no disponible por el momento.';
  }

  const remoteIncidents = (incRes.data ?? []).map((r) =>
    fromDbIncident(r as Record<string, unknown>),
  );
  const stillExistsActive =
    state.activeIncidentId &&
    remoteIncidents.some((i) => i.id === state.activeIncidentId);
  const fallbackActive =
    remoteIncidents.find((i) => i.status === 'Activo')?.id ?? null;

  return {
    nextState: {
      ...state,
      volunteers: (volRes.data ?? []).map((r) =>
        fromDbVolunteer(r as Record<string, unknown>),
      ),
      eraCatalog: nextEraCatalog,
      incidents: remoteIncidents,
      activeIncidentId: stillExistsActive
        ? state.activeIncidentId
        : fallbackActive,
      entries: (entRes.data ?? []).map((r) =>
        fromDbEntry(r as Record<string, unknown>),
      ),
      outbox: [],
      cloudConfig: {
        ...cloudConfig,
        lastSyncAt: new Date().toISOString(),
        lastError: eraWarning,
      },
    },
    pushed,
    pulledEra,
    eraWarning,
  };
}
