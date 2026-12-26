--CREATE INDEX CONCURRENTLY (Before Writing 004)ON THE TABLE
--Why Normal CREATE INDEX bocks live traffc: A plain CREATE INDEX grabs a SHARE LOCK ON THE table. Reads (SELECT) keep running, but every write (INSERTT< UPDATE< DELETE) waits until the entire index build finishes. On large busy table, writes pile up fast
--HOW CREATE INDEX CONCURRENCY avoids blocking writes: It uses the lighter SHARE UPDATE EXClUSIVE lock and builds the index in two table scans-first indexing existing rows while letting live writes happen, then running a second pass to catch any rows added or changed during the first pass before marking the index ready
--The trade-off: It takes slightly longer and use more CPU/IO than normal index build, and if it fails midway (ie on duplicate value in a UNIQUE index), it leaves behind ans INVALID index that you drop and recreate
--Crucial transaction rule: CREATE INDEX CONCURENTLY cannot run inside transaction blosk (BEGIN ...COMMIT). That means when run 004, we will leave off --single-transaction
/*
app starts small with plain CREATE TABLE statements, then discovers months later (once a table holds millions of active rows) that it needs a new constraint or a missing index without stalling live users.
*/

--idx_files _user_status on (user_id, status) is composite index ( a single B-Tree index built across more than one column)--left to righ sorting psql sorts entries first by user_id, and then by status inside each matching user_id..Queries it accelerates directly: Filtering by both user_id and status , or filtering by user_id alone (the leadin column)..Queris it usually skips: Filtering by status alone without uer_id because matchind statuses are scattered under every user's section of the tree
--must run outside transaction block

--docker exec -i cloudvault-postgres psql -U postgres -d cloudvault -c "\d files"
-- -c:command, runs a single command string and exits right away
--"\d files": psql meta-command short for describe-displays every column, data type, default, index, check constraint, and foreign key on the files table (notice file_status_check no longer says NOT VALID)
CREATE INDEX CONCURRENTLY  idx_files_user_status
ON files (user_id, status);

INSERT INTO schema_migrations (version) VALUES ('004_index_files_user_status');