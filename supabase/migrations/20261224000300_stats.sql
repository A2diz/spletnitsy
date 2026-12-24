begin;
-- Only aggregates, no row/actor/credential identifiers. Historical totals stay in JSON.
create function public.club_book_averages() returns table(book_id uuid,average_rating numeric)
language sql stable security definer set search_path=pg_catalog as $$
 select b.book_id,avg(r.numeric_rating)
 from club.books b join club.reading_records r on r.book_id=b.book_id
 where not b.legacy and r.rating_eligible and r.rating_type='numeric'
 group by b.book_id
$$;
revoke all on function public.club_book_averages() from public,anon,authenticated,service_role;
grant execute on function public.club_book_averages() to anon,authenticated;

-- Explicit per-challenge opt-in. Return only the fields explicitly approved for publication.
create function public.club_task_counts() returns table(challenge_id uuid,task_id uuid,completed bigint)
language sql stable security definer set search_path=pg_catalog as $$
 select c.challenge_id,t.task_id,count(m.member_id)
 from club.challenges c join club.challenge_tasks t on t.challenge_id=c.challenge_id
 left join club.challenge_entries e on e.task_id=t.task_id and e.challenge_id=c.challenge_id
 left join club.members m on m.member_id=e.member_id and m.is_active
 where c.is_active and t.is_active and c.status in ('active','closed','archived')
 and c.rules @> '{"public_results":true}'::jsonb
 and (c.opens_at is null or now()>=c.opens_at)
 group by c.challenge_id,t.task_id
$$;
revoke all on function public.club_task_counts() from public,anon,authenticated,service_role;
grant execute on function public.club_task_counts() to anon,authenticated;

create function public.club_challenge_progress()
returns table(challenge_id uuid,member_name text,completed_count bigint,completed_tasks jsonb)
language sql stable security definer set search_path=pg_catalog as $$
 select c.challenge_id,m.name,count(t.task_id),
   coalesce(jsonb_agg(jsonb_build_object(
     'task_id',t.task_id,'display_order',t.display_order,'book_title',e.book_title,
     'book_author',e.book_author,'book_cover',e.book_cover,'numeric_rating',e.numeric_rating
   ) order by t.display_order) filter(where t.task_id is not null),'[]'::jsonb)
 from club.challenges c cross join club.members m
 left join club.challenge_entries e on e.challenge_id=c.challenge_id and e.member_id=m.member_id
 left join club.challenge_tasks t on t.task_id=e.task_id and t.challenge_id=c.challenge_id and t.is_active
 where c.is_active and m.is_active and c.status in ('active','closed','archived')
   and c.rules @> '{"public_results":true}'::jsonb and (c.opens_at is null or now()>=c.opens_at)
 group by c.challenge_id,m.member_id,m.name having count(t.task_id)>0
$$;
revoke all on function public.club_challenge_progress() from public,anon,authenticated,service_role,club_gateway;
grant execute on function public.club_challenge_progress() to anon,authenticated;

-- Trusted read-only parameter from legacy-ratings.json. No historical votes are imported.
-- Exactly one row per rated book. Reject missing or duplicate historical results.
create function club_private.final_scores(totals jsonb,report_year integer default null)
returns table(book_id uuid,score numeric) language plpgsql stable security invoker set search_path=pg_catalog as $$
begin
 if jsonb_typeof(totals) is distinct from 'array' or exists(
   select 1 from club.books b left join jsonb_to_recordset(totals) as j(book_id uuid,rating numeric)
   on b.book_id=j.book_id where b.legacy and (report_year is null or b.club_year=report_year)
   group by b.book_id having count(j.rating)<>1 or count(*)<>1 or not bool_and(j.rating between 1 and 10)
 ) then raise exception 'Missing or invalid historical totals'; end if;
 return query
 select b.book_id,j.rating from club.books b join jsonb_to_recordset(totals) as j(book_id uuid,rating numeric)
 on b.book_id=j.book_id where b.legacy and (report_year is null or b.club_year=report_year)
 union all
 select b.book_id,avg(r.numeric_rating) from club.books b join club.reading_records r on r.book_id=b.book_id
 where not b.legacy and r.rating_eligible and r.rating_type='numeric'
   and (report_year is null or b.club_year=report_year)
 group by b.book_id;
end $$;
revoke all on function club_private.final_scores(jsonb,integer) from public,anon,authenticated,service_role,club_gateway;

-- For trusted reports only. A missing year includes all club years.
create function club_private.wrapped(totals jsonb,report_year integer default null) returns jsonb
language sql stable security invoker set search_path=pg_catalog as $$
 with titles as (
   select * from club.books where report_year is null or club_year=report_year
 ), reads as (
   select r.*,b.legacy from club.reading_records r join titles b using(book_id)
 ), events as (
   select meeting_id from club.meetings where status='past' and
   (report_year is null or coalesce(extract(year from meeting_date)::int,left(meeting_month,4)::int)=report_year)
 ), formats as (
   select f.* from club.reading_formats f join reads using(reading_record_id)
 ), scores as (select * from club_private.final_scores(totals,report_year))
 select jsonb_build_object(
   'year',report_year,
   'discussed_books',(select count(*) from titles where club_status='discussed'),
   'meetings',(select count(*) from events),
   'average_rating',(select avg(score) from scores),
   'book_averages',(select jsonb_object_agg(book_id,score) from scores),
   'statuses',(select jsonb_object_agg(reading_status,n) from (select reading_status,count(*) n from reads group by reading_status) q),
   'by_book',(select jsonb_object_agg(book_id,counts) from
     (select book_id,jsonb_object_agg(reading_status,n) counts from
       (select book_id,reading_status,count(*) n from reads group by book_id,reading_status) s group by book_id) q),
   'formats',(select jsonb_object_agg(format,n) from (select format,count(*) n from formats group by format) q),
   'pages',(select sum(pages_read) from formats),
   'audio_hours',(select round(sum(minutes_listened)/60.0,2) from formats),
   'attendance',(select jsonb_object_agg(attendance_status,n) from
     (select attendance_status,count(*) n from club.meeting_attendance join events using(meeting_id) group by attendance_status) q),
   'genres',(select jsonb_object_agg(tag,n) from
     (select tag,count(distinct book_id) n from titles cross join lateral unnest(genres) tag where club_status='discussed' group by tag) q),
   'tropes',(select jsonb_object_agg(tag,n) from
     (select tag,count(distinct book_id) n from titles cross join lateral unnest(tropes) tag where club_status='discussed' group by tag) q),
   'tasks_completed',(select count(*) from club.challenge_entries where report_year is null or year=report_year)
 )
$$;
revoke all on function club_private.wrapped(jsonb,integer) from public,anon,authenticated,service_role,club_gateway;
commit;
