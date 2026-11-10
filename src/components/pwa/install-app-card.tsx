'use client';

import { useState } from 'react';
import { CheckCircle2, Download, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { IosSteps } from './install-prompt';
import { promptInstall, useInstallState } from './install-store';

/** Settings entry for installing the app, available whenever the card has been dismissed. */
export function InstallAppCard() {
  const install = useInstallState();
  const [showSteps, setShowSteps] = useState(false);

  return (
    <Card className="border-border/50 shadow-xl shadow-primary/5">
      <CardHeader className="pb-4">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
          <Smartphone className="h-5 w-5 text-primary" />
        </div>
        <CardTitle className="text-xl">Assetta app</CardTitle>
        <CardDescription>Open Assetta from your home screen, full screen, with your recent records available offline.</CardDescription>
      </CardHeader>
      <CardContent>
        {install.installed ? (
          <p className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            Installed on this device
          </p>
        ) : install.canPrompt ? (
          <Button onClick={() => void promptInstall()}>
            <Download className="mr-2 h-4 w-4" />
            Install Assetta
          </Button>
        ) : install.ios ? (
          showSteps ? (
            <IosSteps />
          ) : (
            <Button variant="outline" onClick={() => setShowSteps(true)}>
              Show me how
            </Button>
          )
        ) : (
          <p className="text-sm text-muted-foreground">
            Open Assetta in Chrome or Edge on this device, then choose Install from the browser menu.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
