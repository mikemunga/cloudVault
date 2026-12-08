import  Busboy  from "busboy";
import path from "node:path";
import fs from "node:fs/promises";
import fss from "node:fs";
import { Transform } from "node:stream";
import {pipeline} from "node:stream/promises";
import express, { response } from "express";
import { createMagicByteValidator } from "./server.js";

export const multipartRouter = express.Router();

//byeLimiter using transform
function createByteLimiter (maxyBytes:number) {
    let totaBytes =  0;
    return new Transform({
        transform(chunk, _, callback) {
            totaBytes += chunk.length;  

            if(totaBytes > maxyBytes) {
                //pass the error to the callback so it can be catched in the catch
                return callback(new Error(`FIle_TOO_LARGE: File exceeds ${maxyBytes} bytes limit`));
            }
            callback(null, chunk)
        }
    })
}



multipartRouter.post("/form", async (request, response) => {
    
    const MAX_SIZE =  5 * 1024 * 1024; //5MB limit per file;
    const fields: Record<string, string> = {};
    const savedFiles: string[] = [];
    const fileTasks: Promise<void>[] = [];

    try {
        //busboy is a specialized Transform-style stream sorter ..its a writable stream you pipe req into it via pipeline (re, busboy) and instead of ouputing  single stream out like a normal Transform it splits the incomming req stream into multiple outputs via (EVENTS)
        const busboy = Busboy({
            //WebKitFormBoundary..is a uniue random divider string that browsers generate to separate each text field inside a multipart/form-data HTTP re body
            //ie packing {title: "beach talk"}, a pdf file and a JPEG photo into one continous stream of bytes over http connection..without a divider line between them the server wouldnt know where text endend and where the PDF binary started
            //when yu call fetch(..{body: formData}) the browser generates a random string that wont appear inside yur files ie (WebKitFormBoundary7MA4YWxkTrZu0gW in safari)
            //announces this exact string in the HTTP req Content-Type header
           //Content-Type: multipart/form-data; boundary=----WebKitFormBoundary7MA4YWxkTrZu0gW places --+ that bondary sits between every single item in the body and adds -- at the very end of the  mark EOF this i why we pass headers into Busboy so it knows the exact pattern to scan for as chunks stream in and that is why yu never get  "Content-Type" : "multipart/form-Data" manually in react fetch() headers if yu did you would overwrite the browsers boundary webkitFormBoundary parameter and busboy would throw  "MultiPart: Boundary not found"

            headers: request.headers,
            limits: {
                files: 3,
                fields: 10,
                //size of file but already handled
               // fileSize: MAX_SIZE
            }
        });
      //field event fires for every non-file text input
      //file event fires for every file input(any binary-file, pdf,jpg,png,mp4,zp)
        busboy.on("field", (fieldName, value) => {
            //get the fields and values so incase you want to save it to db as we can not use express.json here on the stream
            fields[fieldName] = value
        })
    //Limit/lifecycle events ("filesLimit","fieldsLimit, "finish", "error") fires when a request exceeds ur limits or Busboy finishes unpacking the entire body("finish" which (pipeline, busboy) handles auto)
        busboy.on("file", (fieldName, fileStream, info) => {
            //info is the metadata of the file uploaded
            //info.encoding the transfer encoding used in the multipart section(usually "7bit" or "binary")
            //info.mimeType: the MIME type string the browser claimed the file(i.e "application/pdf" or "image/jpeg") because user can spoof info.mimeType just by renaming virus.exe to virus.pdf
            //fileStream comes from busboy
            const safeName = `${Date.now()} - ${path.basename(info.filename!) || "upload.bin"}`;

            const savePath = path.join(process.cwd(), "uploads", safeName);

               // file upluad logic
            const uploadTask = (async () => {
                await fs.mkdir(path.dirname(savePath), {recursive: true});

                const writeStream = fss.createWriteStream(savePath);

                try {
                    //pipeline attaches ("data" / "readable") listners to readstream to pull chunks out and calls writestream.write(chunk) to push thme into writesream while managing backpressure
                    await pipeline(
                        fileStream,
                        createMagicByteValidator(),
                        createByteLimiter(MAX_SIZE),
                        writeStream    
                    )

                    savedFiles.push(safeName)
                } catch (err) {
                    await fs.unlink(savePath).catch(() => {});
                    throw err;
                }
            })();
            fileTasks.push(uploadTask)
        });


        await pipeline(request, busboy);
        //push the functions in the tasks array to promise
        await Promise.all(fileTasks);

        response.status(201).json({
            message: "Multipart for uploaded via streams!.",
            fields,
            savedFiles,
        });
    } catch (err: any) {

        await Promise.all(
            savedFiles.map((file) => fs.unlink(path.join(process.cwd(),"uploads", file)).catch(()=>{}))
        )
        if(err.code === "ERR_STREAM_PREMATURE_CLOSE") {
            console.log("Client cancelled multipart upload early.");
        } else if (
            err.message?.startsWith("INVALID_FILE_TYPE") || err.message?.startsWith("FILE_TOO_LARGE")
        ) {
            //this checks if express already sent the HTTP status code headers (201 created, 400,etc) preventing nodejs from crashimg with Error [ERR_HTTP_HEADERS_SENT]

            //Every HTTP Responses goes out in two strict stages
            //1 stage 1..status line & headers (HTTP/1.1 201 Created, Content-Type: application/json, etc) response.headersSent flips from false to true the exact millisecond these leave the server
            //stage 2 rsponse Body: ({"message" : ".."})
            //Once stage 1 leaves the server HTTP rules forbid sending a second status  code or new headers on teh same req;

            //imagine an error happens after you already started sending a response a res ie in a get stream where yu already sent 200 ok and streamed 5 chunks and then the database disconnects on chunk 6
            //response.headersSent in snow true if your catch block blindly ran res.status(500).json({...}) express would try to set a second status code(500) after 200 OK already went out-throwing uncaught error crash that kills your entire node serer
            //we check this in streams routes because we handle may stages transforms etc so one may crush and send the res so without checking we would crash the server
            if(!response.headersSent) {
                response.status(400).json({ error: err.message})
            }
        } else {
            console.log("Multipart upload failed:", err.message);

            if(!response.headersSent) {
                response.status(500).json({err:"Multipart uplod failed"})
            }
        }
    }
})


