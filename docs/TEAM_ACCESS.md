# People and private repository access

RepoMind has three account roles. New accounts start as **Developer**. A person may request Team Lead or Admin access during email registration or from **People & Permissions** after signing in. A role request does not grant the role; an existing Admin must approve it.

The first administrator must be selected by account ID in the backend environment:

```dotenv
AUTH_BOOTSTRAP_ADMIN_ID=<the-account-id-shown-in-people-and-permissions>
```

Restart the backend after changing this value. Do not choose an ID from a screenshot or email address without checking the account. Leave it unset until the intended owner's account ID is known. The bootstrap account cannot disable itself or change its own role through the web interface.

## Team permissions

- **Admin:** reviews role requests, sees the account directory and team directory, changes account roles, and disables accounts. Disabling immediately revokes that account's active sessions. Admin status does not grant access to someone else's private repository.
- **Team Lead:** creates teams and adds or removes registered members in teams they lead. They can only manage a repository they own or one explicitly shared with their team.
- **Developer:** sees their own repositories and those shared with their teams. Any repository owner may share it with a team they belong to.

Repository grants are **Viewer** or **Editor**. A Viewer can read indexed details and reports. An Editor can also run indexing, analysis, review, and verification. Only the repository owner can edit repository settings, remove it, or change team shares. Removing a team member or revoking a share takes effect on the next request.

Team Leads add an existing account by its registered email. New addresses receive a
branded invitation email when SMTP is configured. Invitations expire in seven days,
can be resent after one minute, and can be revoked. A new account must explicitly
accept the invitation before gaining access. The team creator stays a Team Lead.
A private repository stays private until its owner explicitly shares it. Invitation
actions and share changes are recorded in the team audit history. Each manager is
limited to 20 invitations per day.

A signed-in user can create an organization and becomes Admin **for that
organization only**. This does not change their account role or grant access to
other organizations or private repositories. The organization Admin can create
teams within that organization and manage their membership. Joining a team remains
an explicit step before a shared repository becomes visible.

## Deployment checks

1. Keep `AUTH_REQUIRED=true`, a stable `AUTH_SECRET`, and an HTTPS `AUTH_ORIGIN` on the hosted service.
   Repository credentials use `REPOSITORY_TOKEN_SECRET` when present and otherwise derive a separate encryption key from `AUTH_SECRET`. Never remove or rotate the active secret without preparing the old one. To rotate, set the new `REPOSITORY_TOKEN_SECRET` and temporarily set `REPOSITORY_TOKEN_PREVIOUS_SECRET` to the old dedicated secret (or old `AUTH_SECRET`), restart once to re-encrypt existing tokens, verify private-repository access, then remove the previous secret and restart. Back up the SQLite database before this operation; do not print either secret in logs or Run Command output. `PATCH /api/v1/repositories/{id}` with `{"access_token":""}` revokes a stored token.
2. Apply the release and restart the backend so new team and share tables are created and existing accounts gain the default Developer role.
3. Sign in as the intended owner, copy the account ID from **People & Permissions**, set `AUTH_BOOTSTRAP_ADMIN_ID` in the private backend environment, and restart the backend.
4. Check that a Developer cannot create a team, an unshared repository returns 404 to another person, a Viewer cannot index or change it, and a revoked share disappears from the repository list.
5. Check invitation delivery, acceptance, expiry, resend cooldown, and revocation
   with two separate accounts. If SMTP is unavailable, a pending invitation is
   recorded but the page reports that the email was not delivered.
