import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/session';
import { StudioCanvas } from '@/components/studio/StudioCanvas';
import './studio.css';

export default async function StudioPage() {
  const session = await getServerSession();
  if (!session?.user) {
    redirect('/login');
  }

  return <StudioCanvas userEmail={session.user.email} />;
}
