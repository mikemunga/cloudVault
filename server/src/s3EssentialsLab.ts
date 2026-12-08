//PutObjectCommand..uploads an entire object to S3 in a single atomic HTTP PUT req..ideal fro small files, JSON payloads or buffers whose exact byte size is already known upfront
//WHAT HAPPENS ON THE WIRE (HTTP PUT)...when you call await s3Client.send(new PutObjectComman({....})) the awsvvvvvvvvvv SDK v3 does 4 things
//1: Calculates exact byte length (Content-length) $ SHA-256 hash of the body
//2: SIgns the HTTP req using AWS Signature Vesrion 4 (SigV4) with your SUPABASE_S#_ACCES_KEY_ID AND SUPABASE_S3_SECRET_ACCES_KEY
//3: sends one PUT req to https://<your-endpoint>/<Bucket>/<Key>
//4: Atomicity gurantee: S3 either writes 100% of the object cleanly and returns 200 OK + ETag, or rejects the req compeltely - S3 will never leave a half-written corrupted file behind

//2: EVERY IMPORTANT STEP INPUT PROPERTY INSIDE new PutObjectCommand({..})
//1:Bucket...Required(yes)..WHAT it constrold (the target bucket name..process.env.SUPABASE_S3_BUCKET);
//2: KEY....REQUIRED(YES)..CONTROLS(the full unique path+filename inside the bucket (ie, "lab/receipt-101.json")) S3 has no real foldesr / simply simulate folder structurs NB WARNING: uploading to an existing key silently overwrites the old Obj
//3: BODY...(REQUIRED)..the actual bytes to store (Buffer, Uint8Array, string, or a Readable stream whose exact byte length is known)
//4: ContentDusposition..(OPTIONAL).controls whether browsers open the file in-tab("inline") or force a Save-As download("attachment"; filename="invoice.pdf");
//5: Metadata..(OPTIONAL)...CONTROLS..Custom key-value tags stored alongside the object in S3 (i.e, {uploadedBy: "User_1". "orderId:" "55"}) values must always be strings

{/**
   
3. PutObjectCommand vs. Upload (@aws-sdk/lib-storage) — When to Use Which?

1:small Buffer or string in (RAM<5MB)..useObjectCommand(best choice (1fast HTTP call, zero multipart overhead))...use Upload(@ws-sdk/lib-storage(works but unnecessary overhead));

2:Live unknown-length stream(Busboy PassTrogh)..putObjetCommand(fails(PUT requires Content-length upfront))...Upload(@aws-sdk/lib-storage)..Required(chunks into 5MB parts auto);

3:Large files(50 MB-5GB+)...PutObjectCommand(SLow & fragile(1droped packet restarts entire upload))...Uploag(Rquired(parllel parts+automatiic part retries))
4: Generating a Presigned Upload URL(getSignedUrl)...Required(new PutObjectCommand({Bucket, key}))...Upload(Not supported for presigning)
 
    
    */}


import {  PutObjectCommand } from "@aws-sdk/client-s3";
import {s3Client} from "./s3Client.js";
const bucket = process.env.SUPABASE_S3_BUCKET!;

export async function testPutObject() {
    const key = `lab/note-${Date.now()}.json`;

    const data = JSON.stringify({
        author: "Mike",
        lesson: "1 - PutObjectCommand",
        createdAt: new Date().toISOString(),
    },
    null,
    2
    );
// on  Node.js backend putObjectCommand...node works with raw Buffer / Uint8Array objects for network I/O , so converting the JON string via Buffer.from() gives s3client the exact binary bytes and byteLength to cmpute the Content-Length and the SigV4-256 signature
    const command = new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: Buffer.from(data, "utf-8"),
        Metadata: {
            lesson: "put - object"
        },
    });

    const response = await s3Client.send(command);

    console.log("Status Code:", response.$metadata.httpStatusCode);
    console.log("Saved Key:", key);
    console.log("Etag (MD5 fingerprint)", response.ETag);

    
}

// testPutObject();