//POSTGRE TRANSACTIONS (RACE CONDITIONS)
// what is a transaction(BEGIN -> COMMIT/ROLLBACK)..a transaction bundles multiple SQL statements into one single all-or-nothing atomic unit
//1 every step succeeds then save permanently (COMMIT), OR 
//2 If ANY step fails Every step undoes cleanly (ROLLBACK) as if nothing ever happened
//we start with begin  in any trasaction then call commit or roll back on insertion error
{/** 

const client = await pool.connect();
try {
  await client.query('BEGIN');

  await client.query('UPDATE wallets SET balance = balance - $1 WHERE id = $2', [500, 1]);
  await client.query('UPDATE wallets SET balance = balance + $1 WHERE id = $2', [500, 2]);

  await client.query('COMMIT'); // Reached ONLY if both queries above succeeded!
} catch (error) {
  await client.query('ROLLBACK'); // Triggered ONLY if any query or check threw an error!
  throw error;
} finally {
  client.release();
}
  */}

  //ROW -LEVEL LOCKING (SELECT...FOR UPDATE)..why do we need also for update inside begin and commit..because if two requests try to spend Alice's 500.00 at the exact same millisecond , FOR UPDATE locks Alice's row so the second request waits in line until the first finishes
  //1 SELECT THE ROW FOR UPDATE
  {/**
    BEGIN;
    SELECT balance FROM wallets WHERE id = 1 FOR UPDATE;

    if another query tries to update this before commit...it will be paused till commit is called;

    NB sometimes in production you dont want Request 2 to wait in line for seconds-PostgreSql gives you two extra keywords you can add right after FOR UPDATE

    1 SELECT....FOR UPDATE NOWAIT
    instead of waiting if a row is locked postgresql fails immediately with an error so you can tell the user: "this item/seat is currently being chekded by someone else";

    2  SELECT...FOR UPDATE SKIP LOCKED
    used for background job queues (i.e 10 workers processing pending M-Pesa payouts or emails) : if Worker 1 locked ROw #1, Worker 2 skips ROw #1 and immediately grabs Row #2 with zero waiting
    //nowait and skip locked 
    //nb caller 2 must also  starts with begin and select...for update no wait or skip locked if you just run a plain select on a locked row pg would let caller 2 read old balance

    BEGIN;
SELECT balance FROM wallets WHERE id = $1 FOR UPDATE NOWAIT;

both callers run the same code the first and the last
if you want to wait don use skip locked or no wait use for update only
//if u want one click to win use no wait

to protect users from double click on payments button your react fontend generates a fresh crypto.randomUUID() once per checkout screen/attempt saves it in react state (usestate(() => crypto.randomUUID)) and sends it in the Idempotency-Key header with your fetch/axios request

function CheckoutButton({ amount }: { amount: number }) {
  // Generated ONCE when this checkout mounts (survives network retries!)
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handlePay() {
    if (isSubmitting) return; // Layer 1: UI button lock
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/transfer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey, // Layer 2: Backend UNIQUE key
        },
        body: JSON.stringify({ amount }),
      });

      if (res.ok) {
        // Only generate a NEW key after a successful purchase (for a future order!)
        setIdempotencyKey(crypto.randomUUID());
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <button onClick={handlePay} disabled={isSubmitting}>
      {isSubmitting ? 'Processing...' : `Pay KES ${amount}`}
    </button>
  );
}
regenerate the key on success

//POSTGRESQL WINDOW FUNCTIONS
ie
SELECT customer_id, sum(amount)
from purchases
group by customer_id;
here PostgreSQQL squashes all users boughts and sums them into one column so can nologer see ie laptop ..300 phone...200 etc

//this will throw an error "column purchase.amount" must apear in the GROUP BY CLAUSE) because once GROUP BY customer_id squashes the customers rows(8000, 850,9000) into 1 row
SELECT
  customer_id,
  amount,
  SUM(amount) 
FROM purchases group by customer_id

//solution use window function

sum(amount) over (partition by customer_id) window function does not squash) KEEPS all users rows separate (laptop, phone, etc)
SELECT
  customer_id,
  item,
  amount,
  SUM(amount) OVER (PARTITION BY customer_id
  order by amount asc
  )
  AS running_total
FROM purchases;
partiton by is optional

this will give us all columns and the sum on the end of each row

1:SUM(amount) OVER() as total "Give me the grand total of the entire table written on overy single selected row without the as it will create a sum column with the name sum";

2: SUM(amount) OVER(PARTITION BY customer_id) "give me each customer's own total written on every one of that customers rows"
3: SUM(amount) OVER(partition by customer_id order by purchased_at) give each customer's running balance adding row-by-row over time") reseting to 0 whenever a new customer starts


PostgreSql runs as a separate background server process on your machine and it opens a TCP network socket on port 5432 to listen for incoming sql queries from your Node.js app (or pgAdmin 4) and sends resuts rows back.

//THE database url
postgresql://postgres:YOUR_PASSWORD@localhost:5432/pern_mastery
//1 posgresql: the protocal (PostgreSql wire protocal over tcp)

//2: postgress : database username (dflt superuser: postgres) 
//3:pswd: your pg password
//4: 5432: host machine address(localhost= this computer)
//pern_mastery: the TCP port pg is listening on (5432)
// which is database  inside postgreSQL

WHY WE USE POOL INSTEAD F A SINGLE CLIENT CONNECTION
when express server receives 50 HTTP req at the same time
 opening a brand new TCP connection to port 5432 takes ~10-30 ms of handshake + authentication overhead and postgreSQL spawns a separate OS process for each connection so opening 1,000 connections at once will crash your server's RAM;

NEW Pool({max: 20}) (connection Pooling)
1: Node.js keeps a resuable tray of up to 20 pre-opened TCP connections to localhost:5432
2:when an expres route runs pool.query(..) or pool.connect() it borrows an already-open connection in 0.01ms, runs the SQL query and returns tahat connection right back to the pool for the next request

A SINGLE Client (new Client(..)) is one individual TCP connection pipe to pg localhost:5432 that yu manually open
(client.connect(..)), use and manually cloes (client.end()) where a Pool (new Pool(...)) is a manager holding a tray of up to 20 of those exact Clients ready for resuse

A SINGLE CLIENT
import { Client } from "pg";
async function runWithSingeClient() {
const client = new Client ({
connectionString: process.env.DATABASE_URL;

try {
//manually open the tcp
client.connect();
const res = await client.query('...)
} finally {
await client.end() 
}
})
}

PLACES THAT USES SINGLE CLIENT IN REAL LIFE;
1 Standalone CLI SCripts/SChema Migrations(scripts/migrate.ts)
a one-off script that runs once from terminal, applies create table...and exits immediately using new Client() + await client.end() lets node.js exit cleanely without hanging an open pool connection

2 CHECKED OUT TEMPORARILY FROM POOL FOR Transactions (const client = await pool.connect())
inside ur express api yu never write new Client()-instead yu call const client = await new pool.connect() to borrow one already open Client from the pool so your BEGIN, UPDATE, and COMMIT all travel down the exact TCP pipe, and then call client.releasae() NOT client.end()! to return that pipe back to the pool
    */}

