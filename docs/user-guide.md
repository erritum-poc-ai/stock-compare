# Stock Compare user guide

Stock Compare compares historical total return and risk for U.S.-listed common stocks and American Depositary Receipts (ADRs) in its verified catalogue. It uses daily closing prices. Return calculations account for splits and dividends. It is for analysis only: no trades, investment advice, or prediction of future performance. The live-data version is for the owner's personal use, not public distribution.

## 1. Start the app

**Web on Windows, macOS, or Linux** is the easiest way to get started. Install the Node and pnpm versions listed in the repository's `.nvmrc` and `package.json` (`packageManager`). Run the following from the repository root:

```sh
pnpm install --frozen-lockfile
```

Put your Tiingo token in a private text file outside the repository. In your API terminal, set `TIINGO_API_TOKEN_FILE` to the actual file path and start the API. Do not put the token itself in the command, repository, or any `EXPO_PUBLIC_` variable. Set the file variable or `TIINGO_API_TOKEN`, not both.

**PowerShell:**

```powershell
$env:TIINGO_API_TOKEN_FILE = 'C:\path\to\tiingo-token.txt'
pnpm dev:api
```

**macOS/Linux shell:**

```sh
TIINGO_API_TOKEN_FILE="$HOME/.config/tiingo/token.txt" pnpm dev:api
```

Leave that terminal running. In a second terminal, run `pnpm web` and open `http://localhost:8081`. The API listens on `http://127.0.0.1:3000` by default. Opening `/healthz` checks whether it is running; `/v1/status` shows whether a price provider is configured and the remaining request budget. A configured provider does not guarantee provider availability. **Without a token, you can search, but not compare.**

### Android and iOS

- **Android emulator:** Install the Android SDK and JDK 17, start an Android Studio emulator, then run `pnpm android`. The default client URL uses `http://10.0.2.2:3000` to reach the API on the host.
- **iOS Simulator:** On a Mac with Xcode and a simulator runtime, run `pnpm ios`. Keep the API running on the same Mac.
- **Physical Android device:** The emulator address does not work on a phone. For local testing on a trusted network, start the API with `HOST=0.0.0.0`, then set `EXPO_PUBLIC_API_URL` to `http://<computer-LAN-IP>:3000` in the client terminal before starting or rebuilding. The device must be able to reach that address and port. Do not expose the unauthenticated development API to the public internet.
- **CI test builds:** In GitHub Actions, open a successful **CI** run on `main` and look under **Artifacts**. Download `stock-compare-development-apk-<sha>` for a development-signed Android APK or `stock-compare-ios-simulator-<sha>` for a Mac simulator build. They expire after 14 days and still need a reachable API. The simulator app does not run on an iPhone. These are not store releases. `pnpm build` bundles the API and exports client JavaScript; it does not produce an APK or an iOS app.

## 2. Run a comparison

1. Under **Listings**, search for a ticker or company name. Try `AAPL`, `TSLA`, or `NVDA`. Check the exchange and instrument type and choose **Add**. You can add up to 10 distinct listings. Select the **×** on a chip to remove it. No match means the listing may not be in the current catalogue.
2. Under **Range and basis**, choose **YTD**, **1Y**, **3Y**, **5Y** (the default), **10Y**, or **Max**. Presets end today on your device. **Max** requests data back to 1990-01-01; it does not guarantee data from that date. Or enter **From** and **To** as `YYYY-MM-DD`, with **From** no later than **To**.
3. Choose how to align the listings:
   - **Common start** (default): starts at the latest first usable date among the selected listings. Lines can continue past the common end, but those points are not included in the metrics.
   - **Common overlap**: only keeps dates within the common window that have usable data for every selected listing. Use this when you want every line measured on the same sessions.
4. Choose a base currency. **USD (as traded)** uses the U.S. listing's USD prices. For **AUD, CAD, CHF, CNY, GBP, HKD, IDR, JPY, KRW, MYR, NZD and SGD**, Stock Compare uses daily Reserve Bank of Australia (RBA) quotes before 4 January 1999 (13 January 2000 for CNY), then European Central Bank (ECB) rates. Other conversions use ECB rates. This shows how returns look in your selected currency, not the stock's locally listed foreign counterpart. The app can use a previous rate for up to four calendar days. It skips sessions without a usable rate.
5. Select **Compare**. The app counts one Tiingo request per listing; RBA and ECB requests do not spend that budget. Check the remaining allowance below the button. Changing inputs doesn't refresh existing results until you select **Compare** again.

