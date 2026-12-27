import AsyncStorage from '@react-native-async-storage/async-storage';

export const CSRF_TOKEN_KEY = 'steeny_csrf_token';

export const setCsrfToken = async (token: string | null) => {
  if (!token) await AsyncStorage.removeItem(CSRF_TOKEN_KEY);
  else await AsyncStorage.setItem(CSRF_TOKEN_KEY, token);
};

export const getCsrfToken = async () => {
  return await AsyncStorage.getItem(CSRF_TOKEN_KEY);
};

export const clearCsrfToken = async () => {
  await AsyncStorage.removeItem(CSRF_TOKEN_KEY);
};
