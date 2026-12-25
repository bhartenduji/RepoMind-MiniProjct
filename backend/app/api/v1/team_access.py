"""Team membership and explicit, private repository grants."""

import time
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.auth_models import AuthUser, RepositoryShare, Team, TeamMember, TeamAuditEvent, TeamInvitation
from app.db.engine import get_session
from app.db.models import RepositoryModel

router = APIRouter(prefix="/teams", tags=["teams"])


def visible_repositories(user_id: str):
    """SQL predicate used by every repository inventory, including reports."""
    return or_(
        RepositoryModel.id == _demo_id(),
        RepositoryModel.owner_user_id == user_id,
        exists(select(RepositoryShare.id).join(
            TeamMember, TeamMember.team_id == RepositoryShare.team_id
        ).where(
            RepositoryShare.repository_id == RepositoryModel.id,
            TeamMember.user_id == user_id,
        )),
    )


async def repository_permission(session: AsyncSession, user_id: str, repository_id: str) -> str | None:
    repo = await session.get(RepositoryModel, repository_id)
    if not repo or repo.status == "removed":
        return None
    if repository_id == _demo_id():
        return "viewer"
    if repo.owner_user_id == user_id:
        return "owner"
    result = await session.scalars(select(RepositoryShare.permission).join(
        TeamMember, TeamMember.team_id == RepositoryShare.team_id
    ).where(RepositoryShare.repository_id == repository_id, TeamMember.user_id == user_id))
    permissions = result.all()
    return "editor" if "editor" in permissions else "viewer" if "viewer" in permissions else None


def _demo_id() -> str:
    from app.demo import DEMO_REPOSITORY_ID
    return DEMO_REPOSITORY_ID


async def require_permission(session: AsyncSession, user_id: str, repository_id: str, minimum: str) -> None:
    actual = await repository_permission(session, user_id, repository_id)
    if actual is None:
        raise HTTPException(404, "Repository or resource not found.")
    if minimum == "owner" and actual != "owner":
        raise HTTPException(403, "Only the repository owner can change its settings or shares.")
    if minimum == "editor" and actual == "viewer":
        raise HTTPException(403, "This repository is shared read only.")


class TeamInput(BaseModel):
    name: str = Field(min_length=2, max_length=120)


class MemberInput(BaseModel):
    email: str = Field(max_length=254)
    role: Literal["developer", "team_lead"] = "developer"


class ShareInput(BaseModel):
    team_id: str
    permission: Literal["viewer", "editor"] = "viewer"


def _actor(request: Request) -> str:
    actor = getattr(request.state, "auth_user_id", None)
    if not actor:
        raise HTTPException(401, "Sign in to manage teams.")
    return actor


async def _team_manager(session: AsyncSession, actor: str, team_id: str) -> Team:
    team = await session.get(Team, team_id)
    if not team:
        raise HTTPException(404, "Team not found.")
    member = await session.scalar(select(TeamMember).where(
        TeamMember.team_id == team_id, TeamMember.user_id == actor,
    ))
    user = await session.get(AuthUser, actor)
    approved_role = user and (
        user.role in {"team_lead", "admin"}
        or user.id == get_settings().auth_bootstrap_admin_id
    )
    if not member or member.role != "team_lead" or not approved_role:
        raise HTTPException(403, "Team Lead access is required for this team.")
    return team


def _record_team_event(session: AsyncSession, team_id: str, actor_id: str,
                       action: str, target_id: str, value: str | None = None) -> None:
    session.add(TeamAuditEvent(
        id=str(uuid.uuid4()), team_id=team_id, actor_id=actor_id,
        action=action, target_id=target_id, value=value,
        occurred_at=int(time.time()),
    ))


@router.get("/{team_id}/audit")
async def list_team_audit(team_id: str, request: Request, response: Response,
                          session: AsyncSession = Depends(get_session)):
    actor = _actor(request)
    await _team_manager(session, actor, team_id)
    response.headers["Cache-Control"] = "no-store"
    events = (await session.scalars(select(TeamAuditEvent).where(
        TeamAuditEvent.team_id == team_id,
    ).order_by(TeamAuditEvent.occurred_at.desc()).limit(100))).all()
    return [{"id": event.id, "action": event.action, "actor_id": event.actor_id,
             "target_id": event.target_id, "value": event.value,
             "occurred_at": event.occurred_at} for event in events]


