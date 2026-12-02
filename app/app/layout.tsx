import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Skill Tree',
  description: 'A personal radial map of what you can do.',
};

const themeSeed = `try {
  var prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
  document.documentElement.dataset.theme = prefersLight ? 'light' : 'dark';
} catch (error) {}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeSeed }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
