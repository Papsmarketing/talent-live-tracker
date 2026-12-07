type Point = { label: string; value: number };

/** Grafik batang SVG ringan, dirender di server. */
export function BarChart({ data, title, unit = "", height = 180, highlightMax = true }: {
  data: Point[]; title: string; unit?: string; height?: number; highlightMax?: boolean;
}) {
  const W = 720, H = height, padL = 44, padB = 26, padT = 10;
  const max = Math.max(1, ...data.map((d) => d.value));
  const nice = niceMax(max);
  const bw = (W - padL - 8) / Math.max(1, data.length);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / nice);
  const ticks = [0, nice / 2, nice];
  const maxIdx = data.reduce((bi, d, i) => (d.value > data[bi].value ? i : bi), 0);
  const every = Math.ceil(data.length / 10);
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. Tertinggi ${fmt(data[maxIdx]?.value ?? 0)}${unit} pada ${data[maxIdx]?.label ?? "-"}.`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="grid" />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" className="tick">{short(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const h = (H - padT - padB) * (d.value / nice);
          return (
            <g key={d.label}>
              <rect
                x={padL + i * bw + bw * 0.15} y={y(d.value)} width={Math.max(1, bw * 0.7)} height={Math.max(0, h)} rx={2}
                className={highlightMax && i === maxIdx && d.value > 0 ? "bar bar-max" : "bar"}
              ><title>{`${d.label}: ${fmt(d.value)}${unit}`}</title></rect>
              {i % every === 0 && <text x={padL + i * bw + bw / 2} y={H - 8} textAnchor="middle" className="tick">{d.label}</text>}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const step = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => n <= x) ?? 10;
  return step * p;
}
const fmt = (n: number) => new Intl.NumberFormat("id-ID").format(Math.round(n));
const short = (n: number) => (n >= 1000 ? `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(n / 1000)}rb` : fmt(n));

export const SERIES_COLORS = ["#e6397a", "#1f8fd6", "#e8a000", "#2a9d5c", "#7b4fd6"];

/** Grafik garis beberapa seri (satu garis per talent). Nilai null = tidak ada live, garis terputus. */
export function LineChart({ labels, series, title, unit = "", height = 220 }: {
  labels: string[]; series: { name: string; color: string; values: (number | null)[] }[]; title: string; unit?: string; height?: number;
}) {
  const W = 720, H = height, padL = 44, padB = 26, padT = 10;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  const nice = niceMax(Math.max(1, ...all));
  const step = (W - padL - 12) / Math.max(1, labels.length - 1);
  const x = (i: number) => padL + 6 + i * step;
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / nice);
  const every = Math.ceil(labels.length / 10);
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        {[0, nice / 2, nice].map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="grid" />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" className="tick">{short(t)}</text>
          </g>
        ))}
        {labels.map((l, i) => i % every === 0 && <text key={l} x={x(i)} y={H - 8} textAnchor="middle" className="tick">{l}</text>)}
        {series.map((s) => (
          <g key={s.name}>
            <path fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round"
              d={s.values.map((v, i) => (v === null ? "" : `${i === 0 || s.values[i - 1] === null ? "M" : "L"}${x(i)} ${y(v)}`)).join(" ")} />
            {s.values.map((v, i) => v !== null && (
              <circle key={i} cx={x(i)} cy={y(v)} r={3.5} fill={s.color} stroke="#fff" strokeWidth={1}>
                <title>{`${s.name}, ${labels[i]}: ${fmt(v)}${unit}`}</title>
              </circle>
            ))}
          </g>
        ))}
      </svg>
      <figcaption className="row small" style={{ gap: 14, flexWrap: "wrap", marginTop: 6 }}>
        {series.map((s) => <span key={s.name}><span style={{ display: "inline-block", width: 12, height: 12, borderRadius: 6, background: s.color, marginRight: 6, verticalAlign: "-1px" }} />{s.name}</span>)}
      </figcaption>
    </figure>
  );
}
