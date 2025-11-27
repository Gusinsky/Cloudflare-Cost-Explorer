# Cost Collector Worker

Scheduled worker that collects Cloudflare usage metrics and writes cost data to Analytics Engine.

## Features

- **Scheduled Collection**: Runs every 6 hours via cron trigger
- **Manual Trigger**: Visit `/collect` endpoint to trigger collection manually
- **GraphQL Integration**: Fetches metrics from Cloudflare's GraphQL Analytics API
- **Multi-Product Support**:
  - Workers (requests)
  - KV (read/write/delete/list operations)
  - Durable Objects (requests)
  - D1 (rows read/written) - ready to add
  - R2 (storage/operations) - ready to add

## Configuration

### 1. Set Environment Variables

Create `.dev.vars` file:
```bash
CLOUDFLARE_ACCOUNT_ID=your-account-id
CLOUDFLARE_API_TOKEN=your-api-token-with-analytics-read
```

### 2. API Token Permissions

Your API token needs:
- **Account Analytics: Read** permission

Create at: https://dash.cloudflare.com/profile/api-tokens

## Development

```bash
# Run locally with wrangler
pnpm dev

# Trigger collection manually
curl http://localhost:8787/collect

# Deploy to Cloudflare
pnpm deploy
```

## How It Works

1. **Scheduled Trigger**: Cron runs every 6 hours (`0 */6 * * *`)
2. **Fetch Metrics**: Queries Cloudflare GraphQL API for last 24 hours
3. **Calculate Costs**: Applies pricing estimates to usage metrics
4. **Write to Analytics Engine**: Uses `writeDataPoint()` with:
   - `indexes`: [accountId] - for proper sampling
   - `blobs`: [product, serviceType] - dimensions for filtering
   - `doubles`: [cost, usage] - numeric metrics

## Pricing Estimates

Adjust pricing in `src/index.ts` based on your plan:

```typescript
const PRICING = {
  Workers: { requests: 0.15 / 1_000_000 },
  KV: {
    read: 0.50 / 10_000_000,
    write: 5.00 / 1_000_000,
  },
  // ... etc
};
```

## Data Structure

Each data point written to Analytics Engine:

```typescript
{
  indexes: ['account-id'],           // For sampling
  blobs: ['Workers', 'compute'],     // Product and service type
  doubles: [0.0015, 10000]           // [cost in USD, usage count]
}
```

## Extending

To add more products (D1, R2, etc.):

1. Add GraphQL query function (see `collectWorkersMetrics` as template)
2. Add pricing to `PRICING` object
3. Call function in `collectMetrics()`
4. Deploy

## Troubleshooting

**No data appearing?**
- Check API token has correct permissions
- Verify account ID is correct
- Check worker logs: `wrangler tail`
- Manually trigger: `curl https://your-worker.workers.dev/collect`

**GraphQL errors?**
- Ensure you have usage data for the products you're querying
- Some products may not have data if not in use
- Check Cloudflare dashboard for available metrics
