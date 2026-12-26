--Partial Indexes vs Covering (INCLUDE) Indexes

--Partial index (adds a WHERE filter to the index itself): Instead of indexing all rows PostrgreSQL stores entries only for rows matching a condition (ie, WHERE status = 'FAILED', or active jobs like WHERE status IN ('PENDING', 'UPLOADING')) the index stays tiny in RAM, updates faster on writes and speeds up queries whose own WHERE clauses matches that filter

--*Covering index (adds INCLUDE (extra_columns)): A normal B-Tree index stores the search key plus a pointer (ctid) to the table row. When a query asks for columns not inside the index (like original_name), PostgreSQL has to jump from the index leaf to the 8KB table page (heap fetch) to grab original_name. Adding INCLUDE (original_name) carries original_name as extra payload inside the index leaf itself-without sorting by it.
--What it unlocks (Index scan Only Scan): When every column in your SELECT and WHERE lives inside the index, PostgreSQL reads straight from the index pages and skips fetching the table page whenever the visibility map says that 8KB page has no uncommitted/dead row versions (HEAP Fetches: 0 after VACUUM)
--HEAP Fetches: 0 means PostgreSQL completed an Index Only Scan without having to open a single 8 KB ("heap") to double check row visibility

--Why an index alone cannot always prove a row is visibile
/*• Indexes do not store MVCC visibility: In PostgreSQL, the table itself is called the heap. Row versions (created by INSERT, UPDATE, and DELETE) carry transaction visibility timestamps (xmin/xid and xmax/xid) inside the heap pages—not inside B-Tree index entries.
• The visibility map shortcut: Alongside each table, PostgreSQL keeps a tiny bitmap called the visibility map, with one bit per 8 KB heap page marking whether every row on that page is old enough to be visible to all running transactions.
• What happens before VACUUM: Right after you insert or update 250,000 rows, those newly touched 8 KB heap pages are not yet marked "all-visible" in the visibility map. Even during an Index Only Scan, PostgreSQL still visits the heap page to verify each row version is visible—incrementing Heap Fetches above 0.
• What VACUUM flips: Running VACUUM scans modified heap pages, cleans up dead row versions, and marks clean pages as all-visible in the visibility map. On the next Index Only Scan, PostgreSQL sees the all-visible bit is set, trusts the index entry directly, and prints Heap Fetches: 0.
*/

-- Migration 005: add a covering index carrying original_name inside the index leaf
-- Must run outside a transaction block (do NOT pass --single-transaction to psql)

--STEP 1: Writing a row stamps a ticket number

