// Entry point: `node server/index.ts`. Reads configuration from the environment, refuses to start
// when it is unsafe, and shuts down cleanly on SIGINT/SIGTERM.

import { ConfigError, loadConfig, sellerDetailsMissing } from './config.ts';
import { DbSafetyError } from './db.ts';
import { createApp } from './app.ts';
import { PaymentConfigError } from './payments/service.ts';

async function main(): Promise<void> {
  const cfg = loadConfig();
  const running = await createApp(cfg);
  const where = `http://${cfg.host === '0.0.0.0' ? 'localhost' : cfg.host}:${running.port}`;
  console.log(`LOVELIT ${cfg.isProd ? 'production' : 'development'} server listening on ${where}`);
  console.log(`  public base URL : ${cfg.baseUrl}`);
  if (cfg.allFree) console.log('  access          : all collections free and unlocked');
  console.log(`  payments        : ${cfg.payments.provider}${cfg.payments.provider === 'simulator' ? ' (development simulator, no real money)' : cfg.payments.provider === 'none' ? ' (disabled)' : ''}`);
  console.log(`  video export    : ${running.app.render.capability().available ? 'available' : running.app.render.capability().reason}`);
  const placeholders = sellerDetailsMissing(cfg.merchant);
  if (placeholders.length && cfg.payments.provider === 'razorpay') {
    // receipts for real payments would name "Your business name" as the seller
    console.warn(`  WARNING         : ${placeholders.join(' and ')} still hold placeholder text, and receipts print them. Set them before taking real orders.`);
  }

  let closing = false;
  const stop = (signal: string) => {
    if (closing) return;
    closing = true;
    console.log(`\n${signal} received, shutting down...`);
    const hard = setTimeout(() => process.exit(1), 10_000);
    hard.unref();
    running.close().then(() => process.exit(0), () => process.exit(1));
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
}

main().catch((err) => {
  if (err instanceof ConfigError || err instanceof DbSafetyError || err instanceof PaymentConfigError) {
    console.error(`\nCannot start: ${err.message}\n`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
