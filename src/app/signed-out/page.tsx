import { Navbar } from '@/components/shell/navbar';

export const metadata = { title: 'Signed out' };

export default async function SignedOutPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col pt-[env(safe-area-inset-top)] md:max-w-[904px]">
      <Navbar account={null} showLogoOnDesktop />
      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-5 pb-24 text-center">
        <h1 className="type-title">{error ? 'We could not sign you in' : 'You’re signed out'}</h1>
        <p className="type-body-sm text-muted">
          {error
            ? 'The sign-in was cancelled or expired. Try again.'
            : 'You have signed out of your Spurs account.'}
        </p>
      </main>
    </div>
  );
}