"""One-shot production invitation and private-share smoke test.

Run inside the backend container with REPOMIND_SMOKE_RECIPIENT set to an email
address controlled by the operator. Test records are removed in finally.
"""
import asyncio
import hashlib
import os
import secrets
import time
import uuid

import httpx
from sqlalchemy import delete, select

from app.core.config import get_settings
from app.db.auth_models import (AuthSession, AuthUser, Organization, OrganizationTeam,
                                RepositoryShare, Team, TeamAuditEvent, TeamInvitation,
                                TeamMember)
from app.db.engine import get_session_factory
from app.db.models import RepositoryModel

BASE = 'http://127.0.0.1:8000/api/v1'


async def main():
    settings = get_settings()
    recipient = os.environ.get('REPOMIND_SMOKE_RECIPIENT', '').strip().casefold()
    if not settings.auth_required or not settings.auth_open_registration:
        raise SystemExit('Smoke test requires production authentication and open registration.')
    if not recipient or '@' not in recipient:
        raise SystemExit('Set REPOMIND_SMOKE_RECIPIENT to a mailbox you control.')
    marker = uuid.uuid4().hex[:12]
    now = int(time.time())
    manager_email = f'repomind-smoke-manager-{marker}@example.org'
    outsider_email = f'repomind-smoke-outsider-{marker}@example.org'
    ids = {name: str(uuid.uuid4()) for name in ('manager', 'invitee', 'outsider')}
    tokens = {name: secrets.token_urlsafe(32) for name in ids}
    team_id = org_id = repo_id = invitation_id = None

    async def add_user(session, name, email):
        session.add(AuthUser(id=ids[name], email=email, name=f'Smoke {name}',
                             provider='email', created_at=now, last_login_at=now,
                             role='developer', is_active=True))
        session.add(AuthSession(token_hash=hashlib.sha256(tokens[name].encode()).hexdigest(),
                                email=email, provider='email', expires=now + 1800))
        await session.commit()

    def headers():
        return {'Origin': settings.auth_origin.rstrip('/')}

    async def call(client, name, method, path, **kwargs):
        response = await client.request(method, BASE + path, headers=headers(),
                                        cookies={'repomind_session': tokens[name]}, **kwargs)
        return response

    try:
        async with get_session_factory()() as session:
            await add_user(session, 'manager', manager_email)
            await add_user(session, 'outsider', outsider_email)
        async with httpx.AsyncClient(timeout=20) as client:
            org = await call(client, 'manager', 'POST', '/teams/organizations',
                             json={'name': f'Smoke {marker}'})
            assert org.status_code == 201, f'organization: {org.status_code} {org.text[:200]}'
            org_id = org.json()['id']
            team = await call(client, 'manager', 'POST', '/teams',
                              json={'name': f'Smoke {marker}', 'organization_id': org_id})
            assert team.status_code == 201, f'team: {team.status_code} {team.text[:200]}'
            team_id = team.json()['id']
            async with get_session_factory()() as session:
                repository = RepositoryModel(name=f'Smoke {marker}', source='git_url',
                                             url='https://github.com/example/smoke',
                                             owner_user_id=ids['manager'])
                session.add(repository)
                await session.commit()
                repo_id = repository.id
            before = await call(client, 'outsider', 'GET', f'/repositories/{repo_id}')
            assert before.status_code == 404, f'unshared repository visible: {before.status_code}'
            share = await call(client, 'manager', 'PUT', f'/teams/repositories/{repo_id}/shares',
                               json={'team_id': team_id, 'permission': 'viewer'})
            assert share.status_code == 200, f'share: {share.status_code} {share.text[:200]}'
            invited = await call(client, 'manager', 'PUT', f'/teams/{team_id}/members',
                                 json={'email': recipient, 'role': 'developer'})
            assert invited.status_code == 200, f'invite: {invited.status_code} {invited.text[:200]}'
            assert invited.json()['pending'] and invited.json()['email_sent'], 'invitation email was not delivered'
            async with get_session_factory()() as session:
                invitation = await session.scalar(select(TeamInvitation).where(
                    TeamInvitation.team_id == team_id, TeamInvitation.email == recipient))
                invitation_id = invitation.id
                await add_user(session, 'invitee', recipient)
            pending = await call(client, 'invitee', 'GET', '/teams/invitations')
            assert pending.status_code == 200 and any(i['id'] == invitation_id for i in pending.json())
            not_yet = await call(client, 'invitee', 'GET', f'/repositories/{repo_id}')
            assert not_yet.status_code == 404, 'repository visible before acceptance'
            accepted = await call(client, 'invitee', 'POST', f'/teams/invitations/{invitation_id}/accept')
            assert accepted.status_code == 200, f'accept: {accepted.status_code} {accepted.text[:200]}'
            visible = await call(client, 'invitee', 'GET', f'/repositories/{repo_id}')
            assert visible.status_code == 200, f'shared repository unavailable: {visible.status_code}'
            denied = await call(client, 'outsider', 'GET', f'/repositories/{repo_id}')
            assert denied.status_code == 404, 'outsider can read private repository'
            print('PASS: invitation email sent, accepted, shared repository visible only after acceptance; outsider denied.')
    finally:
        async with get_session_factory()() as session:
            if repo_id:
                await session.execute(delete(RepositoryShare).where(RepositoryShare.repository_id == repo_id))
                await session.execute(delete(RepositoryModel).where(RepositoryModel.id == repo_id))
            if team_id:
                await session.execute(delete(TeamAuditEvent).where(TeamAuditEvent.team_id == team_id))
                await session.execute(delete(TeamInvitation).where(TeamInvitation.team_id == team_id))
                await session.execute(delete(TeamMember).where(TeamMember.team_id == team_id))
                await session.execute(delete(OrganizationTeam).where(OrganizationTeam.team_id == team_id))
                await session.execute(delete(Team).where(Team.id == team_id))
            if org_id:
                await session.execute(delete(Organization).where(Organization.id == org_id))
            for name in ids:
                await session.execute(delete(AuthSession).where(
                    AuthSession.token_hash == hashlib.sha256(tokens[name].encode()).hexdigest()))
                await session.execute(delete(AuthUser).where(AuthUser.id == ids[name]))
            await session.commit()
        print('Temporary smoke-test records removed.')


if __name__ == '__main__':
    asyncio.run(main())
