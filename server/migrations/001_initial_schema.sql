--A database migration is a small, saved SQL script that records one step of change to your database structure-and the numbers (001_, 002_, 00_) lock the exact order those steps must run
--WHAT a Migration Actually Is
--*Version control for your db shae: Git already tracks every edit to your Typescript code, line by line. Migrations do the same job for your database tables, columns, constraints, and indexes
--*Append-only-history: Once a migration has run on a shared or production database, you never go back and edit that old file, Whenever you need a new column or index later, you write a brand-new migartion file for that change
--*Reproducible from zero: Running every migration from the first filr to the newest turns a completely bland PostgreSQL container into the exact same schema running on your teammate's laptop or in production

--WHY the Leading Numbers Matter
--*Guranteed dependency order: A table that holds a foreign key referencing users fails if it runs before user exists. Sorting filename alphabetically guarantees 001 runs before 002, and before 003
--*Why leading zeros (0001, not 1): computers sort text character by character, not math value, without leading zeros, 10_add_index.sql sorts right after 1_nitial.sql and before 2_add_column.sql, breaking the sequnce, padding with zeros (001 through 999) keeps alphabeticl order identical to numerical orde
--Tracking what already run: recording each applied filename in a small schema_migrations table lets you skip files that already ran and apply only the newest unapplied numbers

--* what belongs to migrations vs what stays out
--1: Structure changes (the main job): Creating or altering tables, adding columns, changing types, adding constraints and building indexes
--* Required data adjustments (yes, inside migrations):
--*BackFills: Filling a new column on existing rows b4 marking that column NOT NULL
--*Lookuo/reference rows: Fixed values your code expects to exist everywhere (for example, role names or status options)
--*Version tracking: Recording the migartion's own name in schema_migartions so PostgreSQL knows it ran

--Test data and user records (keep out of migrations)

--Get-Content C:\dev\server\migrations\001_initial_schema.sql -Raw | docker exec -i cloudvault-postgres psql -U postgres -d cloudvault -v ON_ERROR_STOP=1 --single-transaction

/*
• Get-Content: PowerShell command that reads the contents of a file.
• C:\dev\server\migrations\001_initial_schema.sql: Path to your first numbered migration file.
• -Raw: Reads the entire file as one single text string instead of splitting it line by line.
• |: Pipe—sends that SQL text straight into the next command's standard input (stdin).
• docker: Runs the Docker command-line program.
• exec: Short for execute—runs a command inside an already-running container.
• -i: Short for interactive—keeps stdin open so psql receives the piped SQL text.
• cloudvault-postgres: Name of your running PostgreSQL container.
• psql: PostgreSQL's built-in command-line SQL client inside the container.
• -U postgres: Short for user—connects as the postgres role (uppercase -U).
• -d cloudvault: Short for database—connects to the cloudvault database.
• -v ON_ERROR_STOP=1: Sets a psql variable telling it to stop immediately on the first SQL error.
• --single-transaction: Wraps the whole file in BEGIN and COMMIT so any error rolls back the entire file cleanly.

NB psql is a program name : it launches PoastgreSql's build in command-line client isnide the container (Docker itself does not parse QL -t only starts psql and feeds it the piped text)
-U postgres is the login username
why we dont use password? : Commands run locally inside the cloudvault-postgres container connect over PostgreSQL's locl Unix socket, which default to trusting local connections inside that container...you will need pwd whenever you connect over TCP port 5432 from outside the container
*/

-- @': Powershell literal here-string - keeps every line break, space , and quote untouched

-- |: Pipe-sends tahat exact text into the command

-- Set-Content: Powershel command that wires the piped text into a file (replacing the previous contents)

-- -path c:\dev\server\migrations\001_initial_schema.sql: to write

-- Encoding utf8: saves teh file in UTF-8 encoding do podtgreSQL reads charcter cleanly

-- Migration 001: initial tables for cloudvault
-- Tracks which numbered migration files have already been applied

CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Stores users accounts; UNIQUE blocks duplicate emails at the database level

CREATE TABLE USERS  (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Stores uploaded file metadata linked to users; ON DELETE CASCADE removes child rows when a user is deleted
CREATE TABLE files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- Records this migration version in schema_migrations
INSERT INTO schema_migrations (version) VALUES ('001_initial_schema');
