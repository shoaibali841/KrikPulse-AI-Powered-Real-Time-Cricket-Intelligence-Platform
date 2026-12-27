import type { Metadata } from 'next';
import './globals.css';
import { publicEnv } from '../lib/env';
import { AuthProvider } from '../components/auth-provider';

export const metadata: Metadata = {
  title: 'KrikPulse — Every Ball. Every Fan. In Sync.',
  description:
    'Follow live simulated cricket, predict the next over, join the fans and explore grounded match AI.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Validate public deployment configuration during rendering/build.
  void publicEnv;
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
