begin;
create function club.guard_rating() returns trigger
language plpgsql set search_path=pg_catalog as $$
declare target uuid; editable boolean; at_time timestamptz;
begin
 if tg_op='UPDATE' and (old.member_id,old.book_id,old.reading_record_id) is distinct from
    (new.member_id,new.book_id,new.reading_record_id) then raise exception 'Immutable reading identity'; end if;
 target:=case when tg_op='DELETE' then old.book_id else new.book_id end;
 -- Serialize with the content synchronizer, including a change of meeting link.
 perform pg_advisory_xact_lock_shared(79463581);
 at_time:=clock_timestamp();
 select exists (
   select 1 from club.books b join club.meeting_books mb using(book_id)
   join club.meetings m using(meeting_id)
   where b.book_id=target and b.is_active and not b.legacy and mb.is_active and m.is_active
   and m.status<>'cancelled' and m.date_precision='day' and at_time<m.rating_deadline
   and not exists (select from club.meeting_books prior join club.meetings prev using(meeting_id)
      where prior.book_id=target and prev.rating_deadline<=at_time and prev.status<>'cancelled')
 ) into editable;
 if tg_op='DELETE' then
   if editable or old.rating_type='none' then return old; end if;
 elsif editable then
   new.rating_eligible:=new.reading_status='Прочитала' and new.rating_type='numeric';
   return new;
 elsif tg_op='INSERT' and new.rating_type='none' then
   new.rating_eligible:=false;
   return new;
 elsif tg_op='UPDATE' and (old.rating_type,old.numeric_rating,old.custom_rating) is not distinct from
       (new.rating_type,new.numeric_rating,new.custom_rating) then
   -- Keep the eligibility captured by the last write before midnight.
   new.rating_eligible:=old.rating_eligible;
   return new;
 end if;
 -- Only a matching, unused audit row from the owner transaction can authorize this change.
 if tg_op='UPDATE' and current_user='postgres' and old.rating_type=new.rating_type
    and old.rating_type in ('numeric','custom') and old.reading_status=new.reading_status then
   update club_private.rating_corrections set applied=true
   where reading_record_id=old.reading_record_id and transaction_id=pg_current_xact_id()
     and not applied and corrected_by=current_user
     and old_value=coalesce(to_jsonb(old.numeric_rating),to_jsonb(old.custom_rating))
     and new_value=coalesce(to_jsonb(new.numeric_rating),to_jsonb(new.custom_rating));
   if found then new.rating_eligible:=old.rating_eligible; return new; end if;
 end if;
 raise exception 'Rating locked' using errcode='23514';
end $$;
create trigger rating_window before insert or update or delete on club.reading_records
 for each row execute function club.guard_rating();

create function club.protect_deadline() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
 if old.rating_deadline<=clock_timestamp() and old.status<>'cancelled'
 and (new.meeting_date is distinct from old.meeting_date or new.status='cancelled') then
    raise exception 'Closed meeting requires manual review' using errcode='23514';
 end if;
 return new;
end $$;
create trigger protect_deadline before update on club.meetings
 for each row execute function club.protect_deadline();

-- Owner-only, never granted to the gateway. Compare and swap under a row lock.
create function club_private.correct_rating(record_id uuid, expected jsonb, replacement jsonb, explanation text)
returns uuid language plpgsql security invoker set search_path=pg_catalog as $$
declare r club.reading_records%rowtype; audit_id uuid;
begin
 if current_user<>'postgres' then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock_shared(79463581);
 select rr.* into strict r from club.reading_records rr join club.books b using(book_id)
 where rr.reading_record_id=record_id and not b.legacy and exists(
   select from club.meeting_books mb join club.meetings m using(meeting_id)
   where mb.book_id=rr.book_id and m.status<>'cancelled' and m.rating_deadline<=clock_timestamp()
 ) for update of rr;
 if expected is distinct from coalesce(to_jsonb(r.numeric_rating),to_jsonb(r.custom_rating))
   or r.rating_type='none' or jsonb_typeof(replacement) is distinct from
   (case r.rating_type when 'numeric' then 'number' else 'string' end)
   then raise exception 'Stale or incompatible rating'; end if;
 insert into club_private.rating_corrections(reading_record_id,old_value,new_value,reason)
 values(record_id,expected,replacement,btrim(explanation)) returning correction_id into audit_id;
 update club.reading_records set
   numeric_rating=case when rating_type='numeric' then replacement::numeric end,
   custom_rating=case when rating_type='custom' then replacement #>> '{}' end
 where reading_record_id=record_id;
 if not exists(select from club_private.rating_corrections where correction_id=audit_id and applied)
   then raise exception 'Correction not applied'; end if;
 return audit_id;
end $$;

create function club.guard_challenge_close() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
 if (old.status in ('closed','archived') or old.closes_at<=clock_timestamp())
    and new.status not in ('closed','archived') and (new.closes_at is null or new.closes_at>clock_timestamp())
 then raise exception 'Challenge already closed'; end if;
 return new;
end $$;
create trigger challenge_close before update on club.challenges
 for each row execute function club.guard_challenge_close();

-- Count failures only. The shared bucket is always locked first. Each decision
-- runs in its own committed statement, before expensive work on unknown tags.
create function club_private.failed_attempt(ip_tag text) returns boolean
language plpgsql security definer set search_path=pg_catalog as $$
declare k text; n int; allowed boolean:=true;
begin
 if ip_tag is null or ip_tag !~ '^[a-f0-9]{64}$' then return false; end if;
 foreach k in array array['global',ip_tag] loop
   insert into club_private.attempts as a values (k,clock_timestamp(),1)
   on conflict(bucket) do update set
    hits=case when a.started<=excluded.started-interval '5 minutes' then 1 else a.hits+1 end,
    started=case when a.started<=excluded.started-interval '5 minutes' then excluded.started else a.started end
   returning hits into n;
   if n>(case when k='global' then 100 else 15 end) then allowed:=false; end if;
 end loop;
 delete from club_private.attempts where started<clock_timestamp()-interval '1 day';
 return allowed;
