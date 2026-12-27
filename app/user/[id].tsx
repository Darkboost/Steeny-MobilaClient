import { useLocalSearchParams } from 'expo-router';
import ProfilePage from '@/components/profile/ProfilePage';

export default function UserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ProfilePage key={id} userId={Number(id)} />;
}
