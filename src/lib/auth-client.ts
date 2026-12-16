'use client';

import { createAuthClient } from 'better-auth/react';

export const authClient = createAuthClient({
  // Always use the active browser origin so localhost, ngrok tunnels, and
  // deployed domains never trigger cross-origin auth requests.
  baseURL:
    typeof window !== 'undefined'
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL || '',
});

export const { signIn, signUp, signOut, useSession } = authClient;
