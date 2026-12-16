import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Community Model Store — Free 3D Models (GLB)',
  description:
    'Browse, preview in interactive 3D, download GLB, and remix community-created 3D models directly in TESSEL Studio under CC0 and CC-BY licenses.',
  alternates: {
    canonical: '/store',
  },
};

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return children;
}
