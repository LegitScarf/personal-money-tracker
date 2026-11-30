import type { CycleSummary } from '../types/api';
import { formatInr } from '../lib/format';

interface PoolSplitBarProps {
  cycle: CycleSummary;
}

export function PoolSplitBar({ cycle }: PoolSplitBarProps) {
  const totalBase = Math.max(cycle.net_pool_paise, cycle.total_spent_paise, 1);
  const widthSvg = 720;
  const barHeight = 20;
  const gap = 3;

  const ftWidth =
    cycle.food_travel_spent_paise > 0
      ? Math.max(4, (cycle.food_travel_spent_paise / totalBase) * widthSvg)
      : 0;
  const genWidth =
    cycle.general_spent_paise > 0
      ? Math.max(4, (cycle.general_spent_paise / totalBase) * widthSvg)
      : 0;
  const savedPositive = Math.max(0, cycle.net_saved_paise);

  let cursor = 0;
  const segments: {
    key: string;
    x: number;
    w: number;
    fill: string;
    label: string;
  }[] = [];

  if (ftWidth > 0) {
    segments.push({
      key: 'ft',
      x: cursor,
      w: Math.min(ftWidth, widthSvg - cursor),
      fill: 'var(--color-accent)',
      label: `Food and travel spent ${formatInr(cycle.food_travel_spent_paise)}`,
    });
    cursor += ftWidth + gap;
  }

  if (genWidth > 0 && cursor < widthSvg) {
    segments.push({
      key: 'gen',
      x: cursor,
      w: Math.min(genWidth, widthSvg - cursor),
      fill: 'var(--chart-accent-step)',
      label: `Others / General pool spent ${formatInr(cycle.general_spent_paise)}`,
    });
    cursor += genWidth + gap;
  }

  if (savedPositive > 0 && cursor < widthSvg) {
    segments.push({
      key: 'saved',
      x: cursor,
      w: Math.max(2, widthSvg - cursor),
      fill: 'var(--chart-neutral)',
      label: `Remaining net savings ${formatInr(savedPositive)}`,
    });
  }

  const isOverNetPool = cycle.net_saved_paise < 0;

  return (
    <div className="chart-block">
      <div className="chart-header">
        <div>
          <h2 className="chart-title">
            Monthly {formatInr(cycle.net_pool_paise)} allocation
          </h2>
          {cycle.total_additional_income_paise > 0 && (
            <p className="section-label num">
              Base {formatInr(cycle.base_net_pool_paise)} +{' '}
              {formatInr(cycle.total_additional_income_paise)} additional income (
              {formatInr(cycle.food_travel_income_paise)} food/travel,{' '}
              {formatInr(cycle.general_income_paise)} others)
            </p>
          )}
        </div>
        <div className="chart-legend">
          <span className="legend-item">
            <span className="legend-swatch legend-swatch--accent" />
            <span>Food & travel:</span>
            <strong className="num">{formatInr(cycle.food_travel_spent_paise)}</strong>
            <span>of {formatInr(cycle.food_travel_budget_paise)}</span>
          </span>
          <span className="legend-item">
            <span className="legend-swatch legend-swatch--step" />
            <span>Others pool:</span>
            <strong className="num">{formatInr(cycle.general_spent_paise)}</strong>
            <span>of {formatInr(cycle.general_budget_paise)}</span>
          </span>
          <span className="legend-item">
            <span
              className={`legend-swatch ${
                isOverNetPool ? 'legend-swatch--open' : 'legend-swatch--neutral'
              }`}
            />
            <span>{isOverNetPool ? 'Over net pool:' : 'Unspent / saved:'}</span>
            <strong className="num">{formatInr(cycle.net_saved_paise)}</strong>
          </span>
        </div>
      </div>

      <div className="svg-frame">
        <svg
          className="svg-chart"
          viewBox={`0 0 ${widthSvg} ${barHeight}`}
          role="img"
          aria-label={`Monthly pool breakdown: Food and travel ${formatInr(
            cycle.food_travel_spent_paise
          )}, Others ${formatInr(cycle.general_spent_paise)}, Net saved ${formatInr(
            cycle.net_saved_paise
          )}`}
        >
          <title>Monthly pool stacked horizontal bar</title>
          <rect
            x={0}
            y={0}
            width={widthSvg}
            height={barHeight}
            rx={2}
            fill="var(--surface-inset)"
          />
          {segments.map((seg) => (
            <rect
              key={seg.key}
              x={seg.x}
              y={0}
              width={Math.max(0, seg.w)}
              height={barHeight}
              rx={2}
              fill={isOverNetPool && seg.key !== 'saved' ? 'var(--color-accent-2)' : seg.fill}
            >
              <title>{seg.label}</title>
            </rect>
          ))}
        </svg>
      </div>
    </div>
  );
}
