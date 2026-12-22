import pytest

from app.ingestion.pipeline import explain_git_clone_error


@pytest.mark.parametrize(('diagnostic', 'expected'), [
    ('fatal: Authentication failed for https://github.com/example/private.git', 'token'),
    ('fatal: repository not found on GitHub', 'URL'),
    ("fatal: Remote branch release not found in upstream origin", 'branch'),
    ("fatal: couldn't find remote ref release", 'branch'),
    ('fatal: unable to access URL: could not resolve host: github.com', 'network'),
    ('fatal: weird failure x-secret-value', 'URL'),
])
def test_git_clone_recovery_messages_do_not_echo_diagnostics(diagnostic, expected):
    message = explain_git_clone_error(diagnostic)
    assert expected.casefold() in message.casefold()
    assert 'x-secret-value' not in message
    assert 'example/private.git' not in message
