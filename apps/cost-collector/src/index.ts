import {
  collectWorkersMetrics,
  collectKVMetrics,
  collectDurableObjectsMetrics,
  collectD1Metrics,
  collectR2Metrics,
  collectQueuesMetrics,
  collectAIMetrics,
  collectLoadBalancerMetrics,
  collectDNSMetrics,
  collectPagesMetrics,
  collectSSLMetrics,
  collectZonesMetrics,
  updatePricing,
} from './additional-collectors';

interface Env {
  COST_METRICS: AnalyticsEngineDataset;
  PRICING_CONFIG: KVNamespace;
  CLOUDFLARE_ACCOUNT_ID: string;
  CLOUDFLARE_API_TOKEN: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Manual trigger endpoint
    const url = new URL(request.url);
    if (url.pathname === '/collect') {
      await collectMetrics(env);
      return new Response('Metrics collection triggered', { status: 200 });
    }
    if (url.pathname === '/backfill') {
      const requestedDays = parseInt(url.searchParams.get('days') || '90');
      const days = Math.min(requestedDays, 90); // Max 90 days due to GraphQL API limits
      await backfillMetrics(env, days);
      return new Response(`Backfill started for last ${days} days`, { status: 200 });
    }
    if (url.pathname === '/test-data') {
      await writeTestData(env);
      return new Response('Test data written to Analytics Engine', { status: 200 });
    }
    if (url.pathname === '/seed-pricing') {
      await seedDefaultPricing(env);
      return new Response('Default pricing seeded to KV', { status: 200 });
    }

