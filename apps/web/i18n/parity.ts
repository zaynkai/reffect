import ar from '../messages/ar.json';
import en from '../messages/en.json';

// Compile-time check: both message files must have exactly the same keys.
export const _arHasAllEnglishKeys: typeof en = ar;
export const _enHasAllArabicKeys: typeof ar = en;
