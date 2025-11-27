// All product collectors consolidated in one file

interface Env {
  COST_METRICS: AnalyticsEngineDataset;
  PRICING_CONFIG: KVNamespace;
  CLOUDFLARE_ACCOUNT_ID: string;
  CLOUDFLARE_API_TOKEN: string;
}

interface GraphQLResponse {
  data: {
    viewer: {
      accounts: Array<{
        workersInvocationsAdaptive?: Array<{
          sum: {
            requests: number;
          };
          dimensions: {
            date: string;
          };
        }>;
        kvOperationsAdaptiveGroups?: Array<{
          sum: {
            requests: number;
          };
          dimensions: {
            date: string;
            actionType: string;
          };
        }>;
        durableObjectsInvocationsAdaptiveGroups?: Array<{
          sum: {
            requests: number;
          };
          dimensions: {
            date: string;
          };
        }>;
      }>;
    };
  };
  errors?: Array<{ message: string }>;
}

// Pricing configuration - can be overridden by KV
export let PRICING = {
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
    storage: 0.75 / 1_000_000_000, // per GB per month
  },
  R2: {
    storage: 0.015 / 1_000_000_000, // per GB per month
    classAOperations: 4.50 / 1_000_000,
    classBOperations: 0.36 / 1_000_000,
  },
  Queues: {
    operations: 0.40 / 1_000_000,
  },
  AI: {
    neurons: 0.011 / 1000, // per 1000 neurons
  },
  LoadBalancer: {
    perOrigin: 5.00, // $5 per origin per month
    requests: 0.50 / 1_000_000, // $0.50 per million requests
  },
  DNS: {
    queries: 0.50 / 1_000_000, // $0.50 per million queries
  },
  Bandwidth: {
    perGB: 0.00, // Free on most plans, varies by plan
  },
  Pages: {
    requests: 0.15 / 1_000_000, // Same as Workers
    builds: 0.00, // 500 builds/month free
  },
  Stream: {
    storage: 5.00 / 1000, // $5 per 1000 minutes stored
    delivery: 1.00 / 1000, // $1 per 1000 minutes delivered
  },
  Images: {
    storage: 5.00 / 100_000, // $5 per 100k images
    transformations: 0.50 / 1000, // $0.50 per 1000 transformations
  },
  Vectorize: {
    queries: 0.04 / 1_000_000, // $0.04 per million queries
    storage: 0.40 / 1_000_000, // $0.40 per million dimensions stored
  },
  Hyperdrive: {
    queries: 1.00 / 1_000_000, // $1 per million queries
  },
  SSL: {
    customHostnames: 1.50, // $1.50 per custom hostname per month
  },
  Zones: {
    enterprise: 3.00, // $3.00 per zone per month
  },
};

// Function to update pricing from KV or custom source
export function updatePricing(newPricing: typeof PRICING) {
  PRICING = newPricing;
}

// Helper function to convert date string to Unix timestamp
function dateToUnixTimestamp(dateString: string): number {
  const date = new Date(dateString + 'T00:00:00Z');
  return Math.floor(date.getTime() / 1000);
}

// Core product collectors (Workers, KV, Durable Objects)