//Etag (Entity Tag) is an S3's content fingerprint (a quoted MD5 hash string like"d41d8cd98f00b204e9800998ecf8427e") proving the exact bytes arrived intact, while $metadata is AWS SDK v3's diagnsostic envelope holding HTTP response details (httpStatusCode, requestId, and retry attempts) from the S# server
{/**
    const s3res = response.$metadata
    s3res.attempts..res..s3res.httpStatusCode..s3re.requestId.etc
    */}
//1 Etag (Entity Tag - Content Fingerprint $ cache validator)..for a single-shot PutObjectCommand, S3 the MD5 hash of the exact bytes and wraps it in double quotes ie("9b2cf535f27731c974343645a3985328).
//NB for multiple upload via upload, the Etag has a dash and part count at the end like "9b2cf535f27731c974343645a3985328-4" because it hashes each 5 MB part rather than the whole file..the 4 means 4 files
//why Endineers cares about Etag
//1: intergrity verification: if two files have the exact same Etag, they contain the exact same bytes bytes-for-bit
//Browser & CDN caching (If-None-Match): When a browser downloads an image from S3 it remembers the Etag. next time the browser asks S3 :Has "9b2cf5.." changed?" if not , S3 replies 304 Not modified (0 bytes downloaded!) savend bandwidth and money
//Optimistic concurrency control (IfMatch): prevents two users from accidentally ovewriting eacah other's edits to the same S3 object at the same time.



//#2HeadObjectComand (Metadata inspection Zero Bytes Downloaded)...
//THEORY...HOW HeadObjectCommand Works on the wire
//1: what it sends : an HTTP HEAD req (HEAD/ <Bucket>/<Key>) instead of GET
//2: what S3 returns: Only HTTP response headers (ContentLength, ContentType, Etg, LastModified, and your custom metadata tags)-zero bytes of the file body are transmitted over the netwoek
//IMPORTANCE IN PRODUCTION
//1:Verify existance & exact byte size after a direct-browser-to-S3 upload (so a user cannot lie about uploading a 3MB avatar when they actually uploaded 400MB)
//2: Instant check before generating a Presigned URL so yu dont hand a user a download link to a missing key (404 NOT FOUND)
//cutom metadata lookup (response.metadata): Notice how S3 automatically lowercases custom metadata keys when returning them (i.e {lesson: "put-object"}) comes back in reponse.Metadata

import { HeadObjectCommand } from "@aws-sdk/client-s3";
const bucket1 = process.env.SUPABASE_S3_BUCKET

async function testHeadObject(key: string) {
    try{
        const command = new HeadObjectCommand({
            Bucket: bucket1,
            Key: key
        });

        const meta = await s3Client.send(command);
        console.log("StatusCode:",meta.$metadata.httpStatusCode);
        console.log("Exact size (Bytes)", meta.ContentLength);
        console.log("Content-Type", meta.ContentType);
        console.log("Etag", meta.ETag);
        console.log("Last Modified", meta.LastModified);
        console.log("Custom Metadata", meta.Metadata)
    } catch (err: any) {
        if(err.$metadata?.httpStatusCode === 404) {
            console.log("404: Object does not exist in S3!");
            return
        }
        throw err
    }
}


//# 3 GetObjectCommand (Read & Stream File Bytes From S3)
//THEORY: How the comammend Works Under The Hood
//1: What it sends : An HTTP GET request (GET /<Bucket>/<key>) signed with SigV4
//What is response.Body: A Node.js Readable stream (SdkStream<Readable>)-NOT or buffer yet!...HOW TO CONSUME response.body (2 ways);
//1: Streaming to an Express res or file (Zero Ram): await pipeline(response.body as Readables, res) - best for large files, PDFs, images and videos
//2: Reading small text/JSON into memory: AWS SDK v3 attaches helper methods right on response.body;
//a: await response.body?.transformTostring("utf-8")-> rturns a string
//b: await response.body?.transformToByteArray()->returns a UintArray

import { GetObjectCommand } from "@aws-sdk/client-s3";

