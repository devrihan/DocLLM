import Link from "next/link";

export function ViewerHeader({ title, children }: { title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="flex min-h-14 items-center gap-4 bg-desk-deep px-4 py-2">
      <Link href="/" className="shrink-0 rounded-md px-2 py-1.5 font-semibold text-white hover:bg-desk">All documents</Link>
      <div className="min-w-0 flex-1">{title}</div>
      {children}
    </header>
  );
}
