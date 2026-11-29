'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

export function RotateCodeButton() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function rotate() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/receive/rotate', { method: 'POST' });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
        setError(body?.error?.message ?? 'Something went wrong on our side. Try again.');
        return;
      }
      setConfirming(false);
      router.refresh();
    } catch {
      setError('You appear to be offline.');
    } finally {
      setBusy(false);
    }
  }

  if (!confirming) {
    return (
      <Button variant="ghost" size="lg" className="w-full" onClick={() => setConfirming(true)}>
        Replace code
      </Button>
    );
  }

  return (
    <div className="space-y-3">
      <p className="type-body-sm text-muted">
        The current code and link stop working straight away. Anyone holding a printed copy will need the new one.
      </p>
      {error ? <p role="alert" className="type-body-sm text-danger">{error}</p> : null}
      <Button size="lg" className="w-full" loading={busy} onClick={() => void rotate()}>
        Replace code
      </Button>
      <Button variant="ghost" size="lg" className="w-full" disabled={busy} onClick={() => setConfirming(false)}>
        Keep current code
      </Button>
    </div>
  );
}
