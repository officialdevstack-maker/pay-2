'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { checkTag } from '@/lib/tag';

export function TagForm({ next }: { next: string }) {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const checked = value.trim() ? checkTag(value) : null;
  const invalid = checked && !checked.ok ? checked.message : null;

  async function save() {
    if (!checked?.ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/me/tag', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tag: checked.tag }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: { code?: string; message?: string };
      } | null;

      if (response.ok || body?.error?.code === 'TAG_ALREADY_SET') {
        router.replace(next);
        router.refresh();
        return;
      }
      setStep('edit');
      setError(body?.error?.message ?? 'Something went wrong on our side. Try again.');
    } catch {
      setStep('edit');
      setError('You appear to be offline.');
    } finally {
      setBusy(false);
    }
  }

  if (step === 'confirm' && checked?.ok) {
    return (
      <div className="space-y-5">
        <div className="space-y-1">
          <p className="type-body-sm text-muted">Your Spurs tag</p>
          <p className="type-title">@{checked.tag}</p>
        </div>
        <Banner tone="warning">You cannot change your tag after you save it.</Banner>
        <Button size="lg" className="w-full" loading={busy} onClick={() => void save()}>
          Confirm tag
        </Button>
        <Button variant="ghost" size="lg" className="w-full" disabled={busy} onClick={() => setStep('edit')}>
          Edit tag
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Input
        label="Spurs tag"
        prefix="@"
        value={value.replace(/^@/, '')}
        onChange={(event) => {
          setValue(event.target.value);
          setError(null);
        }}
        hint={checked?.ok ? `Your tag will be @${checked.tag}` : '3 to 20 characters. Letters, numbers and single underscores.'}
        error={invalid ?? error ?? undefined}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={21}
      />
      <Button size="lg" className="w-full" disabled={!checked?.ok} onClick={() => setStep('confirm')}>
        Review tag
      </Button>
    </div>
  );
}