//pg is a js runtime library that opens the TCP socket to postgreSql
import { Pool} from "pg"

// dotenv is a small node.js library that reads your secret key-value pairs from .env file on disk and loads them into node's global process.env object when yur app starts
//.env is plain text file saved in hdd and when node.js boots up dotenv reads it from hdd into RAM(process.env) so the app can access it
//process is a build in global node.js object representing yur currently running node.js program haolding things like process.cwd() for current folder, process.exit() to stop the server , process.pid for os process ID process.env for environment variables


if(!process.env.DATABASE_URL) {
    throw new Error("DATABASE _URL environment variable missing")
}

export const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 20,
    idleTimeoutMillis: 30_000,//close unsued extra connections after 30 seconds
    connectionTimeoutMillis: 5_000//throw error if postgre doesnt respond after 5seconds
})


//pool.query auto closes the connetion after use
pool.on("error", (error) => {
})

multipartRouter.post("/transfer", async(request, response) =>{
    const { fromId, toId, amount} = request.body;
    
    //ideompotency key is a unique tracking code (usually a UUID) generated by frontend for specific user action so that if the user double clicks "pay" or their mobile network retries the req your backend process the payment only once
    //my db stores this 'Ideompotency_key TEXT NOT NULL UNIQUE' to stop duplicate error code will be 23505, 
    //sending it in the headers is the standard so we should include it in cors
    //allowedHeaders: ["Content-Type", "Idempotemcy-Key"]
    const idempotencyKey = request.header("Idempotency-Key");
    
    if(!idempotencyKey) {
        return response.status(400).json({
            error: "Missing Idempotency-Key header"
        });
    }   

    if(!fromId || !toId || Number(amount) <=0 || fromId === toId) {
        return response.status(400).json({
            error: "Invalid transfer parameters"
        });
    }
//get borrow one connectioon from the pool connections to use for the  transaction
    const client = await pool.connect();

    try {
       await  client.query('BEGIN');

       await client.query(
        `INSERT INTO wallet_transactions (wallet_id, idempotency_key, amount)
        VALUES
        (
        $1, $2, $3 
        )
        `,
        [fromId, idempotencyKey, amount]
       );
       const [firstId, seconId] =Number(fromId) <Number(toId )? [fromId, toId] : [toId, fromId]
       const loCkedWallets = await client.query(
        `SELECT id, balance FROM wallets WHERE id  IN ($1, $2) ORDER BY id ASC FOR UPDATE NOWAIT`,
        [firstId, seconId]
       );

        const sender = loCkedWallets.rows.find((w) => w.id === Number(fromId))
        const receiver = loCkedWallets.rows.find((w) => w.id === Number(toId))
       

       if(!sender) {
        throw new Error("Sender wallet not found")
       }
       if(!receiver) {
        throw new Error("Receiver wallet not found")
       }

       if(Number(sender.balance) < Number(amount)) {
        throw new Error("Insufficient balance")
       }

      const creditResults = await client.query(
        'UPDATE wallets SET balance = balance + $1 WHERE id = $2',
        [amount, toId]
       );
      
       if(creditResults.rowCount === 0) {
        throw new Error("Receiver wallet not found")
       }
       await client.query(
        'UPDATE wallets SET balance = balance - $1 WHERE id =$2',
        [amount, fromId]
       )
       await client.query('COMMIT');

       return response.status(200).json({
        status: "sucess",
        message: `Transferred ${amount} from wallet ${fromId} to wallet ${toId}`
       });
    } catch (err: any) {
        await client.query('ROLLBACK');
        console.log(err)

        if(err.code === '55P03') {
            return response.status(409).json({
                err: "Wallet is busy processing another transaction"
            })
        }

        if(err.code === '23505') {
            return response.status(409).json({
                err: "Duplicate transaction"
            })
        }

        return response.status(400).json({
            err: err.message || "Transfer failed"
        })
    } finally {
        client.release()
    }
})


