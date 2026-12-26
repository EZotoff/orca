import { createStoredPreference } from '../storage/create-stored-preference'

// Empty means no endpoint configured, so the quota strip stays hidden everywhere.
export const quotaEndpointBaseUrlPreference = createStoredPreference<string>({
  key: 'orca:quota:endpointBaseUrl',
  initial: '',
  decode: (raw) => (typeof raw === 'string' ? raw.trim() : ''),
  encode: (value) => value.trim(),
  saveFailedMessage: 'Failed to save the quota endpoint URL'
})
