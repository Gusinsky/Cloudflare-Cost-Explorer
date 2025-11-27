# Cloudflare Cost Explorer

![Cloudflare Logo](https://upload.wikimedia.org/wikipedia/commons/4/4b/Cloudflare_Logo.svg)

Track and visualize your Cloudflare costs in real-time. This tool helps you understand where your money goes across Workers, KV, Durable Objects, R2, D1, and other Cloudflare services.

## Quick Deploy

Deploy both components to get started:

### Cost Explorer (Dashboard & API)
[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/YOUR_USERNAME/CostExplorer&subdirectory=apps/cost-explorer)

### Cost Collector (Data Collection)
[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/YOUR_USERNAME/CostExplorer&subdirectory=apps/cost-collector)

> **Note**: You need to deploy both workers. The collector gathers usage data every 6 hours, while the explorer provides the dashboard interface.

---

## What This Does

This application tracks your Cloudflare usage and calculates costs based on your pricing. It collects data from Cloudflare's analytics APIs and stores it in Analytics Engine, giving you:

- **Cost trends over time** - See how your spending changes day by day
- **Product breakdown** - Know exactly how much each service costs
- **Flexible filtering** - View costs by date range, product, or service type
- **Custom pricing** - Configure your own pricing rates for accurate cost tracking
- **Historical backfill** - Import past usage data to see long-term trends

## Features

### Dashboard
- 📊 **Visual charts** showing cost trends and product breakdown
- 🔍 **Smart filtering** by date range, products, and time periods
- 💰 **Cost summaries** with top products and total spend
- 📈 **Time aggregation** - view daily, weekly, or monthly totals
- 🎨 **Clean interface** built with modern UI components
- 🌓 **Dark mode** support

### Settings
- ⚙️ **Custom pricing** - set your own rates for each Cloudflare product
- 🔄 **Manual collection** - trigger data collection on demand
- ⏮️ **Backfill** - collect historical data (up to 90 days)
- 💾 **Persistent config** - pricing stored in KV namespace

### Data Collection
- 🤖 **Automatic** - runs every 6 hours via cron schedule
- 📦 **Comprehensive** - tracks 15+ Cloudflare products
- 🔐 **Secure** - uses your API token with read-only permissions
- ⚡ **Fast** - optimized queries with rate limiting

## Supported Products

The collector tracks usage and calculates costs for:

- **Compute**: Workers, Durable Objects, Pages
- **Storage**: KV, D1, R2, Queues
- **AI & ML**: Workers AI, Vectorize, Hyperdrive
- **Networking**: Load Balancer, DNS
- **Security**: SSL Custom Hostnames, Zones (Enterprise)

## How It Works

1. **Collection**: The cost-collector worker fetches usage metrics from Cloudflare's GraphQL API
2. **Calculation**: It applies your pricing configuration to calculate costs
3. **Storage**: Data is written to Analytics Engine for fast querying
4. **Visualization**: The cost-explorer dashboard queries and displays your data

## Manual Setup

If you prefer to deploy manually instead of using the deploy buttons:

### Prerequisites

- Node.js 18 or later
- pnpm package manager
- Cloudflare account with Workers enabled
- Cloudflare API token with Analytics:Read permissions

### Installation

```bash
# Clone the repository
git clone https://github.com/Gusinsky/CostExplorer.git
cd CostExplorer

# Install dependencies
pnpm install

# Set up environment variables for cost-explorer
cd apps/cost-explorer
cp .dev.vars.example .dev.vars
# Edit .dev.vars with your credentials

# Set up environment variables for cost-collector
cd ../cost-collector
cp .dev.vars.example .dev.vars
# Edit .dev.vars with your credentials
```

### Configuration

1. **Get your Account ID**: Find it in the Cloudflare dashboard sidebar
2. **Create an API Token**: 
   - Go to [Cloudflare Dashboard > API Tokens](https://dash.cloudflare.com/profile/api-tokens)
   - Create a token with **Analytics:Read** permissions
3. **Update `.dev.vars` files** in both apps with your credentials

### Development

```bash
# Run the dashboard (from project root)
pnpm --filter cost-explorer run dev

# Run the collector (in a separate terminal)
pnpm --filter cost-collector run dev
```

The dashboard will be available at `http://localhost:3000`

### Deployment

```bash
# Deploy the cost-explorer
pnpm --filter cost-explorer run deploy

# Deploy the cost-collector
pnpm --filter cost-collector run deploy
```

### First-Time Setup

After deploying, you'll need to:

1. **Seed default pricing**: Visit `https://your-collector.workers.dev/seed-pricing`
2. **Trigger first collection**: Visit `https://your-collector.workers.dev/collect`
3. **Wait 30 seconds** for data to appear in the dashboard

## Project Structure

```
CostExplorer/
├── apps/
│   ├── cost-explorer/          # Dashboard application
│   │   ├── src/                # React frontend
│   │   │   ├── routes/         # Page components
│   │   │   ├── components/     # UI components
│   │   │   └── lib/            # Utilities
│   │   ├── worker/             # tRPC API backend
│   │   └── wrangler.jsonc      # Worker configuration
│   │
│   └── cost-collector/         # Data collection worker
│       ├── src/
│       │   ├── index.ts        # Main collector logic
│       │   └── additional-collectors.ts  # Product-specific collectors
│       └── wrangler.jsonc      # Worker configuration
│
└── packages/
    └── data-ops/               # Shared utilities (future use)
```

## Technology Stack

- **Frontend**: React 19, TanStack Router, TanStack Query
- **Backend**: Cloudflare Workers, Hono, tRPC
- **Database**: Analytics Engine (time-series data), KV (configuration)
- **UI**: shadcn/ui, Tailwind CSS v4, Recharts
- **Build**: Vite, TypeScript
- **Package Manager**: pnpm (monorepo)

## API Endpoints

### Cost Collector

- `GET /collect` - Manually trigger data collection
- `GET /backfill?days=30` - Backfill historical data (max 90 days)
- `GET /test-data` - Generate fake data for testing
- `GET /seed-pricing` - Initialize default pricing in KV
- `GET /check-data` - Diagnostic endpoint to see available dates

### Cost Explorer

The dashboard uses tRPC for type-safe API calls. Available procedures:

- `getCostMetrics` - Query cost data with filters
- `getCostSummary` - Get aggregated totals
- `getProducts` - List available products
- `pricing.getPricing` - Get current pricing configuration
- `pricing.updatePricing` - Update pricing configuration
- `pricing.resetPricing` - Reset to default pricing

## Customization

### Pricing Configuration

You can customize pricing for any product through the Settings page in the dashboard, or by directly updating the KV namespace:

```bash
# View current pricing
wrangler kv:key get --binding=PRICING_CONFIG pricing

# Update pricing programmatically
curl -X POST https://your-explorer.workers.dev/trpc/pricing.updatePricing \
  -H "Content-Type: application/json" \
  -d '{"Workers": {"requests": 0.15}}'
```

### Collection Schedule

The collector runs every 6 hours by default. To change this, edit the cron schedule in `apps/cost-collector/wrangler.jsonc`:

```jsonc
{
  "triggers": {
    "crons": ["0 */6 * * *"]  // Change to your preferred schedule
  }
}
```

## Troubleshooting

### No data showing in dashboard

1. Check if the collector has run: `curl https://your-collector.workers.dev/check-data`
2. Trigger manual collection: `curl https://your-collector.workers.dev/collect`
3. Wait 30 seconds and refresh the dashboard

### Products dropdown is empty

The products list is populated from your data. If you just deployed, you need to collect data first.

### Time aggregation not working

With only 1-2 days of data, weekly/monthly views will look similar to daily. Collect more data or use `/test-data` to generate sample data.

### Pricing changes not reflected

Pricing changes only affect future collections. To update historical data with new pricing, use the Backfill feature in Settings.

### Backfill shows no historical data

If you run backfill but still only see recent dates:

1. **Check what exists**: `curl https://your-collector.workers.dev/check-data`
2. **Verify the cause**: Cloudflare's GraphQL API only returns data for dates when your services had actual usage
3. **Common reasons**:
   - Services were created recently (even if your account is old)
   - Zero usage/requests before that date
   - Some products don't expose historical analytics
4. **For testing**: Use `/test-data` to generate 30 days of sample data
