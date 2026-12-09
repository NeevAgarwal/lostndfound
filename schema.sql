-- FindIt Supabase backend: run once in Supabase Dashboard > SQL Editor.
-- All client access uses the publishable/anon key plus these RLS policies.
-- Never put a Supabase secret/service-role key in browser code.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    full_name text not null check (char_length(trim(full_name)) between 2 and 120),
    email text not null unique,
    student_id text not null check (char_length(trim(student_id)) between 2 and 80),
    role text not null default 'student' check (role in ('student', 'authority')),
    approval_status text not null default 'pending' check (approval_status in ('pending', 'approved', 'rejected')),
    rejection_reason text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create unique index if not exists profiles_student_id_unique on public.profiles (lower(student_id));

create table if not exists public.items (
    id uuid primary key default gen_random_uuid(),
    reporter_id uuid not null references public.profiles(id),
    type text not null check (type in ('lost', 'found')),
    name text not null check (char_length(trim(name)) between 2 and 120),
    category text not null check (char_length(trim(category)) between 1 and 80),
    description text not null default '' check (char_length(description) <= 2000),
    location text not null check (char_length(trim(location)) between 1 and 160),
    date date not null,
    image_path text,
    status text not null check (status in ('lost', 'found', 'returned')),
    approval_status text not null default 'pending' check (approval_status in ('pending', 'approved', 'rejected')),
    approval_reason text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (status = type or status = 'returned'),
    check (image_path is null or image_path ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.jpg$')
);
alter table public.items drop constraint if exists items_status_check;
alter table public.items add constraint items_status_check check (status in ('lost', 'found', 'returned', 'resolved'));
alter table public.items drop constraint if exists items_check;
alter table public.items drop constraint if exists items_status_matches_type;
alter table public.items add constraint items_status_matches_type check (status = type or status in ('returned', 'resolved'));
create index if not exists items_public_search on public.items (approval_status, status, date desc);
create index if not exists items_reporter_created on public.items (reporter_id, created_at desc);
create unique index if not exists items_image_path_unique on public.items (image_path) where image_path is not null;

create table if not exists public.claims (
    id uuid primary key default gen_random_uuid(),
    item_id uuid not null references public.items(id) on delete cascade,
    claimant_id uuid not null references public.profiles(id),
    ownership_proof text not null check (char_length(trim(ownership_proof)) between 5 and 2000),
    additional_proof text not null default '' check (char_length(additional_proof) <= 2000),
    status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    rejection_reason text not null default '',
    created_at timestamptz not null default now(),
    reviewed_at timestamptz,
    reviewed_by uuid references public.profiles(id)
);
create index if not exists claims_review_queue on public.claims (status, created_at desc);
create index if not exists claims_claimant_created on public.claims (claimant_id, created_at desc);
drop index if exists public.one_pending_claim_per_item;
create unique index if not exists one_pending_claim_per_claimant_item
    on public.claims (item_id, claimant_id) where status = 'pending';

create table if not exists public.announcements (
    id uuid primary key default gen_random_uuid(),
    title text not null check (char_length(trim(title)) between 3 and 160),
    message text not null check (char_length(trim(message)) between 3 and 4000),
    category text not null default 'General' check (char_length(trim(category)) between 1 and 80),
    priority text not null default 'normal' check (priority in ('normal', 'high')),
    item_id uuid references public.items(id) on delete cascade,
    active boolean not null default true,
    created_by uuid references public.profiles(id),
    created_at timestamptz not null default now()
);
create index if not exists announcements_active_created on public.announcements (active, created_at desc);

create table if not exists public.audit_log (
    id bigint generated always as identity primary key,
    authority_id uuid not null references public.profiles(id),
    action text not null,
    target_type text not null,
    target_id text not null,
    note text not null default '',
    created_at timestamptz not null default now()
);
create index if not exists audit_log_created on public.audit_log (created_at desc);

-- Privileged predicates live in a non-exposed schema and are only called by RLS and RPCs.
create or replace function private.is_authority()
returns boolean
language sql stable security definer
set search_path = ''
as $$
    select exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid())
          and p.role = 'authority'
          and p.approval_status = 'approved'
    );
$$;

create or replace function private.is_approved_student()
returns boolean
language sql stable security definer
set search_path = ''
as $$
    select exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid())
          and p.role = 'student'
          and p.approval_status = 'approved'
    );
