export type IncidentStatus = 'Activo' | 'Cerrado';

export type AccessEntryStatus = 'Dentro' | 'Fuera';

export type EraStatus = 'Operativo' | 'No Operativo' | 'Por Revisar';

export type PressureUnit = 'psi' | 'bar';

export type RadioCheckStatus = 'Conforme' | 'Con problemas' | 'Sin respuesta';

export interface Volunteer {
  id: string;
  fullName: string;
  registryNumber: string;
  company: string;
  role: string;
  active: boolean;
  nfcUids: string[];
  notes: string;
  updatedAt: string;
}

/**
 * Copia local de solo lectura proveniente de public.era_equipment (Bitácora ERA).
 * Nunca se escribe ni modifica desde Control de Acceso.
 */
export interface EraEquipmentRef {
  id: string;
  type: string;
  model: string;
  serialNumber: string;
  internalNumber: string;
  nfcUids: string[];
  status: EraStatus;
  location: string;
  observations: string;
}

export interface RadioCheck {
  id: string;
  at: string;
  pressure: number | null;
  unit: PressureUnit;
  location: string;
  status: RadioCheckStatus;
  note: string;
  recordedBy: string;
}

export interface MaydayEvent {
  id: string;
  activatedAt: string;
  resolvedAt: string | null;
  status: 'Activo' | 'Resuelto';
  entryId: string | null;
  unitName: string;
  /** L — Localización */
  localization: string;
  /** U — Unidad y Compañía */
  unitAndCompany: string;
  /** N — Nombre(s) del personal en problemas */
  names: string;
  /** A — Aire remanente */
  airRemaining: string;
  /** A — Acciones que se realizan */
  actions: string;
  /** R — Recursos necesarios */
  resources: string;
  ritFrequency: string;
  notes: string;
}

export interface EvacuationEvent {
  id: string;
  activatedAt: string;
  endedAt: string | null;
  active: boolean;
  reason: string;
  initialInsideCount: number;
  initialInsideEntryIds: string[];
  notes: string;
}

export interface Incident {
  id: string;
  code: string;
  title: string;
  location: string;
  incidentType: string;
  status: IncidentStatus;
  commander: string;
  obac: string;
  safetyChief: string;
  companySafetyOfficer: string;
  radioFrequency: string;
  controlPost: string;
  pressureUnit: PressureUnit;
  radioCheckMinutes: number;
  warningMinutes: number;
  criticalMinutes: number;
  hasAccidentOrNovelty: boolean;
  noveltySummary: string;
  maydayEvents: MaydayEvent[];
  evacuationEvents: EvacuationEvent[];
  startedAt: string;
  closedAt: string | null;
  notes: string;
  updatedAt: string;
}

export interface AccessEntry {
  id: string;
  incidentId: string;
  volunteerId: string | null;
  volunteerName: string;
  volunteerRegistry: string;
  volunteerCompany: string;
  volunteerNfcUid: string;
  /** Unidad / grupo de trabajo (ej. A-1, ByR-1, Vent-1, RIT). */
  unitName: string;
  eraEquipmentId: string | null;
  eraInternalNumber: string;
  eraSerialNumber: string;
  eraNfcUid: string;
  eraStatusSnapshot: string;
  /** Etiqueta legible combinada (ej. "Lado 2 · Cuad. A · Piso 2"). */
  sector: string;
  sectorSide: string;
  sectorQuadrant: string;
  sectorFloor: string;
  task: string;
  eppVerified: boolean;
  radioVerified: boolean;
  pressureUnit: PressureUnit;
  entryPressure: number | null;
  lastPressure: number | null;
  lastPressureAt: string | null;
  exitPressure: number | null;
  /** Compatibilidad con columnas previas */
  entryPressureBar?: number | null;
  exitPressureBar?: number | null;
  radioChecks: RadioCheck[];
  lastRadioCheckAt: string | null;
  missedRadioCalls: number;
  status: AccessEntryStatus;
  enteredAt: string;
  exitedAt: string | null;
  observations: string;
  recordedBy: string;
  updatedAt: string;
  synced?: boolean;
}

export interface AppSettings {
  pressureUnit: PressureUnit;
  radioCheckMinutes: number;
  warningMinutes: number;
  criticalMinutes: number;
  requireEppCheck: boolean;
  soundEnabled: boolean;
  alertSoundEnabled: boolean;
  nfcDebounceSeconds: number;
  operatorName: string;
  companyName: string;
  defaultSide: string;
  defaultSector: string;
  defaultFrequency: string;
  defaultControlPost: string;
}

export interface CloudConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  enabled: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
}

export interface SyncOutboxItem {
  id: string;
  entity: 'volunteer' | 'incident' | 'entry';
  operation: 'upsert' | 'delete';
  payload: unknown;
  createdAt: string;
}

export interface AccessAppState {
  volunteers: Volunteer[];
  eraCatalog: EraEquipmentRef[];
  incidents: Incident[];
  activeIncidentId: string | null;
  entries: AccessEntry[];
  settings: AppSettings;
  cloudConfig: CloudConfig;
  outbox: SyncOutboxItem[];
}
