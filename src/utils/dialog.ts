import { Alert, Platform, type AlertButton } from 'react-native';

/**
 * `Alert.alert` for every platform. React Native for Web ships it as an empty
 * function, so in a browser confirmations would never appear.
 */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  if (Platform.OS !== 'web') {
    Alert.alert(title, message, buttons);
    return;
  }
  const text = [title, message].filter(Boolean).join('\n\n');
  const action = buttons?.find((button) => button.style !== 'cancel');
  if (!action) {
    window.alert(text);
  } else if (window.confirm(text)) {
    action.onPress?.();
  }
}
