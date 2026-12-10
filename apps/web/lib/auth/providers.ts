// Social providers shown on the auth pages. TikTok and Apple arrive in a later phase:
// add an entry here, add its icon in AuthCard, and wire it in the auth backend.
export const SOCIAL_PROVIDERS = [{ id: 'google' }] as const;
export type SocialProviderId = (typeof SOCIAL_PROVIDERS)[number]['id'];
