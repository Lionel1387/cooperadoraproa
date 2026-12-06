create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin')),
  created_at timestamptz not null default now()
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  dni text not null check (dni ~ '^[0-9]{7,9}$'),
  course text not null,
  cycle integer not null check (cycle between 2020 and 2100),
  created_at timestamptz not null default now(),
  unique (dni, cycle)
);

create table public.annual_fees (
  cycle integer primary key check (cycle between 2020 and 2100),
  amount_ars integer not null check (amount_ars >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  month integer not null check (month between 3 and 12),
  amount_ars integer not null check (amount_ars >= 0),
  paid_at timestamptz not null default now(),
  recorded_by uuid references auth.users (id) on delete set null,
  unique (student_id, month)
);

create table public.family_access_codes (
  student_id uuid primary key references public.students (id) on delete cascade,
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.family_lookup_rate_limits (
  key_hash text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0)
);

create index payments_student_id_idx on public.payments (student_id);
create index students_cycle_course_idx on public.students (cycle, course);

grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.students, public.annual_fees, public.payments to authenticated;
revoke all on public.profiles, public.students, public.annual_fees, public.payments from anon;
revoke all on public.family_access_codes, public.family_lookup_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.family_access_codes to authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where user_id = (select auth.uid())
      and role = 'admin'
  );
$$;

alter table public.profiles enable row level security;
alter table public.students enable row level security;
alter table public.annual_fees enable row level security;
alter table public.payments enable row level security;
alter table public.family_access_codes enable row level security;
alter table public.family_lookup_rate_limits enable row level security;

create policy "Admins can read their profile"
  on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Admins can manage students"
  on public.students for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Admins can manage annual fees"
  on public.annual_fees for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Admins can manage payments"
  on public.payments for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Admins can manage family access codes"
  on public.family_access_codes for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create or replace function public.consume_family_lookup_rate_limit(
  p_ip_key_hash text,
  p_dni_key_hash text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ip_count integer;
  v_dni_count integer;
  v_window timestamptz := date_trunc('minute', now());
begin
  if p_ip_key_hash !~ '^[0-9a-f]{64}$' or p_dni_key_hash !~ '^[0-9a-f]{64}$' then
    return false;
  end if;

  delete from public.family_lookup_rate_limits
  where window_started_at < now() - interval '1 day';

  insert into public.family_lookup_rate_limits as limits (key_hash, window_started_at, request_count)
  values (p_ip_key_hash, v_window, 1)
  on conflict (key_hash) do update
    set window_started_at = case
          when limits.window_started_at <= now() - interval '15 minutes' then v_window
          else limits.window_started_at
        end,
        request_count = case
          when limits.window_started_at <= now() - interval '15 minutes' then 1
          else limits.request_count + 1
        end
  returning request_count into v_ip_count;

  insert into public.family_lookup_rate_limits as limits (key_hash, window_started_at, request_count)
  values (p_dni_key_hash, v_window, 1)
  on conflict (key_hash) do update
    set window_started_at = case
          when limits.window_started_at <= now() - interval '15 minutes' then v_window
          else limits.window_started_at
        end,
        request_count = case
          when limits.window_started_at <= now() - interval '15 minutes' then 1
          else limits.request_count + 1
        end
  returning request_count into v_dni_count;

  return v_ip_count <= 15 and v_dni_count <= 15;
end;
$$;

create or replace function public.lookup_student_payments(
  p_dni text,
  p_code_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student record;
  v_months jsonb;
begin
  if p_dni !~ '^[0-9]{7,9}$' or p_code_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;

  select s.id, s.full_name, s.course, s.cycle
    into v_student
  from public.students as s
  join public.family_access_codes as c on c.student_id = s.id
  where s.dni = p_dni
    and s.cycle = (
      select max(current_student.cycle)
      from public.students as current_student
      where current_student.dni = p_dni
    )
    and c.code_hash = p_code_hash
    and c.active;

  if not found then
    return null;
  end if;

  select jsonb_agg(
    jsonb_build_object(
      'month', calendar.month,
      'paid', (payment.id is not null)
    )
    order by calendar.month
  )
    into v_months
  from generate_series(3, 12) as calendar(month)
  left join public.payments as payment
    on payment.student_id = v_student.id
    and payment.month = calendar.month;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'name', v_student.full_name,
      'course', v_student.course,
      'cycle', v_student.cycle
    ),
    'fee_amount_ars', (
      select fee.amount_ars
      from public.annual_fees as fee
      where fee.cycle = v_student.cycle
    ),
    'months', coalesce(v_months, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;

revoke all on function public.consume_family_lookup_rate_limit(text, text) from public, anon, authenticated;
grant execute on function public.consume_family_lookup_rate_limit(text, text) to service_role;

revoke all on function public.lookup_student_payments(text, text) from public, anon, authenticated;
grant execute on function public.lookup_student_payments(text, text) to service_role;
