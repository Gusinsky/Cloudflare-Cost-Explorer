interface Env {
  ASSETS: Fetcher;
  COST_METRICS: AnalyticsEngineDataset;
  PRICING_CONFIG: KVNamespace;
  CLOUDFLARE_ACCOUNT_ID: string;
  CLOUDFLARE_API_TOKEN: string;
}

interface ContextOptions {
  req: Request;
  env: Env;
  ctx: ExecutionContext;
}

export function createContext({ req, env, ctx }: ContextOptions) {
  return {
    req,
    env,
    ctx,
  };
}

export type Context = ReturnType<typeof createContext>;