--When you change data (INSERT, UPDATE, or DELETE), Postgres hands your transaction a ticket number (like tiket #10)
--Adding a row writes it on a new line "created by #10"
--Updating a row does not erase the old line. It crossess out the old line with "ended by #10"

--Sep 2: Readers take a photo of the ticket board
--The moment someone runs a SELECT, Postgres checks which ticket numbers are already finished
--Say reader A starts while ticket #10 is still running. Reader A ignores lines created by #10, and still reads the old line that #10 crossed out 
--Once ticket #10 commits, reader A starts fresh and sees the new line right away-no cleanup job needed for corrections

--STEP 3: VACUUM is just the cleanup crew
--because nobody erases old lines, the notebook slowly fills up with crossed-out lines that nobody is reading anymore
--VACUUM (which runs automatically in the background) comes by later, clears out those dead crossed-out lines, and puts a quick checkmark on any page where every remaining line is finished and safe for everyone to read

--step 1: ticket numbers..The whole rule is Postgres only hands out a ticket number the moment you actually change a row, and it  stamps that number onto the line you touch
--When you do not get a ticket
--just opening BEGIN or running select: No real ticket number. Reading doesn't change the notebook, so Postgres doesn't waste number on it
--Your first write (INSERT, UPDATE, or DELETE): Postgres hands you a transaction the next number in line -say#10
--More writes in the same transaction: You keep reusing #10 until you run COMMIT or ROLLBAcK;

--WHAT gets stamed on the notebook lines
--each line in the table has two stamp spots: created by (xmin) and ended by (xmax, where 0 means "not ended yet")
--suppose ticket #10 runs these three commands on an items table
/*
Command	Line in the notebook	  Created by (xmin) 	Ended by (xmax)

INSERT "Tea"	"Tea"	                10               0
UPDATE "Tea" → "Chai"	Old "Tea" line	10          	10
(same UPDATE)	New "Chai" line	        10	             0
DELETE "Chai"	"Chai" line	            10	            10


suppose "Tea" is already in the table from finished ticket #9. Now ticket #12 starts BEGIN, runs UPDATE items SET name = 'Chai', and has not run COMMIT yet.
Right now, both lines sit in the notebook side by side:

Line	Created by (xmin)	Ended by (xmax)
"Tea"	9 (finished)	     12 (still open)
"Chai"	12 (still open)	     0

What a Reader  A sees before ticket #12 commits
A runs SELECT name from items .Postgres glances at the ticket board and sees #9 is finished , while #12 is still open:
"tea" line: created by #9 (finished-keep) and ended by #12(still open-ignore the cross-out). Result: Reader  A sees "tea
"chai" line: Create by #12 (still open-not ready yet). Reader A skips "chai"

ticket #10 crosses out old "Tea" line by stamping in its ended by (xmax) while keeping 9 in its created by (xmin) spot..in the exact same step, ticket #12 writes the new "chai" line underneath it, stamped created by 12(xmin = 12) ended by 0 (xmax = 0);

ticket #12 has now run COMMIT. Both lines are stll sitting on the page "Tea" (ended by 12) and "chai" (created by 12, ended by 0)

When VACUUM can (and can't) sweep "Tea" away
*If Reader A is still running from before #12 commited: VACUUM leaves "Tea" alone for now, because Reaer A is still allowed to sea "Tea"
*Once Render A finishes: Nobody left in the database can ever see "Tea" again. Now VACUUM (running automatically in background) clears out the

No shrinking the file on disk (usually): Regular VACUUM leaves empty slot inside the page so the next write reuses it instead of asking the OS for new disk space

Once "Tea" is gone and only "chai" (created by finished ticket #12, ended by 0) remains on that page, every line on that page is safe for every current and future reader. VACUUM puts a quick chermark on that page (the all-visible bit) so future index-only queries can trust the page without re-checking every single line

Every index entry points to a specific table page, and that page's sticker tells Postgres whether it can trust the index entry's data is right away or has to step inside the page to check the xmin and xmax ticket stamps

the sticker belongs to the whole page, not individual lines Even if 99 lines on page 4 are completely settled and just 1 line was added, updated or deleted (leaving the page's sticker OFF), Postgres has to step inside page 4 to check the ticket stamps (xmin and xmax) for any index entry pointing to that page

• All-or-nothing per page: A page only gets its sticker back when every line on that page is visible to all readers and no dead lines remain.
• Still scoped to that one page: Other pages in the same table keep their own stickers ON, so lookups pointing to those pages still skip opening them.
• Direct jump by slot: When Postgres steps inside page 4, it uses the index's slot number (like (page 4, slot 2)) to check that exact line's stamps rather than scanning all 100 lines.

without the checkmark on that page Postgres opens that table page and checks ticket (xmin and xmax) on the line inside it

CREATE TEMP TABLE items (name text);

INSERT INTO items VALUES ('Tea');
SELECT xmin, xmax, ctid, name FROM items;

BEGIN;
UPDATE items SET name = 'Chai' WHERE name = 'Tea';
SELECT xmin, xmax, ctid, name FROM items;
COMMIT;

SELECT xmin, xmax, ctid, name FROM items;

-INSERT finishes right away: It stamps its sticker number into xmin("created by") and leaves xmax at 0

-BEGIN + UPDATE
gets a new ticket number: it stamps that new ticket into xmax ("ended by") on "Tea" to cross it out, and writes "chai" right below it with that same new ticket xmin
-Inside that same transaction: Your SELECT honors your own cross-out, so it hides "Tea" and shows "Chai"
-Outside in another session (before COMMIT): that render ingnores your unfinished ticket number, so it ignores both the cross-out on "Tea" and new chai line-showing "Tea" right up until COMMIT finishes






1. Ticket Numbers (xmin & xmax)

• When assigned: Only on the first write (INSERT, UPDATE, or DELETE). A standalone statement gets its own ticket; a BEGIN ... COMMIT block shares one ticket across all its writes.
• INSERT: Writes a new line stamped xmin = <ticket> ("created by") and xmax = 0 ("not ended").
• UPDATE: Does not erase the old line. It stamps xmax = <ticket> ("ended by") on the old line and writes a new line stamped xmin = <ticket>, xmax = 0.
• DELETE: Stamps xmax = <ticket> on the existing line.
• What readers see: Each query checks which tickets were finished when its snapshot started—ignoring lines created or crossed out by tickets that are still open or rolled back.

2. VACUUM & the Page Sticker (all-visible)

• Cleanup: Once no active reader can still see a crossed-out line, autovacuum sweeps it away and marks that slot reusable.
• Page sticker (all-visible bit): Stored per page (not per line or per table). Any write to a page peels its sticker OFF until VACUUM verifies every line on that page is safe for everyone and puts it back ON.
• Index + sticker: Indexes hold no xmin/xmax stamps—only indexed values and (page, slot) pointers. During an Index-Only Scan, sticker ON lets Postgres return values straight from the index; sticker OFF means Postgres steps into that page to check the line's xmin/xmax stamps.

3. Partial Indexes

• Rule: Add WHERE <condition> to index only the slice of rows you actually search for (for example, WHERE status = 'pending').
• Payoff: Smaller index and zero write overhead on rows that don't match the WHERE condition.

4. Multi-Column Order & Covering Indexes

• Left-to-right sorting: (user_id, status) groups rows by user_id first, then sorts status inside each user. Skipping the leftmost column with many distinct user_id values usually pushes Postgres to a Seq Scan.
• Match your entry point: If you query SELECT user_id FROM orders WHERE status = 'active', put status first: (status, user_id).
• Covering extra columns: Put filter/sort columns in the index key ( ... ) and extra SELECT-only payload columns in INCLUDE ( ... ) so Index-Only Scans have everything they need when the page sticker is ON.



CREATE INDEX idx_orders_customer_recent_cover
ON orders (customer_id, created_at DESC)
INCLUDE (amount, status);

-- Every selected and filtered column lives inside the index:
SELECT created_at, amount, status
FROM orders
WHERE customer_id = 7
ORDER BY created_at DESC
LIMIT 20;


//Transactions
STep 1: Ticket #12 grabs the "Tea" line first
session 1 opens BEGIN and updates "Tea" to "Chai", without running COMMIT yet. It gets ticket #12 and stamps the page just like before
-No separate lock list in memory: Postgres actually uses that max=12 stamp on "Tea" to show that an open (#12) currently holds a lock on that line
-Readers still walk right past: A plain SELECT ingnores #12 and reads "Tea" without pausing at all

-STEP 2: Ticket #13 arrives #12 is still open
now session 2 runs its own update on that sme row (say changing "Tea" to "Coffee"). It gets ticket #13, lands on "Tea", and spots xmax=12 which belongs to a ticket that is still open
-Ticket #13 pauses right there: it does not stamp 13 onto "Tea" and does not fail with an erroe it waits for #12 to finish (COMMIT or ROLLBACK)
-if #12 runs ROLLBACK: "Tea" becomes free again, so #13 wakes up, stamps xmax = 13 on "Tea", and write "coffee" underneath
-if #12 runs COMMIT: "Tea" is now replaced by "chai", so under default READ COMMITED mode, ticket #13 auto moves forward onto the fresh "chai" line, stamps xmax = 13 om "chai" and writes "coffee" below it

A deadlock: happens when two open tickets each hold an xmax lock the other one is waiting for -so neither ticket can ever move forward
--how it forms
suppose wallet 1 and wallet 2 both start  live with xmax = 0. Two transfers start at the exact same moment in opposite directions:

1. Ticket #12 (Wallet 1 -> Wallet 2) locks Wallet 1 by stamping xmax = 12 on Wallet 1
2. Ticket #13 (Wallet 2 -> Wallet 1) locks Wallet 2 by stamping xmax = 13 on wallet 2
3. Ticket #12 now tries to update wallet 2, hits open xmax = 13, and pauses
4. Ticket #13 now tries to update Wallet 1, hits xmax = 12, and pasues


How PostgreSQL breaks the tie

• Deadlock detector: After waiting briefly (controlled by deadlock_timeout, which defaults to 1 second), Postgres traces who is waiting on whom and spots the circle (#12 → #13 → #12).
• One victim aborts: Postgres automatically cancels one of the two transactions with a deadlock detected error and rolls back its stamps.
• The survivor finishes: Because the victim rolled back, its xmax lock no longer blocks anyone, so the other ticket immediately wakes up, updates its second wallet, and runs COMMIT.

The simple fix: always lock in the same order

Sort the wallet IDs from lowest to highest before updating—so both transfers lock Wallet 1 first and Wallet 2 second:

BEGIN;
SELECT id FROM wallets
WHERE id IN (1, 2)
ORDER BY id
FOR UPDATE;

-- now safely debit one wallet and credit the other
COMMIT;


1. Row Locks Live in xmax

• How a lock is placed: When an open ticket updates, deletes, or runs SELECT ... FOR UPDATE on a line, it stamps its ticket number into that line's xmax.
• Readers vs. writers: Plain SELECT queries ignore open xmax stamps and never wait. A second writer touching that same line pauses until the open ticket runs COMMIT or ROLLBACK.
• After COMMIT: The lock releases right away. If the line was replaced, the waiting writer moves forward onto the fresh committed line (xmin = <old ticket>, xmax = 0) under default READ COMMITTED.

2. Safe Balance & Stock Checks

• Guard inside the UPDATE: Put the rule right in the WHERE clause (such as WHERE id = 1 AND balance >= 400 RETURNING balance). Postgres locks the line, waits if needed, and re-checks the condition against the fresh committed balance—returning 0 rows if funds are too low.
• Table-level safety net: Add CHECK (balance >= 0) so no query or bug can ever commit a negative balance.

3. Handling Locked Lines (FOR UPDATE Options)

• FOR UPDATE: Pauses until the ticket holding xmax finishes. Best when updating one specific record like a single wallet.
• FOR UPDATE NOWAIT: Throws a lock error immediately instead of waiting. Best when you want to fail fast and tell the user to retry.
• FOR UPDATE SKIP LOCKED: Walks past locked lines and grabs the next unlocked one. Best for multi-worker job queues (like SMS or M-Pesa callback workers); never use it for totals or reports.

4. Deadlocks

• How they happen: Ticket #12 holds xmax on row 1 and waits for row 2, while ticket #13 holds xmax on row 2 and waits for row 1.
• How Postgres responds: After deadlock_timeout (1s by default), Postgres cancels one transaction with deadlock detected and rolls it back so the other finishes.
• Prevention: Always lock multiple rows in the same consistent order (ORDER BY id before FOR UPDATE).



ISOLATION LEVELS
control when a transaction takes its photo of the ticket board-and what happens when another ticket finishes while your transaction is still open.

using same "Tea" and "Chai" notebook (where finished ticket #9 created "Tea" and ticket #12 updates "Tea" to "Chai") PostgreSQL gives you 3 real isolation levels. (PostgreSQL also accepts Read UNCOMMITED in SQL, though it behaves identically to READ COMMITED)

1: READ COMMITED (the default)
when it checks the ticket board: Fresh at the start of every single statement inside your BEGIN...COMMIT block.
* What you see: Your first SELECT runs before ticket #12 commits, so it reads "Tea". Ticket #12 commits. Your second SELECT inside the same BEGIN block takes a brand-new photo of the ticket board and now reads "Chai"
*When a writer hits a finished change: just like in the wallet example, if ticket #13 waited on ticket #12 and #12 commited , #13 steps forward onto the new "Chai" line (xmin = 12, xmax=0) and updates it

2: REPEATABLE READ
*When it checks the ticket board: Once, at the start of the query in your BEGIN block it freezes that exact photo until your transaction ends.

*What you see: Your first SELECT sees "Tea". Ticket #12 commits "Chai". Your second SELECT inside the same BEGIN block reuses the frozen photo, so it still sees "Tean" (handy for multi-query financial reports where numbers must match across queris)

*When a writer hits a finished change: Ticket #13 refuses to silently step forward onto "Chai". If #12 commited a change to the exact same line #13 tries to update, Postgres stops #13 with an error (could not serialize access due to concurrent update) so your app retries cleanly

3. SERIALIZABLE

• When it checks the ticket board: Freezes one photo at the first query, just like REPEATABLE READ, and watches whether two concurrent transactions would produce a result that could never happen if they ran strictly one after the other.
• Example it catches: Suppose two on-call doctors must stay on shift at a Nairobi clinic. Transaction A and Transaction B both check the frozen photo, see 2 doctors on duty, and each marks a different doctor off duty. Neither touched the same row—so REPEATABLE READ allows both, leaving 0 doctors—whereas SERIALIZABLE tracks what each transaction read and aborts one with a serialization error so your app retries.

It uses the exact same frozen snapshot and xmin/xmax rules as REPEATABLE READ, plus a lightweight watch list in memory called predicate locks (SIREAD) that never block anyone from reading or writing:
1. Watch what was read: Using our Nairobi clinic example (2 doctors on call: Doctor A and Doctor B), Ticket #12 reads the on-call list (2 doctors) and Ticket #13 reads the same on-call list (2 doctors). Postgres notes that both transactions depended on that read.
2. Watch what gets written: Ticket #12 updates Doctor A to off_duty and commits. Ticket #13 updates Doctor B to off_duty (a different row, so no xmax lock conflict happens) and tries to commit.
3. Spot the impossible order: Postgres checks the watch list and asks: "Could #12 and #13 have produced this outcome if one had completely finished before the other started?"
	• If #12 had finished first, #13 would have seen only 1 doctor left—not 2.
	• If #13 had finished first, #12 would have seen only 1 doctor left—not 2.
4. Abort one to retry: Because no one-by-one order matches, Postgres rejects #13's COMMIT with ERROR: could not serialize access due to read/write dependencies among transactions. Your app rolls #13 back and runs it again from BEGIN, now seeing only 1 doctor left.

it gurantess that concurrent transactions can never leave behind a combined state that couldnt happen if they had run strictly  one after the other...ie same row edited by both


*/


BEGIN ISOLATION LEVEL REPEATABLE READ;

SELECT name FROM items;
-- Even if another session updates 'Tea' -> 'Chai' and commits right now,
-- this second SELECT still returns 'Tea':
SELECT name FROM items;

COMMIT;


--inside an already-opened BEGIN (before any query rush)
BEGIN;
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
SELECT name FROM items;
COMMIT;


CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_files_user_status_cover
  ON files (user_id, status)
  INCLUDE (original_name);

-- Record migration 005 in schema_migrations
INSERT INTO schema_migrations (version) VALUES ('005_covering_index_files');


/*
When you join two tables—say matching orders to customers on orders.customer_id = customers.id—PostgreSQL picks one of three join strategies depending on how many rows match and whether indexes or pre-sorted data exist.

1. Nested Loop (check one by one)

• How it works: Postgres grabs the first matching row from the outer table (say 5 orders from today), uses an index to look up that order's customer_id in customers, then repeats for order 2, 3, 4, and 5.
• Best when: One side is very small (a handful of rows after WHERE / LIMIT) and the other side has an index on the join column.
• When it hurts: If the outer side unexpectedly has 50,000 rows instead of 5 (or the inner side lacks an index), repeating the inner lookup 50,000 times turns slow fast.

2. Hash Join (build a quick lookup map in memory)

• How it works: Postgres reads the smaller filtered set (say 10,000 customers) and builds an in-memory hash table keyed by id. Then it scans orders once from top to bottom, probing that in-memory map for each order's customer_id.
• Best when: Joining medium or large unsorted sets with an = condition (orders.customer_id = customers.id).
• Memory watch-out: If the hash table fits inside work_mem, everything stays in fast RAM. If it overflows work_mem, Postgres splits it into temporary batch files on disk, which slows the join down.

3. Merge Join (walk two already-sorted lists together)

• How it works: Picture two stacks of receipts already sorted by customer_id from lowest to highest. Postgres places one finger at the top of each stack and walks downward once—matching equal IDs and advancing whichever finger holds the smaller ID.
• Best when: Both sides are large and already sorted on the join column (either from an index scan or because your query also asks for ORDER BY customer_id).
• Trade-off: If neither input is already sorted, Postgres has to sort both sides first, which often makes Hash Join cheaper unless you needed the sorted order anyway.

Quick comparison


Join strategy	Analogy	Sweet spot
Nested Loop	Look up each name in an index	Tiny outer set + indexed inner column
Hash Join	Build a quick lookup map, scan once	Medium/large unsorted = joins
Merge Join	Walk two sorted stacks side by side	Large inputs already sorted by join key


*/



/*
1: FOREIGN KEY DELETE RULES
* A foreign KEY gurantees every orders.customers_id points to a real customers.i. THE ON DELETE clause tells PostgreSQL what to do if someone tries to delete a customer who still has order

CREATE TABLE orders (
id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
customer_id bigint NOT NULL
REFERENCES customers (id) ON DELETE RESTRICT,
status text NOT NULL CHECK (status IN ('pending', 'paid', 'cancelled))
)

--ON DELETE RESTRICT (or NO ACTION, THE DEFAULT): Blocks deleting customer 1 if any order still points to id = 1. Best for finacial records, orders, and M-Pesa payment logs that should never vanish by accident (RESTRICT checks immediately inside the statement; NO ACTION can be deferred until COMMIT if marked DEFERABLE)

--ON DELETE CASCADE: Deleting customer 7 auto deletes all of customer 7's child rows too. Great for owned helper data like sessions or order_items tied to a draft cart-dangerous on invoices or ledgers

--ON DELETE SET NULL: Keeps the child row alive and flips its foreign-key column to NULL (only works if that column allows NULL, so drop NOT NULL). Handy when you want to keep an order or audit row after staff account is removed

--Index catch: PostgreSQL does not automatically create an index on the referencing column (orders.customers_id). Add one yourself so joins and parent DELETE checks don't scan the whole child table

2: Partial UNIQUE indexes
--A normal UNIQUE (customer_id) allows only one row per customer forever. Adding WHERE clause (just like the partial index ) enforces uniqueness only on the active slice

CREATE UNIQUE INDEX idx_one_pending_order_per_customer
ON orders (customer_id)
WHERE status = 'pending

What it allows: Customer 7 can have twenty old 'paid' or 'cancelled' orders at the same time

WHAT it blocks: If two requests race at the exact same millisecond to open a second 'pending' order for customer 7, PostgreSQl rejects the second insert with a unique-violation error (2350) even under the default READ COMMITED, with no extra application lock needed

NB Once customer 7's order changes from 'pending' to 'paid', it leaves the partial index automatically, freeing customer 7 to open a new 'pending' order later

to stop two 'pending' orders for the same item, include item_id right beside customer_id
*/


/*
3: Keyset pagination (also called cursor pagination) is a way of slicing  a sorted list into pages by bookmarking the actual values of the lats row you saw, rather than counting how many rows you skip

--Keyset: The set of column values that uniquely pins down a row's exact spot in the sort order (ie created_at, id)
--Cursor: That bookmarked postion handed back to your client at the end of a page (either as plain fields or encoded into an opaque string like a base64 token) so the client can send it bac when asking for the next page


What problem it solves

Picture reading a thick ledger of orders stacked newest-first:
• Row-counting (OFFSET): You say, "Count down 1,000 lines from the top, ignore them, and read me the next 20." Every time you turn a page, you recount from line 1—and if new orders get slipped onto the top of the stack while you read, your count shifts and you end up reading lines you already saw (or skipping lines if rows were deleted).
• Bookmarking (keyset / cursor): You place a bookmark right on the last line you read (created_at = 2026-12-20 19:10, id = 4820) and say, "Jump straight to that bookmark in the sorted index and read me the next 20 lines strictly after it."
the table on disk isn't physically reshuffled, rather the sorted position numbers (1, 2, 3...) shift down whenever a new row sorts ahead of your current page.
• When a new order arrives at the top (DESC sort): Every existing row moves down by one position, so OFFSET 20 lands one row earlier than expected and repeats the last order you already saw on page 1.
• When an older row above your page gets deleted: Every row below it shifts up by one position, so OFFSET 20 quietly skips over an order without showing it.
• Why keyset avoids both: Because your bookmark holds the actual values (created_at, id) of the last row you read rather than a position count, inserts or deletes above it never move your bookmark.

--1 supporting index (same columns and sort direction as the query)
CREATE INDEX idx_orders_created_id
ON orders (created_at DESC, id DESC)

--2 page 1 (no cursor yet; ask for 20 + 1 = 21 rows to check has_more)

SELECT id, customer_id, amount , created_at
FROM orders
ORDER BY created_at DESC, id DESC
LIMIT 21

--3. Next page (pass the s0th row's created_at as $1 and 1d as $2)

SELECT id, customer_id, amount, created_at
FROM orders
WHERE (created_at, id) < ($1, $2)
ORDER BY created_at DESC, id DESC
LIMIT 21

--Default direction: Create INDEX is ASC
-- you get the rows and get the last index and get $1 and $2
--cursor need two colums 
• Detect has_more without running COUNT(*): If Postgres returns 21 rows, set has_more = true and trim the 21st row before sending the 20 items to the client. If it returns 20 or fewer, set has_more = false.
• Build next_cursor from the 20th row: Return that 20th row's created_at and id as the cursor so the client sends them back as $1 and $2 on the next request.
• Keep both cursor columns NOT NULL and matching direction: Both created_at and id must be NOT NULL and sort in the same direction (DESC here; if you switch to oldest-first ASC, flip < to > as well).

*/

/*
4: PostgreSQl data types & jsonb
every column in PostgreSQL declares the exact shape, byte size, precision, and allowed operators of its values before a row is ever written...picking  the right one prevents silent rounding bugs, timezone mix-ups, and bloated indexes without needing extra checks in app code

1: Time: timestamptz over timestamp
--how timestamptz works: Despite the name ("timestamp with time zone"), PostgreSQL does not store the original timezone label beside the clock time. It converts the input instant into UTC, saves that exact 8-byte microsecond count internall, and coverts it back into wahtever timezone your session asks for (ie as Africa/Nairobi +03

--Why plain timestamp causes bugs: Plain timestamp throws away any offset you pass in and stores only bare wall-clock time-s0 '2026-12-20 21:00+03' and '2026-12-20 21:00+00' look identical even though they happen 3hrs apart. Use timestamtz for every real event 

2: Money: numeric(precision, scale) (or integer minor units) over floats
--Why real / double precision fail for money: Binary floatin-point types approximate base 10 decimals, so adding value like 0.1 + 0.2 produces tiny binary rounding drift 

--Exact storage: Use numeric(12, 2) for exact base 10 decimals like KES totals (12 total digits , 2 after the decimal point-up t0 9,999,999,999.99) or store whole cents as bigint ie KES 150.00

3: Semi-structured payloads: jsonb over json
--Plain json keeps an exact raw text copy (preserving whitespace, kye order, and duplicate keys) and has to re-parse the text every time you query inside it. jsonb ("binary JSON") parses the payload once on write into compact binary tree, drops whitespace, keeps only the last value for duplicate keys, and supports indexing

keep core queried fields (id, customer_id , amount, status, created_at) as real typed columns, and put flexible external payloads-like raw M-pesa callback bodies or webhook headers - into jsonb column


CREATE TABLE payment_callbacks(
id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
amount numeric (12, 2) NOT NULL,
received_at timestamptz NOT NULL DEFAUT now()
payload jsonb NOT NULL
);

--GIN index to search keys/values inside payload
CREATE INDEX idx_payment_callback_payload
ON payment_callbacks USING gin (payload)

SELECT id, payload->>'receipt_number' AS receipt
FROM payment_callbacks
WHERE payload @> '{"result_code": 0}';

• Operator detail: ->> pulls a field out as plain text (great in SELECT), while @> checks whether the left jsonb document contains the right jsonb structure and pairs directly with a GIN index.


a GIN index (GENERALIED INVERTED INDEX) is an index built for columns where one single row holds many pieces inside it-like keys values inside a jsonb document, elements inside an array, or words inside a full-text search


Why a normal B-tree index isn't enough here

• B-tree (one value → row): Stores one sorted key per row (like amount = 500 or (created_at, id)). It works great when each column holds a single scalar value, not a nested document with 15 keys.
• GIN ("inverted" — piece inside the document → list of matching rows): Just like the index at the back of a textbook lists each keyword followed by the page numbers where it appears, a GIN index breaks each jsonb payload into its keys and values and points each one to every row ID containing it.

Concrete example on payment_callbacks

Suppose two rows sit in payment_callbacks:
• Row 1: {"result_code": 0, "provider": "mpesa"}
• Row 2: {"result_code": 1032, "provider": "mpesa"}

When you run WHERE payload @> '{"result_code": 0}', PostgreSQL jumps straight to "result_code": 0 and pulls Row 1 without scanning the table.

Trade-offs

• Fast reads on multi-part values: Handles jsonb containment (@>) and key-existence checks (?, ?|, ?&), array overlaps (&&), and full-text search (@@).
• Heavier writes & larger size: Because one INSERT or UPDATE can add or change dozens of keys inside a single jsonb column, updating a GIN index does more work than updating a B-tree (PostgreSQL batches some of this in a fastupdate pending list by default). For jsonb columns where you only query @>, adding jsonb_path_ops (USING gin (payload jsonb_path_ops)) makes the index smaller and faster.


*/

/*
4: Null traps & idempotent upserts
Null does not mean empty or zero-it means "unknown value." because an unknown value cannot be proven equal or unequal to anything, comparing anything to NULL with =, !=, <, or > returns UNKNOWN (not TRUE and FALSE), and WHERE drops every row that eveluates to UNKOWN

--Why NOT IN breaks silently when a NULL sneaks in:
x NOT IN (7, NULL) expands x !=7 AND x != NULL. Because x != NULL is always UNKNOWN, the whole and expression becomes UNKNOWN- so the query returns zero rows even for customers who clearly have no orers

--trap: returns 0 rows if ANY roe in orders has customer_id IS NU::

SELECT id, name
FROM customers
WHERE id NOT IN (SELECT customer_id from orders);

--safe: NOT EXISTS checks row existnce not equality against null

SELECT c.id, c.name
FROM customers c
WHERE NOT EXISTS (
SELECT 1
FROM orderss o WHERE o.custmer_id = c.id
)

--Comparing two nullable columns directly: Use IS DISTINCT FROM (treats NULL as equal to NULL, so NULL IS DISTINCT FROM NULL is false , while NULL IS DISTINCT FROM 'paid' is true) and COALESCE(col, fallback) to substitute the first non-NULL value
*/

/*
5: ideompotent upserts (INSERT ... ON CONFLICT)
an idempotent write produces the exact same database state whether a request arrives once or five times (such as safaricom retrying the same M-Pesa callback) Instead of running a SELECT first and racing a second request Between SELECT and INSERT, you let a UNIQUE constraint or unique index decide atomically inside one statement


-- Option A: Ignore duplicate webhook deliveries cleanly
INSERT INTO payment_callbacks (receipt_number, amount, payload)
VALUES ($1, $2, $3)
ON CONFLICT (receipt_number) DO NOTHING
RETURNING id;

-- Option B: Insert new row, or update the existing row on conflict
INSERT INTO wallets (customer_id, balance)
VALUES ($1, $2)
ON CONFLICT (customer_id)
DO UPDATE SET balance = wallets.balance + EXCLUDED.balance
RETURNING balance;

EXECLUDED: Inside DO UPDATE , EXCLUDED holds the proposed row values from your VALUES(...) clause that collided with the existing row (wallets)
--exclude the customer that we try to update and exists we update the balance
*/