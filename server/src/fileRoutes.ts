//status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'READY')) enforces a strict two-state lifecycle right inside PostgreSQL-preventing broken "ghost files" from appearing in your app while keeping future schema chanages painless..your app treats a file as "valid and live" ONLY after status is updated to "READY" in step 2 (POST /api/files/:id/confirm), whereas 'PENDING' means 'RESERVED an upload slot, waiting for the file bytes to actually arrive in S3
//WHILE status = 'PENDING';
//1: PostgreSql allows the row to exist so your server remembers the s3_key and original_name, bt every user-facing query (GET /api/files and GET /api/files/:id/download-url) filters with WHERE status = 'READY' so a 'PENDING' row is completetly invisble to users and cannot be downloaded
//2: ONCE updated to status = 'READY';
//your backend has verified with S3 that the file bytes actually landed in bucket, so the row becomes visible in the file list and eligible for signed download URLs


import express from "express"
import crypto from "node:crypto";
import path from "node:path";
import {  PutObjectCommand, ListObjectsV2Command, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { s3Client } from "./s3Client.js"; 
import { pool } from "./db.js";
import {  z } from "zod";
import { scheduleOrphanCleanup } from "./fileQueue.js";
export const fileRouter = express.Router();
import {redis} from "./rateLimit.js";
import { ca } from "zod/locales";
const userFilesCacheKey = (ownerId: string) => `cacheIuser:${ownerId}:files`;

const presignSchema = z.object ({
    filename: z.string().trim().min(1, "Filename is required").max(255, "Filename too long"),
    mimeType: z.string().trim().min(1, "MIME type is required"),
    sizeBytes: z
    .number()
    .int("File size must be a whole number of bytes")
    .max(100 * 1024 * 1024, "File exceeds 100mb limit")
});


const fileIdParamSchema = z.object({
    id: z.uuid("Invalid file ID")
});

const downloadQueryySchema = z.object({
    mode: z.enum(["inline","attachment"]).default("inline")
})
const bucket = process.env.SUPABASE_S3_BUCKET;



//byte validator layer 1
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "video/mp4", "application/pdf", "application/json", "text/plain"])

//byte validator layer 2


async function verifyMagicBytesFromS3(s3Key: string, claimedMimetype: string):Promise<boolean> {

    const getHeaders = await s3Client.send(
        new GetObjectCommand({
            Bucket: bucket,
            Key: s3Key,
            //read only 31 bytes from the stream
            Range: "bytes=0-31",
        })
    );
//read the file stream in the body
    const bytes = await getHeaders.Body?.transformToByteArray();
    if(!bytes || bytes.length === 0) return false;

    const buf = Buffer.from(bytes)
    switch (claimedMimetype) {
        case "image/jpeg":
            return buf.length >=3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff


    case "image/png":
    return (
        buf.length >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
    );

    
         case "image/webp":
          return (
                buf.length >= 12 &&
                buf.toString("ascii", 0, 4) === "RIFF" &&
                buf.toString("ascii", 8, 12) === "WEBP"
            );
    
        case "video/mp4":
        return buf.length >= 8 && buf.toString("ascii", 4, 8) === "ftyp"; 

        case "application/pdf":
        return buf.length >= 5 && buf.toString("ascii", 0, 5) === "%PDF-";

       case "application/json": {
       if (buf.includes(0x00)) return false;
       const trimmed = buf.toString("utf-8").trimStart();
            return trimmed.startsWith("{") || trimmed.startsWith("[");
        }

        case "text/plain":
        return !buf.includes(0x00); 

        default:
            return false;
    }
}




