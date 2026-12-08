import { useRef, useState } from "react";
import axios from "axios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, getErrorMessage } from "./lib/api";

interface VaultFile {
    id: string;
    original_name: string;
    mime_type: string;
    size_bytes: number;
    created_at: string;
}


const ALLOWED_TYPES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "application/pdf",
    "text/plain",
]);

const MAX_BYTES = 100 * 1024 * 1024;

//byte formater helper fn
function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function Upload() {
    const queryClient = useQueryClient();
    const [progress, setProgress] = useState(0);
    const [actionError, setActionError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const dragCounter = useRef(0);

  

    const { data: files = [], isLoading, error: queryError } = useQuery({
        queryKey: ["files"],
        queryFn: async () => {
            const { data } = await api.get<{ files: VaultFile[] }>("/api/files");
            return data.files;
        },
    });

//send file metadata...then get a signed url
    const uploadMutation = useMutation({
        mutationFn: async (file: File) => {
            const { data: presignData } = await api.post<{
                uploadurl: string;
                file: { id: string };
            }>("/api/files/presign-upload", {
                filename: file.name,
                mimeType: file.type,
                sizeBytes: file.size,
            });

            await axios.put(presignData.uploadurl, file, {
                headers: { "Content-Type": file.type },
                onUploadProgress: (event) => {
                    if (event.total) {
                        setProgress(Math.round((event.loaded * 100) / event.total));
                    }
                },
            });

            const { data: confirmData } = await api.post<{ file: VaultFile }>(
                `/api/files/${presignData.file.id }/confirm`
            );
            return confirmData.file;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["files"] });
        },
        onError: (err) => {
            setActionError(getErrorMessage(err, "Upload failed"));
        },
        onSettled: () => {
            setProgress(0);
            if (fileInputRef.current) fileInputRef.current.value = "";
        },
    });


    const deleteMutation = useMutation({
        mutationFn: async (fileId: string) => {
            await api.delete(`/api/files/${fileId}`);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["files"] });
        },
        onError: (err) => {
            setActionError(getErrorMessage(err, "Failed to delete file"));
        },
    });

 
 
    function validateAndUpload(file: File | undefined) {
        if(!file) return
        setActionError(null);

        if(!ALLOWED_TYPES.has(file.type)) {
            setActionError(`Unsupported file type: ${file.type || "unknown"}`)
            return
        }
        if (file.size <=0 || file.size > MAX_BYTES) {
            setActionError("File must be 1 byte and 100 MB");
            return;
        }

        setProgress(0);
        uploadMutation.mutate(file)
    }



    function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
      validateAndUpload(e.target.files?.[0]);
      e.target.value =""
    }
    
    function handleDragEnter(e: React.DragEvent<HTMLDivElement>) {
        //the drag enter fires on enter of ever child..so the counter adds and subtracts as long as we are inside the mother the counter will fall to 0 only if we leave the mother so without the ref the counter would be caotic
        //e.preventDefault();
        e.stopPropagation();
        dragCounter.current += 1;
        //check if the drag event ie the cursor is holding anything or just the drag event
        if (!uploadMutation.isPending && e.dataTransfer.items?.length > 0) {
            setIsDragging(true);
        }
    }

    function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
        //e.preventDefault() stops browser from rejecting drops and stops it from opening the file as a browser tab
        e.preventDefault();
        //stop proppagation of the drag e from bubbling up to outer parent containers above drop zone
        e.stopPropagation();
    }
    function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
        e.preventDefault();
        e.stopPropagation();
        dragCounter.current -= 1;
        if (dragCounter.current === 0) {
            setIsDragging(false);
        }
    }
    
    function handleDrop(e: React.DragEvent<HTMLDivElement>) {
        e.preventDefault();
        e.stopPropagation();
        dragCounter.current = 0;
        setIsDragging(false);

        if (uploadMutation.isPending) return;
        validateAndUpload(e.dataTransfer.files?.[0]);
    }

    async function handleOpen(fileId: string, mode: "inline" | "attachment") {
        console.log(fileId)
        setActionError(null);
        try {
            const { data } = await api.get<{ downloadurl: string }>(
                `/api/files/${fileId}/download-url`,
                { params: { mode } }
            );
            
            window.open(data.downloadurl, "_blank", "noopener,noreferrer");
        } catch (err) {
            setActionError(getErrorMessage(err, "Failed to get file link"));
        }
    }

    const displayError =
        actionError || (queryError ? getErrorMessage(queryError, "Failed to load files") : null);

    return (
        <div className="space-y-6 sm:space-y-8">
            <div
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            
            className={`rounded-2xl border-2 border-dashed border-slate-800 bg-slate-900/60 p-6 sm:p-8 text-center transition ${isDragging ? "border-indigi-400 bg-indigo-500/10" : "border-slate-800 bg-slate-900/60 hover:boder-indigo-500/60"}`}>
                <h2 className="text-base sm:text-lg font-semibold text-white">
                    {isDragging ? "Drop your file to upload" : "Drag & drop or choose file"}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-400">
                    JPEG, PNG, WebP, GIF, PDF, or TXT — up to 100 MB
                </p>

                <div className="mt-5">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:bg-indigo-500 active:scale-[0.99]">
                        <span>
                            {uploadMutation.isPending ? `Uploading (${progress}%)...` : "Choose File"}
                        </span>
                        <input
                            ref={fileInputRef}
                            type="file"
                            disabled={uploadMutation.isPending}
                            onChange={handleFileSelect}
                            className="hidden"
                        />
                    </label>
                </div>

                {uploadMutation.isPending && (
                    <div className="mx-auto mt-5 max-w-md">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                                className="h-full bg-indigo-500 transition-all duration-150"
                                style={{ width: `${progress}%` }}
                            />
                        </div>
                    </div>
                )}
            </div>

            {displayError && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs sm:text-sm text-red-300">
                    {displayError}
                </div>
            )}

            <div>
                <h3 className="mb-3 sm:mb-4 text-sm sm:text-base font-semibold text-white">
                    Your Stored Files ({files.length})
                </h3>

                {isLoading ? (
                    <p className="text-xs sm:text-sm text-slate-400">Loading your files...</p>
                ) : files.length === 0 ? (
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-8 sm:p-10 text-center text-xs sm:text-sm text-slate-400">
                        Your vault is empty. Upload your first file above!
                    </div>
                ) : (
                    <div className="divide-y divide-slate-800 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
                        {files.map((file) => (
                            <div
                                key={file.id}
                                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                            >
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-medium text-white">
                                        {file.original_name}
                                    </p>
                                    <p className="mt-0.5 text-xs text-slate-400">
                                        {file.mime_type} • {formatBytes(file.size_bytes)}
                                    </p>
                                </div>

                                <div className="flex shrink-0 items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => handleOpen(file.id, "inline")}
                                        className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:text-white"
                                    >
                                        Preview
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleOpen(file.id, "attachment")}
                                        className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/20"
                                    >
                                        Download
                                    </button>
                                    <button
                                        type="button"
                                        disabled={deleteMutation.isPending}
                                        onClick={() => deleteMutation.mutate(file.id)}
                                        className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 transition hover:bg-red-500/20 disabled:opacity-50"
                                    >
                                        Delete
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

//drag and drop...(onDragEnter, onDragOver, onDragLeave, onDrop)
//1: onDragEnter:..fires once the moment the dragged cursor crosses into 
//onDragEnter->e.preventDefault->marks non-input elements (div, <p> etc) as valid drop targets as the browser auto opens the file in a tab without this we wont be abble to drop
//onDragOver->e.prevent default->continously resets the drop target back to invalid on every mousemouve if you omit e.prevent default here onDrop will never fire
//onDragLeave...has no destructive action
//onDrop->Navigates away from your React app and opens the dropped file directly in the browser tab (file:///c:/...or an image/PDF viewr)->e.preventDefault->stops the browser from opening the file so your js can read e.dataTranser.files instead


//MULTIPLE UPLOADS ANATOMY
//to support multi-file uploads cleanly, convert filelist into an array (Array.frm(..)), add multiple to your <input type="file" and track each file's individual upload progress in stte map
//why FileList Needs Array.from(..)
//both e.target.files and e.datatransfers.files return a native browser filelist an array-like not real js array, so it lacks .map() and filter()
//calling Array.from(filelist) turns into a standard file[] you can loop over
//instead of a single progress: number state which would overwrite itself when 3 files upload simultaneously, store an array of active upload items ({id, name, progress, status, error})...each file runs the exact same 3-steps pipeline (presign->axios.put->confirm) updating its own progress bar in real time