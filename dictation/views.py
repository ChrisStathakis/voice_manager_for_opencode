"""Backend: OpenCode session API proxy (Django).

- list sessions and their live status (working / needs permission / needs input)
- switch agent and model per session (scoped to that session's project directory)
- post a prompt and read the assistant reply

Credentials come from ~/.config/opencode/service.json (basic auth user
"opencode" + password), so nothing is hardcoded here.
"""
import json
import os
import threading
import time

import requests
from django.http import HttpResponse, JsonResponse
from django.shortcuts import render
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

# Tiny TTL cache so the 2s overview polling stays cheap.
_cache = {}
_cache_lock = threading.Lock()


def _cached(key, ttl, producer):
    now = time.time()
    with _cache_lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < ttl:
            return hit[1]
    value = producer()
    with _cache_lock:
        _cache[key] = (now, value)
    return value


def index(request):
    resp = render(request, "dictation/index.html")
    # Never let Chrome show a stale build (the UI changes often).
    resp["Cache-Control"] = "no-store, must-revalidate"
    resp["Pragma"] = "no-cache"
    resp["Expires"] = "0"
    return resp


def favicon(request):
    return HttpResponse(status=204)


@require_GET
def api_overview(request):
    """Legacy stub: old cached pages poll this. Keeps the log clean."""
    return JsonResponse({"ok": True, "sessions": []})


def _service():
    path = os.path.expanduser(os.path.join("~", ".config", "opencode", "service.json"))
    with open(path, "r", encoding="utf-8") as f:
        cfg = json.load(f)
    port = cfg.get("port")
    password = cfg.get("password")
    if not port or not password:
        raise RuntimeError("service.json missing port/password")
    return f"http://127.0.0.1:{port}", ("opencode", password)


def _get(path, **kwargs):
    base, auth = _service()
    r = requests.get(base + path, auth=auth, timeout=15, **kwargs)
    r.raise_for_status()
    return r.json()


def _post(path, payload):
    base, auth = _service()
    r = requests.post(base + path, json=payload, auth=auth, timeout=30)
    r.raise_for_status()
    return r


def _error(prefix, e):
    detail = getattr(e, "response", None)
    if detail is not None:
        try:
            return JsonResponse(
                {"ok": False, "error": f"{prefix} {detail.status_code}: {detail.json()}"},
                status=502,
            )
        except Exception:
            return JsonResponse(
                {"ok": False, "error": f"{prefix} {detail.status_code}"}, status=502
            )
    return JsonResponse({"ok": False, "error": f"{prefix}: {e}"}, status=502)


def _sessions():
    return _cached("sessions", 3, lambda: _get(
        "/api/session", params={"order": "desc", "limit": "50"}
    ).get("data", []))


def _session_dir(session_id):
    for s in _sessions():
        if s.get("id") == session_id:
            return (s.get("location") or {}).get("directory") or None
    return None


def _location_params(directory):
    return {"location[directory]": directory} if directory else {}


# ---------- sessions ----------


@require_GET
def api_sessions(request):
    try:
        out = [
            {
                "id": s.get("id"),
                "title": s.get("title") or "(untitled)",
                "directory": (s.get("location") or {}).get("directory", ""),
            }
            for s in _sessions()
        ]
        return JsonResponse({"ok": True, "sessions": out})
    except Exception as e:
        return _error("OpenCode", e)


@require_GET
def api_session_info(request):
    """Everything about one session: agent, model, status, last reply."""
    sid = (request.GET.get("sessionID") or "").strip()
    if not sid:
        return JsonResponse({"ok": False, "error": "Missing sessionID"}, status=400)
    try:
        info = _get(f"/api/session/{sid}")
        if isinstance(info, dict) and isinstance(info.get("data"), dict):
            info = info["data"]

        last, last_text, last_time, last_state = {}, "", None, ""
        try:
            msgs = _get(
                f"/api/session/{sid}/message",
                params={"order": "desc", "limit": "1", "type": "assistant"},
            )
            last = (msgs.get("data") or [{}])[0]
            last_time = (last.get("time") or {}).get("completed")
            parts = [
                c.get("text")
                for c in (last.get("content") or [])
                if c.get("type") == "text" and c.get("text")
            ]
            last_text = "\n".join(parts).strip()
            if last.get("error"):
                last_state = "error"
            elif last_time:
                last_state = "done"
            elif last.get("id"):
                last_state = "pending"
        except Exception:
            pass

        status = "idle"
        try:
            active = _cached("active", 2, lambda: _get("/api/session/active").get("data") or {})
            perms = _cached("perms", 2, lambda: _get("/api/permission/request").get("data") or [])
            forms = _cached("forms", 2, lambda: _get("/api/form").get("data") or [])
            if any(p.get("sessionID") == sid for p in perms):
                status = "permission"
            elif any(f.get("sessionID") == sid for f in forms):
                status = "input"
            else:
                st = (active.get(sid) or {}).get("type") if isinstance(active, dict) else None
                if st in ("running", "working", "busy"):
                    status = "working"
        except Exception:
            pass

        return JsonResponse(
            {
                "ok": True,
                "agent": info.get("agent"),
                "model": info.get("model") or {},
                "directory": (info.get("location") or {}).get("directory", ""),
                "status": status,
                "lastMessageID": last.get("id") or "",
                "lastReply": last_text[:1200],
                "lastReplyTime": last_time,
                "lastReplyState": last_state,
            }
        )
    except Exception as e:
        return _error("OpenCode", e)


