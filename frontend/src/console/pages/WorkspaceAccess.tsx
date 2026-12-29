import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadAuth, submitAuth, workspaceRoleLabels, type AuthUser, type WorkspaceRole } from '../landing/SignIn';
import { fetchJson } from '../services/transport';
import './workspace-access.css';

type Elevated = Exclude<WorkspaceRole, 'developer'>;
type Team = { id: string; name: string; created_by: string; my_role: 'developer' | 'team_lead' | null };
type Member = { id: string; email: string; name: string | null; role: 'developer' | 'team_lead'; pending?: boolean };
type Repo = { id: string; name: string; status: string; file_count: number; symbol_count: number; has_access_token: boolean };
type Share = { team_id: string; team_name: string; permission: 'viewer' | 'editor' };
type AuditEvent = { id: string; action: string; actor_id: string; target_id: string; value: string | null; occurred_at: number };
type RepositoryAuditEvent = { id: string; action: string; actor_id: string; detail: string | null; occurred_at: number };
type Request = { id: string; email: string; requested_role: Elevated };
type RoleDecisionEvent = { id: string; actor_id: string; actor_email: string | null; subject_id: string; subject_email: string | null; requested_role: WorkspaceRole; decision: 'assigned' | 'enabled' | 'disabled' | 'approved' | 'declined'; decided_at: number };
type Account = { id: string; email: string; name: string | null; role: WorkspaceRole; provider: string; is_active: boolean; is_protected: boolean };
type Access = 'owner' | 'editor' | 'viewer';

