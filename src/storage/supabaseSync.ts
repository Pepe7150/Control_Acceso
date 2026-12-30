import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AccessAppState,
  AccessEntry,
  CloudConfig,
  EraEquipmentRef,
  EvacuationEvent,
  Incident,
  MaydayEvent,
  PressureUnit,
  RadioCheck,
  SyncOutboxItem,
  Volunteer,
} from '../types';
import { formatSectorLabel, normalizeSupabaseUrl } from '../utils/accessHelpers';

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
    commander: i.obac || i.commander,
    obac: i.obac,
    safety_chief: i.safetyChief,
    company_safety_officer: i.companySafetyOfficer,
    radio_frequency: i.radioFrequency,
    control_post: i.controlPost,
    pressure_unit: i.pressureUnit,
    radio_check_minutes: i.radioCheckMinutes,
    warning_minutes: i.warningMinutes,
    critical_minutes: i.criticalMinutes,
    has_accident_or_novelty: i.hasAccidentOrNovelty,
    novelty_summary: i.noveltySummary,
    mayday_events: i.maydayEvents ?? [],
    evacuation_events: i.evacuationEvents ?? [],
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
    incidentType: String(row.incident_type ?? '10-0-1 Casa habitación'),
    status: row.status === 'Cerrado' ? 'Cerrado' : 'Activo',
    commander: String(row.commander ?? ''),
    obac: String(row.obac ?? row.commander ?? ''),
    safetyChief: String(row.safety_chief ?? ''),
    companySafetyOfficer: String(row.company_safety_officer ?? ''),
    radioFrequency: String(row.radio_frequency ?? 'Frecuencia 1'),
    controlPost: String(row.control_post ?? 'Control de Acceso'),
    pressureUnit: (row.pressure_unit === 'bar' ? 'bar' : 'psi') as PressureUnit,
    radioCheckMinutes: Number(row.radio_check_minutes ?? 10),
    warningMinutes: Number(row.warning_minutes ?? 15),
    criticalMinutes: Number(row.critical_minutes ?? 20),
    hasAccidentOrNovelty: Boolean(row.has_accident_or_novelty),
    noveltySummary: String(row.novelty_summary ?? ''),
    maydayEvents: Array.isArray(row.mayday_events)
      ? (row.mayday_events as MaydayEvent[])
      : [],
    evacuationEvents: Array.isArray(row.evacuation_events)
      ? (row.evacuation_events as EvacuationEvent[])
      : [],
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
    unit_name: e.unitName,
    era_equipment_id: e.eraEquipmentId,
    era_internal_number: e.eraInternalNumber,
    era_serial_number: e.eraSerialNumber,
    era_nfc_uid: e.eraNfcUid,
    era_status_snapshot: e.eraStatusSnapshot,
    sector: e.sector,
    sector_side: e.sectorSide,
    sector_quadrant: e.sectorQuadrant,
    sector_floor: e.sectorFloor,
    task: e.task,
    epp_verified: e.eppVerified,
    radio_verified: e.radioVerified,
    pressure_unit: e.pressureUnit,
    entry_pressure: e.entryPressure,
    entry_pressure_bar: e.pressureUnit === 'bar' ? e.entryPressure : null,
    last_pressure: e.lastPressure,
    last_pressure_at: e.lastPressureAt,
    exit_pressure: e.exitPressure,
    exit_pressure_bar: e.pressureUnit === 'bar' ? e.exitPressure : null,
    radio_checks: e.radioChecks ?? [],
    last_radio_check_at: e.lastRadioCheckAt,
    missed_radio_calls: e.missedRadioCalls ?? 0,
    status: e.status,
    entered_at: e.enteredAt,
    exited_at: e.exitedAt,
    observations: e.observations,
    recorded_by: e.recordedBy,
    updated_at: e.updatedAt || new Date().toISOString(),
  };
}

function fromDbEntry(row: Record<string, unknown>): AccessEntry {
  const unit: PressureUnit = row.pressure_unit === 'bar' ? 'bar' : 'psi';
  const entryP =
    row.entry_pressure !== null && row.entry_pressure !== undefined
      ? Number(row.entry_pressure)
      : row.entry_pressure_bar !== null && row.entry_pressure_bar !== undefined
        ? Number(row.entry_pressure_bar)
        : null;
  const exitP =
    row.exit_pressure !== null && row.exit_pressure !== undefined
      ? Number(row.exit_pressure)
      : row.exit_pressure_bar !== null && row.exit_pressure_bar !== undefined
        ? Number(row.exit_pressure_bar)
        : null;
  const side = String(row.sector_side ?? 'Lado 1');
  const quadrant = String(row.sector_quadrant ?? '');
  const floor = String(row.sector_floor ?? '');

  return {
    id: String(row.id),
    incidentId: String(row.incident_id ?? ''),
    volunteerId: row.volunteer_id ? String(row.volunteer_id) : null,
    volunteerName: String(row.volunteer_name ?? ''),
    volunteerRegistry: String(row.volunteer_registry ?? ''),
    volunteerCompany: String(row.volunteer_company ?? ''),
    volunteerNfcUid: String(row.volunteer_nfc_uid ?? ''),
    unitName: String(row.unit_name ?? ''),
    eraEquipmentId: row.era_equipment_id ? String(row.era_equipment_id) : null,
    eraInternalNumber: String(row.era_internal_number ?? ''),
    eraSerialNumber: String(row.era_serial_number ?? ''),
    eraNfcUid: String(row.era_nfc_uid ?? ''),
    eraStatusSnapshot: String(row.era_status_snapshot ?? ''),
    sector: row.sector
      ? String(row.sector)
      : formatSectorLabel(side, quadrant, floor),
    sectorSide: side,
    sectorQuadrant: quadrant,
    sectorFloor: floor,
    task: String(row.task ?? ''),
    eppVerified: Boolean(row.epp_verified),
    radioVerified: Boolean(row.radio_verified),
    pressureUnit: unit,
    entryPressure: entryP,
    lastPressure:
      row.last_pressure !== null && row.last_pressure !== undefined
        ? Number(row.last_pressure)
        : entryP,
    lastPressureAt: row.last_pressure_at
      ? String(row.last_pressure_at)
      : row.entered_at
        ? String(row.entered_at)
        : null,
    exitPressure: exitP,
    radioChecks: Array.isArray(row.radio_checks)
      ? (row.radio_checks as RadioCheck[])
      : [],
    lastRadioCheckAt: row.last_radio_check_at
      ? String(row.last_radio_check_at)
      : null,
    missedRadioCalls: Number(row.missed_radio_calls ?? 0),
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

export async function syncWithSupabase(state: AccessAppState): Promise<SyncResult> {
  const { cloudConfig } = state;
  if (!cloudConfig.enabled || !cloudConfig.supabaseUrl || !cloudConfig.supabaseAnonKey) {
    throw new Error('Configura la URL y Anon Key de Supabase en Ajustes.');
  }

  const supabase = getSupabaseClient(cloudConfig);
  let pushed = 0;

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
