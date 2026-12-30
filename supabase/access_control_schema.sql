-- Esquema para Control de Acceso en Incendios (Supabase compartido con Bitácora ERA)
-- Alineado con doctrina CBC: IT-01-01, IT-01-02, IT-01-03, IT-01-04, IT-01-05, PO-10-0-01/03/04 y Claves Radiales O.D. 94/2019.
-- IMPORTANTE: Este script NO modifica ni elimina ninguna tabla era_*.
-- Es idempotente: puede ejecutarse tanto en una BD limpia como sobre la versión anterior.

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
  incident_type text not null default '10-0-1 Casa habitación',
  status text not null default 'Activo' check (status in ('Activo', 'Cerrado')),
  commander text not null default '',
  obac text not null default '',
  safety_chief text not null default '',
  company_safety_officer text not null default '',
  radio_frequency text not null default 'Frecuencia 1',
  control_post text not null default 'Control de Acceso',
  pressure_unit text not null default 'psi',
  radio_check_minutes integer not null default 10,
  warning_minutes integer not null default 15,
  critical_minutes integer not null default 20,
  has_accident_or_novelty boolean not null default false,
  novelty_summary text not null default '',
  mayday_events jsonb not null default '[]'::jsonb,
  evacuation_events jsonb not null default '[]'::jsonb,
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
  unit_name text not null default '',
  era_equipment_id text,
  era_internal_number text not null default '',
  era_serial_number text not null default '',
  era_nfc_uid text not null default '',
  era_status_snapshot text not null default '',
  sector text not null default 'Lado 1',
  sector_side text not null default 'Lado 1',
  sector_quadrant text not null default '',
  sector_floor text not null default '',
  task text not null default '',
  epp_verified boolean not null default false,
  radio_verified boolean not null default false,
  pressure_unit text not null default 'psi',
  entry_pressure_bar integer,
  entry_pressure integer,
  last_pressure integer,
  last_pressure_at timestamptz,
  exit_pressure_bar integer,
  exit_pressure integer,
  radio_checks jsonb not null default '[]'::jsonb,
  last_radio_check_at timestamptz,
  missed_radio_calls integer not null default 0,
  status text not null default 'Dentro' check (status in ('Dentro', 'Fuera')),
  entered_at timestamptz not null default now(),
  exited_at timestamptz,
  observations text not null default '',
  recorded_by text not null default '',
  updated_at timestamptz not null default now()
);

-- Migraciones aditivas seguras para bases ya creadas con la versión inicial
alter table public.access_incidents add column if not exists obac text not null default '';
alter table public.access_incidents add column if not exists safety_chief text not null default '';
alter table public.access_incidents add column if not exists company_safety_officer text not null default '';
alter table public.access_incidents add column if not exists radio_frequency text not null default 'Frecuencia 1';
alter table public.access_incidents add column if not exists control_post text not null default 'Control de Acceso';
alter table public.access_incidents add column if not exists pressure_unit text not null default 'psi';
alter table public.access_incidents add column if not exists radio_check_minutes integer not null default 10;
alter table public.access_incidents add column if not exists has_accident_or_novelty boolean not null default false;
alter table public.access_incidents add column if not exists novelty_summary text not null default '';
alter table public.access_incidents add column if not exists mayday_events jsonb not null default '[]'::jsonb;
alter table public.access_incidents add column if not exists evacuation_events jsonb not null default '[]'::jsonb;

alter table public.access_entries add column if not exists unit_name text not null default '';
alter table public.access_entries add column if not exists sector_side text not null default 'Lado 1';
alter table public.access_entries add column if not exists sector_quadrant text not null default '';
alter table public.access_entries add column if not exists sector_floor text not null default '';
alter table public.access_entries add column if not exists epp_verified boolean not null default false;
alter table public.access_entries add column if not exists radio_verified boolean not null default false;
alter table public.access_entries add column if not exists pressure_unit text not null default 'psi';
alter table public.access_entries add column if not exists entry_pressure integer;
alter table public.access_entries add column if not exists last_pressure integer;
alter table public.access_entries add column if not exists last_pressure_at timestamptz;
alter table public.access_entries add column if not exists exit_pressure integer;
alter table public.access_entries add column if not exists radio_checks jsonb not null default '[]'::jsonb;
alter table public.access_entries add column if not exists last_radio_check_at timestamptz;
alter table public.access_entries add column if not exists missed_radio_calls integer not null default 0;

-- Índices para consultas rápidas durante emergencias
create index if not exists idx_access_volunteers_registry
  on public.access_volunteers (registry_number);
create index if not exists idx_access_incidents_status
  on public.access_incidents (status, started_at desc);
create index if not exists idx_access_entries_incident
  on public.access_entries (incident_id, status, entered_at desc);
create index if not exists idx_access_entries_volunteer
  on public.access_entries (volunteer_id, status);
create index if not exists idx_access_entries_unit
  on public.access_entries (incident_id, unit_name);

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
