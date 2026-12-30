import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  MapPin,
  Nfc,
  Pencil,
  Radio,
  Search,
  ShieldAlert,
  Siren,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  CBC_FLOORS,
  CBC_FREQUENCIES,
  CBC_QUADRANTS,
  CBC_SIDES,
  CBC_UNITS,
  QUICK_TASKS,
} from '../constants';
import { useAccess } from '../context/AccessContext';
import { useNfcScanner } from '../hooks/useNfcScanner';
import type {
  AccessEntry,
  EraEquipmentRef,
  RadioCheckStatus,
  Volunteer,
} from '../types';
import {
  displayNfcUid,
  findActiveEntryForEra,
  findActiveEntryForVolunteer,
  findEraByNfc,
  findVolunteerByNfc,
  formatElapsed,
  formatPressure,
  formatSectorLabel,
  formatTime,
  getElapsedMs,
  getRadioCheckStatus,
  getTimerLevel,
  getUnitLowestPressure,
  isLowPressure,
  matchesVolunteerQuery,
} from '../utils/accessHelpers';
import {
  playScanBeep,
  playTimerAlertBeep,
  playWarningBeep,
  unlockScanAudio,
} from '../utils/scanSound';

interface LiveControlViewProps {
  onOpenSettings: () => void;
  onOpenNewIncident: () => void;
}

type PendingAction =
  | {
      kind: 'entry';
      volunteer: Volunteer | null;
      volunteerName: string;
      volunteerNfcUid: string;
      era: EraEquipmentRef | null;
      eraNfcUid: string;
    }
  | {
      kind: 'exit';
      entry: AccessEntry;
    }
  | {
      kind: 'unknown';
      uid: string;
    };

interface RadioTarget {
  label: string;
  entries: AccessEntry[];
}

