export type IncidentStatus = 'Activo' | 'Cerrado';

export type AccessEntryStatus = 'Dentro' | 'Fuera';

export type EraStatus = 'Operativo' | 'No Operativo' | 'Por Revisar';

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

export interface Incident {
  id: string;
  code: string;
  title: string;
  location: string;
  incidentType: string;
  status: IncidentStatus;
  commander: string;
  warningMinutes: number;
  criticalMinutes: number;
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
  eraEquipmentId: string | null;
  eraInternalNumber: string;
  eraSerialNumber: string;
  eraNfcUid: string;
  eraStatusSnapshot: string;
  sector: string;
  task: string;
  entryPressureBar: number | null;
  exitPressureBar: number | null;
  status: AccessEntryStatus;
  enteredAt: string;
  exitedAt: string | null;
  observations: string;
  recordedBy: string;
  updatedAt: string;
  synced?: boolean;
}

export interface AppSettings {
  warningMinutes: number;
  criticalMinutes: number;
  soundEnabled: boolean;
  alertSoundEnabled: boolean;
  nfcDebounceSeconds: number;
  operatorName: string;
  companyName: string;
  defaultSector: string;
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