export async function collectWorkersMetrics(
  env: Env,
  accountId: string,
  apiToken: string,
  customStartDate?: Date,
  customEndDate?: Date
): Promise<void> {
  const query = `
    query GetWorkersMetrics($accountTag: String!, $start: Date!, $end: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          workersInvocationsAdaptive(
            filter: { date_geq: $start, date_leq: $end }
            limit: 10000
          ) {
            sum {
              requests
            }
            dimensions {
              date
            }
          }
        }
      }
    }
  `;

  const endDate = customEndDate || new Date();
  const startDate = customStartDate || new Date(endDate.getTime() - 24 * 60 * 60 * 1000);

  const variables = {
    accountTag: accountId,
    start: startDate.toISOString().split('T')[0],
    end: endDate.toISOString().split('T')[0],
  };

  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiToken}`,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`GraphQL request failed: ${response.statusText}`);
  }

  const data = (await response.json()) as GraphQLResponse;

  console.log(`Workers query: ${startDate.toISOString().split('T')[0]} to ${endDate.toISOString().split('T')[0]}`);
  
  if (data.errors) {
    console.error('GraphQL errors:', data.errors);
    return;
  }

  const metrics = data.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive || [];
  
  console.log(`GraphQL returned ${metrics.length} Workers data points`);
  if (metrics.length > 0) {
    console.log(`First date: ${metrics[0]?.dimensions?.date}, Last date: ${metrics[metrics.length - 1]?.dimensions?.date}`);
  }

  for (const metric of metrics) {
    const requests = metric.sum.requests;
    const cost = requests * PRICING.Workers.requests;
    const timestamp = dateToUnixTimestamp(metric.dimensions.date);

    env.COST_METRICS.writeDataPoint({
      indexes: [accountId],
      blobs: ['Workers', 'compute'],
      doubles: [timestamp, cost, requests],
    });
  }

  console.log(`Wrote ${metrics.length} Workers metrics`);
}

export async function collectKVMetrics(
  env: Env,
  accountId: string,
  apiToken: string,
  customStartDate?: Date,
  customEndDate?: Date
): Promise<void> {
  const query = `
    query GetKVMetrics($accountTag: String!, $start: Date!, $end: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          kvOperationsAdaptiveGroups(
            filter: { date_geq: $start, date_leq: $end }
            limit: 10000
          ) {
            sum {
              requests
            }
            dimensions {
              date
              actionType
            }
          }
        }
      }
    }
  `;

  const endDate = customEndDate || new Date();
  const startDate = customStartDate || new Date(endDate.getTime() - 24 * 60 * 60 * 1000);

  const variables = {
    accountTag: accountId,
    start: startDate.toISOString().split('T')[0],
    end: endDate.toISOString().split('T')[0],
  };

  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiToken}`,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`GraphQL request failed: ${response.statusText}`);
  }

  const data = (await response.json()) as GraphQLResponse;

  if (data.errors) {
    console.error('GraphQL errors:', data.errors);
    return;
  }

  const metrics = data.data?.viewer?.accounts?.[0]?.kvOperationsAdaptiveGroups || [];

  for (const metric of metrics) {
    const requests = metric.sum.requests;
    const actionType = metric.dimensions.actionType.toLowerCase();
    const timestamp = dateToUnixTimestamp(metric.dimensions.date);

    let cost = 0;
    if (actionType === 'read') {
      cost = requests * PRICING.KV.read;
    } else if (actionType === 'write') {
      cost = requests * PRICING.KV.write;
    } else if (actionType === 'delete') {
      cost = requests * PRICING.KV.delete;
    } else if (actionType === 'list') {
      cost = requests * PRICING.KV.list;
    }

    env.COST_METRICS.writeDataPoint({
      indexes: [accountId],
      blobs: ['KV', actionType],
      doubles: [timestamp, cost, requests],
    });
  }

  console.log(`Wrote ${metrics.length} KV metrics`);
}

