'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { AmountDisplay } from '@/components/ui/amount-display';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatNaira, parseNairaToKobo } from '@/lib/money';

type Field = 'recipient' | 'amount' | 'note';
const RECIPIENT_CODES = ['RECIPIENT_NOT_FOUND', 'SELF_TRANSFER', 'RECIPIENT_UNAVAILABLE'];

export function SendForm({ balanceKobo, initialRecipient = '' }: { balanceKobo?: string; initialRecipient?: string }) {
  const router = useRouter();
  const [values, setValues] = useState({ recipient: initialRecipient, amount: '', note: '' });
  const [errors, setErrors] = useState<Partial<Record<Field | 'form', string>>>({});
  const [busy, setBusy] = useState(false);
  const key = useRef(crypto.randomUUID());

  function change(field: Field, value: string) {
    key.current = crypto.randomUUID();
    setValues((current) => ({ ...current, [field]: value }));
    setErrors({});
  }

  async function submit() {
    const amount = parseNairaToKobo(values.amount);
    if (amount !== null && balanceKobo !== undefined && amount > BigInt(balanceKobo)) {
      setErrors({ amount: `This is more than your available ${formatNaira(BigInt(balanceKobo), { hideZeroKobo: true })}.` });
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      const response = await fetch('/api/send/intents', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': key.current },
        body: JSON.stringify({ recipient: values.recipient, amount: values.amount, note: values.note || null }),
      });
      const body = (await response.json().catch(() => null)) as {
        intent?: { id: string };
        error?: { code?: string; message?: string; details?: { fields?: string[] } };
      } | null;

      if (response.ok && body?.intent) {
        router.push(`/send/${body.intent.id}`);
        return;
      }
      const message = body?.error?.message ?? 'Something went wrong on our side. Try again.';
      const code = body?.error?.code ?? '';
      const field: Field | 'form' = RECIPIENT_CODES.includes(code)
        ? 'recipient'
        : ((body?.error?.details?.fields?.find((f): f is Field => ['recipient', 'amount', 'note'].includes(f)) ??
            'form') as Field | 'form');
      setErrors({ [field]: message });
    } catch {
      setErrors({ form: 'You appear to be offline.' });
    } finally {
      setBusy(false);
    }
  }

  const ready = values.recipient.trim().length > 0 && values.amount.trim().length > 0;
  const available = balanceKobo === undefined ? null : BigInt(balanceKobo);
  const typed = parseNairaToKobo(values.amount);
  const over = available !== null && typed !== null && typed > available;

  return (
    <div className="space-y-5">
      <Input
        label="Spurs tag"
        prefix="@"
        value={values.recipient.replace(/^@/, '')}
        onChange={(event) => change('recipient', event.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        error={errors.recipient}
      />
      <Input
        label="Amount"
        prefix="₦"
        value={values.amount}
        onChange={(event) => change('amount', event.target.value)}
        inputMode="decimal"
        autoComplete="off"
        error={errors.amount}
      />
      {available !== null ? (
        <div className="flex items-center justify-between gap-3">
          <span className="type-body-sm text-muted">Available in Wallet</span>
          <AmountDisplay kobo={available} size="md" />
        </div>
      ) : null}
      {over ? <Banner tone="warning">This is more than your available balance.</Banner> : null}
      <Input
        label="Note (optional)"
        value={values.note}
        onChange={(event) => change('note', event.target.value)}
        maxLength={100}
        error={errors.note}
      />
      {errors.form ? <p role="alert" className="type-body-sm text-danger">{errors.form}</p> : null}
      <Button size="lg" className="w-full" loading={busy} disabled={!ready} onClick={() => void submit()}>
        Review transfer
      </Button>
    </div>
  );
}
