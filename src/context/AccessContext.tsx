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
  Incident,
  SyncOutboxItem,
  Volunteer,
} from '../types';
import { generateId, normalizeNfcUid } from '../utils/accessHelpers';
import { playEntryBeep, playExitBeep } from '../utils/scanSound';

export interface CreateIncidentInput {
  code: string;
  title: string;
  location: string;
  incidentType: string;
  commander: string;
  notes?: string;
}

export interface RegisterEntryInput {
  volunteer: Volunteer | null;
  volunteerName: string;
  volunteerRegistry?: string;
  volunteerCompany?: string;
  volunteerNfcUid?: string;
  era?: EraEquipmentRef | null;
  eraNfcUid?: string;
  sector: string;
  task: string;
  entryPressureBar?: number | null;
  observations?: string;
}

export interface RegisterExitInput {
  entryId: string;
  exitPressureBar?: number | null;
  observations?: string;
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
  createIncident: (input: CreateIncidentInput) => Incident;
  selectIncident: (id: string | null) => void;
  updateIncident: (incident: Incident) => void;
  closeIncident: (id: string, notes?: string) => void;
  reopenIncident: (id: string) => void;
  registerEntry: (input: RegisterEntryInput) => AccessEntry | null;
  registerExit: (input: RegisterExitInput) => void;
  updateEntryDetails: (
    entryId: string,
    patch: Partial<
      Pick<
        AccessEntry,
        'sector' | 'task' | 'observations' | 'entryPressureBar' | 'exitPressureBar'
      >
    >,
  ) => void;
  upsertVolunteer: (
    volunteer: Omit<Volunteer, 'id' | 'updatedAt'> & { id?: string },
  ) => Volunteer;
  deleteVolunteer: (id: string) => void;
  linkNfcToVolunteer: (volunteerId: string, rawUid: string) => { ok: boolean; message: string };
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
      title: input.title.trim() || 'Emergencia sin título',
      location: input.location.trim(),
      incidentType: input.incidentType,
      status: 'Activo',
      commander: input.commander.trim(),
      warningMinutes: s.warningMinutes,
      criticalMinutes: s.criticalMinutes,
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
        updatedAt: now,
      };
      // Cerrar automáticamente cualquier entrada que aún siguiera abierta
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

  const registerEntry = useCallback((input: RegisterEntryInput): AccessEntry | null => {
    const current = stateRef.current;
    let incId = current.activeIncidentId;
    let autoCreatedIncident: Incident | null = null;
    const now = new Date().toISOString();

    if (!incId) {
      autoCreatedIncident = {
        id: generateId('inc'),
        code: 'RÁPIDO',
        title: `Modo rápido ${new Date().toLocaleDateString('es-CL')}`,
        location: '',
        incidentType: 'Incendio estructural',
        status: 'Activo',
        commander: current.settings.operatorName,
        warningMinutes: current.settings.warningMinutes,
        criticalMinutes: current.settings.criticalMinutes,
        startedAt: now,
        closedAt: null,
        notes: 'Incidente creado automáticamente al registrar el primer ingreso.',
        updatedAt: now,
      };
      incId = autoCreatedIncident.id;
    }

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
      eraEquipmentId: input.era?.id ?? null,
      eraInternalNumber: input.era?.internalNumber ?? '',
      eraSerialNumber: input.era?.serialNumber ?? '',
      eraNfcUid: normalizeNfcUid(input.eraNfcUid ?? ''),
      eraStatusSnapshot: input.era?.status ?? '',
      sector: input.sector.trim() || current.settings.defaultSector,
      task: input.task.trim(),
      entryPressureBar:
        input.entryPressureBar === undefined ? null : input.entryPressureBar,
      exitPressureBar: null,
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

    if (current.settings.soundEnabled) {
      playEntryBeep();
    }
    if (navigator.vibrate) {
      navigator.vibrate(90);
    }
    return entry;
  }, []);

  const registerExit = useCallback((input: RegisterExitInput) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const target = prev.entries.find((e) => e.id === input.entryId);
      if (!target) return prev;
      const updated: AccessEntry = {
        ...target,
        status: 'Fuera',
        exitedAt: now,
        exitPressureBar:
          input.exitPressureBar === undefined
            ? target.exitPressureBar
            : input.exitPressureBar,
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
    if (stateRef.current.settings.soundEnabled) {
      playExitBeep();
    }
    if (navigator.vibrate) {
      navigator.vibrate([60, 40, 60]);
    }
  }, []);

  const updateEntryDetails = useCallback(
    (
      entryId: string,
      patch: Partial<
        Pick<
          AccessEntry,
          | 'sector'
          | 'task'
          | 'observations'
          | 'entryPressureBar'
          | 'exitPressureBar'
        >
      >,
    ) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const target = prev.entries.find((e) => e.id === entryId);
        if (!target) return prev;
        const updated: AccessEntry = {
          ...target,
          ...patch,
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
      // Garantizar umbrales coherentes
      const warn = Math.max(1, Math.min(120, Math.round(nextSettings.warningMinutes)));
      const crit = Math.max(warn + 1, Math.min(180, Math.round(nextSettings.criticalMinutes)));
      nextSettings.warningMinutes = warn;
      nextSettings.criticalMinutes = crit;
      nextSettings.nfcDebounceSeconds = Math.max(
        1,
        Math.min(15, Math.round(nextSettings.nfcDebounceSeconds)),
      );
      // Si hay incidente activo, reflejar también sus nuevos umbrales para el tablero en vivo
      let nextIncidents = prev.incidents;
      let nextOutbox = prev.outbox;
      if (
        prev.activeIncidentId &&
        (patch.warningMinutes !== undefined || patch.criticalMinutes !== undefined)
      ) {
        const active = prev.incidents.find((i) => i.id === prev.activeIncidentId);
        if (active && active.status === 'Activo') {
          const updatedInc: Incident = {
            ...active,
            warningMinutes: warn,
            criticalMinutes: crit,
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
    () =>
      state.incidents.find((i) => i.id === state.activeIncidentId) ?? null,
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
      createIncident,
      selectIncident,
      updateIncident,
      closeIncident,
      reopenIncident,
      registerEntry,
      registerExit,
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
      createIncident,
      selectIncident,
      updateIncident,
      closeIncident,
      reopenIncident,
      registerEntry,
      registerExit,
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
