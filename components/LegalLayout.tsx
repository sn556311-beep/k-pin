import Link from "next/link";
import type { ReactNode } from "react";

interface LegalLayoutProps {
  title: string;
  lastUpdated: string;
  children: ReactNode;
}

export function LegalLayout({ title, lastUpdated, children }: LegalLayoutProps) {
  return (
    <div className="relative min-h-dvh w-full">
      <div
        aria-hidden="true"
        className="hero-ambient-glow pointer-events-none absolute inset-x-0 top-0 mx-auto h-[380px] max-w-[680px]"
      />

      <div className="relative mx-auto flex min-h-dvh w-full max-w-[640px] flex-col px-4 pb-10">
        <header className="pt-7 pb-5">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#9CA3AF] transition hover:text-[#F3F4F6]"
          >
            <span aria-hidden="true">←</span>
            <span>Back to K-Pin</span>
          </Link>

          <h1 className="mt-4 text-[28px] font-bold leading-tight tracking-[-0.03em] text-[#F3F4F6]">
            {title}
          </h1>
          <p className="mt-1.5 text-[12px] tracking-wide text-[#6B7280]">
            Last updated: {lastUpdated}
          </p>
        </header>

        <main className="flex-1 rounded-2xl border border-white/[0.08] bg-[#18191C] p-5 text-[13.5px] leading-[1.65] text-[#9CA3AF] sm:p-6">
          {children}
        </main>

        <footer className="mt-6 border-t border-white/[0.08] pt-4 text-center text-[11px] tracking-wide text-[#6B7280]">
          <nav
            aria-label="Legal"
            className="flex items-center justify-center gap-2.5"
          >
            <Link href="/" className="transition hover:text-[#F3F4F6]">
              Home
            </Link>
            <span aria-hidden="true" className="text-white/15">
              ·
            </span>
            <Link href="/privacy" className="transition hover:text-[#F3F4F6]">
              Privacy Policy
            </Link>
            <span aria-hidden="true" className="text-white/15">
              ·
            </span>
            <Link href="/terms" className="transition hover:text-[#F3F4F6]">
              Terms of Service
            </Link>
          </nav>
        </footer>
      </div>
    </div>
  );
}

export function LegalSection({
  heading,
  children,
}: {
  heading: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-6 first:mt-0">
      <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#F3F4F6]">
        {heading}
      </h2>
      <div className="mt-2 space-y-2.5">{children}</div>
    </section>
  );
}

export function LegalList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 marker:text-[#4B5563]">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}
