import type {
  ComparisonMode,
  ComparisonResponse,
  ComparisonWarning,
} from '@stock-compare/core/comparison-api';
import { usEquityCalendar } from '@stock-compare/core/calendar';
import { focusComparison, sharedSessions, returnBreakdown } from '@stock-compare/core/comparison';
import { chooseRange, moveRange, type Selection } from './lib/selection';
import { maxListingsPerComparison } from '@stock-compare/core/comparison-api';
import type { Budget, ErrorResponse } from '@stock-compare/core/errors';
import { type BaseCurrency, baseCurrencies, ecbStartFor } from '@stock-compare/core/fx';
import { instrumentTypeLabels, type Listing } from '@stock-compare/core/listings-api';
import { productName } from '@stock-compare/core/product';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { type ApiResult, compare, getListing, getStatus, searchListings } from './api';
import { commonOverlapStart, type YScale } from './lib/chart-geometry';
import {
  formatDate,
  formatMonth,
  formatPercent,
  maxRangeStart,
  presetStart,
  type RangePreset,
  rangePresets,
  today,
} from './lib/format';
import { modes, type ChartMode, plotSeries, valueFormatter, principal } from './lib/chart-mode';
import { buildTableRows, cellReasonLabels } from './lib/table';
import { parseShareState, toShareParams } from './lib/url-state';
import { Chart } from './ui/Chart';
import { Button, Chip, ChipGroup, Notice, SectionTitle } from './ui/controls';
import { colors, minTouch, seriesStyle, space } from './ui/theme';

type Load =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'done'; result: ComparisonResponse }
  | { state: 'failed'; message: string; budget?: Budget };

const tablePage = 60;