# ---------- agents / models (scoped to the session's project) ----------


@require_GET
def api_agents(request):
    sid = (request.GET.get("sessionID") or "").strip()
    try:
        directory = _session_dir(sid) if sid else None
        data = _get("/api/agent", params=_location_params(directory))
        out = []
        for a in data.get("data", []):
            if a.get("hidden"):
                continue
            if a.get("mode") not in ("primary", "all"):
                continue
            out.append(
                {
                    "id": a.get("id"),
                    "name": a.get("name") or a.get("id"),
                    "description": a.get("description") or "",
                }
            )
        return JsonResponse({"ok": True, "agents": out, "directory": directory or ""})
    except Exception as e:
        return _error("OpenCode", e)


@require_GET
def api_models(request):
    sid = (request.GET.get("sessionID") or "").strip()
    try:
        directory = _session_dir(sid) if sid else None
        data = _get("/api/model", params=_location_params(directory))
        out = []
        for m in data.get("data", []):
            if m.get("type") not in (None, "chat"):
                continue
            if m.get("enabled") is False:
                continue
            out.append(
                {
                    "id": m.get("modelID") or m.get("id"),
                    "providerID": m.get("providerID"),
                    "name": m.get("name") or m.get("id"),
                    "free": all((c or {}).get("input", 0) == 0 for c in (m.get("cost") or [])),
                }
            )
        out.sort(key=lambda x: (not x["free"], x["providerID"] or "", x["name"]))
        return JsonResponse({"ok": True, "models": out, "directory": directory or ""})
    except Exception as e:
        return _error("OpenCode", e)


@csrf_exempt
@require_POST
def api_session_config(request):
    """Switch agent and/or model for a session."""
    try:
        body = json.loads(request.body.decode("utf-8") or "{}")
    except Exception:
        return JsonResponse({"ok": False, "error": "Invalid JSON body"}, status=400)
    sid = (body.get("sessionID") or "").strip()
    if not sid:
        return JsonResponse({"ok": False, "error": "Missing sessionID"}, status=400)
    applied = []
    try:
        agent = (body.get("agent") or "").strip()
        if agent:
            _post(f"/api/session/{sid}/agent", {"agent": agent})
            applied.append("agent=" + agent)
        model = body.get("model") or None
        if model and model.get("id") and model.get("providerID"):
            _post(f"/api/session/{sid}/model", {"model": model})
            applied.append("model=" + str(model.get("id")))
        _cache.pop("sessions", None)
        return JsonResponse({"ok": True, "applied": applied})
    except Exception as e:
        return _error("OpenCode", e)


# ---------- prompt + reply ----------


@csrf_exempt
@require_POST
def api_opencode(request):
    try:
        body = json.loads(request.body.decode("utf-8") or "{}")
    except Exception:
        return JsonResponse({"ok": False, "error": "Invalid JSON body"}, status=400)
    sid = (body.get("sessionID") or "").strip()
    text = body.get("text") or ""
    if not sid:
        return JsonResponse({"ok": False, "error": "Missing sessionID"}, status=400)
    if not text.strip():
        return JsonResponse({"ok": False, "error": "Empty text"}, status=400)
    try:
        _post(f"/api/session/{sid}/prompt", {"text": text})
        return JsonResponse({"ok": True})
    except Exception as e:
        return _error("OpenCode", e)


@require_GET
def api_reply(request):
    """Poll the newest assistant message for a session.

    `after` is the id of the last assistant message known before sending.
    Returns pending until a newer message has time.completed.
    """
    sid = (request.GET.get("sessionID") or "").strip()
    after = (request.GET.get("after") or "").strip()
    if not sid:
        return JsonResponse({"ok": False, "error": "Missing sessionID"}, status=400)
    try:
        data = _get(
            f"/api/session/{sid}/message",
            params={"order": "desc", "limit": "5", "type": "assistant"},
        )
        items = data.get("data") or []
        if not items:
            return JsonResponse({"ok": True, "state": "pending", "messageID": after})
        newest = items[0]
        mid = newest.get("id") or ""
        if after and mid == after:
            return JsonResponse({"ok": True, "state": "pending", "messageID": mid})
        if not (newest.get("time") or {}).get("completed"):
            return JsonResponse({"ok": True, "state": "pending", "messageID": mid})
        err = newest.get("error")
        parts = []
        for c in newest.get("content") or []:
            if c.get("type") == "text" and c.get("text"):
                parts.append(c["text"])
        text = "\n".join(parts).strip()
        if err:
            return JsonResponse(
                {
                    "ok": True,
                    "state": "error",
                    "messageID": mid,
                    "error": (err.get("message") or err.get("type") or "error"),
                    "text": text,
                }
            )
        return JsonResponse({"ok": True, "state": "done", "messageID": mid, "text": text})
    except Exception as e:
        return _error("OpenCode", e)
