-- LOCAL ONLY (dev stack and integration tests): lets the runtime roles log in with throwaway passwords.
-- Production never runs this file; infra sets LOGIN and real passwords from SOPS (N0-18).
alter role nido_app with login password 'nido_app';
alter role nido_readonly with login password 'nido_readonly';
