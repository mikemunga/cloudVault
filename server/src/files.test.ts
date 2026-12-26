//A test is a saved comparison between what your code actually did and what you expected

{/*
function add(a: number,b: number){
    return a + b
}
//in the above code give it 2 and 3, expect 5..a test just write that down so a computer can re-chek it in milliseconds instead of you re typing it
//the only 3 parts
//1: Input what you hand in 2 and 3
//2: Actual: what came back(add(2,3));
//3: Expected you demand (5)n
//If actual === expected, pass. Otherwise, fail and tell you both values

//WHY BOTHER WRITING IT DOWN?
//Not for today - today you already know add(2, 3) is 5. You wrote it down for the day you edit (add) to handle something new and accidentally break 2 + 3
function check(name: string, actual: unknown, expected: unknown) {
    if(actual !== expected) {
        throw new Error(`${name}: expected ${expected}, got ${actual}`)
    }
    console.log(`Pass: ${name}`)
}

check("2 + 3", add(2, 3), 5)
check("5 + 9", add(5,9), 14)
check("negatives", add(-2, 5), 3)
//Hardcoded 5, 14...guards add against accidental edits, not against a wrong answer you typed yourself, ie if you accidentlly wrote check("2 + 3", add(2,3), 6) the test locks in the wrong answer

//WHEN A FN HAS NO RETURN VALUE
//when a function returns nothing (void) you check the place it left a mark-not a return value
//with add(2,4) the answer came straight back in your hand. With void function nothing comes back, so actual is whatever changed outside it

const locker: string[] =[];

function store(item: string) {
    locker.push(item);//no return
};

store("notebook");
const actual = locker.length;
const expected = 1;

if(actual !== expected) {
    throw new Error(`Expected ${expected}, got ${actual}`)
};
//where actual lives when there is no return
//1: what the function touches..A: An Array, Map or Object..where to read actual..Read that array, or object after calling it
//B..a database table...Query the table after calling it
//C:..A HTTP response (res.status(...).json(...))..Read the reply status and body

console.log("Pass")

const locker0 = new Map<string, string>();

function store0(owner: string, item: string) {
    locker0.set(owner, item)
};

store0("mike", "notebook");

const actual0 = locker0.get("mike");
const expected0 = "notebook";

if(actual !== expected) {
    throw new Error(`Expected ${expected}, got ${actual}`)
}

// a shared map lets check #1 leave fingerprints behind-so check #2 passes or fails because of check#1, not your code
function store1(owner: string, item: string) {
    locker0.set(owner, item)
};
//check 1: store saves munga
store1("munga", "dear_father");
if(locker0.get("munga") !== "dear_father") throw new Error("Check 1 failed")

//Check 2: pretend we forget to call store() or store broke silently
if(locker0.get("munga") !== "dear_father") throw new Error("check 2 failed");

//pass locker in instead of grabbing a global one

function store2(locker:Map<string, string>, owner: string, item: string) {
    locker.set(owner, item)
};

function checkStartsEmpty(){
    const locker = new Map<string, string>();
    if(locker.get("mike") !== undefined) {
        throw new Error("expected empty locker")
    }
}

function checkStoresItem() {
    const locker = new Map<string, string>();
    store2(locker, "mike", "notebook");

    if(locker.get("mike") !== "notebook") {
        throw new Error("Expected notebook")
    }else {
        console.log("Pass")
    }
}

checkStoresItem();
checkStartsEmpty()




function getFileOwner(files: Map<string, string>, fileId: string, requester: string): string | undefined {
    const owner = files.get(fileId);
    if(owner !== requester) return undefined;
    return owner;
};

const files = new Map<string, string>();
files.set("f1", "mike");

const actualfile = getFileOwner(files, "f1", "sam");
const expectedFile = undefined;

if(actualfile !== expectedFile) {
    throw new Error(`Expected undefined, got ${actualfile}`)
}
console.log("Pass")

//delete checks ownership before deleting and because it returns a boolean instead of the file, you check both the reply and the map


function deleteFile(files: Map<string, string>, fileId: string, requester: string): boolean {
    const owner = files.get(fileId);

    if(owner !== requester) return false;
    return files.delete(fileId)
};


function test(name:string, fn: () => void) {
    try {
        fn();
        console.log(`PASS: ${name}`)
    } catch (err) {
        console.log(`FAIL: ${name} -> ${(err as Error).message}`)
    }
};


test("sam cannot delete mike's file", ()=> {
    const files = new Map<string, string>();
    files.set("f1", "mike");
    const deleted = deleteFile(files, "f1", "sam");

    if(deleted !== false) {
        throw new  Error(`Expected false, got ${deleted}`)
    }

    if(files.get("f1") !== "mike") {
        throw new Error ("Mike's  file disappeared")
    }
})


test("mike can delete mike's file", () => {
  const files = new Map<string, string>();
  files.set("f1", "mike");

  const deleted = deleteFile(files, "f1", "mike");

  if (deleted !== true) {
    throw new Error(`Expected true, got ${deleted}`);
  }
  if (files.get("f1") !== undefined) {
    throw new Error("Mike's file is still there");
  }
});

//Vitest is the test runner, meaning it discovers your test files, executes each test inside its own try/catch including async and prints a clean pass/fail summary
//How Vitest executes a test file
//1: Dicovery: When you run npx vitest run (or npm test), Vites scans your project for files ending in .test.ts or .spec.ts
//2: Registration: It runs your file top-to-bottom once to collect every "describe" and it block (withot running the it callbacks yet)
//3: Isolated execution: It runs each it callback one by one  awaiting it if it returns a Promise nd catches any thrown error or rejected Promise as a FAIL
//4: Reporting: It prints which tests passed, which failed and exact expected vs received diff for any expect(..) that threw

//two matchers you'll use right away
//a: expect(a).toBe(b) checks strict equality(===), ideal for primitives like, true, false, "mike", and undefined
//b: expect(a).toEqual(b) checks deep value equality inside objects and arrays (since {a: 1} === {a: 1} is false in js)

//import { describe, it, expect, beforeEach} from "vitest";
//describe is a vitest fn that groups a whole set of tests, while it is the one that expalins and runs a singe test
//both take the exact same two args (name, fn), just at different levels:

//1: describe(suiteName, fn) --- the folder/group..
//a: suiteName ("deleteFile"): names the feature or function being tested.
//b: fn: a function that regires the it(...) tests inside it (it does not run assertions itself);


//2: it(testName, fn) --- the single test:
//a: testName ("sam cannot delete mike's file"): explains one specific behavior
//b: fn: the actual test function that runs your setup, calls deleteFile, and runs expect(...)  (Vitest wraps this one in try/catch)

//MENTAL MODEL.think of "describe" as the chapter title ("deleteFile") and each it as a bullet point under it("sam cannot delete mike's file") when Vitest prints results, it nest them just like that

//NB describe is optional you can write bare it(...) blocks at the top of a file, and describe simple organizes them when a file grows
describe("deleteFile", () => {
    it("sam cannot delete mike's file", () => {
        const files = new Map<string, string>();
        files.set("f1", "mike");

        const deleted = deleteFile(files, "f1", "sam");

        expect(deleted).toBe(false);
        expect(files.get("f1")).toBe("mike")
    });

    it("mike can delete mike's file", () => {
        const files = new Map<string, string>();
        files.set("f1", "mike");

        const deleted = deleteFile(files, "f1", "mike");

        expect(deleted).toBe(true);
        expect(files.get("f1")).toBeUndefined();
    })
});

//beforEach...is a vitest setup hook that runs a function automatically right before every it(...) test inside the same describe block



describe("deleteFile", () => {
  let files: Map<string, string>;

  beforeEach(() => {
    files = new Map<string, string>();
    files.set("f1", "mike");
  });

  it("sam cannot delete mike's file", () => {
    const deleted = deleteFile(files, "f1", "sam");

    expect(deleted).toBe(false);
    expect(files.get("f1")).toBe("mike");
  });

  it("mike can delete mike's file", () => {
    const deleted = deleteFile(files, "f1", "mike");

    expect(deleted).toBe(true);
    expect(files.get("f1")).toBeUndefined();
  });

  it("returns false when the file does not exist", () => {
    const deleted = deleteFile(files, "f999", "mike");

    expect(deleted).toBe(false);
    expect(files.get("f1")).toBe("mike")
  })
});

//each it gets its own brand-new files map because beforeEach overwites files with a fresh new Map() right before that it runs even though there is only one let files variable declared at the top of describe, beforeEach reasigns files = new Map() before every single test

//1: Before test 1: files points to Map #1 ("f1" -> "mike")..test 1 finishes Map #1 is discarded
//2: Befores Test 2: files is reassigned to Map #2 ("f1" -> "mike")
//so test 1 and 2 never touch the same Map instance - it gives you the exact same isolation as writing const files = ne Map() inside every it, without repeating those two lines


*/}
import {app} from "./server.ts"
import jwt from "jsonwebtoken";
import { COOKIE_NAME} from "./authMiddleware.ts";
import request from "supertest";
const secret = process.env.JWT_SECRET
import {describe, it, expect, beforeEach, afterEach, vi} from "vitest";
import crypto from "node:crypto";
import { pool } from "./db.ts";
import { s3Client } from "./s3Client.ts";
import { fileQueue } from "./fileQueue.ts";
import {redis} from "./rateLimit.ts"