@router.get("")
async def list_teams(request: Request, session: AsyncSession = Depends(get_session)):
    actor = _actor(request)
    user = await session.get(AuthUser, actor)
    is_admin = user and (user.role == "admin" or user.id == get_settings().auth_bootstrap_admin_id)
    statement = select(Team).order_by(Team.name)
    if not is_admin:
        statement = statement.join(TeamMember).where(TeamMember.user_id == actor)
    teams = (await session.scalars(statement)).all()
    memberships = (await session.scalars(select(TeamMember).where(TeamMember.user_id == actor))).all()
    roles = {member.team_id: member.role for member in memberships}
    return [{"id": team.id, "name": team.name, "created_by": team.created_by,
             "my_role": roles.get(team.id)} for team in teams]


@router.get("/repositories/access")
async def list_repository_access(request: Request, session: AsyncSession = Depends(get_session)):
    actor = _actor(request)
    ids = (await session.scalars(select(RepositoryModel.id).where(
        RepositoryModel.status != "removed", visible_repositories(actor)))).all()
    return {repo_id: await repository_permission(session, actor, repo_id) for repo_id in ids}


@router.post("", status_code=201)
async def create_team(payload: TeamInput, request: Request, session: AsyncSession = Depends(get_session)):
    actor = _actor(request)
    user = await session.get(AuthUser, actor)
    role = "admin" if user and user.id == get_settings().auth_bootstrap_admin_id else (user.role if user else "developer")
    if role not in {"admin", "team_lead"}:
        raise HTTPException(403, "Team Lead or Admin access is required.")
    team = Team(id=str(uuid.uuid4()), name=payload.name.strip(), created_by=actor, created_at=int(time.time()))
    session.add(team)
    session.add(TeamMember(id=str(uuid.uuid4()), team_id=team.id, user_id=actor,
                           role="team_lead", joined_at=int(time.time())))
    _record_team_event(session, team.id, actor, "team_created", team.id)
    await session.commit()
    return {"id": team.id, "name": team.name}


@router.get("/{team_id}/members")
async def list_members(team_id: str, request: Request, session: AsyncSession = Depends(get_session)):
    actor = _actor(request)
    member = await session.scalar(select(TeamMember).where(
        TeamMember.team_id == team_id, TeamMember.user_id == actor))
    user = await session.get(AuthUser, actor)
    is_admin = user and (user.role == "admin" or user.id == get_settings().auth_bootstrap_admin_id)
    if not member and not is_admin:
        raise HTTPException(404, "Team not found.")
    rows = (await session.execute(select(TeamMember, AuthUser).join(
        AuthUser, AuthUser.id == TeamMember.user_id
    ).where(TeamMember.team_id == team_id).order_by(AuthUser.email))).all()
    result = [{"id": m.user_id, "email": user.email, "name": user.name, "role": m.role, "pending": False}
              for m, user in rows]
    invitations = (await session.scalars(select(TeamInvitation).where(
        TeamInvitation.team_id == team_id, TeamInvitation.accepted_at.is_(None)
    ).order_by(TeamInvitation.email))).all()
    result.extend({"id": f"invite:{invite.id}", "email": invite.email, "name": None,
                   "role": invite.role, "pending": True} for invite in invitations)
    return result


