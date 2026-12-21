# %%
"""Opt-in auth-only supervisor. No voice workers, migrations or provider probes.

Uses private local configuration and an already provisioned auth database.
Starts a loopback API and an isolated web copy; Google login needs user action.
Child output is suppressed, and shutdown targets only started process groups.
Readiness is not proof of a successful OAuth login or production security.
"""
import os
import sys

if __package__:
    from . import dev_launcher as launcher
else:
    import dev_launcher as launcher


# %%
def preflight():
    """Check local tools and auth schema without applying migrations or logging secrets."""
    return launcher.preflight(
        ['-m', 'backend.auth', 'check', '--env-file', '.env'],
        'Auth setup failed. Check Google OAuth, AUTH_SESSION_SECRET and DATABASE_* settings; provision PostgreSQL '
        'and explicitly run .venv/bin/python -m backend.auth migrate --env-file .env. See docs/contributing/google-auth.md.',
        guide='docs/contributing/google-auth.md',
    )


def launch(children):
    launcher.check_ports()
    python = preflight()
    launcher.start_api(children, python, env={**os.environ, 'LOCAL_VOICE_ENABLED': 'false'})
    launcher.start_web(children, python, '/login')
    print('Ready: http://127.0.0.1:3000/login (or /signup). Google is contacted only when you continue. Ctrl+C stops API/web.', flush=True)


def main():
    return launcher.supervise(
        launch, failure='Auth launcher failed. Check dependencies, database/schema and private configuration; details withheld.',
    )


# %%
if __name__ == '__main__':
    sys.exit(main())
