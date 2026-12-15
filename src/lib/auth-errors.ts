type AuthErrorLike = {
  code?: string;
  status?: number;
  message: string;
  name?: string;
};

const EMAIL_LIMITS =
  "Supabase's built-in email only sends a couple of emails an hour, and only to people on your Supabase team. " +
  "Easiest fix for a personal site: in Supabase, open Authentication → Sign In / Providers → Email, turn off " +
  "“Confirm email”, then create your account again.";

/**
 * Explain a Supabase sign-in or sign-up error in plain words, with what to
 * do about it. Unknown errors include Supabase's own message so they can be
 * looked up.
 */
export function authErrorMessage(error: AuthErrorLike, action: "sign-in" | "sign-up"): string {
  // Hosted Supabase's default email service failed or refused to send.
  if (/sending confirmation email/i.test(error.message)) {
    return "Supabase couldn't send the confirmation email. " + EMAIL_LIMITS;
  }
  // The reply wasn't JSON at all, so whatever answered isn't Supabase's API.
  if (error.name === "AuthUnknownError" || /JSON|Unexpected (end|token)/i.test(error.message)) {
    return "Supabase sent back a reply this site couldn't read. That almost always means the Supabase settings in Vercel are wrong. Tap “Check the site's setup” below to see which one.";
  }
  // Status 0 means the request never got an answer: usually a wrong project URL.
  // (The library also labels Supabase's own 5xx errors "retryable", so the
  // name alone isn't enough.)
  if (error.status === 0) {
    return "Can't reach your Supabase project. Check NEXT_PUBLIC_SUPABASE_URL in your Vercel settings, then redeploy.";
  }
  if (error.status === 401 && /api key/i.test(error.message)) {
    return "Supabase rejected the site's key. Check NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in your Vercel settings, then redeploy.";
  }

  switch (error.code) {
    case "invalid_credentials":
      return "That email and password don't match.";
    case "email_not_confirmed":
      return "Confirm your email first: open the link Supabase sent you. No email? " + EMAIL_LIMITS;
    case "signup_disabled":
      return "New accounts are turned off for this site. Turn on “Allow new users to sign up” in Supabase (Authentication → Sign In / Providers) to make one.";
    case "user_already_exists":
    case "email_exists":
      return "There's already an account with this email. Sign in instead.";
    case "weak_password":
      return `Pick a stronger password. ${error.message}`;
    case "email_address_invalid":
      return "Supabase won't accept that email address. Try your normal email address.";
    case "email_address_not_authorized":
      return "Supabase couldn't send the confirmation email to that address. " + EMAIL_LIMITS;
    case "over_email_send_rate_limit":
      return "Too many emails sent in the last hour. " + EMAIL_LIMITS;
    case "over_request_rate_limit":
      return "Too many attempts. Wait a few minutes and try again.";
    case "email_provider_disabled":
      return "Email sign-in is turned off. In Supabase, open Authentication → Sign In / Providers and turn on Email.";
  }

  if (action === "sign-in" && error.status === 400) {
    return "That email and password don't match.";
  }

  return `${action === "sign-up" ? "Couldn't create the account" : "Couldn't sign in"}. Supabase said: “${error.message}”`;
}