export async function collectDurableObjectsMetrics(
  env: Env,
  accountId: string,
  apiToken: string,
  customStartDate?: Date,
  customEndDate?: Date
): Promise<void> {
  const query = `
    query GetDOMetrics($accountTag: String!, $start: Date!, $end: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          durableObjectsInvocationsAdaptiveGroups(
            filter: { date_geq: $start, date_leq: $end }
            limit: 10000
          ) {
            sum {
              requests
            }
            dimensions {
              date
            }
          }
        }
      }
    }
  `;

  const endDate = customEndDate || new Date();
  const startDate = customStartDate || new Date(endDate.getTime() - 24 * 60 * 60 * 1000);

  const variables = {
    accountTag: accountId,
    start: startDate.toISOString().split('T')[0],
    end: endDate.toISOString().split('T')[0],
  };

  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiToken}`,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`GraphQL request failed: ${response.statusText}`);
  }

  const data = (await response.json()) as GraphQLResponse;

  if (data.errors) {
    console.error('GraphQL errors:', data.errors);
    return;
  }

  const metrics =
    data.data?.viewer?.accounts?.[0]?.durableObjectsInvocationsAdaptiveGroups || [];

  for (const metric of metrics) {
    const requests = metric.sum.requests;
    const cost = requests * PRICING['Durable Objects'].requests;
    const timestamp = dateToUnixTimestamp(metric.dimensions.date);

    env.COST_METRICS.writeDataPoint({
      indexes: [accountId],
      blobs: ['Durable Objects', 'requests'],
      doubles: [timestamp, cost, requests],
    });
  }

  console.log(`Wrote ${metrics.length} Durable Objects metrics`);
}

// Additional product collectors

export async function collectD1Metrics(
  env: Env,
  accountId: string,
  apiToken: string,
  customStartDate?: Date,
  customEndDate?: Date
): Promise<void> {
  const query = `
    query GetD1Metrics($accountTag: String!, $start: Date!, $end: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          d1AnalyticsAdaptiveGroups(
            filter: { date_geq: $start, date_leq: $end }
            limit: 10000
          ) {
            sum {
              rowsRead
              rowsWritten
            }
            dimensions {
              date
            }
          }
        }
      }
    }
  `;

  const endDate = customEndDate || new Date();
  const startDate = customStartDate || new Date(endDate.getTime() - 24 * 60 * 60 * 1000);

  const variables = {
    accountTag: accountId,
    start: startDate.toISOString().split('T')[0],
    end: endDate.toISOString().split('T')[0],
  };

  try {
    const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiToken}`,
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
      console.log('D1 metrics not available or no data');
      return;
    }

    const data = await response.json() as any;

    if (data.errors) {
      console.log('D1 GraphQL errors (product may not be in use)');
      return;
    }

    const metrics = data.data?.viewer?.accounts?.[0]?.d1AnalyticsAdaptiveGroups || [];

    for (const metric of metrics) {
      const rowsRead = metric.sum.rowsRead || 0;
      const rowsWritten = metric.sum.rowsWritten || 0;
      
      if (rowsRead > 0) {
        const readCost = rowsRead * PRICING.D1.rowsRead;
        const timestamp = dateToUnixTimestamp(metric.dimensions.date);
        env.COST_METRICS.writeDataPoint({
          indexes: [accountId],
          blobs: ['D1', 'rows_read'],
          doubles: [timestamp, readCost, rowsRead],
        });
      }

      if (rowsWritten > 0) {
        const writeCost = rowsWritten * PRICING.D1.rowsWritten;
        const timestamp = dateToUnixTimestamp(metric.dimensions.date);
        env.COST_METRICS.writeDataPoint({
          indexes: [accountId],
          blobs: ['D1', 'rows_written'],
          doubles: [timestamp, writeCost, rowsWritten],
        });
      }
    }

    console.log(`Wrote ${metrics.length} D1 metrics`);
  } catch (error) {
    console.log('D1 collection skipped:', error);
  }
}

