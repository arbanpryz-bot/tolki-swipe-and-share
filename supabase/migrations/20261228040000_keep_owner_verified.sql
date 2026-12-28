-- Keep the real TOLKI owner account verified.
-- Idempotent: this only sets the verification flag for the exact owner username.
update public.profiles
set is_verified = true
where lower(username) = 'arbanpryz'
  and is_verified is distinct from true;
