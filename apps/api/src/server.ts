import { serve } from '@hono/node-server';
import { z } from 'zod';
import { createApp } from './app.ts';

const portSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().min(1).max(65535));
const port = portSchema.safeParse(process.env.PORT ?? '3000');
if (!port.success) {
  throw new Error('Set PORT to an integer between 1 and 65535.');
}

const app = createApp((entry) => console.info(JSON.stringify(entry)));
serve({ fetch: app.fetch, hostname: '127.0.0.1', port: port.data }, (address) => {
  console.info(
    JSON.stringify({ event: 'listening', address: address.address, port: address.port }),
  );
});
