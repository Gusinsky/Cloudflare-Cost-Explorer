import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, useEffect } from 'react';
import { trpc } from '@/lib/trpc';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2, RotateCcw, Save, ArrowLeft, Play, Clock, Database } from 'lucide-react';
import { Separator } from '@/components/ui/separator';

export const Route = createFileRoute('/settings')({
  component: SettingsPage,
});

interface PricingConfig {
  [product: string]: {
    [metric: string]: number;
  };
}

function SettingsPage() {
  const [pricing, setPricing] = useState<PricingConfig | null>(null);
  const [isModified, setIsModified] = useState(false);
  const [isCollecting, setIsCollecting] = useState(false);
  const [isBackfilling, setIsBackfilling] = useState(false);
  const [backfillDays, setBackfillDays] = useState(30);

  // Fetch current pricing
  const { data, isLoading, refetch } = trpc.pricing.getPricing.useQuery();

  // Update pricing state when data is fetched
  useEffect(() => {
    if (data) {
      setPricing(data);
      setIsModified(false);
    }
  }, [data]);

  // Update pricing mutation
  const updateMutation = trpc.pricing.updatePricing.useMutation({
    onSuccess: () => {
      toast.success('Pricing configuration saved successfully');
      setIsModified(false);
      refetch();
    },
    onError: (error) => {
      toast.error(error.message || 'Failed to save pricing configuration');
    },
  });

  // Reset pricing mutation
  const resetMutation = trpc.pricing.resetPricing.useMutation({
    onSuccess: () => {
      toast.success('Pricing reset to defaults');
      refetch();
    },
    onError: (error) => {
      toast.error(error.message || 'Failed to reset pricing');
    },
  });

  const handlePriceChange = (product: string, metric: string, value: string) => {
    if (!pricing) return;

    const numValue = parseFloat(value);
    if (isNaN(numValue)) return;

    // Convert user-friendly input back to storage format
    const multiplier = getMetricMultiplier(product, metric);
    const storedValue = numValue / multiplier;

    setPricing({
      ...pricing,
      [product]: {
        ...pricing[product],
        [metric]: storedValue,
      },
    });
    setIsModified(true);
  };

  // Get display multiplier for each metric
  const getMetricMultiplier = (product: string, metric: string): number => {
    const multipliers: Record<string, Record<string, number>> = {
      Workers: { requests: 1_000_000 },
      KV: { read: 10_000_000, write: 1_000_000, delete: 1_000_000, list: 1_000_000, storage: 1_000_000_000 },
      'Durable Objects': { requests: 1_000_000, duration: 1_000_000 },
      D1: { rowsRead: 1_000_000, rowsWritten: 1_000_000, storage: 1_000_000_000 },
      R2: { storage: 1_000_000_000, classAOperations: 1_000_000, classBOperations: 1_000_000 },
      Queues: { operations: 1_000_000 },
      AI: { neurons: 1000 },
      LoadBalancer: { perOrigin: 1, requests: 1_000_000 },
      DNS: { queries: 1_000_000 },
      Pages: { requests: 1_000_000, builds: 1 },
      Vectorize: { queries: 1_000_000, storage: 1_000_000 },
      Hyperdrive: { queries: 1_000_000 },
      SSL: { customHostnames: 1 },
      Zones: { enterprise: 1 },
    };
    return multipliers[product]?.[metric] || 1;
  };

  // Get display value (multiply stored value by unit)
  const getDisplayValue = (product: string, metric: string, value: number): number => {
    const displayValue = value * getMetricMultiplier(product, metric);
    // Round to reasonable precision to avoid scientific notation
    return Math.round(displayValue * 100) / 100;
  };

  const handleSave = () => {
    if (pricing) {
      updateMutation.mutate(pricing);
    }
  };

  const handleReset = () => {
    if (confirm('Are you sure you want to reset all pricing to defaults? This cannot be undone.')) {
      resetMutation.mutate();
    }
  };

  const handleCollect = async () => {
    setIsCollecting(true);
    try {
      const response = await fetch('https://cost-collector.michael-gustafsson.workers.dev/collect');
      if (response.ok) {
        toast.success('Collection started! Data will be available in ~30 seconds.');
      } else {
        throw new Error('Collection failed');
      }
    } catch (error) {
      toast.error('Failed to trigger collection');
    } finally {
      setIsCollecting(false);
    }
  };

  const handleBackfill = async () => {
    if (!confirm(`This will backfill ${backfillDays} days of data. This may take several minutes. Continue?`)) {
      return;
    }
    setIsBackfilling(true);
    try {
      const response = await fetch(
        `https://cost-collector.michael-gustafsson.workers.dev/backfill?days=${backfillDays}`
      );
      if (response.ok) {
        toast.success(`Backfill started for ${backfillDays} days. This will take several minutes.`);
      } else {
        throw new Error('Backfill failed');
      }
    } catch (error) {
      toast.error('Failed to trigger backfill');
    } finally {
      setIsBackfilling(false);
    }
  };

  if (isLoading || !pricing) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const productGroups = {
    'Compute & Serverless': ['Workers', 'Durable Objects', 'Pages'],
    'Storage & Databases': ['KV', 'D1', 'R2', 'Queues'],
    'AI & ML': ['AI', 'Vectorize', 'Hyperdrive'],
    'Networking & Infrastructure': ['LoadBalancer', 'DNS'],
    'Security & Configuration': ['SSL', 'Zones'],
  };

  return (
    <div className="container mx-auto py-6 max-w-7xl">
      {/* Back Button */}
      <div className="mb-4">
        <Link to="/">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dashboard
          </Button>
        </Link>
      </div>

      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Pricing Configuration</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Configure custom pricing for Cloudflare products
          </p>
        </div>
        <img 
          src="https://upload.wikimedia.org/wikipedia/commons/4/4b/Cloudflare_Logo.svg" 
          alt="Cloudflare" 
          className="h-8 opacity-60 dark:invert"
        />
      </div>

      {/* Important Note - Full Width */}
      <div className="mb-6 p-3 bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-lg">
        <p className="text-sm text-blue-900 dark:text-blue-100">
          <strong>💡 Note:</strong> Pricing changes apply to <strong>future cost collections</strong> only. 
          Historical data remains unchanged. The collector runs every 6 hours automatically.
        </p>
      </div>

      {/* Action Buttons */}
      <div className="flex justify-end gap-2 mb-6">
        <Button
          variant="outline"
          size="sm"
          onClick={handleReset}
          disabled={resetMutation.isPending}
        >
          {resetMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
          ) : (
            <RotateCcw className="h-4 w-4 mr-2" />
          )}
          Reset to Defaults
        </Button>
        <Button
          size="sm"
          onClick={handleSave}
          disabled={!isModified || updateMutation.isPending}
        >
          {updateMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
          ) : (
            <Save className="h-4 w-4 mr-2" />
          )}
          Save Changes
        </Button>
      </div>

      {/* Data Collection Triggers */}
      <Card className="mb-6">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">Data Collection</CardTitle>
          <CardDescription className="text-sm">
            Manually trigger data collection with current pricing settings
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="grid gap-3 md:grid-cols-2">
            {/* Immediate Collection */}
            <Card className="border">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Play className="h-3 w-3" />
                  Collect Now
                </CardTitle>
                <CardDescription className="text-xs">
                  Trigger immediate data collection for today
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0 space-y-2">
                <ul className="text-xs space-y-0.5 text-muted-foreground">
                  <li>• Collects last 24 hours</li>
                  <li>• Uses current pricing</li>
                  <li>• Takes ~30 seconds</li>
                </ul>
                <Button
                  onClick={handleCollect}
                  disabled={isCollecting}
                  className="w-full"
                >
                  {isCollecting ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Collecting...
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 mr-2" />
                      Collect Now
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>

            {/* Backfill */}
            <Card className="border">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Clock className="h-3 w-3" />
                  Backfill Historical Data
                </CardTitle>
                <CardDescription className="text-xs">
                  Re-collect past data with current pricing
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0 space-y-2">
                <div className="space-y-3">
                  <Label htmlFor="backfill-days" className="text-sm">
                    Days to backfill (max 90)
                  </Label>
                  <Input
                    id="backfill-days"
                    type="number"
                    min="1"
                    max="90"
                    value={backfillDays}
                    onChange={(e) => setBackfillDays(Math.min(90, Math.max(1, parseInt(e.target.value) || 30)))}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  ⚠️ This will overwrite existing data for the selected period
                </p>
                <Button
                  onClick={handleBackfill}
                  disabled={isBackfilling}
                  variant="secondary"
                  className="w-full"
                >
                  {isBackfilling ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Backfilling...
                    </>
                  ) : (
                    <>
                      <Clock className="h-4 w-4 mr-2" />
                      Start Backfill
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          </div>

          <div className="mt-3 p-2.5 bg-muted rounded-md text-xs">
            <p className="font-medium mb-1">💡 When to use:</p>
            <ul className="space-y-0.5 text-muted-foreground leading-relaxed">
              <li>• <strong>Collect Now:</strong> After changing pricing</li>
              <li>• <strong>Backfill:</strong> Apply new pricing retroactively</li>
              <li>• <strong>Automatic:</strong> Runs every 6 hours (no action needed)</li>
            </ul>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {Object.entries(productGroups).map(([groupName, products]) => (
          <Card key={groupName}>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">{groupName}</CardTitle>
              <CardDescription className="text-xs">
                Configure pricing for {groupName.toLowerCase()} products
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="space-y-4">
                {products.map((product) => {
                  const productPricing = pricing[product];
                  if (!productPricing) return null;

                  return (
                    <div key={product} className="space-y-3">
                      <h3 className="text-base font-semibold">{product}</h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {Object.entries(productPricing).map(([metric, value]) => (
                          <div key={metric} className="space-y-1.5">
                            <Label htmlFor={`${product}-${metric}`} className="text-xs font-medium">
                              {formatMetricName(metric)}
                            </Label>
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                                $
                              </span>
                              <Input
                                id={`${product}-${metric}`}
                                type="number"
                                step="0.01"
                                value={getDisplayValue(product, metric, value)}
                                onChange={(e) =>
                                  handlePriceChange(product, metric, e.target.value)
                                }
                                className="pl-7 h-8 text-sm"
                              />
                            </div>
                            <p className="text-[10px] text-muted-foreground leading-tight">
                              {getMetricDescription(product, metric)}
                            </p>
                          </div>
                        ))}
                      </div>
                      {products.indexOf(product) < products.length - 1 && (
                        <Separator className="my-3" />
                      )}
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {isModified && (
        <div className="fixed bottom-4 right-4 bg-background border rounded-lg shadow-lg p-4 flex items-center gap-4">
          <p className="text-sm font-medium">You have unsaved changes</p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPricing(data);
                setIsModified(false);
              }}
            >
              Discard
            </Button>
            <Button size="sm" onClick={handleSave} disabled={updateMutation.isPending}>
              {updateMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Save className="h-4 w-4 mr-2" />
              )}
              Save
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function formatMetricName(metric: string): string {
  return metric
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (str) => str.toUpperCase())
    .trim();
}

function getMetricDescription(product: string, metric: string): string {
  const descriptions: Record<string, Record<string, string>> = {
    Workers: {
      requests: 'Per million requests',
    },
    KV: {
      read: 'Per 10 million reads',
      write: 'Per million writes',
      delete: 'Per million deletes',
      list: 'Per million lists',
      storage: 'Per GB per month',
    },
    'Durable Objects': {
      requests: 'Per million requests',
      duration: 'Per million GB-seconds',
    },
    D1: {
      rowsRead: 'Per million rows read',
      rowsWritten: 'Per million rows written',
      storage: 'Per GB per month',
    },
    R2: {
      storage: 'Per GB per month',
      classAOperations: 'Per million Class A operations',
      classBOperations: 'Per million Class B operations',
    },
    Queues: {
      operations: 'Per million operations',
    },
    AI: {
      neurons: 'Per 1000 neurons',
    },
    LoadBalancer: {
      perOrigin: 'Per origin per month',
      requests: 'Per million requests',
    },
    DNS: {
      queries: 'Per million queries',
    },
    Pages: {
      requests: 'Per million requests',
      builds: 'Per build (500 free/month)',
    },
    Vectorize: {
      queries: 'Per million queries',
      storage: 'Per million dimensions stored',
    },
    Hyperdrive: {
      queries: 'Per million queries',
    },
    SSL: {
      customHostnames: 'Per hostname per month',
    },
    Zones: {
      enterprise: 'Per zone per month',
    },
  };

  return descriptions[product]?.[metric] || '';
}