export default function WorkspaceAccess() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [organizations, setOrganizations] = useState<{id: string; name: string}[]>([]);
  const [organizationName, setOrganizationName] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [invitations, setInvitations] = useState<{id: string; team_name: string; expires_at: number}[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [repos, setRepos] = useState<Repo[]>([]);
  const [access, setAccess] = useState<Record<string, Access>>({});
  const [shares, setShares] = useState<Share[]>([]);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [repositoryAudit, setRepositoryAudit] = useState<RepositoryAuditEvent[]>([]);
  const [requests, setRequests] = useState<Request[]>([]);
  const [decisions, setDecisions] = useState<RoleDecisionEvent[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [roleEdits, setRoleEdits] = useState<Record<string, WorkspaceRole>>({});
  const [teamId, setTeamId] = useState('');
  const [repoId, setRepoId] = useState('');
  const [confirmTokenRevoke, setConfirmTokenRevoke] = useState('');
  const [teamName, setTeamName] = useState('');
  const [email, setEmail] = useState('');
  const [memberRole, setMemberRole] = useState<Member['role']>('developer');
  const [shareTeam, setShareTeam] = useState('');
  const [sharePermission, setSharePermission] = useState<Share['permission']>('viewer');
  const [requestedRole, setRequestedRole] = useState<Elevated>('team_lead');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const { user: account } = await loadAuth();
    setUser(account);
    if (!account) return;
    setOrganizations(await fetchJson('/teams/organizations'));
    setInvitations(await fetchJson('/teams/invitations'));
    const [t, r, a] = await Promise.all([
      fetchJson<Team[]>('/teams'),
      fetchJson<{ repositories: Repo[] }>('/repositories'),
      fetchJson<Record<string, Access>>('/teams/repositories/access'),
    ]);
    setTeams(t); setRepos(r.repositories); setAccess(a);
    setTeamId(current => t.some(item => item.id === current) ? current : t[0]?.id ?? '');
    setRepoId(current => r.repositories.some(item => item.id === current) ? current : r.repositories[0]?.id ?? '');
    if (account.role === 'admin') {
      const [pending, users, history] = await Promise.all([
        fetchJson<Request[]>('/auth/access/requests'),
        fetchJson<Account[]>('/auth/access/users'),
        fetchJson<RoleDecisionEvent[]>('/auth/access/decisions'),
      ]);
      setRequests(pending); setAccounts(users); setDecisions(history);
    }
  }, []);

  useEffect(() => { void refresh().catch(cause => setError(String(cause))).finally(() => setLoading(false)); }, [refresh]);
  useEffect(() => {
    if (!teamId) { setMembers([]); return; }
    void fetchJson<Member[]>(`/teams/${teamId}/members`).then(setMembers).catch(cause => setError(String(cause)));
  }, [teamId]);
  useEffect(() => {
    if (!teamId || !members.some(member => member.id === user?.id && member.role === 'team_lead')) {
      setAudit([]); return;
    }
    void fetchJson<AuditEvent[]>(`/teams/${teamId}/audit`).then(setAudit).catch(cause => setError(String(cause)));
  }, [teamId, members, user?.id]);
  useEffect(() => {
    if (!repoId || access[repoId] !== 'owner') { setShares([]); setRepositoryAudit([]); return; }
    let active = true;
    void Promise.all([
      fetchJson<Share[]>(`/teams/repositories/${repoId}/shares`),
      fetchJson<RepositoryAuditEvent[]>(`/repositories/${repoId}/audit`),
    ]).then(([nextShares, nextAudit]) => {
      if (active) { setShares(nextShares); setRepositoryAudit(nextAudit); }
    }).catch(cause => { if (active) setError(String(cause)); });
    return () => { active = false; };
  }, [repoId, access]);

  async function act(action: () => Promise<unknown>, success: string) {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await action() as { pending?: boolean; email_sent?: boolean } | undefined;
      await refresh();
      if (teamId) setMembers(await fetchJson<Member[]>(`/teams/${teamId}/members`));
      if (teamId && canManageTeam) setAudit(await fetchJson<AuditEvent[]>(`/teams/${teamId}/audit`));
      if (repoId && access[repoId] === 'owner') {
        const [nextShares, nextAudit] = await Promise.all([
          fetchJson<Share[]>(`/teams/repositories/${repoId}/shares`),
          fetchJson<RepositoryAuditEvent[]>(`/repositories/${repoId}/audit`),
        ]);
        setShares(nextShares); setRepositoryAudit(nextAudit);
      }
      setMessage(result?.pending && !result.email_sent
        ? 'Invitation saved, but email was not delivered. Check the mail settings and resend it.'
        : success);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update access.'); }
    finally { setBusy(false); }
  }
  const role = user?.role ?? 'developer';
  const owned = repos.filter(repo => access[repo.id] === 'owner');
  const shared = repos.filter(repo => access[repo.id] !== 'owner');
  const selected = repos.find(repo => repo.id === repoId);
  const canManageTeam = members.some(member => member.id === user?.id && member.role === 'team_lead');

  return <main className="rm-access">
    <header className="rm-access-hero"><div><p className="rm-access-kicker">REPOMIND / PEOPLE & PERMISSIONS</p><h1>{workspaceRoleLabels[role]} workspace</h1><p>People, teams, and private repository access in one place.</p></div>
      <div className="rm-access-identity"><strong>{user?.name || user?.email || 'Guest'}</strong><span>{user?.email}</span><span>{workspaceRoleLabels[role]}</span></div></header>
    {loading && <p role="status">Loading workspace access…</p>}
    {error && <p className="rm-access-message error" role="alert">{error}</p>}
    {message && <p className="rm-access-message" role="status">{message}</p>}
    {!loading && !user && <p>Sign in to view your workspace.</p>}
    {user && <>
      <section className="rm-access-stats" aria-label="Workspace summary">
        <div><span>My repositories</span><strong>{owned.length}</strong></div><div><span>Shared with me</span><strong>{shared.length}</strong></div><div><span>Teams</span><strong>{teams.length}</strong></div>
        {role === 'admin' && <div><span>Role requests</span><strong>{requests.length}</strong></div>}
      </section>
      <div className="rm-access-grid">
        <section className="rm-access-card"><h2>Organizations</h2><p>Create an organization to administer its teams. Your account role in other workspaces stays unchanged.</p><form className="rm-access-form" onSubmit={event => {event.preventDefault(); void act(() => fetchJson('/teams/organizations', {method: 'POST', body: JSON.stringify({name: organizationName})}), 'Organization created. You are its Admin.');}}><input aria-label="Organization name" required minLength={2} maxLength={120} value={organizationName} onChange={event => setOrganizationName(event.target.value)} /><button disabled={busy}>Create organization</button></form><label>Organization<select value={organizationId} onChange={event => setOrganizationId(event.target.value)}><option value="">Choose organization</option>{organizations.map(org => <option key={org.id} value={org.id}>{org.name}</option>)}</select></label>{organizationId && <form className="rm-access-form" onSubmit={event => {event.preventDefault(); void act(() => fetchJson('/teams', {method: 'POST', body: JSON.stringify({name: teamName, organization_id: organizationId})}), 'Organization team created.');}}><input aria-label="Organization team name" required minLength={2} value={teamName} onChange={event => setTeamName(event.target.value)} /><button disabled={busy}>Create organization team</button></form>}</section>
        {invitations.length > 0 && <section className="rm-access-card"><h2>Your invitations</h2><p>Accept to join a team and access repositories shared with it.</p>{invitations.map(invite => <div className="rm-access-row" key={invite.id}><span>{invite.team_name}<small>Expires {new Date(invite.expires_at * 1000).toLocaleString()}</small></span><button disabled={busy} onClick={() => void act(() => fetchJson(`/teams/invitations/${invite.id}/accept`, {method: 'POST'}), 'Invitation accepted.')}>Accept invitation</button></div>)}</section>}
        {role === 'admin' && <section className="rm-access-card"><h2>Admin control center</h2><p>Review elevated access and account activity. Private repository contents require an explicit share.</p>
          <h3>Pending requests</h3>{requests.length === 0 && <p>No requests waiting for review.</p>}
          {requests.map(item => <div className="rm-access-row" key={item.id}><span>{item.email}<small>Requests {workspaceRoleLabels[item.requested_role]}</small></span><span className="rm-access-actions">
            {[true, false].map(approve => <button key={String(approve)} disabled={busy || item.id === user.id} onClick={() => void act(() => submitAuth(`access/requests/${item.id}`, { requested_role: item.requested_role, approve }), approve ? 'Role approved.' : 'Request declined.')}>{approve ? 'Approve' : 'Decline'}</button>)}</span></div>)}
          <h3>Recent role and account decisions</h3>{decisions.length === 0 && <p>No administrator decisions recorded yet.</p>}
          {decisions.slice(0, 12).map(event => <div className="rm-access-row" key={event.id}><span>{event.decision.replace(/_/g, ' ')} · {workspaceRoleLabels[event.requested_role]}<small>{event.subject_email || `Account ${event.subject_id.slice(0, 8)}`} · by {event.actor_email || `Account ${event.actor_id.slice(0, 8)}`}</small></span><small>{new Date(event.decided_at * 1000).toLocaleString()}</small></div>)}
          <h3>Registered people</h3><div className="rm-access-scroll">{accounts.map(account => <div className="rm-access-row" key={account.id}><span>{account.name || account.email}<small>{account.email} · {account.provider} · {account.is_active ? 'active' : 'disabled'}</small></span>
            {account.id !== user.id && !account.is_protected && <span className="rm-access-actions"><select aria-label={`Role for ${account.email}`} value={roleEdits[account.id] ?? account.role} onChange={event => setRoleEdits(current => ({ ...current, [account.id]: event.target.value as WorkspaceRole }))}><option value="developer">Developer</option><option value="team_lead">Team Lead</option><option value="admin">Admin</option></select>
              <button disabled={busy || !roleEdits[account.id] || roleEdits[account.id] === account.role} onClick={() => void act(() => submitAuth(`access/users/${account.id}/role`, { role: roleEdits[account.id] }), 'Account role updated.')}>Save role</button>
              <button disabled={busy} onClick={() => void act(() => submitAuth(`access/users/${account.id}/active`, { active: !account.is_active }), account.is_active ? 'Account disabled.' : 'Account enabled.')}>{account.is_active ? 'Disable' : 'Enable'}</button></span>}
          </div>)}</div>
        </section>}
        <section className="rm-access-card"><h2>Teams</h2><p>Team Leads manage registered people by email. Membership grants access only to repositories shared with that team.</p>
          {(role === 'admin' || role === 'team_lead') && <form className="rm-access-form" onSubmit={event => { event.preventDefault(); void act(() => fetchJson('/teams', { method: 'POST', body: JSON.stringify({ name: teamName }) }), 'Team created.').then(() => setTeamName('')); }}><input aria-label="New team name" placeholder="New team name" required minLength={2} value={teamName} onChange={event => setTeamName(event.target.value)} /><button disabled={busy}>Create team</button></form>}
          <label className="rm-access-label">Selected team<select value={teamId} onChange={event => setTeamId(event.target.value)}><option value="">Choose a team</option>{teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>
          {teamId && <><h3>Members</h3>{members.map(member => <div className="rm-access-row" key={member.id}><span>{member.name || member.email}<small>{member.email}{member.pending ? ' · invitation pending (valid for seven days)' : ''}</small></span><span>{workspaceRoleLabels[member.role]} {canManageTeam && member.id !== user.id && <button disabled={busy} onClick={() => void act(() => fetchJson(`/teams/${teamId}/members/${encodeURIComponent(member.id)}`, { method: 'DELETE' }), member.pending ? 'Invitation revoked.' : 'Member removed.')}>{member.pending ? 'Revoke invitation' : 'Remove'}</button>}{canManageTeam && member.pending && <button disabled={busy} onClick={() => void act(async () => { const result = await fetchJson<{email_sent?: boolean}>(`/teams/${teamId}/members`, {method: 'PUT', body: JSON.stringify({email: member.email, role: 'developer'})}); if (!result.email_sent) throw new Error('Invitation saved, but email delivery failed. Check email service settings before retrying.'); }, 'Invitation email resent.')}>Resend invitation</button>}</span></div>)}
            {canManageTeam && <><form className="rm-access-form" onSubmit={event => { event.preventDefault(); void act(() => fetchJson(`/teams/${teamId}/members`, { method: 'PUT', body: JSON.stringify({ email, role: memberRole }) }), 'Member added or invitation sent. Pending users must accept their invitation.').then(() => setEmail('')); }}><input type="email" aria-label="Member email" placeholder="Registered email" required value={email} onChange={event => setEmail(event.target.value)} /><select aria-label="Team role" value={memberRole} onChange={event => setMemberRole(event.target.value as Member['role'])}><option value="developer">Developer</option><option value="team_lead">Team Lead</option></select><button disabled={busy}>Add member</button></form>
              <h3>Access activity</h3>{audit.length === 0 && <p>No changes recorded yet.</p>}
              {audit.slice(0, 12).map(event => <div className="rm-access-row" key={event.id}><span>{event.action.replace(/_/g, ' ')}<small>{event.target_id}{event.value ? ` · ${event.value}` : ''}</small></span><small>{new Date(event.occurred_at * 1000).toLocaleString()}</small></div>)}
            </>}</>}
        </section>
        <section className="rm-access-card"><h2>Repository permissions</h2><p>Owners choose which teams can view or edit a private repository. Viewer access cannot change files or run analysis.</p>
          <label className="rm-access-label">Repository<select value={repoId} onChange={event => { setRepoId(event.target.value); setConfirmTokenRevoke(''); }}><option value="">Choose a repository</option>{repos.map(repo => <option key={repo.id} value={repo.id}>{repo.name}</option>)}</select></label>
          {selected && <><div className="rm-access-row"><span>{selected.name}<small>{selected.file_count} files · {selected.symbol_count} symbols · {selected.status}</small></span><strong>{access[selected.id]}</strong></div><Link className="rm-access-link" to="/repositories">Open repository →</Link></>}
          {selected && access[selected.id] === 'owner' && <><h3>Repository credential</h3><p>{selected.has_access_token ? 'A private access token is stored for this repository. Revoke it here if it is no longer needed.' : 'No private access token is stored.'}</p>
            {selected.has_access_token && (confirmTokenRevoke === selected.id ? <div className="rm-access-actions"><button disabled={busy} onClick={() => { void act(() => fetchJson(`/repositories/${selected.id}`, { method: 'PATCH', body: JSON.stringify({ access_token: '' }) }), 'Stored repository token revoked.').then(() => setConfirmTokenRevoke('')); }}>Confirm revoke</button><button disabled={busy} onClick={() => setConfirmTokenRevoke('')}>Cancel</button></div> : <button disabled={busy} onClick={() => setConfirmTokenRevoke(selected.id)}>Revoke stored token</button>)}
            <h3>Team shares</h3>{shares.length === 0 && <p>Private to you. No teams have access.</p>}
            {shares.map(share => <div className="rm-access-row" key={share.team_id}><span>{share.team_name}</span><span>{share.permission} <button disabled={busy} onClick={() => void act(() => fetchJson(`/teams/repositories/${repoId}/shares/${share.team_id}`, { method: 'DELETE' }), 'Share removed.')}>Revoke</button></span></div>)}
            <form className="rm-access-form" onSubmit={event => { event.preventDefault(); void act(() => fetchJson(`/teams/repositories/${repoId}/shares`, { method: 'PUT', body: JSON.stringify({ team_id: shareTeam, permission: sharePermission }) }), 'Repository access updated.'); }}><select aria-label="Team to share with" required value={shareTeam} onChange={event => setShareTeam(event.target.value)}><option value="">Choose a team</option>{teams.filter(team => team.my_role).map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select><select aria-label="Share permission" value={sharePermission} onChange={event => setSharePermission(event.target.value as Share['permission'])}><option value="viewer">Viewer</option><option value="editor">Editor</option></select><button disabled={busy}>Share</button></form>
            <h3>Repository activity</h3>
            {repositoryAudit.length === 0 && <p>No repository activity recorded yet.</p>}
            {repositoryAudit.slice(0, 12).map(event => <div className="rm-access-row" key={event.id}><span>{event.action.replace(/_/g, ' ')}<small>{event.actor_id === user.id ? 'You' : `Account ${event.actor_id.slice(0, 8)}`}{event.detail ? ` · ${event.detail}` : ''}</small></span><small>{new Date(event.occurred_at * 1000).toLocaleString()}</small></div>)}
          </>}
        </section>
        {role !== 'admin' && <section className="rm-access-card"><h2>Role requests</h2><p>Elevated roles need administrator approval. Your existing access stays active during review.</p>{user.requested_role && <p>Pending: {workspaceRoleLabels[user.requested_role]}</p>}
          <form className="rm-access-form" onSubmit={event => { event.preventDefault(); void act(() => submitAuth('access/request', { requested_role: role === 'team_lead' ? 'admin' : requestedRole }), 'Role request submitted.'); }}><select aria-label="Requested role" value={role === 'team_lead' ? 'admin' : requestedRole} onChange={event => setRequestedRole(event.target.value as Elevated)}>{role === 'developer' && <option value="team_lead">Team Lead</option>}<option value="admin">Admin</option></select><button disabled={busy}>Request role</button></form>
        </section>}
      </div>
    </>}
  </main>;
}
