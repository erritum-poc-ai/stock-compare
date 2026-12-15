# Stock Compare: product design

**Status:** Draft for review. **Owner:** Product. **Reviewers:** Design, data, accessibility. **Audience:** product reviewers and client contributors.

## Problem, goals, and non-goals

A person comparing stocks wants to know what grew more, how much the path varied, and whether currency explains the difference. Make the comparison understandable without hiding gaps or assuming a financial background. Do not present rankings as recommendations, personalized advice, or price targets. No watchlists, accounts, orders, or alerts for individual stocks in MVP.

## Requirements

| ID | User experience |
|---|---|
| F1 | Search U.S. exchange-listed common stocks and ADRs by ticker or issuer, filter by exchange, and distinguish similarly named listings. Label each instrument as common stock or ADR. Show MIC/exchange name, quote currency, active/delisted status when verified, market calendar, and date coverage. |
| F2 | Add up to ten distinct listings, remove by name, choose an inclusive date range, and optionally select **Common overlap only**. Show requested and applied dates and per-listing coverage. Show the remaining hourly data-request budget; if a comparison would exceed it, say how many requests it needs and when the budget resets instead of loading a partial result (D21). |
| F3–F4 | Label basis **USD (as traded)** or **Converted to [currency]**, index base and actual dates. Explain missing/incompatible units and why metrics are unavailable. Do not offer dual axes. |
| F5–F6 | Offer an equivalent table, source-labelled CSV, and share link. Show the selected basis, calendar notes, and FX reference dates in details. |
| F7 | Distinguish no results, not catalogued, unavailable, stale, and empty overlap; provide retry or actionable next choices. |
| F8 | Adapt from one column on phones to search + comparison panes on wide layouts; preserve the logical reading order. |

**Non-functional targets, not claims:** WCAG 2.2 AA; verify the primary journey with keyboard only, VoiceOver, TalkBack and a web screen reader. Aim for selection from search to detail in two actions after typing. No horizontal scrolling outside labelled chart/table regions at common viewport widths and 200% text scaling.

## Journey and alternatives

```mermaid
flowchart LR
  Search --> Detail[Listing detail and coverage]
  Detail --> Compare[Comparison workspace]
  Compare --> Table[Summary and data table]
  Compare --> Link[Share parameters]
  Table --> CSV[Export if licensed]
```

| Option | Advantages | Disadvantages | Decision |
|---|---|---|---|
| Search plus one comparison workspace | Few steps; options, metrics, and coverage stay together | Wide and small layouts need different density | Adopt |
| Dashboard with accounts | Persistent watchlists and personalization | More privacy and product scope | Defer |
| Chart-only interactions | Compact | Unusable by some keyboard and screen-reader users | Reject |

## Data and UI flows

- Search requires no registration. The initial data-backed app is for the owner only. Explain that ETFs, OTC securities and non-U.S. listings are out of scope. If there is no match, show the verified coverage page, not a claim that the exchange has no such listing.
- A chart starts at the first shared usable observation on or after the computed lower bound. In the default view, show individual tails after the comparable metrics end; **Common overlap only** trims to the shared end, without concealing internal gaps. Mark actual shared endpoints on the chart and metrics. Describe closed sessions in the table; break the line on missing expected data.
- All supported listings trade in USD. Base-currency conversion changes how the listing’s returns are expressed; it does not remove the issuer’s currency exposure or substitute the foreign shares underlying an ADR. Show normalized growth only on the shared axis, including the 100 reference, zero and all plotted extrema. Do not plot monetary quantities on that axis.
- Include a compact text summary (basis, window, noteworthy values and gaps). The table exposes every plotted observation and gap reason in readable date order, with pagination, column labels and keyboard navigation. Do not require hover or color to identify a series; use labels and line styles or isolate a series.
- Use native adaptive primitives and semantic web markup as needed. Keep 48dp touch targets, visible focus, high contrast, real text with scaling, and announcements for result counts, selection and errors. No animated transitions or chart motion by default. No Material Design 3 adoption at scaffold.

## Privacy, reliability, and rollout

Share links contain parameters that reveal the user's selected stocks to recipients, browser history and any system that records full URLs. Disclose this in the share control; omit queries from server access logs and do not load third-party trackers. Footer: “For analysis only. Not investment advice. No trading.” Show source attribution and “User-derived total-return series; not an official index.” Preserve the prior view on a retry of the same request with stale indicators; do not present a previous set of tickers as the newly selected set.

Test zero results, duplicate selection, the 10-stock limit, all gap types, errors, applied dates, keyboard focus, link round-trip, and chart/table/export parity in the matching increments. Before launch, test on real phones and with assistive technology. Coverage, image export, and semantics of a shared link after data revisions are tracked in [open questions](./open-questions.md). The related [data](./03-data-design.md) and [API designs](./04-api-design.md) define dates, provenance and rights.
