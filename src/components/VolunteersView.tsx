import React, { useMemo, useState } from 'react';
import {
  Nfc,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
  Wind,
  X,
} from 'lucide-react';
import { VOLUNTEER_ROLES } from '../constants';
import { useAccess } from '../context/AccessContext';
import { useNfcScanner } from '../hooks/useNfcScanner';
import type { Volunteer } from '../types';
import {
  displayNfcUid,
  matchesVolunteerQuery,
  normalizeNfcUid,
} from '../utils/accessHelpers';
import { playScanBeep } from '../utils/scanSound';

export const VolunteersView: React.FC = () => {
  const {
    state,
    upsertVolunteer,
    deleteVolunteer,
    unlinkNfcFromVolunteer,
  } = useAccess();

  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Volunteer | null>(null);

  const [fullName, setFullName] = useState('');
  const [registryNumber, setRegistryNumber] = useState('');
  const [company, setCompany] = useState(state.settings.companyName);
  const [role, setRole] = useState<string>(VOLUNTEER_ROLES[0]);
  const [active, setActive] = useState(true);
  const [nfcUids, setNfcUids] = useState<string[]>([]);
  const [manualUid, setManualUid] = useState('');
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const nfc = useNfcScanner({
    debounceSeconds: 2,
    onScan: (uid) => {
      if (state.settings.soundEnabled) playScanBeep();
      const norm = normalizeNfcUid(uid);
      if (!norm) return;
      setNfcUids((prev) => (prev.includes(norm) ? prev : [...prev, norm]));
      setFeedback(`Tag leído y agregado: ${displayNfcUid(norm)}`);
    },
  });

  const openCreate = () => {
    setEditing(null);
    setFullName('');
    setRegistryNumber('');
    setCompany(state.settings.companyName);
    setRole(VOLUNTEER_ROLES[0]);
    setActive(true);
    setNfcUids([]);
    setManualUid('');
    setNotes('');
    setFeedback(null);
    setModalOpen(true);
  };

  const openEdit = (v: Volunteer) => {
    setEditing(v);
    setFullName(v.fullName);
    setRegistryNumber(v.registryNumber);
    setCompany(v.company);
    setRole(v.role);
    setActive(v.active);
    setNfcUids([...v.nfcUids]);
    setManualUid('');
    setNotes(v.notes);
    setFeedback(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    void nfc.stop();
    setModalOpen(false);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setFeedback('Ingresa el nombre completo del voluntario.');
      return;
    }
    upsertVolunteer({
      id: editing?.id,
      fullName,
      registryNumber,
      company,
      role,
      active,
      nfcUids,
      notes,
    });
    closeModal();
  };

  const addManualUid = () => {
    const norm = normalizeNfcUid(manualUid);
    if (!norm) return;
    setNfcUids((prev) => (prev.includes(norm) ? prev : [...prev, norm]));
    setManualUid('');
  };

  const filtered = useMemo(
    () => state.volunteers.filter((v) => matchesVolunteerQuery(v, query)),
    [state.volunteers, query],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-white">
            Voluntarios y tags NFC
          </h2>
          <p className="text-xs text-slate-400">
            Vincula uno o varios tags (uniforme, casco, tarjeta) a cada voluntario.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-[#f08312] px-4 py-2.5 text-sm font-black text-[#083148] hover:bg-[#ff9426]"
        >
          <UserPlus className="h-4 w-4" />
          Nuevo voluntario
        </button>
      </div>

      {/* Info catálogo ERA de solo lectura */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-400/25 bg-sky-500/10 px-4 py-3 text-xs text-sky-200">
        <div className="flex items-center gap-2 font-semibold">
          <Wind className="h-4 w-4 text-sky-400" />
          <span>
            Catálogo <strong>Bitácora ERA</strong> (solo lectura):{' '}
            <strong>{state.eraCatalog.length}</strong> equipos sincronizados
            {state.eraCatalog.filter((e) => e.status !== 'Operativo').length > 0 && (
              <>
                {' · '}
                <span className="text-amber-300">
                  {state.eraCatalog.filter((e) => e.status !== 'Operativo').length} no operativos / por revisar
                </span>
              </>
            )}
          </span>
        </div>
      </div>

      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar por nombre, N° registro, compañía o UID NFC..."
        className="w-full rounded-xl border border-white/15 bg-[#083148] px-4 py-3 text-sm font-semibold text-white placeholder:text-slate-400 focus:border-[#f08312] focus:outline-none"
      />

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#083148]/60 p-10 text-center">
          <p className="text-base font-bold text-slate-200">
            Sin voluntarios registrados todavía
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Agrega voluntarios aquí o créalos al instante al escanear un tag NFC desconocido.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((v) => (
            <article
              key={v.id}
              className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#083148] p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-black text-white">
                      {v.fullName}
                    </h3>
                    <p className="text-xs text-slate-300">
                      {v.registryNumber ? `Reg. #${v.registryNumber} · ` : ''}
                      {v.company}
                    </p>
                  </div>
                  <span
                    className={`rounded-lg px-2 py-0.5 text-[10px] font-black ${
                      v.active
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {v.active ? v.role : 'Inactivo'}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {v.nfcUids.length === 0 ? (
                    <span className="text-[11px] text-slate-500">
                      Sin tags NFC vinculados
                    </span>
                  ) : (
                    v.nfcUids.map((uid) => (
                      <span
                        key={uid}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-950/60 px-2 py-1 font-mono text-[10px] font-bold text-sky-200"
                      >
                        <Nfc className="h-3 w-3 text-[#f08312]" />
                        {displayNfcUid(uid)}
                        <button
                          type="button"
                          onClick={() => unlinkNfcFromVolunteer(v.id, uid)}
                          className="ml-0.5 text-slate-500 hover:text-red-400"
                          title="Quitar tag"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))
                  )}
                </div>
              </div>

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => openEdit(v)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar / Tags
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`¿Eliminar a ${v.fullName}?`)) {
                      deleteVolunteer(v.id);
                    }
                  }}
                  className="rounded-xl bg-red-500/15 p-2 text-red-300 hover:bg-red-500/25"
                  title="Eliminar voluntario"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal Crear / Editar Voluntario */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSave}
            className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border border-white/15 bg-[#083148] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-white">
                {editing ? 'Editar voluntario' : 'Nuevo voluntario'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                className="rounded-xl bg-white/10 p-2 text-slate-300"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Nombre completo
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm font-semibold text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  N° Registro
                </label>
                <input
                  type="text"
                  value={registryNumber}
                  onChange={(e) => setRegistryNumber(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm font-semibold text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Compañía
                </label>
                <input
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Cargo / Rol
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
                >
                  {VOLUNTEER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="h-4 w-4 accent-[#f08312]"
              />
              Voluntario activo
            </label>

            {/* Tags NFC */}
            <div className="space-y-2 rounded-xl border border-white/10 bg-slate-950/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-200">
                  Tags NFC (uniforme / casco / tarjeta)
                </p>
                <button
                  type="button"
                  onClick={() => void nfc.toggle()}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-black ${
                    nfc.active
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-[#f08312] text-[#083148]'
                  }`}
                >
                  <Nfc className="h-3.5 w-3.5" />
                  {nfc.active ? 'Escaneando...' : 'Escanear tag'}
                </button>
              </div>

              {(feedback || nfc.error) && (
                <p className="text-xs font-semibold text-amber-300">
                  {nfc.error || feedback}
                </p>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualUid}
                  onChange={(e) => setManualUid(e.target.value)}
                  placeholder="O escribir UID manual (ej. 04:A1:B2...)"
                  className="flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 font-mono text-xs text-white"
                />
                <button
                  type="button"
                  onClick={addManualUid}
                  className="rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {nfcUids.map((uid) => (
                  <span
                    key={uid}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-2.5 py-1 font-mono text-xs font-bold text-sky-200"
                  >
                    {displayNfcUid(uid)}
                    <button
                      type="button"
                      onClick={() =>
                        setNfcUids((prev) => prev.filter((x) => x !== uid))
                      }
                      className="text-sky-300 hover:text-red-300"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas opcionales"
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
            />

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
                className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-black text-slate-950"
              >
                Guardar voluntario
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
