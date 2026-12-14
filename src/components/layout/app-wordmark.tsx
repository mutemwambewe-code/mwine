import { cn } from '@/lib/utils';
import { MwineWordmark } from './mwine-wordmark';

export const AppWordmark = ({ className }: { className?: string }) => {
  return (
    <div className={cn('flex items-center justify-start', className)}>
      <MwineWordmark className="h-9 w-auto" />
    </div>
  );
};
