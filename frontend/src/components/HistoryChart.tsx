import type { CycleSummary } from '../types/api';
import { formatInr } from '../lib/format';

interface HistoryChartProps {
  cycles: CycleSummary[];
}

export function HistoryChart({ cycles }: HistoryChartProps) {
  const chronological = [...cycles].reverse();
  const svgWidth = 820;
  const svgHeight = 230;
  const padLeft = 66;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 36;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;

  const rawMax = chronological.reduce(
    (m, c) =>
      Math.max(
        m,
        c.net_pool_paise,
        c.total_spent_paise,
        Math.abs(c.net_saved_paise)
      ),
    1_000_000
  );
  const yMax = Math.ceil(rawMax / 250_000) * 250_000;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));

  const groupCount = Math.max(1, chronological.length);
  const groupWidth = plotWidth / groupCount;
  const barWidth = Math.min(22, Math.max(10, groupWidth / 3.5));
  const barGap = 4;

  function yFor(paise: number): number {
    const clamped = Math.max(0, Math.min(yMax, paise));
    return padTop + plotHeight - (clamped / yMax) * plotHeight;
  }

  return (
    <div className="chart-block">
      <div className="chart-header">
        <h2 className="chart-title">Monthly spent vs saved trajectory</h2>
        <div className="chart-legend">
          <span className="legend-item">
            <span className="legend-swatch legend-swatch--step" />
            <span>Total spent</span>
          </span>
          <span className="legend-item">
            <span className="legend-swatch legend-swatch--accent" />
            <span>Net saved</span>
          </span>
        </div>
      </div>

      <div className="svg-frame">
        <svg
          className="svg-chart"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          role="img"
          aria-label="Multi-month comparison of total spending and net savings"
        >
          <title>Monthly spent vs net saved bar chart</title>
          {ticks.map((tick) => {
            const y = yFor(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={svgWidth - padRight}
                  y2={y}
                  stroke="var(--color-rule)"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--color-muted)"
                  fontSize="11"
                  className="num"
                >
                  {formatInr(tick)}
                </text>
              </g>
            );
          })}

          {chronological.map((c, idx) => {
            const centerX = padLeft + idx * groupWidth + groupWidth / 2;
            const baselineY = padTop + plotHeight;

            const spentTop = yFor(c.total_spent_paise);
            const spentH =
              c.total_spent_paise > 0 ? Math.max(3, baselineY - spentTop) : 0;

            const savedAbs = Math.abs(c.net_saved_paise);
            const savedTop = yFor(savedAbs);
            const savedH = savedAbs > 0 ? Math.max(3, baselineY - savedTop) : 0;
            const isDeficit = c.net_saved_paise < 0;

            const xSpent = centerX - barWidth - barGap / 2;
            const xSaved = centerX + barGap / 2;

            return (
              <g key={c.month_key}>
                {spentH > 0 && (
                  <rect
                    x={xSpent}
                    y={baselineY - spentH}
                    width={barWidth}
                    height={spentH}
                    rx={2}
                    fill="var(--chart-accent-step)"
                  >
                    <title>
                      {c.label} spent: {formatInr(c.total_spent_paise)}
                    </title>
                  </rect>
                )}

                {savedH > 0 && (
                  <rect
                    x={xSaved}
                    y={baselineY - savedH}
                    width={barWidth}
                    height={savedH}
                    rx={2}
                    fill={
                      isDeficit ? 'var(--color-accent-2)' : 'var(--color-accent)'
                    }
                  >
                    <title>
                      {c.label} {isDeficit ? 'overrun' : 'saved'}:{' '}
                      {formatInr(c.net_saved_paise)}
                    </title>
                  </rect>
                )}

                <text
                  x={centerX}
                  y={svgHeight - 12}
                  textAnchor="middle"
                  fill="var(--color-ink-2)"
                  fontSize="12"
                  className="num"
                >
                  {c.month_key}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
