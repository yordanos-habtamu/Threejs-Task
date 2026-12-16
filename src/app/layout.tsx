import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { getSiteUrl } from '@/lib/site';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
});

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'TESSEL — Browser-Native 3D Modeling, BYOK AI & Model Store',
    template: '%s | TESSEL',
  },
  description:
    'Sculpt, run CSG Booleans, author PBR materials and GLSL shaders, branch cloud Proposals, and bring your own AI keys — directly in the browser with zero installs.',
  keywords: [
    'web 3D modeling',
    'browser 3D sculpting',
    'online CSG boolean',
    'Three.js 3D editor',
    'BYOK AI 3D modeling',
    'free GLB 3D models',
    'STL 3D print export',
    'cloud 3D workspace',
    'TESSEL',
  ],
  authors: [{ name: 'TESSEL' }],
  creator: 'TESSEL',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: siteUrl,
    siteName: 'TESSEL',
    title: 'TESSEL — Sculpt, Boolean, and Ship 3D Directly in the Browser',
    description:
      'Browser-native 3D modeling with BVH sculpting, CSG Booleans, AES-256-GCM BYOK AI, continuous cloud Proposals, and a free Community Model Store.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TESSEL — Web 3D Modeling & BYOK AI Studio',
    description:
      'Sculpt, run CSG Booleans, branch cloud Proposals, and publish to the Community Model Store directly in your browser.',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} dark`}>
      <body className="min-h-screen bg-[#09090b] text-zinc-100 antialiased selection:bg-[#e8833a]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
