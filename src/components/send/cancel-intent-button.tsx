'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

export function CancelIntentButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function cancel() {
    setBusy(true);
    try {
      await fetch(`/api/send/intents/${id}/cancel`, { method: 'POST' });
    } finally {
      router.refresh();
      setBusy(false);
    }
  }

  return (
    <Button variant="ghost" size="lg" className="w-full" loading={busy} onClick={() => void cancel()}>
      Cancel transfer
    </Button>
  );
}