For a first comparison, try **AAPL + NVDA**, **1Y**, **Common overlap**, and **USD (as traded)**. Then repeat in **AUD** to see how exchange rates affect the comparison.

**Benchmark ETFs** lets you include SPY (S&P 500), ONEQ (Nasdaq Composite) or QQQ (Nasdaq-100). These funds track their respective indexes and include fund costs and distributions. Each counts toward the listing limit and uses one price request. Max starts no earlier than the youngest selected listing. Metrics show the difference between cumulative returns in percentage points for matching dates.

## 3. Read the results

**Zoom in** halves the displayed session count, keeping the latest dates. Move earlier or later in half-window steps, zoom out, or choose **Select dates** to set both boundaries. The app uses shared trading days inside the chosen dates. It recalculates the chart, table, investment and metrics locally. Split adjustments still use the original comparison end. **Reset** restores the original data. The shared URL retains the original comparison.

**Return breakdown** separates price gains on an initial investment of 10,000 from the added value of reinvesting distributions. The dividend effect is the difference between total and price-only gains. It includes subsequent growth on reinvested shares and may include other provider adjustments. It is not a record of cash payments.

Switch views without making another market data request. The chart, selected date and table use the same view. Metrics always measure total returns.

- **Share price** shows historical closing prices adjusted for splits through the selected end date. Dividends are excluded.
- **Total return** starts at 0% and includes reinvested dividends. On a log scale, equal distances represent equal growth factors in investment value.
- **Investment growth** shows what 10,000 in the selected currency invested in each stock would have grown to with dividends reinvested.
- **Max** requests data from 1 January 1990. The first usable date depends on stock coverage and currency. RBA coverage can extend the 12 supported conversions back to 1990. Other converted currencies start no earlier than 4 January 1999.
- **Common window:** Read the dates above the chart. This is the shared measurement window, which may be shorter than the dates you requested. In **Common start**, values after the common end are dimmed in the table.
- **Metrics:** Total return is the cumulative change over the measured window; CAGR is its annualized growth rate. Annualized volatility measures how variable daily returns were. Max drawdown is the largest peak-to-trough decline. Best and worst month show the strongest and weakest measured monthly changes. A dash means the metric could not be calculated.
- **Values:** The table lists the same values as the chart, newest first. Scroll horizontally if needed and select **Show more** for older dates. A dash means no plotted value; an asterisk follows a missing expected session.
- **Warnings:** Read the notes above the chart for missing prices, dropped dates, carried or missing FX fixes, or no common window. The app does not invent missing equity prices. Dates before 2000 are not checked for missing exchange sessions. Converted results are not a measure of your personal return after taxes, ADR fees, or transaction costs.

## 4. Reopen a comparison on the web

After selecting **Compare**, copy or bookmark the browser address. The link contains the chosen listings, dates, mode, and currency—not the chart data or your token. Opening it in a compatible app instance with a working API reruns the comparison and uses the current data and quota. A `localhost` link points to the machine opening it, not your computer. The current data licence does not permit making the live app available to others.

## 5. Troubleshoot

| What you see | What to do |
|---|---|
| **Search is unavailable** or **Could not reach the API** | Keep `pnpm dev:api` running and check `http://127.0.0.1:3000/healthz` on the host. Verify the client API address and device connectivity. For web, use `http://localhost:8081` or explicitly allow your actual browser origin with `CORS_ALLOWED_ORIGINS` and restart the API. |
| **Price provider is not configured** | Check the token file path in the same terminal running the API and restart it. Confirm `/v1/status` reports `configured: true`; never share the token or its file contents. |
| **Price or exchange-rate provider is unavailable** | Retry later. Try a shorter date range or temporarily compare in USD to skip the ECB request. USD does not reproduce the original currency-converted result. |
| **Request budget is used up** | Wait until the indicated reset time or compare fewer listings if some quota remains. The API defaults to a rolling budget of 45 Tiingo requests/hour and 950/day. |
| **No common window**, missing values, or an unusable link | Check dates and catalogue selections. Try a range in which all listings traded; for links that refer to unavailable listings, search for the intended listing again. |

When reporting a problem, include the platform, tickers, date range, comparison mode, currency, and exact error. Include the request reference if shown, but never include a token.
