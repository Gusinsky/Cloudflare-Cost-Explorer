import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { appRouter } from './trpc/router';
import { createContext } from './trpc/context';

interface Env {
  ASSETS: Fetcher;
  COST_METRICS: AnalyticsEngineDataset;
  PRICING_CONFIG: KVNamespace;
  CLOUDFLARE_ACCOUNT_ID: string;
  CLOUDFLARE_API_TOKEN: string;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Handle tRPC API requests
    if (url.pathname.startsWith('/trpc')) {
      return fetchRequestHandler({
        endpoint: '/trpc',
        req: request,
        router: appRouter,
        createContext: () => createContext({ req: request, env, ctx }),
      });
    }

    // Serve static assets (React frontend)
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