async function testGetObject(key: string) {
    try {
        const command = new GetObjectCommand({
            Bucket: bucket,
            Key: key
        });
//NB all saved file data in S3/Supabase Storage is stored purely as raw bytes binary bytes and whenever you download it back via GetObjectCommend, S3 delivers those rwa bytes...S3 is an object store, not a JSON db
        const response = await s3Client.send(command);
        console.log("Status Code", response.$metadata.httpStatusCode);
        console.log("Exact size (Bytes", response.ContentLength);
        console.log("Etag:", response.ETag);
        console.log("Custom Metadata:", response.Metadata);

        const bodyText = await response.Body?.transformToString("utf-8");
        console.log("Download JSON BODY:\n", bodyText)
    } catch (err: any) {
        if(err.name === "NoSuchKey" || err.$metadata?.httpStatusCode === 400) {
            console.log("404: Object does not exist in S3");
            return
        }
    throw err;
    }
}


//testGetObject("lab/note-1796129371192.json").catch(console.error);


//#4: CopyObjectCommand..how to copy your JSON object inside S3 without downloading a single byte to your server;...this tells S3 to duplicate an existing object directly inside S3's own servers under new Key - using zero bandwidth or RAM on your Node.js server - which is how cloud engineers rename, move , or promote files in S3
//Why S3 Has No RenameObject or MoveObject Command
//1: In S3, an Object's Key (ie, "temp/123-passport.pdf") is immutable - you can never edit a Key in place
//therefore, to rename or move a file in S3 (such as promoting a file from "quarantine/upload.pdf" to "verified/invoice-01.pdf") after virus/magic-byte checks pass, or archiving old files you can run 2 step pattern:
//1: CopyObjectCommand: Copies the objcet to the new Key inside S3
//2: DeleteObjectCommand: Deletes the old Key

//2: WHAT HAPPENS ON THE WIRE (HTTP PUT With x-amz-copy-source)  when you call await s3Client.send(ne CopObjectCommand({...}));
//1: Your Node server sends only a tiny ~300-byte HTTP put req containing headers (no file body!)
//2: that HTTP req includes the special header x-mz-copy-source:<Bucket>/<SourceKey>
//3: Supabase/AWS S3 reads that header , copies the file bytes internally across S3's own storage nodes, and responds with 200 OK and CopyObjectResult {Etag, LastModified}
//4: Result Copying a 5GB video uses 0 bytes of your Noe server"s RAM or internet upload/downlaod bandwidth

//EVERY IMPORTANT INPUT PROPERTY INSIDE new CopyObjectCommand
{/**
    1:Bucket..Reqired->yes..CONTROLS..the destinatin bucket name;

    2:KEy...REQUIRED-> yes..CONTROLs..the new destination key path(i.e, "lab/copied-note.json") NB overwrites silently if Key alredy exists

    3:CopySource..REQUIRED->yes..CONTROLS..Must include BOTH source bucket and source key:`${bucket}/${sourceKEy}..NB 1: Passing only sourceKey fails..2: Always wrap in encodeURI(...) because spaces or special characters in filenames (like "my file.pdf") break SigV4 singning if unencoded

    4:MetadataDirective..REQUIRED->(Optional)..CONTROLS..Default to "copy"- meaning S3 automatically copies the source objects's Contentype and custom Metadata. Set to "REPLACE" only if you want to assign brand-new ContentType or Metadata during copy
    */}

    import { CopyObjectCommand } from "@aws-sdk/client-s3";

    async function testCopyObject(sourceKEy: string, destinationKey: string) {
        const command = new CopyObjectCommand({
            Bucket: bucket,
            CopySource: encodeURI(`${bucket}/${sourceKEy}`),
            Key: destinationKey
        });
        const response = await s3Client.send(command);

        console.log(response.$metadata.httpStatusCode);
        console.log(`Copied: ${sourceKEy} --> ${destinationKey}`)
        console.log("Copied Object Etag", response.CopyObjectResult?.ETag)
    }

   // testCopyObject("lab/note-1796129371192.json","lab/copied-note.json").catch(console.error)

   //# 5: ListObjectsV2Command (Folder/Prefix Listing & Pagination)
   //THEORY
   //why V2? AWS deprecated the originl ListObjectsCommand (V1) years ago beacause it was slow on buckets with millions of objects. Always use ListObjectsV2Command
   //How S3 simulates "folders" (Prefix & Delimiter)..
   //1: Remember: S3 is a flat key-value store-folders do not exist
   //2:When you pas "Prefix: "lab/". S3 scans its sorted key index ane returns every object whose Key starts with "lab/"
   //PAGINATION: (MaxKeys, IsTruncated, NextContinuationToken)
   //S3 returns a maximum of 1,000 objects per API call (or fewer if you set MAxKeys: 20)
   //if more objects remain , "response.IsTruncated is true" and S3 gives you "response.NextContinuationToken - Which you pass as ContinuationToken in the next ListObjectV2Command" call to fetch Page 2!
   //IMPORTANT SAFETY DETAIL (response.Contents ?? []);..if a prefix matches ) files, S3 omits the Contents property completely (undefined) instead of returning []- so always write (response.Contents ?? []) so your code never crashes on an empty folder

   import { ListObjectsV2Command } from "@aws-sdk/client-s3";
   async function testListObjects(prefix: string) {
    const command = new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,// filter only keys starting with "lab/"
        MaxKeys: 20 //max items per page
    });

    const response = await s3Client.send(command);
    console.log("Status Code:", response.$metadata.httpStatusCode);
    console.log("Objects found:", response.KeyCount);
    console.log("Has more pages (Istruncated)", response.IsTruncated);

    const items = (response.Contents ?? []).map((obj) => ({
        key: obj.Key,
        sizeBytes: obj.Size,
        lastmodified: obj.LastModified,
        etag: obj.ETag
    }));

    console.log(items)
   }
