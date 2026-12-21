# %%
"""Check provider-smoke orchestration without provider calls or dotenv reads.

Async probe functions are replaced with success, failure and timeout results.
This proves exit/report behavior, not full pipeline or browser readiness.
"""
import asyncio
import contextlib
import io
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import AsyncMock, Mock, patch


# %%
class SmokeTests(unittest.TestCase):
    """Check placeholder rejection and privacy-safe smoke command outcomes."""
    def test_shared_placeholder_validation(self):
        """Reject blank and template credentials while allowing a synthetic value."""
        from backend.config import is_placeholder
        for value in (None, '', '   ', 'short', 'sk_xxxxxxxxx', 'wss://your-project.livekit.cloud'):
            self.assertTrue(is_placeholder(value))
        self.assertFalse(is_placeholder(' synthetic-safe-value '))

    def test_main_offline(self):
        """Mock every provider probe and require safe exits and explicit scope limits."""
        loader = Mock()
        dotenv = types.ModuleType("dotenv")
        dotenv.load_dotenv = loader
        with patch.dict(sys.modules, {"dotenv": dotenv}):
            from tests import provider_smoke as module
            loader.assert_not_called()
            for failure in (None, False, RuntimeError("PRIVATE_SENTINEL"), asyncio.TimeoutError("PRIVATE_SENTINEL")):
                with self.subTest(failure=type(failure).__name__):
                    output = io.StringIO()
                    with contextlib.ExitStack() as stack:
                        for name in ("test_livekit", "test_gemini", "test_deepgram", "test_elevenlabs"):
                            mock = AsyncMock(return_value=True)
                            if name == "test_livekit" and failure is not None:
                                if isinstance(failure, Exception):
                                    mock.side_effect = failure
                                else:
                                    mock.return_value = failure
                            stack.enter_context(patch.object(module, name, mock))
                        stack.enter_context(contextlib.redirect_stdout(output))
                        result = asyncio.run(module.main())
                    loader.assert_called_with(Path(__file__).resolve().parents[1] / ".env", override=False)
                    self.assertEqual(result, 0 if failure is None else 1)
                    self.assertIn("Not validated: full pipeline, browser/WebRTC, STT, report, or Sprint 1 exit gate", output.getvalue())
                    self.assertNotIn("PRIVATE_SENTINEL", output.getvalue())


if __name__ == "__main__":
    unittest.main()