if(!secret) {
    throw new Error("secret is missing")
}


function authCookie(userId: string, email =`${userId}@test.com`) {
    const token = jwt.sign({userId, email}, secret!, {
        expiresIn: "1h"
    });
    return `${COOKIE_NAME}=${token}`
}



describe("GET /api/files (auth gate)", () => {
    it("it rejects requests without a vault_token cookie (401)", async() => {
        const res = await request(app).get("/api/files");
        expect(res.status).toBe(401)
    });

    it("allows requests with a valid vault_token cookie past requireAuth", async () => {
        const res = await request(app)
        .get("/api/files")
        .set("cookie", authCookie(crypto.randomUUID()));

        expect(res.status).toBe(200)
        expect(res.body.files).toEqual([])
    })

})

//delete test

//vi(Vitest's mocking/spying engine)..when your route calls an external service like AWS S3/supabase Storage, you dont want tests making real network uploads/delets vi lets you intercept those calls in memory
//vi.spyOn(object, "methodName") wraps an existing method on an object (s3Client.send) so vitest records every call (toHaveBeenCalledTimes(1)), not.toHaveBeenCalled(), what arguments were passed and lets you replace what it returns
//vi.spyOn(s3Client, "send").mockResolvedValues({} as never)
//intercept s3Client.send and make it immediately resolve with {}
//without .mockResolvedValue(...): vi.spyon watches the call, and still runs the real s3Client.send over the network
//With .mockResolvedValue(...) vi.spyon intercepts the call, records it, and skips the real network call
//Testing s3 failures (500 handling): you can even test what happens when s3 goes down using .mockRejectValueOnce(new Error("s3 down"))

