import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  buildDefaultState,
  loadAppState,
  saveAppState,
} from '../storage/localDb';
import { syncWithSupabase } from '../storage/supabaseSync';
import type {
  AccessAppState,
  AccessEntry,
  AppSettings,
  CloudConfig,
  EraEquipmentRef,
  EvacuationEvent,
  Incident,
  MaydayEvent,
  PressureUnit,
  RadioCheck,
  RadioCheckStatus,
  SyncOutboxItem,
  Volunteer,
} from '../types';
import {
  formatSectorLabel,
  generateId,
  normalizeNfcUid,
} from '../utils/accessHelpers';
import {
  playEntryBeep,
  playExitBeep,
  playTimerAlertBeep,
  playWarningBeep,
} from '../utils/scanSound';

export interface CreateIncidentInput {
  code: string;
  title: string;
  location: string;
  incidentType: string;
  obac: string;
  safetyChief?: string;
  companySafetyOfficer?: string;
  radioFrequency?: string;
  controlPost?: string;
  notes?: string;
}

export interface RegisterEntryInput {
  volunteer: Volunteer | null;
  volunteerName: string;
  volunteerRegistry?: string;
  volunteerCompany?: string;
  volunteerNfcUid?: string;
  unitName?: string;
  era?: EraEquipmentRef | null;
  eraNfcUid?: string;
  sectorSide: string;
  sectorQuadrant?: string;
  sectorFloor?: string;
  task: string;
  eppVerified: boolean;
  radioVerified: boolean;
  entryPressure?: number | null;
  observations?: string;
}

export interface RegisterExitInput {
  entryId: string;
  exitPressure?: number | null;
  observations?: string;
}

export interface RecordRadioCheckInput {
  entryIds: string[];
  pressure: number | null;
  location?: string;
  status: RadioCheckStatus;
  note?: string;
}

export interface TriggerMaydayInput {
  entryId?: string | null;
  unitName?: string;
  localization: string;
  unitAndCompany: string;
  names: string;
  airRemaining: string;
  actions: string;
  resources: string;
  ritFrequency: string;
  notes?: string;
}

