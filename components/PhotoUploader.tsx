"use client";

import { useActionState, useRef, useState } from "react";
import { uploadPhoto } from "@/app/(app)/tickets/actions";

// Phone photos are big. Shrink to 1600px JPEG in the browser before sending.
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

type Upload = (s: { error?: string }, f: FormData) => Promise<{ error?: string }>;

// ticketId is the id sent with the photo; pass another action to attach photos to something else.
export function PhotoUploader({ ticketId, upload = uploadPhoto }: { ticketId: string; upload?: Upload }) {
  const [state, action, pending] = useActionState(upload, {});
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const captionRef = useRef<HTMLInputElement>(null);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy(true);
    const small = await shrink(f);
    const fd = new FormData();
    fd.set("id", ticketId);
    fd.set("caption", captionRef.current?.value ?? "");
    fd.set("photo", small);
    setBusy(false);
    action(fd);
    e.target.value = "";
    if (captionRef.current) captionRef.current.value = "";
  }

  return (
    <form ref={formRef} onSubmit={(e) => e.preventDefault()} className="space-y-2">
      <input ref={captionRef} className="input" placeholder="Caption (optional), e.g. paper ticket, before, after" />
      <label className={`btn-secondary w-full cursor-pointer ${pending || busy ? "pointer-events-none opacity-60" : ""}`}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
        {pending || busy ? "Uploading..." : "Take or add a photo"}
        <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={onPick} />
      </label>
      {state.error && <p className="text-sm text-bad">{state.error}</p>}
    </form>
  );
}
