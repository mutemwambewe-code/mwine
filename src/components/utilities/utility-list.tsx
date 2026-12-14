'use client';

import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  AlertTriangle,
  CheckCircle2,
  Edit,
  MoreHorizontal,
  Plus,
  ReceiptText,
  Search,
  Trash2,
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useProperties } from '@/components/properties/property-provider';
import { useTenants } from '@/components/tenants/tenant-provider';
import { useToast } from '@/hooks/use-toast';
import { formatKwacha } from '@/lib/pricing';
import type { UtilityBill } from '@/lib/types';
import {
  UTILITY_TYPES,
  calculateUtilitySplit,
  defaultReadingUnit,
  detectUtilitySpike,
  summarizeUtilities,
} from '@/lib/utilities';
import { cn } from '@/lib/utils';
import { AddUtilityBill } from './add-utility-bill';
import { EditUtilityBill } from './edit-utility-bill';
import { useUtility } from './utility-provider';

const statusStyles = {
  Paid: 'success',
  Pending: 'warning',
  Overdue: 'destructive',
} as const;

export function UtilityList() {
  const [searchTerm, setSearchTerm] = useState('');
  const [propertyFilter, setPropertyFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const { utilityBills, isInitialized, deleteUtilityBill, markUtilityBillPaid } = useUtility();
  const { properties } = useProperties();
  const { tenants } = useTenants();
  const { toast } = useToast();

  const propertyById = useMemo(
    () => new Map(properties.map((property) => [property.id, property])),
    [properties]
  );

  const summary = useMemo(() => summarizeUtilities(utilityBills), [utilityBills]);
  const topProperty = summary.byProperty[0];

  const filteredBills = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return utilityBills.filter((bill) => {
      if (propertyFilter !== 'All' && bill.propertyId !== propertyFilter) return false;
      if (typeFilter !== 'All' && bill.utilityType !== typeFilter) return false;
      if (statusFilter !== 'All' && bill.status !== statusFilter) return false;
      if (!query) return true;
      return (
        bill.propertyName.toLowerCase().includes(query) ||
        bill.utilityType.toLowerCase().includes(query) ||
        (bill.meterNumber && bill.meterNumber.toLowerCase().includes(query)) ||
        (bill.notes && bill.notes.toLowerCase().includes(query))
      );
    });
  }, [utilityBills, propertyFilter, typeFilter, statusFilter, searchTerm]);

  const handleMarkPaid = async (bill: UtilityBill) => {
    try {
      await markUtilityBillPaid(bill);
      toast({
        title: 'Utility bill marked as paid',
        description: `${bill.utilityType} for ${bill.propertyName} (${formatKwacha(bill.amount)}) is now settled.`,
      });
    } catch {
      toast({
        variant: 'destructive',
        title: 'Could not update bill',
        description: 'Please check your connection and try again.',
      });
    }
  };

  const handleRemoveBill = (bill: UtilityBill) => {
    deleteUtilityBill(bill.id);
    toast({
      title: 'Utility Bill Deleted',
      description: `The bill for ${bill.propertyName} has been removed.`,
    });
  };

  if (!isInitialized) {
    return <div className="text-sm text-muted-foreground">Loading utility bills...</div>;
  }

  if (!utilityBills.length) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card py-16 text-center">
        <ReceiptText className="mx-auto h-12 w-12 text-muted-foreground" />
        <h2 className="mt-4 text-xl font-semibold">No utility bills yet</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Record electricity, water, garbage, security, or internet bills with meter readings and cost splits.
        </p>
        <AddUtilityBill>
          <Button className="mt-4">
            <Plus className="mr-2 h-4 w-4" />
            Add Bill
          </Button>
        </AddUtilityBill>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Overdue</p>
          <p
            className={cn(
              'mt-2 text-2xl font-bold tracking-tight',
              summary.overdueTotal > 0 ? 'text-destructive' : 'text-foreground'
            )}
          >
            {formatKwacha(summary.overdueTotal)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {summary.overdueCount} overdue bill{summary.overdueCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Pending</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-foreground">
            {formatKwacha(summary.pendingTotal)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {summary.pendingCount} pending
            {summary.dueSoonCount > 0 ? ` · ${summary.dueSoonCount} due within 7 days` : ''}
          </p>
        </div>

        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Paid</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-foreground">
            {formatKwacha(summary.paidTotal)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {summary.paidCount} settled bill{summary.paidCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Top Property Spend
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-foreground">
            {topProperty ? formatKwacha(topProperty.totalAmount) : formatKwacha(0)}
          </p>
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {topProperty
              ? `${topProperty.propertyName}${topProperty.unpaidAmount > 0 ? ` · ${formatKwacha(topProperty.unpaidAmount)} unpaid` : ''}`
              : 'No property spend yet'}
          </p>
        </div>
      </div>

      <Card className="shadow-none">
        <CardHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <CardTitle>Utility Bills</CardTitle>
                <CardDescription>
                  Live status, meter consumption, abnormal spike alerts, and shared cost splits.
                </CardDescription>
              </div>
              <AddUtilityBill />
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  type="search"
                  placeholder="Search property, meter, notes..."
                  className="w-full pl-8"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              <Select value={propertyFilter} onValueChange={setPropertyFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="All properties" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Properties</SelectItem>
                  {properties.map((property) => (
                    <SelectItem key={property.id} value={property.id}>
                      {property.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="All utility types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Utility Types</SelectItem>
                  {UTILITY_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger>
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Statuses</SelectItem>
                  <SelectItem value="Paid">Paid</SelectItem>
                  <SelectItem value="Pending">Pending</SelectItem>
                  <SelectItem value="Overdue">Overdue</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {filteredBills.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Property</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="hidden lg:table-cell">Period &amp; Usage</TableHead>
                    <TableHead className="hidden xl:table-cell">Cost Split</TableHead>
                    <TableHead>Due Date</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredBills.map((bill) => {
                    const property = propertyById.get(bill.propertyId);
                    const split = calculateUtilitySplit(bill, property, tenants);
                    const spike = detectUtilitySpike(bill, utilityBills);
                    const readingUnit = bill.readingUnit ?? defaultReadingUnit(bill.utilityType);
                    const hasUsage = typeof bill.consumption === 'number' && Number.isFinite(bill.consumption);

                    return (
                      <TableRow key={bill.id}>
                        <TableCell>
                          <div className="font-medium">{bill.propertyName}</div>
                          {bill.meterNumber && (
                            <div className="text-xs text-muted-foreground">Meter {bill.meterNumber}</div>
                          )}
                        </TableCell>

                        <TableCell>
                          <div>{bill.utilityType}</div>
                          {hasUsage && (
                            <div className="text-xs text-muted-foreground lg:hidden">
                              {bill.consumption!.toLocaleString('en-US')}
                              {readingUnit ? ` ${readingUnit}` : ''}
                            </div>
                          )}
                        </TableCell>

                        <TableCell className="hidden lg:table-cell">
                          <div className="text-sm">
                            {format(new Date(bill.billingPeriodStart), 'd MMM')} –{' '}
                            {format(new Date(bill.billingPeriodEnd), 'd MMM yyyy')}
                          </div>
                          {hasUsage ? (
                            <div className="text-xs text-muted-foreground">
                              {bill.consumption!.toLocaleString('en-US')}
                              {readingUnit ? ` ${readingUnit}` : ''} used
                              {typeof bill.previousReading === 'number' &&
                              typeof bill.currentReading === 'number'
                                ? ` (${bill.previousReading.toLocaleString('en-US')} → ${bill.currentReading.toLocaleString('en-US')})`
                                : ''}
                            </div>
                          ) : (
                            <div className="text-xs text-muted-foreground">Fixed / unmetered</div>
                          )}
                        </TableCell>

                        <TableCell className="hidden xl:table-cell">
                          <span className="text-sm text-muted-foreground">{split.label}</span>
                        </TableCell>

                        <TableCell>{format(new Date(bill.dueDate), 'PP')}</TableCell>

                        <TableCell>
                          <div className="font-medium">{formatKwacha(bill.amount)}</div>
                          {spike.isSpike && (
                            <div className="mt-1 inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                              <AlertTriangle className="h-3 w-3" />
                              Spike +{spike.percentAbove}%
                            </div>
                          )}
                        </TableCell>

                        <TableCell>
                          <Badge variant={statusStyles[bill.status]} className="text-xs">
                            {bill.status}
                          </Badge>
                        </TableCell>

                        <TableCell className="text-right">
                          <AlertDialog>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" aria-label="Bill actions">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                {bill.status !== 'Paid' && (
                                  <DropdownMenuItem onSelect={() => void handleMarkPaid(bill)}>
                                    <CheckCircle2 className="mr-2 h-4 w-4" />
                                    Mark as Paid
                                  </DropdownMenuItem>
                                )}
                                <EditUtilityBill bill={bill}>
                                  <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                                    <Edit className="mr-2 h-4 w-4" />
                                    Edit
                                  </DropdownMenuItem>
                                </EditUtilityBill>
                                <DropdownMenuSeparator />
                                <AlertDialogTrigger asChild>
                                  <DropdownMenuItem
                                    className="text-destructive"
                                    onSelect={(e) => e.preventDefault()}
                                  >
                                    <Trash2 className="mr-2 h-4 w-4" />
                                    Delete
                                  </DropdownMenuItem>
                                </AlertDialogTrigger>
                              </DropdownMenuContent>
                            </DropdownMenu>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  This action cannot be undone. This will permanently delete this utility bill record.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleRemoveBill(bill)}
                                  className="bg-destructive hover:bg-destructive/90"
                                >
                                  Yes, delete bill
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border py-16 text-center">
              <h2 className="text-xl font-semibold">No matching bills</h2>
              <p className="mt-2 text-sm text-muted-foreground">Try adjusting your search or filters.</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