//FILESTREAM STRAIGHT TO CLOUD STORGE (cloudflare R@/AWS S3)
//local uploads/ folders break in production, on hosting platforms like render, railway, fly.io, aws, vercel servers are ephermeral every time yu deploy new code or the container restarts, the local uploads/foler s wiped clean and if yu run server instances instance A can't see files saved on instance B
//ESSENTIALS for cloud storage connectios
//1: CREATE A CLOUD BUCKET( a cloud folder)
//Cloudflaer R2(most popular for indie);
//2 AWS S3(the enterprise standard)
//from your bucket dashboard you get 4 environment variables .env
//R2_ENDPOINT=https://<your-account-id>.r2.cloudflarestorage.com
//R2_ACCESS_KEY_ID=your_access_key
//R2_SECRET_ACCESS_KEY=your_secret_key
//R2_BUCKET_NAME=my-app-uploads

// S3 STANDS FOR SIMPLE STORAGE SERVICE ORIGINALLY CREATED BY Amazon Web Services AWS for storing files, photos, pdfs, backups in the cloud and today its API has become the universal standard protocal that almost every cloud storage provider including supabase storage , cloudflare r2 and digitalOcean spaces speaks
//it is a Key- Value file storage in the Cloud
//1 instead of folders and rows like db, s3 organizes files into BUCKETS (top-level containers, like uploads) and OBJECTS (each file identified by a unique key path like "uploads/173284600-avatar.png");
//2 you dont run SQL queries on S3 you simply PUT (upload), GET(download), or DELETE files over HTTPS
//why s3-compatibility is a superpower
//1 Because AWS S3 become the industry standard, supabase storage built an S3-compatible endpoint on top of its storage engine that means by using @aws-sdk/client-S3 in your expres server your exact same typescript code works with supabase storage today and if you switch to cloudflare R@, AWS S3 or local MinIO later you only change the $ URL/key lines in .env without rewriting a single line of typescript

