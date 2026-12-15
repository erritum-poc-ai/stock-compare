# ADR 0005: Common-period handling

**Status:** Proposed (2026-12-15)

## Context

Listings start on different dates and trade on different calendars. Comparing over different windows misstates relative performance.

## Decision

- **Common start** = the latest first-available date across the selected listings (after currency conversion, also the first date with a usable FX rate). Computed from data, never hardcoded. A user-chosen start may be later, never earlier.
- **Anchor:** each series is indexed at its first observation on or after the common start. If that is later than the common start, the offset is shown in the coverage panel.
- **Default mode ("Common start"):** each series keeps its own trading dates from the common start; metrics run to the common end (the earliest last-available date), and any series continuing beyond is shown but labelled.
- **"Common overlap only" mode:** keeps only dates where every selected series has an observation. Clearly labelled as dropping observations; it changes metrics.
- Per-series coverage shows first/last date, observation count, and gaps. Missing data breaks the line; nothing is interpolated.
- If the common window is empty, show which listing causes it rather than an empty chart.

## Consequences

- One young listing shortens the window for all; the coverage panel explains why.
- Users can remove the limiting listing to get a longer history.

## Alternatives

| Option | Advantages | Disadvantages |
|---|---|---|
| Each series from its own start | Shows full history | Not comparable; rejected as default |
| Forward-fill to a union calendar | Aligned rows | Fabricates prices on closed days |
| Fixed global start date | Simple | Breaks for younger listings |
