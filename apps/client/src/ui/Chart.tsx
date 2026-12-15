import type { ComparisonResponse } from '@stock-compare/core/comparison-api';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { G, Line, Path, Text as SvgText } from 'react-native-svg';
import {
  createScales,
  dateMs,
  downsample,
  type Frame,
  linePath,
  xTicks,
  yAxis,
  type YScale,
} from '../lib/chart-geometry';
import { formatDate } from '../lib/format';
import { colors, seriesStyle } from './theme';

interface ChartProps {
  result: ComparisonResponse;
  width: number;
  scale: YScale;
}

/**
 * Base-100 total-return lines. Drawn from the response's renderer-independent
 * points; the table shows the same values for screen-reader and exact use.
 */
export function Chart({ result, width, scale }: ChartProps) {
  const height = Math.round(Math.min(420, Math.max(240, width * 0.55)));
  const frame: Frame = { width, height, left: 48, right: 12, top: 12, bottom: 28 };

  const drawing = useMemo(() => {
    const target = Math.max(100, Math.round(width * 1.5));
    const series = result.series.map((s) => downsample(s.points, target));
    const all = series.flat();
    if (all.length === 0) return undefined;
    const values = all.map((p) => p.value);
    const times = all.map((p) => dateMs(p.date));
    const first = all.reduce((a, p) => (p.date < a ? p.date : a), all[0]?.date ?? '');
    const last = all.reduce((a, p) => (p.date > a ? p.date : a), all[0]?.date ?? '');
    const y = yAxis(Math.min(...values), Math.max(...values), scale);
    const scales = createScales(frame, [Math.min(...times), Math.max(...times)], y.domain, scale);
    return {
      first,
      last,
      y,
      scales,
      x: xTicks(first, last, Math.max(2, Math.floor(width / 90))),
      paths: series.map((points) => ({
        main: linePath(points, scales, false),
        tail: linePath(points, scales, true),
      })),
    };
    // frame is derived from width and height only.
  }, [result, width, height, scale]);

  if (!drawing) {
    return (
      <View style={[styles.empty, { height }]}>
        <Text style={styles.emptyText}>No observations to plot for this range.</Text>
      </View>
    );
  }

  const { scales, y, x, paths, first, last } = drawing;
  const plotLeft = frame.left;
  const plotRight = width - frame.right;
  const plotBottom = height - frame.bottom;
  const names = result.series.map((s) => s.listing.symbol).join(', ');

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Total-return index chart, base 100, ${result.basis.label}, for ${names}, ${formatDate(first)} to ${formatDate(last)}. The table below lists every value.`}
    >
      <Svg width={width} height={height}>
        <G>
          {y.ticks.map((tick) => {
            const ty = scales.y(tick.value);
            const isBase = tick.value === 100;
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
                  {tick.label}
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
        </G>
      </Svg>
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
          Faded lines continue past the common end ({formatDate(result.window.commonEnd)}). The
          dashed grey line marks the base of 100.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: colors.muted, fontSize: 15 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { color: colors.text, fontSize: 14 },
  caption: { color: colors.muted, fontSize: 13, marginTop: 6 },
});
