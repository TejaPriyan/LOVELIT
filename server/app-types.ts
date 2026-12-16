// The shared handle every route reads its services from.

import type { Config } from './config.ts';
import type { Content } from './content.ts';
import type { Db } from './db.ts';
import type { Ctx, Logger } from './http.ts';
import type { PaymentService } from './payments/service.ts';
import type { RenderService } from './render/service.ts';
import type { RateLimiter } from './security.ts';

export interface AppT {
  cfg: Config;
  db: Db;
  log: Logger;
  limiter: RateLimiter;
  content: Content;
  payments: PaymentService;
  render: RenderService;
}

export const A = (ctx: Ctx): AppT => ctx.app;
