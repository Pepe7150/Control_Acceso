import React, { useState } from 'react';
import {
  Cloud,
  CloudOff,
  Flame,
  Radio,
  Settings,
  Users,
  WifiOff,
} from 'lucide-react';
import { IncidentsView } from './components/IncidentsView';
import { LiveControlView } from './components/LiveControlView';
import { SettingsView } from './components/SettingsView';
import { VolunteersView } from './components/VolunteersView';
import { AccessProvider, useAccess } from './context/AccessContext';

type TabId = 'live' | 'incidents' | 'volunteers' | 'settings';

const AppShell: React.FC = () => {
  const {
    state,
    loaded,
    isOnline,
    syncing,
    activeIncident,
    insideEntries,
    triggerSync,
  } = useAccess();

  const [activeTab, setActiveTab] = useState<TabId>('live');
  const [openCreateIncident, setOpenCreateIncident] = useState(false);

  if (!loaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#051d2b] text-slate-300">
        Cargando Control de Acceso...
      </div>
    );
  }

  const tabs: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'live', label: 'Control en Vivo', icon: Radio },
    { id: 'incidents', label: 'Emergencias', icon: Flame },
    { id: 'volunteers', label: 'Voluntarios', icon: Users },
    { id: 'settings', label: 'Ajustes', icon: Settings },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#051d2b]">
      {/* Barra superior pensada para tablet horizontal */}
      <header className="no-print sticky top-0 z-30 border-b border-[#f08312]/35 bg-[#083148]/95 px-4 py-2.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#051d2b] ring-1 ring-white/15">
              <img
                src="/company-isotipo-blue.png"
                alt=""
                className="h-8 w-8 object-contain"
              />
            </div>
            <div>
              <h1 className="text-sm font-black tracking-tight text-white sm:text-base">
                Control de Acceso
              </h1>
              <p className="text-[11px] font-semibold text-slate-300">
                {activeIncident ? (
                  <>
                    <span className="text-[#f08312]">
                      {activeIncident.code ? `${activeIncident.code} · ` : ''}
                    </span>
                    {activeIncident.title} ·{' '}
                    <span className="text-emerald-300">
                      {insideEntries.length} adentro
                    </span>
                  </>
                ) : (
                  'Séptima Compañía · Sin emergencia activa'
                )}
              </p>
            </div>
          </div>

          {/* Navegación principal visible en tablet horizontal */}
          <nav className="hidden items-center gap-1 md:flex">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                    isActive
                      ? 'bg-[#f08312] text-[#083148]'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Estado conexión / nube */}
          <div className="flex items-center gap-2">
            {!isOnline && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-3 py-1.5 text-xs font-black text-amber-300 ring-1 ring-amber-400/40">
                <WifiOff className="h-3.5 w-3.5" />
                Offline
              </span>
            )}
            {state.cloudConfig.enabled ? (
              <button
                type="button"
                onClick={() => void triggerSync()}
                className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-sky-200 ring-1 ring-sky-400/40"
              >
                <Cloud className={`h-3.5 w-3.5 ${syncing ? 'animate-pulse' : ''}`} />
                {state.outbox.length > 0
                  ? `Cola (${state.outbox.length})`
                  : 'Nube'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-300"
              >
                <CloudOff className="h-3.5 w-3.5" />
                Local
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Contenido principal */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-4 pb-24 md:pb-6">
        {activeTab === 'live' && (
          <LiveControlView
            onOpenSettings={() => setActiveTab('settings')}
            onOpenNewIncident={() => {
              setOpenCreateIncident(true);
              setActiveTab('incidents');
            }}
          />
        )}
        {activeTab === 'incidents' && (
          <IncidentsView
            onGoLive={() => setActiveTab('live')}
            showCreateModal={openCreateIncident}
            onCloseCreateModal={() => setOpenCreateIncident(false)}
          />
        )}
        {activeTab === 'volunteers' && <VolunteersView />}
        {activeTab === 'settings' && <SettingsView />}
      </main>

      {/* Navegación inferior en pantallas pequeñas */}
      <nav className="no-print fixed right-0 bottom-0 left-0 z-40 border-t border-[#f08312]/35 bg-[#083148]/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md md:hidden">
        <div className="grid grid-cols-4 gap-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-bold ${
                  isActive ? 'text-[#f08312]' : 'text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

export function App() {
  return (
    <AccessProvider>
      <AppShell />
    </AccessProvider>
  );
}

export default App;
