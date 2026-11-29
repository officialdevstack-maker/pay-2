'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type DetectorCtor = new (options: { formats: string[] }) => Detector;

export function ScanPanel() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [canScan, setCanScan] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCanScan('BarcodeDetector' in window && Boolean(navigator.mediaDevices?.getUserMedia));
  }, []);

  async function submit(raw: string) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/scan/resolve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ value: raw }),
      });
      const body = (await response.json().catch(() => null)) as
        | { href?: string; error?: { message?: string } }
        | null;
      if (!response.ok || !body?.href) {
        setError(body?.error?.message ?? 'We could not read that code. Try again.');
        return;
      }
      router.push(body.href);
    } catch {
      setError('You appear to be offline.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!scanning) return;
    let stopped = false;
    let frame = 0;
    let stream: MediaStream | undefined;

    (async () => {
      try {
        const Detector = (window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector;
        const detector = new Detector({ formats: ['qr_code'] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const video = videoRef.current;
        if (stopped || !video) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();

        const tick = async () => {
          if (stopped) return;
          try {
            const code = (await detector.detect(video))[0]?.rawValue;
            if (code) {
              setScanning(false);
              void submit(code);
              return;
            }
          } catch {
            // A frame that cannot be read is skipped.
          }
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      } catch {
        setError('Camera access is blocked. Paste the link instead.');
        setScanning(false);
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [scanning]);

  return (
    <div className="space-y-6">
      {scanning ? (
        <div className="space-y-3">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption -- live camera preview, no audio */}
          <video
            ref={videoRef}
            muted
            playsInline
            aria-label="Camera preview"
            className="aspect-square w-full rounded-card bg-sunken object-cover"
          />
          <Button variant="secondary" size="lg" className="w-full" onClick={() => setScanning(false)}>
            Stop scanning
          </Button>
        </div>
      ) : canScan ? (
        <Button size="lg" className="w-full" onClick={() => (setError(null), setScanning(true))} disabled={busy}>
          Scan with camera
        </Button>
      ) : (
        <p className="type-body-sm text-muted">
          Camera scanning is not available here. Paste the payment link, or open the code with your phone camera.
        </p>
      )}

      <div className="space-y-3">
        <Input
          label="Payment link"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          error={error ?? undefined}
        />
        <Button
          variant={canScan ? 'secondary' : 'primary'}
          size="lg"
          className="w-full"
          loading={busy}
          disabled={value.trim().length === 0}
          onClick={() => void submit(value)}
        >
          Open payment
        </Button>
      </div>
    </div>
  );
}
