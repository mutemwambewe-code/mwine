'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { PanelLeft, Settings, Sun, Moon, LogOut, CreditCard, HelpCircle, CheckCircle2, PlayCircle, ListChecks } from 'lucide-react';
import { useTheme } from '@/components/providers/app-providers';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { navLinks, settingsLink } from './nav-links';
import { RequestCountBadge } from '@/components/requests/request-count-badge';
import { cn } from '@/lib/utils';
import { useAuth, useUser } from '@/firebase';
import { signOut } from 'firebase/auth';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import React from 'react';
import { Separator } from '../ui/separator';
import { ScrollArea } from '../ui/scroll-area';
import { AppWordmark } from './app-wordmark';
import { UserNav } from './user-nav';
import { useTutorial } from '@/components/tutorial/tutorial-provider';
import { useProperties } from '@/components/properties/property-provider';
import { propertyVocabulary } from '@/lib/property-vocabulary';
import { listWalkthroughs } from '@/lib/walkthroughs';

interface HeaderProps {
  pageTitle: string;
}

export function Header({ pageTitle }: HeaderProps) {
  const { theme, setTheme } = useTheme();
  const { user } = useUser();
  const { properties } = useProperties();
  const {
    completedWalkthroughs,
    preferredPropertyType,
    startWalkthrough,
    showChecklist,
  } = useTutorial();
  const pathname = usePathname();
  const [showTitle, setShowTitle] = React.useState(false);
  const [isMobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const walkthroughs = React.useMemo(
    () => listWalkthroughs(propertyVocabulary(preferredPropertyType ?? properties[0] ?? 'Apartment Complex')),
    [preferredPropertyType, properties]
  );

  React.useEffect(() => {
    const mainEl = document.querySelector('main');
    const handleScroll = (e: Event) => {
      const target = e.currentTarget as HTMLElement;
      if (target) {
        setShowTitle(target.scrollTop > 20);
      }
    };
    mainEl?.addEventListener('scroll', handleScroll);
    return () => mainEl?.removeEventListener('scroll', handleScroll);
  }, []);

  React.useEffect(() => {
    if (isMobileMenuOpen) {
      setMobileMenuOpen(false);
    }
  }, [pathname]);

  return (
    <header
      className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b bg-background/60 px-4 backdrop-blur-md transition-all duration-300 sm:px-6"
    >
      <div className='flex items-center gap-4'>
        <Sheet open={isMobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetTrigger asChild>
            <Button size="icon" variant="ghost" className="sm:hidden hover:bg-accent/50">
              <PanelLeft className="h-5 w-5" />
              <span className="sr-only">Toggle Menu</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="sm:max-w-xs bg-sidebar text-sidebar-foreground border-sidebar-border flex flex-col p-0 glass-card">
            <SheetHeader className="p-6 border-b border-sidebar-border/50">
              <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
              <Link
                href="/dashboard"
                className="group flex h-auto shrink-0 items-center justify-start gap-2"
              >
                <AppWordmark className="h-12 w-auto" />
              </Link>
            </SheetHeader>
            <ScrollArea className="flex-1">
              <nav className="grid gap-2 p-4">
                {navLinks.map(({ href, label, icon: Icon, showsRequestCount }, index) => {
                  const isActive = pathname.startsWith(href);
                  return (
                    <React.Fragment key={href}>
                      {index === 2 && <Separator className="my-4 bg-sidebar-border/30 mx-2" />}
                      <Link
                        href={href}
                        className={cn(
                          "flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 font-medium",
                          isActive
                            ? 'bg-primary text-primary-foreground shadow-md'
                            : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                        )}
                      >
                        <Icon className="h-5 w-5" />
                        {label}
                        {showsRequestCount && <RequestCountBadge variant="pill" />}
                      </Link>
                    </React.Fragment>
                  );
                })}
              </nav>
            </ScrollArea>
            <div className="mt-auto border-t border-sidebar-border/50 p-4 flex flex-col gap-1">
              <Link
                href="/billing"
                className={cn(
                  "flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 font-medium",
                  pathname.startsWith('/billing')
                    ? 'bg-primary text-primary-foreground shadow-md'
                    : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                )}
              >
                <CreditCard className="h-5 w-5" />
                Billing & Payments
              </Link>
              <Link
                href={settingsLink.href}
                className={cn(
                  "flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 font-medium",
                  pathname.startsWith(settingsLink.href)
                    ? 'bg-primary text-primary-foreground shadow-md'
                    : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                )}
              >
                <settingsLink.icon className="h-5 w-5 transition-transform group-hover:rotate-45" />
                {settingsLink.label}
              </Link>
            </div>
          </SheetContent>
        </Sheet>
        <Link href="/dashboard" className="hidden items-center gap-2 sm:flex">
          <AppWordmark className="h-12 w-auto transition-transform hover:scale-105 duration-300" />
        </Link>
      </div>

      <div className="flex-1">
        <div className={cn(
          "flex justify-center transition-all duration-300",
          showTitle ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-2 pointer-events-none"
        )}>
          <h1 className="font-bold text-lg tracking-tight bg-gradient-to-r from-foreground to-foreground/70 bg-clip-text text-transparent">
            {pageTitle}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 rounded-full border border-border/50 text-muted-foreground hover:bg-accent hover:text-foreground"
              title="Help & Walkthroughs"
            >
              <HelpCircle className="h-5 w-5" />
              <span className="sr-only">Help and walkthroughs</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel>Guided Walkthroughs</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {walkthroughs.map((item) => {
              const done = completedWalkthroughs.includes(item.id);
              return (
                <DropdownMenuItem
                  key={item.id}
                  onSelect={() => startWalkthrough(item.id)}
                  className="flex items-start gap-2.5 py-2"
                >
                  {done ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <PlayCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium leading-tight">{item.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground line-clamp-1">{item.summary}</p>
                  </div>
                </DropdownMenuItem>
              );
            })}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={showChecklist} className="gap-2">
              <ListChecks className="h-4 w-4" />
              Show setup checklist
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Link href="/billing">
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              "h-10 w-10 rounded-full border border-border/50 transition-all duration-300",
              pathname.startsWith('/billing')
                ? 'bg-primary/10 text-primary border-primary/30'
                : 'hover:bg-accent text-muted-foreground hover:text-foreground'
            )}
            title="Billing & Payments"
          >
            <CreditCard className="h-5 w-5" />
            <span className="sr-only">Billing & Payments</span>
          </Button>
        </Link>
        <UserNav />
      </div>
    </header>
  );
}