export async function collectR2Metrics(
  env: Env,
  accountId: string,
  apiToken: string,
  customStartDate?: Date,
  customEndDate?: Date
): Promise<void> {
  const query = `
    query GetR2Metrics($accountTag: String!, $start: Date!, $end: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          r2OperationsAdaptiveGroups(
            filter: { date_geq: $start, date_leq: $end }
            limit: 10000
          ) {
            sum {
              requests
            }
            dimensions {
              date
              actionType
            }
          }
        }
      }
    }
  `;

  const endDate = customEndDate || new Date();
  const startDate = customStartDate || new Date(endDate.getTime() - 24 * 60 * 60 * 1000);

  const variables = {
    accountTag: accountId,
    start: startDate.toISOString().split('T')[0],
    end: endDate.toISOString().split('T')[0],
  };

  try {
    const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiToken}`,
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
      console.log('R2 metrics not available or no data');
      return;
    }

    const data = await response.json() as any;

    if (data.errors) {
      console.log('R2 GraphQL errors (product may not be in use)');
      return;
    }

    const metrics = data.data?.viewer?.accounts?.[0]?.r2OperationsAdaptiveGroups || [];

    for (const metric of metrics) {
      const requests = metric.sum.requests || 0;
      const actionType = metric.dimensions.actionType.toLowerCase();

      let cost = 0;
      // Class A: ListBuckets, PutBucket, ListObjects, PutObject, CopyObject, etc.
      if (['put', 'post', 'list', 'copy'].some(op => actionType.includes(op))) {
        cost = requests * PRICING.R2.classAOperations;
      } else {
        // Class B: GetObject, HeadObject, HeadBucket, etc.
        cost = requests * PRICING.R2.classBOperations;
      }

      const timestamp = dateToUnixTimestamp(metric.dimensions.date);
      env.COST_METRICS.writeDataPoint({
        indexes: [accountId],
        blobs: ['R2', actionType],
        doubles: [timestamp, cost, requests],
      });
    }

    console.log(`Wrote ${metrics.length} R2 metrics`);
  } catch (error) {
    console.log('R2 collection skipped:', error);
  }
}

export async function collectQueuesMetrics(
  env: Env,
  accountId: string,
  apiToken: string,
  customStartDate?: Date,
  customEndDate?: Date
): Promise<void> {
  const query = `
    query GetQueuesMetrics($accountTag: String!, $start: Date!, $end: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          queuesOperationsAdaptiveGroups(
            filter: { date_geq: $start, date_leq: $end }
            limit: 10000
          ) {
            sum {
              operations
            }
            dimensions {
              date
            }
          }
        }
      }
    }
  `;

  const endDate = customEndDate || new Date();
  const startDate = customStartDate || new Date(endDate.getTime() - 24 * 60 * 60 * 1000);

  const variables = {
    accountTag: accountId,
    start: startDate.toISOString().split('T')[0],
    end: endDate.toISOString().split('T')[0],
  };

  try {
    const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiToken}`,
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
      console.log('Queues metrics not available or no data');
      return;
    }

    const data = await response.json() as any;

    if (data.errors) {
      console.log('Queues GraphQL errors (product may not be in use)');
      return;
    }

    const metrics = data.data?.viewer?.accounts?.[0]?.queuesOperationsAdaptiveGroups || [];

    for (const metric of metrics) {
      const operations = metric.sum.operations || 0;
      const cost = operations * PRICING.Queues.operations;
      const timestamp = dateToUnixTimestamp(metric.dimensions.date);

      env.COST_METRICS.writeDataPoint({
        indexes: [accountId],
        blobs: ['Queues', 'operations'],
        doubles: [timestamp, cost, operations],
      });
    }

    console.log(`Wrote ${metrics.length} Queues metrics`);
  } catch (error) {
    console.log('Queues collection skipped:', error);
  }
}

