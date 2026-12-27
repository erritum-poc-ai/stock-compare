import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { RequestBudget } from './budget.ts';
import { loadConfig } from './config.ts';
import { createEcbSource } from './ecb.ts';
import { createRbaSource } from './rba.ts';
import { createTiingoSource } from './tiingo.ts';

const config = loadConfig(process.env);

const app = createApp({
  logRequest: (entry) => console.info(JSON.stringify(entry)),
  prices: config.tiingoToken ? createTiingoSource(config.tiingoToken) : undefined,
  fx: createEcbSource(),
  rba: createRbaSource(),
  budget: new RequestBudget(config.budget),
  corsOrigins: config.corsOrigins,
});

serve({ fetch: app.fetch, hostname: config.host, port: config.port }, (address) => {
  console.info(
    JSON.stringify({
      event: 'listening',
      address: address.address,
      port: address.port,
      priceProvider: config.tiingoToken ? 'tiingo' : 'not_configured',
    }),
  );
});