fileRouter.post("/presign-upload", async (request, response) => {
    
    
    try {
        const parsed= presignSchema.safeParse(request.body);
    
        if(!parsed.success) {
            return response.status(400).json({error: parsed.error.issues[0]?.message})
        }; 
 
        const {filename, mimeType, sizeBytes} = parsed.data;
        const ownerId = request.user!.userId;
       

        if(!ALLOWED_MIME_TYPES.has(mimeType)) {
            return response.status(400).json({error: `Unsupported file: ${mimeType}`})
        };

        const ext = path.extname(filename).toLocaleLowerCase();
        const s3Key = `uploads/${ownerId}/${Date.now()}-${crypto.randomUUID()}${ext}`;

        const putCommand = new PutObjectCommand({
            Bucket: bucket,
            Key: s3Key,
            ContentType: mimeType
        });

        const uploadurl = await getSignedUrl(s3Client, putCommand, {expiresIn: 300});
         
        const dbResult = await pool.query(
            `INSERT INTO uploaded_files (owner_id, s3_key, original_name, mime_type, size_bytes, status)
            VALUES ($1, $2, $3, $4, $5, 'PENDING')
            RETURNING id, s3_key, original_name, mime_type, size_bytes
            `,
            [ownerId, s3Key, path.basename(filename), mimeType, sizeBytes]
        )
        
        const createdFile = dbResult.rows[0];
        await scheduleOrphanCleanup(createdFile.id, createdFile.s3_key);

        return response.status(201).json({
            uploadurl,
            file: dbResult.rows[0]  
        })    
  
    } catch (err) {
        console.log("Presign error:", err);
        return response.status(500).json({error: "Failed to generate upload URL."})
    }
});
 

//confirm the upload was successfully and send the result to frontend
fileRouter.post("/:id/confirm", async (request, response) => {
    
    try {
        const paramParsed = fileIdParamSchema.safeParse(request.params);
        
    
        if(!paramParsed.success) {
            return response.status(400).json({
                error: paramParsed.error.issues?.[0]?.message
            });
        }

        const { id } = paramParsed.data;  
        const ownerId = request.user!.userId 
        
        const existing = await pool.query (
            `SELECT id, s3_key, mime_type, size_bytes, status FROM uploaded_files WHERE id = $1 AND owner_id = $2`, [id, ownerId]
        );
  
        if(existing.rowCount === 0) {
            return response.status(404).json({error: "File record not found"})
        };  

        const fileRow = existing.rows[0];

        if(fileRow.status === "READY") {
            return response.json({file: fileRow})
        }
//In our confirm Route  Prefix is the entire key string "uploads/2344...json  because the Prefix already includes the unique timestamp+ UUID only that specific file start with that prefix adding MaxKeys:1 tell "as soon as you find that exact 1 key stop scanning the index immediately
        const listRes = await s3Client.send(
            new ListObjectsV2Command({
                Bucket: bucket,
                Prefix: fileRow.s3_key,
                MaxKeys: 1,
            })
        );
        //safe net safety net of extracting the key
        const s3Object = (listRes.Contents ?? []).find((obj) => obj.Key === fileRow.s3_key);

        if(!s3Object) {
            return response.status(404).json({error: "File has not been uploaded to s3 yet"});
        };

        const actualSize = s3Object.Size ?? 0;

        if(actualSize <=0 || actualSize > 100 * 1024 * 1024) {
            await s3Client.send(new DeleteObjectCommand({Bucket: bucket, Key: fileRow.s3_key}));

            await pool.query(`DELETE FROM uploaded_files WHERE id = $1 and owner_id = $2,`, [id, ownerId]);

            return response.status(400).json({error: "Upload file size is invalid or exceeds 100MB"})
        };

       const  isMagicValid = await verifyMagicBytesFromS3(fileRow.s3_key, fileRow.mime_type)
       if(!isMagicValid) {

        await s3Client.send(new DeleteObjectCommand({Bucket: bucket, Key: fileRow.s3_key}));

        await pool.query(`DELETE FROM uploaded_files WHERE id = $1 AND owner_id = $2`, [id, ownerId]);
        
        return response.status(400).json({error: `Security check: file type not accepted.`})
       }
        const updated = await pool.query (
         `UPDATE uploaded_files SET status = 'READY', size_bytes = $1  WHERE id = $2 and owner_id =$3 RETURNING id, s3_key, original_name, mime_type, size_bytes, status, created_at`,
        [actualSize, id, ownerId]
        );   
         
        await redis.unlink(userFilesCacheKey(ownerId)).catch(() => {});

        return response.json({ file: updated.rows[0]})
    } catch (err) {
        console.error("Confirm error:", err);
        console.log(err)
        return response.status(500).json({error: "Failed to confirm upload"});
    }
})




