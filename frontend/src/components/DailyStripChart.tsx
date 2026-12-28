import { useState } from 'react';
import type { CycleSummary, DailyPoint } from '../types/api';
import { formatBpsPercent, formatInr, formatShortDate } from '../lib/format';
import { MoneyFigure } from './MoneyFigure';

interface DailyStripChartProps {
  cycle: CycleSummary;
  dailyStrip: DailyPoint[];
}

export function DailyStripChart({ cycle, dailyStrip }: DailyStripChartProps) {
  const [selectedDay, setSelectedDay] = useState<DailyPoint | null>(null);

  const svgWidth = 860;
  const svgHeight = 236;
  const padLeft = 58;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 32;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;

  const rawPeak = dailyStrip.reduce(
    (acc, d) => Math.max(acc, d.spent_paise, d.effective_allowance_paise),
    15000
  );
  // Clean ceiling rounded to nearest INR 50 (5,000 paise)
  const stepPaise = 5000;
  const yMax = Math.max(15000, Math.ceil(rawPeak / stepPaise) * stepPaise);

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));

  const count = Math.max(1, dailyStrip.length);
  const slotWidth = plotWidth / count;
  const barWidth = Math.min(18, Math.max(6, slotWidth - 4));

  function yFor(paise: number): number {
    const clamped = Math.max(0, Math.min(yMax, paise));
    return padTop + plotHeight - (clamped / yMax) * plotHeight;
  }

  // Rolling allowance trajectory line across past + today
  const activePoints = dailyStrip.filter((d) => d.status !== 'future');
  const linePoints = (activePoints.length > 0 ? activePoints : dailyStrip)
    .map((d, idx) => {
      const cx = padLeft + idx * slotWidth + slotWidth / 2;
      const cy = yFor(d.effective_allowance_paise);
      return `${cx.toFixed(1)},${cy.toFixed(1)}`;
    })
    .join(' ');

  const focusDay =
    selectedDay ??
    dailyStrip.find((d) => d.status === 'today') ??
    dailyStrip[dailyStrip.length - 1] ??
    null;

  const isWeeklyMode = cycle.budget_mode === 'weekly_carry_forward';
  const weekStarts = isWeeklyMode
    ? dailyStrip
        .map((d, idx) => ({ d, idx }))
        .filter(({ d, idx }) => idx === 0 || d.week_index !== dailyStrip[idx - 1]?.week_index)
    : [];

  return (
    <section className="chart-block" aria-label="Daily food and travel pace">
      <div className="chart-header">
        <div>
          <h2 className="chart-title">
            {isWeeklyMode
              ? `Weekly carry-forward food & travel strip (${cycle.label})`
              : `30-day rolling food & travel strip (${cycle.label})`}
          </h2>
          {focusDay && (
            <p className="section-label num">
              {isWeeklyMode && focusDay.week_index ? `W${focusDay.week_index} · ` : ''}
              Day {focusDay.day_index} ({formatShortDate(focusDay.date)}): spent{' '}
              {formatInr(focusDay.spent_paise, true)} against{' '}
              {formatInr(focusDay.effective_allowance_paise, true)} allowance
              {isWeeklyMode
                ? ` (base ${formatInr(focusDay.base_daily_paise, true)} ${
                    focusDay.carry_in_paise >= 0 ? '+' : '−'
                  } ${formatInr(Math.abs(focusDay.carry_in_paise), true)} carry)`
                : ''}
              {focusDay.status === 'future' ? ' (upcoming)' : ''}
            </p>
          )}
        </div>

        <div className="chart-legend">
          <span className="legend-item">
            <span className="legend-swatch legend-swatch--accent" />
            <span>Within daily allowance</span>
          </span>
          <span className="legend-item">
            <span className="legend-swatch legend-swatch--open" />
            <span>Today or over allowance</span>
          </span>
          <span className="legend-item">
            <span className="legend-swatch legend-swatch--neutral" />
            <span>{isWeeklyMode ? 'Carry-forward allowance' : 'Rolling allowance curve'}</span>
          </span>
        </div>
      </div>

      <div className="svg-frame">
        <svg
          className="svg-chart"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          role="img"
          aria-label={`Daily food and travel spending strip for ${cycle.label}`}
        >
          <title>Daily food and travel spending vs rolling allowance</title>
          <defs>
            <pattern
              id="future-day-hatch"
              width="6"
              height="6"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="6"
                stroke="var(--chart-hatch)"
                strokeWidth="1.5"
              />
            </pattern>
          </defs>

          {/* 4 solid horizontal 1px gridlines + zero baseline (data-viz.md) */}
          {gridTicks.map((tick) => {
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

          {/* Weekly boundary dividers in weekly carry-forward mode */}
          {weekStarts.map(({ d, idx }) => {
            const boundaryX = padLeft + idx * slotWidth;
            return (
              <g key={`wk-${d.week_index}`}>
                {idx > 0 && (
                  <line
                    x1={boundaryX}
                    y1={padTop}
                    x2={boundaryX}
                    y2={padTop + plotHeight}
                    stroke="var(--color-rule)"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                )}
                <text
                  x={boundaryX + 4}
                  y={padTop - 6}
                  fill="var(--color-muted)"
                  fontSize="10"
                  className="num"
                >
                  W{d.week_index}
                </text>
              </g>
            );
          })}

          {/* Daily bars */}
          {dailyStrip.map((d, i) => {
            const x = padLeft + i * slotWidth + (slotWidth - barWidth) / 2;
            const cx = x + barWidth / 2;
            const baselineY = padTop + plotHeight;

            if (d.status === 'future') {
              const projY = yFor(d.effective_allowance_paise);
              const projH = Math.max(2, baselineY - projY);
              return (
                <g
                  key={d.date}
                  onMouseEnter={() => setSelectedDay(d)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={x}
                    y={projY}
                    width={barWidth}
                    height={projH}
                    rx={2}
                    fill="url(#future-day-hatch)"
                  >
                    <title>
                      Day {d.day_index} ({d.date}): projected allowance{' '}
                      {formatInr(d.effective_allowance_paise, true)}
                    </title>
                  </rect>
                  {(d.day_index === 1 || d.day_index % 5 === 0 || d.day_index === count) && (
                    <text
                      x={cx}
                      y={svgHeight - 10}
                      textAnchor="middle"
                      fill="var(--color-muted)"
                      fontSize="11"
                      className="num"
                    >
                      {d.day_index}
                    </text>
                  )}
                </g>
              );
            }

            const barTop = yFor(d.spent_paise);
            const barH = d.spent_paise > 0 ? Math.max(3, baselineY - barTop) : 0;
            const barColor =
              d.status === 'today' || d.is_over_allowance
                ? 'var(--color-accent-2)'
                : 'var(--color-accent)';

            return (
              <g
                key={d.date}
                onMouseEnter={() => setSelectedDay(d)}
                style={{ cursor: 'pointer' }}
              >
                {/* Hit area for easy hover */}
                <rect
                  x={padLeft + i * slotWidth}
                  y={padTop}
                  width={slotWidth}
                  height={plotHeight}
                  fill="transparent"
                >
                  <title>
                    Day {d.day_index} ({d.date}): spent {formatInr(d.spent_paise, true)} /
                    allowance {formatInr(d.effective_allowance_paise, true)}
                  </title>
                </rect>

                {barH > 0 && (
                  <rect
                    x={x}
                    y={baselineY - barH}
                    width={barWidth}
                    height={barH}
                    rx={2}
                    fill={barColor}
                  />
                )}

                {/* Dusk motif: flagged over-allowance day gets a 6px apricot marker above its bar */}
                {d.is_over_allowance && (
                  <circle
                    cx={cx}
                    cy={Math.max(padTop + 4, baselineY - barH - 7)}
                    r={3}
                    fill="var(--color-accent-2)"
                  />
                )}

                {(d.day_index === 1 || d.day_index % 5 === 0 || d.day_index === count) && (
                  <text
                    x={cx}
                    y={svgHeight - 10}
                    textAnchor="middle"
                    fill={d.status === 'today' ? 'var(--color-ink)' : 'var(--color-muted)'}
                    fontSize="11"
                    className="num"
                  >
                    {d.day_index}
                  </text>
                )}
              </g>
            );
          })}

          {/* 2px Rolling Allowance trajectory line */}
          {linePoints && (
            <polyline
              fill="none"
              stroke="var(--chart-neutral)"
              strokeWidth="2"
              points={linePoints}
            />
          )}
        </svg>
      </div>

      {/* Dusk's Ruled Tally of Four Figures underneath the strip */}
      <div className="ruled-tally">
        <div className="ruled-tally__item">
          <span className="ruled-tally__label">Food & travel spent</span>
          <span className="ruled-tally__value">
            <MoneyFigure paise={cycle.food_travel_spent_paise} />
          </span>
          <span className="ruled-tally__sub num">
            of {formatInr(cycle.food_travel_budget_paise)} target
          </span>
        </div>

        <div className="ruled-tally__item">
          <span className="ruled-tally__label">
            {cycle.food_travel_overrun_paise > 0
              ? 'Food & travel overrun'
              : 'Food & travel remaining'}
          </span>
          <span className="ruled-tally__value">
            <MoneyFigure
              paise={
                cycle.food_travel_overrun_paise > 0
                  ? -cycle.food_travel_overrun_paise
                  : cycle.food_travel_remaining_paise
              }
            />
          </span>
          <span className="ruled-tally__sub num">
            {isWeeklyMode
              ? `${formatInr(cycle.weekly_food_travel_budget_paise)}/week · 4 balanced weeks`
              : `Base pace ${formatInr(cycle.base_daily_allowance_paise)}/day (${cycle.nominal_days}d)`}
          </span>
        </div>

        <div className="ruled-tally__item">
          <span className="ruled-tally__label">General pool left</span>
          <span className="ruled-tally__value">
            <MoneyFigure paise={cycle.general_effective_remaining_paise} />
          </span>
          <span className="ruled-tally__sub num">
            {cycle.food_travel_overrun_paise > 0
              ? `After ${formatInr(cycle.food_travel_overrun_paise)} spillover`
              : `${formatInr(cycle.general_spent_paise)} spent of ${formatInr(
                  cycle.general_budget_paise
                )}`}
          </span>
        </div>

        <div className="ruled-tally__item">
          <span className="ruled-tally__label">Net saved this month</span>
          <span className="ruled-tally__value">
            <MoneyFigure paise={cycle.net_saved_paise} />
          </span>
          <span className="ruled-tally__sub num">
            {formatBpsPercent(cycle.savings_rate_bps)} of {formatInr(cycle.net_pool_paise)}
          </span>
        </div>
      </div>
    </section>
  );
}
