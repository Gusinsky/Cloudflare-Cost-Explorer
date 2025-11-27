import { z } from 'zod';
import { initTRPC } from '@trpc/server';
import type { Context } from '../context';

const t = initTRPC.context<Context>().create();

// Default pricing configuration
export const DEFAULT_PRICING = {
  Workers: {
    requests: 0.15 / 1_000_000,
  },
  KV: {
    read: 0.50 / 10_000_000,
    write: 5.00 / 1_000_000,
    delete: 5.00 / 1_000_000,
    list: 5.00 / 1_000_000,
    storage: 0.50 / 1_000_000_000,
  },
  'Durable Objects': {
    requests: 0.15 / 1_000_000,
    duration: 12.50 / 1_000_000,
  },
  D1: {
    rowsRead: 0.001 / 1_000_000,
    rowsWritten: 1.00 / 1_000_000,
    storage: 0.75 / 1_000_000_000,
  },
  R2: {
    storage: 0.015 / 1_000_000_000,
    classAOperations: 4.50 / 1_000_000,
    classBOperations: 0.36 / 1_000_000,
  },
  Queues: {
    operations: 0.40 / 1_000_000,
  },
  AI: {
    neurons: 0.011 / 1000,
  },
  LoadBalancer: {
    perOrigin: 5.00,
    requests: 0.50 / 1_000_000,
  },
  DNS: {
    queries: 0.50 / 1_000_000,
  },
  Pages: {
    requests: 0.15 / 1_000_000,
    builds: 0.00,
  },
  Vectorize: {
    queries: 0.04 / 1_000_000,
    storage: 0.40 / 1_000_000,
  },
  Hyperdrive: {
    queries: 1.00 / 1_000_000,
  },
  SSL: {
    customHostnames: 1.50,
  },
  Zones: {
    enterprise: 3.00,
  },
};

export const pricingRouter = t.router({
  // Get current pricing configuration
  getPricing: t.procedure.query(async ({ ctx }) => {
    try {
      const stored = await ctx.env.PRICING_CONFIG.get('pricing');
      if (stored) {
        return JSON.parse(stored);
      }
      return DEFAULT_PRICING;
    } catch (error) {
      console.error('Error fetching pricing:', error);
      return DEFAULT_PRICING;
    }
  }),

  // Update pricing configuration
  updatePricing: t.procedure
    .input(z.record(z.any()))
    .mutation(async ({ ctx, input }) => {
      try {
        await ctx.env.PRICING_CONFIG.put('pricing', JSON.stringify(input));
        return { success: true };
      } catch (error) {
        console.error('Error updating pricing:', error);
        throw new Error('Failed to update pricing configuration');
      }
    }),

  // Reset to default pricing
  resetPricing: t.procedure.mutation(async ({ ctx }) => {
    try {
      await ctx.env.PRICING_CONFIG.put('pricing', JSON.stringify(DEFAULT_PRICING));
      return { success: true };
    } catch (error) {
      console.error('Error resetting pricing:', error);
      throw new Error('Failed to reset pricing configuration');
    }
  }),
});
