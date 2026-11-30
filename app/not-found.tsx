import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-xl font-bold">Not found</h1>
      <p className="text-sm text-muted">That page or ticket doesn&apos;t exist, or belongs to another company.</p>
      <Link href="/board" className="btn-primary">Back to the board</Link>
    </main>
  );
}
