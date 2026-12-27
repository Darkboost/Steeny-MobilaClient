import * as Linking from 'expo-linking';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { showAlert } from '@/utils/dialog';
import { errorText } from '@/utils/errors';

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
    if (data.pay_url) {
      await Linking.openURL(data.pay_url);
      return;
    }
  } catch {
    /* billing may be unavailable; show the note below */
  }
  showAlert(title, 'Эта функция доступна со Steeny Plus.');
}