//WHY YOU STORE FILES IN S3 AND ONLY THE FILE URL/KEY IN POSTGRESQL
//1 S3 (uploads bucket): Built for cheap, massive binary files (images, 500 MB videos , PDFs) with built-n CDN delivery
//CDN (Content Delivery Network) is a global network of high-spead cache servers placed in cities around the world (including Nairobi/Mombasa..etc) that stores copies of your S3 files close to your users so photos, videos, and emails files load in milliseconds
//HOW S3 + CDN work together
//1 S3 = your permanent Origin Vault(Storage) holds the original master copy of your uploads in one central region
//CDN=your worldwide Fast-Delivery Cache (Speed + Streaming)
//when in msa or...u open a photo or stream a video stored in your Supabase S3 Bucket they dont hve to wait for every byte to travel all the way from a data center in Europe or the us on every req..the nearest CDN edge server cahes the file locally and servers a subsequent req including HTTP byte-range chunks for smooth video streaming while taking all that heavy download traffic off your express server
//2 postgreSQL (files table): Built for fast structured queries-so after S3 finishes storing the file you save a tiny row in PostgreSQL (id, user_id, s3_key, dile_size, created_at)

//PassThrough...is a simple two-sided "pipe adaptor (a Transform stream that does not alter data) that lets you write bytes into one end while another library reads those exact bytes out on the other end inreal time..like a transparent water horse coupler connecting two hoses that couldnt otherwise screw directly into each other"