//on mount and refresh fetch
fileRouter.get("/", async (request, response) => {
    try {
        const ownerId = request.user!.userId;
        const cacheKey = userFilesCacheKey(ownerId);

         try {
          const cached = await redis.get(cacheKey);

          if(cached) {
            return response.json({files: JSON.parse(cached)})
          }
         } catch (cacheErr) {
            console.warn("Redis cache read skipped:", cacheErr)
         }

        const result = await pool.query(
         `SELECT id, original_name, mime_type, size_bytes, created_at FROM uploaded_files WHERE status = 'READY' AND owner_id = $1
          ORDER BY created_at DESC`, [ownerId]
        );
        
        try {
            await redis.set(cacheKey, JSON.stringify(result.rows), "EX", 60)
        } catch (cacheErr) {
            console.warn("Redis cache write skipped", cacheErr)
        }

        return response.json({files: result.rows})
    } catch (err) {
        console.log("list fires error:", err);
        return response.status(500).json({error: "Failed to list files"})
    }
});


fileRouter.get("/:id/download-url", async (request, response) => {
    
    try {
        const paramParsed = fileIdParamSchema.safeParse(request.params);
        

        if(!paramParsed.success) {
            return response.status(400).json({error: paramParsed.error.issues[0]?.message})
        }  

        const queryParsed = downloadQueryySchema.safeParse(request.query)
        
        if(!queryParsed.success) {
            return response.status(400).json({error: "Mode must be inline or attachment"})
        }
        
        const {id} = paramParsed.data;
        const {mode} = queryParsed.data;
          
        const ownerId = request.user?.userId
    
        const result = await pool.query(
            `SELECT id, s3_key, original_name, mime_type, status FROM uploaded_files WHERE id = $1 AND owner_id = $2`, [id, ownerId]
        );
   
        if(result.rowCount === 0) {
            return response.status(404).json({error: "File not found"})
        };

        const fileRow = result.rows[0];
   
        if(fileRow.status !== "READY") 
            return response.status(400).json({error: "File upload is not confirmed yet"})
        //remove the slashes from the name
        const safeName = fileRow.original_name.replace(/["\\\r\n"]/g,"_");
        const disposition = mode === "attachment" ? `attachment; filename="${safeName}"` : "inline";


        const getCommand = new GetObjectCommand({
            Bucket: bucket,
            Key: fileRow.s3_key,
            ResponseContentDisposition: disposition
        });

        const downloadurl = await getSignedUrl(s3Client, getCommand, {expiresIn: 60});

        return response.json({ downloadurl });
    } catch (err) {
        console.log( err);
        return response.status(500).json({error: "Failed to sign download URL"})
    }
});



fileRouter.delete("/:id", async (request, response) => {
    try {
        const paramParsed = fileIdParamSchema.safeParse(request.params)
        
        if(!paramParsed.success) {
            return response.status(400).json({error: paramParsed.error.issues[0]?.message})
        }
        const { id } = paramParsed.data;
        const ownerId = request.user!.userId


        const existing = await pool.query(
            `SELECT FROM uploaded_files WHERE id = $1 AND owner_id = $2 `, [id, ownerId]
        );
        if(existing.rowCount === 0) {
            return response.status(404).json({error: "File not found"})
        }
     

      const result=   await pool.query(
            `DELETE FROM uploaded_files WHERE id = $1 and owner_id = $2 RETURNING s3_key`,
            [id, ownerId]
        )
    
        const {s3_key} = result.rows[0]
        await s3Client.send(
            new DeleteObjectCommand({
                Bucket: bucket,
                Key: s3_key,
            })
        );
       
        await redis.unlink(userFilesCacheKey(ownerId)).catch(() =>{});

        return response.json({deletedId: id})
    } catch (err) {
        console.error("delete error:", err);
        return response.status(500).json({error: "Failed to delete file"})
    }
})

//cleaning orphaned files 
//NB  YOU MUST USE TRY CATCH IN ALL SERVER LOGIC BECAUSE UNHANDLED ERROR  CRUSHES CALLS process.exit(1) dropping every user connection

