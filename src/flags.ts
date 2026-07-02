import { flag } from 'flags/next';
import { vercelAdapter } from '@flags-sdk/vercel';

export const user_premium = flag({
  key: 'user_premium',
  adapter: vercelAdapter(),
  defaultValue: false,
  description: 'Enable premium features for users who have an active subscription',
  options: [true, false],
});