$$;
revoke all on function private.is_authority() from public, anon, authenticated;
revoke all on function private.is_approved_student() from public, anon, authenticated;
-- Policies call these functions under the requesting database role. Keep the schema
-- out of PostgREST's exposed schemas while granting only these two predicates.
grant usage on schema private to anon, authenticated;
grant execute on function private.is_authority() to anon, authenticated;
grant execute on function private.is_approved_student() to anon, authenticated;

-- Reporter contact and account identifiers are exposed only through this authority-gated view.
create or replace view public.authority_items with (security_barrier = true) as
select i.*, p.full_name as reporter_name, p.student_id as reporter_student_id, p.email as reporter_email
from public.items i
join public.profiles p on p.id = i.reporter_id
where private.is_authority();

create or replace view public.my_items with (security_barrier = true) as
select i.id, i.type, i.name, i.category, i.description, i.location, i.date, i.image_path,
       i.status, i.approval_status, i.approval_reason, i.created_at, i.updated_at
from public.items i
where i.reporter_id = auth.uid() and private.is_approved_student();

-- Every submitted report gets one public, privacy-safe announcement immediately.
create or replace function public.publish_item_announcement()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
    if not exists (select 1 from public.announcements a where a.item_id = new.id) then
        insert into public.announcements (title, message, category, priority, item_id, created_by)
        values (
            initcap(new.type) || ' item reported: ' || new.name,
            concat('A ', new.type, ' item was reported at ', new.location, '.'),
            new.category, 'normal', new.id, null
        );
    end if;
    return new;
end;
$$;
revoke all on function public.publish_item_announcement() from public, anon, authenticated;
drop trigger if exists publish_item_announcement_after_insert on public.items;
create trigger publish_item_announcement_after_insert
    after insert on public.items
    for each row execute function public.publish_item_announcement();

-- Backfill reports created before the automatic announcement trigger existed.
insert into public.announcements (title, message, category, priority, item_id, created_by)
select initcap(i.type) || ' item reported: ' || i.name,
       concat('A ', i.type, ' item was reported at ', i.location, '.'),
       i.category, 'normal', i.id, null
from public.items i
where i.approval_status in ('pending', 'approved')
  and i.status <> 'returned'
  and not exists (select 1 from public.announcements a where a.item_id = i.id);

-- Auth signups always become pending students. User metadata can never set role or approval.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
    student_name text := trim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
    student_number text := trim(coalesce(new.raw_user_meta_data ->> 'student_id', ''));
begin
    if char_length(student_name) < 2 or char_length(student_number) < 2 then
        raise exception 'Full name and college student ID are required.';
    end if;
    insert into public.profiles (id, full_name, email, student_id, role, approval_status)
    values (new.id, student_name, lower(new.email), student_number, 'student', 'pending');
    return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created_findit on auth.users;
create trigger on_auth_user_created_findit
    after insert on auth.users
    for each row execute function public.handle_new_user();

create or replace function public.sync_profile_email()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
    if new.email is distinct from old.email then
        update public.profiles set email = lower(new.email), updated_at = now() where id = new.id;
    end if;
    return new;
end;
$$;
revoke all on function public.sync_profile_email() from public, anon, authenticated;
drop trigger if exists on_auth_user_email_updated_findit on auth.users;
create trigger on_auth_user_email_updated_findit
    after update of email on auth.users
    for each row execute function public.sync_profile_email();

create or replace function public.review_student_account(p_student_id uuid, p_decision text, p_reason text default '')
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
    target public.profiles%rowtype;
    reason_text text := trim(coalesce(p_reason, ''));
begin
    if not private.is_authority() then raise exception 'College authority access is required.'; end if;
    if p_decision is null or p_decision not in ('approve', 'reject') then raise exception 'Invalid account decision.'; end if;
    if p_decision = 'reject' and char_length(reason_text) < 5 then raise exception 'A rejection reason of at least five characters is required.'; end if;
    select * into target from public.profiles where id = p_student_id for update;
    if not found or target.role <> 'student' or target.approval_status <> 'pending' then
        raise exception 'This student account is no longer waiting for review.';
    end if;
    update public.profiles
       set approval_status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
           rejection_reason = case when p_decision = 'reject' then reason_text else '' end,
           updated_at = now()
     where id = p_student_id;
    insert into public.audit_log (authority_id, action, target_type, target_id, note)
    values (auth.uid(), p_decision || '_student', 'student', p_student_id::text, reason_text);
