# Configure Misma feedback and human-request email

The landing-page Ask Misma popup and the Help Center feedback form send mail through the Gmail API from the existing `misma-feedback` Supabase Edge Function. Both deliver to `rukundobarouk33@gmail.com`.

The function requires four production Edge Function secrets:

| Secret | Value |
| --- | --- |
| `GOOGLE_GMAIL_CLIENT_ID` | OAuth 2.0 Client ID from Google Cloud |
| `GOOGLE_GMAIL_CLIENT_SECRET` | OAuth 2.0 Client secret from Google Cloud |
| `GOOGLE_GMAIL_REFRESH_TOKEN` | Refresh token authorized for Gmail sending |
| `GOOGLE_GMAIL_FROM_EMAIL` | `rukundobarouk33@gmail.com` (or a Gmail Send-As alias authorized by that account) |

## 1. Configure Google Cloud

1. Open the [Google Cloud Console](https://console.cloud.google.com/), select the Google Cloud project used for Misma, and enable the **Gmail API**.
2. Open **Google Auth Platform** and configure the OAuth consent screen. Add `rukundobarouk33@gmail.com` as a test user while setting it up.
3. Open **Clients / Credentials** and create an **OAuth client ID** for a **Web application**.
4. Add this exact Authorized redirect URI to the OAuth client:

   `https://developers.google.com/oauthplayground`

5. Save the OAuth Client ID and Client secret. Keep both private.

## 2. Generate the Gmail refresh token

1. Open [Google OAuth 2.0 Playground](https://developers.google.com/oauthplayground/).
2. Open the settings gear and enable **Use your own OAuth credentials**. Enter the Client ID and Client secret from Step 1.
3. In Step 1, enter this scope:

   `https://www.googleapis.com/auth/gmail.send`

4. Select **Authorize APIs** and sign in as `rukundobarouk33@gmail.com`. Approve Gmail sending access.
5. In Step 2, select **Exchange authorization code for tokens**.
6. Copy the `refresh_token` from the token response. Do not copy the short-lived access token.

For a durable production setup, do not leave an External OAuth consent screen in **Testing**. Google states that refresh tokens for External apps in Testing expire after seven days when scopes beyond basic profile access are requested. Publish the consent screen and complete Google's verification requirements if prompted. If this is a Google Workspace account and the app is eligible to be Internal, use the organization's internal audience and policies instead.

## 3. Add the four secrets to Supabase

1. Open the [Misma Supabase project](https://supabase.com/dashboard/project/grlrrmebnthxguluybgb).
2. Open **Edge Functions → Secrets**.
3. Add all four names from the table above with their corresponding values.
4. Set `GOOGLE_GMAIL_FROM_EMAIL` to `rukundobarouk33@gmail.com`.
5. Save the secrets.

Supabase makes newly saved Edge Function secrets available to running functions without a code redeployment. Never place the Client secret or refresh token in the repository, frontend code, or a public environment variable.

## 4. Test delivery

After saving the secrets:

- Submit a short message from **Settings → Help Center**.
- Open the landing page's **Ask Misma** popup, select **Speak with a person**, and send a test request.
- Confirm both messages reach the owner's inbox. Check Spam if the message is not in the Inbox.

The human-request email includes the visitor's name, optional email and phone, page URL, source, and request text. When the visitor supplies an email, it is used as the reply-to address.

If the function says email is not configured, one of the four secrets is missing or invalid. If Gmail authorization fails, create a fresh refresh token and update `GOOGLE_GMAIL_REFRESH_TOKEN`.