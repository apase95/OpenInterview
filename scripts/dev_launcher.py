# %%
"""Shared process management for the opt-in local API and web launchers."""
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]


class LauncherError(RuntimeError):
    """A fixed, safe diagnostic that may be shown to the user."""


# %%
def web_env():
    """Pass only basic OS paths to the web launcher, not provider credentials."""
    return {key: os.environ[key] for key in ('PATH', 'HOME', 'SYSTEMROOT') if key in os.environ}


def preflight(args, failure, *, guide, node_packages=()):
    """Check local dependencies and run a quiet, mode-specific configuration check."""
    python = ROOT / '.venv/bin/python'
    if os.name != 'posix':
        raise LauncherError('This launcher requires POSIX process groups (Linux/macOS).')
    if not os.access(python, os.X_OK) or not (ROOT / '.env').is_file():
        raise LauncherError(f'Create .venv, install backend requirements and configure private .env; see {guide}.')
    modules = ROOT / 'node_modules'
    if (not all(shutil.which(name) for name in ('node', 'npm'))
            or not (modules / 'next/dist/bin/next').is_file()
            or not all((modules / package).exists() for package in node_packages)):
        raise LauncherError('Install Node and run npm ci first.')
    result = subprocess.run([str(python), *args], cwd=ROOT, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, timeout=20)
    if result.returncode:
        raise LauncherError(failure)
    return python


# %%
def check_ports():
    """Probe loopback ports without stopping existing services.

    Closing each probe releases its port, so startup still has a bind race.
    """
    for port in (8000, 3000):
        with socket.socket() as probe:
            try:
                probe.bind(('127.0.0.1', port))
            except OSError:
                raise LauncherError(f'Port {port} unavailable. Ctrl+C the old API/web terminals yourself; no process was stopped.') from None


def http_ready(url):
    """Treat a direct HTTP 200 as readiness, not an end-to-end session check."""
    try:
        # Ignore proxy environment, including credentials embedded in proxy URLs.
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(url, timeout=1) as response:
            return response.status == 200
    except Exception:
        return False


def alive(children):
    """Fail if any recorded child has exited; never inspect unrelated processes."""
    for name, process in children:
        if process.poll() is not None:
            raise LauncherError(f'{name} exited unexpectedly; startup/session stopped. Check private configuration and setup instructions.')


def wait_ready(children, ready, timeout=60):
    """Bound readiness polling and recheck child survival after a positive probe."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        alive(children)
        if ready():
            time.sleep(0.2)
            alive(children)
            return
        time.sleep(0.1)
    raise LauncherError('Timed out waiting for readiness; check configuration, model download and provider connectivity.')


# %%
def cleanup(children):
    """Signal owned POSIX groups, then force-stop survivors with bounded waits."""
    for sig in (signal.SIGTERM, signal.SIGKILL):
        for _, process in reversed(children):
            try:
                os.killpg(process.pid, sig)
            except ProcessLookupError:
                pass
        deadline = time.monotonic() + 5
        for _, process in children:
            try:
                process.wait(timeout=max(0.01, deadline - time.monotonic()))
            except subprocess.TimeoutExpired:
                pass


# %%
def start(children, name, command, *, env=None, stdout=subprocess.DEVNULL, text=False):
    """Record each owned process group immediately; suppress output by default."""
    process = subprocess.Popen(command, cwd=ROOT, start_new_session=True, env=env,
                               stdout=stdout, stderr=subprocess.DEVNULL, text=text)
    children.append((name, process))
    return process


def start_api(children, python, *, env=None):
    start(children, 'api', [str(python), '-m', 'uvicorn', 'backend.api:app', '--env-file', '.env',
                            '--host', '127.0.0.1', '--port', '8000', '--no-proxy-headers', '--no-access-log'], env=env)
    wait_ready(children, lambda: http_ready('http://127.0.0.1:8000/health'))


def start_web(children, python, path):
    start(children, 'web', [str(python), 'tests/verify_local.py', '--dev'], env=web_env())
    wait_ready(children, lambda: http_ready('http://127.0.0.1:3000' + path), timeout=120)


def supervise(launch, *, failure, stopping=None):
    """Stop owned groups on failure, Ctrl+C or SIGTERM and restore the handler."""
    children = []
    previous = signal.signal(signal.SIGTERM, signal.default_int_handler)
    try:
        launch(children)
        while True:
            alive(children)
            time.sleep(0.2)
    except KeyboardInterrupt:
        if stopping:
            print(stopping, flush=True)
        return 130
    except LauncherError as error:
        print(str(error), file=sys.stderr)
        return 1
    except Exception:
        print(failure, file=sys.stderr)
        return 1
    finally:
        try:
            cleanup(children)
        finally:
            signal.signal(signal.SIGTERM, previous)
