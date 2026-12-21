# %%
"""Check auth supervisor commands and ownership with mocked subprocesses.

Preflight, readiness and filesystem probes are replaced where needed; no real
configuration, database or OAuth provider is validated here.
"""
import io
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

from scripts import auth_test as auth
from scripts import dev_launcher as launcher


# %%
class AuthLauncherTests(unittest.TestCase):
    """Check safe startup failures and cleanup of only owned child processes."""
    def test_preflight_explicit_env_and_safe_failure(self):
        """Mock tools and file probes to check explicit env selection and failure."""
        with patch.object(auth.os, 'access', return_value=True), patch.object(Path, 'is_file', return_value=True), \
                patch.object(launcher.shutil, 'which', return_value='/fake/bin'), \
                patch.object(launcher.subprocess, 'run', return_value=Mock(returncode=0)) as run:
            auth.preflight()
            self.assertEqual(run.call_args.args[0][1:], ['-m', 'backend.auth', 'check', '--env-file', '.env'])
            for stream in ('stdout', 'stderr'):
                self.assertEqual(run.call_args.kwargs[stream], launcher.subprocess.DEVNULL)
            run.return_value.returncode = 1
            with self.assertRaisesRegex(launcher.LauncherError, 'Auth setup failed.*docs/contributing/google-auth.md'):
                auth.preflight()

    def test_starts_only_api_and_isolated_web_and_cleans_owned_children(self):
        """Inspect fake child commands, web secret isolation and interrupt cleanup."""
        with patch.dict(auth.os.environ, {'GOOGLE_OAUTH_CLIENT_SECRET': 'PRIVATE_SENTINEL'}), \
                patch.object(launcher, 'check_ports'), patch.object(auth, 'preflight', return_value=Path('/fake/python')), \
                patch.object(launcher.subprocess, 'Popen', side_effect=[Mock(), Mock()]) as spawn, \
                patch.object(launcher, 'wait_ready'), patch.object(launcher, 'alive', side_effect=KeyboardInterrupt), \
                patch.object(launcher, 'cleanup') as cleanup:
            self.assertEqual(auth.main(), 130)
            commands = [call.args[0] for call in spawn.call_args_list]
            for call in spawn.call_args_list:
                self.assertTrue(call.kwargs['start_new_session'])
                self.assertEqual(call.kwargs['stdout'], launcher.subprocess.DEVNULL)
                self.assertEqual(call.kwargs['stderr'], launcher.subprocess.DEVNULL)
            self.assertIn('backend.api:app', commands[0])
            self.assertEqual(commands[0][-6:], ['--host', '127.0.0.1', '--port', '8000', '--no-proxy-headers', '--no-access-log'])
            self.assertEqual(spawn.call_args_list[0].kwargs['env']['LOCAL_VOICE_ENABLED'], 'false')
            self.assertEqual(commands[1][-2:], ['tests/verify_local.py', '--dev'])
            self.assertEqual(len(cleanup.call_args.args[0]), 2)
            self.assertNotIn('GOOGLE_OAUTH_CLIENT_SECRET', spawn.call_args_list[1].kwargs['env'])

    def test_busy_port_fails_without_starting_or_killing_external_process(self):
        """Reject an occupied port before preflight or child creation."""
        with patch.object(launcher, 'check_ports', side_effect=launcher.LauncherError('Port 8000 unavailable')), \
                patch.object(auth, 'preflight') as preflight, patch.object(launcher.subprocess, 'Popen') as spawn, \
                patch.object(launcher, 'cleanup') as cleanup:
            self.assertEqual(auth.main(), 1)
            preflight.assert_not_called()
            spawn.assert_not_called()
            cleanup.assert_called_once_with([])

    def test_partial_startup_failure_cleans_api(self):
        """Require the one owned API child to be cleaned after readiness failure."""
        with patch.object(launcher, 'check_ports'), patch.object(auth, 'preflight', return_value=Path('/fake/python')), \
                patch.object(launcher.subprocess, 'Popen', return_value=Mock()) as spawn, \
                patch.object(launcher, 'wait_ready', side_effect=RuntimeError('PRIVATE_SENTINEL')), \
                patch.object(launcher, 'cleanup') as cleanup, patch('sys.stderr', new_callable=io.StringIO) as errors:
            self.assertEqual(auth.main(), 1)
            self.assertIn('details withheld', errors.getvalue())
            self.assertNotIn('PRIVATE_SENTINEL', errors.getvalue())
            self.assertEqual(spawn.call_count, 1)
            self.assertEqual(len(cleanup.call_args.args[0]), 1)


if __name__ == '__main__':
    unittest.main()
