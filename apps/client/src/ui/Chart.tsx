import type { ChartPoint, ComparisonResponse } from '@stock-compare/core/comparison-api';
import type { CivilDate } from '@stock-compare/core/dates';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';
import {
  createScales,
  dateMs,
  downsample,
  type Frame,
  linePath,
  nearestDateIndex,
  xTicks,
  yAxis,
  type YScale,
} from '../lib/chart-geometry';
import { modes, type ChartMode, principal, axisLabel } from '../lib/chart-mode';
import { formatDate } from '../lib/format';
import { Button } from './controls';
import { colors, seriesStyle, space } from './theme';

interface ChartProps {
  result: ComparisonResponse;
  series: ComparisonResponse['series'];
  mode: ChartMode;
  formatValue: (value: number) => string;
  width: number;
  fit?: boolean;
  scale: YScale;
}

/**
 * Comparison lines with interactive point inspection (hover, touch,
 * and keyboard stepping). Drawn from the response's renderer-independent
 * points; the table below lists the same values.
 */
export function Chart({
  result,
  width,
  fit = false,
  scale,
  series: plotted,
  mode,
  formatValue,
}: ChartProps) {
  const base = mode === 'price' ? null : mode === 'growth' ? principal : 100;
  const height = Math.round(Math.min(420, Math.max(240, width * 0.55)));
  const frame: Frame = { width, height, left: 70, right: 12, top: 12, bottom: 28 };
  const plotLeft = frame.left;
  const plotRight = width - frame.right;
  const plotBottom = height - frame.bottom;
  const plotWidth = Math.max(1, plotRight - plotLeft);

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  // Clear stale selection when the result changes.
  useEffect(() => {
    setSelectedIndex(null);
  }, [result]);

  const drawing = useMemo(() => {
    const target = Math.max(100, Math.round(width * 1.5));
    const series = plotted.map((s) => downsample(s.points, target));
    const all = series.flat();
    if (all.length === 0) return undefined;
    const values = all.map((p) => p.value);
    const times = all.map((p) => dateMs(p.date));
    const minMs = Math.min(...times);
    const maxMs = Math.max(...times);
    const first = all.reduce((a, p) => (p.date < a ? p.date : a), all[0]?.date ?? '');
    const last = all.reduce((a, p) => (p.date > a ? p.date : a), all[0]?.date ?? '');
    const y = yAxis(Math.min(...values), Math.max(...values), scale, base, fit);
    const scales = createScales(frame, [minMs, maxMs], y.domain, scale);
    return {
      first,
      last,
      minMs,
      maxMs,
      y,
      scales,
      x: xTicks(first, last, Math.max(2, Math.floor(width / 90))),
      paths: series.map((points) => ({
        main: linePath(points, scales, false),
        tail: linePath(points, scales, true),
      })),
    };
    // frame is derived from width and height only.
  }, [plotted, width, height, scale, base, fit]);

  // Sorted observation dates and fast per-series lookups built once per result.
  const lookup = useMemo(() => {
    const dateSet = new Set<CivilDate>();
    const maps: Map<CivilDate, ChartPoint>[] = plotted.map((s) => {
      const m = new Map<CivilDate, ChartPoint>();
      for (const p of s.points) {
        dateSet.add(p.date);
        m.set(p.date, p);
      }
      return m;
    });
    const dates = [...dateSet].sort();
    const times = dates.map(dateMs);
    return { dates, times, maps };
  }, [plotted]);

  const selectAtX = useCallback(
    (localX: number) => {
      if (!drawing || lookup.times.length === 0) return;
      const clamped = Math.max(0, Math.min(plotWidth, localX - plotLeft));
      const fraction = clamped / plotWidth;
      const targetMs = drawing.minMs + fraction * (drawing.maxMs - drawing.minMs);
      const idx = nearestDateIndex(lookup.times, targetMs);
      if (idx >= 0) setSelectedIndex(idx);
    },
    [drawing, lookup.times, plotLeft, plotWidth],
  );

  const stepSelection = useCallback(
    (delta: number) => {
      const maxIdx = lookup.dates.length - 1;
      if (maxIdx < 0) return;
      setSelectedIndex((prev) => {
        if (prev === null) return delta < 0 ? maxIdx : 0;
        return Math.max(0, Math.min(maxIdx, prev + delta));
      });
    },
    [lookup.dates.length],
  );

  if (!drawing) {
    return (
      <View style={[styles.empty, { height }]}>
        <Text style={styles.emptyText}>No observations to plot for this range.</Text>
      </View>
    );
  }

  const { scales, y, x, paths, first, last } = drawing;
  const names = result.series.map((s) => s.listing.symbol).join(', ');
  const activeDate = selectedIndex !== null ? lookup.dates[selectedIndex] : undefined;
  const activeTime = selectedIndex !== null ? lookup.times[selectedIndex] : undefined;
  const activeX = activeTime !== undefined ? scales.x(activeTime) : undefined;

  const activeRows = activeDate
    ? result.series.map((s, i) => {
        const pt = lookup.maps[i]?.get(activeDate);
        return { series: s, index: i, point: pt };
      })
    : [];

  const liveAnnouncement = activeDate
    ? `${modes[mode]} ${result.basis.currency}, ${formatDate(activeDate)}: ${activeRows
        .map((r) =>
          r.point
            ? `${r.series.listing.symbol} ${formatValue(r.point.value)}`
            : `${r.series.listing.symbol} no observation`,
        )
        .join(', ')}`
    : undefined;

  const webPointerProps =
    Platform.OS === 'web'
      ? {
          tabIndex: 0,
          onPointerMove: (e: { nativeEvent: { locationX?: number; offsetX?: number } }) => {
            const lx = e.nativeEvent.locationX ?? e.nativeEvent.offsetX;
            if (typeof lx === 'number') selectAtX(lx);
          },
          onPointerDown: (e: { nativeEvent: { locationX?: number; offsetX?: number } }) => {
            const lx = e.nativeEvent.locationX ?? e.nativeEvent.offsetX;
            if (typeof lx === 'number') selectAtX(lx);
          },
          onKeyDown: (e: { key: string; preventDefault: () => void }) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              stepSelection(-1);
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              stepSelection(1);
            } else if (e.key === 'Home') {
              e.preventDefault();
              setSelectedIndex(lookup.dates.length > 0 ? 0 : null);
            } else if (e.key === 'End') {
              e.preventDefault();
              setSelectedIndex(lookup.dates.length > 0 ? lookup.dates.length - 1 : null);
            } else if (e.key === 'Escape') {
              setSelectedIndex(null);
            }
          },
        }
      : {};

  return (
    <View style={styles.container}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${modes[mode]} chart, ${result.basis.label}, for ${names}, ${formatDate(first)} to ${formatDate(last)}. Hover, touch, or use arrow keys or the step buttons below to inspect values at any date.`}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => selectAtX(e.nativeEvent.locationX)}
        onResponderMove={(e) => selectAtX(e.nativeEvent.locationX)}
        {...(webPointerProps as Record<string, unknown>)}
      >
        <Svg width={width} height={height}>
          <G>
            {y.ticks.map((tick) => {
              const ty = scales.y(tick.value);
              const isBase = tick.value === base;
              return (
                <G key={`y${tick.value}`}>
                  <Line
                    x1={plotLeft}
                    x2={plotRight}
                    y1={ty}
                    y2={ty}
                    stroke={isBase ? colors.muted : colors.grid}
                    strokeWidth={isBase ? 1.5 : 1}
                    strokeDasharray={isBase ? '4 3' : undefined}
                  />
                  <SvgText
                    x={plotLeft - 6}
                    y={ty + 4}
                    fontSize={11}
                    fill={colors.muted}
                    textAnchor="end"
                  >
                    {axisLabel(tick.value, mode)}
                  </SvgText>
                </G>
              );
            })}
            {x.map((tick) => {
              const tx = scales.x(tick.value);
              if (tx < plotLeft || tx > plotRight) return null;
              return (
                <G key={`x${tick.value}`}>
                  <Line x1={tx} x2={tx} y1={frame.top} y2={plotBottom} stroke={colors.grid} />
                  <SvgText
                    x={tx}
                    y={plotBottom + 16}
                    fontSize={11}
                    fill={colors.muted}
                    textAnchor="middle"
                  >
                    {tick.label}
                  </SvgText>
                </G>
              );
            })}
            {paths.map((path, i) => {
              const style = seriesStyle(i);
              return (
                <G key={result.series[i]?.listing.id ?? i}>
                  <Path
                    d={path.main}
                    stroke={style.color}
                    strokeWidth={2}
                    strokeDasharray={style.dash}
                    fill="none"
                  />
                  {path.tail ? (
                    <Path
                      d={path.tail}
                      stroke={style.color}
                      strokeWidth={1.5}
                      strokeOpacity={0.45}
                      strokeDasharray={style.dash}
                      fill="none"
                    />
                  ) : null}
                </G>
              );
            })}
            {activeX !== undefined ? (
              <G>
                <Line
                  x1={activeX}
                  x2={activeX}
                  y1={frame.top}
                  y2={plotBottom}
                  stroke={colors.text}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                {activeRows.map((row) => {
                  if (!row.point) return null;
                  const style = seriesStyle(row.index);
                  return (
                    <Circle
                      key={row.series.listing.id}
                      cx={activeX}
                      cy={scales.y(row.point.value)}
                      r={5}
                      fill={style.color}
                      stroke={colors.surface}
                      strokeWidth={2}
                    />
                  );
                })}
              </G>
            ) : null}
          </G>
        </Svg>
      </View>

      <View style={styles.inspectorBar}>
        <Button
          label="← Prev"
          accessibilityLabel="Inspect previous observation date"
          disabled={lookup.dates.length === 0 || selectedIndex === 0}
          onPress={() => stepSelection(-1)}
        />
        <Button
          label="Next →"
          accessibilityLabel="Inspect next observation date"
          disabled={
            lookup.dates.length === 0 ||
            (selectedIndex !== null && selectedIndex >= lookup.dates.length - 1)
          }
          onPress={() => stepSelection(1)}
        />
        <Button
          label="Latest"
          accessibilityLabel="Inspect latest observation date"
          disabled={lookup.dates.length === 0}
          onPress={() => setSelectedIndex(lookup.dates.length - 1)}
        />
        {selectedIndex !== null ? (
          <Button
            label="Clear"
            accessibilityLabel="Clear selected chart point"
            onPress={() => setSelectedIndex(null)}
          />
        ) : null}
      </View>

      <View
        style={styles.readout}
        accessibilityLiveRegion="polite"
        accessibilityLabel={
          liveAnnouncement ?? 'No point selected. Hover, tap, or step to inspect values.'
        }
      >
        {activeDate ? (
          <>
            <Text style={styles.readoutDate}>
              {formatDate(activeDate)} · {modes[mode]} {result.basis.currency}
            </Text>
            <View style={styles.readoutRows}>
              {activeRows.map((row) => {
                const style = seriesStyle(row.index);
                return (
                  <View key={row.series.listing.id} style={styles.readoutItem}>
                    <Svg width={20} height={8}>
                      <Line
                        x1={0}
                        x2={20}
                        y1={4}
                        y2={4}
                        stroke={style.color}
                        strokeWidth={3}
                        strokeDasharray={style.dash}
                      />
                    </Svg>
                    <Text style={styles.readoutSymbol}>{row.series.listing.symbol}</Text>
                    <Text style={styles.readoutValue}>
                      {row.point ? formatValue(row.point.value) : '—'}
                      {row.point && mode !== 'price' && row.series.coverage.anchorDate
                        ? ' from ' + formatDate(row.series.coverage.anchorDate)
                        : ''}
                    </Text>
                  </View>
                );
              })}
            </View>
          </>
        ) : (
          <Text style={styles.caption}>
            Hover, drag, or use Prev/Next (or arrow keys) to inspect exact values at any date.
          </Text>
        )}
      </View>

      <View style={styles.legend}>
        {result.series.map((s, i) => {
          const style = seriesStyle(i);
          return (
            <View key={s.listing.id} style={styles.legendItem}>
              <Svg width={28} height={10}>
                <Line
                  x1={0}
                  x2={28}
                  y1={5}
                  y2={5}
                  stroke={style.color}
                  strokeWidth={3}
                  strokeDasharray={style.dash}
                />
              </Svg>
              <Text style={styles.legendText}>
                {s.listing.symbol} ({style.name})
              </Text>
            </View>
          );
        })}
      </View>
      {result.window ? (
        <Text style={styles.caption}>
          Faded lines continue past the common end ({formatDate(result.window.commonEnd)}).{' '}
          {base !== null ? 'Starting value: ' + formatValue(base) + '.' : ''}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: space.sm },
  empty: { alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: colors.muted, fontSize: 15 },
  inspectorBar: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  readout: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.readOnlyBg,
    borderRadius: 8,
    padding: space.md,
    gap: space.xs,
  },
  readoutDate: { color: colors.text, fontSize: 15, fontWeight: '700' },
  readoutRows: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  readoutItem: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: space.xs },
  readoutSymbol: { color: colors.text, fontSize: 14, fontWeight: '700' },
  readoutValue: { flexShrink: 1, color: colors.text, fontSize: 14, fontVariant: ['tabular-nums'] },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { color: colors.text, fontSize: 14 },
  caption: { color: colors.muted, fontSize: 13 },
});
