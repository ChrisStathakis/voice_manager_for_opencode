#!/usr/bin/env python
"""Launch DictationDesk: Django on waitress (localhost only) + Chrome app window.

Safe to double-click: if this interpreter lacks Django it re-launches itself
with Python 3.12 via the 'py' launcher, and any failure stays on screen
instead of closing the console.
"""
import os
import socket
import subprocess
import sys
import time
import traceback

BASE = os.path.dirname(os.path.abspath(__file__))
HOST, PORT = "127.0.0.1", 8765
URL = f"http://{HOST}:{PORT}/"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


def _has_deps():
    try:
        import django  # noqa: F401
        import waitress  # noqa: F401

        return True
    except Exception:
        return False


def _relaunch_with_312():
    """Double-click may use a Python without Django. Re-exec with 3.12."""
    if os.environ.get("DICTATION_RELAUNCHED") == "1":
        return False
    for cmd in (["py", "-3.12"], ["python3.12"], ["python"]):
        try:
            probe = subprocess.run(
                cmd + ["-c", "import django, waitress"],
                capture_output=True,
                timeout=30,
            )
            if probe.returncode != 0:
                continue
            env = dict(os.environ, DICTATION_RELAUNCHED="1")
            return subprocess.call(cmd + [os.path.abspath(__file__)], env=env)
        except FileNotFoundError:
            continue
        except Exception:
            continue
    return False


def _profile_dir():
    base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    path = os.path.join(base, "DictationDesk", "chrome")
    try:
        os.makedirs(path, exist_ok=True)
        return path
    except Exception:
        return ""


def _close_previous():
    """Close a previous DictationDesk window so a fresh build is loaded."""
    try:
        subprocess.run(
            [
                "powershell",
                "-NoProfile",
                "-Command",
                "Get-Process chrome -ErrorAction SilentlyContinue | "
                "Where-Object { $_.MainWindowTitle -eq 'DictationDesk' } | "
                "Stop-Process -Force -ErrorAction SilentlyContinue",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=20,
        )
    except Exception:
        pass


def _open_window():
    """Open the UI in a dedicated Chrome app window (real Chrome => mic works)."""
    launch_url = f"{URL}?run={int(time.time())}"
    profile = _profile_dir()
    try:
        if os.path.exists(CHROME):
            arg = f'--user-data-dir="{profile}" ' if profile else ""
            # "start" = ShellExecute: Chrome detaches from this console and
            # opens a fresh window instead of being killed with the script.
            cmd = f'start "" "{CHROME}" {arg}--app="{launch_url}" --window-size=1120,900'
            subprocess.Popen(
                cmd, shell=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
            )
        else:
            import webbrowser

            webbrowser.open(launch_url)
    except Exception as e:
        print("Could not open Chrome:", e)
        try:
            import webbrowser

            webbrowser.open(launch_url)
        except Exception:
            pass


def _already_running():
    """True when something is already listening on HOST:PORT."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.settimeout(0.5)
        return probe.connect_ex((HOST, PORT)) == 0


def main():
    if _already_running():
        print("=" * 60)
        print(f"DictationDesk is already running at {URL}")
        print("Opening a fresh window for it.")
        print("=" * 60)
        _open_window()
        return

    sys.path.insert(0, BASE)
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "dictation.settings")

    import django

    django.setup()
    from django.core.wsgi import get_wsgi_application
    from waitress import serve

    print("=" * 60)
    print(f"DictationDesk ready at {URL}")
    print("Keep this window open. Press Ctrl+C to stop.")
    print("=" * 60)
    _close_previous()
    _open_window()
    serve(get_wsgi_application(), host=HOST, port=PORT, threads=4)


if __name__ == "__main__":
    if not _has_deps():
        code = _relaunch_with_312()
        if isinstance(code, int):
            sys.exit(code)
        # Relaunch impossible: fall through and show the real error below.
    try:
        main()
    except KeyboardInterrupt:
        pass
    except Exception:
        print("\n" + "=" * 60)
        print("DictationDesk failed to start:")
        print("=" * 60)
        traceback.print_exc()
        print("=" * 60)
        if os.name == "nt":
            try:
                input("Press Enter to close...")
            except EOFError:
                pass
        sys.exit(1)
