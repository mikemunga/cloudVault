--Why seed stays separate from migrationns: Migrations alter structure in production too; a seed script (kept in its own c:\dev\server\seeds\flder) generates isaposable practice rows like 250,000 fake files-only for local benchmarking
--why tin tables hide bad indexes: with 0 or 10 rows, PostgreSQL ingonores indexes and runs Seq Scan (reading the single memory page straight through) Because opening a B-Tree costs more work than reading one page. Once a table holds hundrends of thousands of rows, the planner's real trade-offs appear
--EXPALIN: Prints the query plan the planner estimates eithout executing the query
--ANALYZE: Actually runs the query and prints real row counts and elapsed miliseconds alongside the estimate (Careful on UPDATE or DELETE - Wrap those in BEGIN; ROLLBACK; so  test do not modify rows)
--BUFFERS: Sshows how many 8KB memory disk pages were read from POstgreSQL's cache (shared hit) vs fetches from disk (shared read)
--

-- Local practice seed only (never run against production)
-- Creates 500 sample users using PostgreSQL's built-in generate_series
INSERT INTO users (email)
SELECT 'user_' || g || '@cloudvault.local'
FROM generate_series(1, 500) AS g
ON CONFLICT (email) DO NOTHING;

-- Inserts 250,000 realistic file rows distributed across those users and allowed statuses
INSERT INTO files (user_id, original_name, size_bytes, status, created_at)
SELECT
  u.id,
  'document_' || g || '.pdf',
  (1024 + (g % 5000000))::BIGINT,
  (ARRAY['PENDING', 'UPLOADING', 'READY', 'FAILED'])[1 + (g % 4)],
  now() - ((g % 365) || ' days')::INTERVAL
FROM generate_series(1, 250000) AS g
JOIN LATERAL (
  SELECT id
  FROM users
  WHERE email = 'user_' || (1 + (g % 500)) || '@cloudvault.local'
) AS u ON true;

-- Updates planner statistics immediately so EXPLAIN (ANALYZE, BUFFERS) sees all 250,000 rows
ANALYZE users;
ANALYZE files;

--docker exec -i cloudvault-postgres psql -U postgres -d cloudvault -c "EXPLAIN (ANALYZE, BUFFERS) SELECT id, original_name FROM files WHERE user_id = (SELECT id FROM users WHERE email = 'user_1@cloudvault.local') AND status = 'READY';"
--docker: Runs docker command-line program,
--exec: executs..runs a command inside an already-running container
--i: interactive-keeps standard input open for the command
--c: command -runs the quotes SQL string and exits right awya
--EXPLAIN (ANALYZE, BUFFERS): Runs the query for real and prints the execution plan, elapsed milliseconds, and 8KB memory/disk page raeds (Buffers: shared hit=..)
--PostgreSQL default page (block) size is 8KB (8,192 bytes), set when PostgreSQL reads compiled ..Evert table file and index file is divide into 8KB pages on diisk, and psql reads caches in shared_buffers, and reports Buffers: counts in units of thise 8KB pages
--you dont index every frequently requested column, you index columns that are both frequently filtered/sorted snd selective(returning s amall slice of the table)
