--What is a constraint?..
--* A rule enforced by PostgreSQL itself: Even if your Node code has a bug or someone runs a menual query, PostgreSQL rejects any row tha breaks the rul
--*Common constraint types: NOT NULL (no emppty values), UNIQUE (no duplicates), PRIMARY KEY (unique identifier), FOREIGN KEY (must point to a real parent row), and CHECK (any custom boolean condition, like allowing only valid file statuses)
--Named constraints: Giving a rule a clear name makes error messages readable in logs and lets you alter or drop that exact rule later without guessing an auto-genarated name.

--2 Why Normal Constraint Changes Hurt Live Tables
--* Exclusive locks: When you add a new CHECK or FOREIGN KEY constraint the normal way, PostgreSQL takes its strongest lock (ACCESS EXCLUSIVE) while it reads every singlle existing row in the table to verify none vilate the rule
--Traffic pileup: On a tiny practice table that scan takes under a millisecond, so you never notice. On a live table with millions of rows, every incoming read and write waits in line behind that scan until requets time out
/*

3. How the Two-Step Pattern Solves It

• Step 1 — Add the rule without scanning history: Marking the new constraint as not yet validated still takes that strong lock, only for a few milliseconds to update table metadata—it skips scanning old rows. From that exact moment, every brand-new insert or update must obey the rule.
• Step 2 — Validate old rows under a lighter lock: Validating the constraint afterward scans the older rows using a much softer lock (SHARE UPDATE EXCLUSIVE). Normal reads, inserts, updates, and deletes keep flowing while PostgreSQL checks past rows.
• Why real teams split the two steps across separate runs: Running both inside a single transaction keeps the strong lock from Step 1 alive until Step 2 finishes, which defeats the safety benefit on a busy database. Keeping them as two separate steps (or two separate migrations) lets the strong lock release immediately after Step 1.

*/

--migration 002 (step 1 of 2) : add the status rule without scanning older raws
--Holds ACCESS EXCLUSIVE only for a brief metadata update , then enforces the rule on new writes
--VALID...Enforced on new writes immediately: Any brand-new INSERT or UPDATE ON files with status outside 'PENDING' 'UPLOADING', 'READY', or 'FAILE' is rejected right away
--Marked unvalidated in system metadata: Inside PostgreSQL's pg_constraint system table, the convalidated flag for files_status_check is currently false (and checking files shows NOT VALID beside the constraint)
--What Step 2 (VALIDATE CONSTRAINT) changes: Running VALIDATE CONSTRAINT reads every existing row once under a lighter lock (SHARE UPDATE EXCLUSIVE) so normal reads and writes continue uninterrupted. Once zero bad rows are found, PostgreSQL flips convalidated to true-and the planner can then trust that constraint for every row in the tabl---it tells psql to skip checking older files during alter table so it avoids holding a heavy write lock across a full scan, while still enforcing the rule right away on new insert or update..later running validate constraint checks all older unser a light lock (SHARE UPDATE EXCLUSIVE) so normal traffic keeps moving..SHARE UPDATE EXCLUSIVE is a middle-strength psql table lock that vlocks other schema changes and maintanance tasks on the same table while letting normal app traffic (SELECt,INSERT, UPDATE, and DELETE) keep running..BLOCKED at the same time (competing structure or maintanance work): A second SHARE UPDATE EXCLUSIVE operation on the same table (such as another ALTER TABLE...VALIDATE CONSTRAINT, CREATE INDEX CONCURRENCY, or VACUUM) and stronger table-altering locks must wait for their turn

--You run VALIDATE CONSTRAINT right after NOT VALIDD commits and any bad older rows have been cleaned up-never inside the same transaction as NOT VALID
--VALIDATE CONSTRAINT holds its SHARE UPDATE EXCLUSIVE lock until the full table scan finishes, but it does not freeze normal app trafic (SELECT, INSERT, UPDATE, and DELETE)..other schema edits and heavy maintanance on the same table  (ALTER TABLE, VACUUM, or CREATE INDEX COCURRENCY)
--running ADD CONSTRAINT Without NOT VALID or putting VALID and VALIDATE CONSTRAINT inside same transaction hangs apps traffic because PostgreSQL holds strongest lock (ACCESS EXCLUSIVE) across the entire tablle scan
--During validate Constraint (STEP 2): PostgreSQl scans the table and stops on the first row that breaks the ruke, rainsing check constraint...is violated by some row  error the constraint stays marked NOT VALID, and none of your data is modified or deleted automatically

ALTER TABLE files
ADD CONSTRAINT files_status_checkd
CHECK (status IN ('PENDING', 'UPLOADING', 'READY', 'FAILED'))
NOT VALID;
INSERT INTO schema_migrations (version) VALUES ('002_safe_constraints');