end;
$$;

create or replace function public.review_item(p_item_id uuid, p_decision text, p_reason text default '')
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
    target public.items%rowtype;
    reason_text text := trim(coalesce(p_reason, ''));
begin
    if not private.is_authority() then raise exception 'College authority access is required.'; end if;
    if p_decision is null or p_decision not in ('approve', 'reject') then raise exception 'Invalid report decision.'; end if;
    if p_decision = 'reject' and char_length(reason_text) < 5 then raise exception 'A rejection reason of at least five characters is required.'; end if;
    select * into target from public.items where id = p_item_id for update;
    if not found or target.approval_status <> 'pending' then
        raise exception 'This report is no longer waiting for review.';
    end if;
    update public.items
       set approval_status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
           approval_reason = case when p_decision = 'reject' then reason_text else '' end,
           updated_at = now()
     where id = p_item_id;
    if p_decision = 'reject' then
        update public.announcements set active = false where item_id = target.id;
    end if;
    insert into public.audit_log (authority_id, action, target_type, target_id, note)
    values (auth.uid(), p_decision || '_report', 'item', p_item_id::text, reason_text);
end;
$$;

-- Remove the older review function, which did not require handover attestations.
drop function if exists public.review_claim(uuid, text, text);

create or replace function public.review_claim(
    p_claim_id uuid,
    p_decision text,
    p_reason text,
    p_identity_verified boolean,
    p_ownership_verified boolean,
    p_handover_completed boolean
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
    target public.claims%rowtype;
    item_row public.items%rowtype;
    reason_text text := trim(coalesce(p_reason, ''));
begin
    if not private.is_authority() then raise exception 'College authority access is required.'; end if;
    if p_decision is null or p_decision not in ('approve', 'reject') then raise exception 'Invalid claim decision.'; end if;
    if p_decision = 'reject' and char_length(reason_text) < 5 then raise exception 'A rejection reason of at least five characters is required.'; end if;
    select * into target from public.claims where id = p_claim_id for update;
    if not found or target.status <> 'pending' then
        raise exception 'This return request is no longer waiting for review.';
    end if;
    if p_decision = 'approve' and (
        coalesce(p_identity_verified, false) is not true
        or coalesce(p_ownership_verified, false) is not true
        or coalesce(p_handover_completed, false) is not true
    ) then
        raise exception 'Verify the student identity, confirm ownership, and complete the physical handover before approval.';
    end if;
    if p_decision = 'approve' and not exists (
        select 1 from public.profiles p
        where p.id = target.claimant_id and p.role = 'student' and p.approval_status = 'approved'
    ) then
        raise exception 'The claimant account is no longer an approved student account.';
    end if;
    select * into item_row from public.items where id = target.item_id for update;
    if not found or item_row.status <> 'found' or item_row.approval_status <> 'approved' then
        raise exception 'The item is no longer available for a return decision.';
    end if;
    if p_decision = 'approve' and item_row.reporter_id = target.claimant_id then
        raise exception 'The item reporter cannot claim the same found-item report.';
    end if;
    update public.claims
       set status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
           rejection_reason = case when p_decision = 'reject' then reason_text else '' end,
           reviewed_at = now(), reviewed_by = auth.uid()
     where id = p_claim_id;
    if p_decision = 'approve' then
        with closed_claims as (
            update public.claims
               set status = 'rejected',
                   rejection_reason = 'The item was returned to another verified claimant.',
                   reviewed_at = now(), reviewed_by = auth.uid()
             where item_id = target.item_id and status = 'pending' and id <> target.id
             returning id
        )
        insert into public.audit_log (authority_id, action, target_type, target_id, note)
        select auth.uid(), 'auto_rejected_claim_item_returned', 'claim', id::text,
               'The item was returned to another verified claimant.'
          from closed_claims;
        update public.items set status = 'returned', updated_at = now() where id = target.item_id;
        update public.announcements set active = false where item_id = target.item_id;
    end if;
    insert into public.audit_log (authority_id, action, target_type, target_id, note)
    values (
        auth.uid(), p_decision || '_claim', 'claim', p_claim_id::text,
        case when p_decision = 'approve'
            then 'identity_verified=true; ownership_verified=true; handover_completed=true'
            else reason_text
        end
    );
end;
$$;

create or replace function public.remove_report(p_item_id uuid, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
    target public.items%rowtype;
    reason_text text := trim(coalesce(p_reason, ''));
begin
    if not private.is_authority() then raise exception 'College authority access is required.'; end if;
    if char_length(reason_text) < 5 then raise exception 'A removal reason of at least five characters is required.'; end if;
    select * into target from public.items where id = p_item_id for update;
    if not found or target.approval_status = 'rejected' then raise exception 'This report is no longer active.'; end if;
    if target.status = 'returned' then raise exception 'A completed handover cannot be removed from the record.'; end if;
    update public.items set approval_status = 'rejected', approval_reason = reason_text, updated_at = now()
     where id = p_item_id;
    update public.announcements set active = false where item_id = p_item_id;
    with closed_claims as (
        update public.claims
           set status = 'rejected', rejection_reason = 'The report was removed by a college authority.',
               reviewed_at = now(), reviewed_by = auth.uid()
         where item_id = p_item_id and status = 'pending'
         returning id
    )
    insert into public.audit_log (authority_id, action, target_type, target_id, note)
    select auth.uid(), 'reject_claim_report_removed', 'claim', id::text,
           'The report was removed by a college authority.'
      from closed_claims;
    insert into public.audit_log (authority_id, action, target_type, target_id, note)
    values (auth.uid(), 'remove_report', 'item', p_item_id::text, reason_text);
end;
$$;

create or replace function public.resolve_lost_report(p_item_id uuid, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
    target public.items%rowtype;
    reason_text text := trim(coalesce(p_reason, ''));
begin
    if not private.is_authority() then raise exception 'College authority access is required.'; end if;
    if char_length(reason_text) < 5 then raise exception 'A resolution note of at least five characters is required.'; end if;
    select * into target from public.items where id = p_item_id for update;
    if not found or target.type <> 'lost' or target.status <> 'lost' or target.approval_status <> 'approved' then
        raise exception 'Only an active, approved lost report can be resolved here.';
    end if;
    update public.items set status = 'resolved', updated_at = now() where id = p_item_id;
    update public.announcements set active = false where item_id = p_item_id;
    insert into public.audit_log (authority_id, action, target_type, target_id, note)
    values (auth.uid(), 'resolve_lost_report', 'item', p_item_id::text, reason_text);
end;
$$;

create or replace function public.deactivate_announcement(p_announcement_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
    target public.announcements%rowtype;
begin
    if not private.is_authority() then raise exception 'College authority access is required.'; end if;
    select * into target from public.announcements where id = p_announcement_id for update;
    if not found or not target.active then raise exception 'This announcement is already inactive.'; end if;
    if target.item_id is not null then raise exception 'Remove or reject the related report to close its automatic announcement.'; end if;
    update public.announcements set active = false where id = p_announcement_id;
    insert into public.audit_log (authority_id, action, target_type, target_id, note)
    values (auth.uid(), 'deactivate_announcement', 'announcement', p_announcement_id::text, target.title);
end;
$$;

create or replace function public.create_official_announcement(p_title text, p_message text, p_category text, p_priority text default 'normal')
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
    announcement_id uuid;
begin
    if not private.is_authority() then raise exception 'College authority access is required.'; end if;
    if p_priority is null or p_priority not in ('normal', 'high') then raise exception 'Invalid announcement priority.'; end if;
    insert into public.announcements (title, message, category, priority, created_by)
    values (trim(p_title), trim(p_message), coalesce(nullif(trim(p_category), ''), 'General'), p_priority, auth.uid())
    returning id into announcement_id;
    insert into public.audit_log (authority_id, action, target_type, target_id, note)
    values (auth.uid(), 'create_announcement', 'announcement', announcement_id::text, trim(p_title));
    return announcement_id;
end;
$$;

-- Enable RLS and grant only operations needed by the web client.
alter table public.profiles enable row level security;
alter table public.items enable row level security;
alter table public.claims enable row level security;
alter table public.announcements enable row level security;
alter table public.audit_log enable row level security;

drop policy if exists profiles_read_self_or_authority on public.profiles;
create policy profiles_read_self_or_authority on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select private.is_authority()));

drop policy if exists items_read_approved_own_or_authority on public.items;
create policy items_read_approved_own_or_authority on public.items for select to anon, authenticated
using (
    approval_status in ('pending', 'approved')
    or (reporter_id = (select auth.uid()) and (select private.is_approved_student()))
    or (select private.is_authority())
);
drop policy if exists students_create_pending_items on public.items;
create policy students_create_pending_items on public.items for insert to authenticated
with check (
    reporter_id = (select auth.uid())
    and (select private.is_approved_student())
    and approval_status = 'pending'
    and status = type
    and (image_path is null or split_part(image_path, '/', 1) = (select auth.uid())::text)
);

drop policy if exists claims_read_own_or_authority on public.claims;
create policy claims_read_own_or_authority on public.claims for select to authenticated
using ((claimant_id = (select auth.uid()) and (select private.is_approved_student())) or (select private.is_authority()));
drop policy if exists approved_students_create_claims on public.claims;
create policy approved_students_create_claims on public.claims for insert to authenticated
with check (
    claimant_id = (select auth.uid())
    and (select private.is_approved_student())
    and status = 'pending'
    and exists (
        select 1 from public.items i
        where i.id = item_id and i.type = 'found'
          and i.status = 'found' and i.approval_status = 'approved'
          and i.reporter_id <> (select auth.uid())
    )
);

drop policy if exists announcements_read_active_or_authority on public.announcements;
create policy announcements_read_active_or_authority on public.announcements for select to anon, authenticated
using (
    (active and (item_id is null or exists (
        select 1 from public.items i where i.id = item_id
          and i.approval_status in ('pending', 'approved') and i.status <> 'returned'
    ))) or (select private.is_authority())
);

drop policy if exists authority_read_audit_log on public.audit_log;
create policy authority_read_audit_log on public.audit_log for select to authenticated
using ((select private.is_authority()));

revoke all on public.profiles, public.items, public.claims, public.announcements, public.audit_log from public, anon, authenticated;
revoke all on public.authority_items from public, anon, authenticated;
revoke all on public.my_items from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant select (id, type, name, category, description, location, date, image_path, status,
              approval_status, approval_reason, created_at, updated_at)
    on public.items to anon, authenticated;
grant select on public.authority_items to authenticated;
grant select on public.my_items to authenticated;
grant insert (id, reporter_id, type, name, category, description, location, date, image_path, status, approval_status)
    on public.items to authenticated;
grant select on public.claims to authenticated;
grant insert (item_id, claimant_id, ownership_proof, additional_proof, status)
    on public.claims to authenticated;
grant select on public.announcements to anon, authenticated;
grant select on public.audit_log to authenticated;

revoke all on function public.review_student_account(uuid, text, text) from public, anon;
revoke all on function public.review_item(uuid, text, text) from public, anon;
revoke all on function public.review_claim(uuid, text, text, boolean, boolean, boolean) from public, anon;
revoke all on function public.create_official_announcement(text, text, text, text) from public, anon;
revoke all on function public.remove_report(uuid, text) from public, anon;
revoke all on function public.resolve_lost_report(uuid, text) from public, anon;
revoke all on function public.deactivate_announcement(uuid) from public, anon;
grant execute on function public.review_student_account(uuid, text, text) to authenticated;
grant execute on function public.review_item(uuid, text, text) to authenticated;
grant execute on function public.review_claim(uuid, text, text, boolean, boolean, boolean) to authenticated;
grant execute on function public.create_official_announcement(text, text, text, text) to authenticated;
grant execute on function public.remove_report(uuid, text) to authenticated;
grant execute on function public.resolve_lost_report(uuid, text) to authenticated;
grant execute on function public.deactivate_announcement(uuid) to authenticated;

-- Private bucket: signed reads are granted for public reports, their owner, or authority.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-photos', 'item-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do update
set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg'];

drop policy if exists findit_upload_item_photos on storage.objects;
create policy findit_upload_item_photos on storage.objects for insert to authenticated
with check (
    bucket_id = 'item-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_approved_student())
);
drop policy if exists findit_read_item_photos on storage.objects;
create policy findit_read_item_photos on storage.objects for select to anon, authenticated
using (
    bucket_id = 'item-photos'
    and exists (
        select 1 from public.items i
        where i.image_path = storage.objects.name
          and (
              (i.approval_status in ('pending', 'approved') and i.status <> 'returned')
              or (i.reporter_id = (select auth.uid()) and (select private.is_approved_student()))
              or (select private.is_authority())
          )
    )
);
drop policy if exists findit_delete_own_item_photos on storage.objects;
create policy findit_delete_own_item_photos on storage.objects for delete to authenticated
using (
    bucket_id = 'item-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_approved_student())
);

notify pgrst, 'reload schema';

