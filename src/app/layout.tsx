import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
});

export const metadata: Metadata = {
  title: 'TESSEL — Web 3D Modeling, BYOK AI & Community Store',
  description:
    'Sculpt, run CSG Booleans, author PBR materials and GLSL shaders, and collaborate with cloud Proposals directly in the browser — powered by your own AI keys.',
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
