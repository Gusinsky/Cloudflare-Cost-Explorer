import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, useEffect } from 'react';
import { format, subDays } from 'date-fns';
import { DateRange } from 'react-day-picker';
import { trpc } from '@/lib/trpc';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DateRangePicker } from '@/components/DateRangePicker';
import { CostDataTable } from '@/components/CostDataTable';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { AreaChart, Area, CartesianGrid, XAxis, YAxis } from 'recharts';
import { DollarSign, TrendingUp, Calendar, Settings, X, RefreshCw, ChevronDown, Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/')({
  component: HomePage,
});

function HomePage() {
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: subDays(new Date(), 30),
    to: new Date(),
  });

  const [groupBy, setGroupBy] = useState<'day' | 'week' | 'month'>('day');
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);

  const startDate = dateRange?.from
    ? format(dateRange.from, 'yyyy-MM-dd HH:mm:ss')
    : format(subDays(new Date(), 30), 'yyyy-MM-dd HH:mm:ss');
  const endDate = dateRange?.to
    ? format(dateRange.to, 'yyyy-MM-dd HH:mm:ss')
    : format(new Date(), 'yyyy-MM-dd HH:mm:ss');

  // Calculate days in range
  const daysInRange = dateRange?.from && dateRange?.to
    ? Math.ceil((dateRange.to.getTime() - dateRange.from.getTime()) / (1000 * 60 * 60 * 24))
    : 30;

  // Fetch available products
  const { data: availableProducts = [], isLoading: productsLoading, error: productsError } = trpc.getProducts.useQuery(undefined, {
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });

  // Debug logging
  useEffect(() => {
    console.log('=== PRODUCTS DEBUG ===');
    console.log('Available products:', availableProducts);
    console.log('Products array length:', availableProducts?.length);
    console.log('Products loading:', productsLoading);
    console.log('Products error:', productsError);
    if (productsError) {
      console.error('Products error details:', productsError);
    }
  }, [availableProducts, productsLoading, productsError]);

  useEffect(() => {
    console.log('=== QUERY PARAMS CHANGED ===');
    console.log('Start date:', startDate);
    console.log('End date:', endDate);
    console.log('Group by:', groupBy);
    console.log('Selected products:', selectedProducts);
  }, [startDate, endDate, groupBy, selectedProducts]);

  // Fetch cost metrics with product filter
  const { data: metrics, isLoading: metricsLoading, refetch: refetchMetrics } = trpc.getCostMetrics.useQuery(
    {
      startDate,
      endDate,
      groupBy,
      products: selectedProducts.length > 0 ? selectedProducts : undefined,
    },
    {
      staleTime: 0, // Always refetch on param change
      refetchOnMount: true,
      refetchOnWindowFocus: false,
    }
  );

  // Fetch cost summary
  const { data: summary, isLoading: summaryLoading, refetch: refetchSummary } = trpc.getCostSummary.useQuery(
    {
      startDate,
      endDate,
    },
    {
      staleTime: 0, // Always refetch on param change
      refetchOnMount: true,
      refetchOnWindowFocus: false,
    }
  );

  // Debug metrics state
  useEffect(() => {
    console.log('=== METRICS STATE ===');
    console.log('Metrics loading:', metricsLoading);
    console.log('Metrics count:', metrics?.length);
    console.log('Summary loading:', summaryLoading);
  }, [metricsLoading, metrics, summaryLoading]);

  // Calculate total cost
  const totalCost = summary?.reduce((acc, item) => acc + item.total_cost, 0) || 0;

  // Format cost with appropriate precision
  const formatCost = (cost: number): string => {
    if (cost === 0) return '$0.00';
    if (cost >= 1) return `$${cost.toFixed(2)}`;
    if (cost >= 0.01) return `$${cost.toFixed(4)}`;
    // For very small amounts, show up to 6 decimals, removing trailing zeros
    return `$${cost.toFixed(6).replace(/\.?0+$/, '')}`;
  };

  // Prepare chart data - aggregate by date, filtered by selected products
  const chartData = metrics
    ?.filter((item) => selectedProducts.length === 0 || selectedProducts.includes(item.product))
    ?.reduce((acc, item) => {
      const existing = acc.find((d) => d.date === item.date);
      if (existing) {
        existing[item.product] = (existing[item.product] || 0) + item.total_cost;
      } else {
        acc.push({
          date: item.date,
          [item.product]: item.total_cost,
        });
      }
      return acc;
    }, [] as any[]) || [];

  // Get unique products for chart config (filtered)
  const products = [...new Set(
    metrics
      ?.filter((m) => selectedProducts.length === 0 || selectedProducts.includes(m.product))
      ?.map((m) => m.product) || []
  )];
  
  const chartConfig: ChartConfig = {
    Workers: {
      label: 'Workers',
      color: 'hsl(var(--chart-1))',
    },
    KV: {
      label: 'KV',
      color: 'hsl(var(--chart-2))',
    },
    D1: {
      label: 'D1',
      color: 'hsl(var(--chart-3))',
    },
    R2: {
      label: 'R2',
      color: 'hsl(var(--chart-4))',
    },
    'Durable Objects': {
      label: 'Durable Objects',
      color: 'hsl(var(--chart-5))',
    },
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <img 
            src="https://upload.wikimedia.org/wikipedia/commons/4/4b/Cloudflare_Logo.svg" 
            alt="Cloudflare" 
            className="h-10 opacity-60 dark:invert"
          />
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Cost Explorer</h1>
            <p className="text-muted-foreground">
              Track and analyze your Cloudflare consumption costs
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              refetchMetrics();
              refetchSummary();
            }}
            disabled={metricsLoading || summaryLoading}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${metricsLoading || summaryLoading ? 'animate-spin' : ''}`} />
            Refresh Data
          </Button>
          <Link to="/settings">
            <Button variant="outline" size="sm">
              <Settings className="h-4 w-4 mr-2" />
              Settings
            </Button>
          </Link>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Filters</CardTitle>
              <CardDescription>Filter and customize your cost analysis</CardDescription>
            </div>
            {(metricsLoading || summaryLoading) && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <RefreshCw className="h-4 w-4 animate-spin" />
                Loading data...
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Date Range</label>
              <DateRangePicker date={dateRange} onDateChange={setDateRange} />
            </div>
            
            <div>
              <label className="text-sm font-medium mb-2 block">
                Time Aggregation
              </label>
              <Select 
                value={groupBy} 
                onValueChange={(value: 'day' | 'week' | 'month') => {
                  console.log('Time aggregation changed to:', value);
                  setGroupBy(value);
                }}
                disabled={metricsLoading}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="day">Daily (by day)</SelectItem>
                  <SelectItem value="week">Weekly (by week)</SelectItem>
                  <SelectItem value="month">Monthly (by month)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-sm font-medium mb-2 block">
                Products {productsLoading && <span className="text-xs text-muted-foreground">(loading...)</span>}
              </label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    className="w-[200px] justify-between"
                    disabled={productsLoading}
                  >
                    {selectedProducts.length === 0
                      ? 'All Products'
                      : `${selectedProducts.length} selected`}
                    <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[200px] p-0">
                  <div className="max-h-[300px] overflow-y-auto p-1">
                    <div
                      className="flex items-center space-x-2 rounded-sm px-2 py-1.5 cursor-pointer hover:bg-accent"
                      onClick={() => setSelectedProducts([])}
                    >
                      <Checkbox
                        checked={selectedProducts.length === 0}
                        onCheckedChange={() => setSelectedProducts([])}
                      />
                      <label className="text-sm font-medium cursor-pointer flex-1">
                        All Products
                      </label>
                    </div>
                    {availableProducts && availableProducts.length > 0 ? (
                      availableProducts.map((product) => (
                        <div
                          key={product}
                          className="flex items-center space-x-2 rounded-sm px-2 py-1.5 cursor-pointer hover:bg-accent"
                          onClick={() => {
                            setSelectedProducts((prev) =>
                              prev.includes(product)
                                ? prev.filter((p) => p !== product)
                                : [...prev, product]
                            );
                          }}
                        >
                          <Checkbox
                            checked={selectedProducts.includes(product)}
                            onCheckedChange={(checked) => {
                              if (checked) {
                                setSelectedProducts((prev) => [...prev, product]);
                              } else {
                                setSelectedProducts((prev) => prev.filter((p) => p !== product));
                              }
                            }}
                          />
                          <label className="text-sm cursor-pointer flex-1">
                            {product}
                          </label>
                        </div>
                      ))
                    ) : !productsLoading ? (
                      <div className="px-2 py-1.5 text-sm text-muted-foreground">
                        {productsError ? 'Error loading products' : 'No products found'}
                      </div>
                    ) : null}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          {/* Active Filters */}
          {selectedProducts.length > 0 && (
            <div className="flex items-center gap-2 pt-2 border-t">
              <span className="text-sm text-muted-foreground">Active filters:</span>
              {selectedProducts.map((product) => (
                <Badge key={product} variant="secondary" className="gap-1">
                  {product}
                  <button
                    onClick={() => setSelectedProducts(selectedProducts.filter((p) => p !== product))}
                    className="ml-1 hover:text-destructive"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedProducts([])}
                className="h-6 text-xs"
              >
                Clear all
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Cost</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {summaryLoading ? '...' : formatCost(totalCost)}
            </div>
            <p className="text-xs text-muted-foreground">
              {daysInRange} day{daysInRange !== 1 ? 's' : ''} selected
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Top Product</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {summaryLoading ? '...' : summary?.[0]?.product || 'N/A'}
            </div>
            <p className="text-xs text-muted-foreground">
              {summary?.[0] ? formatCost(summary[0].total_cost) : '$0.00'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Date Range</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{daysInRange} Days</div>
            <p className="text-xs text-muted-foreground">
              {dateRange?.from ? format(dateRange.from, 'MMM d') : 'N/A'} -{' '}
              {dateRange?.to ? format(dateRange.to, 'MMM d') : 'N/A'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Cost Trend Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Cost Trends</CardTitle>
          <CardDescription>Daily cost breakdown by product</CardDescription>
        </CardHeader>
        <CardContent>
          {metricsLoading ? (
            <div className="flex items-center justify-center h-[400px]">
              <p className="text-muted-foreground">Loading chart data...</p>
            </div>
          ) : chartData.length === 0 ? (
            <div className="flex items-center justify-center h-[400px]">
              <p className="text-muted-foreground">
                No data available. Start collecting metrics to see your costs.
              </p>
            </div>
          ) : (
            <ChartContainer config={chartConfig} className="h-[400px] w-full">
              <AreaChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(value) => format(new Date(value), 'MMM d')}
                />
                <YAxis tickFormatter={(value) => `$${value}`} />
                <ChartTooltip 
                  content={<ChartTooltipContent 
                    formatter={(value) => `$${typeof value === 'number' ? value.toFixed(6).replace(/\.?0+$/, '') : value}`}
                  />} 
                />
                {products.map((product) => (
                  <Area
                    key={product}
                    type="monotone"
                    dataKey={product}
                    stackId="1"
                    stroke={chartConfig[product as keyof typeof chartConfig]?.color}
                    fill={chartConfig[product as keyof typeof chartConfig]?.color}
                  />
                ))}
              </AreaChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      {/* Product Breakdown */}
      <Card>
        <CardHeader>
          <CardTitle>Product Breakdown</CardTitle>
          <CardDescription>Cost by Cloudflare product</CardDescription>
        </CardHeader>
        <CardContent>
          {summaryLoading ? (
            <p className="text-muted-foreground">Loading...</p>
          ) : (
            <div className="space-y-4">
              {summary?.map((item) => (
                <div key={item.product} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div
                      className="h-3 w-3 rounded-full"
                      style={{
                        backgroundColor:
                          chartConfig[item.product as keyof typeof chartConfig]?.color ||
                          'hsl(var(--muted))',
                      }}
                    />
                    <span className="font-medium">{item.product}</span>
                  </div>
                  <span className="text-muted-foreground">{formatCost(item.total_cost)}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Detailed Cost Table */}
      <Card>
        <CardHeader>
          <CardTitle>Detailed Cost Breakdown</CardTitle>
          <CardDescription>
            All metrics by date, product, and service type. Click column headers to sort.
            {selectedProducts.length > 0 && (
              <span className="text-primary font-medium"> • Filtered to: {selectedProducts.join(', ')}</span>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {metricsLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : metrics && metrics.length > 0 ? (
            <CostDataTable data={metrics} />
          ) : (
            <div className="flex items-center justify-center h-32 text-muted-foreground">
              No data available for the selected filters. Try adjusting your date range or product selection.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
