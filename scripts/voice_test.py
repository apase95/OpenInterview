# %%
"""Opt-in POSIX voice supervisor. Never print config or arbitrary child output.

Uses private local settings and starts API, cloud-connected worker and web copy.
Worker startup can register with cloud services; voice use may cost money.
Only owned process groups are stopped here; remote cleanup belongs to the worker.
Readiness does not prove browser audio delivery or provider quality.
"""
import subprocess
import sys
import threading

if __package__:
    from . import dev_launcher as launcher
else:
    import dev_launcher as launcher

REGISTERED = 'Local voice worker registered; waiting for jobs.'


# %%
def preflight():
    """Validate installed tools and local settings before any worker is launched."""
    # These functions only validate local config; no network or model download.
    code = '''from backend.config import load_config
from backend.api import voice_settings
import uvicorn
from livekit.agents import AgentServer
from livekit.plugins import deepgram, google, elevenlabs, silero
load_config()
_, origins, *_ = voice_settings()
assert 'http://127.0.0.1:3000' in origins
'''
    return launcher.preflight(
        ['-c', code],
        'Check backend dependencies and private .env: six provider settings, development voice gates, '
        'separate 32+ character secret, and origin http://127.0.0.1:3000. See development guide.',
        guide='development guide', node_packages=('livekit-client', 'typescript'),
    )


def worker_output(process, registered):
    """Forward only fixed safe status lines and signal observed registration."""
    allowed = {REGISTERED, 'Local voice worker starting; registration pending.',
               'Local voice recording failed; session stopped (details suppressed).',
               'Local voice worker failed (configuration, startup or connection failure).',
               'Local voice session stopped (timeout or service failure).'}
    for line in process.stdout:
        text = line.strip()
        if text in allowed:
            print('[worker] ' + text, flush=True)
            if text == REGISTERED:
                registered.set()


# %%
def launch(children):
    python = preflight()
    launcher.check_ports()
    print('Starting dedicated voice test. Cloud registration/cleanup begins now; voice services may cost money. Ctrl+C stops owned services.', flush=True)
    launcher.start_api(children, python)
    registered = threading.Event()
    worker = launcher.start(children, 'worker', [str(python), '-m', 'backend.worker', '--voice', 'start'],
                            stdout=subprocess.PIPE, text=True)
    threading.Thread(target=worker_output, args=(worker, registered), daemon=True).start()
    launcher.wait_ready(children, registered.is_set)
    launcher.start_web(children, python, '/local-voice')
    print('Ready: http://127.0.0.1:3000/local-voice\nEnter the separate local secret in the page; consent before Start. Ctrl+C stops all three services.', flush=True)


def main():
    return launcher.supervise(
        launch, stopping='Stopping owned voice services.',
        failure='Voice launcher failed; owned services will stop. Check local setup (details withheld to protect secrets).',
    )


# %%
if __name__ == '__main__':
    sys.exit(main())