export default function CompareScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, 1040) - space.lg * 2;

  const [selected, setSelected] = useState<Listing[]>([]);
  const [preset, setPreset] = useState<RangePreset | undefined>('5Y');
  const [to, setTo] = useState(today());
  const [from, setFrom] = useState(presetStart('5Y', today()));
  const [mode, setMode] = useState<ComparisonMode>('common-start');
  const [currency, setCurrency] = useState<BaseCurrency>('USD');
  const [scale, setScale] = useState<YScale>('linear');
  const [load, setLoad] = useState<Load>({ state: 'idle' });
  const [budget, setBudget] = useState<Budget | undefined>();
  const [configured, setConfigured] = useState<boolean | undefined>();
  const [linkProblem, setLinkProblem] = useState<string[] | undefined>();
  const restored = useRef(false);
  const controller = useRef<AbortController | undefined>(undefined);

  // Restore a shared comparison once, validating it like the API does.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const parsed = parseShareState(params);
    if (parsed.kind === 'invalid') {
      setLinkProblem(parsed.fields);
      return;
    }
    if (parsed.kind !== 'valid') return;
    const { request } = parsed;
    setFrom(request.from);
    setTo(request.to);
    setPreset(undefined);
    setMode(request.mode);
    setCurrency(request.currency);
    Promise.all(request.listingIds.map((id) => getListing(id)))
      .then(async (results) => {
        const listings = results.flatMap((r) => (r.ok ? [r.data] : []));
        if (listings.length !== results.length) setLinkProblem(['ids']);
        setSelected(listings);
        if (listings.length > 0) {
          await run(listings, request.from, request.to, request.mode, request.currency);
        }
      })
      .catch(() => setLinkProblem(['ids']));
  }, []);

  useEffect(() => {
    void getStatus()
      .then((status) => {
        if (!status.ok) return;
        setConfigured(status.data.priceProvider.configured);
        setBudget(status.data.priceProvider.budget);
      })
      .catch(() => undefined);
  }, []);

  const run = useCallback(
    async (
      listings: readonly Listing[],
      start: string,
      end: string,
      m: ComparisonMode,
      ccy: BaseCurrency,
    ) => {
      controller.current?.abort();
      const abort = new AbortController();
      controller.current = abort;
      const request = {
        listingIds: listings.map((l) => l.id),
        from: start,
        to: end,
        mode: m,
        currency: ccy,
      };
      router.setParams({ ...toShareParams(request) });
      setLoad({ state: 'loading' });
      let result: ApiResult<ComparisonResponse>;
      try {
        result = await compare(request, abort.signal);
      } catch {
        return; // Superseded by a newer request.
      }
      if (result.ok) {
        setBudget(result.data.budget);
        if (m === 'common-overlap') {
          const detected =
            commonOverlapStart(result.data.series.map((s) => s.coverage.firstDate)) ??
            result.data.window?.commonStart;
          if (detected) {
            setFrom(detected);
            setPreset(undefined);
            router.setParams({ ...toShareParams({ ...request, from: detected }) });
          }
        }
        setLoad({ state: 'done', result: result.data });
      } else {
        const error = typeof result.error === 'string' ? undefined : result.error;
        if (error?.budget) setBudget(error.budget);
        setLoad({
          state: 'failed',
          message: describeError(
            result.error,
            'retryAfterSeconds' in result ? result.retryAfterSeconds : undefined,
          ),
          budget: error?.budget,
        });
      }
    },
    [router],
  );

  const choosePreset = (p: RangePreset) => {
    const end = today();
    setPreset(p);
    setTo(end);
    setFrom(presetStart(p, end));
  };

  const isOverlap = mode === 'common-overlap';
  const result = load.state === 'done' ? load.result : undefined;
  const resultMatchesSelection =
    result !== undefined &&
    result.request.currency === currency &&
    result.request.mode === 'common-overlap' &&
    selected.length > 0 &&
    result.series.length === selected.length &&
    selected.every((l) => result.series.some((s) => s.listing.id === l.id));
  const overlapFrom =
    resultMatchesSelection && result
      ? (commonOverlapStart(result.series.map((s) => s.coverage.firstDate)) ??
        result.window?.commonStart)
      : undefined;
  const effectiveFrom = isOverlap ? maxRangeStart : from;
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const fromValid = isOverlap || datePattern.test(from);
  const toValid = datePattern.test(to);
  const dateOrderInvalid = fromValid && toValid && effectiveFrom > to;

  const canCompare =
    selected.length > 0 &&
    load.state !== 'loading' &&
    configured !== false &&
    fromValid &&
    toValid &&
    !dateOrderInvalid;

  return (
    <SafeAreaView style={styles.screen}>
      <Stack.Screen options={{ title: productName }} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={[styles.content, { maxWidth: 1040 }]}>
          <View>
            <Text accessibilityRole="header" style={styles.title}>
              {productName}
            </Text>
            <Text style={styles.body}>
              Compare total return (adjusted for splits and dividends) of U.S.-listed stocks and
              ADRs against benchmark ETFs.
            </Text>
          </View>

          {linkProblem ? (
            <Notice tone="error">
              {`This link has values the app cannot use (${linkProblem.join(', ')}). Nothing was changed for you; pick listings below.`}
            </Notice>
          ) : null}
          {configured === false ? (
            <Notice>
              The price provider is not configured on this server, so comparisons are unavailable.
            </Notice>
          ) : null}

          <ListingPicker
            selected={selected}
            onAdd={(listing) =>
              setSelected((s) => (s.some((x) => x.id === listing.id) ? s : [...s, listing]))
            }
            onRemove={(id) => setSelected((s) => s.filter((x) => x.id !== id))}
          />

          <View style={styles.card}>
            <SectionTitle>Range and basis</SectionTitle>
            <ChipGroup label="Date range">
              {rangePresets.map((p) => (
                <Chip
                  key={p}
                  label={p}
                  selected={!isOverlap && preset === p}
                  disabled={isOverlap}
                  onPress={() => choosePreset(p)}
                />
              ))}
            </ChipGroup>
            <View style={styles.row}>
              <DateField
                label="From"
                value={isOverlap ? (overlapFrom ?? '') : from}
                placeholder={isOverlap ? 'Auto (latest start)' : 'YYYY-MM-DD'}
                readOnly={isOverlap}
                helperText={
                  isOverlap
                    ? overlapFrom
                      ? 'Locked to the first date with shared coverage.'
                      : 'Set automatically after comparing using the latest start date of all selected stocks.'
                    : undefined
                }
                onChange={(v) => (setFrom(v), setPreset(undefined))}
              />
              <DateField label="To" value={to} onChange={(v) => (setTo(v), setPreset(undefined))} />
            </View>
            {dateOrderInvalid ? (
              <Notice tone="error">From date must be on or before To date.</Notice>
            ) : null}
            <Text style={styles.label}>Start each line</Text>
            <ChipGroup label="Comparison mode">
              <Chip
                label="Common start"
                selected={mode === 'common-start'}
                onPress={() => setMode('common-start')}
                accessibilityLabel="Common start: compare from the first shared date"
              />
              <Chip
                label="Common overlap"
                selected={mode === 'common-overlap'}
                onPress={() => setMode('common-overlap')}
                accessibilityLabel="Common overlap: only dates every listing traded"
              />
            </ChipGroup>
            <Text style={styles.label}>Currency</Text>
            <ChipGroup label="Base currency">
              {baseCurrencies.map((c) => (
                <Chip
                  key={c}
                  label={c === 'USD' ? 'USD (as traded)' : c}
                  selected={currency === c}
                  onPress={() => setCurrency(c)}
                />
              ))}
            </ChipGroup>
            <Button
              label={load.state === 'loading' ? 'Comparing…' : 'Compare'}
              variant="primary"
              disabled={!canCompare}
              onPress={() => {
                void run(selected, effectiveFrom, to, mode, currency).catch(() => {
                  setLoad({ state: 'failed', message: 'Unable to compare. Please try again.' });
                });
              }}
            />
            <BudgetLine budget={budget} listings={selected.length} />
          </View>

          {load.state === 'loading' ? (
            <View style={styles.loading} accessibilityLiveRegion="polite">
              <ActivityIndicator color={colors.accent} />
              <Text style={styles.body}>Fetching prices…</Text>
            </View>
          ) : null}
          {load.state === 'failed' ? <Notice tone="error">{load.message}</Notice> : null}

          {result ? (
            <Results
              result={result}
              width={contentWidth - space.lg * 2}
              scale={scale}
              onScale={setScale}
            />
          ) : null}

          <Text style={styles.footer}>
            For analysis only. No trading or investment advice. Past performance does not predict
            future results.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function ListingPicker({
  selected,
  onAdd,
  onRemove,
}: {
  selected: readonly Listing[];
  onAdd: (listing: Listing) => void;
  onRemove: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<Listing[]>([]);
  const [failed, setFailed] = useState(false);
  const [benchmarks, setBenchmarks] = useState<Listing[]>([]);
  useEffect(() => {
    const abort = new AbortController();
    void searchListings({ q: 'benchmark' }, abort.signal)
      .then((response) => {
        if (response.ok)
          setBenchmarks(response.data.listings.filter((l) => l.instrumentType === 'benchmark_etf'));
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, []);
  const full = selected.length >= maxListingsPerComparison;

  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(() => {
      searchListings({ q: query }, abort.signal)
        .then((r) => {
          setFailed(!r.ok);
          setMatches(r.ok ? r.data.listings : []);
        })
        .catch(() => undefined);
    }, 200);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [query]);

  return (
    <View style={styles.card}>
      <SectionTitle>Listings</SectionTitle>
      {selected.length > 0 ? (
        <View style={styles.wrap}>
          {selected.map((l, i) => (
            <View
              key={l.id}
              style={[styles.selectedChip, { borderLeftColor: seriesStyle(i).color }]}
            >
              <Button
                label={`${l.symbol} ✕`}
                accessibilityLabel={`Remove ${l.symbol}, ${l.name}`}
                onPress={() => onRemove(l.id)}
              />
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.body}>Add up to {maxListingsPerComparison} listings.</Text>
      )}
      {benchmarks.length > 0 && (
        <View style={styles.benchmarkPanel}>
          <Text style={styles.label}>Benchmark ETFs</Text>
          <Text style={styles.muted}>
            Add a tracker, then select Compare. The latest listing start sets the shared period. ETF
            returns include fund costs.
          </Text>
          <View style={styles.wrap}>
            {benchmarks.map((b) => {
              if (b.evidence.source !== 'fund_issuer') return null;
              const added = selected.some((l) => l.id === b.id);
              return (
                <Button
                  key={b.id}
                  label={
                    (added ? '✓ ' : '+ ') +
                    b.evidence.index +
                    ' · ' +
                    b.symbol +
                    ' (' +
                    b.evidence.availableFrom.slice(0, 4) +
                    ')'
                  }
                  variant={added ? 'primary' : 'secondary'}
                  disabled={!added && full}
                  onPress={() => (added ? onRemove(b.id) : onAdd(b))}
                />
              );
            })}
          </View>
        </View>
      )}
      <TextInput
        accessibilityLabel="Search by ticker or company name"
        placeholder="Search ticker or company"
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="characters"
        autoCorrect={false}
        style={styles.input}
      />
      {failed ? (
        <Notice tone="error">Search is unavailable. Check that the API is running.</Notice>
      ) : null}
      <View accessibilityRole="list">
        {matches.slice(0, 8).map((l) => {
          const added = selected.some((s) => s.id === l.id);
          return (
            <View key={l.id} style={styles.match}>
              <View style={styles.matchText}>
                <Text style={styles.matchSymbol}>
                  {l.symbol} <Text style={styles.muted}>· {l.exchangeName}</Text>
                </Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {l.name} · {instrumentTypeLabels[l.instrumentType]}
                </Text>
              </View>
              <Button
                label={added ? 'Added' : 'Add'}
                accessibilityLabel={added ? `${l.symbol} added` : `Add ${l.symbol}, ${l.name}`}
                disabled={added || full}
                onPress={() => onAdd(l)}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}

function DateField({
  label,
  value,
  onChange,
  readOnly = false,
  placeholder = 'YYYY-MM-DD',
  helperText,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  readOnly?: boolean;
  placeholder?: string;
  helperText?: string;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const valid = readOnly || /^\d{4}-\d{2}-\d{2}$/.test(text);
  return (
    <View style={styles.dateField}>
      <Text style={styles.label}>
        {label}
        {readOnly ? <Text style={styles.muted}> (auto, locked)</Text> : null}
      </Text>
      <TextInput
        accessibilityLabel={
          readOnly
            ? `${label} date, automatically locked to latest common start`
            : `${label} date, year-month-day`
        }
        accessibilityState={{ disabled: readOnly }}
        editable={!readOnly}
        value={text}
        onChangeText={(t) => {
          if (readOnly) return;
          setText(t);
          onChange(t);
        }}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={[styles.input, readOnly && styles.inputReadOnly, !valid && styles.inputInvalid]}
        maxLength={10}
      />
      {!valid ? <Text style={styles.errorText}>Use YYYY-MM-DD format.</Text> : null}
      {helperText ? <Text style={styles.muted}>{helperText}</Text> : null}
    </View>
  );
}

function RangeControls({
  dates,
  selection,
  change,
}: {
  dates: string[];
  selection: Selection | null;
  change: (s: Selection | null) => void;
}) {
  const current = selection ?? { left: 0, right: dates.length - 1 };
  const start = dates[current.left] ?? '';
  const end = dates[current.right] ?? '';
  const [custom, setCustom] = useState(false);
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(end);
  const valid = custom ? chooseRange(dates, from, to) : null;
  const apply = (next: Selection | null) => {
    setCustom(false);
    change(next?.left === 0 && next.right === dates.length - 1 ? null : next);
  };
  return (
    <View style={styles.benchmarkPanel}>
      <Text style={styles.label}>
        Chart range · {formatDate(start)} – {formatDate(end)}
      </Text>
      <View style={styles.wrap}>
        <Button
          label="＋ Zoom in"
          disabled={current.right - current.left < 2}
          onPress={() => apply(moveRange(current, dates.length, 'in'))}
        />
        <Button
          label="− Zoom out"
          disabled={!selection}
          onPress={() => apply(moveRange(current, dates.length, 'out'))}
        />
        {selection && (
          <>
            <Button
              label="← Earlier"
              disabled={current.left === 0}
              onPress={() => apply(moveRange(current, dates.length, 'earlier'))}
            />
            <Button
              label="Later →"
              disabled={current.right === dates.length - 1}
              onPress={() => apply(moveRange(current, dates.length, 'later'))}
            />
          </>
        )}
        <Button
          label={custom ? 'Cancel' : 'Select dates'}
          onPress={() => {
            setFrom(start);
            setTo(end);
            setCustom(!custom);
          }}
        />
        <Button label="Reset" disabled={!selection && !custom} onPress={() => apply(null)} />
      </View>
      {custom && (
        <>
          <View style={styles.row}>
            <DateField label="Chart from" value={from} onChange={setFrom} />
            <DateField label="Chart to" value={to} onChange={setTo} />
          </View>
          <Text style={styles.muted}>
            Choose at least two shared trading days between {dates[0]} and {dates.at(-1)}.
            Non-trading dates move inward.
          </Text>
          <Button
            variant="primary"
            label="Apply dates"
            disabled={!valid}
            onPress={() => valid && apply(valid)}
          />
        </>
      )}
      <Text style={styles.muted}>
        Zoom in on the latest half or choose dates. Returns, metrics and the table update without
        fetching more prices. Shared links retain the original range.
      </Text>
    </View>
  );
}

function BudgetLine({ budget, listings }: { budget: Budget | undefined; listings: number }) {
  if (!budget) return null;
  const reset = budget.resetsAt
    ? ` Next request frees up at ${new Date(budget.resetsAt).toLocaleTimeString()}.`
    : '';
  return (
    <Text style={styles.muted}>
      {`This comparison uses ${listings} provider request${listings === 1 ? '' : 's'}. Remaining: ${budget.hourRemaining} this hour, ${budget.dayRemaining} today.${reset}`}
    </Text>
  );
}

function Results({
  result: source,
  width,
  scale,
  onScale,
}: {
  result: ComparisonResponse;
  width: number;
  scale: YScale;
  onScale: (s: YScale) => void;
}) {
  const dates = useMemo(() => sharedSessions(source.series), [source]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const result = useMemo(
    () =>
      selection
        ? focusComparison(source, dates[selection.left], dates[selection.right], usEquityCalendar)
        : source,
    [source, selection, dates],
  );
  const benchmarks = result.series.filter((s) => s.listing.instrumentType === 'benchmark_etf');
  const money = useMemo(
    () => valueFormatter('growth', result.basis.currency),
    [result.basis.currency],
  );
  const [rows, setRows] = useState(tablePage);
  const [linkError, setLinkError] = useState(false);
  const [selectedMode, setMode] = useState<ChartMode>('return');
  const hasPrices = useMemo(
    () => result.series.every((s) => s.points.every((p) => p.close !== undefined)),
    [result],
  );
  const mode = selectedMode === 'price' && !hasPrices ? 'return' : selectedMode;
  const series = useMemo(() => plotSeries(result.series, mode), [result, mode]);
  const formatValue = useMemo(() => valueFormatter(mode, result.basis.currency), [mode, result]);
  const table = useMemo(() => buildTableRows(series).reverse(), [series]);
  const symbols = new Map(result.series.map((s) => [s.listing.id, s.listing.symbol]));

  return (
    <>
      <View style={styles.card}>
        <SectionTitle>{modes[mode]}</SectionTitle>
        <ChipGroup label="Chart mode">
          {(Object.keys(modes) as ChartMode[]).map((key) => (
            <Chip
              key={key}
              label={modes[key]}
              selected={key === mode}
              disabled={key === 'price' && !hasPrices}
              onPress={() => setMode(key)}
            />
          ))}
        </ChipGroup>
        {!hasPrices ? (
          <Text style={styles.muted}>Closing prices unavailable from this server.</Text>
        ) : null}
        <Text style={styles.body}>
          {mode === 'price'
            ? 'Closing price per share, adjusted for splits through the original comparison end. Dividends excluded.'
            : mode === 'return'
              ? 'Change since the first plotted date, including reinvested dividends.'
              : 'Value of ' +
                formatValue(principal) +
                ' invested in each stock with dividends reinvested.'}
        </Text>
        <Text style={styles.muted}>
          {result.basis.label}
          {result.window
            ? ` · Common window ${formatDate(result.window.commonStart)} to ${formatDate(result.window.commonEnd)}`
            : ''}
        </Text>
        {result.window && result.window.commonStart > result.request.from && (
          <Text style={styles.muted}>
            Requested from {formatDate(result.request.from)}. Shared data starts{' '}
            {formatDate(result.window.commonStart)}.
          </Text>
        )}
        {result.provenance.some((p) => p.source === 'rba') && (
          <Text style={styles.muted}>
            {result.basis.currency} conversion uses Reserve Bank of Australia rates before{' '}
            {formatDate(ecbStartFor(result.basis.currency))} and ECB rates thereafter.
          </Text>
        )}
        {result.warnings.length > 0 ? (
          <Notice>
            {result.warnings.map((w, i) => (
              <Text key={i} style={styles.body}>
                • {describeWarning(w, symbols)}
              </Text>
            ))}
          </Notice>
        ) : null}
        {dates.length >= 2 && (
          <RangeControls
            dates={dates}
            selection={selection}
            change={(next) => {
              setRows(tablePage);
              setSelection(next);
            }}
          />
        )}
        <ChipGroup label="Vertical scale">
          <Chip label="Linear" selected={scale === 'linear'} onPress={() => onScale('linear')} />
          <Chip label="Log" selected={scale === 'log'} onPress={() => onScale('log')} />
        </ChipGroup>
        <Chart
          fit={!!selection}
          result={result}
          series={series}
          mode={mode}
          formatValue={formatValue}
          width={width}
          scale={scale}
        />
      </View>

      <View style={styles.card}>
        <SectionTitle>Return breakdown</SectionTitle>
        <Text style={styles.muted}>
          Each investment starts at {money(principal)}. The dividend effect is the extra gain or
          loss from reinvesting distributions, including growth on the additional shares. It can
          also reflect other provider adjustments.
        </Text>
        {result.series.map((s, i) => {
          const parts = returnBreakdown(s);
          return (
            <View
              key={s.listing.id}
              style={[styles.metric, { borderLeftColor: seriesStyle(i).color }]}
            >
              <Text style={styles.matchSymbol}>{s.listing.symbol}</Text>
              {parts ? (
                <View style={styles.wrap}>
                  <Stat label="Price change" value={formatPercent(parts.price)} />
                  <Stat label="Price gain / loss" value={money(principal * parts.price)} />
                  <Stat label="Dividend effect" value={money(principal * parts.dividends)} />
                  <Stat label="Total gain / loss" value={money(principal * parts.total)} />
                  <Stat label="Ending value" value={money(principal * (1 + parts.total))} />
                </View>
              ) : (
                <Text style={styles.muted}>Two closing prices are needed for this breakdown.</Text>
              )}
            </View>
          );
        })}
      </View>

      <View style={styles.card}>
        <SectionTitle>Metrics</SectionTitle>
        <Text style={styles.muted}>
          Based on total returns over the common window in every chart mode.
        </Text>
        {result.series.map((s, i) => {
          const m = s.metrics;
          return (
            <View
              key={s.listing.id}
              style={[styles.metric, { borderLeftColor: seriesStyle(i).color }]}
            >
              <Text style={styles.matchSymbol}>
                {s.listing.symbol} <Text style={styles.muted}>· {s.listing.name}</Text>
              </Text>
              {m ? (
                <View style={styles.wrap}>
                  <Stat label="Total return" value={formatPercent(m.totalReturn)} />
                  {benchmarks
                    .filter((b) => b.listing.id !== s.listing.id)
                    .map((b) => {
                      const other = b.metrics;
                      const comparable =
                        other &&
                        m.startDate === other.startDate &&
                        m.endDate === other.endDate &&
                        m.totalReturn !== null &&
                        other.totalReturn !== null;
                      return (
                        <Stat
                          key={b.listing.id}
                          label={'vs ' + b.listing.symbol + ' (percentage points)'}
                          value={
                            comparable
                              ? formatPercent(m.totalReturn! - other.totalReturn!).replaceAll(
                                  '%',
                                  ' pp',
                                )
                              : '—'
                          }
                        />
                      );
                    })}
                  <Stat label="CAGR" value={formatPercent(m.cagr)} />
                  <Stat label="Volatility (ann.)" value={formatPercent(m.volatility, false)} />
                  <Stat label="Max drawdown" value={formatPercent(m.maxDrawdown?.value)} />
                  <Stat
                    label="Best month"
                    value={
                      m.bestMonth
                        ? `${formatPercent(m.bestMonth.value)} ${formatMonth(m.bestMonth.month)}`
                        : '—'
                    }
                  />
                  <Stat
                    label="Worst month"
                    value={
                      m.worstMonth
                        ? `${formatPercent(m.worstMonth.value)} ${formatMonth(m.worstMonth.month)}`
                        : '—'
                    }
                  />
                </View>
              ) : (
                <Text style={styles.muted}>No metrics: no observations in the common window.</Text>
              )}
              <Text style={styles.muted}>
                {`${s.coverage.observations} sessions${s.coverage.gaps ? `, ${s.coverage.gaps} missing` : ''}${
                  s.coverage.firstDate ? ` · data from ${formatDate(s.coverage.firstDate)}` : ''
                }`}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={styles.card}>
        <SectionTitle>
          {modes[mode]} · {result.basis.currency}
        </SectionTitle>
        <Text style={styles.muted}>Newest first. Same values as the chart.</Text>
        <ScrollView horizontal>
          <View>
            <View style={styles.tr}>
              <Text style={[styles.th, styles.dateCell]}>Date</Text>
              {result.series.map((s) => (
                <Text key={s.listing.id} style={[styles.th, styles.valueCell]}>
                  {s.listing.symbol}
                </Text>
              ))}
            </View>
            {table.slice(0, rows).map((row) => (
              <View key={row.date} style={styles.tr}>
                <Text style={[styles.td, styles.dateCell]}>{formatDate(row.date)}</Text>
                {row.cells.map((cell, i) => (
                  <Text
                    key={i}
                    style={[styles.td, styles.valueCell, cell.afterCommonEnd && styles.muted]}
                    accessibilityLabel={
                      cell.value === null
                        ? cellReasonLabels[cell.reason as keyof typeof cellReasonLabels]
                        : undefined
                    }
                  >
                    {cell.value === null
                      ? '—'
                      : `${formatValue(cell.value)}${cell.gapBefore ? ' *' : ''}`}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
        <Text style={styles.muted}>
          * follows a missing session. Dimmed values are after the common end.
        </Text>
        {rows < table.length ? (
          <Button
            label={`Show more (${table.length - rows} left)`}
            onPress={() => setRows((r) => r + tablePage * 4)}
          />
        ) : null}
      </View>

      <View style={styles.card}>
        {result.provenance.map((p) => (
          <Text
            key={p.source}
            style={styles.link}
            accessibilityRole="link"
            onPress={() => {
              setLinkError(false);
              void Linking.openURL(p.attribution.url).catch(() => setLinkError(true));
            }}
          >
            {p.attribution.text}
          </Text>
        ))}
        {linkError ? (
          <Notice tone="error">Unable to open the link. Please try again.</Notice>
        ) : null}
      </View>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

function describeWarning(w: ComparisonWarning, symbols: Map<string, string>): string {
  const who = w.listingId ? (symbols.get(w.listingId) ?? w.listingId) : 'Some listings';
  const n = w.count ?? 0;
  switch (w.code) {
    case 'no_observations':
      return `${who} has no prices in this range.`;
    case 'empty_common_window':
      return `The listings share no dates in this range (limited by ${who}).`;
    case 'anchor_after_common_start':
      return `${who} starts later than the common start.`;
    case 'extends_beyond_common_end':
      return `${who} continues past the common end; metrics stop there.`;
    case 'data_gaps':
      return `${who} is missing ${n} expected session${n === 1 ? '' : 's'}; the line breaks there.`;
    case 'calendar_unverified':
      return 'Dates before 2000 are not checked against an exchange calendar, so gaps there are not detected.';
    case 'fx_rate_carried':
      return `${who} uses an earlier exchange rate for ${n} session${n === 1 ? '' : 's'}.`;
    case 'fx_rate_missing':
      return `${who} has ${n} session${n === 1 ? '' : 's'} excluded due to missing exchange rates.`;
    case 'overlap_dropped_observations':
      return `${n} observation${n === 1 ? '' : 's'} not shared by every listing were dropped.`;
  }
}

function describeError(
  error: ErrorResponse | 'network' | 'invalid_response',
  retryAfter?: number,
): string {
  if (error === 'network')
    return 'Could not reach the API. Check your connection and that the API is running.';
  if (error === 'invalid_response') return 'The API sent a response the app could not read.';
  switch (error.code) {
    case 'provider_budget_exhausted': {
      const wait = retryAfter ? ` Try again in about ${Math.ceil(retryAfter / 60)} minute(s).` : '';
      return `The price provider request budget is used up (this needs ${error.requiredRequests ?? '?'}).${wait}`;
    }
    case 'provider_not_configured':
      return 'The price provider is not configured on this server.';
    case 'upstream_unavailable':
      return 'The price or exchange-rate provider is unavailable right now. Try again later.';
    case 'invalid_request':
      return `Check these inputs: ${(error.fields ?? []).join(', ') || 'request'}.`;
    case 'listing_not_found':
      return 'One of the listings is no longer in the catalogue.';
    default:
      return `Something went wrong (reference ${error.requestId}).`;
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: space.lg },
  content: { alignSelf: 'center', width: '100%', gap: space.lg },
  title: { color: colors.text, fontSize: 32, fontWeight: '700' },
  body: { color: colors.text, fontSize: 16 },
  muted: { color: colors.muted, fontSize: 14 },
  label: { color: colors.text, fontSize: 15, fontWeight: '600' },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: space.lg,
    gap: space.md,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  benchmarkPanel: {
    padding: space.md,
    backgroundColor: colors.readOnlyBg,
    borderRadius: 8,
    gap: space.sm,
  },
  selectedChip: { borderLeftWidth: 4, borderRadius: 8 },
  input: {
    minHeight: minTouch,
    borderWidth: 1,
    borderColor: colors.controlBorder,
    borderRadius: 8,
    paddingHorizontal: space.md,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  inputReadOnly: { backgroundColor: colors.readOnlyBg, color: colors.muted },
  inputInvalid: { borderColor: colors.danger, borderWidth: 2 },
  errorText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  dateField: { flexGrow: 1, minWidth: 140, gap: space.xs },
  match: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.grid,
  },
  matchText: { flex: 1 },
  matchSymbol: { color: colors.text, fontSize: 16, fontWeight: '700' },
  loading: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  metric: { borderLeftWidth: 4, paddingLeft: space.md, gap: space.xs },
  stat: { minWidth: 130, paddingVertical: space.xs },
  statValue: { color: colors.text, fontSize: 17, fontWeight: '600' },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.grid },
  th: { color: colors.text, fontWeight: '700', fontSize: 14, paddingVertical: space.xs },
  td: {
    color: colors.text,
    fontSize: 14,
    paddingVertical: space.xs,
    fontVariant: ['tabular-nums'],
  },
  dateCell: { width: 110 },
  valueCell: { width: 155, textAlign: 'right' },
  link: { color: colors.accent, fontSize: 14, textDecorationLine: 'underline', minHeight: 44 },
  footer: { color: colors.muted, fontSize: 13, textAlign: 'center', paddingBottom: space.xl },
});
