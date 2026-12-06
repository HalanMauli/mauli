-- This function is called by the database's ensure_rls event trigger, not through the public API.
revoke all on function public.rls_auto_enable() from public, anon, authenticated;

