import { sendEmailVerification, type User } from 'firebase/auth';

/**
 * Sends the Firebase verification email with a link back to /verify-email. If this
 * domain is missing from Firebase's authorised domains, it still sends the email,
 * without the link back, so a console setting can never block a sign-up.
 */
export async function sendVerificationEmail(user: User): Promise<void> {
  try {
    await sendEmailVerification(user, { url: `${window.location.origin}/verify-email` });
  } catch (error: any) {
    if (error?.code !== 'auth/unauthorized-continue-uri') throw error;
    console.warn('[Auth] Add this domain to Firebase authorised domains for the link back to work.');
    await sendEmailVerification(user);
  }
}
