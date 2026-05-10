export function StatusPill({ children, tone = "neutral" }) {
  const toneClassName =
    tone === "success"
      ? "bg-zinc-950 text-zinc-50 dark:bg-zinc-50 dark:text-zinc-950"
      : tone === "warning"
        ? "bg-zinc-200 text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50"
        : "bg-zinc-100 text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300";

  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] ${toneClassName}`}
    >
      {children}
    </span>
  );
}
