'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useProperties } from './property-provider';
import { useToast } from '@/hooks/use-toast';
import type { Property } from '@/lib/types';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import {
  ALL_PROPERTY_TYPE_VALUES,
  PROPERTY_TYPE_OPTIONS,
  canonicalPropertyType,
  cleanCustomVocabulary,
  propertyVocabulary,
} from '@/lib/property-vocabulary';

const formSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters.'),
  location: z.string().min(2, 'Location must be at least 2 characters.'),
  type: z.enum(ALL_PROPERTY_TYPE_VALUES),
});

type FormData = z.infer<typeof formSchema>;

interface EditPropertyProps {
  property: Property;
  children: React.ReactNode;
}

export function EditProperty({ property, children }: EditPropertyProps) {
  const [open, setOpen] = useState(false);
  const { updateProperty } = useProperties();
  const { toast } = useToast();

  const [customUnitSingular, setCustomUnitSingular] = useState(property.customVocabulary?.unitSingular ?? '');
  const [customOccupantSingular, setCustomOccupantSingular] = useState(property.customVocabulary?.occupantSingular ?? '');

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: property.name,
      location: property.location,
      type: canonicalPropertyType(property.type),
    },
  });

  const selectedType = form.watch('type');
  const vocab = propertyVocabulary({
    type: selectedType,
    customVocabulary:
      selectedType === 'Other'
        ? cleanCustomVocabulary({ unitSingular: customUnitSingular, occupantSingular: customOccupantSingular })
        : undefined,
  });

  function onSubmit(values: FormData) {
    const customVocab =
      values.type === 'Other'
        ? cleanCustomVocabulary({ unitSingular: customUnitSingular, occupantSingular: customOccupantSingular })
        : undefined;

    const { customVocabulary: _prev, ...rest } = property;
    const updatedProperty: Property = {
      ...rest,
      ...values,
      ...(customVocab ? { customVocabulary: customVocab } : {}),
    };
    updateProperty(updatedProperty);
    toast({
      title: 'Property Updated!',
      description: `${updatedProperty.name}'s details have been updated.`,
    });
    setOpen(false);
  }

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen) {
      form.reset({
        name: property.name,
        location: property.location,
        type: canonicalPropertyType(property.type),
      });
      setCustomUnitSingular(property.customVocabulary?.unitSingular ?? '');
      setCustomOccupantSingular(property.customVocabulary?.occupantSingular ?? '');
    }
    setOpen(isOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Edit Property</DialogTitle>
          <DialogDescription>Update the details for {property.name}.</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Property Name</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. Kalingalinga Complex" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="location"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Location</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. Lusaka" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Property Type</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a property type" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {PROPERTY_TYPE_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label} ({option.unitPlural})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {selectedType === 'Other' && (
              <div className="grid gap-3 rounded-lg border border-border bg-muted/40 p-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-custom-unit" className="text-xs font-semibold">
                    Unit label
                  </label>
                  <Input
                    id="edit-custom-unit"
                    value={customUnitSingular}
                    maxLength={24}
                    onChange={(e) => setCustomUnitSingular(e.target.value)}
                    placeholder="e.g. Stall, Cottage"
                    className="mt-1 h-9 bg-background"
                  />
                </div>
                <div>
                  <label htmlFor="edit-custom-occupant" className="text-xs font-semibold">
                    Occupant label
                  </label>
                  <Input
                    id="edit-custom-occupant"
                    value={customOccupantSingular}
                    maxLength={24}
                    onChange={(e) => setCustomOccupantSingular(e.target.value)}
                    placeholder="e.g. Tenant, Guest"
                    className="mt-1 h-9 bg-background"
                  />
                </div>
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              Add, rename or remove {vocab.unitPluralLower} in the {vocab.unitPlural} section of this property.
            </p>
            <DialogFooter>
              <Button type="submit">Save Changes</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
