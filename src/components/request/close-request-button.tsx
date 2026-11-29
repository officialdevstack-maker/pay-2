'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

export function CloseRequestButton({ id, action, children }: { id: string; action: 'decline' | 'cancel'; children: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      await fetch(`/api/requests/${id}/${action}`, { method: 'POST' });
    } finally {
      router.refresh();
      setBusy(false);
    }
  }
  return <Button variant="ghost" size="lg" className="w-full" loading={busy} onClick={() => void run()}>{children}</Button>;
}
