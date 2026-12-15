# ADR 0004: Total return and indexing methodology

**Status:** Proposed (2026-12-15)

## Context

Comparisons need a normalized scale and standard risk/return metrics that can be tested against hand-computed values.

## Decision

- **Total return:** use provider-adjusted closes (splits and dividends, CRSP method). Never re-apply corporate actions.
- **Index:** base **100** at the anchor date: `I_t = 100 × P_t / P_anchor`. Base 100 reads naturally as "growth of 100" and as percent change. Labelled "User-derived total-return index; not an official index."
- **Total return:** `P_end / P_anchor − 1`.
- **CAGR:** `(P_end / P_anchor)^(365.25 / days) − 1`, where days are calendar days. Not shown for windows under one year, to avoid misleading annualization.
- **Volatility:** sample standard deviation (n−1) of daily log returns between consecutive observations, annualized by `sqrt(returns / years)`, where years = calendar days / 365.25. This adapts to each exchange's calendar. Needs at least 20 returns.
- **Max drawdown:** `min_t (I_t / max_{s≤t} I_s − 1)` with peak and trough dates.
- **Best/worst periods:** best and worst single-session return, and best and worst complete calendar month. Partial months at the window edges are excluded and the exclusion is stated.
- Returns spanning a data gap (not a closed session) are excluded from volatility and session extremes, but endpoint metrics still use the observed endpoints.

## Consequences

- One point gives no metrics; two points give only total return. Both cases have tests.
- Risk-free rate and Sharpe ratio are out of scope for MVP.

## Alternatives

| Option | Advantages | Disadvantages |
|---|---|---|
| Base 1 | Common in quant work | Less readable for general users |
| Fixed 252-day annualization | Familiar | Wrong for non-US calendars |
| Price-only (unadjusted) | Simple | Splits and dividends distort returns |
