'use client';

import { useState, type FormEvent } from 'react';
import { Loader2, PhoneCall } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useProperties } from '@/components/properties/property-provider';
import { useToast } from '@/hooks/use-toast';
import { displayPhone, phoneKey } from '@/lib/phone';
import type { Property } from '@/lib/types';

/**
 * An optional phone number shown on this property's Report page for
 * emergencies. Off until the owner adds one; the public page shows it only
 * when it is a valid number.
 */
export function EmergencyContactSetting({ property }: { property: Property }) {
  const { updateProperty } = useProperties();
  const { toast } = useToast();
  const current = phoneKey(property.emergencyContact);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async (next: string) => {
    setSaving(true);
    try {
      await updateProperty({ ...property, emergencyContact: next });
      setEditing(false);
      toast(
        next
          ? { title: 'Emergency number shown', description: `Residents see ${displayPhone(next)} on the Report page.` }
          : { title: 'Emergency number removed', description: 'The Report page no longer shows a number.' }
      );
    } catch {
      toast({ variant: 'destructive', title: 'Not saved', description: 'Check your connection and try again.' });
    } finally {
      setSaving(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const key = phoneKey(value);
    if (!key) {
      setError('Enter a phone number, such as 0971 234 567.');
      return;
    }
    void save(key);
  };

  return (
    <div className="rounded-xl border p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted">
          <PhoneCall className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Emergency number on the Report page</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {current
              ? `Residents see ${displayPhone(current)} next to the emergency notice. Anyone who scans the code can see it.`
              : 'Optional. The Report page tells residents to call the emergency services and you directly, but shows no number unless you add one here. Anyone who scans the code will see it, so use a work or caretaker line.'}
          </p>

          {editing ? (
            <form onSubmit={submit} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start" noValidate>
              <div className="flex-1 space-y-1">
                <Label htmlFor={`emergency-${property.id}`} className="sr-only">
                  Emergency phone number
                </Label>
                <Input
                  id={`emergency-${property.id}`}
                  type="tel"
                  inputMode="tel"
                  placeholder="0971 234 567"
                  maxLength={24}
                  value={value}
                  aria-invalid={Boolean(error)}
                  onChange={(e) => {
                    setValue(e.target.value);
                    setError('');
                  }}
                />
                {error && <p className="text-sm text-destructive">{error}</p>}
              </div>
              <div className="flex gap-2">
                <Button type="submit" disabled={saving}>
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Show number
                </Button>
                <Button type="button" variant="ghost" disabled={saving} onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={saving}
                onClick={() => {
                  setValue(current);
                  setEditing(true);
                }}
              >
                {current ? 'Change number' : 'Add a number'}
              </Button>
              {current && (
                <Button variant="ghost" size="sm" disabled={saving} onClick={() => void save('')}>
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Remove
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