export async function collectAIMetrics(
  env: Env,
  accountId: string,
  apiToken: string,
  customStartDate?: Date,
  customEndDate?: Date
): Promise<void> {
  const query = `
    query GetAIMetrics($accountTag: String!, $start: Date!, $end: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          aiInvocationsAdaptiveGroups(
            filter: { date_geq: $start, date_leq: $end }
            limit: 10000
          ) {
            sum {
              requests
            }
            dimensions {
              date
            }
          }
        }
      }
    }
  `;

  const endDate = customEndDate || new Date();
  const startDate = customStartDate || new Date(endDate.getTime() - 24 * 60 * 60 * 1000);

  const variables = {
    accountTag: accountId,
    start: startDate.toISOString().split('T')[0],
    end: endDate.toISOString().split('T')[0],
  };

  try {
    const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiToken}`,
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
      console.log('AI metrics not available or no data');
      return;
    }

    const data = await response.json() as any;

    if (data.errors) {
      console.log('AI GraphQL errors (product may not be in use)');
      return;
    }

    const metrics = data.data?.viewer?.accounts?.[0]?.aiInvocationsAdaptiveGroups || [];

    for (const metric of metrics) {
      const requests = metric.sum.requests || 0;
      // Rough estimate - actual cost depends on model and neurons used
      const cost = requests * PRICING.AI.neurons;
      const timestamp = dateToUnixTimestamp(metric.dimensions.date);

      env.COST_METRICS.writeDataPoint({
        indexes: [accountId],
        blobs: ['AI', 'inference'],
        doubles: [timestamp, cost, requests],
      });
    }

    console.log(`Wrote ${metrics.length} AI metrics`);
  } catch (error) {
    console.log('AI collection skipped:', error);
  }
}

export async function collectLoadBalancerMetrics(
  env: Env,
  accountId: string,
  apiToken: string,
  customStartDate?: Date,
  customEndDate?: Date
): Promise<void> {
  const query = `
    query GetLBMetrics($accountTag: String!, $start: Date!, $end: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          loadBalancingRequestsAdaptiveGroups(
            filter: { date_geq: $start, date_leq: $end }
            limit: 10000
          ) {
            sum {
              requests
            }
            dimensions {
              date
            }
          }
        }
      }
    }
  `;

  const endDate = customEndDate || new Date();
  const startDate = customStartDate || new Date(endDate.getTime() - 24 * 60 * 60 * 1000);

  const variables = {
    accountTag: accountId,
    start: startDate.toISOString().split('T')[0],
    end: endDate.toISOString().split('T')[0],
  };

  try {
    const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiToken}`,
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
      console.log('Load Balancer metrics not available or no data');
      return;
    }

    const data = await response.json() as any;

    if (data.errors) {
      console.log('Load Balancer GraphQL errors (product may not be in use)');
      return;
    }

    const metrics = data.data?.viewer?.accounts?.[0]?.loadBalancingRequestsAdaptiveGroups || [];

    for (const metric of metrics) {
      const requests = metric.sum.requests || 0;
      const cost = requests * PRICING.LoadBalancer.requests;
      const timestamp = dateToUnixTimestamp(metric.dimensions.date);

      env.COST_METRICS.writeDataPoint({
        indexes: [accountId],
        blobs: ['Load Balancer', 'requests'],
        doubles: [timestamp, cost, requests],
      });
    }

    console.log(`Wrote ${metrics.length} Load Balancer metrics`);
  } catch (error) {
    console.log('Load Balancer collection skipped:', error);
  }
}

export async function collectDNSMetrics(
  env: Env,
  accountId: string,
  apiToken: string,
  customStartDate?: Date,
  customEndDate?: Date
): Promise<void> {
  const query = `
    query GetDNSMetrics($accountTag: String!, $start: Date!, $end: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          dnsAnalyticsAdaptiveGroups(
            filter: { date_geq: $start, date_leq: $end }
            limit: 10000
          ) {
            sum {
              queryCount
            }
            dimensions {
              date
            }
          }
        }
      }
    }
  `;

  const endDate = customEndDate || new Date();
  const startDate = customStartDate || new Date(endDate.getTime() - 24 * 60 * 60 * 1000);

  const variables = {
    accountTag: accountId,
    start: startDate.toISOString().split('T')[0],
    end: endDate.toISOString().split('T')[0],
  };

  try {
    const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiToken}`,
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
      console.log('DNS metrics not available or no data');
      return;
    }

    const data = await response.json() as any;

    if (data.errors) {
      console.log('DNS GraphQL errors (product may not be in use)');
      return;
    }

    const metrics = data.data?.viewer?.accounts?.[0]?.dnsAnalyticsAdaptiveGroups || [];

    for (const metric of metrics) {
      const queries = metric.sum.queryCount || 0;
      const cost = queries * PRICING.DNS.queries;
      const timestamp = dateToUnixTimestamp(metric.dimensions.date);

      env.COST_METRICS.writeDataPoint({
        indexes: [accountId],
        blobs: ['DNS', 'queries'],
        doubles: [timestamp, cost, queries],
      });
    }

    console.log(`Wrote ${metrics.length} DNS metrics`);
  } catch (error) {
    console.log('DNS collection skipped:', error);
  }
}

export async function collectPagesMetrics(
  env: Env,
  accountId: string,
  apiToken: string,
  customStartDate?: Date,
  customEndDate?: Date
): Promise<void> {
  const query = `
    query GetPagesMetrics($accountTag: String!, $start: Date!, $end: Date!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          pagesInvocationsAdaptiveGroups(
            filter: { date_geq: $start, date_leq: $end }
            limit: 10000
          ) {
            sum {
              requests
            }
            dimensions {
              date
            }
          }
        }
      }
    }
  `;

  const endDate = customEndDate || new Date();
  const startDate = customStartDate || new Date(endDate.getTime() - 24 * 60 * 60 * 1000);

  const variables = {
    accountTag: accountId,
    start: startDate.toISOString().split('T')[0],
    end: endDate.toISOString().split('T')[0],
  };

  try {
    const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiToken}`,
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
      console.log('Pages metrics not available or no data');
      return;
    }

    const data = await response.json() as any;

    if (data.errors) {
      console.log('Pages GraphQL errors (product may not be in use)');
      return;
    }

    const metrics = data.data?.viewer?.accounts?.[0]?.pagesInvocationsAdaptiveGroups || [];

    for (const metric of metrics) {
      const requests = metric.sum.requests || 0;
      const cost = requests * PRICING.Pages.requests;
      const timestamp = dateToUnixTimestamp(metric.dimensions.date);

      env.COST_METRICS.writeDataPoint({
        indexes: [accountId],
        blobs: ['Pages', 'requests'],
        doubles: [timestamp, cost, requests],
      });
    }

    console.log(`Wrote ${metrics.length} Pages metrics`);
  } catch (error) {
    console.log('Pages collection skipped:', error);
  }
}

