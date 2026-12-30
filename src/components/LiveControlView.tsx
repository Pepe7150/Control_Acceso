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
  Search,
  ShieldAlert,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import { DEFAULT_SECTORS, QUICK_TASKS } from '../constants';
import { useAccess } from '../context/AccessContext';
import { useNfcScanner } from '../hooks/useNfcScanner';
import type { AccessEntry, EraEquipmentRef, Volunteer } from '../types';
import {
  displayNfcUid,
  findActiveEntryForEra,
  findActiveEntryForVolunteer,
  findEraByNfc,
  findVolunteerByNfc,
  formatElapsed,
  formatTime,
  getElapsedMs,
  getTimerLevel,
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

export const LiveControlView: React.FC<LiveControlViewProps> = ({
  onOpenSettings,
  onOpenNewIncident,
}) => {
  const {
    state,
    activeIncident,
    insideEntries,
    activeEntries,
    registerEntry,
    registerExit,
    updateEntryDetails,
    upsertVolunteer,
    linkNfcToVolunteer,
    updateSettings,
  } = useAccess();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [searchQuery, setSearchQuery] = useState('');
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'warn' | 'err' } | null>(null);

  // Entry form state
  const [sector, setSector] = useState(state.settings.defaultSector);
  const [task, setTask] = useState('');
  const [entryPressure, setEntryPressure] = useState('');
  const [entryObs, setEntryObs] = useState('');

  // Exit form state
  const [exitPressure, setExitPressure] = useState('');
  const [exitObs, setExitObs] = useState('');

  // Unknown tag quick registration
  const [quickVolName, setQuickVolName] = useState('');
  const [quickVolRegistry, setQuickVolRegistry] = useState('');
  const [linkTargetVolId, setLinkTargetVolId] = useState('');

  // Edit sector modal for someone already inside
  const [editingEntry, setEditingEntry] = useState<AccessEntry | null>(null);
  const [editSector, setEditSector] = useState('');
  const [editTask, setEditTask] = useState('');
  const [editObs, setEditObs] = useState('');

  // Track which entry IDs already triggered warning/critical audio alert
  const alertedMapRef = useRef<Map<string, 'warning' | 'critical'>>(new Map());

  const warningMinutes = activeIncident?.warningMinutes ?? state.settings.warningMinutes;
  const criticalMinutes = activeIncident?.criticalMinutes ?? state.settings.criticalMinutes;

  const showToast = (text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 3500);
  };

  // Reloj en vivo de 1 segundo
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Alertas sonoras únicas cuando un voluntario cruza un umbral
  useEffect(() => {
    if (!state.settings.alertSoundEnabled || insideEntries.length === 0) return;
    let triggerLevel: 'warning' | 'critical' | null = null;
    for (const entry of insideEntries) {
      const elapsed = getElapsedMs(entry.enteredAt, null, nowMs);
      const level = getTimerLevel(elapsed, warningMinutes, criticalMinutes);
      if (level === 'ok') continue;
      const prev = alertedMapRef.current.get(entry.id);
      if (level === 'critical' && prev !== 'critical') {
        alertedMapRef.current.set(entry.id, 'critical');
        triggerLevel = 'critical';
      } else if (level === 'warning' && !prev) {
        alertedMapRef.current.set(entry.id, 'warning');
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
  }, [nowMs, insideEntries, warningMinutes, criticalMinutes, state.settings.alertSoundEnabled]);

  const handleNfcRead = (uid: string) => {
    unlockScanAudio();
    const vol = findVolunteerByNfc(state.volunteers, uid);
    const era = findEraByNfc(state.eraCatalog, uid);

    if (vol) {
      if (state.settings.soundEnabled) playScanBeep();
      const existing = activeIncident
        ? findActiveEntryForVolunteer(state.entries, activeIncident.id, vol.id, uid)
        : undefined;
      if (existing) {
        setPending({ kind: 'exit', entry: existing });
        setExitPressure(existing.exitPressureBar?.toString() ?? '');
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
        setSector(state.settings.defaultSector);
        setTask('');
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
        setExitPressure(existing.exitPressureBar?.toString() ?? '');
        setExitObs(existing.observations);
        showToast(
          `ERA ${era.internalNumber || era.serialNumber} asignado a ${existing.volunteerName} (adentro).`,
          'warn',
        );
      } else if (pending?.kind === 'entry') {
        setPending({ ...pending, era, eraNfcUid: uid });
        showToast(
          era.status === 'No Operativo'
            ? `ALERTA: ERA ${era.internalNumber} figura NO OPERATIVO en Bitácora ERA`
            : `ERA ${era.internalNumber || era.serialNumber} asociado al ingreso.`,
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
        setSector(state.settings.defaultSector);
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
    if (!q) return state.volunteers.filter((v) => v.active).slice(0, 8);
    return state.volunteers.filter((v) => matchesVolunteerQuery(v, q)).slice(0, 12);
  }, [state.volunteers, searchQuery]);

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
      setExitPressure(existing.exitPressureBar?.toString() ?? '');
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
      setSector(state.settings.defaultSector);
      setTask('');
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
    const pressure = entryPressure.trim() ? Number(entryPressure) : null;
    registerEntry({
      volunteer: pending.volunteer,
      volunteerName: name,
      volunteerNfcUid: pending.volunteerNfcUid,
      era: pending.era,
      eraNfcUid: pending.eraNfcUid,
      sector,
      task,
      entryPressureBar: Number.isFinite(pressure) ? pressure : null,
      observations: entryObs,
    });
    showToast(`INGRESO registrado: ${name}`, 'ok');
    setPending(null);
    setEntryPressure('');
    setEntryObs('');
    setTask('');
  };

  const confirmExit = () => {
    if (!pending || pending.kind !== 'exit') return;
    const pressure = exitPressure.trim() ? Number(exitPressure) : null;
    registerExit({
      entryId: pending.entry.id,
      exitPressureBar: Number.isFinite(pressure) ? pressure : null,
      observations: exitObs,
    });
    showToast(`EGRESO registrado: ${pending.entry.volunteerName}`, 'ok');
    setPending(null);
    setExitPressure('');
    setExitObs('');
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
    if (vol) {
      selectVolunteerManually(vol);
    } else {
      setPending(null);
    }
  };

  const openEditInside = (entry: AccessEntry) => {
    setEditingEntry(entry);
    setEditSector(entry.sector);
    setEditTask(entry.task);
    setEditObs(entry.observations);
  };

  const saveEditInside = () => {
    if (!editingEntry) return;
    updateEntryDetails(editingEntry.id, {
      sector: editSector.trim() || state.settings.defaultSector,
      task: editTask.trim(),
      observations: editObs.trim(),
    });
    showToast(`Sector actualizado: ${editingEntry.volunteerName}`, 'ok');
    setEditingEntry(null);
  };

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
                : 'bg-red-500 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Aviso si no hay incidente activo */}
      {!activeIncident && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#f08312]/40 bg-[#f08312]/10 px-4 py-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-amber-200">
            <AlertTriangle className="h-5 w-5 shrink-0 text-[#f08312]" />
            <span>
              Sin emergencia seleccionada. Puedes crear una o escanear directo para iniciar en <strong>Modo rápido</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenNewIncident}
            className="rounded-xl bg-[#f08312] px-4 py-2 text-sm font-extrabold text-[#083148] hover:bg-[#ff9426]"
          >
            Nueva emergencia
          </button>
        </div>
      )}

      {/* Split Layout optimizado para tablet horizontal */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* COLUMNA IZQUIERDA: Escáner NFC y Acción Rápida */}
        <section className="space-y-4 lg:col-span-5">
          {/* Control NFC principal (botones grandes para guantes) */}
          <div className="rounded-2xl border border-white/10 bg-[#083148] p-4 shadow-xl">
            <div className="flex items-center justify-between gap-2 pb-3">
              <div className="flex items-center gap-2">
                <Nfc className={`h-5 w-5 ${nfc.active ? 'text-emerald-400' : 'text-[#f08312]'}`} />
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
                title="Activar o silenciar alertas sonoras"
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
              className={`flex min-h-[72px] w-full items-center justify-center gap-3 rounded-2xl px-5 py-4 text-lg font-black tracking-wide transition active:scale-[0.99] ${
                nfc.active
                  ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25'
                  : 'bg-[#f08312] text-[#083148] shadow-lg shadow-[#f08312]/25 hover:bg-[#ff9426]'
              }`}
            >
              <Nfc className={`h-7 w-7 ${nfc.active ? 'animate-pulse' : ''}`} />
              {nfc.active ? 'NFC ACTIVO — PAUSAR' : 'ACTIVAR LECTURA NFC'}
            </button>

            <p className="mt-2.5 text-xs text-slate-300">
              {nfc.error ? (
                <span className="font-semibold text-amber-300">{nfc.error}</span>
              ) : (
                nfc.statusMessage
              )}
            </p>
            {nfc.lastUid && (
              <p className="mt-1 text-[11px] text-slate-400">
                Último UID leído: <span className="font-mono text-slate-200">{displayNfcUid(nfc.lastUid)}</span>
                {' · '}Anti-rebote: {state.settings.nfcDebounceSeconds}s
              </p>
            )}
          </div>

          {/* Tarjeta de acción contextual (Ingreso / Egreso / Desconocido) */}
          {pending?.kind === 'entry' && (
            <div className="space-y-3 rounded-2xl border-2 border-emerald-400/60 bg-[#072638] p-4 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-black text-emerald-300">
                    <LogIn className="h-3.5 w-3.5" />
                    REGISTRAR INGRESO
                  </span>
                  <h3 className="mt-2 text-xl font-black text-white">
                    {pending.volunteer?.fullName || pending.volunteerName || 'Selecciona voluntario'}
                  </h3>
                  {pending.volunteer?.registryNumber && (
                    <p className="text-xs text-slate-300">
                      Reg. {pending.volunteer.registryNumber} · {pending.volunteer.company}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  className="rounded-xl bg-white/10 p-2 text-slate-300 hover:bg-white/20"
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
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-4 py-3 text-base font-semibold text-white placeholder:text-slate-500 focus:border-[#f08312] focus:outline-none"
                />
              )}

              {/* Selector de Sector con botones grandes */}
              <div>
                <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-300 uppercase">
                  Sector
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {DEFAULT_SECTORS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSector(s)}
                      className={`rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                        sector === s
                          ? 'bg-[#f08312] text-[#083148]'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tarea rápida */}
              <div>
                <label className="mb-1.5 block text-xs font-bold tracking-wide text-slate-300 uppercase">
                  Tarea (opcional)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_TASKS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTask(task === t ? '' : t)}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                        task === t
                          ? 'bg-sky-400 text-slate-950'
                          : 'bg-white/5 text-slate-300 hover:bg-white/15'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Equipo ERA asociado */}
              <div className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-300 uppercase">
                  <Wind className="h-3.5 w-3.5 text-sky-400" />
                  ERA asociado (opcional o escanea el tag ERA)
                </label>
                <select
                  value={pending.era?.id ?? ''}
                  onChange={(e) => {
                    const selected =
                      state.eraCatalog.find((x) => x.id === e.target.value) ?? null;
                    setPending({ ...pending, era: selected, eraNfcUid: selected?.nfcUids[0] ?? '' });
                  }}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm font-semibold text-white focus:border-[#f08312] focus:outline-none"
                >
                  <option value="">Sin equipo ERA asignado</option>
                  {state.eraCatalog.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.internalNumber || eq.serialNumber} — {eq.type} ({eq.status})
                    </option>
                  ))}
                </select>
                {pending.era && pending.era.status !== 'Operativo' && (
                  <div className="flex items-center gap-2 rounded-xl bg-red-500/20 px-3 py-2 text-xs font-extrabold text-red-200 ring-1 ring-red-400/50">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-red-400" />
                    ALERTA: Este ERA figura como &ldquo;{pending.era.status}&rdquo; en Bitácora ERA.
                  </div>
                )}
              </div>

              {/* Presión y observación */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="number"
                  inputMode="numeric"
                  value={entryPressure}
                  onChange={(e) => setEntryPressure(e.target.value)}
                  placeholder="Presión (bar)"
                  className="rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm font-semibold text-white placeholder:text-slate-500 focus:border-[#f08312] focus:outline-none"
                />
                <input
                  type="text"
                  value={entryObs}
                  onChange={(e) => setEntryObs(e.target.value)}
                  placeholder="Observación rápida"
                  className="rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#f08312] focus:outline-none sm:col-span-2"
                />
              </div>

              <button
                type="button"
                onClick={confirmEntry}
                className="flex min-h-[60px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-lg font-black text-slate-950 shadow-lg shadow-emerald-500/25 hover:bg-emerald-400 active:scale-[0.99]"
              >
                <CheckCircle2 className="h-6 w-6" />
                CONFIRMAR INGRESO
              </button>
            </div>
          )}

          {pending?.kind === 'exit' && (
            <div className="space-y-3 rounded-2xl border-2 border-[#f08312] bg-[#072638] p-4 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[#f08312]/20 px-2.5 py-1 text-xs font-black text-[#f08312]">
                    <LogOut className="h-3.5 w-3.5" />
                    YA ESTÁ ADENTRO — EGRESO
                  </span>
                  <h3 className="mt-2 text-xl font-black text-white">
                    {pending.entry.volunteerName}
                  </h3>
                  <p className="text-xs text-slate-300">
                    {pending.entry.sector}
                    {pending.entry.task ? ` · ${pending.entry.task}` : ''}
                    {' · '}Entrada {formatTime(pending.entry.enteredAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  className="rounded-xl bg-white/10 p-2 text-slate-300 hover:bg-white/20"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-slate-950/60 px-4 py-3">
                <span className="text-xs font-bold text-slate-400 uppercase">
                  Tiempo adentro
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
                  placeholder="Presión salida"
                  className="rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm font-semibold text-white placeholder:text-slate-500 focus:border-[#f08312] focus:outline-none"
                />
                <input
                  type="text"
                  value={exitObs}
                  onChange={(e) => setExitObs(e.target.value)}
                  placeholder="Observación de salida"
                  className="rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#f08312] focus:outline-none sm:col-span-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    openEditInside(pending.entry);
                    setPending(null);
                  }}
                  className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl bg-white/10 px-3 py-3 text-sm font-extrabold text-white hover:bg-white/20"
                >
                  <Pencil className="h-4 w-4" />
                  Cambiar sector
                </button>
                <button
                  type="button"
                  onClick={confirmExit}
                  className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl bg-[#f08312] px-3 py-3 text-base font-black text-[#083148] hover:bg-[#ff9426]"
                >
                  <LogOut className="h-5 w-5" />
                  EGRESO
                </button>
              </div>
            </div>
          )}

          {pending?.kind === 'unknown' && (
            <div className="space-y-3 rounded-2xl border-2 border-amber-400/70 bg-[#072638] p-4 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400/20 px-2.5 py-1 text-xs font-black text-amber-300">
                    TAG NFC NO VINCULADO
                  </span>
                  <p className="mt-1.5 font-mono text-sm font-bold text-white">
                    {displayNfcUid(pending.uid)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  className="rounded-xl bg-white/10 p-2 text-slate-300 hover:bg-white/20"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-2 rounded-xl bg-slate-950/50 p-3">
                <p className="text-xs font-bold text-slate-300">
                  Opción 1: Vincular a voluntario existente
                </p>
                <select
                  value={linkTargetVolId}
                  onChange={(e) => setLinkTargetVolId(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2.5 text-sm text-white"
                >
                  <option value="">Selecciona voluntario...</option>
                  {state.volunteers.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.fullName} {v.registryNumber ? `(#${v.registryNumber})` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!linkTargetVolId}
                  onClick={handleLinkUnknownToExisting}
                  className="w-full rounded-xl bg-sky-500 px-3 py-2.5 text-sm font-extrabold text-slate-950 disabled:opacity-40"
                >
                  Vincular y continuar
                </button>
              </div>

              <div className="space-y-2 rounded-xl bg-slate-950/50 p-3">
                <p className="text-xs font-bold text-slate-300">
                  Opción 2: Crear voluntario nuevo con este tag
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={quickVolName}
                    onChange={(e) => setQuickVolName(e.target.value)}
                    placeholder="Nombre completo"
                    className="col-span-2 rounded-xl border border-white/15 bg-slate-900 px-3 py-2.5 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={quickVolRegistry}
                    onChange={(e) => setQuickVolRegistry(e.target.value)}
                    placeholder="N° Reg."
                    className="rounded-xl border border-white/15 bg-slate-900 px-3 py-2.5 text-sm text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleQuickCreateVolunteerFromTag}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2.5 text-sm font-extrabold text-slate-950"
                >
                  <UserPlus className="h-4 w-4" />
                  Crear y registrar ingreso
                </button>
              </div>
            </div>
          )}

          {/* Búsqueda manual (siempre disponible por si falla un tag) */}
          <div className="rounded-2xl border border-white/10 bg-[#083148] p-4 shadow-xl">
            <div className="mb-2.5 flex items-center justify-between gap-2">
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
                  setSector(state.settings.defaultSector);
                }}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-white/20"
              >
                + Visita / otro
              </button>
            </div>

            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nombre, N° registro o compañía..."
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-4 py-3 text-sm font-semibold text-white placeholder:text-slate-500 focus:border-[#f08312] focus:outline-none"
            />

            <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {filteredVolunteers.length === 0 ? (
                <p className="py-3 text-center text-xs text-slate-400">
                  {state.volunteers.length === 0
                    ? 'Aún no hay voluntarios cargados. Agrégalos en la pestaña Voluntarios o usa "+ Visita / otro".'
                    : 'Sin coincidencias para esa búsqueda.'}
                </p>
              ) : (
                filteredVolunteers.map((v) => {
                  const isInside = activeIncident
                    ? Boolean(findActiveEntryForVolunteer(state.entries, activeIncident.id, v.id))
                    : false;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => selectVolunteerManually(v)}
                      className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-left transition ${
                        isInside
                          ? 'bg-[#f08312]/15 ring-1 ring-[#f08312]/40 hover:bg-[#f08312]/25'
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
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-black ${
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

        {/* COLUMNA DERECHA: Tablero en vivo */}
        <section className="space-y-4 lg:col-span-7">
          {/* KPIs superiores */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-[#083148] p-3.5">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase">
                <Users className="h-3.5 w-3.5 text-emerald-400" />
                Adentro
              </p>
              <p className="mt-1 text-3xl font-black text-white">
                {insideEntries.length}
              </p>
            </div>
            <div
              className={`rounded-2xl border p-3.5 ${
                warningCount > 0
                  ? 'border-amber-400/60 bg-amber-500/15'
                  : 'border-white/10 bg-[#083148]'
              }`}
            >
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300 uppercase">
                <Clock className="h-3.5 w-3.5" />
                Aviso
              </p>
              <p className="mt-1 text-3xl font-black text-amber-300">
                {warningCount}
              </p>
            </div>
            <div
              className={`rounded-2xl border p-3.5 ${
                criticalCount > 0
                  ? 'border-red-500/80 bg-red-500/20'
                  : 'border-white/10 bg-[#083148]'
              }`}
            >
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-red-300 uppercase">
                <AlertTriangle className="h-3.5 w-3.5" />
                Críticos
              </p>
              <p className="mt-1 text-3xl font-black text-red-300">
                {criticalCount}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-2xl border border-white/10 bg-[#083148] p-3.5 text-left transition hover:border-[#f08312]/60"
            >
              <p className="text-[11px] font-bold text-slate-400 uppercase">
                Umbrales
              </p>
              <p className="mt-1 text-lg font-black text-white">
                {warningMinutes} / {criticalMinutes}{' '}
                <span className="text-xs font-semibold text-slate-400">min</span>
              </p>
              <p className="text-[10px] font-semibold text-[#f08312]">
                Tocar para editar
              </p>
            </button>
          </div>

          {/* Lista de tarjetas en vivo */}
          <div className="rounded-2xl border border-white/10 bg-[#083148] p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-white">
                Personal en zona caliente
              </h2>
              <span className="text-xs font-semibold text-slate-400">
                Total registros: {activeEntries.length}
              </span>
            </div>

            {insideEntries.length === 0 ? (
              <div className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-slate-950/30 p-8 text-center">
                <Users className="mb-3 h-10 w-10 text-slate-600" />
                <p className="text-base font-bold text-slate-300">
                  No hay voluntarios registrados adentro
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  Activa el lector NFC o selecciona un voluntario manualmente para registrar su ingreso.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {insideEntries.map((entry) => {
                  const elapsed = getElapsedMs(entry.enteredAt, null, nowMs);
                  const level = getTimerLevel(elapsed, warningMinutes, criticalMinutes);
                  const cardClasses =
                    level === 'critical'
                      ? 'border-red-500 bg-red-950/55 animate-pulse-critical'
                      : level === 'warning'
                        ? 'border-amber-400 bg-amber-950/40'
                        : 'border-emerald-500/40 bg-[#062436]';
                  const timerClasses =
                    level === 'critical'
                      ? 'text-red-300'
                      : level === 'warning'
                        ? 'text-amber-300'
                        : 'text-emerald-300';

                  return (
                    <article
                      key={entry.id}
                      className={`flex flex-col justify-between rounded-2xl border-2 p-4 transition ${cardClasses}`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="truncate text-lg font-black text-white">
                              {entry.volunteerName}
                            </h3>
                            <p className="text-xs text-slate-300">
                              {entry.volunteerRegistry ? `#${entry.volunteerRegistry} · ` : ''}
                              {entry.volunteerCompany}
                            </p>
                          </div>
                          <div className="text-right">
                            <div className={`font-mono text-2xl font-black leading-none ${timerClasses}`}>
                              {formatElapsed(elapsed)}
                            </div>
                            <span className="mt-1 inline-block text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                              {level === 'critical'
                                ? 'RELEVO URGENTE'
                                : level === 'warning'
                                  ? 'AVISO TIEMPO'
                                  : 'EN CURSO'}
                            </span>
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-bold text-white">
                            <MapPin className="h-3.5 w-3.5 text-[#f08312]" />
                            {entry.sector}
                          </span>
                          {entry.task && (
                            <span className="rounded-lg bg-sky-500/15 px-2.5 py-1 font-semibold text-sky-200">
                              {entry.task}
                            </span>
                          )}
                          {entry.eraInternalNumber && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-bold ${
                                entry.eraStatusSnapshot &&
                                entry.eraStatusSnapshot !== 'Operativo'
                                  ? 'bg-red-500/30 text-red-200 ring-1 ring-red-400'
                                  : 'bg-slate-800 text-slate-200'
                              }`}
                            >
                              <Wind className="h-3 w-3" />
                              ERA {entry.eraInternalNumber}
                            </span>
                          )}
                        </div>

                        <p className="mt-2 text-[11px] text-slate-400">
                          Ingreso: {formatTime(entry.enteredAt)}
                          {entry.entryPressureBar !== null
                            ? ` · ${entry.entryPressureBar} bar`
                            : ''}
                        </p>
                        {entry.observations && (
                          <p className="mt-1 text-xs text-amber-100/90">
                            {entry.observations}
                          </p>
                        )}
                      </div>

                      <div className="mt-3 grid grid-cols-5 gap-2">
                        <button
                          type="button"
                          onClick={() => openEditInside(entry)}
                          className="col-span-2 flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-extrabold text-white hover:bg-white/20"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Sector
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPending({ kind: 'exit', entry });
                            setExitPressure('');
                            setExitObs(entry.observations);
                          }}
                          className="col-span-3 flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-[#f08312] px-3 text-sm font-black text-[#083148] hover:bg-[#ff9426]"
                        >
                          <LogOut className="h-4 w-4" />
                          EGRESO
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

      {/* Modal editar sector/observación de voluntario adentro */}
      {editingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-white/15 bg-[#083148] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black text-white">
                  Actualizar posición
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

            <div className="flex flex-wrap gap-1.5">
              {DEFAULT_SECTORS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setEditSector(s)}
                  className={`rounded-xl px-3 py-2 text-xs font-extrabold ${
                    editSector === s
                      ? 'bg-[#f08312] text-[#083148]'
                      : 'bg-white/10 text-slate-200'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={editTask}
              onChange={(e) => setEditTask(e.target.value)}
              placeholder="Tarea"
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-4 py-3 text-sm text-white"
            />
            <textarea
              rows={2}
              value={editObs}
              onChange={(e) => setEditObs(e.target.value)}
              placeholder="Observaciones"
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-4 py-3 text-sm text-white"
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