end $$;

-- Unknown and valid tags receive the same rejection while a bucket is blocked.
create function club_private.auth_probe(ip_tag text,tag text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare digest text;
begin
 if ip_tag is null or ip_tag !~ '^[a-f0-9]{64}$' or exists(
    select 1 from club_private.attempts where bucket in ('global',ip_tag)
    and started>clock_timestamp()-interval '5 minutes'
    and hits>=case when bucket='global' then 100 else 15 end
 ) then return '{"blocked":true}'::jsonb; end if;
 select c.password_hash into digest from club_private.member_credentials c join club.members m using(member_id)
  where c.is_active and m.is_active and c.password_tag=tag;
 if digest is null and not club_private.failed_attempt(ip_tag) then return '{"blocked":true}'::jsonb; end if;
 return jsonb_build_object('hash',digest);
end $$;

-- Only the gateway can call this after bcrypt verification. Identity is never read from JSON.
create function club_private.operate(tag text,action text,p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare actor uuid; b uuid; r uuid; m uuid; c uuid; t uuid; y int; result jsonb;
begin
 perform pg_advisory_xact_lock_shared(79463581);
 select a.member_id into strict actor from club_private.member_credentials a join club.members u using(member_id)
 where a.password_tag=tag and a.is_active and u.is_active for share;
 if jsonb_typeof(p) is distinct from 'object' or p ?| array['member_id','reading_record_id','entry_id','year'] then
   raise exception 'Invalid input'; end if;
 if action='own' then
   select jsonb_build_object(
    'readings',coalesce((select jsonb_agg((to_jsonb(x)-'member_id')||jsonb_build_object('formats',
     coalesce((select jsonb_agg(to_jsonb(f)-'reading_record_id') from club.reading_formats f where f.reading_record_id=x.reading_record_id),'[]')))
     from club.reading_records x where x.member_id=actor),'[]'),
    'attendance',coalesce((select jsonb_agg(to_jsonb(x)-'member_id') from club.meeting_attendance x where x.member_id=actor),'[]'),
    'entries',coalesce((select jsonb_agg(to_jsonb(x)-array['member_id','author_key','title_key']) from club.challenge_entries x where x.member_id=actor),'[]')
   ) into result;
   return result;
 elsif action in ('reading','delete_reading') then
   select book_id into strict b from club.books where book_id=(p->>'book_id')::uuid and is_active for share;
   if action='delete_reading' then
    delete from club.reading_records where member_id=actor and book_id=b;
   else
    -- First reserve the unrated row. An omitted rating never clears an existing vote.
    insert into club.reading_records(member_id,book_id,reading_status)
    values(actor,b,p->>'reading_status')
    on conflict(member_id,book_id) do update set reading_status=excluded.reading_status
    returning reading_record_id into r;
    if p ?| array['rating_type','numeric_rating','custom_rating'] then
     update club.reading_records set rating_type=p->>'rating_type',
      numeric_rating=(p->>'numeric_rating')::numeric, custom_rating=p->>'custom_rating'
      where reading_record_id=r and member_id=actor;
    end if;
    if p ? 'formats' then
     delete from club.reading_formats where reading_record_id=r;
     insert into club.reading_formats(reading_record_id,format,pages_read,minutes_listened)
     select r,f->>'format',(f->>'pages_read')::integer,(f->>'minutes_listened')::integer
     from jsonb_array_elements(p->'formats') f;
    end if;
   end if;
 elsif action='attendance' then
   select meeting_id into strict m from club.meetings where meeting_id=(p->>'meeting_id')::uuid and is_active and status<>'cancelled' for share;
   insert into club.meeting_attendance(member_id,meeting_id,attendance_status)
   values(actor,m,p->>'attendance_status') on conflict(member_id,meeting_id)
   do update set attendance_status=excluded.attendance_status;
 elsif action in ('entry','delete_entry') then
   select h.challenge_id,d.task_id,h.year into strict c,t,y from club.challenges h join club.challenge_tasks d using(challenge_id)
    where h.challenge_id=(p->>'challenge_id')::uuid and d.task_id=(p->>'task_id')::uuid
     and h.is_active and d.is_active and h.status='active'
     and (h.opens_at is null or clock_timestamp()>=h.opens_at)
     and (h.closes_at is null or clock_timestamp()<h.closes_at) for share;
   if action='delete_entry' then
     delete from club.challenge_entries where member_id=actor and challenge_id=c and task_id=t;
     return '{"ok":true}'::jsonb;
   end if;
   insert into club.challenge_entries(member_id,challenge_id,task_id,year,book_title,book_author,book_cover,numeric_rating)
   values(actor,c,t,y,p->>'book_title',p->>'book_author',p->>'book_cover',(p->>'numeric_rating')::numeric)
   on conflict(member_id,task_id) do update set book_title=excluded.book_title,book_author=excluded.book_author,
    book_cover=excluded.book_cover,numeric_rating=excluded.numeric_rating;
 else raise exception 'Unknown action';
 end if;
 return '{"ok":true}'::jsonb;
end $$;
revoke all on all functions in schema club,club_private from public,anon,authenticated,service_role,club_gateway;
grant execute on function club_private.failed_attempt(text),club_private.auth_probe(text,text),club_private.operate(text,text,jsonb) to club_gateway;
commit;
