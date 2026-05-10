create extension if not exists "uuid-ossp";

create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  full_name text,
  device_name text default 'ESP32 Boost Converter',
  target_voltage double precision not null default 24,
  controller_mode text not null default 'LINEAR_REGRESSION',
  last_heartbeat_at timestamp with time zone,
  hardware_status text not null default 'Disconnected',
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

alter table public.user_profiles
  add column if not exists last_heartbeat_at timestamp with time zone,
  add column if not exists controller_mode text default 'LINEAR_REGRESSION',
  add column if not exists hardware_status text default 'Disconnected';

update public.user_profiles
set
  hardware_status = coalesce(hardware_status, 'Disconnected'),
  controller_mode = coalesce(controller_mode, 'LINEAR_REGRESSION');

alter table public.user_profiles
  alter column hardware_status set not null,
  alter column controller_mode set not null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do update
  set email = excluded.email,
      updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

update public.user_profiles
set updated_at = now()
where updated_at is null;

create table if not exists public.readings (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  voltage double precision not null,
  duty_cycle double precision not null,
  pwm_value integer not null,
  target_voltage double precision not null default 24,
  ai_status text not null default 'Warmup',
  stability_score double precision not null default 0,
  controller_mode text not null default 'LINEAR_REGRESSION',
  status text not null,
  created_at timestamp with time zone not null default now()
);

alter table public.readings
  add column if not exists duty_cycle double precision,
  add column if not exists pwm_value integer,
  add column if not exists target_voltage double precision default 24,
  add column if not exists ai_status text default 'Warmup',
  add column if not exists controller_mode text default 'LINEAR_REGRESSION',
  add column if not exists stability_score double precision default 0;

update public.readings
set
  duty_cycle = coalesce(duty_cycle, 45),
  pwm_value = coalesce(pwm_value, 115),
  target_voltage = coalesce(target_voltage, 24),
  ai_status = coalesce(ai_status, 'Warmup'),
  controller_mode = coalesce(controller_mode, 'LINEAR_REGRESSION'),
  stability_score = coalesce(stability_score, 0);

alter table public.readings
  alter column duty_cycle set not null,
  alter column pwm_value set not null,
  alter column target_voltage set not null,
  alter column ai_status set not null,
  alter column controller_mode set not null,
  alter column stability_score set not null;

create index if not exists readings_user_id_created_at_idx
  on public.readings (user_id, created_at desc);

alter table public.readings enable row level security;
alter table public.user_profiles enable row level security;

drop policy if exists "Users can read their own profile" on public.user_profiles;
create policy "Users can read their own profile"
on public.user_profiles
for select
using (auth.uid() = id);

drop policy if exists "Users can insert their own profile" on public.user_profiles;
create policy "Users can insert their own profile"
on public.user_profiles
for insert
with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.user_profiles;
create policy "Users can update their own profile"
on public.user_profiles
for update
using (auth.uid() = id)
with check (auth.uid() = id);

drop policy if exists "Users can read their own readings" on public.readings;
create policy "Users can read their own readings"
on public.readings
for select
using (auth.uid() = user_id);

drop policy if exists "Users can insert their own readings" on public.readings;
create policy "Users can insert their own readings"
on public.readings
for insert
with check (auth.uid() = user_id);

drop policy if exists "Users can update their own readings" on public.readings;
create policy "Users can update their own readings"
on public.readings
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own readings" on public.readings;
create policy "Users can delete their own readings"
on public.readings
for delete
using (auth.uid() = user_id);
