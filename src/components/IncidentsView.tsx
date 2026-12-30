import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  MapPin,
  Plus,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { INCIDENT_TYPES } from '../constants';
import { useAccess } from '../context/AccessContext';
import {
  formatDateTime,
  formatElapsed,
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
    selectIncident,
    closeIncident,
    reopenIncident,
  } = useAccess();

  const [formOpen, setFormOpen] = useState(showCreateModal);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [incidentType, setIncidentType] = useState<string>(INCIDENT_TYPES[0]);
  const [commander, setCommander] = useState(state.settings.operatorName);
  const [notes, setNotes] = useState('');

  const isModalVisible = formOpen || showCreateModal;
  const closeModal = () => {
    setFormOpen(false);
    onCloseCreateModal?.();
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    createIncident({
      code,
      title: title.trim() || `${incidentType}${location ? ` — ${location}` : ''}`,
      location,
      incidentType,
      commander,
      notes,
    });
    setCode('');
    setTitle('');
    setLocation('');
    setNotes('');
    closeModal();
    onGoLive();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-white">Emergencias e historial</h2>
          <p className="text-xs text-slate-400">
            Crea o selecciona un incidente activo, cierra emergencias y exporta la bitácora a Excel.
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

      {/* Lista de incidentes */}
      {state.incidents.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#083148]/60 p-10 text-center">
          <p className="text-base font-bold text-slate-200">
            Aún no hay emergencias registradas
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Crea tu primera emergencia o práctica para comenzar el control de ingreso y egreso.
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
                      {isSelected && (
                        <span className="rounded-lg bg-[#f08312]/20 px-2 py-0.5 text-[11px] font-bold text-[#f08312]">
                          ACTUAL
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
                  <p>
                    Inicio: {formatDateTime(inc.startedAt)}
                    {inc.closedAt ? ` · Cierre: ${formatDateTime(inc.closedAt)}` : ''}
                  </p>
                  {inc.commander && (
                    <p className="flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
                      Encargado: {inc.commander}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-400">
                    Umbrales: {inc.warningMinutes} min aviso / {inc.criticalMinutes} min crítico
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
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
                        if (window.confirm(msg)) {
                          closeIncident(inc.id);
                        }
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

      {/* Resumen de movimientos del incidente seleccionado */}
      {activeIncident && (
        <div className="rounded-2xl border border-white/10 bg-[#083148] p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-white">
              Registro de movimientos: {activeIncident.title}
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
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-400">
                  <th className="py-2 pr-3">Estado</th>
                  <th className="py-2 pr-3">Voluntario</th>
                  <th className="py-2 pr-3">Sector / Tarea</th>
                  <th className="py-2 pr-3">ERA</th>
                  <th className="py-2 pr-3">Entrada</th>
                  <th className="py-2 pr-3">Salida</th>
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
                      <td className="py-2.5 pr-3 font-bold text-white">
                        {e.volunteerName}
                      </td>
                      <td className="py-2.5 pr-3">
                        {e.sector}
                        {e.task ? ` · ${e.task}` : ''}
                      </td>
                      <td className="py-2.5 pr-3">
                        {e.eraInternalNumber || '—'}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {formatDateTime(e.enteredAt)}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {e.exitedAt ? formatDateTime(e.exitedAt) : '—'}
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

      {/* Modal crear incidente */}
      {isModalVisible && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-xl space-y-4 rounded-2xl border border-white/15 bg-[#083148] p-5 shadow-2xl"
          >
            <h3 className="text-xl font-black text-white">Nueva emergencia</h3>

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
                  Tipo de emergencia
                </label>
                <select
                  value={incidentType}
                  onChange={(e) => setIncidentType(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm font-bold text-white"
                >
                  {INCIDENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-300">
                Nombre o referencia
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Incendio casa habitación O'Higgins"
                className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm font-semibold text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Dirección / Lugar
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Calle y esquina"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Encargado / Comandante
                </label>
                <input
                  type="text"
                  value={commander}
                  onChange={(e) => setCommander(e.target.value)}
                  placeholder="Oficial a cargo"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-300">
                Observaciones iniciales
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
              />
            </div>

            <p className="text-xs text-slate-400">
              Usará los umbrales actuales: <strong>{state.settings.warningMinutes} min</strong> aviso /{' '}
              <strong>{state.settings.criticalMinutes} min</strong> crítico (editables en Ajustes).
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
