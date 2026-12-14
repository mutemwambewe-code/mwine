'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { CreditCard } from 'lucide-react';
import { Separator } from '../ui/separator';
import { AppLogo } from './app-logo';
import { navLinks, settingsLink } from './nav-links';
import { RequestCountBadge } from '@/components/requests/request-count-badge';

export function Sidebar() {
    const pathname = usePathname();
    const router = useRouter();

    return (
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-20 h-screen h-dvh flex-col border-r bg-sidebar text-sidebar-foreground sm:flex transition-all duration-300 select-none">
            <TooltipProvider delayDuration={400}>
                <div className="flex flex-col items-center h-full w-full py-4 px-2 overflow-hidden">
                    <div className="shrink-0 mb-4">
                        <Link
                            href="/dashboard"
                            className="group flex h-14 w-14 items-center justify-center gap-2 rounded-2xl bg-primary/5 hover:bg-primary/10 transition-all duration-500 hover:scale-105"
                        >
                            <AppLogo className="h-10 w-10 text-primary drop-shadow-sm" />
                            <span className="sr-only">Mwine</span>
                        </Link>
                    </div>

                    <nav className="flex-1 w-full overflow-y-auto no-scrollbar flex flex-col items-center gap-3 py-2">
                        {navLinks.map(({ href, label, icon: Icon, isPrimary, showsRequestCount }, index) => {
                            const isActive = pathname.startsWith(href);
                            return (
                                <React.Fragment key={href}>
                                    {index === 2 && <Separator className="w-10 my-1 opacity-50" />}
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Link
                                                href={href}
                                                prefetch={false}
                                                onMouseEnter={() => router.prefetch(href)}
                                                data-tour={href.slice(1)}
                                                className={cn(
                                                    'relative flex h-12 w-12 items-center justify-center rounded-xl transition-colors duration-150 group shrink-0',
                                                    isActive
                                                        ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/20 scale-105'
                                                        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                                                )}
                                            >
                                                <Icon className={cn("h-6 w-6 transition-transform group-hover:scale-110", isPrimary && "h-7 w-7")} />
                                                <span className="sr-only">{label}</span>
                                                {showsRequestCount && <RequestCountBadge variant="dot" />}
                                                {isActive && (
                                                    <span className="absolute -left-1 top-3 h-6 w-1 rounded-r-full bg-primary-foreground" />
                                                )}
                                            </Link>
                                        </TooltipTrigger>
                                        <TooltipContent side="right" sideOffset={10} className="font-medium">
                                            {label}
                                        </TooltipContent>
                                    </Tooltip>
                                </React.Fragment>
                            );
                        })}
                    </nav>

                    <nav className="shrink-0 w-full flex flex-col items-center gap-3 pt-3 mt-auto border-t border-sidebar-border/40">
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Link
                                    href="/billing"
                                    prefetch={false}
                                    onMouseEnter={() => router.prefetch('/billing')}
                                    className={cn(
                                        'flex h-12 w-12 items-center justify-center rounded-xl transition-colors duration-150 group shrink-0',
                                        pathname.startsWith('/billing')
                                            ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/20 scale-105'
                                            : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                                    )}
                                >
                                    <CreditCard className="h-6 w-6 transition-transform group-hover:scale-110" />
                                    <span className="sr-only">Billing & Payments</span>
                                </Link>
                            </TooltipTrigger>
                            <TooltipContent side="right" sideOffset={10} className="font-medium">
                                Billing & Payments
                            </TooltipContent>
                        </Tooltip>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Link
                                    href={settingsLink.href}
                                    prefetch={false}
                                    onMouseEnter={() => router.prefetch(settingsLink.href)}
                                    className={cn(
                                        'flex h-12 w-12 items-center justify-center rounded-xl transition-colors duration-150 group shrink-0',
                                        pathname.startsWith(settingsLink.href)
                                            ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/20 scale-105'
                                            : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                                    )}
                                >
                                    <settingsLink.icon className="h-6 w-6 transition-transform group-hover:rotate-45" />
                                    <span className="sr-only">{settingsLink.label}</span>
                                </Link>
                            </TooltipTrigger>
                            <TooltipContent side="right" sideOffset={10} className="font-medium">
                                {settingsLink.label}
                            </TooltipContent>
                        </Tooltip>
                    </nav>
                </div>
            </TooltipProvider>
        </aside>
    );
}
