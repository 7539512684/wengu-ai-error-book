import 'server-only';
import { isProviderConfigured, resolveProviderAssignment } from '@/lib/ai/routing';
import { getAppConfig } from '@/lib/config';
export function learnMode() {
    const config = getAppConfig();
    const text = resolveProviderAssignment(config, 'text').primary;
    const vision = resolveProviderAssignment(config, 'vision').primary;
    return {
        local: process.env.WENGU_LOCAL_MATH === 'true' && !isProviderConfigured(config, text),
        localOcr: !isProviderConfigured(config, vision),
        configured: isProviderConfigured(config, text),
        doubao: text === 'volcengine' || vision === 'volcengine',
    };
}
