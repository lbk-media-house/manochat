export function Sparkline({ buckets, labels, height = 80 }: { buckets: number[]; labels: string[]; height?: number }) {
  const max = Math.max(...buckets, 1);
  const n = buckets.length;
  const labelStep = n <= 7 ? 1 : Math.ceil(n / 5);

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${n} ${height}`}
        preserveAspectRatio="none"
        className="w-full block"
        style={{ height }}
      >
        {buckets.map((v, i) => {
          const h = (v / max) * height;
          return (
            <rect
              key={i}
              x={i + 0.1}
              y={height - h}
              width={0.8}
              height={Math.max(h, v > 0 ? height * 0.02 : 0)}
              fill="var(--chart-1)"
            >
              <title>{`${labels[i]}: ${v}`}</title>
            </rect>
          );
        })}
      </svg>
      <div className="flex w-full mt-2 px-[5px]">
        {labels.map((lab, i) => (
          <div key={i} className="flex w-0 flex-1 justify-center text-[10px] whitespace-nowrap text-muted-foreground tabular-nums">
            {i % labelStep === 0 ? lab : ''}
          </div>
        ))}
      </div>
    </div>
  );
}
