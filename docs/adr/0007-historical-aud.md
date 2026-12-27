# ADR 0007 — Historical AUD conversion

Accepted 27 December 2026. Extends the source rule in [ADR 0003](0003-currency-conversion.md) for AUD.

The Max preset requests prices from 1 January 1990. ECB euro quotes begin on 4 January 1999, so AUD comparisons previously omitted nine years.

For earlier dates, use the [Reserve Bank of Australia daily exchange rate archives](https://www.rba.gov.au/statistics/historical-data.html) for 1987–1990, 1991–1994 and 1995–1998. Divide each USD price by FXRUSD (USD per AUD). Apply the same conversion to adjusted closes before calculating returns. Preserve the four-calendar-day carry limit and report missing observations. Reference rates use the session date and can differ from rates at the US market close.

The API downloads only relevant completed archives. It validates the series, units, dates and values, and shares successful results in memory. Invalid files fail the comparison and can be retried. The app credits the RBA and identifies the conversion. No archive is committed. See the [RBA terms](https://www.rba.gov.au/copyright/).

ECB cross rates remain in use from 4 January 1999 and for other currencies. USD comparisons require no currency provider.
