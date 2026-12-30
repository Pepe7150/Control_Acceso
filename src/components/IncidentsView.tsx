import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  MapPin,
  Plus,
  Radio,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  CBC_CLAVES_10,
  CBC_CONTROL_POSTS,
  CBC_FREQUENCIES,
} from '../constants';
import { useAccess } from '../context/AccessContext';
import {
  formatDateTime,
  formatElapsed,
  formatPressure,
  getElapsedMs,
} from '../utils/accessHelpers';
import {
  exportAllHistoryToXlsx,
  exportIncidentToXlsx,
} from '../utils/excelExport';

interface IncidentsViewProps {
  onGoLive: () => void;
  showCreateModal?: boolean;
  onCloseCreateModal?: () => void;
}

export const IncidentsView: React.FC<IncidentsViewProps> = ({
  onGoLive,
  showCreateModal = false,
  onCloseCreateModal,
}) => {
  const {
    state,
    activeIncident,
    createIncident,
    updateIncident,
    selectIncident,
    closeIncident,
    reopenIncident,
  } = useAccess();

  const [formOpen, setFormOpen] = useState(showCreateModal);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [incidentType, setIncidentType] = useState<string>(CBC_CLAVES_10[1]);
  const [obac, setObac] = useState('');
  const [safetyChief, setSafetyChief] = useState('');
  const [companySafetyOfficer, setCompanySafetyOfficer] = useState(
    state.settings.operatorName,
  );
  const [radioFrequency, setRadioFrequency] = useState(
    state.settings.defaultFrequency,
  );
  const [controlPost, setControlPost] = useState(
    state.settings.defaultControlPost,
  );
  const [notes, setNotes] = useState('');

  const isModalVisible = formOpen || showCreateModal;
  const closeModal = () => {
    setFormOpen(false);
    onCloseCreateModal?.();
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const derivedCode = code.trim() || incidentType.split(' ')[0];
    createIncident({
      code: derivedCode,
      title:
        title.trim() || `${incidentType}${location ? ` — ${location}` : ''}`,
      location,
      incidentType,
      obac,
      safetyChief,
      companySafetyOfficer,
      radioFrequency,
      controlPost,
      notes,
    });
    setCode('');
    setTitle('');
    setLocation('');
    setObac('');
    setSafetyChief('');
    setNotes('');
    closeModal();
    onGoLive();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-white">
            Emergencias e historial CBC
          </h2>
          <p className="text-xs text-slate-400">
            Claves 10 (O.D. N°94/2019), roles de seguridad y exportación Excel para bitácora / informe mensual (antes del día 10).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => exportAllHistoryToXlsx(state)}
            className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/20"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
            Exportar todo
          </button>
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#f08312] px-4 py-2.5 text-sm font-black text-[#083148] hover:bg-[#ff9426]"
          >
            <Plus className="h-5 w-5" />
            Nueva emergencia
          </button>
        </div>
      </div>

      {state.incidents.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#083148]/60 p-10 text-center">
          <p className="text-base font-bold text-slate-200">
            Aún no hay emergencias registradas
          </p>
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#f08312] px-5 py-3 text-sm font-black text-[#083148]"
          >
            <Plus className="h-4 w-4" />
            Crear emergencia
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {state.incidents.map((inc) => {
            const entries = state.entries.filter((e) => e.incidentId === inc.id);
            const insideCount = entries.filter((e) => e.status === 'Dentro').length;
            const isSelected = activeIncident?.id === inc.id;

            return (
              <article
                key={inc.id}
                className={`rounded-2xl border-2 p-4 transition ${
                  isSelected
                    ? 'border-[#f08312] bg-[#083148]'
                    : 'border-white/10 bg-[#083148]/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-lg px-2 py-0.5 text-[11px] font-black ${
                          inc.status === 'Activo'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-700 text-slate-300'
                        }`}
                      >
                        {inc.status.toUpperCase()}
                      </span>
                      {inc.code && (
                        <span className="rounded-lg bg-white/10 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                          {inc.code}
                        </span>
                      )}
                      {inc.hasAccidentOrNovelty && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-red-500/25 px-2 py-0.5 text-[10px] font-black text-red-200">
                          <AlertTriangle className="h-3 w-3" />
                          7-8 / NOVEDAD
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-lg font-black text-white">
                      {inc.title}
                    </h3>
                    <p className="text-xs text-slate-300">{inc.incidentType}</p>
                  </div>
                  <div className="text-right text-xs text-slate-400">
                    <p className="font-bold text-white">{entries.length} mov.</p>
                    {insideCount > 0 && (
                      <p className="font-bold text-emerald-300">
                        {insideCount} adentro
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-3 space-y-1 text-xs text-slate-300">
                  {inc.location && (
                    <p className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[#f08312]" />
                      {inc.location}
                    </p>
                  )}
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1">
                      <Radio className="h-3.5 w-3.5 text-sky-400" />
                      {inc.radioFrequency}
                    </span>
                    <span>· {inc.controlPost}</span>
                    <span>· {inc.pressureUnit}</span>
                  </p>
                  {(inc.obac || inc.safetyChief || inc.companySafetyOfficer) && (
                    <p className="flex flex-wrap items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                      {inc.obac && <span>OBAC: {inc.obac}</span>}
                      {inc.safetyChief && <span>· Jefe Seg.: {inc.safetyChief}</span>}
                      {inc.companySafetyOfficer && (
                        <span>· Of. Seg. Cía: {inc.companySafetyOfficer}</span>
                      )}
                    </p>
                  )}
                  <p>
                    Inicio: {formatDateTime(inc.startedAt)}
                    {inc.closedAt ? ` · Cierre: ${formatDateTime(inc.closedAt)}` : ''}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Rad. c/{inc.radioCheckMinutes}m · Aviso {inc.warningMinutes}m · Crít. {inc.criticalMinutes}m
                    {inc.maydayEvents.length > 0 && ` · ${inc.maydayEvents.length} MAYDAY`}
                    {inc.evacuationEvents.length > 0 && ` · ${inc.evacuationEvents.length} SEE`}
                  </p>
                </div>

                <div className="mt-3 flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      updateIncident({
                        ...inc,
                        hasAccidentOrNovelty: !inc.hasAccidentOrNovelty,
                      })
                    }
                    className={`rounded-lg px-2.5 py-1 font-bold ${
                      inc.hasAccidentOrNovelty
                        ? 'bg-red-500/25 text-red-200 ring-1 ring-red-400/40'
                        : 'bg-white/5 text-slate-400 hover:bg-white/10'
                    }`}
                  >
                    {inc.hasAccidentOrNovelty
                      ? 'Marcado p/ informe día 10'
                      : 'Marcar novedad / 7-8'}
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {inc.status === 'Activo' && (
                    <button
                      type="button"
                      onClick={() => {
                        selectIncident(inc.id);
                        onGoLive();
                      }}
                      className="flex-1 rounded-xl bg-emerald-500 px-3 py-2.5 text-xs font-black text-slate-950"
                    >
                      Abrir tablero
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => exportIncidentToXlsx(inc, state.entries)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2.5 text-xs font-bold text-white hover:bg-white/20"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Excel
                  </button>
                  {inc.status === 'Activo' ? (
                    <button
                      type="button"
                      onClick={() => {
                        const msg =
                          insideCount > 0
                            ? `Hay ${insideCount} voluntario(s) aún adentro. ¿Cerrar incidente y marcar sus egresos automáticamente?`
                            : '¿Cerrar este incidente?';
                        if (window.confirm(msg)) closeIncident(inc.id);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-red-500/20 px-3 py-2.5 text-xs font-bold text-red-200 ring-1 ring-red-400/40"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cerrar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => reopenIncident(inc.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/20 px-3 py-2.5 text-xs font-bold text-sky-200"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reabrir
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Movimientos del incidente activo */}
      {activeIncident && (
        <div className="rounded-2xl border border-white/10 bg-[#083148] p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-white">
              Movimientos: {activeIncident.title}
            </h3>
            <button
              type="button"
              onClick={() => exportIncidentToXlsx(activeIncident, state.entries)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-300"
            >
              <Download className="h-3.5 w-3.5" />
              Descargar .xlsx
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-400">
                  <th className="py-2 pr-3">Estado</th>
                  <th className="py-2 pr-3">Unidad</th>
                  <th className="py-2 pr-3">Voluntario</th>
                  <th className="py-2 pr-3">Sectorización CBC</th>
                  <th className="py-2 pr-3">Presión IN / Últ / OUT</th>
                  <th className="py-2 pr-3">Radiales</th>
                  <th className="py-2">Tiempo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-slate-200">
                {state.entries
                  .filter((e) => e.incidentId === activeIncident.id)
                  .map((e) => (
                    <tr key={e.id}>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-black ${
                            e.status === 'Dentro'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-slate-700 text-slate-300'
                          }`}
                        >
                          {e.status}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-bold text-[#f08312]">
                        {e.unitName || '—'}
                      </td>
                      <td className="py-2.5 pr-3 font-bold text-white">
                        {e.volunteerName}
                      </td>
                      <td className="py-2.5 pr-3">{e.sector}</td>
                      <td className="py-2.5 pr-3 font-mono">
                        {formatPressure(e.entryPressure, e.pressureUnit)} /{' '}
                        {formatPressure(e.lastPressure, e.pressureUnit)} /{' '}
                        {formatPressure(e.exitPressure, e.pressureUnit)}
                      </td>
                      <td className="py-2.5 pr-3">
                        {e.radioChecks.length}
                      </td>
                      <td className="py-2.5 font-mono font-bold">
                        {formatElapsed(getElapsedMs(e.enteredAt, e.exitedAt))}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal crear incidente CBC */}
      {isModalVisible && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleCreate}
            className="max-h-[92vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-2xl border border-white/15 bg-[#083148] p-5 shadow-2xl"
          >
            <h3 className="text-xl font-black text-white">
              Nueva emergencia (CBC)
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Clave / Código
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Ej. 10-0-1"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm font-bold text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Clave 10 (O.D. N°94/2019)
                </label>
                <select
                  value={incidentType}
                  onChange={(e) => setIncidentType(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm font-bold text-white"
                >
                  {CBC_CLAVES_10.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Referencia (ej. Casa 2 pisos O'Higgins)"
                className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm font-semibold text-white"
              />
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Dirección / Esquina"
                className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  OBAC
                </label>
                <input
                  type="text"
                  value={obac}
                  onChange={(e) => setObac(e.target.value)}
                  placeholder="Oficial / bombero al mando"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Jefe de Seguridad
                </label>
                <input
                  type="text"
                  value={safetyChief}
                  onChange={(e) => setSafetyChief(e.target.value)}
                  placeholder="Cuerpo (IT-01-01)"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Of. Seguridad Cía.
                </label>
                <input
                  type="text"
                  value={companySafetyOfficer}
                  onChange={(e) => setCompanySafetyOfficer(e.target.value)}
                  placeholder="Casaquilla verde lima"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Frecuencia de trabajo
                </label>
                <select
                  value={radioFrequency}
                  onChange={(e) => setRadioFrequency(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
                >
                  {CBC_FREQUENCIES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Puesto de control
                </label>
                <select
                  value={controlPost}
                  onChange={(e) => setControlPost(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
                >
                  {CBC_CONTROL_POSTS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Observaciones iniciales"
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
            />

            <p className="text-xs text-slate-400">
              Presión: <strong>{state.settings.pressureUnit}</strong> · Chequeo radial c/
              <strong>{state.settings.radioCheckMinutes} min</strong> · Aviso/Crítico:{' '}
              <strong>
                {state.settings.warningMinutes} / {state.settings.criticalMinutes} min
              </strong>
              .
            </p>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#f08312] px-5 py-2.5 text-sm font-black text-[#083148]"
              >
                <CheckCircle2 className="h-4 w-4" />
                Iniciar emergencia
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
