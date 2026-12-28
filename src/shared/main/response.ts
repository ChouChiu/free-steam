export async function drainResponse(
  response: Response | null | undefined,
): Promise<void> {
  if (!response?.body) return;
  try {
    await response.body.cancel();
  } catch {}
}
