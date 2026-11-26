-- Cluster roles the migrations grant to (data-model.md "roles & grants"). In production infra creates them with
-- passwords from SOPS (N0-07, N0-18); locally the dev stack and the integration harness run this file.
-- Idempotent. NOLOGIN here: N0-07 defines how the server connects.
do $$
begin
  create role nido_app nologin;
exception when duplicate_object then null;
end $$;

do $$
begin
  create role nido_readonly nologin;
exception when duplicate_object then null;
end $$;
