ALTER TABLE files
VALIDATE CONSTRAINT files_status_check;

INSERT INTO schema_migrations(version) VALUES ('003_validate_files_status_check;')