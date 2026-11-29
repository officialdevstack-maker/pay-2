'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { AmountDisplay } from '@/components/ui/amount-display';

export function BalanceReveal({ kobo }: { kobo: string }) {
  const [hidden, setHidden] = useState(false);

  return (
    <div className="flex items-center justify-between gap-3">
      <AmountDisplay kobo={BigInt(kobo)} size="lg" hidden={hidden} />
      <button
        type="button"
        onClick={() => setHidden((value) => !value)}
        aria-pressed={hidden}
        aria-label={hidden ? 'Show balance' : 'Hide balance'}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition duration-press hover:bg-sunken active:bg-sunken"
      >
        {hidden ? (
          <Eye aria-hidden="true" size={20} strokeWidth={1.75} />
        ) : (
          <EyeOff aria-hidden="true" size={20} strokeWidth={1.75} />
        )}
      </button>
    </div>
  );
}
