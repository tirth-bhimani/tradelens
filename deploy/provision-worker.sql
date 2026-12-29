\set ON_ERROR_STOP on
-- Run once from interactive psql as the database administrator.
-- The login has no password until the prompt completes.
CREATE ROLE tradelens_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT tradelens_worker TO tradelens_runtime;
\password tradelens_runtime
