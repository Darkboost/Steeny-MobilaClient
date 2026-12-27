import { useState } from 'react';
import { StyleSheet } from 'react-native';
import BottomSheet from '@/components/BottomSheet';
import { SettingRow } from '@/components/settings/parts';
import Button from '@/components/ui/Button';
import Field from '@/components/ui/Field';
import Pane from '@/components/ui/Pane';
import { Text } from '@/components/ui/Text';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { useThemedStyles, type Theme } from '@/theme';
import { formatDate } from '@/utils/format';

const HANDLE = /^[a-z][a-z0-9_]{4,31}$/;
const PASSWORD_MIN = 10;

type Editing = 'name' | 'handle' | 'password';

const TITLES: Record<Editing, string> = {
  name: 'Изменить имя',
  handle: 'Изменить юзернейм',
  password: 'Изменить пароль',
};

export default function SettingsAccountScreen() {
  const styles = useThemedStyles(createStyles);
  const user = useAuthStore((s) => s.user);
  const patchUser = useAuthStore((s) => s.patchUser);

  const [editing, setEditing] = useState<Editing | null>(null);
  const [value, setValue] = useState('');
  const [oldPassword, setOldPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const edit = (field: Editing) => {
    setValue({ name: user?.username ?? '', handle: user?.handle ?? '', password: '' }[field]);
    setOldPassword('');
    setError(null);
    setDone(null);
    setEditing(field);
  };

  const save = async () => {
    if (!editing) return;
    const text = editing === 'password' ? value : value.trim();
    const handle = text.replace(/^@/, '').toLowerCase();
    if (editing === 'handle' && !HANDLE.test(handle)) {
      setError('5–32 символа: латиница, цифры и _. Начните с буквы.');
      return;
    }
    if (editing === 'password' && text.length < PASSWORD_MIN) {
      setError(`Новый пароль — не менее ${PASSWORD_MIN} символов`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing === 'name') {
        await apiService.updateUsername(text);
        patchUser({ username: text });
        setDone('Имя изменено');
      } else if (editing === 'handle') {
        const res = await apiService.updateHandle(handle);
        patchUser({ handle: res.data.handle });
        setDone('Юзернейм изменён');
      } else {
        await apiService.updatePassword(oldPassword, text);
        setDone('Пароль изменён');
      }
      setEditing(null);
    } catch (e) {
      const response = (e as { response?: { data?: { error?: string } } }).response;
      setError(response?.data?.error ?? 'Не удалось сохранить');
    } finally {
      setSaving(false);
    }
  };

  const ready = editing === 'password' ? Boolean(oldPassword && value) : Boolean(value.trim());
  const change = (field: Editing) => (
    <Button label="Изменить" kind="soft" size="small" onPress={() => edit(field)} />
  );

  return (
    <Pane title="Аккаунт">
      {done ? <Text style={styles.done}>{done}</Text> : null}
      <SettingRow label="Имя" description={user?.username}>
        {change('name')}
      </SettingRow>
      <SettingRow label="Юзернейм" description={user?.handle ? `@${user.handle}` : 'Пока не выбран'}>
        {change('handle')}
      </SettingRow>
      <SettingRow label="Пароль" description="Изменить пароль аккаунта">
        {change('password')}
      </SettingRow>
      <SettingRow label="Почта" description={user?.email} />
      <SettingRow label="В Steeny с" description={formatDate(user?.registered_at)} last />

      <BottomSheet
        visible={editing !== null}
        title={editing ? TITLES[editing] : ''}
        onClose={() => setEditing(null)}
      >
        {editing === 'password' ? (
          <Field
            label="Старый пароль"
            value={oldPassword}
            onChangeText={setOldPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
          />
        ) : null}
        <Field
          label={{ name: 'Имя', handle: 'Юзернейм', password: 'Новый пароль' }[editing ?? 'name']}
          value={value}
          onChangeText={setValue}
          prefix={editing === 'handle' ? '@' : undefined}
          secureTextEntry={editing === 'password'}
          maxLength={editing === 'name' ? 50 : undefined}
          autoCapitalize="none"
          autoCorrect={false}
          hint={
            {
              name: 'Его видят другие слушатели',
              handle: '5–32 символа: латиница, цифры и _. Начните с буквы.',
              password: `Не менее ${PASSWORD_MIN} символов`,
            }[editing ?? 'name']
          }
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label="Сохранить" busy={saving} disabled={!ready} onPress={save} />
      </BottomSheet>
    </Pane>
  );
}

const createStyles = (t: Theme) =>
  StyleSheet.create({
    done: { color: t.success, fontSize: 13, lineHeight: 18, fontWeight: '700' },
    error: { color: t.danger, fontSize: 13, lineHeight: 18, marginBottom: 12 },
  });