export const LiveControlView: React.FC<LiveControlViewProps> = ({
  onOpenSettings,
  onOpenNewIncident,
}) => {
  const {
    state,
    activeIncident,
    insideEntries,
    activeMaydays,
    activeEvacuation,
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
    linkNfcToVolunteer,
    updateSettings,
  } = useAccess();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [boardMode, setBoardMode] = useState<'unit' | 'individual'>('unit');
  const [searchQuery, setSearchQuery] = useState('');
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [toast, setToast] = useState<{
    text: string;
    tone: 'ok' | 'warn' | 'err';
  } | null>(null);

  // Entry form state (CBC)
  const [unitName, setUnitName] = useState<string>('');
  const [sectorSide, setSectorSide] = useState(state.settings.defaultSide);
  const [sectorQuadrant, setSectorQuadrant] = useState('');
  const [sectorFloor, setSectorFloor] = useState('');
  const [task, setTask] = useState('');
  const [eppVerified, setEppVerified] = useState(false);
  const [radioVerified, setRadioVerified] = useState(false);
  const [entryPressure, setEntryPressure] = useState('');
  const [entryObs, setEntryObs] = useState('');

  // Exit form state
  const [exitPressure, setExitPressure] = useState('');
  const [exitObs, setExitObs] = useState('');

  // Unknown tag quick registration
  const [quickVolName, setQuickVolName] = useState('');
  const [quickVolRegistry, setQuickVolRegistry] = useState('');
  const [linkTargetVolId, setLinkTargetVolId] = useState('');

  // Edit position modal
  const [editingEntry, setEditingEntry] = useState<AccessEntry | null>(null);
  const [editUnit, setEditUnit] = useState('');
  const [editSide, setEditSide] = useState('');
  const [editQuad, setEditQuad] = useState('');
  const [editFloor, setEditFloor] = useState('');
  const [editTask, setEditTask] = useState('');
  const [editObs, setEditObs] = useState('');

  // Radio check modal (CBC-IT-01-03 §4.3)
  const [radioTarget, setRadioTarget] = useState<RadioTarget | null>(null);
  const [radioPressure, setRadioPressure] = useState('');
  const [radioLocation, setRadioLocation] = useState('');
  const [radioNote, setRadioNote] = useState('');

  // MAYDAY / LUNAAR modal (CBC-IT-01-05)
  const [maydayOpen, setMaydayOpen] = useState(false);
  const [maydayEntryId, setMaydayEntryId] = useState<string | null>(null);
  const [maydayUnitName, setMaydayUnitName] = useState('');
  const [mLoc, setMLoc] = useState('');
  const [mUnitCo, setMUnitCo] = useState('');
  const [mNames, setMNames] = useState('');
  const [mAir, setMAir] = useState('');
  const [mActions, setMActions] = useState('');
  const [mResources, setMResources] = useState('');
  const [mRitFreq, setMRitFreq] = useState<string>(CBC_FREQUENCIES[1]);

  const alertedMapRef = useRef<Map<string, 'warning' | 'critical'>>(new Map());
  const radioAlertedRef = useRef<Set<string>>(new Set());

  const pressureUnit = activeIncident?.pressureUnit ?? state.settings.pressureUnit;
  const radioCheckMinutes =
    activeIncident?.radioCheckMinutes ?? state.settings.radioCheckMinutes;
  const warningMinutes =
    activeIncident?.warningMinutes ?? state.settings.warningMinutes;
  const criticalMinutes =
    activeIncident?.criticalMinutes ?? state.settings.criticalMinutes;

  const showToast = (text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Alertas sonoras únicas cuando se cruzan umbrales o chequeo radial
  useEffect(() => {
    if (!state.settings.alertSoundEnabled || insideEntries.length === 0) return;
    let triggerLevel: 'warning' | 'critical' | null = null;
    for (const entry of insideEntries) {
      const elapsed = getElapsedMs(entry.enteredAt, null, nowMs);
      const level = getTimerLevel(elapsed, warningMinutes, criticalMinutes);
      const prev = alertedMapRef.current.get(entry.id);
      if (level === 'critical' && prev !== 'critical') {
        alertedMapRef.current.set(entry.id, 'critical');
        triggerLevel = 'critical';
      } else if (level === 'warning' && !prev) {
        alertedMapRef.current.set(entry.id, 'warning');
        if (triggerLevel !== 'critical') triggerLevel = 'warning';
      }

      const rc = getRadioCheckStatus(entry, radioCheckMinutes, nowMs);
      const rcKey = `${entry.id}:${entry.lastRadioCheckAt ?? entry.enteredAt}`;
      if (rc.overdue && !radioAlertedRef.current.has(rcKey)) {
        radioAlertedRef.current.add(rcKey);
        if (triggerLevel !== 'critical') triggerLevel = 'warning';
      }
    }
    if (triggerLevel) {
      playTimerAlertBeep(triggerLevel === 'critical');
      if (navigator.vibrate) {
        navigator.vibrate(
          triggerLevel === 'critical' ? [250, 120, 250, 120, 400] : [180, 100, 180],
        );
      }
    }
  }, [
    nowMs,
    insideEntries,
    warningMinutes,
    criticalMinutes,
    radioCheckMinutes,
    state.settings.alertSoundEnabled,
  ]);

  const handleNfcRead = (uid: string) => {
    unlockScanAudio();
    const vol = findVolunteerByNfc(state.volunteers, uid);
    const era = findEraByNfc(state.eraCatalog, uid);

    if (vol) {
      const existing = activeIncident
        ? findActiveEntryForVolunteer(state.entries, activeIncident.id, vol.id, uid)
        : undefined;
      // En modo evacuación (SEE), un tap NFC reporta automáticamente la salida
      if (activeEvacuation && existing) {
        registerExit({
          entryId: existing.id,
          observations: existing.observations
            ? `${existing.observations} | Reportado SEE`
            : 'Reportado SEE',
        });
        showToast(`EVACUACIÓN: ${vol.fullName} reportado FUERA`, 'ok');
        return;
      }

      if (state.settings.soundEnabled) playScanBeep();
      if (existing) {
        setPending({ kind: 'exit', entry: existing });
        setExitPressure(existing.exitPressure?.toString() ?? '');
        setExitObs(existing.observations);
        showToast(`${vol.fullName} ya está adentro. Listo para egreso.`, 'warn');
      } else {
        setPending((prev) => ({
          kind: 'entry',
          volunteer: vol,
          volunteerName: vol.fullName,
          volunteerNfcUid: uid,
          era: prev?.kind === 'entry' ? prev.era : null,
          eraNfcUid: prev?.kind === 'entry' ? prev.eraNfcUid : '',
        }));
        setSectorSide(state.settings.defaultSide);
        setEntryPressure('');
        setEntryObs('');
        showToast(`Voluntario detectado: ${vol.fullName}`, 'ok');
      }
      return;
    }

    if (era) {
      if (state.settings.soundEnabled) {
        if (era.status === 'No Operativo') playWarningBeep();
        else playScanBeep();
      }
      const existing = activeIncident
        ? findActiveEntryForEra(state.entries, activeIncident.id, era.id, uid)
        : undefined;
      if (existing) {
        setPending({ kind: 'exit', entry: existing });
        setExitPressure(existing.exitPressure?.toString() ?? '');
        setExitObs(existing.observations);
        showToast(
          `ERA ${era.internalNumber || era.serialNumber} asignado a ${existing.volunteerName}.`,
          'warn',
        );
      } else if (pending?.kind === 'entry') {
        setPending({ ...pending, era, eraNfcUid: uid });
        showToast(
          era.status === 'No Operativo'
            ? `ALERTA: ERA ${era.internalNumber} NO OPERATIVO`
            : `ERA ${era.internalNumber || era.serialNumber} asociado.`,
          era.status === 'No Operativo' ? 'err' : 'ok',
        );
      } else {
        setPending({
          kind: 'entry',
          volunteer: null,
          volunteerName: '',
          volunteerNfcUid: '',
          era,
          eraNfcUid: uid,
        });
        setSectorSide(state.settings.defaultSide);
        showToast(
          era.status === 'No Operativo'
            ? `ALERTA: ERA ${era.internalNumber} NO OPERATIVO`
            : `ERA ${era.internalNumber || era.serialNumber} escaneado. Selecciona voluntario.`,
          era.status === 'No Operativo' ? 'err' : 'ok',
        );
      }
      return;
    }

    if (state.settings.soundEnabled) playWarningBeep();
    setPending({ kind: 'unknown', uid });
    setQuickVolName('');
    setQuickVolRegistry('');
    setLinkTargetVolId('');
    showToast(`Tag NFC no registrado: ${displayNfcUid(uid)}`, 'warn');
  };

  const nfc = useNfcScanner({
    debounceSeconds: state.settings.nfcDebounceSeconds,
    onScan: handleNfcRead,
  });

  const filteredVolunteers = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return state.volunteers.filter((v) => v.active).slice(0, 6);
    return state.volunteers.filter((v) => matchesVolunteerQuery(v, q)).slice(0, 12);
  }, [state.volunteers, searchQuery]);

  const groupedByUnit = useMemo(() => {
    const map = new Map<string, AccessEntry[]>();
    for (const entry of insideEntries) {
      const key = entry.unitName.trim() || `IND-${entry.volunteerName}`;
      const list = map.get(key) ?? [];
      list.push(entry);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([key, entries]) => ({
      key,
      label: entries[0]?.unitName.trim() || entries[0]?.volunteerName || key,
      isUnit: Boolean(entries[0]?.unitName.trim()),
      entries,
      oldestEnteredAt: entries.reduce(
        (min, e) => (e.enteredAt < min ? e.enteredAt : min),
        entries[0].enteredAt,
      ),
      lowestPressure: getUnitLowestPressure(entries),
      maxMissedCalls: Math.max(...entries.map((e) => e.missedRadioCalls)),
    }));
  }, [insideEntries]);

  const overdueRadioCount = useMemo(
    () =>
      insideEntries.filter(
        (e) => getRadioCheckStatus(e, radioCheckMinutes, nowMs).overdue,
      ).length,
    [insideEntries, radioCheckMinutes, nowMs],
  );

  const warningCount = useMemo(
    () =>
      insideEntries.filter(
        (e) =>
          getTimerLevel(
            getElapsedMs(e.enteredAt, null, nowMs),
            warningMinutes,
            criticalMinutes,
          ) === 'warning',
      ).length,
    [insideEntries, nowMs, warningMinutes, criticalMinutes],
  );

  const criticalCount = useMemo(
    () =>
      insideEntries.filter(
        (e) =>
          getTimerLevel(
            getElapsedMs(e.enteredAt, null, nowMs),
            warningMinutes,
            criticalMinutes,
          ) === 'critical',
      ).length,
    [insideEntries, nowMs, warningMinutes, criticalMinutes],
  );

  const selectVolunteerManually = (vol: Volunteer) => {
    unlockScanAudio();
    const existing = activeIncident
      ? findActiveEntryForVolunteer(state.entries, activeIncident.id, vol.id)
      : undefined;
    if (existing) {
      setPending({ kind: 'exit', entry: existing });
      setExitPressure(existing.exitPressure?.toString() ?? '');
      setExitObs(existing.observations);
    } else {
      setPending((prev) => ({
        kind: 'entry',
        volunteer: vol,
        volunteerName: vol.fullName,
        volunteerNfcUid: vol.nfcUids[0] ?? '',
        era: prev?.kind === 'entry' ? prev.era : null,
        eraNfcUid: prev?.kind === 'entry' ? prev.eraNfcUid : '',
      }));
      setSectorSide(state.settings.defaultSide);
      setEntryPressure('');
      setEntryObs('');
    }
    setSearchQuery('');
  };

  const confirmEntry = () => {
    if (!pending || pending.kind !== 'entry') return;
    const name = (pending.volunteer?.fullName || pending.volunteerName).trim();
    if (!name) {
      showToast('Selecciona o escribe el nombre del voluntario.', 'warn');
      return;
    }
    if (state.settings.requireEppCheck && (!eppVerified || !radioVerified)) {
      showToast('Verifica EPP completo y Radio antes de ingresar (CBC-IT-01-03).', 'err');
      return;
    }
    const pressure = entryPressure.trim() ? Number(entryPressure) : null;
    registerEntry({
      volunteer: pending.volunteer,
      volunteerName: name,
      volunteerNfcUid: pending.volunteerNfcUid,
      unitName,
      era: pending.era,
      eraNfcUid: pending.eraNfcUid,
      sectorSide,
      sectorQuadrant,
      sectorFloor,
      task,
      eppVerified,
      radioVerified,
      entryPressure: pressure !== null && Number.isFinite(pressure) ? pressure : null,
      observations: entryObs,
    });
    showToast(
      `INGRESO: ${name}${unitName ? ` (${unitName})` : ''}`,
      'ok',
    );
    setPending(null);
    setEntryPressure('');
    setEntryObs('');
  };

  const confirmExit = () => {
    if (!pending || pending.kind !== 'exit') return;
    const pressure = exitPressure.trim() ? Number(exitPressure) : null;
    registerExit({
      entryId: pending.entry.id,
      exitPressure: pressure !== null && Number.isFinite(pressure) ? pressure : null,
      observations: exitObs,
    });
    showToast(`EGRESO registrado: ${pending.entry.volunteerName}`, 'ok');
    setPending(null);
    setExitPressure('');
    setExitObs('');
  };

  const openRadioCheckModal = (label: string, entries: AccessEntry[]) => {
    const low = getUnitLowestPressure(entries);
    setRadioTarget({ label, entries });
    setRadioPressure(low.value !== null ? String(low.value) : '');
    setRadioLocation(entries[0]?.sector ?? '');
    setRadioNote('');
  };

  const submitRadioCheck = (status: RadioCheckStatus) => {
    if (!radioTarget) return;
    const parsed = radioPressure.trim() ? Number(radioPressure) : null;
    recordRadioCheck({
      entryIds: radioTarget.entries.map((e) => e.id),
      pressure: parsed !== null && Number.isFinite(parsed) ? parsed : null,
      location: radioLocation,
      status,
      note: radioNote,
    });
    const maxMissed = Math.max(...radioTarget.entries.map((e) => e.missedRadioCalls));
    if (status === 'Sin respuesta' && maxMissed + 1 >= 2) {
      showToast(`2da llamada sin respuesta en ${radioTarget.label} — ACTIVAR RIT`, 'err');
      const entries = radioTarget.entries;
      setRadioTarget(null);
      openMaydayForEntries(radioTarget.label, entries);
      return;
    }
    showToast(
      status === 'Conforme'
        ? `Chequeo radial OK: ${radioTarget.label}`
        : `Chequeo radial (${status}): ${radioTarget.label}`,
      status === 'Conforme' ? 'ok' : 'warn',
    );
    setRadioTarget(null);
  };

  const openMaydayForEntries = (unitLabel: string, entries: AccessEntry[]) => {
    const first = entries[0];
    const low = getUnitLowestPressure(entries);
    setMaydayEntryId(first?.id ?? null);
    setMaydayUnitName(first?.unitName ?? '');
    setMLoc(first?.sector ?? '');
    setMUnitCo(
      [unitLabel, first?.volunteerCompany].filter(Boolean).join(' · '),
    );
    setMNames(entries.map((e) => e.volunteerName).join(', '));
    setMAir(
      low.value !== null
        ? `${low.value} ${low.unit} (último reporte)`
        : 'Por confirmar',
    );
    setMActions('');
    setMResources('RIT');
    setMRitFreq(activeIncident?.radioFrequency || CBC_FREQUENCIES[1]);
    setMaydayOpen(true);
  };

  const openBlankMayday = () => {
    setMaydayEntryId(null);
    setMaydayUnitName('');
    setMLoc('');
    setMUnitCo('');
    setMNames('');
    setMAir('');
    setMActions('');
    setMResources('RIT');
    setMRitFreq(activeIncident?.radioFrequency || CBC_FREQUENCIES[1]);
    setMaydayOpen(true);
  };

  const submitMayday = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeIncident) {
      showToast('Crea o selecciona una emergencia primero.', 'warn');
      return;
    }
    triggerMayday({
      entryId: maydayEntryId,
      unitName: maydayUnitName,
      localization: mLoc,
      unitAndCompany: mUnitCo,
      names: mNames,
      airRemaining: mAir,
      actions: mActions,
      resources: mResources,
      ritFrequency: mRitFreq,
    });
    setMaydayOpen(false);
    showToast('MAYDAY REGISTRADO — Avisar OBAC y RIT', 'err');
  };

  const handleQuickCreateVolunteerFromTag = () => {
    if (!pending || pending.kind !== 'unknown') return;
    if (!quickVolName.trim()) {
      showToast('Ingresa el nombre del voluntario.', 'warn');
      return;
    }
    const vol = upsertVolunteer({
      fullName: quickVolName.trim(),
      registryNumber: quickVolRegistry.trim(),
      company: state.settings.companyName,
      role: 'Voluntario',
      active: true,
      nfcUids: [pending.uid],
      notes: 'Creado desde escaneo rápido NFC.',
    });
    setPending({
      kind: 'entry',
      volunteer: vol,
      volunteerName: vol.fullName,
      volunteerNfcUid: pending.uid,
      era: null,
      eraNfcUid: '',
    });
    showToast(`Voluntario creado y tag vinculado: ${vol.fullName}`, 'ok');
  };

  const handleLinkUnknownToExisting = () => {
    if (!pending || pending.kind !== 'unknown' || !linkTargetVolId) return;
    const res = linkNfcToVolunteer(linkTargetVolId, pending.uid);
    if (!res.ok) {
      showToast(res.message, 'err');
      return;
    }
    const vol = state.volunteers.find((v) => v.id === linkTargetVolId);
    showToast(res.message, 'ok');
    if (vol) selectVolunteerManually(vol);
    else setPending(null);
  };

  const openEditInside = (entry: AccessEntry) => {
    setEditingEntry(entry);
    setEditUnit(entry.unitName);
    setEditSide(entry.sectorSide || CBC_SIDES[0]);
    setEditQuad(entry.sectorQuadrant || '');
    setEditFloor(entry.sectorFloor || '');
    setEditTask(entry.task);
    setEditObs(entry.observations);
  };

  const saveEditInside = () => {
    if (!editingEntry) return;
    updateEntryDetails(editingEntry.id, {
      unitName: editUnit.trim(),
      sectorSide: editSide,
      sectorQuadrant: editQuad,
      sectorFloor: editFloor,
      sector: formatSectorLabel(editSide, editQuad, editFloor),
      task: editTask.trim(),
      observations: editObs.trim(),
    });
    showToast(`Posición actualizada: ${editingEntry.volunteerName}`, 'ok');
    setEditingEntry(null);
  };

  const evacuationMissing = useMemo(() => {
    if (!activeEvacuation) return [];
    return insideEntries.filter((e) =>
      activeEvacuation.initialInsideEntryIds.includes(e.id),
    );
  }, [activeEvacuation, insideEntries]);

  return (
    <div className="space-y-4">
      {/* Toast flotante */}
      {toast && (
        <div
          className={`fixed right-4 bottom-20 left-4 z-50 mx-auto max-w-xl rounded-2xl px-5 py-3.5 text-center text-sm font-extrabold shadow-2xl md:bottom-6 ${
            toast.tone === 'ok'
              ? 'bg-emerald-500 text-slate-950'
              : toast.tone === 'warn'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-red-600 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* BANNER MAYDAY ACTIVO (CBC-IT-01-05) */}
      {activeMaydays.map((m) => (
        <div
          key={m.id}
          className="animate-pulse-critical flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-red-400 bg-red-950/90 px-4 py-3 text-white shadow-2xl"
        >
          <div className="space-y-0.5 text-xs sm:text-sm">
            <p className="flex items-center gap-2 font-black tracking-wide text-red-200 uppercase">
              <ShieldAlert className="h-5 w-5 text-red-400" />
              MAYDAY ACTIVO ({formatTime(m.activatedAt)}) · Frec. RIT:{' '}
              {m.ritFrequency || 'Asignar'}
            </p>
            <p className="font-bold">
              <strong>L:</strong> {m.localization || '—'} ·{' '}
              <strong>U:</strong> {m.unitAndCompany || '—'} ·{' '}
              <strong>N:</strong> {m.names || '—'} ·{' '}
              <strong>A:</strong> {m.airRemaining || '—'}
            </p>
            {(m.actions || m.resources) && (
              <p className="text-red-100/90">
                <strong>A:</strong> {m.actions || '—'} ·{' '}
                <strong>R:</strong> {m.resources || '—'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => resolveMayday(m.id)}
            className="rounded-xl bg-white px-4 py-2 text-xs font-black text-red-900"
          >
            Marcar resuelto
          </button>
        </div>
      ))}

      {/* BANNER EVACUACIÓN / SEE (CBC-IT-01-04) */}
      {activeEvacuation && (
        <div className="space-y-3 rounded-2xl border-2 border-amber-400 bg-amber-950/75 p-4 text-white shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="flex items-center gap-2 text-sm font-black tracking-wide text-amber-300 uppercase">
                <Siren className="h-5 w-5 animate-pulse" />
                EVACUACIÓN (SEE) ACTIVA — Conteo de personal
              </p>
              <p className="text-xs text-amber-100/90">
                Sirena de aire ~1 min + horn intermitente últimos 20 s · Faltan{' '}
                <strong>{evacuationMissing.length}</strong> de{' '}
                <strong>{activeEvacuation.initialInsideCount}</strong> por reportar.
                (Toca o acerca tag NFC para reportar salida).
              </p>
            </div>
            <button
              type="button"
              onClick={() => endEvacuation()}
              className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950"
            >
              Finalizar conteo
            </button>
          </div>
          {evacuationMissing.length > 0 ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {evacuationMissing.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => {
                    registerExit({
                      entryId: e.id,
                      observations: e.observations
                        ? `${e.observations} | Reportado SEE`
                        : 'Reportado SEE',
                    });
                    showToast(`Reportado fuera: ${e.volunteerName}`, 'ok');
                  }}
                  className="flex items-center justify-between rounded-xl border border-red-400/60 bg-red-950/70 px-3 py-2.5 text-left transition hover:bg-emerald-900/60"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black text-white">
                      {e.volunteerName}
                    </p>
                    <p className="truncate text-[11px] text-red-200">
                      {e.unitName ? `${e.unitName} · ` : ''}
                      {e.sector} · {formatPressure(e.lastPressure, e.pressureUnit)}
                    </p>
                  </div>
                  <span className="ml-2 shrink-0 rounded-lg bg-white px-2.5 py-1 text-[10px] font-black text-slate-950">
                    SALIO
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-emerald-500/20 px-3 py-2 text-sm font-black text-emerald-300">
              100% del personal reportado fuera de la zona de riesgo.
            </p>
          )}
        </div>
      )}

      {/* Aviso sin incidente activo */}
      {!activeIncident && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#f08312]/40 bg-[#f08312]/10 px-4 py-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-amber-200">
            <AlertTriangle className="h-5 w-5 shrink-0 text-[#f08312]" />
            <span>
              Sin emergencia seleccionada. Crea una o escanea directo para partir en <strong>Modo rápido</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenNewIncident}
            className="rounded-xl bg-[#f08312] px-4 py-2 text-sm font-extrabold text-[#083148]"
          >
            Nueva emergencia
          </button>
        </div>
      )}

      {/* Layout principal tablet horizontal */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* COLUMNA IZQUIERDA: NFC + Acción contextual + Búsqueda */}
        <section className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-white/10 bg-[#083148] p-4 shadow-xl">
            <div className="flex items-center justify-between gap-2 pb-3">
              <div className="flex items-center gap-2">
                <Nfc
                  className={`h-5 w-5 ${nfc.active ? 'text-emerald-400' : 'text-[#f08312]'}`}
                />
                <h2 className="text-base font-extrabold text-white">
                  Lector NFC rápido
                </h2>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    alertSoundEnabled: !state.settings.alertSoundEnabled,
                  })
                }
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
                  state.settings.alertSoundEnabled
                    ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {state.settings.alertSoundEnabled ? (
                  <>
                    <Volume2 className="h-4 w-4" />
                    Alertas ON
                  </>
                ) : (
                  <>
                    <VolumeX className="h-4 w-4" />
                    Silencio
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => void nfc.toggle()}
              className={`flex min-h-[68px] w-full items-center justify-center gap-3 rounded-2xl px-5 py-3.5 text-lg font-black tracking-wide transition active:scale-[0.99] ${
                nfc.active
                  ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25'
                  : 'bg-[#f08312] text-[#083148] shadow-lg shadow-[#f08312]/25 hover:bg-[#ff9426]'
              }`}
            >
              <Nfc className={`h-7 w-7 ${nfc.active ? 'animate-pulse' : ''}`} />
              {nfc.active ? 'NFC ACTIVO — PAUSAR' : 'ACTIVAR LECTURA NFC'}
            </button>

            <p className="mt-2 text-xs text-slate-300">
              {nfc.error ? (
                <span className="font-semibold text-amber-300">{nfc.error}</span>
              ) : (
                nfc.statusMessage
              )}
            </p>
          </div>

          {/* Tarjeta de INGRESO (alineada CBC) */}
          {pending?.kind === 'entry' && (
            <div className="space-y-3 rounded-2xl border-2 border-emerald-400/60 bg-[#072638] p-4 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-black text-emerald-300">
                    <LogIn className="h-3.5 w-3.5" />
                    REGISTRAR INGRESO
                  </span>
                  <h3 className="mt-1.5 text-xl font-black text-white">
                    {pending.volunteer?.fullName ||
                      pending.volunteerName ||
                      'Selecciona voluntario'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  className="rounded-xl bg-white/10 p-2 text-slate-300"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {!pending.volunteer && (
                <input
                  type="text"
                  value={pending.volunteerName}
                  onChange={(e) =>
                    setPending({ ...pending, volunteerName: e.target.value })
                  }
                  placeholder="Nombre del voluntario"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3.5 py-2.5 text-sm font-semibold text-white"
                />
              )}

              {/* Unidad / Grupo */}
              <div>
                <label className="mb-1 block text-[11px] font-bold tracking-wide text-slate-300 uppercase">
                  Unidad / Grupo (IT-01-03)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {CBC_UNITS.map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setUnitName(unitName === u ? '' : u)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-black ${
                        unitName === u
                          ? 'bg-sky-400 text-slate-950'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={unitName}
                  onChange={(e) => setUnitName(e.target.value)}
                  placeholder="Otra unidad (ej. A-3, ByR-3)"
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-slate-950/50 px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
                />
              </div>

              {/* Sectorización CBC: Lado 1-4 + Cuadrante A-E + Piso */}
              <div className="space-y-2 rounded-xl bg-slate-950/35 p-2.5">
                <p className="text-[11px] font-bold tracking-wide text-slate-300 uppercase">
                  Sectorización CBC: {formatSectorLabel(sectorSide, sectorQuadrant, sectorFloor)}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {CBC_SIDES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSectorSide(s)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-extrabold ${
                        sectorSide === s
                          ? 'bg-[#f08312] text-[#083148]'
                          : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold text-slate-400">Cuad:</span>
                  {CBC_QUADRANTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() =>
                        setSectorQuadrant(sectorQuadrant === q ? '' : q)
                      }
                      className={`h-8 w-8 rounded-lg text-xs font-black ${
                        sectorQuadrant === q
                          ? 'bg-emerald-400 text-slate-950'
                          : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                  <select
                    value={sectorFloor}
                    onChange={(e) => setSectorFloor(e.target.value)}
                    className="ml-auto rounded-lg border border-white/10 bg-slate-900 px-2 py-1.5 text-xs font-bold text-white"
                  >
                    <option value="">Piso (opcional)</option>
                    {CBC_FLOORS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Tarea rápida */}
              <div className="flex flex-wrap gap-1.5">
                {QUICK_TASKS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTask(task === t ? '' : t)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      task === t
                        ? 'bg-sky-400 text-slate-950'
                        : 'bg-white/5 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {/* ERA + Presión */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  value={pending.era?.id ?? ''}
                  onChange={(e) => {
                    const selected =
                      state.eraCatalog.find((x) => x.id === e.target.value) ?? null;
                    setPending({
                      ...pending,
                      era: selected,
                      eraNfcUid: selected?.nfcUids[0] ?? '',
                    });
                  }}
                  className="rounded-xl border border-white/15 bg-slate-950/60 px-2.5 py-2.5 text-xs font-semibold text-white sm:col-span-2"
                >
                  <option value="">Sin ERA asociado</option>
                  {state.eraCatalog.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      ERA {eq.internalNumber || eq.serialNumber} ({eq.status})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  inputMode="numeric"
                  value={entryPressure}
                  onChange={(e) => setEntryPressure(e.target.value)}
                  placeholder={`Presión (${pressureUnit})`}
                  className="rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-xs font-bold text-white"
                />
              </div>

              {pending.era && pending.era.status !== 'Operativo' && (
                <div className="flex items-center gap-2 rounded-xl bg-red-500/20 px-3 py-2 text-xs font-extrabold text-red-200 ring-1 ring-red-400/50">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-red-400" />
                  ALERTA: ERA figura &ldquo;{pending.era.status}&rdquo; en Bitácora ERA.
                </div>
              )}

              {/* Verificación rápida EPP completo + Radio (IT-01-01 / IT-01-03) */}
              <button
                type="button"
                onClick={() => {
                  const next = !(eppVerified && radioVerified);
                  setEppVerified(next);
                  setRadioVerified(next);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-extrabold transition ${
                  eppVerified && radioVerified
                    ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/60'
                    : 'bg-white/5 text-slate-300 ring-1 ring-white/10'
                }`}
              >
                <span>EPP completo + Radio verificados (IT-01-03)</span>
                <CheckCircle2
                  className={`h-5 w-5 ${
                    eppVerified && radioVerified
                      ? 'text-emerald-400'
                      : 'text-slate-500'
                  }`}
                />
              </button>

              <input
                type="text"
                value={entryObs}
                onChange={(e) => setEntryObs(e.target.value)}
                placeholder="Observaciones (opcional)"
                className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-xs text-white"
              />

              <button
                type="button"
                onClick={confirmEntry}
                className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-lg font-black text-slate-950 shadow-lg hover:bg-emerald-400"
              >
                <CheckCircle2 className="h-6 w-6" />
                CONFIRMAR INGRESO
              </button>
            </div>
          )}

          {/* Tarjeta de EGRESO */}
          {pending?.kind === 'exit' && (
            <div className="space-y-3 rounded-2xl border-2 border-[#f08312] bg-[#072638] p-4 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[#f08312]/20 px-2.5 py-1 text-xs font-black text-[#f08312]">
                    <LogOut className="h-3.5 w-3.5" />
                    YA ESTÁ ADENTRO — EGRESO
                  </span>
                  <h3 className="mt-1.5 text-xl font-black text-white">
                    {pending.entry.volunteerName}
                  </h3>
                  <p className="text-xs text-slate-300">
                    {pending.entry.unitName ? `${pending.entry.unitName} · ` : ''}
                    {pending.entry.sector} · Entró {formatTime(pending.entry.enteredAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  className="rounded-xl bg-white/10 p-2 text-slate-300"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-slate-950/60 px-4 py-2.5">
                <span className="text-xs font-bold text-slate-400 uppercase">
                  Permanencia
                </span>
                <span className="font-mono text-2xl font-black text-white">
                  {formatElapsed(getElapsedMs(pending.entry.enteredAt, null, nowMs))}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="number"
                  inputMode="numeric"
                  value={exitPressure}
                  onChange={(e) => setExitPressure(e.target.value)}
                  placeholder={`Salida (${pending.entry.pressureUnit})`}
                  className="rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-xs font-bold text-white"
                />
                <input
                  type="text"
                  value={exitObs}
                  onChange={(e) => setExitObs(e.target.value)}
                  placeholder="Observación de salida"
                  className="rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-xs text-white sm:col-span-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    openEditInside(pending.entry);
                    setPending(null);
                  }}
                  className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-2xl bg-white/10 px-3 text-xs font-extrabold text-white"
                >
                  <Pencil className="h-4 w-4" />
                  Posición
                </button>
                <button
                  type="button"
                  onClick={confirmExit}
                  className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-2xl bg-[#f08312] px-3 text-base font-black text-[#083148]"
                >
                  <LogOut className="h-5 w-5" />
                  EGRESO
                </button>
              </div>
            </div>
          )}

          {/* Tag desconocido */}
          {pending?.kind === 'unknown' && (
            <div className="space-y-3 rounded-2xl border-2 border-amber-400/70 bg-[#072638] p-4 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400/20 px-2.5 py-1 text-xs font-black text-amber-300">
                    TAG NFC NO VINCULADO
                  </span>
                  <p className="mt-1 font-mono text-sm font-bold text-white">
                    {displayNfcUid(pending.uid)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  className="rounded-xl bg-white/10 p-2 text-slate-300"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-2 rounded-xl bg-slate-950/50 p-3">
                <select
                  value={linkTargetVolId}
                  onChange={(e) => setLinkTargetVolId(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white"
                >
                  <option value="">Vincular a voluntario existente...</option>
                  {state.volunteers.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.fullName}{' '}
                      {v.registryNumber ? `(#${v.registryNumber})` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!linkTargetVolId}
                  onClick={handleLinkUnknownToExisting}
                  className="w-full rounded-xl bg-sky-500 px-3 py-2 text-xs font-extrabold text-slate-950 disabled:opacity-40"
                >
                  Vincular y continuar
                </button>
              </div>

              <div className="space-y-2 rounded-xl bg-slate-950/50 p-3">
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={quickVolName}
                    onChange={(e) => setQuickVolName(e.target.value)}
                    placeholder="Nombre completo"
                    className="col-span-2 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={quickVolRegistry}
                    onChange={(e) => setQuickVolRegistry(e.target.value)}
                    placeholder="N° Reg."
                    className="rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleQuickCreateVolunteerFromTag}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950"
                >
                  <UserPlus className="h-4 w-4" />
                  Crear y registrar ingreso
                </button>
              </div>
            </div>
          )}

          {/* Búsqueda manual */}
          <div className="rounded-2xl border border-white/10 bg-[#083148] p-4 shadow-xl">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-white">
                <Search className="h-4 w-4 text-[#f08312]" />
                Ingreso / Egreso manual
              </h3>
              <button
                type="button"
                onClick={() => {
                  setPending({
                    kind: 'entry',
                    volunteer: null,
                    volunteerName: searchQuery.trim(),
                    volunteerNfcUid: '',
                    era: null,
                    eraNfcUid: '',
                  });
                  setSectorSide(state.settings.defaultSide);
                }}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-white/20"
              >
                + Otro / visita
              </button>
            </div>

            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar nombre, N° registro o compañía..."
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
            />

            <div className="mt-2.5 max-h-48 space-y-1.5 overflow-y-auto pr-1">
              {filteredVolunteers.length === 0 ? (
                <p className="py-2 text-center text-xs text-slate-400">
                  Sin voluntarios registrados o sin coincidencias.
                </p>
              ) : (
                filteredVolunteers.map((v) => {
                  const isInside = activeIncident
                    ? Boolean(
                        findActiveEntryForVolunteer(
                          state.entries,
                          activeIncident.id,
                          v.id,
                        ),
                      )
                    : false;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => selectVolunteerManually(v)}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left ${
                        isInside
                          ? 'bg-[#f08312]/15 ring-1 ring-[#f08312]/40'
                          : 'bg-white/5 hover:bg-white/10'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-bold text-white">{v.fullName}</p>
                        <p className="text-[11px] text-slate-400">
                          {v.registryNumber ? `#${v.registryNumber} · ` : ''}
                          {v.company}
                        </p>
                      </div>
                      <span
                        className={`rounded-lg px-2 py-1 text-[10px] font-black ${
                          isInside
                            ? 'bg-[#f08312] text-[#083148]'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {isInside ? 'EGRESO' : 'INGRESO'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* COLUMNA DERECHA: Tablero en vivo CBC */}
        <section className="space-y-4 lg:col-span-7">
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-[#083148] p-3">
              <p className="flex items-center gap-1 text-[10px] font-bold text-slate-400 uppercase">
                <Users className="h-3.5 w-3.5 text-emerald-400" />
                Adentro
              </p>
              <p className="mt-0.5 text-2xl font-black text-white">
                {insideEntries.length}
              </p>
            </div>
            <div
              className={`rounded-2xl border p-3 ${
                overdueRadioCount > 0
                  ? 'border-sky-400/70 bg-sky-500/15'
                  : 'border-white/10 bg-[#083148]'
              }`}
            >
              <p className="flex items-center gap-1 text-[10px] font-bold text-sky-300 uppercase">
                <Radio className="h-3.5 w-3.5" />
                Rad. c/{radioCheckMinutes}m
              </p>
              <p className="mt-0.5 text-2xl font-black text-sky-300">
                {overdueRadioCount}
              </p>
            </div>
            <div
              className={`rounded-2xl border p-3 ${
                warningCount > 0
                  ? 'border-amber-400/60 bg-amber-500/15'
                  : 'border-white/10 bg-[#083148]'
              }`}
            >
              <p className="flex items-center gap-1 text-[10px] font-bold text-amber-300 uppercase">
                <Clock className="h-3.5 w-3.5" />
                Aviso {warningMinutes}m
              </p>
              <p className="mt-0.5 text-2xl font-black text-amber-300">
                {warningCount}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className={`rounded-2xl border p-3 text-left ${
                criticalCount > 0
                  ? 'border-red-500/80 bg-red-500/20'
                  : 'border-white/10 bg-[#083148] hover:border-[#f08312]/50'
              }`}
            >
              <p className="flex items-center gap-1 text-[10px] font-bold text-red-300 uppercase">
                <AlertTriangle className="h-3.5 w-3.5" />
                Crít. {criticalMinutes}m
              </p>
              <p className="mt-0.5 text-2xl font-black text-red-300">
                {criticalCount}
              </p>
            </button>
          </div>

          {/* Barra de acciones de seguridad CBC */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#083148] px-3.5 py-2.5">
            <div className="inline-flex rounded-xl bg-slate-950/50 p-1">
              <button
                type="button"
                onClick={() => setBoardMode('unit')}
                className={`rounded-lg px-3 py-1.5 text-xs font-extrabold ${
                  boardMode === 'unit'
                    ? 'bg-[#f08312] text-[#083148]'
                    : 'text-slate-300'
                }`}
              >
                Por Unidad
              </button>
              <button
                type="button"
                onClick={() => setBoardMode('individual')}
                className={`rounded-lg px-3 py-1.5 text-xs font-extrabold ${
                  boardMode === 'individual'
                    ? 'bg-[#f08312] text-[#083148]'
                    : 'text-slate-300'
                }`}
              >
                Individual
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!activeIncident || insideEntries.length === 0 || Boolean(activeEvacuation)}
                onClick={() => startEvacuation()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 px-3 py-2 text-xs font-black text-amber-200 ring-1 ring-amber-400/50 disabled:opacity-40"
              >
                <Siren className="h-4 w-4" />
                EVACUACIÓN (SEE)
              </button>
              <button
                type="button"
                disabled={!activeIncident}
                onClick={openBlankMayday}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-xs font-black text-white shadow hover:bg-red-500 disabled:opacity-40"
              >
                <ShieldAlert className="h-4 w-4" />
                MAYDAY / RIT
              </button>
            </div>
          </div>

          {/* Tarjetas en vivo */}
          <div className="rounded-2xl border border-white/10 bg-[#083148] p-4 shadow-xl">
            {insideEntries.length === 0 ? (
              <div className="flex min-h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-slate-950/30 p-8 text-center">
                <Users className="mb-3 h-10 w-10 text-slate-600" />
                <p className="text-base font-bold text-slate-300">
                  Sin personal en zona de riesgo
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  Escanea un tag NFC o selecciona un voluntario para registrar el ingreso.
                </p>
              </div>
            ) : boardMode === 'unit' ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {groupedByUnit.map((group) => {
                  const first = group.entries[0];
                  const elapsed = getElapsedMs(group.oldestEnteredAt, null, nowMs);
                  const level = getTimerLevel(elapsed, warningMinutes, criticalMinutes);
                  const rc = getRadioCheckStatus(first, radioCheckMinutes, nowMs);
                  const lowP = isLowPressure(
                    group.lowestPressure.value,
                    group.lowestPressure.unit,
                  );
                  const isByr = group.label.toUpperCase().includes('BYR');
                  const cardClasses =
                    level === 'critical' || group.maxMissedCalls >= 2
                      ? 'border-red-500 bg-red-950/55 animate-pulse-critical'
                      : level === 'warning' || rc.overdue || group.maxMissedCalls === 1
                        ? 'border-amber-400 bg-amber-950/35'
                        : 'border-emerald-500/40 bg-[#062436]';

                  return (
                    <article
                      key={group.key}
                      className={`flex flex-col justify-between rounded-2xl border-2 p-4 ${cardClasses}`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="truncate text-lg font-black text-white">
                                {group.label}
                              </h3>
                              {group.isUnit && (
                                <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-black text-slate-200">
                                  {group.entries.length} vol.
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-xs text-slate-300">
                              {group.isUnit
                                ? group.entries.map((e) => e.volunteerName).join(', ')
                                : first.volunteerCompany}
                            </p>
                          </div>
                          <div className="text-right">
                            <div
                              className={`font-mono text-2xl font-black leading-none ${
                                level === 'critical'
                                  ? 'text-red-300'
                                  : level === 'warning'
                                    ? 'text-amber-300'
                                    : 'text-emerald-300'
                              }`}
                            >
                              {formatElapsed(elapsed)}
                            </div>
                            <span
                              className={`mt-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                group.maxMissedCalls >= 2
                                  ? 'bg-red-600 text-white'
                                  : rc.overdue || group.maxMissedCalls === 1
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-white/10 text-sky-200'
                              }`}
                            >
                              <Radio className="h-3 w-3" />
                              {group.maxMissedCalls > 0
                                ? `S/RESP ${group.maxMissedCalls}/2`
                                : rc.overdue
                                  ? 'RADIAL!'
                                  : formatElapsed(rc.remainingMs)}
                            </span>
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-bold text-white">
                            <MapPin className="h-3.5 w-3.5 text-[#f08312]" />
                            {first.sector}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono font-bold ${
                              lowP
                                ? 'bg-red-500/30 text-red-200 ring-1 ring-red-400'
                                : 'bg-slate-900/70 text-slate-200'
                            }`}
                          >
                            <Wind className="h-3 w-3" />
                            {formatPressure(
                              group.lowestPressure.value,
                              group.lowestPressure.unit,
                            )}
                          </span>
                          {first.task && (
                            <span className="rounded-lg bg-sky-500/15 px-2 py-1 text-[11px] font-semibold text-sky-200">
                              {first.task}
                            </span>
                          )}
                        </div>

                        {isByr && group.entries.length < 4 && (
                          <p className="mt-2 text-[11px] font-semibold text-amber-300">
                            Sugerencia PO-10-0-04: ByR opera idealmente con mínimo 4 bomberos y repliegue al 50%.
                          </p>
                        )}
                      </div>

                      <div className="mt-3 grid grid-cols-12 gap-1.5">
                        <button
                          type="button"
                          onClick={() => openRadioCheckModal(group.label, group.entries)}
                          className="col-span-4 flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-sky-500/20 text-xs font-black text-sky-200 ring-1 ring-sky-400/40"
                        >
                          <Radio className="h-3.5 w-3.5" />
                          Radio
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditInside(first)}
                          className="col-span-2 flex min-h-[44px] items-center justify-center rounded-xl bg-white/10 text-white"
                          title="Editar sector / unidad"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openMaydayForEntries(group.label, group.entries)}
                          className="col-span-2 flex min-h-[44px] items-center justify-center rounded-xl bg-red-600/80 text-white"
                          title="Activar MAYDAY / LUNAAR"
                        >
                          <ShieldAlert className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (group.entries.length === 1) {
                              setPending({ kind: 'exit', entry: first });
                              setExitPressure('');
                              setExitObs(first.observations);
                            } else if (
                              window.confirm(
                                `¿Registrar egreso de toda la unidad ${group.label} (${group.entries.length} vol.)?`,
                              )
                            ) {
                              registerUnitExit(group.entries.map((e) => e.id));
                              showToast(`Egreso unidad ${group.label}`, 'ok');
                            }
                          }}
                          className="col-span-4 flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[#f08312] text-xs font-black text-[#083148]"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Egreso
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {insideEntries.map((entry) => {
                  const elapsed = getElapsedMs(entry.enteredAt, null, nowMs);
                  const level = getTimerLevel(elapsed, warningMinutes, criticalMinutes);
                  const rc = getRadioCheckStatus(entry, radioCheckMinutes, nowMs);
                  const cardClasses =
                    level === 'critical' || entry.missedRadioCalls >= 2
                      ? 'border-red-500 bg-red-950/55 animate-pulse-critical'
                      : level === 'warning' || rc.overdue || entry.missedRadioCalls === 1
                        ? 'border-amber-400 bg-amber-950/35'
                        : 'border-emerald-500/40 bg-[#062436]';

                  return (
                    <article
                      key={entry.id}
                      className={`flex flex-col justify-between rounded-2xl border-2 p-4 ${cardClasses}`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="truncate text-lg font-black text-white">
                              {entry.volunteerName}
                            </h3>
                            <p className="text-xs text-slate-300">
                              {entry.unitName ? `${entry.unitName} · ` : ''}
                              {entry.volunteerRegistry ? `#${entry.volunteerRegistry} · ` : ''}
                              {entry.volunteerCompany}
                            </p>
                          </div>
                          <div className="text-right">
                            <div
                              className={`font-mono text-2xl font-black leading-none ${
                                level === 'critical'
                                  ? 'text-red-300'
                                  : level === 'warning'
                                    ? 'text-amber-300'
                                    : 'text-emerald-300'
                              }`}
                            >
                              {formatElapsed(elapsed)}
                            </div>
                            <span className="mt-1 inline-block font-mono text-[10px] font-bold text-sky-200">
                              Rad: {rc.overdue ? 'VENCIDO' : formatElapsed(rc.remainingMs)}
                            </span>
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-bold text-white">
                            <MapPin className="h-3.5 w-3.5 text-[#f08312]" />
                            {entry.sector}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-900/70 px-2.5 py-1 font-mono font-bold text-slate-200">
                            <Wind className="h-3 w-3" />
                            {formatPressure(entry.lastPressure, entry.pressureUnit)}
                          </span>
                          {entry.eraInternalNumber && (
                            <span className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-200">
                              ERA {entry.eraInternalNumber}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-12 gap-1.5">
                        <button
                          type="button"
                          onClick={() => openRadioCheckModal(entry.volunteerName, [entry])}
                          className="col-span-4 flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-sky-500/20 text-xs font-black text-sky-200"
                        >
                          <Radio className="h-3.5 w-3.5" />
                          Radio
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditInside(entry)}
                          className="col-span-2 flex min-h-[44px] items-center justify-center rounded-xl bg-white/10 text-white"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openMaydayForEntries(
                              entry.unitName || entry.volunteerName,
                              [entry],
                            )
                          }
                          className="col-span-2 flex min-h-[44px] items-center justify-center rounded-xl bg-red-600/80 text-white"
                        >
                          <ShieldAlert className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPending({ kind: 'exit', entry });
                            setExitPressure('');
                            setExitObs(entry.observations);
                          }}
                          className="col-span-4 flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[#f08312] text-xs font-black text-[#083148]"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Egreso
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Modal Chequeo Radial CBC-IT-01-03 §4.3 */}
      {radioTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-sky-400/50 bg-[#083148] p-5 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-black text-white">
                  <Radio className="h-5 w-5 text-sky-400" />
                  Chequeo radial: {radioTarget.label}
                </h3>
                <p className="mt-1 text-xs italic text-sky-200/90">
                  &ldquo;Control a {radioTarget.label}, informe presión (la menor del grupo) y ubicación&rdquo;
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRadioTarget(null)}
                className="rounded-xl bg-white/10 p-2 text-slate-300"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Presión menor ({pressureUnit})
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={radioPressure}
                  onChange={(e) => setRadioPressure(e.target.value)}
                  placeholder={`Ej. ${pressureUnit === 'psi' ? '2200' : '150'}`}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-3 font-mono text-lg font-black text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Ubicación actual
                </label>
                <input
                  type="text"
                  value={radioLocation}
                  onChange={(e) => setRadioLocation(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-3 text-sm font-semibold text-white"
                />
              </div>
            </div>

            <input
              type="text"
              value={radioNote}
              onChange={(e) => setRadioNote(e.target.value)}
              placeholder="Nota (ej. solicita relevo, sin humo, temperatura alta)"
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
            />

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => submitRadioCheck('Conforme')}
                className="min-h-[52px] rounded-xl bg-emerald-500 px-3 py-2 text-sm font-black text-slate-950"
              >
                Conforme
              </button>
              <button
                type="button"
                onClick={() => submitRadioCheck('Con problemas')}
                className="min-h-[52px] rounded-xl bg-amber-400 px-3 py-2 text-sm font-black text-slate-950"
              >
                Con problemas
              </button>
              <button
                type="button"
                onClick={() => submitRadioCheck('Sin respuesta')}
                className="min-h-[52px] rounded-xl bg-red-600 px-3 py-2 text-sm font-black text-white"
              >
                Sin respuesta
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              IT-01-03: si no contesta, repetir 2 veces (máx. 1 min entre llamadas). A la 2da sin respuesta se abre la ficha MAYDAY / RIT automáticamente.
            </p>
          </div>
        </div>
      )}

      {/* Modal MAYDAY / LUNAAR (CBC-IT-01-05) */}
      {maydayOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <form
            onSubmit={submitMayday}
            className="max-h-[92vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-2xl border-2 border-red-500 bg-[#2a0a0a] p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-xl font-black text-red-200">
                  <ShieldAlert className="h-6 w-6 text-red-400" />
                  MAYDAY × 3 — Ficha LUNAAR
                </h3>
                <p className="text-xs text-red-200/80">
                  CBC-IT-01-05 · Avisar de inmediato al OBAC y jefe RIT.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMaydayOpen(false)}
                className="rounded-xl bg-white/10 p-2 text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="text-xs font-bold text-red-100">
                L — Localización
                <input
                  type="text"
                  value={mLoc}
                  onChange={(e) => setMLoc(e.target.value)}
                  placeholder="Ej. Piso 2 Lado 2 Cuad. A"
                  className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2.5 text-sm text-white ring-1 ring-red-400/40"
                />
              </label>
              <label className="text-xs font-bold text-red-100">
                U — Unidad y Compañía
                <input
                  type="text"
                  value={mUnitCo}
                  onChange={(e) => setMUnitCo(e.target.value)}
                  placeholder="Ej. Ataque 1 · Séptima Cía."
                  className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2.5 text-sm text-white ring-1 ring-red-400/40"
                />
              </label>
              <label className="text-xs font-bold text-red-100 sm:col-span-2">
                N — Nombre(s) del personal
                <input
                  type="text"
                  value={mNames}
                  onChange={(e) => setMNames(e.target.value)}
                  className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2.5 text-sm text-white ring-1 ring-red-400/40"
                />
              </label>
              <label className="text-xs font-bold text-red-100">
                A — Aire remanente
                <input
                  type="text"
                  value={mAir}
                  onChange={(e) => setMAir(e.target.value)}
                  placeholder={`Ej. 700 ${pressureUnit}`}
                  className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2.5 text-sm text-white ring-1 ring-red-400/40"
                />
              </label>
              <label className="text-xs font-bold text-red-100">
                Frecuencia RIT asignada
                <select
                  value={mRitFreq}
                  onChange={(e) => setMRitFreq(e.target.value)}
                  className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2.5 text-sm text-white ring-1 ring-red-400/40"
                >
                  {CBC_FREQUENCIES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-bold text-red-100 sm:col-span-2">
                A — Acciones que está realizando
                <input
                  type="text"
                  value={mActions}
                  onChange={(e) => setMActions(e.target.value)}
                  placeholder="Ej. buscando ventana, perfil defensivo"
                  className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2.5 text-sm text-white ring-1 ring-red-400/40"
                />
              </label>
              <label className="text-xs font-bold text-red-100 sm:col-span-2">
                R — Recursos necesarios
                <input
                  type="text"
                  value={mResources}
                  onChange={(e) => setMResources(e.target.value)}
                  placeholder="Ej. RIT, escala, herramienta corte"
                  className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2.5 text-sm text-white ring-1 ring-red-400/40"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMaydayOpen(false)}
                className="rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-red-600 px-5 py-2.5 text-sm font-black text-white shadow-lg"
              >
                ACTIVAR MAYDAY
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal editar posición / unidad */}
      {editingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg space-y-3 rounded-2xl border border-white/15 bg-[#083148] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black text-white">
                  Actualizar posición / unidad
                </h3>
                <p className="text-xs text-slate-300">
                  {editingEntry.volunteerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="rounded-xl bg-white/10 p-2 text-slate-300"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <input
              type="text"
              value={editUnit}
              onChange={(e) => setEditUnit(e.target.value)}
              placeholder="Unidad (ej. A-1, ByR-1)"
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm font-bold text-white"
            />

            <div className="flex flex-wrap gap-1.5">
              {CBC_SIDES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setEditSide(s)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-extrabold ${
                    editSide === s
                      ? 'bg-[#f08312] text-[#083148]'
                      : 'bg-white/10 text-slate-200'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-400">Cuad:</span>
              {CBC_QUADRANTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setEditQuad(editQuad === q ? '' : q)}
                  className={`h-8 w-8 rounded-lg text-xs font-black ${
                    editQuad === q
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-white/10 text-slate-200'
                  }`}
                >
                  {q}
                </button>
              ))}
              <select
                value={editFloor}
                onChange={(e) => setEditFloor(e.target.value)}
                className="ml-auto rounded-lg bg-slate-900 px-2 py-1.5 text-xs font-bold text-white"
              >
                <option value="">Piso (opc.)</option>
                {CBC_FLOORS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              value={editTask}
              onChange={(e) => setEditTask(e.target.value)}
              placeholder="Tarea"
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
            />
            <textarea
              rows={2}
              value={editObs}
              onChange={(e) => setEditObs(e.target.value)}
              placeholder="Observaciones"
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={saveEditInside}
                className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-black text-slate-950"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