export async function collectSSLMetrics(
  env: Env,
  accountId: string,
  apiToken: string,
  customStartDate?: Date,
  customEndDate?: Date
): Promise<void> {
  // SSL Custom Hostnames are billed monthly, not per-request
  // We'll fetch the count of active custom hostnames
  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/custom_hostnames?per_page=1`,
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiToken}`,
        },
      }
    );

    if (!response.ok) {
      console.log('SSL metrics not available or no data');
      return;
    }

    const data = await response.json() as any;

    if (data.errors && data.errors.length > 0) {
      console.log('SSL API errors (product may not be in use)');
      return;
    }

    const hostnameCount = data.result_info?.total_count || 0;

    if (hostnameCount > 0) {
      // Calculate monthly cost (prorated for the time period)
      const cost = hostnameCount * PRICING.SSL.customHostnames;
      const date = customEndDate || new Date();
      const timestamp = Math.floor(date.getTime() / 1000);

      env.COST_METRICS.writeDataPoint({
        indexes: [accountId],
        blobs: ['SSL', 'custom_hostnames'],
        doubles: [timestamp, cost, hostnameCount],
      });

      console.log(`Wrote SSL metrics: ${hostnameCount} custom hostnames at ${timestamp}`);
    }
  } catch (error) {
    console.log('SSL collection skipped:', error);
  }
}

export async function collectZonesMetrics(
  env: Env,
  accountId: string,
  apiToken: string,
  customStartDate?: Date,
  customEndDate?: Date
): Promise<void> {
  // Zones are billed monthly
  // We'll fetch the count of active zones
  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/zones?account.id=${accountId}&per_page=1`,
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiToken}`,
        },
      }
    );

    if (!response.ok) {
      console.log('Zones metrics not available or no data');
      return;
    }

    const data = await response.json() as any;

    if (data.errors && data.errors.length > 0) {
      console.log('Zones API errors');
      return;
    }

    const zoneCount = data.result_info?.total_count || 0;

    if (zoneCount > 0) {
      // Calculate monthly cost (prorated for the time period)
      const cost = zoneCount * PRICING.Zones.enterprise;
      const date = customEndDate || new Date();
      const timestamp = Math.floor(date.getTime() / 1000);

      env.COST_METRICS.writeDataPoint({
        indexes: [accountId],
        blobs: ['Zones', 'enterprise'],
        doubles: [timestamp, cost, zoneCount],
      });

      console.log(`Wrote Zones metrics: ${zoneCount} zones`);
    }
  } catch (error) {
    console.log('Zones collection skipped:', error);
  }
}
