function buildPath(data, width, height, accessor) {
  const points = data
    .map((item, index) => ({
      index,
      value: accessor(item),
    }))
    .filter((point) => Number.isFinite(point.value));

  if (points.length === 0) {
    return "";
  }

  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  return points
    .map((point, pointIndex) => {
      const x = (point.index / Math.max(data.length - 1, 1)) * width;
      const normalized = (point.value - min) / range;
      const y = height - normalized * height;
      return `${pointIndex === 0 ? "M" : "L"} ${x} ${y}`;
    })
    .join(" ");
}

export function ChartCard({ title, subtitle, data, lines }) {
  const width = 480;
  const height = 180;

  return (
    <section className="panel p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-3 text-xs uppercase tracking-[0.2em] text-zinc-500 dark:text-zinc-400">
          {lines.map((line) => (
            <span key={line.label} className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: line.color }} />
              {line.label}
            </span>
          ))}
        </div>
      </div>

      <div className="panel-muted p-4">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full">
          {Array.from({ length: 5 }).map((_, index) => (
            <line
              key={index}
              x1="0"
              y1={(height / 4) * index}
              x2={width}
              y2={(height / 4) * index}
              className="stroke-zinc-200 dark:stroke-zinc-800"
              strokeWidth="1"
            />
          ))}

          {lines.map((line) => (
            <path
              key={line.label}
              d={buildPath(data, width, height, line.accessor)}
              fill="none"
              stroke={line.color}
              strokeWidth="3"
              strokeLinecap="round"
            />
          ))}
        </svg>
      </div>
    </section>
  );
}
