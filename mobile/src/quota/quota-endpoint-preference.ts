import { createStoredPreference } from '../storage/create-stored-preference'

// Empty means no endpoint configured, so the quota strip stays hidden everywhere.
const preference = createStoredPreference<string>({
  key: 'orca:quota:endpointBaseUrl',
  initial: '',
  decode: (raw) => (typeof raw === 'string' ? raw.trim() : ''),
  encode: (value) => value.trim(),
  saveFailedMessage: 'Failed to save the quota endpoint URL'
})

export const quotaEndpointBaseUrlPreference = {
  useValue: preference.useValue,
  // Diagnostic builds log every change so a wrong endpoint can be read back from logcat.
  setValue: (next: string): void => {
    console.log('[quota] endpoint preference set:', JSON.stringify(next))
    preference.setValue(next)
  }
}
