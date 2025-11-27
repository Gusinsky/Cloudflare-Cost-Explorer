import { initTRPC } from '@trpc/server';
import { z } from 'zod';
import type { Context } from './context';
import { pricingRouter } from './routers/pricing';

const t = initTRPC.context<Context>().create();

export const appRouter = t.router({
  pricing: pricingRouter,
  // Get cost metrics with filtering
  getCostMetrics: t.procedure
    .input(
      z.object({
        startDate: z.string(),
        endDate: z.string(),
        products: z.array(z.string()).optional(),
        groupBy: z.enum(['day', 'week', 'month']).default('day'),
      })
    )
    .query(async ({ input, ctx }) => {
      const { startDate, endDate, products, groupBy } = input;
      const accountId = ctx.env.CLOUDFLARE_ACCOUNT_ID;

      // Build SQL query for Analytics Engine
      let productFilter = '';
      if (products && products.length > 0) {
        const productList = products.map((p) => `'${p}'`).join(',');
        productFilter = `AND blob1 IN (${productList})`;
      }

      // Determine date grouping function
      const dateGroupMap = {
        day: 'toDate(timestamp)',
        week: 'toMonday(timestamp)',
        month: 'toStartOfMonth(timestamp)',
      };

      const query = `
        SELECT 
          ${dateGroupMap[groupBy]} AS date,
          blob1 AS product,
          blob2 AS service_type,
          SUM(_sample_interval * double1) / SUM(_sample_interval) AS total_cost,
          SUM(_sample_interval * double2) / SUM(_sample_interval) AS total_usage
        FROM cloudflare_costs
        WHERE index1 = '${accountId}'
          AND timestamp >= toDateTime('${startDate}')
          AND timestamp < toDateTime('${endDate}')
          ${productFilter}
        GROUP BY date, product, service_type
        ORDER BY date DESC, total_cost DESC
        FORMAT JSON
      `;

      // Query Analytics Engine SQL API
      const apiToken = ctx.env.CLOUDFLARE_API_TOKEN;
      if (!apiToken) {
        throw new Error('CLOUDFLARE_API_TOKEN not configured');
      }

      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/analytics_engine/sql`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
          },
          body: query,
        }
      );

      if (!response.ok) {
        throw new Error(`Analytics Engine query failed: ${response.statusText}`);
      }

      const data = await response.json<{
        data: Array<{
          date: string;
          product: string;
          service_type: string;
          total_cost: number;
          total_usage: number;
        }>;
      }>();

      return data.data || [];
    }),

  // Get cost summary
  getCostSummary: t.procedure
    .input(
      z.object({
        startDate: z.string(),
        endDate: z.string(),
      })
    )
    .query(async ({ input, ctx }) => {
      const { startDate, endDate } = input;
      const accountId = ctx.env.CLOUDFLARE_ACCOUNT_ID;

      const query = `
        SELECT 
          blob1 AS product,
          SUM(_sample_interval * double1) / SUM(_sample_interval) AS total_cost,
          SUM(_sample_interval * double2) / SUM(_sample_interval) AS total_usage
        FROM cloudflare_costs
        WHERE index1 = '${accountId}'
          AND timestamp >= toDateTime('${startDate}')
          AND timestamp < toDateTime('${endDate}')
        GROUP BY product
        ORDER BY total_cost DESC
        FORMAT JSON
      `;

      const apiToken = ctx.env.CLOUDFLARE_API_TOKEN;
      if (!apiToken) {
        throw new Error('CLOUDFLARE_API_TOKEN not configured');
      }

      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/analytics_engine/sql`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
          },
          body: query,
        }
      );

      if (!response.ok) {
        throw new Error(`Analytics Engine query failed: ${response.statusText}`);
      }

      const data = await response.json<{
        data: Array<{
          product: string;
          total_cost: number;
          total_usage: number;
        }>;
      }>();

      return data.data || [];
    }),

  // Get available products
  getProducts: t.procedure.query(async ({ ctx }) => {
    const accountId = ctx.env.CLOUDFLARE_ACCOUNT_ID;

    const query = `
      SELECT DISTINCT blob1 AS product
      FROM cloudflare_costs
      WHERE index1 = '${accountId}'
      ORDER BY product
      FORMAT JSON
    `;

    const apiToken = ctx.env.CLOUDFLARE_API_TOKEN;
    if (!apiToken) {
      throw new Error('CLOUDFLARE_API_TOKEN not configured');
    }

    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/analytics_engine/sql`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: query,
      }
    );

    if (!response.ok) {
      throw new Error(`Analytics Engine query failed: ${response.statusText}`);
    }

    const data = await response.json<{
      data: Array<{ product: string }>;
    }>();

    return data.data?.map((d) => d.product) || [];
  }),
});

export type AppRouter = typeof appRouter;
