async function testFileFlow() {
  const payload = JSON.stringify({
    hello: "Supabase PG + S3 Presigned!",
    author: "Mike",
  });

  //send the metadata first
  const presignRes = await fetch("http://localhost:3000/api/files/presign-upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: "kuruwitu-note.json",
      mimeType: "application/json",
      sizeBytes: Buffer.byteLength(payload, "utf-8"),
    }),
  });
  //receive the signed url
  const data = await presignRes.json();
  console.log("1. Presign Response (DB status = PENDING):\n", data);

  if (!data.uploadUrl) return;

  // 2. Upload directly to S3 using the signed URL (bypassing Express!)
  const s3Res = await fetch(data.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: payload,
  });
  console.log("2. Direct S3 PUT Status:", s3Res.status); // Expect 200

  // 3. Confirm upload with Express -> verifies in S3 & flips DB status to READY
  const confirmRes = await fetch(`http://localhost:3000/api/files/${data.file.id}/confirm`, {
    method: "POST",
  });
  console.log("3. Confirm Response (DB status = READY):\n", await confirmRes.json());

  // 4. List all READY files from PostgreSQL (0 S3 calls, hides PENDING rows!)
  const listRes = await fetch("http://localhost:3000/api/files");
  console.log("4. Ready Files List:\n", await listRes.json());

  // 5. Get a 60s signed download URL & download directly from S3
  const dlMetaRes = await fetch(`http://localhost:3000/api/files/${data.file.id}/download-url`);
  const dlMeta = await dlMetaRes.json();
  console.log("5a. Signed Download Metadata:\n", dlMeta);

  const s3FileRes = await fetch(dlMeta.downloadUrl);
  console.log("5b. Downloaded Directly from S3:", await s3FileRes.text());

  // 6. Delete file from both PostgreSQL and S3
  const delRes = await fetch(`http://localhost:3000/api/files/${data.file.id}`, {
    method: "DELETE",
  });
  console.log("6. Delete Response:\n", await delRes.json());
}

testFileFlow().catch(console.error);
