# voice_manager_for_opencode

Voice dictation for **OpenCode sessions** — speak, send the transcript as a prompt, read the answer back.

Speech recognition uses the Web Speech API inside **real Chrome**, so no API key is needed.

![stack](https://img.shields.io/badge/Django-waitress-green) ![mic](https://img.shields.io/badge/mic-Web%20Speech-blue)

## Why Django + real Chrome (and not Electron)

`webkitSpeechRecognition` needs the browser vendor's speech service. Electron ships
Chromium **without** Google's API key, so recognition always fails there with a
`network` error ([electron/electron#7749](https://github.com/electron/electron/issues/7749)).
It cannot be fixed with permissions — the service simply isn't available.

This app runs Django on `127.0.0.1` and opens **real Chrome** in app mode
(a window without tabs, but the full Chrome engine), so dictation just works.

## Quick start

Requirements: Python 3.12, Google Chrome, a running [OpenCode](https://opencode.ai) service.

```bat
pip install -r requirements.txt
```

Then double-click **`run.py`** (or `DictationDesk.bat`).

`run.py` detects a double-click that used a Python without Django and re-launches
itself with `py -3.12`. Any failure stays on screen instead of closing.

Flow: **Start listening** → speak → pick a session → **Send to session**.

Press **Ctrl+Shift+R** once if the window ever shows an old UI.

## Features

- **Voice dictation** in English (`en-US`) or Greek (`el-GR`), autosaved locally
- **Session picker on top** — agent, model, status badge and last reply all follow the selected session
- **Agent / model per session**, scoped to that session's project (free models grouped first)
- **Live status** of the selected session: `working` / `idle` / `needs permission` / `needs input`
- **Reply panel** — polls the agent's answer, with **Read aloud toggle** (Greek voice for Greek, English for English), copy, and stop-waiting
- **Light / dark theme** (no flash on load)

## How it works

```
mic → Web Speech (Chrome) → transcript → POST /api/opencode
      → OpenCode session prompt → agent runs
      → GET /api/reply (poll) → answer panel (+ optional speech)
```

- Voice never leaves the browser's speech service; prompts go to your **local**
  OpenCode service only (`127.0.0.1`, Basic auth).
- OpenCode credentials come from `~/.config/opencode/service.json`
  (`port`, `password`, user `opencode`) — read at runtime, **never committed**.

## API

| Endpoint | What it does |
|---|---|
| `GET /` | the UI |
| `GET /api/sessions` | newest 50 OpenCode sessions (`id`, `title`, `directory`) |
| `GET /api/session-info?sessionID=` | agent, model, directory, status, last reply (+time) |
| `GET /api/agents?sessionID=` | agents for that session's project |
| `GET /api/models?sessionID=` | chat models for that session's project (free first) |
| `POST /api/session-config` | `{"sessionID","agent?","model?":{providerID,id}}` → switches them |
| `POST /api/opencode` | `{"sessionID","text"}` → posts the prompt as a message |
| `GET /api/reply?sessionID=&after=` | `{"state":"pending"\|"done"\|"error","text":...}` |

```bash
curl http://127.0.0.1:8765/api/sessions
curl -X POST http://127.0.0.1:8765/api/opencode \
  -H "Content-Type: application/json" \
  -d '{"sessionID":"ses_xxx","text":"hello"}'
```

## Files

| Path | Role |
|---|---|
| `run.py` | waitress on 127.0.0.1:8765 + dedicated Chrome app window |
| `DictationDesk.bat` | double-click launcher (pins Python 3.12, keeps errors visible) |
| `manage.py` | Django dev entry |
| `dictation/settings.py` | localhost-only settings, WhiteNoise statics |
| `dictation/views.py` + `urls.py` | OpenCode proxy + reply reader |
| `dictation/templates/dictation/index.html` | UI |
| `dictation/static/dictation/app.js` / `app.css` | frontend logic + theme |

## Troubleshooting

| Symptom | Fix |
|---|---|
| Console opens and closes instantly | use `DictationDesk.bat` — it pins Python 3.12 and pauses on error |
| Old UI after an update | **Ctrl+Shift+R** in the app window (each start also opens a fresh `?run=` URL) |
| `Could not load sessions` | is the OpenCode service running? (`opencode service status`) |
| Port `8765` busy | close the other server window first (second launch only opens a window) |
| Mic blocked | allow microphone for the site (lock icon in the address bar) |

## Notes

- Statics are served by WhiteNoise, so `DEBUG=False` works under waitress.
- Old approaches (plain HTML + C# helper, Electron + offline Whisper) were removed —
  this Django version replaces them.
