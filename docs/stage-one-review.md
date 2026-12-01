# Stage One Review

Stage 1 implements R01 and R02: workspace entry, onboarding, invitation continuity, confirmation resend, and password recovery. It also improves the unavailable-workspace screen requested during implementation. User acceptance and live email verification remain pending.

## Behavior to review

| Journey | Expected behavior |
| --- | --- |
| Normal login or signup | Open the last accessible workspace and channel remembered in this browser. If there is no preference, open the most recently updated active workspace. |
| No workspaces | Show the existing workspace hub with create and browse-to-join actions. |
| Invitation or resource link | Preserve the destination and query parameters through login, signup, confirmation, and recovery. An explicit link takes precedence over the remembered workspace. |
| Removed or archived workspace | Use an accessible fallback on normal login. A direct unavailable link shows a styled recovery page with workspace navigation, discovery, owner guidance, copy link, and account switching. |
| Wrong account | Switch account from the unavailable page, then return to the original workspace link, including its channel query. |
| Confirmation email | Resend confirmation from the sign-in page. Show a 60-second cooldown after successful email requests and preserve the intended destination. Provider rate limits also apply. |
| Password recovery | Request a reset email, verify the link, enter and confirm a new password, then continue to the intended destination. Invalid links offer a new reset request. |
| Expired session or connection error | Display a useful error, keep form information where retry is possible, and offer a fresh recovery link when the session is no longer valid. |
| Invitation retry | Existing access does not consume another invitation use. New access and invitation capacity are updated in one transaction. Expired, revoked, exhausted, or archived invitations do not grant new access. |

The workspace preference is stored in a browser cookie associated with the signed-in user. It is a navigation preference, not authorization. The server rechecks workspace membership and archive state, and the selected channel must be visible in the workspace snapshot. The preference does not synchronize between devices.

## Preview walkthrough

Use the existing development preview at `http://localhost:3000`. Use disposable test accounts and content for the signed-in steps.

1. Open `/login`. Check sign-in, signup, forgot-password, and resend-confirmation modes on desktop and phone widths. Error messages should be readable and controls should remain reachable.
2. Sign in with an account that belongs to a workspace. Select another channel, sign out, and sign in again in the same browser. Confirm that the same workspace and channel reopen.
3. Open a different workspace invitation while signed out. Switch to signup or sign in, and complete email confirmation where required. Confirm that the invitation continues instead of opening the default workspace.
4. Open a workspace link with a channel query while signed out. After login, confirm that an allowed channel is selected. A channel the account cannot see must fall back to a visible one.
5. Use an account with no workspaces. Confirm that creating a workspace and browsing workspaces to join are clear choices.
6. Remove a disposable membership or archive a disposable workspace, then try its old link. Confirm that the unavailable page has working navigation, copy-link feedback, and an account-switch link that retains the destination.
7. Request a confirmation resend. Check feedback and cooldown, then confirm the email through the received link.
8. Request password recovery. Open the received link in the requesting browser, check password mismatch validation, update the password, sign out, and sign in using the new password.
9. Open an expired or reused recovery link. Confirm that it offers a fresh reset request and retains any invitation or resource destination.
10. Retry acceptance of an already accepted invitation. Confirm that the member remains joined and invitation capacity does not increase again.

## Automated verification

Run the routing, callback, preference, proxy, and invitation checks with:

```sh
npm run test:auth
```

The suite has 23 passing checks. It executes the source code with authentication and database boundaries replaced. Transaction rollback and invitation guards are checked with a database test double; real PostgreSQL concurrency and live provider delivery require the walkthrough above.

The browser suite has 16 passing scenarios covering mobile login, invitation context, signup confirmation, unconfirmed login, resend cooldown, reset-email destinations, connection failures, absent or expired recovery sessions, password mismatch, successful updates, provider policy rejection, and session expiry during password entry. Recovery links landing at home, login, and the callback are checked, along with code-based Site URL fallback and expired recovery fragments. The browser code-fallback scenario checks the real proxy redirect and stubs the callback session; the unit suite separately executes the callback with the provider replaced.

Run the browser suite against a running preview with Playwright and Chromium available:

```sh
npm run test:auth:browser
```

Playwright is an optional verification tool and is not added to application dependencies. Install it separately when needed, or set `PLAYWRIGHT_MODULE` to an existing installation's `index.mjs`. Set `AUTH_PREVIEW_URL` to use a different local preview address. The browser suite intercepts provider requests, blocks application sockets, and uses disposable fake sessions. It does not send real emails or update real accounts.

The unavailable-workspace component was separately previewed with the application's CSS at desktop and phone widths and in dark mode. Its navigation links, clipboard action, and preserved switch-account destination were checked. Screenshots are under `.next/auth-review/` and can be regenerated while the development preview is running. Full signed-in route acceptance remains part of the walkthrough.

The refined page uses bundled Manrope for headings and Inter for body text and controls. Variable WOFF2 files, source records, and licenses are in `public/fonts/`. Font loading was verified in the component preview, including desktop, 390px and 320px phone layouts, and dark mode. Page styles are scoped in a CSS module with keyboard focus indicators and reduced-motion support.

TypeScript passes with `tsc --noEmit --incremental false`. An isolated Windows production build did not finish compiling and was stopped; production build verification remains open. The running development server was preserved.

## Provider configuration for live review

The app's public `/auth/callback` URL must be allowed by the Supabase project's redirect configuration for each environment. The default email flow uses PKCE and should be completed in the browser where the email was requested. Custom token-hash confirmation and recovery links are also supported by the callback, provided the template retains the destination and recovery parameters.

The callback accepts code exchange and supported email token-hash verification, and recovery routes to `/reset-password`. No Supabase dashboard configuration or email templates were changed during this implementation. See the official [redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls) and [password recovery flow](https://supabase.com/docs/guides/auth/passwords).

Recovery details returned to home or login are handled before ordinary workspace navigation. Legacy `#type=recovery` sessions are verified in the reset page; credentials are removed from the address after verification. An invalid supplied recovery token never falls back to an unrelated existing login. Expired links stay on the reset page with a fresh-link action.

For a standard Supabase reset email template, the button should link to `{{ .ConfirmationURL }}` so the email carries verification and redirect information. A button pointing only at `{{ .SiteURL }}` cannot verify a recovery session. The project's allowed redirect URLs must include the app's callback URL and its generated query parameters. See the official [email template variables](https://supabase.com/docs/guides/auth/auth-email-templates). Request a fresh reset email for live verification; an earlier clicked link may already have been used.

## Review result

| Area | Status |
| --- | --- |
| Implementation for R01 and R02 | Ready for user review. |
| Automated routing and invitation checks | 23 passed. |
| Browser authentication scenarios with mocked provider | 16 passed. |
| Unavailable-workspace layout and actions | Previewed on desktop, phone, and dark mode. |
| TypeScript | Passed. |
| Production compilation | Unverified; the isolated Windows build was stopped while compiling without a final result. |
| Live email, OAuth, memberships, and database concurrency | Pending live test accounts and provider verification. |
| User acceptance | Pending feedback. |

Report feedback using the requirement ID, action, expected result, and actual result. Stage 2 and later requirements remain planned.
