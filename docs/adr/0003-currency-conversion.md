# ADR 0003: Currency conversion

**Status:** Proposed (2026-12-15). [D19](../design/open-questions.md) expands listing scope to common stocks alongside ADRs. The same USD default and conversion rules apply to both; no change to the FX source or methodology.

## Context

The MVP uses USD-quoted U.S. ADRs. USD is the default and requires no FX lookup; users can still express returns in another supported base currency. Conversion uses the U.S. ADR price, not the underlying foreign shares, and needs a documented source, date handling and inversion rule. Tiingo FX is beta and internal-use only.

## Decision

- **Source:** ECB euro foreign exchange reference rates (EXR dataset, daily, `SP00.A`), published around 16:00 CET on TARGET business days. Attribution: "Source: European Central Bank; converted by Stock Compare."
- **Quote form:** ECB publishes units of currency per 1 EUR. For local currency L and base B on date d: `rate(L→B) = (B per EUR) / (L per EUR)`. EUR legs use 1. No separate inversion of published pairs is needed.
- **Dates:** for an equity session date d, use the ECB fix on d; if none, use the latest fix within the previous 4 calendar days and flag the observation as carried. Beyond that, the converted value is missing (a visible gap), never interpolated.
- **Value:** `converted adjusted close = local adjusted close × rate(L→B)`. Index and metrics are recomputed on converted values, so currency effects appear in returns.
- Currencies the ECB does not publish are unsupported for conversion and shown as such.

## Consequences

- ECB fixes are taken at 14:10 CET, not at each market's close; daily converted returns contain timing noise. Documented in the methodology note.
- Free reuse with citation; converted values must be labelled as modified.

## Alternatives

| Option | Advantages | Disadvantages |
|---|---|---|
| Tiingo FX | Same vendor | Beta, internal use only, intraday-oriented |
| Close-time-matched FX | Better daily alignment | Requires a licensed tick or close source |
| Interpolating missing fixes | Fewer gaps | Fabricates data |
