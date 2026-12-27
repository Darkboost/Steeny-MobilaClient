import ProfilePage from '@/components/profile/ProfilePage';
import { useAuthStore } from '@/store/authStore';

export default function ProfileTab() {
  const id = useAuthStore((s) => s.user?.id);
  return id ? <ProfilePage userId={id} /> : null;
}