//testListObjects("lab").catch(console.error)

//Commands #6 and #7: DeleteObjectCommand & DeleteObjectsCommand
//THEORY HOW DELETION WORKS IN S3
//1: DeleteObjectCommand (Single File - HTTP DELETE)..sends DELETE/<Bucket>/<Key>
//1: Idempotent by design (204 No Content) : S3 returns 204 No Content whether the key existed or was already deleted - it will not throw a 404 if you delete the same key twice
//2: DeleteObjectsCommand (Batch Delete up to 1,000 files - HTTP POST /? delete)
//1: instead of making 50 slow network round-trips to delete 50 files, DeleteObjectsCommand deletes up to  1,000 keys in a single atomic HTTP call
//2:Queit: true Vs Queit: false:
//a: Queit: false (default): S3 lists every single deleted key in response.Deletd plus any failures in response.Errors
//B: Queit: true: S3 keeps the response tiny and only returns response.Errors if any key failed to delete
//NB.. PARTIAL FAILURE GOTCHA: Even if 1 out of 50 keys fails (ie, permission denied), the HTTP call still returns 200 Ok so in production youb alwasy check if(response.Errors?.length)!

import { DeleteObjectCommand, DeleteObjectsCommand } from "@aws-sdk/client-s3";

async function testDeleteCommands () {
    const singleKeyToDelete = "lab/copied-note.json";
    const singleRes = await s3Client.send(
        new DeleteObjectCommand({
            Bucket: bucket,
            Key: singleKeyToDelete,
        })
    );

    console.log("6. DeletedObjectCommand Status", singleRes.$metadata.httpStatusCode, "| Deleted:", singleKeyToDelete);

    const listRes = await s3Client.send (
        new ListObjectsV2Command({Bucket: bucket, Prefix: "lab/"})
    );

    const remainingKeys = (listRes.Contents ?? [])
    .map((obj) => obj.Key)
    .filter((k): k is string => Boolean(k));

    if(remainingKeys.length === 0) {
        console.log("No remaining lab/ objects to batch delete");
        return
    }

    const batchRes = await s3Client.send(
        new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: {
                Objects: remainingKeys.map((Key) => ({Key})),
                Quiet: false
            }
        })
    );

    console.log("7 DeleteObjectsCommand Status:", batchRes.$metadata.httpStatusCode);
    console.log('Batch Deleted:', batchRes.Deleted);
    console.log("Batch Errors", batchRes.Errors ?? [])

}

//testDeleteCommands().catch(console.error)