    if (url.pathname === '/check-data') {
      // Quick diagnostic to see what data exists
      const accountId = env.CLOUDFLARE_ACCOUNT_ID;
      const query = `
        SELECT 
          toDate(toDateTime(double1)) AS date,
          COUNT() AS count
        FROM cloudflare_costs_v2
        WHERE index1 = '${accountId}'
          AND double1 > 0
        GROUP BY date
        ORDER BY date DESC
        LIMIT 30
        FORMAT JSON
      `;

      try {
        const response = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/analytics_engine/sql`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
              'Content-Type': 'application/json',
            },
            body: query,
          }
        );

        const text = await response.text();
        
        if (!response.ok) {
          return new Response(JSON.stringify({
            error: 'Analytics Engine query failed',
            status: response.status,
            statusText: response.statusText,
            body: text
          }, null, 2), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        try {
          const data = JSON.parse(text);
          return new Response(JSON.stringify({
            success: true,
            dates: data.data || [],
            totalDates: (data.data || []).length
          }, null, 2), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        } catch (parseError) {
          return new Response(JSON.stringify({
            error: 'Failed to parse response as JSON',
            responseText: text.substring(0, 500)
          }, null, 2), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      } catch (error) {
        return new Response(JSON.stringify({
          error: 'Failed to query Analytics Engine',
          message: error instanceof Error ? error.message : String(error)
        }, null, 2), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    return new Response('Cost Collector Worker - Use /collect, /backfill?days=90 (max 90 days), /test-data, /check-data, or /seed-pricing', {
      status: 200,
    });
  },

  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(collectMetrics(env));
  },
} satisfies ExportedHandler<Env>;

// Default pricing as fallback
const DEFAULT_PRICING = {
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

async function loadPricing(env: Env): Promise<any> {
  try {
    const stored = await env.PRICING_CONFIG.get('pricing');
    if (stored) {
      const parsed = JSON.parse(stored);
      console.log('Loaded pricing from KV');
      return parsed;
    }
  } catch (error) {
    console.error('Failed to load pricing from KV, using defaults:', error);
  }
  console.log('Using default pricing');
  return DEFAULT_PRICING;
}

async function seedDefaultPricing(env: Env): Promise<void> {
  await env.PRICING_CONFIG.put('pricing', JSON.stringify(DEFAULT_PRICING));
  console.log('Default pricing seeded to KV');
}

async function writeTestData(env: Env): Promise<void> {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  
  // Write sample data for the last 30 days
  const now = new Date();
  for (let i = 0; i < 30; i++) {
    const date = new Date(now);
    date.setDate(date.getDate() - i);
    
    // Workers data
    env.COST_METRICS.writeDataPoint({
      indexes: [accountId],
      blobs: ['Workers', 'compute'],
      doubles: [Math.random() * 5, Math.random() * 1000000],
    });
    
    // KV data
    env.COST_METRICS.writeDataPoint({
      indexes: [accountId],
      blobs: ['KV', 'read'],
      doubles: [Math.random() * 2, Math.random() * 500000],
    });
    
    env.COST_METRICS.writeDataPoint({
      indexes: [accountId],
      blobs: ['KV', 'write'],
      doubles: [Math.random() * 1, Math.random() * 100000],
    });
    
    // Durable Objects data
    env.COST_METRICS.writeDataPoint({
      indexes: [accountId],
      blobs: ['Durable Objects', 'requests'],
      doubles: [Math.random() * 3, Math.random() * 200000],
    });
  }
  
  console.log('Wrote 120 test data points to Analytics Engine');
}

async function collectMetrics(env: Env): Promise<void> {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = env.CLOUDFLARE_API_TOKEN;

  if (!apiToken) {
    console.error('CLOUDFLARE_API_TOKEN not set');
    return;
  }

  // Load pricing from KV
  const pricing = await loadPricing(env);
  updatePricing(pricing);

  try {
    // Fetch Workers metrics
    await collectWorkersMetrics(env, accountId, apiToken);

    // Fetch KV metrics
    await collectKVMetrics(env, accountId, apiToken);

    // Fetch Durable Objects metrics
    await collectDurableObjectsMetrics(env, accountId, apiToken);

    // Fetch D1 metrics
    await collectD1Metrics(env, accountId, apiToken);

    // Fetch R2 metrics
    await collectR2Metrics(env, accountId, apiToken);

    // Fetch Queues metrics
    await collectQueuesMetrics(env, accountId, apiToken);

    // Fetch AI metrics
    await collectAIMetrics(env, accountId, apiToken);

    // Fetch Load Balancer metrics
    await collectLoadBalancerMetrics(env, accountId, apiToken);

    // Fetch DNS metrics
    await collectDNSMetrics(env, accountId, apiToken);

    // Fetch Pages metrics
    await collectPagesMetrics(env, accountId, apiToken);

    // Fetch SSL Custom Hostnames metrics
    await collectSSLMetrics(env, accountId, apiToken);

    // Fetch Zones metrics
    await collectZonesMetrics(env, accountId, apiToken);

    console.log('Successfully collected and wrote metrics to Analytics Engine');
  } catch (error) {
    console.error('Error collecting metrics:', error);
    throw error;
  }
}

async function backfillMetrics(env: Env, days: number): Promise<void> {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = env.CLOUDFLARE_API_TOKEN;

  if (!apiToken) {
    console.error('CLOUDFLARE_API_TOKEN not set');
    return;
  }

  // Load pricing from KV
  const pricing = await loadPricing(env);
  updatePricing(pricing);

  console.log(`Starting backfill for ${days} days of historical data...`);

  // Split into smaller chunks of 7 days to avoid rate limits
  const chunkSize = 7;
  const chunks = Math.ceil(days / chunkSize);
  const now = new Date();

  for (let i = 0; i < chunks; i++) {
    const daysInChunk = Math.min(chunkSize, days - (i * chunkSize));
    
    // Calculate end date: start from today and go back by chunk offset
    const endDate = new Date(now);
    endDate.setDate(endDate.getDate() - (i * chunkSize));
    
    // Calculate start date: go back by chunk size from end date
    const startDate = new Date(endDate);
    startDate.setDate(startDate.getDate() - daysInChunk);
    
    // Ensure we don't go back more than 90 days from today
    const maxStartDate = new Date(now);
    maxStartDate.setDate(maxStartDate.getDate() - 90);
    
    if (startDate < maxStartDate) {
      console.log(`Skipping chunk ${i + 1}/${chunks}: Would exceed 90-day limit`);
      continue;
    }

    console.log(`Backfilling chunk ${i + 1}/${chunks}: ${startDate.toISOString().split('T')[0]} to ${endDate.toISOString().split('T')[0]}`);

    try {
      // Collect all product metrics for this time period with delays between each
      console.log('  - Collecting Workers metrics...');
      await collectWorkersMetrics(env, accountId, apiToken, startDate, endDate);
      await sleep(1000); // 1 second delay
      
      console.log('  - Collecting KV metrics...');
      await collectKVMetrics(env, accountId, apiToken, startDate, endDate);
      await sleep(1000);
      
      console.log('  - Collecting Durable Objects metrics...');
      await collectDurableObjectsMetrics(env, accountId, apiToken, startDate, endDate);
      await sleep(1000);
      
      console.log('  - Collecting D1 metrics...');
      await collectD1Metrics(env, accountId, apiToken, startDate, endDate);
      await sleep(1000);
      
      console.log('  - Collecting R2 metrics...');
      await collectR2Metrics(env, accountId, apiToken, startDate, endDate);
      await sleep(1000);
      
      console.log('  - Collecting Queues metrics...');
      await collectQueuesMetrics(env, accountId, apiToken, startDate, endDate);
      await sleep(1000);
      
      console.log('  - Collecting AI metrics...');
      await collectAIMetrics(env, accountId, apiToken, startDate, endDate);
      await sleep(1000);
      
      await collectLoadBalancerMetrics(env, accountId, apiToken, startDate, endDate);
      await sleep(1000);
      
      await collectDNSMetrics(env, accountId, apiToken, startDate, endDate);
      await sleep(1000);
      
      await collectPagesMetrics(env, accountId, apiToken, startDate, endDate);
      await sleep(1000);
      
      await collectSSLMetrics(env, accountId, apiToken, startDate, endDate);
      await sleep(1000);
      
      await collectZonesMetrics(env, accountId, apiToken, startDate, endDate);

      console.log(`Completed chunk ${i + 1}/${chunks}`);
      
      // Longer delay between chunks to avoid rate limits
      if (i < chunks - 1) {
        await sleep(3000); // 3 second delay between chunks
      }
    } catch (error) {
      console.error(`Error in chunk ${i + 1}:`, error);
      // Continue with next chunk even if this one fails
    }
  }

  console.log(`Backfill completed for ${days} days`);
}

// Helper function to sleep
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
