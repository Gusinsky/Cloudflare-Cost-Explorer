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
      
      // Convert date strings to Unix timestamps for comparison
      const startTimestamp = Math.floor(new Date(startDate).getTime() / 1000);
      const endTimestamp = Math.floor(new Date(endDate).getTime() / 1000);

      // Build SQL query for Analytics Engine
      let productFilter = '';
      if (products && products.length > 0) {
        const productList = products.map((p) => `'${p}'`).join(',');
        productFilter = `AND blob1 IN (${productList})`;
      }

      // Determine date grouping
      // For week: group by ISO week (Monday as first day)
      // For month: group by year-month
      let dateSelect = '';
      
      if (groupBy === 'day') {
        dateSelect = 'toDate(toDateTime(double1)) AS date';
      } else if (groupBy === 'week') {
        // Group by ISO week: subtract seconds to get to Monday (day 1)
        // toDayOfWeek returns 1=Monday, 7=Sunday
        dateSelect = 'toDate(toDateTime(double1 - ((toDayOfWeek(toDateTime(double1)) - 1) * 86400))) AS date';
      } else if (groupBy === 'month') {
        // Group by first day of month
        dateSelect = "toDate(concat(formatDateTime(toDateTime(double1), '%Y-%m'), '-01')) AS date";
      }

      const query = `
        SELECT 
          ${dateSelect},
          blob1 AS product,
          blob2 AS service_type,
          SUM(double2) AS total_cost,
          SUM(double3) AS total_usage
        FROM cloudflare_costs_v2
        WHERE index1 = '${accountId}'
          AND double1 > 0
          AND double1 >= ${startTimestamp}
          AND double1 < ${endTimestamp}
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
        const errorText = await response.text();
        console.error('getCostMetrics query failed:', response.status, response.statusText);
        console.error('Error body:', errorText);
        console.error('Query was:', query);
        throw new Error(`Analytics Engine query failed: ${response.statusText} - ${errorText}`);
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
      
      // Convert date strings to Unix timestamps for comparison
      const startTimestamp = Math.floor(new Date(startDate).getTime() / 1000);
      const endTimestamp = Math.floor(new Date(endDate).getTime() / 1000);

      const query = `
        SELECT 
          blob1 AS product,
          SUM(double2) AS total_cost,
          SUM(double3) AS total_usage
        FROM cloudflare_costs_v2
        WHERE index1 = '${accountId}'
          AND double1 > 0
          AND double1 >= ${startTimestamp}
          AND double1 < ${endTimestamp}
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
        const errorText = await response.text();
        console.error('getCostSummary query failed:', errorText);
        console.error('Query was:', query);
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
      SELECT blob1 AS product
      FROM cloudflare_costs_v2
      WHERE index1 = '${accountId}'
        AND double1 > 0
      GROUP BY product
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
      const errorText = await response.text();
      console.error('getProducts query failed:', errorText);
      console.error('Query was:', query);
      throw new Error(`Analytics Engine query failed: ${response.statusText}`);
    }

    const data = await response.json<{
      data: Array<{ product: string }>;
    }>();

    return data.data?.map((d) => d.product) || [];
  }),
});

export type AppRouter = typeof appRouter;
