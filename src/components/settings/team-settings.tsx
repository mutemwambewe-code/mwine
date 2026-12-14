'use client';

import { useEffect, useState } from 'react';
import { History, Loader2, Shield, Trash2, UserPlus, Users } from 'lucide-react';
import { getTeamSettings, inviteTeamMember, removeTeamMember } from '@/app/actions/team';
import { useProperties } from '@/components/properties/property-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { formatDocDate } from '@/lib/documents/format';
import { INVITABLE_ROLES, type AccountAuditEntry, type AccountRole, type TeamMemberRecord } from '@/lib/roles';
import { cn } from '@/lib/utils';

export function TeamSettings() {
  const { user } = useUser();
  const { properties } = useProperties();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState<TeamMemberRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AccountAuditEntry[]>([]);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Exclude<AccountRole, 'owner'>>('manager');
  const [selectedPropertyIds, setSelectedPropertyIds] = useState<string[]>([]);
  const [inviting, setInviting] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await getTeamSettings(await user.getIdToken());
        if (!cancelled && res.ok) {
          setMembers(res.members);
          setAuditLogs(res.auditLogs);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  function togglePropertyScope(propertyId: string) {
    setSelectedPropertyIds((prev) =>
      prev.includes(propertyId) ? prev.filter((id) => id !== propertyId) : [...prev, propertyId]
    );
  }

  async function onInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!user || inviting) return;
    setInviting(true);
    try {
      const res = await inviteTeamMember(await user.getIdToken(), {
        name,
        email,
        phone,
        role,
        propertyIds: selectedPropertyIds,
      });
      if (!res.ok) throw new Error(res.message);
      if (res.member) setMembers((prev) => [res.member!, ...prev]);
      setName('');
      setEmail('');
      setPhone('');
      setSelectedPropertyIds([]);
      toast({ title: 'Invitation sent', description: res.message });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Could not send invite', description: err?.message || 'Try again.' });
    } finally {
      setInviting(false);
    }
  }

  async function onRemove(memberId: string) {
    if (!user || removingId) return;
    setRemovingId(memberId);
    try {
      const res = await removeTeamMember(await user.getIdToken(), memberId);
      if (!res.ok) throw new Error(res.message);
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
      toast({ title: 'Team member removed', description: res.message });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Could not remove member', description: err?.message || 'Try again.' });
    } finally {
      setRemovingId(null);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" /> Team &amp; Permissions
          </CardTitle>
          <CardDescription>
            Invite Managers or Caretakers across your whole portfolio or restrict them to specific buildings. Only you
            (the Owner) can manage billing, delete properties, or invite team members.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          <form onSubmit={onInvite} className="space-y-4 rounded-xl border border-border bg-muted/20 p-4">
            <p className="flex items-center gap-1.5 text-sm font-bold">
              <UserPlus className="h-4 w-4 text-primary" /> Invite a team member
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              {INVITABLE_ROLES.map((item) => {
                const selected = role === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setRole(item.value)}
                    className={cn(
                      'rounded-xl border p-3.5 text-left transition-colors',
                      selected ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border bg-background'
                    )}
                  >
                    <p className="text-sm font-bold">{item.label}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      <strong>Can:</strong> {item.canDo}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      <strong>Cannot:</strong> {item.cannotDo}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="team-name">Full name</Label>
                <Input
                  id="team-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mutale Banda"
                  className="mt-1 bg-background"
                  required
                />
              </div>
              <div>
                <Label htmlFor="team-email">Email (for email link)</Label>
                <Input
                  id="team-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="mutale@example.com"
                  className="mt-1 bg-background"
                />
              </div>
              <div>
                <Label htmlFor="team-phone">Or phone (for SMS link)</Label>
                <Input
                  id="team-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0977 123 456"
                  className="mt-1 bg-background"
                />
              </div>
            </div>

            {properties.length > 0 && (
              <div className="space-y-2">
                <Label className="text-xs font-semibold text-muted-foreground">
                  Property access (leave unticked to grant access to all properties)
                </Label>
                <div className="flex flex-wrap gap-3">
                  {properties.map((p) => (
                    <label key={p.id} className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                      <Checkbox
                        checked={selectedPropertyIds.includes(p.id)}
                        onCheckedChange={() => togglePropertyScope(p.id)}
                      />
                      {p.name}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <Button type="submit" disabled={inviting}>
              {inviting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Send invitation
            </Button>
          </form>

          <div className="space-y-2.5">
            <p className="text-sm font-bold">Current members</p>
            <div className="flex items-center justify-between rounded-xl border border-border bg-background p-3.5">
              <div>
                <p className="text-sm font-semibold">{user?.displayName || user?.email || 'You'}</p>
                <p className="text-xs text-muted-foreground">All properties · Full account control</p>
              </div>
              <Badge className="gap-1">
                <Shield className="h-3 w-3" /> Owner
              </Badge>
            </div>

            {members.map((member) => {
              const scopeNames =
                member.propertyIds.length === 0
                  ? 'All properties'
                  : member.propertyIds
                      .map((id) => properties.find((p) => p.id === id)?.name ?? 'Property')
                      .join(', ');
              return (
                <div
                  key={member.id}
                  className="flex flex-col gap-3 rounded-xl border border-border bg-background p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold">{member.name}</p>
                      <Badge variant="secondary" className="capitalize">
                        {member.role}
                      </Badge>
                      <Badge variant="outline" className="text-[11px] capitalize">
                        {member.status}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {[member.email, member.phone].filter(Boolean).join(' · ')} · {scopeNames}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    disabled={removingId === member.id}
                    onClick={() => void onRemove(member.id)}
                  >
                    {removingId === member.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Remove
                      </>
                    )}
                  </Button>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {auditLogs.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-primary" /> Activity &amp; Audit Log
            </CardTitle>
            <CardDescription>Recent team and payment actions recorded on your account.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border text-xs">
              {auditLogs.map((entry) => (
                <li key={entry.id} className="flex items-center justify-between gap-4 py-2.5">
                  <div>
                    <span className="font-semibold text-foreground">{entry.actorName}</span>{' '}
                    <span className="text-muted-foreground">— {entry.targetSummary}</span>
                  </div>
                  <span className="shrink-0 text-muted-foreground">{formatDocDate(entry.createdAt)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
