# Google Sign-In setup

FlowBot uses Google Identity Services in popup/credential mode. The browser receives a Google ID token and sends it to FlowBot's backend, which verifies the token with Google's tokeninfo endpoint before creating a FlowBot session.

## Google Cloud Console

1. Create or select a Google Cloud project.
2. Configure the OAuth consent screen / Google Auth Platform branding and audience.
3. Create an OAuth client ID with application type **Web application**.
4. Add `https://flochatbot.com` under **Authorized JavaScript origins**.
5. Add any exact local or preview origins only when you need to test them (for example `http://localhost:5173`).
6. This popup-based Google Identity Services flow does **not** use an OAuth redirect URI. Leave **Authorized redirect URIs** empty for this client unless another separate OAuth flow needs one.
7. Configure the consent screen's app name, support email, developer contact, homepage, privacy policy, and terms URLs. Add test users while the app is in Testing mode; complete Google's applicable publishing/verification steps before broad production use.

## Deployment environment variables

Set the same Web OAuth client ID in both environments:

- Backend (Vercel): `GOOGLE_CLIENT_ID`
- Frontend build (Vercel): `VITE_GOOGLE_CLIENT_ID`

Use the exact client ID ending in `.apps.googleusercontent.com`. Do not put the client secret in frontend variables; this sign-in flow does not require a client secret.

Redeploy the frontend and backend after setting variables. The database migration adds a nullable `users.google_sub` column and a unique partial index automatically through the existing `store.ready()` schema setup.

## Account behavior

- New verified Google email: creates a FlowBot account and session.
- Existing FlowBot email: links the verified Google identity to that account and preserves its existing bots, plan, and data.
- Already-linked Google identity: signs in to the same FlowBot account.
- Suspended accounts remain blocked.
- Google-only accounts receive a random unusable password hash; password login cannot be used unless the user later sets a password through a separate password-reset flow.

The existing email/password signup and login paths remain available.
