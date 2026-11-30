"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { signTicket } from "@/app/(app)/tickets/actions";

export function SignaturePad({ ticketId, defaultName }: { ticketId: string; defaultName: string }) {
  const [state, action, pending] = useActionState(signTicket, {});
  const [dataUrl, setDataUrl] = useState("");

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={ticketId} />
      <input type="hidden" name="signature" value={dataUrl} />
      <div>
        <label className="label" htmlFor="signer_name">Printed name</label>
        <input id="signer_name" name="signer_name" className="input" defaultValue={defaultName} autoComplete="off" required />
      </div>
      <SignatureCanvas onChange={setDataUrl} />
      {state.error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      <button className="btn-primary w-full py-3 text-base" disabled={pending || !dataUrl}>{pending ? "Saving..." : "Sign ticket"}</button>
    </form>
  );
}

// A box to sign in with a finger or mouse. Reports a PNG data URL, or "" when cleared.
export function SignatureCanvas({ onChange }: { onChange: (dataUrl: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const report = useRef(onChange);
  useEffect(() => { report.current = onChange; }, [onChange]);

  useEffect(() => {
    const c = canvasRef.current!;
    let lastWidth = 0;
    const resize = () => {
      const r = c.getBoundingClientRect();
      // Phones fire "resize" when the address bar hides. Only reset if the width really changed.
      if (Math.round(r.width) === lastWidth) return;
      lastWidth = Math.round(r.width);
      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      c.width = r.width * ratio;
      c.height = r.height * ratio;
      const ctx = c.getContext("2d")!;
      ctx.scale(ratio, ratio);
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#1a2b6d";
      report.current("");
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  const pos = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    canvasRef.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = pos(e);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current || !last.current) return;
    const ctx = canvasRef.current!.getContext("2d")!;
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    report.current(exportPng(canvasRef.current!));
  };
  const clear = () => {
    const c = canvasRef.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    report.current("");
  };

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="label mb-0">Sign here</span>
        <button type="button" onClick={clear} className="text-sm font-semibold text-brand">Clear</button>
      </div>
      <canvas
        ref={canvasRef}
        className="h-44 w-full touch-none rounded-lg border-2 border-dashed border-line bg-white"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
        aria-label="Signature box"
      />
    </div>
  );
}

// White background, scaled down, so the PDF looks clean and the upload is small.
function exportPng(src: HTMLCanvasElement) {
  const w = 600, h = Math.round((src.height / src.width) * 600);
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(src, 0, 0, w, h);
  return out.toDataURL("image/png");
}