export interface AccessContextValue {
  state: AccessAppState;
  loaded: boolean;
  isOnline: boolean;
  syncing: boolean;
  syncMessage: string | null;
  activeIncident: Incident | null;
  activeEntries: AccessEntry[];
  insideEntries: AccessEntry[];
  activeMaydays: MaydayEvent[];
  activeEvacuation: EvacuationEvent | null;
  createIncident: (input: CreateIncidentInput) => Incident;
  selectIncident: (id: string | null) => void;
  updateIncident: (incident: Incident) => void;
  closeIncident: (id: string, notes?: string) => void;
  reopenIncident: (id: string) => void;
  registerEntry: (input: RegisterEntryInput) => AccessEntry | null;
  registerExit: (input: RegisterExitInput) => void;
  registerUnitExit: (entryIds: string[], exitPressure?: number | null, observations?: string) => void;
  recordRadioCheck: (input: RecordRadioCheckInput) => void;
  triggerMayday: (input: TriggerMaydayInput) => void;
  resolveMayday: (maydayId: string, notes?: string) => void;
  startEvacuation: (reason?: string) => void;
  endEvacuation: (notes?: string) => void;
  updateEntryDetails: (
    entryId: string,
    patch: Partial<
      Pick<
        AccessEntry,
        | 'unitName'
        | 'sector'
        | 'sectorSide'
        | 'sectorQuadrant'
        | 'sectorFloor'
        | 'task'
        | 'observations'
        | 'entryPressure'
        | 'exitPressure'
        | 'lastPressure'
      >
    >,
  ) => void;
  upsertVolunteer: (
    volunteer: Omit<Volunteer, 'id' | 'updatedAt'> & { id?: string },
  ) => Volunteer;
  deleteVolunteer: (id: string) => void;
  linkNfcToVolunteer: (
    volunteerId: string,
    rawUid: string,
  ) => { ok: boolean; message: string };
  unlinkNfcFromVolunteer: (volunteerId: string, rawUid: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  updateCloudConfig: (patch: Partial<CloudConfig>) => void;
  triggerSync: () => Promise<void>;
  importStateJson: (raw: AccessAppState) => void;
}

const AccessContext = createContext<AccessContextValue | null>(null);

function makeOutboxItem(
  entity: SyncOutboxItem['entity'],
  operation: SyncOutboxItem['operation'],
  payload: unknown,
): SyncOutboxItem {
  return {
    id: generateId('obx'),
    entity,
    operation,
    payload,
    createdAt: new Date().toISOString(),
  };
}

function makeAutoIncident(state: AccessAppState, now: string): Incident {
  const s = state.settings;
  return {
    id: generateId('inc'),
    code: 'RÁPIDO',
    title: `Modo rápido ${new Date().toLocaleDateString('es-CL')}`,
    location: '',
    incidentType: '10-0-1 Casa habitación',
    status: 'Activo',
    commander: s.operatorName,
    obac: s.operatorName,
    safetyChief: '',
    companySafetyOfficer: s.operatorName,
    radioFrequency: s.defaultFrequency,
    controlPost: s.defaultControlPost,
    pressureUnit: s.pressureUnit,
    radioCheckMinutes: s.radioCheckMinutes,
    warningMinutes: s.warningMinutes,
    criticalMinutes: s.criticalMinutes,
    hasAccidentOrNovelty: false,
    noveltySummary: '',
    maydayEvents: [],
    evacuationEvents: [],
    startedAt: now,
    closedAt: null,
    notes: 'Incidente creado automáticamente al registrar el primer ingreso.',
    updatedAt: now,
  };
}

export const AccessProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [state, setState] = useState<AccessAppState>(buildDefaultState);
  const [loaded, setLoaded] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    void loadAppState().then((initial) => {
      setState(initial);
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!loaded) return;
    void saveAppState(state);
  }, [state, loaded]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const triggerSync = useCallback(async () => {
    if (syncing) return;
    const current = stateRef.current;
    if (!current.cloudConfig.enabled) {
      setSyncMessage('Modo local activo. Configura Supabase en Ajustes para sincronizar.');
      return;
    }
    if (!navigator.onLine) {
      setSyncMessage('Sin conexión. Los registros siguen guardados en la tablet.');
      return;
    }
    setSyncing(true);
    setSyncMessage('Sincronizando con Supabase...');
    try {
      const res = await syncWithSupabase(current);
      setState(res.nextState);
      setSyncMessage(
        res.eraWarning
          ? `Sincronizado (${res.pushed} subidos). Aviso: ${res.eraWarning}`
          : `Sincronizado (${res.pushed} subidos, ${res.pulledEra} equipos ERA leídos).`,
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Error al sincronizar con Supabase.';
      setState((prev) => ({
        ...prev,
        cloudConfig: { ...prev.cloudConfig, lastError: msg },
      }));
      setSyncMessage(msg);
    } finally {
      setSyncing(false);
    }
  }, [syncing]);

  const createIncident = useCallback((input: CreateIncidentInput): Incident => {
    const now = new Date().toISOString();
    const s = stateRef.current.settings;
    const inc: Incident = {
      id: generateId('inc'),
      code: input.code.trim(),
      title: input.title.trim() || input.incidentType,
      location: input.location.trim(),
      incidentType: input.incidentType,
      status: 'Activo',
      commander: input.obac.trim(),
      obac: input.obac.trim(),
      safetyChief: (input.safetyChief ?? '').trim(),
      companySafetyOfficer: (input.companySafetyOfficer ?? s.operatorName).trim(),
      radioFrequency: input.radioFrequency || s.defaultFrequency,
      controlPost: input.controlPost || s.defaultControlPost,
      pressureUnit: s.pressureUnit,
      radioCheckMinutes: s.radioCheckMinutes,
      warningMinutes: s.warningMinutes,
      criticalMinutes: s.criticalMinutes,
      hasAccidentOrNovelty: false,
      noveltySummary: '',
      maydayEvents: [],
      evacuationEvents: [],
      startedAt: now,
      closedAt: null,
      notes: (input.notes ?? '').trim(),
      updatedAt: now,
    };
    setState((prev) => ({
      ...prev,
      incidents: [inc, ...prev.incidents],
      activeIncidentId: inc.id,
      outbox: [...prev.outbox, makeOutboxItem('incident', 'upsert', inc)],
    }));
    return inc;
  }, []);

  const selectIncident = useCallback((id: string | null) => {
    setState((prev) => ({ ...prev, activeIncidentId: id }));
  }, []);

  const updateIncident = useCallback((incident: Incident) => {
    const updated: Incident = {
      ...incident,
      commander: incident.obac || incident.commander,
      updatedAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      incidents: prev.incidents.map((i) => (i.id === updated.id ? updated : i)),
      outbox: [...prev.outbox, makeOutboxItem('incident', 'upsert', updated)],
    }));
  }, []);

  const closeIncident = useCallback((id: string, notes?: string) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const target = prev.incidents.find((i) => i.id === id);
      if (!target) return prev;
      const updated: Incident = {
        ...target,
        status: 'Cerrado',
        closedAt: now,
        notes: notes !== undefined ? notes : target.notes,
        evacuationEvents: target.evacuationEvents.map((ev) =>
          ev.active ? { ...ev, active: false, endedAt: now } : ev,
        ),
        updatedAt: now,
      };
      const closedEntries: AccessEntry[] = [];
      const nextEntries = prev.entries.map((e) => {
        if (e.incidentId === id && e.status === 'Dentro') {
          const ce: AccessEntry = {
            ...e,
            status: 'Fuera',
            exitedAt: now,
            observations: e.observations
              ? `${e.observations} | Egreso por cierre de incidente`
              : 'Egreso por cierre de incidente',
            updatedAt: now,
            synced: false,
          };
          closedEntries.push(ce);
          return ce;
        }
        return e;
      });
      return {
        ...prev,
        incidents: prev.incidents.map((i) => (i.id === id ? updated : i)),
        entries: nextEntries,
        outbox: [
          ...prev.outbox,
          makeOutboxItem('incident', 'upsert', updated),
          ...closedEntries.map((ce) => makeOutboxItem('entry', 'upsert', ce)),
        ],
      };
    });
  }, []);

  const reopenIncident = useCallback((id: string) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const target = prev.incidents.find((i) => i.id === id);
      if (!target) return prev;
      const updated: Incident = {
        ...target,
        status: 'Activo',
        closedAt: null,
        updatedAt: now,
      };
      return {
        ...prev,
        incidents: prev.incidents.map((i) => (i.id === id ? updated : i)),
        activeIncidentId: id,
        outbox: [...prev.outbox, makeOutboxItem('incident', 'upsert', updated)],
      };
    });
  }, []);

  const registerEntry = useCallback(
    (input: RegisterEntryInput): AccessEntry | null => {
      const current = stateRef.current;
      let incId = current.activeIncidentId;
      let autoCreatedIncident: Incident | null = null;
      const now = new Date().toISOString();

      if (!incId) {
        autoCreatedIncident = makeAutoIncident(current, now);
        incId = autoCreatedIncident.id;
      }

      const activeInc = current.incidents.find((i) => i.id === incId);
      const unit: PressureUnit =
        activeInc?.pressureUnit ?? current.settings.pressureUnit;
      const side = input.sectorSide.trim() || current.settings.defaultSide;
      const quadrant = (input.sectorQuadrant ?? '').trim();
      const floor = (input.sectorFloor ?? '').trim();
      const pressure =
        input.entryPressure === undefined || input.entryPressure === null
          ? null
          : input.entryPressure;

      const entry: AccessEntry = {
        id: generateId('ent'),
        incidentId: incId,
        volunteerId: input.volunteer?.id ?? null,
        volunteerName: (
          input.volunteer?.fullName ||
          input.volunteerName ||
          'Voluntario sin nombre'
        ).trim(),
        volunteerRegistry: (
          input.volunteer?.registryNumber ||
          input.volunteerRegistry ||
          ''
        ).trim(),
        volunteerCompany: (
          input.volunteer?.company ||
          input.volunteerCompany ||
          current.settings.companyName
        ).trim(),
        volunteerNfcUid: normalizeNfcUid(input.volunteerNfcUid ?? ''),
        unitName: (input.unitName ?? '').trim(),
        eraEquipmentId: input.era?.id ?? null,
        eraInternalNumber: input.era?.internalNumber ?? '',
        eraSerialNumber: input.era?.serialNumber ?? '',
        eraNfcUid: normalizeNfcUid(input.eraNfcUid ?? ''),
        eraStatusSnapshot: input.era?.status ?? '',
        sector: formatSectorLabel(side, quadrant, floor),
        sectorSide: side,
        sectorQuadrant: quadrant,
        sectorFloor: floor,
        task: input.task.trim(),
        eppVerified: input.eppVerified,
        radioVerified: input.radioVerified,
        pressureUnit: unit,
        entryPressure: pressure,
        lastPressure: pressure,
        lastPressureAt: pressure !== null ? now : null,
        exitPressure: null,
        radioChecks: [],
        lastRadioCheckAt: now,
        missedRadioCalls: 0,
        status: 'Dentro',
        enteredAt: now,
        exitedAt: null,
        observations: (input.observations ?? '').trim(),
        recordedBy: current.settings.operatorName,
        updatedAt: now,
        synced: false,
      };

      setState((prev) => ({
        ...prev,
        incidents: autoCreatedIncident
          ? [autoCreatedIncident, ...prev.incidents]
          : prev.incidents,
        activeIncidentId: autoCreatedIncident
          ? autoCreatedIncident.id
          : prev.activeIncidentId,
        entries: [entry, ...prev.entries],
        outbox: [
          ...prev.outbox,
          ...(autoCreatedIncident
            ? [makeOutboxItem('incident', 'upsert', autoCreatedIncident)]
            : []),
          makeOutboxItem('entry', 'upsert', entry),
        ],
      }));

      if (current.settings.soundEnabled) playEntryBeep();
      if (navigator.vibrate) navigator.vibrate(90);
      return entry;
    },
    [],
  );

  const registerExit = useCallback((input: RegisterExitInput) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const target = prev.entries.find((e) => e.id === input.entryId);
      if (!target) return prev;
      const updated: AccessEntry = {
        ...target,
        status: 'Fuera',
        exitedAt: now,
        exitPressure:
          input.exitPressure === undefined ? target.exitPressure : input.exitPressure,
        lastPressure:
          input.exitPressure !== undefined && input.exitPressure !== null
            ? input.exitPressure
            : target.lastPressure,
        lastPressureAt:
          input.exitPressure !== undefined && input.exitPressure !== null
            ? now
            : target.lastPressureAt,
        observations:
          input.observations !== undefined
            ? input.observations.trim()
            : target.observations,
        updatedAt: now,
        synced: false,
      };
      return {
        ...prev,
        entries: prev.entries.map((e) => (e.id === updated.id ? updated : e)),
        outbox: [...prev.outbox, makeOutboxItem('entry', 'upsert', updated)],
      };
    });
    if (stateRef.current.settings.soundEnabled) playExitBeep();
    if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
  }, []);

  const registerUnitExit = useCallback(
    (entryIds: string[], exitPressure?: number | null, observations?: string) => {
      if (entryIds.length === 0) return;
      const now = new Date().toISOString();
      const idSet = new Set(entryIds);
      setState((prev) => {
        const updatedList: AccessEntry[] = [];
        const nextEntries = prev.entries.map((e) => {
          if (!idSet.has(e.id) || e.status !== 'Dentro') return e;
          const updated: AccessEntry = {
            ...e,
            status: 'Fuera',
            exitedAt: now,
            exitPressure:
              exitPressure !== undefined ? exitPressure : e.exitPressure,
            observations:
              observations?.trim()
                ? e.observations
                  ? `${e.observations} | ${observations.trim()}`
                  : observations.trim()
                : e.observations,
            updatedAt: now,
            synced: false,
          };
          updatedList.push(updated);
          return updated;
        });
        return {
          ...prev,
          entries: nextEntries,
          outbox: [
            ...prev.outbox,
            ...updatedList.map((u) => makeOutboxItem('entry', 'upsert', u)),
          ],
        };
      });
      if (stateRef.current.settings.soundEnabled) playExitBeep();
      if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
    },
    [],
  );

  const recordRadioCheck = useCallback((input: RecordRadioCheckInput) => {
    if (input.entryIds.length === 0) return;
    const now = new Date().toISOString();
    const idSet = new Set(input.entryIds);
    const operator = stateRef.current.settings.operatorName;

    setState((prev) => {
      const updatedList: AccessEntry[] = [];
      const nextEntries = prev.entries.map((e) => {
        if (!idSet.has(e.id)) return e;
        const check: RadioCheck = {
          id: generateId('rad'),
          at: now,
          pressure: input.pressure,
          unit: e.pressureUnit,
          location: (input.location ?? e.sector).trim(),
          status: input.status,
          note: (input.note ?? '').trim(),
          recordedBy: operator,
        };
        const missed =
          input.status === 'Sin respuesta' ? e.missedRadioCalls + 1 : 0;
        const updated: AccessEntry = {
          ...e,
          sector: input.location?.trim() ? input.location.trim() : e.sector,
          lastPressure: input.pressure !== null ? input.pressure : e.lastPressure,
          lastPressureAt: input.pressure !== null ? now : e.lastPressureAt,
          radioChecks: [...e.radioChecks, check],
          lastRadioCheckAt:
            input.status === 'Sin respuesta' ? e.lastRadioCheckAt : now,
          missedRadioCalls: missed,
          updatedAt: now,
          synced: false,
        };
        updatedList.push(updated);
        return updated;
      });
      return {
        ...prev,
        entries: nextEntries,
        outbox: [
          ...prev.outbox,
          ...updatedList.map((u) => makeOutboxItem('entry', 'upsert', u)),
        ],
      };
    });

    if (stateRef.current.settings.soundEnabled) {
      if (input.status === 'Conforme') playEntryBeep();
      else playWarningBeep();
    }
  }, []);

  const triggerMayday = useCallback((input: TriggerMaydayInput) => {
    const current = stateRef.current;
    const incId = current.activeIncidentId;
    if (!incId) return;
    const now = new Date().toISOString();
    const mayday: MaydayEvent = {
      id: generateId('may'),
      activatedAt: now,
      resolvedAt: null,
      status: 'Activo',
      entryId: input.entryId ?? null,
      unitName: (input.unitName ?? '').trim(),
      localization: input.localization.trim(),
      unitAndCompany: input.unitAndCompany.trim(),
      names: input.names.trim(),
      airRemaining: input.airRemaining.trim(),
      actions: input.actions.trim(),
      resources: input.resources.trim(),
      ritFrequency: input.ritFrequency.trim(),
      notes: (input.notes ?? '').trim(),
    };

    setState((prev) => {
      const target = prev.incidents.find((i) => i.id === incId);
      if (!target) return prev;
      const updated: Incident = {
        ...target,
        hasAccidentOrNovelty: true,
        noveltySummary: target.noveltySummary
          ? `${target.noveltySummary} | MAYDAY ${mayday.names || mayday.unitAndCompany}`
          : `MAYDAY ${mayday.names || mayday.unitAndCompany}`,
        maydayEvents: [mayday, ...target.maydayEvents],
        updatedAt: now,
      };
      return {
        ...prev,
        incidents: prev.incidents.map((i) => (i.id === updated.id ? updated : i)),
        outbox: [...prev.outbox, makeOutboxItem('incident', 'upsert', updated)],
      };
    });

    if (current.settings.alertSoundEnabled) {
      playTimerAlertBeep(true);
    }
    if (navigator.vibrate) {
      navigator.vibrate([400, 150, 400, 150, 400]);
    }
  }, []);

  const resolveMayday = useCallback((maydayId: string, notes?: string) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const incId = prev.activeIncidentId;
      if (!incId) return prev;
      const target = prev.incidents.find((i) => i.id === incId);
      if (!target) return prev;
      const updated: Incident = {
        ...target,
        maydayEvents: target.maydayEvents.map((m) =>
          m.id === maydayId
            ? {
                ...m,
                status: 'Resuelto' as const,
                resolvedAt: now,
                notes: notes !== undefined ? notes : m.notes,
              }
            : m,
        ),
        updatedAt: now,
      };
      return {
        ...prev,
        incidents: prev.incidents.map((i) => (i.id === updated.id ? updated : i)),
        outbox: [...prev.outbox, makeOutboxItem('incident', 'upsert', updated)],
      };
    });
  }, []);

  const startEvacuation = useCallback((reason = 'Señal de Evacuación de Emergencia (SEE)') => {
    const current = stateRef.current;
    const incId = current.activeIncidentId;
    if (!incId) return;
    const now = new Date().toISOString();
    const insideIds = current.entries
      .filter((e) => e.incidentId === incId && e.status === 'Dentro')
      .map((e) => e.id);

    const ev: EvacuationEvent = {
      id: generateId('see'),
      activatedAt: now,
      endedAt: null,
      active: true,
      reason: reason.trim() || 'SEE',
      initialInsideCount: insideIds.length,
      initialInsideEntryIds: insideIds,
      notes: '',
    };

    setState((prev) => {
      const target = prev.incidents.find((i) => i.id === incId);
      if (!target) return prev;
      const updated: Incident = {
        ...target,
        hasAccidentOrNovelty: true,
        evacuationEvents: [
          ev,
          ...target.evacuationEvents.map((x) =>
            x.active ? { ...x, active: false, endedAt: now } : x,
          ),
        ],
        updatedAt: now,
      };
      return {
        ...prev,
        incidents: prev.incidents.map((i) => (i.id === updated.id ? updated : i)),
        outbox: [...prev.outbox, makeOutboxItem('incident', 'upsert', updated)],
      };
    });

    if (current.settings.alertSoundEnabled) {
      playTimerAlertBeep(true);
    }
    if (navigator.vibrate) {
      navigator.vibrate([500, 150, 500, 150, 500]);
    }
  }, []);

  const endEvacuation = useCallback((notes?: string) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const incId = prev.activeIncidentId;
      if (!incId) return prev;
      const target = prev.incidents.find((i) => i.id === incId);
      if (!target) return prev;
      const updated: Incident = {
        ...target,
        evacuationEvents: target.evacuationEvents.map((x) =>
          x.active
            ? {
                ...x,
                active: false,
                endedAt: now,
                notes: notes !== undefined ? notes : x.notes,
              }
            : x,
        ),
        updatedAt: now,
      };
      return {
        ...prev,
        incidents: prev.incidents.map((i) => (i.id === updated.id ? updated : i)),
        outbox: [...prev.outbox, makeOutboxItem('incident', 'upsert', updated)],
      };
    });
  }, []);

  const updateEntryDetails = useCallback(
    (
      entryId: string,
      patch: Partial<
        Pick<
          AccessEntry,
          | 'unitName'
          | 'sector'
          | 'sectorSide'
          | 'sectorQuadrant'
          | 'sectorFloor'
          | 'task'
          | 'observations'
          | 'entryPressure'
          | 'exitPressure'
          | 'lastPressure'
        >
      >,
    ) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const target = prev.entries.find((e) => e.id === entryId);
        if (!target) return prev;
        const side = patch.sectorSide ?? target.sectorSide;
        const quad = patch.sectorQuadrant ?? target.sectorQuadrant;
        const floor = patch.sectorFloor ?? target.sectorFloor;
        const updated: AccessEntry = {
          ...target,
          ...patch,
          sector:
            patch.sector ??
            (patch.sectorSide !== undefined ||
            patch.sectorQuadrant !== undefined ||
            patch.sectorFloor !== undefined
              ? formatSectorLabel(side, quad, floor)
              : target.sector),
          updatedAt: now,
          synced: false,
        };
        return {
          ...prev,
          entries: prev.entries.map((e) => (e.id === updated.id ? updated : e)),
          outbox: [...prev.outbox, makeOutboxItem('entry', 'upsert', updated)],
        };
      });
    },
    [],
  );

  const upsertVolunteer = useCallback(
    (
      input: Omit<Volunteer, 'id' | 'updatedAt'> & { id?: string },
    ): Volunteer => {
      const now = new Date().toISOString();
      const normalizedUids = Array.from(
        new Set(input.nfcUids.map(normalizeNfcUid).filter(Boolean)),
      );
      const vol: Volunteer = {
        id: input.id ?? generateId('vol'),
        fullName: input.fullName.trim(),
        registryNumber: input.registryNumber.trim(),
        company: input.company.trim() || 'Séptima Compañía',
        role: input.role.trim() || 'Voluntario',
        active: input.active,
        nfcUids: normalizedUids,
        notes: input.notes.trim(),
        updatedAt: now,
      };
      setState((prev) => {
        const exists = prev.volunteers.some((v) => v.id === vol.id);
        return {
          ...prev,
          volunteers: exists
            ? prev.volunteers.map((v) => (v.id === vol.id ? vol : v))
            : [...prev.volunteers, vol].sort((a, b) =>
                a.fullName.localeCompare(b.fullName),
              ),
          outbox: [...prev.outbox, makeOutboxItem('volunteer', 'upsert', vol)],
        };
      });
      return vol;
    },
    [],
  );

  const deleteVolunteer = useCallback((id: string) => {
    setState((prev) => {
      const target = prev.volunteers.find((v) => v.id === id);
      if (!target) return prev;
      return {
        ...prev,
        volunteers: prev.volunteers.filter((v) => v.id !== id),
        outbox: [...prev.outbox, makeOutboxItem('volunteer', 'delete', target)],
      };
    });
  }, []);

  const linkNfcToVolunteer = useCallback(
    (volunteerId: string, rawUid: string): { ok: boolean; message: string } => {
      const uid = normalizeNfcUid(rawUid);
      if (!uid) return { ok: false, message: 'UID NFC inválido.' };
      const current = stateRef.current;
      const existingOwner = current.volunteers.find((v) =>
        v.nfcUids.some((u) => normalizeNfcUid(u) === uid),
      );
      if (existingOwner && existingOwner.id !== volunteerId) {
        return {
          ok: false,
          message: `Este tag ya está asignado a ${existingOwner.fullName}.`,
        };
      }
      const target = current.volunteers.find((v) => v.id === volunteerId);
      if (!target) {
        return { ok: false, message: 'Voluntario no encontrado.' };
      }
      if (target.nfcUids.some((u) => normalizeNfcUid(u) === uid)) {
        return { ok: true, message: `El tag ya pertenecía a ${target.fullName}.` };
      }
      const updated: Volunteer = {
        ...target,
        nfcUids: [...target.nfcUids, uid],
        updatedAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        volunteers: prev.volunteers.map((v) =>
          v.id === updated.id ? updated : v,
        ),
        outbox: [...prev.outbox, makeOutboxItem('volunteer', 'upsert', updated)],
      }));
      return { ok: true, message: `Tag NFC vinculado a ${target.fullName}.` };
    },
    [],
  );

  const unlinkNfcFromVolunteer = useCallback(
    (volunteerId: string, rawUid: string) => {
      const uid = normalizeNfcUid(rawUid);
      setState((prev) => {
        const target = prev.volunteers.find((v) => v.id === volunteerId);
        if (!target) return prev;
        const updated: Volunteer = {
          ...target,
          nfcUids: target.nfcUids.filter((u) => normalizeNfcUid(u) !== uid),
          updatedAt: new Date().toISOString(),
        };
        return {
          ...prev,
          volunteers: prev.volunteers.map((v) =>
            v.id === updated.id ? updated : v,
          ),
          outbox: [...prev.outbox, makeOutboxItem('volunteer', 'upsert', updated)],
        };
      });
    },
    [],
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setState((prev) => {
      const nextSettings: AppSettings = { ...prev.settings, ...patch };
      const warn = Math.max(1, Math.min(120, Math.round(nextSettings.warningMinutes)));
      const crit = Math.max(warn + 1, Math.min(180, Math.round(nextSettings.criticalMinutes)));
      const radio = Math.max(1, Math.min(60, Math.round(nextSettings.radioCheckMinutes)));
      nextSettings.warningMinutes = warn;
      nextSettings.criticalMinutes = crit;
      nextSettings.radioCheckMinutes = radio;
      nextSettings.nfcDebounceSeconds = Math.max(
        1,
        Math.min(15, Math.round(nextSettings.nfcDebounceSeconds)),
      );
      let nextIncidents = prev.incidents;
      let nextOutbox = prev.outbox;
      if (
        prev.activeIncidentId &&
        (patch.warningMinutes !== undefined ||
          patch.criticalMinutes !== undefined ||
          patch.radioCheckMinutes !== undefined ||
          patch.pressureUnit !== undefined)
      ) {
        const active = prev.incidents.find((i) => i.id === prev.activeIncidentId);
        if (active && active.status === 'Activo') {
          const updatedInc: Incident = {
            ...active,
            warningMinutes: warn,
            criticalMinutes: crit,
            radioCheckMinutes: radio,
            pressureUnit: nextSettings.pressureUnit,
            updatedAt: new Date().toISOString(),
          };
          nextIncidents = prev.incidents.map((i) =>
            i.id === updatedInc.id ? updatedInc : i,
          );
          nextOutbox = [
            ...prev.outbox,
            makeOutboxItem('incident', 'upsert', updatedInc),
          ];
        }
      }
      return {
        ...prev,
        settings: nextSettings,
        incidents: nextIncidents,
        outbox: nextOutbox,
      };
    });
  }, []);

  const updateCloudConfig = useCallback((patch: Partial<CloudConfig>) => {
    setState((prev) => ({
      ...prev,
      cloudConfig: { ...prev.cloudConfig, ...patch },
    }));
  }, []);

  const importStateJson = useCallback((raw: AccessAppState) => {
    setState((prev) => ({
      ...prev,
      ...raw,
      settings: { ...prev.settings, ...(raw.settings ?? {}) },
      cloudConfig: { ...prev.cloudConfig, ...(raw.cloudConfig ?? {}) },
    }));
  }, []);

  const activeIncident = useMemo(
    () => state.incidents.find((i) => i.id === state.activeIncidentId) ?? null,
    [state.incidents, state.activeIncidentId],
  );

  const activeEntries = useMemo(
    () =>
      state.activeIncidentId
        ? state.entries.filter((e) => e.incidentId === state.activeIncidentId)
        : [],
    [state.entries, state.activeIncidentId],
  );

  const insideEntries = useMemo(
    () =>
      activeEntries
        .filter((e) => e.status === 'Dentro')
        .sort((a, b) => a.enteredAt.localeCompare(b.enteredAt)),
    [activeEntries],
  );

  const activeMaydays = useMemo(
    () => activeIncident?.maydayEvents.filter((m) => m.status === 'Activo') ?? [],
    [activeIncident],
  );

  const activeEvacuation = useMemo(
    () => activeIncident?.evacuationEvents.find((ev) => ev.active) ?? null,
    [activeIncident],
  );

  const value = useMemo<AccessContextValue>(
    () => ({
      state,
      loaded,
      isOnline,
      syncing,
      syncMessage,
      activeIncident,
      activeEntries,
      insideEntries,
      activeMaydays,
      activeEvacuation,
      createIncident,
      selectIncident,
      updateIncident,
      closeIncident,
      reopenIncident,
      registerEntry,
      registerExit,
      registerUnitExit,
      recordRadioCheck,
      triggerMayday,
      resolveMayday,
      startEvacuation,
      endEvacuation,
      updateEntryDetails,
      upsertVolunteer,
      deleteVolunteer,
      linkNfcToVolunteer,
      unlinkNfcFromVolunteer,
      updateSettings,
      updateCloudConfig,
      triggerSync,
      importStateJson,
    }),
    [
      state,
      loaded,
      isOnline,
      syncing,
      syncMessage,
      activeIncident,
      activeEntries,
      insideEntries,
      activeMaydays,
      activeEvacuation,
      createIncident,
      selectIncident,
      updateIncident,
      closeIncident,
      reopenIncident,
      registerEntry,
      registerExit,
      registerUnitExit,
      recordRadioCheck,
      triggerMayday,
      resolveMayday,
      startEvacuation,
      endEvacuation,
      updateEntryDetails,
      upsertVolunteer,
      deleteVolunteer,
      linkNfcToVolunteer,
      unlinkNfcFromVolunteer,
      updateSettings,
      updateCloudConfig,
      triggerSync,
      importStateJson,
    ],
  );

  return (
    <AccessContext.Provider value={value}>{children}</AccessContext.Provider>
  );
};

export function useAccess(): AccessContextValue {
  const ctx = useContext(AccessContext);
  if (!ctx) throw new Error('useAccess must be used inside AccessProvider');
  return ctx;
}
