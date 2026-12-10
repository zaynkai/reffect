// PREVIEW STUBS. The auth backend is not chosen yet, so these only simulate latency.
// Replace both functions (and nothing else in the UI) when a provider is connected.

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function requestCode(_email: string): Promise<void> {
  await wait(500);
}

export async function verifyCode(_email: string, code: string): Promise<boolean> {
  await wait(500);
  return /^\d{6}$/.test(code);
}

/** Arabic-Indic and Persian digits to ASCII, so Arabic keyboards just work. */
export function normalizeDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');
}
