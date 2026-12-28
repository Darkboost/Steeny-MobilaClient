import * as Linking from 'expo-linking';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { showAlert } from '@/utils/dialog';
import { errorText } from '@/utils/errors';

/**
 * `pay_url` comes from `/api/subscription` and is already signed for the
 * signed-in account. Only an https link without embedded credentials may be
 * opened, like the website does before redirecting to the payment page.
 */
export function safePayUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const url = value.trim();
  if (!/^https:\/\//i.test(url)) return null;
  const authority = url.slice('https://'.length).split(/[/?#]/)[0];
  if (!authority || authority.includes('@')) return null;
  return url;
}

/** Opens the personal Plus checkout link in the system browser. */
export async function openPayUrl(value: unknown): Promise<boolean> {
  const url = safePayUrl(value);
  if (!url) return false;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

/** Offers the 3-day Plus trial when available, otherwise opens the checkout. */
export async function openPlusCheckout(title = 'Steeny Plus'): Promise<void> {
  try {
    const { data } = await apiService.subscriptionStatus();
    if (data.trial_available) {
      try {
        await apiService.subscriptionTrial();
      } catch (e) {
        showAlert(title, errorText(e, 'Не удалось включить пробный Plus'));
        return;
      }
      useAuthStore.getState().patchUser({ is_plus: true });
      showAlert(title, 'Steeny Plus включён на 3 дня. Подсветка слов появится сейчас.');
      return;
    }
    if (data.checkout_available !== false && safePayUrl(data.pay_url)) {
      if (await openPayUrl(data.pay_url)) return;
      showAlert(title, 'Не удалось открыть страницу оплаты. Попробуйте ещё раз.');
      return;
    }
  } catch {
    /* billing may be unavailable; show the note below */
  }
  showAlert(title, 'Эта функция доступна со Steeny Plus.');
}
