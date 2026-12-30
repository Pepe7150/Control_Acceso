-- Esquema para Control de Acceso en Incendios (Supabase compartido con Bitácora ERA)
-- IMPORTANTE: Este script NO modifica ni elimina ninguna tabla era_*.
-- Solo crea tablas nuevas con prefijo access_* y lee era_equipment opcionalmente desde la app.
-- Ejecuta este script en el SQL Editor de tu proyecto Supabase.

create table if not exists public.access_volunteers (
  id text primary key,
  full_name text not null,
  registry_number text not null default '',
  company text not null default 'Séptima Compañía',
  role text not null default 'Voluntario',
  active boolean not null default true,
  nfc_uids jsonb not null default '[]'::jsonb,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.access_incidents (
  id text primary key,
  code text not null default '',
  title text not null,
  location text not null default '',
  incident_type text not null default 'Incendio estructural',
  status text not null default 'Activo' check (status in ('Activo', 'Cerrado')),
  commander text not null default '',
  warning_minutes integer not null default 15,
  critical_minutes integer not null default 20,
  started_at timestamptz not null default now(),
  closed_at timestamptz,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.access_entries (
  id text primary key,
  incident_id text not null references public.access_incidents(id) on delete cascade,
  volunteer_id text references public.access_volunteers(id) on delete set null,
  volunteer_name text not null,
  volunteer_registry text not null default '',
  volunteer_company text not null default '',
  volunteer_nfc_uid text not null default '',
  era_equipment_id text,
  era_internal_number text not null default '',
  era_serial_number text not null default '',
  era_nfc_uid text not null default '',
  era_status_snapshot text not null default '',
  sector text not null default 'Zona Caliente',
  task text not null default '',
  entry_pressure_bar integer,
  exit_pressure_bar integer,
  status text not null default 'Dentro' check (status in ('Dentro', 'Fuera')),
  entered_at timestamptz not null default now(),
  exited_at timestamptz,
  observations text not null default '',
  recorded_by text not null default '',
  updated_at timestamptz not null default now()
);

-- Índices para consultas rápidas durante emergencias
create index if not exists idx_access_volunteers_registry
  on public.access_volunteers (registry_number);
create index if not exists idx_access_incidents_status
  on public.access_incidents (status, started_at desc);
create index if not exists idx_access_entries_incident
  on public.access_entries (incident_id, status, entered_at desc);
create index if not exists idx_access_entries_volunteer
  on public.access_entries (volunteer_id, status);

-- Permisos para API REST (Publishable / Anon Key)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table
  public.access_volunteers,
  public.access_incidents,
  public.access_entries
to anon, authenticated;

-- Asegura lectura opcional sobre era_equipment si existe (no modifica su esquema ni políticas)
do $$
begin
  if to_regclass('public.era_equipment') is not null then
    execute 'grant select on table public.era_equipment to anon, authenticated';
  end if;
end
$$;

-- Políticas RLS abiertas para operación interna con Anon / Publishable Key
-- (mismo patrón utilizado en Bitácora ERA)
alter table public.access_volunteers enable row level security;
alter table public.access_incidents enable row level security;
alter table public.access_entries enable row level security;

drop policy if exists "Acceso lectura/escritura voluntarios" on public.access_volunteers;
create policy "Acceso lectura/escritura voluntarios" on public.access_volunteers
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "Acceso lectura/escritura incidentes" on public.access_incidents;
create policy "Acceso lectura/escritura incidentes" on public.access_incidents
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "Acceso lectura/escritura ingresos" on public.access_entries;
create policy "Acceso lectura/escritura ingresos" on public.access_entries
  for all to anon, authenticated using (true) with check (true);
