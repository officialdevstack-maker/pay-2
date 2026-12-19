'use client';

import Image from 'next/image';
import { useState } from 'react';
import { Avatar } from '@/components/ui/avatar';

const IMAGE_SIZES = { 32: 'size-8', 40: 'size-10', 48: 'size-12' } as const;

export function ProfileAvatar({
  name,
  seed,
  picture,
  size = 40,
}: {
  name: string;
  seed?: string;
  picture?: string;
  size?: keyof typeof IMAGE_SIZES;
}) {
  const [failed, setFailed] = useState(false);

  if (!picture || failed) {
    return <Avatar name={name} seed={seed} size={size} />;
  }

  return (
    <Image
      src={picture}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      unoptimized
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${IMAGE_SIZES[size]} shrink-0 rounded-full object-cover`}
    />
  );
}
