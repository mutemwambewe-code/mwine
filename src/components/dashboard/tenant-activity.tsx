
'use client';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { useRouter } from 'next/navigation';
import { useTenants } from '../tenants/tenant-provider';
import { Skeleton } from '../ui/skeleton';

// Keyed by status, so a status with no tenants never shifts the others' colours.
const COLORS: Record<string, string> = { Paid: 'hsl(var(--chart-2))', Pending: 'hsl(var(--chart-3))', Overdue: 'hsl(var(--chart-4))' };

const CustomTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    return (
      <Card className="p-2 text-sm shadow-lg">
        <p className="font-bold">{`${payload[0].name}: ${payload[0].value}`}</p>
      </Card>
    );
  }

  return null;
};

export default function TenantActivity() {
  const router = useRouter();
  const { tenants, isInitialized } = useTenants();

  if (!isInitialized) {
    return (
      <Card className="shadow-none h-full">
        <CardHeader>
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </CardHeader>
        <CardContent className="h-[300px] flex items-center justify-center">
          <Skeleton className="h-48 w-48 rounded-full" />
        </CardContent>
      </Card>
    );
  }

  const statusData = [
    { name: 'Paid', value: tenants.filter(t => t.rentStatus === 'Paid').length },
    { name: 'Pending', value: tenants.filter(t => t.rentStatus === 'Pending').length },
    { name: 'Overdue', value: tenants.filter(t => t.rentStatus === 'Overdue').length },
  ];
  const shownData = statusData.filter((d) => d.value > 0);

  const totalTenants = tenants.length;

  const handlePieClick = (data: any) => {
    const status = data.name;
    if (status) {
      router.push(`/tenants?filter=${status}`);
    }
  };

  return (
    <Card className="shadow-none h-full">
      <CardHeader>
        <CardTitle>Rent Payment Status</CardTitle>
        <CardDescription>
          Distribution of tenants by current rent status.
        </CardDescription>
      </CardHeader>
      <CardContent className="h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={shownData}
              cx="50%"
              cy="50%"
              labelLine={true}
              outerRadius={80}
              innerRadius={60}
              fill="#8884d8"
              dataKey="value"
              onClick={handlePieClick}
              className='cursor-pointer'
              label={({ cx, cy, midAngle, innerRadius, outerRadius, value, percent, name }) => {
                const RADIAN = Math.PI / 180;
                const radius = outerRadius + 25;
                const x = cx + radius * Math.cos(-midAngle * RADIAN);
                const y = cy + radius * Math.sin(-midAngle * RADIAN);

                return (
                  <text x={x} y={y} fill="hsl(var(--foreground))" textAnchor={x > cx ? 'start' : 'end'} dominantBaseline="central" className='text-xs font-semibold'>
                    {`${name} (${(percent * 100).toFixed(0)}%)`}
                  </text>
                );
              }}
            >
              {shownData.map((entry) => (
                <Cell key={entry.name} fill={COLORS[entry.name]} stroke={'hsl(var(--card))'} strokeWidth={2} />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
            <Legend wrapperStyle={{ fontSize: "0.8rem", paddingTop: '20px' }} />
          </PieChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