//THEORY: HOW getSignedUrl WORKS UNDER THE HOOD (BEFORE WE RUN IT)
//1: Zero Network Call (< 1 millisecond)
//a: Calling await getSignedUrl(s3Client, command, {expiresIn: 60}) does not make an HTTP request to Supabase/AWS
//b: Instead, your node server uses SUPABASE_S3_SECRET_ACCESS_KEY locally to compute an HMAC-SHA256 cyryptographic signature and appends it to the URL query string (?x-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=...)
//C: Because the signature mathematically locks the bucket, Key, HTTP method (GET or PUT), and expiration timestamp, anyone who changes even 1 character of the URL invalidates the signature (403 SignatureDoesNoMatch).

//2: THE TWO PRODUCTION SUPERPOWERS OF getSignedUrl:
//A: Private Temporay Download (GetObjectCommand + getSignedUrl)..
//I: Your bucket stays 100% private. When an authenticated user requests a file , your server checks postgerSql permissions and generates a 60-second URL - the user's browser downloads directly from S3/CDN at full speed without touvhing your node server's RAM or bandwidth
//II: You can even pass ResponseContentDispostion: "attachment"; filename="receipt.json" inside GetObjectCommand so clicking the link forces a clean Save-As download with the user's original filename

//B: Direct Browser- to-S3 Upload (PutObjcetCommand + getSignedUrl):
//Instead of streamin a 500MB file through your express server, your API generates a 60-second signed PUT URL for a unique Key (uploads/uuid.pdf) and the browser uploads straght to S3 via fetch(uploadurl), {method: "PUT", body: file}

import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
async function testPresignedUrls () {
    const key =`lab/presigned-${Date.now()}.json`;

    const putCommand = new PutObjectCommand ({
        Bucket: bucket,
        Key: key,
        ContentType: "application/json"
    });

    const signedUploadUrl = await getSignedUrl(s3Client, putCommand, {expiresIn: 60});
    console.log("1. Signed Upload URL (valid 60s):\n"), signedUploadUrl;

    const uploadRes = await fetch(signedUploadUrl, {
        method: "PUT",
        headers: {"Content-Type" : "application/json"},
        body: JSON.stringify({uploadedVia: "Presigned PUT URL", author: "Mike"})
    });

    console.log("2. Direcy PUT HTTP Status:", uploadRes.status);

    const getCommand = new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        //optional forces browser to download as "mike-receipt.json" instead of raw key-name
        ResponseContentDisposition: 'attachment; filename="mike-receipt.,json"'
    });

    const signedDownloadUrl = await getSignedUrl(s3Client, getCommand, {expiresIn: 60})

    //simulate an authorized user downloading directly from S3 with plain fetch
    const downloadRes = await fetch(signedDownloadUrl);
    console.log("5. Downloaded Body:", await downloadRes.text());

    await s3Client.send(new DeleteObjectCommand({Bucket: bucket, Key: key}));

}

//you must sign the the url with s3client because s3client suplies your credentials/endpoint to compute the signature, while command supplies the exact HTTP methods (PUT, GET, KEY, BUCKET AND HEADER RULES)...1: S3Client-> who is signing & where it goes..supabase_s3_access_key (to calculate the HMAC-SHA256 signature), region, and endpoint URL
//2: command..what exact action is allowed
//NB Never pass a signed URL to s3Client.send(...) because the signed URL is already a complete , ready - to -use HTTPS link that any browser, mobile app or fetch() call can use directly without needing s3Client or any secret keys
{/**
    Think of the two paths side by side:
• Server-side direct action (s3Client.send(command)): Your Node backend executes the action itself (used when your backend is uploading via Upload, copying with CopyObjectCommand, or deleting with DeleteObjectCommand).
• Delegating to the client (await getSignedUrl(s3Client, command, { expiresIn: 60 })): Your Node backend does not run command—instead, it turns command into a temporary HTTPS URL string and hands that string to your React frontend, which uses plain fetch(signedUrl) or <img src={signedUrl} /> directly against S3!


the user seend the req we capture it get the method call sdk compute the method combine ths S3Client asign the url then forwrd it to front end for S3 call...so our server remains with no heavy work as the CDN and S3 will handle the download and the users device
    */}

//testPresignedUrls().catch(console.error)


