# Email Tracking — Google OAuth setup

EmailTracking uses Google's OAuth 2.0 authorization-code flow and the Gmail API. It requests only:
- `openid`
- `email`
- `https://www.googleapis.com/auth/gmail.send`

It does not request inbox-read access. Gmail sending is performed server-side. Refresh tokens are encrypted with AES-256-GCM before being stored in PostgreSQL.

## Google Cloud setup

1. Create/select a Google Cloud project and enable **Gmail API**.
2. Configure the OAuth consent screen. Add the app name, support email, developer contact, and privacy-policy URL.
3. Create an OAuth client ID of type **Web application**.
4. Add this exact Authorized redirect URI:
   `https://flochatbot.com/api/email-tracking/google/callback`
5. Add the client ID and secret to the backend deployment environment.

## Backend environment

- `GOOGLE_CLIENT_ID`: OAuth web client ID.
- `GOOGLE_CLIENT_SECRET`: OAuth web client secret.
- `GOOGLE_REDIRECT_URI`: exact redirect URI configured in Google Cloud.
- `EMAIL_OAUTH_ENC_KEY`: 32-byte AES key encoded as 64 hexadecimal characters. Generate with `openssl rand -hex 32`.

Never put the client secret or encryption key in frontend environment variables or commit them to Git.

## Google OAuth verification

The `gmail.send` scope is a sensitive/restricted Gmail scope. While the consent screen is in Testing, add each tester as a test user. For general public availability, complete Google's OAuth verification requirements and provide the requested privacy-policy and application information. Do not promise public access until Google approves the consent configuration.

## Routes

- `GET /api/email-tracking/google/start` — authenticated; returns the Google consent URL.
- `GET /api/email-tracking/google/callback` — public OAuth callback protected by a one-time, expiring state value.
- `GET /api/email-tracking/google/status` — authenticated connection status.
- `DELETE /api/email-tracking/google` — authenticated disconnect.
- `POST /api/email-tracking/google/send` — authenticated Gmail send with tracking pixel and tracked links.

## Tracking limitations

Open tracking relies on a remote 1×1 image. Gmail image caching, image blocking, privacy features, and security scanners can make open counts incomplete or misleading. Clicks are generally a stronger engagement signal. The sender should disclose tracking where required by applicable law and policy.