1 //WHY busboy and AWS upload NEED Passthrough BETWEEN THEM
//1: busboy gives yu a readable stream (filestream) it pushes chunks out as they arrive over the network from the user's browser (filestream.pipe(destination))
//AWS SDK Upload asks for a Readable stream in its body option-it pulls chunks from body as faast as supabase  S3 accepts them (Body:readablestream)
//3: because both busboy and AWS Upload want to be on the reading side you cant plug them directly together
//4:PassTrough is a duplex stream 
//1: filestream.pipe(passThrough) writes incoming chunks into passtrough's Writable input side
//2: Body: passThrough lets AWS upload read those exact chunks out of passThroungh's Readable output side and beam them straight to S3

 import { PassThrough } from "node:stream";
 import crypto from "node:crypto";
 //@aws-sdk is the official (AWS SDK javascript V3) which is broken into small modulr packages so you only install the exact service you need instead of all 200+ AWS services at once
 //1: @aws-sdk/client-s3 talks to S3-compatible file storage(S3Client , PutObjectCommand, GetObjectCommand, DeleteObjectCommand);

 //2: @ws-sdk/lib-storage->adds the smart streaming upload helper on top of cient-s3 for chunked Passthrough uploads

 //3: @ws-sdk/s3-request-presigner->generates temporary expiring download/upload links(getSisgnedUrl) for private files
 //other @ws-sdk/client packages exist for AWS services like @ws-sdk/client-ses for sending emails or @aws-sdk/client-sqs for queues
 import { Upload } from "@aws-sdk/lib-storage";
 import { s3Client } from "./s3Client.js";


 multipartRouter.post("/cloud", (request, response) => {
//we need busboy in between the req to get the metadata etc and also filter the boundary etc
    const busboy = Busboy({
        headers: request.headers,
        limits: {
         fileSize: 50 * 1024 * 1024,
         fields: 10,
        }
    });



    const upLoadPromises: Promise<{
        key: string;
        originalName: string;
        mimeType: string;
    }>[] = [];

    let hasError = false;

//busboy is a writable it has no readable.on("data") whenever if finds a stream it hands it back to you
    busboy.on("file", (fieldName, filestream, info) => {
        //filestream fieldname info comes with busboy..the filestream gives you the writable stream
        //mimeType ...multipurpose Internet Mail Extensions type alos called a medis Type is a standardized type/subtype label such as (image/jpeg or application/pdfv) that tells browsers servers and s3 what kind of file format a stream of raw bytes represent..because raw file bytes on disk or in S3 are just ones and zeroes with no built-in format label, "ContentType: mimeType" stored on your S3 object tells a user's browser how to handle the file when they download or view it later
        {/**
            .jpg/jpeg ...mimeType->image/jpeg->renders the image directly in <img> tag or tab
            .png..mimeType->image.png-> renders a lossles image (with transparency)
            .pdf..mimeType->application/pdf->opens the built-in PDF viewer inside the browser
            .json..mimetype->application/json->parses or formats it as a structured JSON text
            .mp4..mimeType->video/mp4->streams in an HTML%<video>player
            .Unknown binary ->mimetype->application/octet-stream->forces a "Save File" download instead of opening in-tab
            //so i need this also in my db..ie mime_type TEXT NOT NULL..so your app can query, filter and render UI icons without making slow network calls to S3
            */}

            //if no filename handles the case where a user submits an HTML form with an empty file input (<input="file"> left blank) and calling filestream.resume() drains and discards that enpty stream so busboy doesn't freeze forever..becausse when browser submits a multtipart/form-dat formyhay ncludes <input type="file" name ="avatar"/> without user selecting any file, the browser still includes empty part in the HTTPbody:..
            //ie Content-Deposition: form-data; name="avatar"; filename="" Content-Type: application/octect-stream
            //busboy still fires the "file" event for that empty input, with info.filename equal to ""(or undefined) which evaluates to !filename === true..why filestream.resume() is a must not optionale..in nodejs every readble stream(filestream) starts in paused mode waiting for someone to read or pipe bytes...if you only wrote if(!filename) return forgetting filestream.resume() nobody ever reads from filestream, so filestreams"s internal buffer stays unconsumed
            //because busboy reads the HHTp request esquentially from top to bottom busboy stops persing until filestream is drained so busboy never reaches the final boundary and busboy.on("finish") or await pipeline(request,busboy) hangs forever..filestream.resume() puts filestream into floing mode with no consumer attached. immediately draining and throimg away any empty bytes unti "end" fires allowing busboy to advance cleanly to the next field and finish the req..return exits the busboy.on("file",...) callback immediately so we dont generate a UUID key, open a passtrhrough or upload a )-byte empty file to Supabase...in Node.js streams, there are two modes 
            //1: pause() the default starting state: Holds chunks in memory waiting for someone to .pipe() or attach an on"("data") listner
            //2: resume() ("Go on!"): Opens the valve so chunks flow out immediately if nothing is listening those empty simply drain away and trigger "end" unlocking busboy
        const {filename, mimeType} = info;

        if(!filename) {
            filestream.resume();
            return;
        }

        const safeExt = path.extname(filename);
        const objectKey = `uploads/${Date.now()}-${crypto.randomUUID()}${safeExt}`
//passThrough brigdges busboy's readable stream to AWS SDK's upload
        const passThrough = new PassThrough();

        const parrallelUpload = new Upload({
            client: s3Client,
            params: {
                Bucket: process.env.SUPABASE_S3_BUCKET!,
                Key: objectKey,
                Body: passThrough,
                ContentType:mimeType,
            },
            //partsize sets the exact buffer size of each individual chunk that upload collects from the stream sending that piece to S3 as one UploadPar HTTP request
            //upload collects incoming chunks from passThrough into small buffer until it reaches 5 MB (partSize) 
            //here upto 4 parts *5MB=20MB can be uploaded simultaneously in parrallel so a 22MB file is split into five parts and stiched together by S3 at the end...if a file is smaller than 5 MB skips splitting completely and sends it in a single PutObjet call...Maximum parts per file : 10,000 parts which means 5 MB * 10,000 = 50
            partSize: 5 * 1024 * 1024,
            queueSize: 4,
        });
//filestream.pipe() is an auto loop callaing(passThrough.write(chunk)) everytime filestream enits a "data" chunk Plus an auto backpressure ..handles backpressure speed control auto ..closes the destination cleanly when filestream finishes auto calls passthrough.end() so aws upload knows the file reached EOF and can finalize S3 object
        filestream.pipe(passThrough);
//the filestream.on("limit") event comes from the busyboy imitso 

        filestream.on("limit", () => {
            hasError = true,
            passThrough.destroy(new Error(`File ${filename} exceeds 50 MB limit`))
        });

        upLoadPromises.push(
            //parrallelUpload.done() starts the upload...then we wait for the upload to finish and return the objects
            parrallelUpload.done().then(() => ({
                key: objectKey,
                originalName: filename,
                mimeType,
            }))
        );
    });


    busboy.on("finish", async () => {
        //if busboy finishes reading the stream it fires "finish" which can happen before s3 finishes uploading so we must wait
        if (hasError) return;

        try {
            const uploadedFiles = await Promise.all(upLoadPromises);

            return response.status(201).json({
                status: "Sucess",
                files: uploadedFiles
            });
        } catch (err: any) {
            return response.status(500).json({
                err: err.message || "Cloud upload failed",
            });
        }
    });

    busboy.on("error", (error: any) => {
        hasError : true;
        return response.status(400).json({
            error: error.message
        })
    });

    request.pipe(busboy)
 });

 //saving uploaded S3 file metadata into pg
 //Generate Signed private download URLs & delete S3 files




 {/**
    Set a $5 AWS Budgets billing alert on Day 1 and always delete NAT Gateways / RDS instances when you finish testing—everything else in your roadmap fits comfortably inside the AWS Free Tier or pennies per hour.
    

Your 8-Week Practical AWS Roadmap

1. Week 1 — S3 Mastery (You are 70% done right now):
	• Multipart Upload streams (done!), Presigned URLs (getSignedUrl for private downloads & direct browser-to-S3 uploads), DeleteObjectCommand, bucket policies, and CORS.
2. Week 2 — IAM (Identity & Access Management — Most Important Security Skill):
	• Least-privilege IAM Policies (JSON), IAM Roles vs. Users, never hardcoding access keys in production (using instance/task roles instead).
3. Weeks 3–4 — Compute & Containers (EC2, ECS Fargate, & Lambda):
	• EC2 + Nginx + PM2: Deploying your Node/TypeScript API on a Linux VM with SSL.
	• Docker + ECS Fargate (or App Runner): Packaging your Express server in a container so AWS scales it automatically.
	• AWS Lambda + API Gateway / S3 Event Triggers: Running serverless functions (e.g., auto-resizing an image the second it lands in S3).
4. Week 5 — Managed Databases & Caching (RDS PostgreSQL & ElastiCache Redis):
	• Running your exact PostgreSQL wallets & orders schema on AWS RDS, connection pooling (RDS Proxy), automated backups, and Redis caching.
5. Week 6 — Networking Basics (VPC, Subnets, Security Groups):
	• Public vs. private subnets (putting your Node server in public/app subnets and locking RDS PostgreSQL inside a private subnet so the open internet can never touch port 5432).
6. Weeks 7–8 — Queues, Events & CloudWatch (SQS, SNS, CloudWatch):
	• SQS (Simple Queue Service): Decoupling slow tasks (like sending emails, M-Pesa webhooks, or video processing) so your API responds in 20 ms while background workers process jobs reliably.
	• CloudWatch: Production logs, metrics, and billing alerts (crucial so you never get a surprise AWS bill!).

    */}
    async function hello(){
        await console.log(hello)
    }
    //this function already returns a Promise (object) and on a promise object the method to run after it is .then(), .catch(..), .finally()always runs at the end
    //so you can chain even another function on the promise method object

    hello().then(()=>console.log("hello"))