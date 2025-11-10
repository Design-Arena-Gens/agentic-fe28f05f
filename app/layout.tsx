import './globals.css';
import type { Metadata } from 'next';
import { Open_Sans } from 'next/font/google';

const openSans = Open_Sans({
  subsets: ['latin'],
  variable: '--font-open-sans',
  weight: ['400', '600', '700']
});

export const metadata: Metadata = {
  title: 'Productivity Matrix & AI Blueprint Organizer',
  description:
    'Eisenhower Matrix task tracker combined with Gemini-based AI model blueprint organizer.'
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={openSans.variable}>{children}</body>
    </html>
  );
}
