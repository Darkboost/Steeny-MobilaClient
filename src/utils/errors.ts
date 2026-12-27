/** The server's own explanation of a failed request, or the given text. */
export const errorText = (error: unknown, fallback: string): string =>
  (error as { response?: { data?: { error?: string } } })?.response?.data?.error || fallback;
