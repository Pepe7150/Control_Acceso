import React, { useRef, useState } from 'react';
import {
  Bell,
  Cloud,
  Database,
  Download,
  Gauge,
  Minus,
  Plus,
  Radio,
  RefreshCw,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  CBC_CONTROL_POSTS,
  CBC_FREQUENCIES,
  CBC_SIDES,
} from '../constants';
import { useAccess } from '../context/AccessContext';
import type { AccessAppState } from '../types';
import { exportBackupJson } from '../utils/excelExport';
import { playTimerAlertBeep, unlockScanAudio } from '../utils/scanSound';

export const SettingsView: React.FC = () => {
  const {
    state,
    syncing,
    syncMessage,
    updateSettings,
    updateCloudConfig,
    triggerSync,
    importStateJson,
  } = useAccess();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as AccessAppState;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Formato inválido');
      }
      importStateJson(parsed);
      setImportNotice('Respaldo importado correctamente.');
    } catch {
      setImportNotice('No se pudo leer el archivo JSON de respaldo.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Parámetros operativos CBC */}
      <section className="space-y-4 rounded-2xl border border-white/10 bg-[#083148] p-5">
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-[#f08312]" />
          <h2 className="text-lg font-black text-white">
            Umbrales, radial y unidad de presión
          </h2>
        </div>

        {/* Selector PSI / BAR */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/40 p-3.5">
          <div className="flex items-center gap-2">
            <Gauge className="h-5 w-5 text-sky-400" />
            <div>
              <p className="text-sm font-bold text-white">Unidad de presión</p>
              <p className="text-[11px] text-slate-400">
                Por defecto: psi (también soporta bar)
              </p>
            </div>
          </div>
          <div className="inline-flex rounded-xl bg-slate-900 p-1">
            {(['psi', 'bar'] as const).map((unit) => (
              <button
                key={unit}
                type="button"
                onClick={() => updateSettings({ pressureUnit: unit })}
                className={`rounded-lg px-4 py-2 text-xs font-black uppercase ${
                  state.settings.pressureUnit === unit
                    ? 'bg-[#f08312] text-[#083148]'
                    : 'text-slate-300'
                }`}
              >
                {unit}
              </button>
            ))}
          </div>
        </div>

        {/* Monitoreo radial (IT-01-03 §4.3) */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/30 bg-sky-500/10 p-3.5">
          <div className="flex items-center gap-2">
            <Radio className="h-5 w-5 text-sky-400" />
            <div>
              <p className="text-sm font-bold text-white">
                Chequeo radial periódico
              </p>
              <p className="text-[11px] text-sky-200/80">
                CBC-IT-01-03 recomienda cada 10 minutos
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                updateSettings({
                  radioCheckMinutes: state.settings.radioCheckMinutes - 1,
                })
              }
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-14 text-center font-mono text-xl font-black text-sky-300">
              {state.settings.radioCheckMinutes}m
            </span>
            <button
              type="button"
              onClick={() =>
                updateSettings({
                  radioCheckMinutes: state.settings.radioCheckMinutes + 1,
                })
              }
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Aviso y crítico */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5">
            <label className="text-xs font-extrabold text-amber-300 uppercase">
              Aviso (amarillo) — min
            </label>
            <div className="mt-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    warningMinutes: state.settings.warningMinutes - 1,
                  })
                }
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white"
              >
                <Minus className="h-4 w-4" />
              </button>
              <input
                type="number"
                min={1}
                max={120}
                value={state.settings.warningMinutes}
                onChange={(e) =>
                  updateSettings({ warningMinutes: Number(e.target.value) || 1 })
                }
                className="w-16 rounded-xl bg-slate-950/60 py-1.5 text-center font-mono text-xl font-black text-amber-300"
              />
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    warningMinutes: state.settings.warningMinutes + 1,
                  })
                }
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-red-400/40 bg-red-500/10 p-3.5">
            <label className="text-xs font-extrabold text-red-300 uppercase">
              Crítico (rojo) — min
            </label>
            <div className="mt-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    criticalMinutes: state.settings.criticalMinutes - 1,
                  })
                }
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white"
              >
                <Minus className="h-4 w-4" />
              </button>
              <input
                type="number"
                min={2}
                max={180}
                value={state.settings.criticalMinutes}
                onChange={(e) =>
                  updateSettings({ criticalMinutes: Number(e.target.value) || 2 })
                }
                className="w-16 rounded-xl bg-slate-950/60 py-1.5 text-center font-mono text-xl font-black text-red-300"
              />
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    criticalMinutes: state.settings.criticalMinutes + 1,
                  })
                }
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Seguridad, sonidos y anti-rebote */}
        <div className="space-y-2.5 border-t border-white/10 pt-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-white">
              Exigir chequeo EPP + Radio antes de ingresar
            </span>
            <input
              type="checkbox"
              checked={state.settings.requireEppCheck}
              onChange={(e) =>
                updateSettings({ requireEppCheck: e.target.checked })
              }
              className="h-5 w-5 accent-[#f08312]"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-white">
              Pitidos de lectura, ingreso y egreso
            </span>
            <input
              type="checkbox"
              checked={state.settings.soundEnabled}
              onChange={(e) => updateSettings({ soundEnabled: e.target.checked })}
              className="h-5 w-5 accent-[#f08312]"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-white">
              Alertas sonoras de tiempo y chequeo radial
            </span>
            <input
              type="checkbox"
              checked={state.settings.alertSoundEnabled}
              onChange={(e) =>
                updateSettings({ alertSoundEnabled: e.target.checked })
              }
              className="h-5 w-5 accent-[#f08312]"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-bold text-white">
              Anti-doble lectura NFC (segundos)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    nfcDebounceSeconds: state.settings.nfcDebounceSeconds - 1,
                  })
                }
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-8 text-center font-mono text-lg font-black text-white">
                {state.settings.nfcDebounceSeconds}
              </span>
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    nfcDebounceSeconds: state.settings.nfcDebounceSeconds + 1,
                  })
                }
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              unlockScanAudio();
              playTimerAlertBeep(false);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20"
          >
            <Volume2 className="h-4 w-4 text-[#f08312]" />
            Probar sonido de alerta
          </button>
        </div>

        {/* Defaults CBC */}
        <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-300">
              Operador / Of. Seguridad por defecto
            </label>
            <input
              type="text"
              value={state.settings.operatorName}
              onChange={(e) => updateSettings({ operatorName: e.target.value })}
              placeholder="Tu nombre"
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-300">
              Lado por defecto
            </label>
            <select
              value={state.settings.defaultSide}
              onChange={(e) =>
                updateSettings({
                  defaultSide: e.target.value,
                  defaultSector: e.target.value,
                })
              }
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-sm text-white"
            >
              {CBC_SIDES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-300">
              Frecuencia por defecto
            </label>
            <select
              value={state.settings.defaultFrequency}
              onChange={(e) =>
                updateSettings({ defaultFrequency: e.target.value })
              }
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-sm text-white"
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
              Puesto de control por defecto
            </label>
            <select
              value={state.settings.defaultControlPost}
              onChange={(e) =>
                updateSettings({ defaultControlPost: e.target.value })
              }
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-sm text-white"
            >
              {CBC_CONTROL_POSTS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Supabase compartido con Bitácora ERA */}
      <section className="space-y-4 rounded-2xl border border-white/10 bg-[#083148] p-5">
        <div className="flex items-center gap-2">
          <Cloud className="h-5 w-5 text-sky-400" />
          <h2 className="text-lg font-black text-white">
            Supabase (compartido con Bitácora ERA)
          </h2>
        </div>
        <p className="text-xs text-slate-300">
          Usa las tablas nuevas <code className="font-mono text-[#f08312]">access_*</code>{' '}
          (re-ejecuta <code className="font-mono">supabase/access_control_schema.sql</code> para agregar las nuevas columnas CBC).{' '}
          <code className="font-mono text-sky-300">era_equipment</code> solo se lee y nunca se modifica.
        </p>

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-300">
              Supabase URL
            </label>
            <input
              type="url"
              value={state.cloudConfig.supabaseUrl}
              onChange={(e) =>
                updateCloudConfig({
                  supabaseUrl: e.target.value,
                  enabled: Boolean(
                    e.target.value.trim() && state.cloudConfig.supabaseAnonKey.trim(),
                  ),
                })
              }
              placeholder="https://tu-proyecto.supabase.co"
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-300">
              Anon / Publishable Key
            </label>
            <input
              type="password"
              value={state.cloudConfig.supabaseAnonKey}
              onChange={(e) =>
                updateCloudConfig({
                  supabaseAnonKey: e.target.value,
                  enabled: Boolean(
                    state.cloudConfig.supabaseUrl.trim() && e.target.value.trim(),
                  ),
                })
              }
              placeholder="eyJ... o sb_publishable_..."
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2.5 text-sm text-white"
            />
          </div>

          <label className="flex items-center gap-2 text-sm font-bold text-white">
            <input
              type="checkbox"
              checked={state.cloudConfig.enabled}
              onChange={(e) => updateCloudConfig({ enabled: e.target.checked })}
              className="h-5 w-5 accent-[#f08312]"
            />
            Habilitar sincronización con Supabase
          </label>

          <button
            type="button"
            disabled={syncing}
            onClick={() => void triggerSync()}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-sky-500 px-4 py-3 text-sm font-black text-slate-950 disabled:opacity-50"
          >
            <RefreshCw className={`h-5 w-5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing
              ? 'Sincronizando...'
              : `Sincronizar ahora (${state.outbox.length} en cola)`}
          </button>

          {(syncMessage || state.cloudConfig.lastError) && (
            <p className="rounded-xl bg-slate-950/60 px-3 py-2 text-xs text-slate-200">
              {syncMessage || state.cloudConfig.lastError}
            </p>
          )}

          {state.cloudConfig.lastSyncAt && (
            <p className="text-[11px] text-slate-400">
              Última sincronización:{' '}
              {new Date(state.cloudConfig.lastSyncAt).toLocaleString('es-CL')}
            </p>
          )}
        </div>

        <div className="space-y-2 border-t border-white/10 pt-4">
          <div className="flex items-center gap-2 text-sm font-extrabold text-white">
            <Database className="h-4 w-4 text-[#f08312]" />
            Respaldo local (JSON)
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => exportBackupJson(state)}
              className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/20"
            >
              <Download className="h-4 w-4" />
              Descargar respaldo
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/20"
            >
              <Upload className="h-4 w-4" />
              Importar respaldo
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={(e) => void handleImport(e)}
              className="hidden"
            />
          </div>
          {importNotice && (
            <p className="text-xs font-semibold text-emerald-300">
              {importNotice}
            </p>
          )}
        </div>
      </section>
    </div>
  );
};