@router.put("/{team_id}/members")
async def upsert_member(team_id: str, payload: MemberInput, request: Request,
                        session: AsyncSession = Depends(get_session)):
    actor = _actor(request)
    await _team_manager(session, actor, team_id)
    user = await session.scalar(select(AuthUser).where(AuthUser.email == payload.email.strip().casefold()))
    if not user:
        email = payload.email.strip().casefold()
        invitation = await session.scalar(select(TeamInvitation).where(
            TeamInvitation.team_id == team_id, TeamInvitation.email == email,
            TeamInvitation.accepted_at.is_(None)
        ))
        if invitation:
            invitation.role = payload.role
        else:
            session.add(TeamInvitation(id=str(uuid.uuid4()), team_id=team_id, email=email,
                                       role=payload.role, invited_by=actor, created_at=int(time.time())))
        _record_team_event(session, team_id, actor, "member_invited", email, payload.role)
        await session.commit()
        return {"email": email, "role": payload.role, "pending": True,
                "message": "Invitation recorded. The person will join automatically after registering."}
    if payload.role == "team_lead" and not (
        user.role in {"team_lead", "admin"}
        or user.id == get_settings().auth_bootstrap_admin_id
    ):
        raise HTTPException(403, "Admin approval is required before assigning Team Lead membership.")
    member = await session.scalar(select(TeamMember).where(
        TeamMember.team_id == team_id, TeamMember.user_id == user.id))
    team = await session.get(Team, team_id)
    if team and team.created_by == user.id and payload.role != "team_lead":
        raise HTTPException(409, "The team creator must remain a Team Lead.")
    if member:
        member.role = payload.role
    else:
        session.add(TeamMember(id=str(uuid.uuid4()), team_id=team_id, user_id=user.id,
                               role=payload.role, joined_at=int(time.time())))
    _record_team_event(session, team_id, actor, "member_upserted", user.id, payload.role)
    await session.commit()
    return {"id": user.id, "email": user.email, "role": payload.role}


@router.delete("/{team_id}/members/{user_id}", status_code=204)
async def remove_member(team_id: str, user_id: str, request: Request,
                        session: AsyncSession = Depends(get_session)):
    actor = _actor(request)
    team = await _team_manager(session, actor, team_id)
    if team.created_by == user_id:
        raise HTTPException(409, "The team creator cannot be removed.")
    member = await session.scalar(select(TeamMember).where(
        TeamMember.team_id == team_id, TeamMember.user_id == user_id))
    if not member:
        raise HTTPException(404, "Member not found.")
    await session.delete(member)
    _record_team_event(session, team_id, actor, "member_removed", user_id)
    await session.commit()


@router.get("/repositories/{repository_id}/shares")
async def list_shares(repository_id: str, request: Request,
                      session: AsyncSession = Depends(get_session)):
    actor = _actor(request)
    await require_permission(session, actor, repository_id, "owner")
    rows = (await session.execute(select(RepositoryShare, Team).join(
        Team, Team.id == RepositoryShare.team_id
    ).where(RepositoryShare.repository_id == repository_id))).all()
    return [{"team_id": team.id, "team_name": team.name, "permission": share.permission}
            for share, team in rows]


@router.put("/repositories/{repository_id}/shares")
async def upsert_share(repository_id: str, payload: ShareInput, request: Request,
                       session: AsyncSession = Depends(get_session)):
    actor = _actor(request)
    await require_permission(session, actor, repository_id, "owner")
    member = await session.scalar(select(TeamMember).where(
        TeamMember.team_id == payload.team_id, TeamMember.user_id == actor))
    if not member:
        raise HTTPException(403, "Join the team before sharing a repository with it.")
    share = await session.scalar(select(RepositoryShare).where(
        RepositoryShare.repository_id == repository_id, RepositoryShare.team_id == payload.team_id))
    if share:
        share.permission = payload.permission
    else:
        session.add(RepositoryShare(id=str(uuid.uuid4()), repository_id=repository_id,
                                    team_id=payload.team_id, permission=payload.permission,
                                    created_by=actor, created_at=int(time.time())))
    _record_team_event(session, payload.team_id, actor, "repository_shared",
                       repository_id, payload.permission)
    await session.commit()
    return {"team_id": payload.team_id, "permission": payload.permission}


@router.delete("/repositories/{repository_id}/shares/{team_id}", status_code=204)
async def remove_share(repository_id: str, team_id: str, request: Request,
                       session: AsyncSession = Depends(get_session)):
    actor = _actor(request)
    await require_permission(session, actor, repository_id, "owner")
    share = await session.scalar(select(RepositoryShare).where(
        RepositoryShare.repository_id == repository_id, RepositoryShare.team_id == team_id))
    if not share:
        raise HTTPException(404, "Share not found.")
    await session.delete(share)
    _record_team_event(session, team_id, actor, "repository_unshared", repository_id)
    await session.commit()
