
-- IQ SHYN Supabase schema. Run in Supabase SQL Editor.
create type public.user_role as enum ('student','admin');
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null,
 choice_subject text not null,
 region text not null,
 whatsapp text not null,
 role public.user_role not null default 'student',
 created_at timestamptz not null default now()
);
create table public.subjects (
 id uuid primary key default gen_random_uuid(),
 name text not null unique,
 created_at timestamptz not null default now()
);
insert into public.subjects(name) values ('Математика'),('Логика'),('Оқу сауаттылығы'),('Ағылшын тілі'),('Қазақстан тарихы') on conflict do nothing;
create table public.tasks (
 id uuid primary key default gen_random_uuid(),
 title text not null,
 subject_id uuid references public.subjects(id) on delete set null,
 description text not null default '',
 task_type text not null default 'text' check(task_type in ('text','quiz')),
 quiz_json jsonb not null default '[]'::jsonb,
 max_points integer not null default 10 check(max_points>=0),
 published boolean not null default true,
 deadline timestamptz,
 created_by uuid references public.profiles(id),
 created_at timestamptz not null default now()
);
create table public.submissions (
 id uuid primary key default gen_random_uuid(),
 task_id uuid not null references public.tasks(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 answer text not null default '',
 quiz_answers jsonb not null default '[]'::jsonb,
 score integer,
 feedback text not null default '',
 status text not null default 'submitted' check(status in ('submitted','graded')),
 submitted_at timestamptz not null default now(),
 graded_at timestamptz,
 unique(task_id,student_id)
);
create table public.daily_plans (
 id uuid primary key default gen_random_uuid(),
 plan_date date not null default current_date,
 title text not null,
 subject_id uuid references public.subjects(id) on delete set null,
 description text not null default '',
 created_by uuid references public.profiles(id),
 created_at timestamptz not null default now()
);
create table public.plan_checks (
 id uuid primary key default gen_random_uuid(),
 plan_id uuid not null references public.daily_plans(id) on delete cascade,
 student_id uuid not null references public.profiles(id) on delete cascade,
 completed boolean not null default false,
 updated_at timestamptz not null default now(),
 unique(plan_id,student_id)
);
create table public.study_sessions (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete cascade,
 subject_id uuid references public.subjects(id) on delete set null,
 started_at timestamptz not null,
 ended_at timestamptz not null,
 duration_seconds integer not null check(duration_seconds>0 and duration_seconds<=86400),
 created_at timestamptz not null default now()
);
create index submissions_student_idx on public.submissions(student_id);
create index study_student_idx on public.study_sessions(student_id);
create index tasks_published_idx on public.tasks(published,created_at desc);
create index plans_date_idx on public.daily_plans(plan_date);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='admin') $$;

alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.tasks enable row level security;
alter table public.submissions enable row level security;
alter table public.daily_plans enable row level security;
alter table public.plan_checks enable row level security;
alter table public.study_sessions enable row level security;

-- Public leaderboard only exposes name and points via aggregate RPC, not private registration fields.
create policy "profile own or admin read" on public.profiles for select to authenticated using (id=auth.uid() or public.is_admin());
create policy "student create own profile" on public.profiles for insert to authenticated with check (id=auth.uid() and role='student');
create policy "student update own profile" on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid() and role='student');
create policy "subjects visible signed in" on public.subjects for select to authenticated using(true);
create policy "admin manages subjects" on public.subjects for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "published tasks visible" on public.tasks for select to authenticated using(published or public.is_admin());
create policy "admin manages tasks" on public.tasks for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "student sees own submissions or admin" on public.submissions for select to authenticated using(student_id=auth.uid() or public.is_admin());
create policy "student submits own work" on public.submissions for insert to authenticated with check(student_id=auth.uid() and score is null and status='submitted');
create policy "student may edit own ungraded submission" on public.submissions for update to authenticated using(student_id=auth.uid() and score is null) with check(student_id=auth.uid() and score is null);
create policy "admin grades submissions" on public.submissions for update to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "plans visible signed in" on public.daily_plans for select to authenticated using(true);
create policy "admin manages plans" on public.daily_plans for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "student own plan checks" on public.plan_checks for select to authenticated using(student_id=auth.uid() or public.is_admin());
create policy "student manages own plan checks" on public.plan_checks for all to authenticated using(student_id=auth.uid()) with check(student_id=auth.uid());
create policy "student own study sessions or admin" on public.study_sessions for select to authenticated using(student_id=auth.uid() or public.is_admin());
create policy "student adds own study session" on public.study_sessions for insert to authenticated with check(student_id=auth.uid());
create policy "admin views sessions" on public.study_sessions for all to authenticated using(public.is_admin()) with check(public.is_admin());

-- Safe public leaderboard RPC. It does not reveal phone, region, or choice subject.
create or replace function public.leaderboard()
returns table(student_id uuid, full_name text, total_points bigint)
language sql stable security definer set search_path=public
as $$
 select p.id,p.full_name,coalesce(sum(s.score),0)::bigint
 from public.profiles p left join public.submissions s on s.student_id=p.id and s.status='graded'
 where p.role='student'
 group by p.id,p.full_name order by total_points desc,p.full_name asc;
$$;
grant execute on function public.leaderboard() to authenticated;

-- Signup trigger creates a student profile from metadata.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
 insert into public.profiles(id,full_name,choice_subject,region,whatsapp,role)
 values(new.id,coalesce(new.raw_user_meta_data->>'full_name','Оқушы'),
 coalesce(new.raw_user_meta_data->>'choice_subject','Математика'),
 coalesce(new.raw_user_meta_data->>'region',''),
 coalesce(new.raw_user_meta_data->>'whatsapp',''),'student');
 return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Admin setup: first sign up with your email, then run this with your account UUID:
-- update public.profiles set role='admin' where id='YOUR_AUTH_USER_UUID';
