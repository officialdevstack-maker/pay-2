'use client';

import { useState } from 'react';
import { THEME_COOKIE, type ThemeChoice } from '@/config/theme';
import { cn } from '@/lib/cn';

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function AppearanceSetting({ initial }: { initial: ThemeChoice }) {
  const [choice, setChoice] = useState(initial);

  function select(next: ThemeChoice) {
    setChoice(next);
    const root = document.documentElement;
    if (next === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', next);
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax${
      window.location.protocol === 'https:' ? '; secure' : ''
    }`;
  }

  return (
    <fieldset className="space-y-2">
      <legend className="type-body-sm mb-2 font-medium">Appearance</legend>
      <div role="radiogroup" className="inline-flex rounded-control bg-sunken p-1">
        {OPTIONS.map((option) => (
          <label
            key={option.value}
            className={cn(
              'type-body-sm inline-flex h-11 cursor-pointer items-center rounded-lg border px-3 font-medium transition duration-press',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
              choice === option.value ? 'border-border bg-surface' : 'border-transparent text-muted',
            )}
          >
            <input
              type="radio"
              name="appearance"
              value={option.value}
              checked={choice === option.value}
              onChange={() => select(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
