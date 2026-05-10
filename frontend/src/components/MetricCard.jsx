export function MetricCard({ label, value, hint }) {
  return (
    <article className="panel p-5">
      <p className="metric-label">{label}</p>
      <p className="metric-value mt-3">{value}</p>
      <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">{hint}</p>
    </article>
  );
}
