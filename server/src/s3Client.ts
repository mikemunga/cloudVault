
//S3Client from "@aws-sdk/client-s3" is the reusable cloud storage connection manager that signs requests with your S3 credentials and talks to Supabase Storage (or Cloudflare R2/ AWS S3 /MinIO) over HTTPS..boot pool from pg and S3Client follow the same production rule: Create one shared instance
import { S3Client } from "@aws-sdk/client-s3";


if (
    !process.env.SUPABASE_S3_ENDPOINT ||
    !process.env.SUPABASE_ACCESS_KEY_ID ||
    !process.env.SUPABASE_SECRET_ACCESS_KEY
) {
    throw new Error("Missing Supabase environment variables")
}

//new S3Client({}) configures how @ws-sdk/client-s3 builds URls, signs requests, retries network hiccups, and manages HTTP connections ..mastering th 6 core options give you complete control over any S-3 compatible provider (Supabase, Cloudare R2, AWS S3, or local MinIO)
//THE 4 ESSENTIAL OPTIONS 

//1: ENDPOINT..https://<ref>.storage.supabase.co/storage/v1/s3..TELLS the sdk not to send the files to amazon AWS ://amazonaws.com, and instead route them to supabase
//2: REGION:..the physical data-center location "eu-north-1, us-east-1 or "auto" for Cloudflare..included inside the AWS Signature v4 cryptographic stamp if it doesnt match what Supabase expects supabase rejects the signature
//3: CREDENTIALS {AccessKeyId, secretAccessKey}..identifies your key secretAccessKey signs every request locally using HMAC-SHA256 so nothing can be tempered with in transit

//4: forcePathStyle: (true->../s3/<bucket>/<key> false->https://<bucket>.<endpoint>/<key>)..must be truue for supabase and MinIO because their wildcard SSL certificates dont cover cutom bucket subdomains(uploads.<ref>.storage.supabase.co)

//5: maxAttempts (dflt 3)
//requestChecksumCalculation: "WHEN_REQUIRED" newer versions of AWS SDK V3 attach extra CRC32 checksum headers by default; setting "WHEN_REQUIRED" keeps requests 100% compatible with every third-party S3 server (supabase, cloudflare R2  MinIO, Backblaze B2)
export const s3Client =  new S3Client({
    forcePathStyle: true,
    region: process.env.SUPABASE_S3_REGION || "us-east-1",
    endpoint: process.env.SUPABASE_S3_ENDPOINT,
    credentials: {
        accessKeyId: process.env.SUPABASE_ACCESS_KEY_ID,
        secretAccessKey: process.env.SUPABASE_SECRET_ACCESS_KEY,
    },
    maxAttempts: 3,//auto retries transit 500/503/network drops upto 3 times
    requestChecksumCalculation: "WHEN_REQUIRED"//avoids extra checksum headers on thirg-party S3 clones
})