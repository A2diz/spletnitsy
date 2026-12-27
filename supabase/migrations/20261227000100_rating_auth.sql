begin;
create role club_rating_auth nologin noinherit nobypassrls;
grant usage on schema club_private to club_rating_auth;
-- Password verification only. No access to reading records or credential tables.
create function club_private.rating_identity(tag text) returns uuid
language sql stable security definer set search_path=pg_catalog as $$
 select m.member_id from club_private.member_credentials c join club.members m using(member_id)
 where c.is_active and m.is_active and c.password_tag=tag
$$;
revoke all on function club_private.rating_identity(text) from public,anon,authenticated,service_role,club_gateway;
grant execute on function club_private.rating_identity(text),club_private.auth_probe(text,text),
 club_private.failed_attempt(text) to club_rating_auth;
commit;