//vi.restoreAllMocks() in afterEach undoes every vi.spyOn(...) and puts the original s3Client.send method back so a mock from Test #1 never accidentally leaks into Test #2

// ANY($1::uuid[]) postgreSQL array matching...in SQL, IN ($1, $2) requires you to manually write $ placeholder per item ($1, $2..) PostgreSQL's = ANY($1) matches a column against a single array parameter
//$1 parameter #1 passed from node-postgre (pg)
//::uuid[] explicit type cast telling Postgres: $1 is an array of UUID's so postgress doesn't guset text[]
//ANY return true if owner_id equals any element inside that UUID array works identically to owner_id IN (mikeId , samId) ANY($1::uuid[]) checks whether the column matches any UUID inside that sigle array parameter
describe("DELETE /api/files:id (ownership)", () => {
    let mikeId: string;
    let samId: string;
    let fileId: string;
    let s3Key: string;

    beforeEach(async () => {
        mikeId = crypto.randomUUID();
        samId = crypto.randomUUID();
        s3Key = `uploads/${mikeId}/test-notes.txt`;
        //stub s3 so tests never touch your real supabase bucket
        //vi.spyOn(object, method) "send"  is teh exact property name of the method on the s3Client object s3Client.send...the first arg (s3Client): the object whose method you want to intercept 2nd: arg ("send"): the string name of the method on that object
        //{} as never tells the complier "Accept {} here without demanding all the extra AWS SDK $metadata properties"
        vi.spyOn(s3Client, "send").mockResolvedValue({} as never);

        await pool.query(
            `INSERT INTO users (id, email, password_hash)
             VALUES ($1, $2, 'test-hash'), ($3, $4, 'test-hash') 
            `,
            [mikeId, `mike${mikeId}@test.com`, samId, `sam-${samId}@test.com`]
        )

        const isnserted = await pool.query(
          `INSERT INTO uploaded_files (owner_id, s3_key,  original_name, mime_type, size_bytes, status)
            VALUES ($1, $2, 'notes.text', 'text/plain', 128, 'READY')
            RETURNING id
            `,
            [mikeId, s3Key]
        );
        fileId = isnserted.rows[0].id
    });

    afterEach(async () => {
        await pool.query(`DELETE FROM uploaded_files WHERE owner_id = ANY($1::uuid[])`, [[mikeId, samId]]
        );

        await pool.query(
            `DELETE FROM users WHERE id = ANY($1::uuid[])`,
            [[mikeId, samId]]
        )
        vi.resetAllMocks();
    });


    it("blocks sam from deletiing mike's file (404) and keeps the DB row", async () => {
        const res = await request(app)
        .delete(`/api/files`)
        .set("Cookie", authCookie(samId))

        expect(res.status).toBe(404);
        expect(s3Client.send).not.toHaveBeenCalled();

        const check = await pool.query(`SELECT id FROM uploaded_files WHERE id = $1`, [fileId])
        expect(check.rowCount).toBe(1)
    });

    it("allows mike to delete his own file (200), removes DB row, and  calls s3 delete", async () => {
        const res = await request(app)
        .delete(`/api/files/${fileId}`)
        .set("Cookie", authCookie(mikeId));

        expect(res.status).toBe(200);
        expect(res.body).toEqual({deletedId:fileId});
        expect(s3Client.send).toHaveBeenCalledTimes(1);

        const check = await pool.query(`SELECT id FROM uploaded_files WHERE id =$1`, [fileId]);
        expect(check.rowCount).toBe(0);
    });

    it("return 404 when file UUId does not exist", async () => {
        const missignId = crypto.randomUUID();
        const res = await request(app)
        .delete(`/api/files/${missignId}`)
        .set("Cookie", authCookie(mikeId))

        expect(res.status).toBe(404);
        expect(s3Client.send).not.toHaveBeenCalled()
    })

    it("returns 400 when :id is not a vaild UUID", async () => {
        const res = await request(app)
        .delete("/api/files/not-a-uuid")
        .set("Cookie", authCookie(mikeId))

        expect(res.status).toBe(400)
    })
})

