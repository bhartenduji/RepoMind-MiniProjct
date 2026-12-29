from sqlalchemy import Boolean, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .engine import Base


class AuthUser(Base):
    __tablename__ = "auth_users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    password_hash: Mapped[str | None] = mapped_column(String(256), nullable=True)
    provider: Mapped[str] = mapped_column(String(20), default="email")
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[int] = mapped_column(Integer)
    last_login_at: Mapped[int] = mapped_column(Integer)
    role: Mapped[str] = mapped_column(String(20), server_default="developer")
    requested_role: Mapped[str | None] = mapped_column(String(20), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, server_default="1")


class AuthSession(Base):
    __tablename__ = "auth_sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    email: Mapped[str] = mapped_column(String(254))
    provider: Mapped[str] = mapped_column(String(20))
    expires: Mapped[int] = mapped_column(Integer, index=True)


class RoleDecision(Base):
    __tablename__ = "auth_role_decisions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    actor_id: Mapped[str] = mapped_column(String(36))
    subject_id: Mapped[str] = mapped_column(String(36), index=True)
    requested_role: Mapped[str] = mapped_column(String(20))
    decision: Mapped[str] = mapped_column(String(20))
    decided_at: Mapped[int] = mapped_column(Integer)


class EmailChallenge(Base):
    __tablename__ = "auth_email_challenges"

    email: Mapped[str] = mapped_column(String(254), primary_key=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    expires: Mapped[int] = mapped_column(Integer)
    sent_at: Mapped[int] = mapped_column(Integer)
    attempts: Mapped[int] = mapped_column(Integer, default=0)


class AuthRateLimit(Base):
    __tablename__ = "auth_rate_limits"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    window_start: Mapped[int] = mapped_column(Integer, index=True)
    attempts: Mapped[int] = mapped_column(Integer)


class Organization(Base):
    __tablename__ = "auth_organizations"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    admin_id: Mapped[str] = mapped_column(String(36), ForeignKey("auth_users.id"), index=True)
    created_at: Mapped[int] = mapped_column(Integer)


class OrganizationTeam(Base):
    __tablename__ = "auth_organization_teams"
    team_id: Mapped[str] = mapped_column(String(36), ForeignKey("auth_teams.id"), primary_key=True)
    organization_id: Mapped[str] = mapped_column(String(36), ForeignKey("auth_organizations.id"), index=True)


class Team(Base):
    __tablename__ = "auth_teams"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    created_by: Mapped[str] = mapped_column(String(36), ForeignKey("auth_users.id"))
    created_at: Mapped[int] = mapped_column(Integer)


class TeamMember(Base):
    __tablename__ = "auth_team_members"
    __table_args__ = (UniqueConstraint("team_id", "user_id", name="uq_team_member"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    team_id: Mapped[str] = mapped_column(String(36), ForeignKey("auth_teams.id"), index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("auth_users.id"), index=True)
    role: Mapped[str] = mapped_column(String(20))
    joined_at: Mapped[int] = mapped_column(Integer)


class TeamInvitation(Base):
    __tablename__ = "auth_team_invitations"
    __table_args__ = (UniqueConstraint("team_id", "email", name="uq_team_invitation"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    team_id: Mapped[str] = mapped_column(String(36), ForeignKey("auth_teams.id"), index=True)
    email: Mapped[str] = mapped_column(String(254), index=True)
    role: Mapped[str] = mapped_column(String(20), default="developer")
    invited_by: Mapped[str] = mapped_column(String(36), ForeignKey("auth_users.id"))
    created_at: Mapped[int] = mapped_column(Integer)
    accepted_at: Mapped[int | None] = mapped_column(Integer, nullable=True)


class RepositoryShare(Base):
    __tablename__ = "auth_repository_shares"
    __table_args__ = (UniqueConstraint("repository_id", "team_id", name="uq_repository_team"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    repository_id: Mapped[str] = mapped_column(String(36), ForeignKey("repositories.id"), index=True)
    team_id: Mapped[str] = mapped_column(String(36), ForeignKey("auth_teams.id"), index=True)
    permission: Mapped[str] = mapped_column(String(20))
    created_by: Mapped[str] = mapped_column(String(36), ForeignKey("auth_users.id"))
    created_at: Mapped[int] = mapped_column(Integer)


class TeamAuditEvent(Base):
    __tablename__ = "auth_team_audit_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    team_id: Mapped[str] = mapped_column(String(36), ForeignKey("auth_teams.id"), index=True)
    actor_id: Mapped[str] = mapped_column(String(36), ForeignKey("auth_users.id"))
    action: Mapped[str] = mapped_column(String(40))
    target_id: Mapped[str] = mapped_column(String(36))
    value: Mapped[str | None] = mapped_column(String(40), nullable=True)
    occurred_at: Mapped[int] = mapped_column(Integer, index=True)


class RepositoryAuditEvent(Base):
    __tablename__ = "auth_repository_audit_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    repository_id: Mapped[str] = mapped_column(String(36), index=True)
    actor_id: Mapped[str] = mapped_column(String(36), ForeignKey("auth_users.id"), index=True)
    action: Mapped[str] = mapped_column(String(40))
    detail: Mapped[str | None] = mapped_column(String(255), nullable=True)
    occurred_at: Mapped[int] = mapped_column(Integer, index=True)
