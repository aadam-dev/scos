-- Which job someone has read about on "Your role". When their job changes, this no
-- longer matches and Home asks them to read what is theirs now. Left empty for people
-- already here, so each of them is shown their duties once.
alter table public.profiles add column if not exists role_read text check (length(role_read) <= 120);
comment on column public.profiles.role_read is 'roleKey() in src/content/duties.ts, as it stood when they last read Your role.';
