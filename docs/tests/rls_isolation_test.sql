-- Tenant isolation test. Run AFTER schema.sql, rls.sql, seed.sql.
-- Works on local Postgres (with supabase_stub.sql) and in the Supabase SQL editor
-- (there, run the setup block as postgres, and the "as user" blocks with
--  SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claim.sub = '<uuid>';).
\set ON_ERROR_STOP off
\echo '=== SETUP (as superuser): two families, one parent each ==='
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
DELETE FROM tenants WHERE name IN ('Family A','Family B');
INSERT INTO tenants (id,name) VALUES
 ('aaaaaaaa-0000-0000-0000-000000000001','Family A'),
 ('bbbbbbbb-0000-0000-0000-000000000001','Family B');
INSERT INTO user_profiles (tenant_id,auth_user_id,name,role) VALUES
 ('aaaaaaaa-0000-0000-0000-000000000001','a1111111-0000-0000-0000-000000000001','Parent A','owner'),
 ('bbbbbbbb-0000-0000-0000-000000000001','b2222222-0000-0000-0000-000000000001','Parent B','owner');
INSERT INTO people (tenant_id,name,role) VALUES
 ('aaaaaaaa-0000-0000-0000-000000000001','Child of A','child'),
 ('bbbbbbbb-0000-0000-0000-000000000001','Child of B','child');
INSERT INTO devices (tenant_id,name,device_type,dns_identity) VALUES
 ('aaaaaaaa-0000-0000-0000-000000000001','A iPad','ipad','device_a_test'),
 ('bbbbbbbb-0000-0000-0000-000000000001','B iPad','ipad','device_b_test');
INSERT INTO services (tenant_id,name,category,maturity_level) VALUES
 ('bbbbbbbb-0000-0000-0000-000000000001','B-private-service','other',3);

\echo ''
\echo '=== AS PARENT A (expect: only A rows) ==='
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'a1111111-0000-0000-0000-000000000001';
SELECT 'tenants visible'  AS check, count(*) AS n, string_agg(name, ',') AS names FROM tenants;
SELECT 'people visible'   AS check, count(*) AS n, string_agg(name, ',') AS names FROM people;
SELECT 'devices visible'  AS check, count(*) AS n, string_agg(name, ',') AS names FROM devices;
SELECT 'B private service visible (expect 0)' AS check, count(*) AS n FROM services WHERE name='B-private-service';
SELECT 'global services visible (expect >0)' AS check, count(*) AS n FROM services WHERE tenant_id IS NULL;
\echo '--- attack 1: insert a person INTO tenant B (expect RLS error) ---'
INSERT INTO people (tenant_id,name,role) VALUES ('bbbbbbbb-0000-0000-0000-000000000001','Injected','child');
ROLLBACK;
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'a1111111-0000-0000-0000-000000000001';
\echo '--- attack 2: update/delete tenant B rows (expect UPDATE 0 / DELETE 0) ---'
UPDATE people SET name='hacked' WHERE tenant_id='bbbbbbbb-0000-0000-0000-000000000001';
DELETE FROM devices WHERE tenant_id='bbbbbbbb-0000-0000-0000-000000000001';
\echo '--- attack 3: rename tenant B (expect UPDATE 0) ---'
UPDATE tenants SET name='pwned' WHERE id='bbbbbbbb-0000-0000-0000-000000000001';
\echo '--- attack 4: move own row to tenant B via UPDATE (expect RLS error) ---'
UPDATE people SET tenant_id='bbbbbbbb-0000-0000-0000-000000000001' WHERE name='Child of A';
ROLLBACK;

\echo ''
\echo '=== AS PARENT B (expect: only B rows, plus B-private-service) ==='
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'b2222222-0000-0000-0000-000000000001';
SELECT 'people visible' AS check, count(*) AS n, string_agg(name, ',') AS names FROM people;
SELECT 'B private service visible (expect 1)' AS check, count(*) AS n FROM services WHERE name='B-private-service';
ROLLBACK;

\echo ''
\echo '=== AS UNAUTHENTICATED / UNKNOWN USER (expect 0 everywhere) ==='
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'ffffffff-0000-0000-0000-00000000dead';
SELECT 'people' AS t, count(*) FROM people UNION ALL SELECT 'devices', count(*) FROM devices UNION ALL SELECT 'dns_queries', count(*) FROM dns_queries UNION ALL SELECT 'tenants', count(*) FROM tenants;
ROLLBACK;

\echo ''
\echo '=== CLEANUP ==='
DELETE FROM services WHERE name='B-private-service';
DELETE FROM tenants WHERE name IN ('Family A','Family B');
