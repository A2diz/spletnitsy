begin;
create schema club;
create schema club_private;
create role club_gateway nologin noinherit nobypassrls;
revoke all on schema club, club_private from public, anon, authenticated, service_role;
grant usage on schema club_private to club_gateway;

create table club.members (
 member_id uuid primary key, name text not null check(btrim(name)<>''),
 is_active boolean not null default true, created_at timestamptz not null default now()
);
create table club_private.member_credentials (
 member_id uuid primary key references club.members,
 password_hash text not null check(password_hash ~ '^\$2[aby]\$12\$[./A-Za-z0-9]{53}$'),
 password_tag text not null unique check(password_tag ~ '^[0-9a-f]{64}$'),
 is_active boolean not null default true, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table club_private.attempts (
 bucket text primary key, started timestamptz not null, hits integer not null
);
create table club.books (
 book_id uuid primary key, club_status text not null check(club_status in ('planned','current','discussed')),
 is_active boolean not null default true, legacy boolean not null default false,
 club_year integer check(club_year between 1000 and 9999),
 genres text[] not null default '{}', tropes text[] not null default '{}'
);
create table club.meetings (
 meeting_id uuid primary key, meeting_number integer unique check(meeting_number>0),
 meeting_date date, meeting_month text, date_precision text not null,
 timezone text not null default 'Asia/Omsk' check(timezone='Asia/Omsk'),
 rating_deadline timestamptz generated always as
  (((meeting_date+1)::timestamp) at time zone 'Asia/Omsk') stored,
 status text not null check(status in ('upcoming','past','cancelled')),
 is_active boolean not null default true,
 check ((date_precision='day' and meeting_date is not null and isfinite(meeting_date) and meeting_month is null)
 or (date_precision='month' and meeting_date is null and meeting_month is not null and meeting_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
 or (date_precision='unknown' and meeting_date is null and meeting_month is null))
);
create table club.meeting_books (
 meeting_id uuid references club.meetings, book_id uuid references club.books,
 is_active boolean not null default true, primary key(meeting_id,book_id)
);
create unique index one_discussion on club.meeting_books(book_id) where is_active;
create table club.reading_records (
 reading_record_id uuid primary key default gen_random_uuid(),
 member_id uuid not null references club.members, book_id uuid not null references club.books,
 reading_status text not null check(reading_status in ('Прочитала','Не дочитала','Бросила','Не прочитала')),
 rating_eligible boolean not null default false,
 rating_type text not null default 'none', numeric_rating numeric, custom_rating text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(member_id,book_id),
 check ((rating_type='numeric' and numeric_rating is not null and numeric_rating between 1 and 10 and custom_rating is null)
 or (rating_type='custom' and numeric_rating is null and custom_rating is not null and length(btrim(custom_rating)) between 1 and 500)
 or (rating_type='none' and numeric_rating is null and custom_rating is null))
);
create table club_private.rating_corrections (
 correction_id uuid primary key default gen_random_uuid(),
 reading_record_id uuid not null references club.reading_records,
 old_value jsonb not null, new_value jsonb not null,
 corrected_at timestamptz not null default clock_timestamp(),
 corrected_by name not null default current_user,
 reason text not null check(length(reason) between 1 and 1000 and reason ~ '[^[:space:]]'),
 transaction_id xid8 not null default pg_current_xact_id(),
 applied boolean not null default false,
 check(old_value<>new_value)
);
create table club.reading_formats (
 reading_record_id uuid references club.reading_records on delete cascade,
 format text, pages_read integer check(pages_read>=0), minutes_listened integer check(minutes_listened>=0),
 primary key(reading_record_id,format),
 check ((format in ('Бумажная книга','Электронная книга') and minutes_listened is null)
 or (format='Аудиокнига' and pages_read is null))
);
create table club.meeting_attendance (
 member_id uuid references club.members, meeting_id uuid references club.meetings,
 attendance_status text not null check(attendance_status in ('Присутствовала лично','Присутствовала онлайн','Не присутствовала','Уточню позже')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 primary key(member_id,meeting_id)
);
create table club.challenges (
 challenge_id uuid primary key, year integer not null check(year between 1000 and 9999),
 challenge_type text not null check(btrim(challenge_type)<>''),
 status text not null check(status in ('planned','active','closed','archived')),
 rules jsonb not null default '{}' check(jsonb_typeof(rules)='object'),
 opens_at timestamptz, closes_at timestamptz, is_active boolean not null default true,
 check(opens_at<closes_at), unique(challenge_id,year)
);
create table club.challenge_tasks (
 task_id uuid primary key, challenge_id uuid not null references club.challenges,
 display_order integer not null check(display_order>0), rules jsonb not null default '{}' check(jsonb_typeof(rules)='object'),
 is_active boolean not null default true, unique(task_id,challenge_id)
);
create unique index task_order on club.challenge_tasks(challenge_id,display_order) where is_active;
create function club.normalize_label(value text) returns text
language sql immutable strict set search_path=pg_catalog as $$
 select regexp_replace(lower(translate(normalize(value,NFKC),
 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯё','абвгдеежзийклмнопрстуфхцчшщъыьэюяе')),
 '[[:space:][:punct:]«»“”–—…№]+','','g')
$$;
create table club.challenge_entries (
 entry_id uuid primary key default gen_random_uuid(), member_id uuid not null references club.members,
 challenge_id uuid not null, task_id uuid not null, year integer not null,
 book_title text not null check(length(book_title)<=400), book_author text not null check(length(book_author)<=300),
 book_cover text check(length(book_cover)<=2048
   and book_cover ~* '^https://([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z]{2,63}(:[0-9]{1,5})?/[^?#[:space:]]+[.](png|jpe?g|gif|webp|avif)([?][^#[:space:]]*)?$'
   and book_cover !~ '[[:cntrl:]<>"\\]' and book_cover !~ '%([^0-9A-Fa-f]|$|[0-9A-Fa-f]([^0-9A-Fa-f]|$))'
   and coalesce(substring(book_cover from '^https?://[^/:]+:([0-9]+)/')::int,443) between 1 and 65535), numeric_rating numeric check(numeric_rating between 1 and 10),
 completed_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 title_key text generated always as (club.normalize_label(book_title)) stored,
 author_key text generated always as (club.normalize_label(book_author)) stored,
 check(title_key<>'' and author_key<>''),
 unique(member_id,task_id), unique(member_id,year,title_key,author_key),
 foreign key(task_id,challenge_id) references club.challenge_tasks(task_id,challenge_id),
 foreign key(challenge_id,year) references club.challenges(challenge_id,year)
);
create function club.touch() returns trigger language plpgsql set search_path=pg_catalog as $$
begin new.updated_at=clock_timestamp(); return new; end $$;
do $$
declare t regclass;
begin
 foreach t in array array['club_private.member_credentials','club.reading_records','club.meeting_attendance','club.challenge_entries']::regclass[] loop
   execute format('create trigger touch before update on %s for each row execute function club.touch()',t);
 end loop;
 for t in select oid::regclass from pg_class where relnamespace in ('club'::regnamespace,'club_private'::regnamespace) and relkind='r' loop
   execute format('alter table %s enable row level security',t);
   execute format('create policy deny_clients on %s as restrictive for all to anon,authenticated using(false) with check(false)',t);
 end loop;
end $$;
revoke all on all tables in schema club,club_private from public,anon,authenticated,service_role,club_gateway;
revoke all on all functions in schema club,club_private from public,anon,authenticated,service_role,club_gateway;
commit;
