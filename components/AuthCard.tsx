import { Logo } from "./Logo";

export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center"><Logo className="text-2xl" /></div>
        <div className="card p-6">
          <h1 className="mb-4 text-lg font-bold">{title}</h1>
          {children}
        </div>
      </div>
    </main>
  );
}