//login / signup test

describe("Auth flow (/api/auth)", () => {
 const credentials: string[] = [];

 function uniqueEmail () {
    const email = `auth-${crypto.randomUUID()}@test.com`;
    return email
 }

 afterEach(async () => {
    if(credentials.length > 0) {
        await pool.query(`DELETE FROM users WHERE email = ANY($1::text[])`,
            [credentials]
        )
    }
    credentials.length = 0;
 });

 it("registers a new user (201), sets HttOnly vault_token cookie, and block duplicate email (409)", async () => {
    const email = uniqueEmail();

    const first = await request(app)
    .post("/api/auth/register")
    .send({email, password: "Password123"});

    expect(first.status).toBe(201)
    expect(first.body.email).toBe(email);

    const setCookie = first.headers["set-cookie"]?.[0] ?? "";
    expect(setCookie).toContain(`${COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");

    const duplicate = await request(app)
    .post("/api/auth/register")
    .send({email: uniqueEmail(), password: "short"});

    expect(duplicate.status).toBe(400)
 });

 it("rejects wrong password on login with 401 and sets no cookie", async () => {
    const email = uniqueEmail();
    await request(app)
    .post("/api/auth/register")
    .send({email, password: "Wrongpassword"});

    const badLogin = await request(app)
    .post("/api/auth/login")
    .send({email, password: "password123"});

    expect(badLogin.status).toBe(401);
    expect(badLogin.headers["set-cookie"]).toBeUndefined();
 });

 it("persists session across login -> /api/auth/me -> logout using request.agent(app)", async () => {
    const email = uniqueEmail();
    const agent = request.agent(app);

    await agent
    .post("/api/auth/register")
    .send({email, password: "password123!"})
    .expect(201)

    //agent auto sends the stored vault_token cookie to /me
    const meRes = await agent.get("/api/auth/me")
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe(email);

    await agent.post("/api/auth/logout").expect(200);

    const afterLogout = await agent.get("/api/auth/me")
    expect(afterLogout.status).toBe(401)

 })
})




describe("Upload lifecycle (/api/files/presign-upload -> /:id/confirm)", () => {
  let mikeId: string;
    beforeEach(async () => {
        mikeId = crypto.randomUUID()
        await pool.query(
            `INSERT INTO users (id, email, password_hash)
            VALUES ($1, $2, $3)
            `,
            [mikeId, `mike-upload-${mikeId}@test.com`, "hashed-password"]
        )
    });




    it("creates a PENDING on presign-upload, hides it from GET /api/files, and rejects unsupported MIME types", async () => {

        const cookie = authCookie(mikeId, `mike-upload-${mikeId}@test.com`);

        const badRes = await request(app)
        .post("/api/files/presign-upload")
        .set("Cookie", cookie)
        .send({filename: "virus.exe", mimeType: "application/x-msdownload", sizeBytes: 2048});

        expect(badRes.status).toBe(400);

        const okRes = await request(app)
        .post("/api/files/presign-upload")
        .set("Cookie", cookie)
        .send({ filename: "photo.png", mimeType: "image/png", sizeBytes: 2048})

        expect(okRes.status).toBe(201);
        expect(okRes.body.uploadurl).toContain("http");
        expect(okRes.body.file.original_name).toBe("photo.png");

        const listRes = await request(app)
        .get("/api/files")
        .set("Cookie", cookie);

        expect(listRes.status).toBe(200);
        expect(listRes.body.files).toHaveLength(0);
    });
     
    it("Schedules a 1-hour  delayed BullMQ cleanup job on presig-upload", async () => {
        const cookie = authCookie(mikeId,`mike-upload-${mikeId}@test.com`)
        const res = await request(app)
        .post("/api/files/presign-upload")
        .set("Cookie", cookie)
        .send({filename: "orphan.pdf", mimeType: "application/pdf", sizeBytes: 4096});

        expect(res.status).toBe(201);

        const delayedJob = await fileQueue.getJob(`cleanup-${res.body.file.id}`);
        expect(delayedJob?.data.s3Key).toBe(res.body.file.s3_key);
        expect(delayedJob?.opts.delay).toBe(60 * 60 * 1000);
        
        await delayedJob?.remove()
    })

    it("confirms a valid PNG upload (PENDING -> READY) when S3 size and magic bytes match", async () => {
        const cookie =  authCookie(mikeId, `mike-upload-${mikeId}@test.com`);

        const presign = await request(app)
        .post("/api/files/presign-upload")
        .set("Cookie", cookie)
        .send({ filename: "avatar.png", mimeType: "image/png", sizeBytes: 512})
        .expect(201);

        const {id, s3_key} = presign.body.file;

        const sendSpy = vi
        .spyOn(s3Client, "send")
        .mockResolvedValueOnce({Contents:[{Key: s3_key, Size:512}]} as never)
        .mockResolvedValueOnce({
            Body: {
                transformToByteArray: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
            },
        } as never);

        const confirnRes = await request(app)
        .post(`/api/files/${id}/confirm`)
        .set("Cookie", cookie)

        expect(confirnRes.status).toBe(200);
        expect(confirnRes.body.file.status).toBe("READY");
        expect(sendSpy).toHaveBeenCalledTimes(2);

        const listRes = await request(app)
        .get("/api/files")
        .set("Cookie", cookie)

        expect(listRes.body.files).toHaveLength(1);
        expect(listRes.body.files[0].id).toBe(id);
    });

    it("rejects spoofed magic bytes with 400, deletes s3 object, and removes  DB row", async () => {
        const cookie = authCookie(mikeId, `mike-upload-${mikeId}@test.com`);

        const presign = await request(app)
        .post("/api/files/presign-upload")
        .set("Cookie", cookie)
        .send({filename: "fake.png", mimeType: "image/png", sizeBytes: 512})
        .expect(201)

        const { id, s3_key} = presign.body.file;

        const sendSpy = vi
        .spyOn(s3Client, "send")
        .mockResolvedValueOnce({
            Contents: [{Key: s3_key, Size: 512}],
        } as never)
        .mockResolvedValueOnce({
            Body: {
                transformToByteArray: async () => new Uint8Array([0x4d, 0x5a, 0x90, 0x00])
            },
        } as never)
        .mockResolvedValueOnce({} as never)

       const confirmRes = await request(app)
      .post(`/api/files/${id}/confirm`)
      .set("Cookie", cookie);

        expect(confirmRes.status).toBe(400);
        expect(sendSpy).toHaveBeenCalledTimes(3);

        const dbCheck = await pool.query(`SELECT id FROM uploaded_files WHERE id = $1`, [id]);
         expect(dbCheck.rowCount).toBe(0);
    })


it("caches GET /api/files in Redis (0 Postgres queries on hit) and invalidates via UNLINK on delete", async () => {
  const cookie = authCookie(mikeId, `mike-cache-${mikeId}@test.com`);

  const inserted = await pool.query(
    `INSERT INTO uploaded_files (owner_id, s3_key, original_name, mime_type, size_bytes, status)
     VALUES ($1, $2, 'cached.pdf', 'application/pdf', 1024, 'READY')
     RETURNING id`,
    [mikeId, `uploads/${mikeId}/cached-${Date.now()}.pdf`]
  );
  const fileId = inserted.rows[0].id;

  // 1st GET -> Cache miss (queries Postgres and populates Redis)
  const firstGet = await request(app).get("/api/files").set("Cookie", cookie).expect(200);
  expect(firstGet.body.files.some((f: { id: string }) => f.id === fileId)).toBe(true);

  // 2nd GET -> Cache hit (0 Postgres queries!)
  const querySpy = vi.spyOn(pool, "query");
  const secondGet = await request(app).get("/api/files").set("Cookie", cookie).expect(200);
  expect(secondGet.body.files.some((f: { id: string }) => f.id === fileId)).toBe(true);
  expect(querySpy).not.toHaveBeenCalled();
  querySpy.mockRestore();

  // DELETE -> Invalidates Redis cache via UNLINK
  vi.spyOn(s3Client, "send").mockResolvedValueOnce({} as never);
  await request(app).delete(`/api/files/${fileId}`).set("Cookie", cookie).expect(200);

  const cachedAfterDelete = await redis.get(`cache:user:${mikeId}:files`);
  expect(cachedAfterDelete).toBeNull();
});


})
