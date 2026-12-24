#!/usr/bin/env python3
"""
NonsPlayer Custom Sync Server (v2.0.0)
Zero third-party dependencies — Python 3 stdlib only (http.server + sqlite3).

Supports:
  - Nons Account v1/v2 compatible API (single-owner SYNC_TOKEN mode):
      GET  /health  (and /api/v1/health)
      POST /v1/auth/custom/login
      GET  /v1/auth/me
      POST /v1/auth/logout
      POST /v1/account/sync
  - Legacy v1.2.0 playlist sync API (kept for backward compatibility):
      GET/POST         /api/v1/playlists
      GET/DELETE       /api/v1/playlists/<id>
      POST             /api/v1/sync
"""

import argparse
import hashlib
import hmac
import http.server
import json
import os
import secrets
import sqlite3
import sys
import time
import uuid
from urllib.parse import parse_qs, urlparse

VERSION = "2.0.0"
API_VERSION = "2.0.0"
DEFAULT_HOST = "0.0.0.0"
DEFAULT_PORT = 17777
DEFAULT_DB = "nons_playlists.db"
MAX_BODY_BYTES = 32 * 1024 * 1024
MAX_LISTENING_DAYS = 5000
MAX_PLAYLIST_TRACKS = 10000
MAX_AVATAR_BYTES = 256 * 1024
DEFAULT_USER_NAME = "自定义服务器"
MIGRATION_NAMESPACE = uuid.UUID("a4b8f19c-2a4f-4d1e-9b7a-1d3e5f7c9a0b")

# Global runtime config
AUTH_TOKEN = os.environ.get("SYNC_TOKEN", "")
DISPLAY_NAME = os.environ.get("SYNC_DISPLAY_NAME", DEFAULT_USER_NAME)


def now_ms() -> int:
    return int(time.time() * 1000)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def get_track_key(track: dict) -> str:
    """Extract unique track identifier key (legacy API)."""
    key = track.get("key")
    if key:
        return str(key)
    src = track.get("source", {})
    if isinstance(src, dict):
        t_info = src.get("track", {})
        ref = t_info.get("reference", {})
        if ref:
            return f"{ref.get('source')}:{ref.get('kind')}:{ref.get('id')}"
    return json.dumps(track, sort_keys=True)


def merge_tracks(primary_tracks: list, secondary_tracks: list) -> list:
    """Order-preserving union merge by track key (legacy API)."""
    result = []
    seen = set()
    for t in primary_tracks + secondary_tracks:
        k = get_track_key(t)
        if k not in seen:
            seen.add(k)
            result.append(t)
    return result


def merge_covers(primary_covers: list, secondary_covers: list) -> list:
    """Deduplicate up to 4 cover URLs (legacy API)."""
    seen = set()
    result = []
    for c in primary_covers + secondary_covers:
        if c and c not in seen:
            seen.add(c)
            result.append(c)
    return result[:4]


def get_db(db_path: str):
    conn = sqlite3.connect(db_path, timeout=10)
    conn.row_factory = sqlite3.Row
    return conn


def deduplicate_existing_playlists(conn):
    """Merge duplicate legacy playlists sharing the same trimmed name."""
    rows = conn.execute(
        "SELECT id, name, playlist_type, covers_json, track_count, updated_at, tracks_json FROM playlists"
    ).fetchall()
    grouped = {}
    for r in rows:
        grouped.setdefault(r["name"].strip(), []).append(r)
    for plist in grouped.values():
        if len(plist) <= 1:
            continue
        plist.sort(key=lambda x: x["updated_at"], reverse=True)
        primary = plist[0]
        all_tracks = json.loads(primary["tracks_json"] or "[]")
        all_covers = json.loads(primary["covers_json"] or "[]")
        for other in plist[1:]:
            all_tracks = merge_tracks(all_tracks, json.loads(other["tracks_json"] or "[]"))
            all_covers = merge_covers(all_covers, json.loads(other["covers_json"] or "[]"))
            conn.execute("DELETE FROM playlists WHERE id = ?", (other["id"],))
        conn.execute(
            """
            UPDATE playlists SET covers_json = ?, track_count = ?, tracks_json = ?
            WHERE id = ?
            """,
            (
                json.dumps(all_covers, ensure_ascii=False),
                len(all_tracks),
                json.dumps(all_tracks, ensure_ascii=False),
                primary["id"],
            ),
        )
    conn.commit()


def migrate_legacy_playlists_to_account_sync(conn):
    """One-time idempotent migration from legacy playlists table to account_sync_playlists."""
    existing_count = conn.execute("SELECT COUNT(*) FROM account_sync_playlists").fetchone()[0]
    meta_row = conn.execute(
        "SELECT playlists_updated_at FROM account_sync_meta WHERE id = 1"
    ).fetchone()
    if existing_count > 0 or (meta_row and meta_row["playlists_updated_at"] > 0):
        return

    rows = conn.execute(
        "SELECT id, name, playlist_type, updated_at, tracks_json FROM playlists "
        "WHERE playlist_type = 'aggregate' ORDER BY updated_at ASC, id ASC"
    ).fetchall()
    if not rows:
        return

    max_updated_ms = 0
    for idx, r in enumerate(rows):
        sync_id = str(uuid.uuid5(MIGRATION_NAMESPACE, f"{r['id']}:{r['name'].strip()}"))
        try:
            tracks = json.loads(r["tracks_json"] or "[]")
        except Exception:
            tracks = []
        if not isinstance(tracks, list):
            tracks = []
        conn.execute(
            """
            INSERT OR IGNORE INTO account_sync_playlists
                (sync_id, name, tracks_json, link_json, position)
            VALUES (?, ?, ?, NULL, ?)
            """,
            (
                sync_id,
                r["name"].strip() or "未命名歌单",
                json.dumps(tracks, ensure_ascii=False),
                idx,
            ),
        )
        updated_val = int(r["updated_at"] or 0)
        # Convert seconds to milliseconds if stored as epoch seconds
        updated_ms = updated_val * 1000 if 0 < updated_val < 10_000_000_000 else updated_val
        if updated_ms > max_updated_ms:
            max_updated_ms = updated_ms

    if max_updated_ms <= 0:
        max_updated_ms = now_ms()
    conn.execute(
        "UPDATE account_sync_meta SET playlists_updated_at = ? WHERE id = 1",
        (max_updated_ms,),
    )
    conn.commit()
    sys.stderr.write(
        f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] Migrated {len(rows)} aggregate playlist(s) "
        f"into account_sync_playlists (playlists_updated_at={max_updated_ms})\n"
    )


def init_db(db_path: str):
    """Initialize SQLite schema with WAL mode and run migrations."""
    conn = sqlite3.connect(db_path, timeout=10)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("PRAGMA journal_mode=WAL;")
    cursor.execute("PRAGMA synchronous=NORMAL;")

    # Legacy v1.x table
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS playlists (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            playlist_type TEXT NOT NULL DEFAULT 'aggregate',
            covers_json TEXT NOT NULL DEFAULT '[]',
            track_count INTEGER NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL,
            tracks_json TEXT NOT NULL DEFAULT '[]'
        );
        """
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS idx_playlists_updated ON playlists(updated_at DESC);"
    )

    # v2.0.0 Nons Account compatible tables (single-owner mode)
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS custom_tokens (
            token_hash TEXT PRIMARY KEY,
            device_id TEXT,
            created_at INTEGER NOT NULL
        );
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS account_sync_meta (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            playlists_updated_at INTEGER NOT NULL DEFAULT 0,
            listening_updated_at INTEGER NOT NULL DEFAULT 0,
            display_name TEXT,
            avatar TEXT
        );
        """
    )
    cursor.execute("INSERT OR IGNORE INTO account_sync_meta(id) VALUES(1);")
    meta_cols = {row[1] for row in cursor.execute("PRAGMA table_info(account_sync_meta)").fetchall()}
    if "display_name" not in meta_cols:
        cursor.execute("ALTER TABLE account_sync_meta ADD COLUMN display_name TEXT")
    if "avatar" not in meta_cols:
        cursor.execute("ALTER TABLE account_sync_meta ADD COLUMN avatar TEXT")
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS account_sync_playlists (
            sync_id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            tracks_json TEXT NOT NULL DEFAULT '[]',
            link_json TEXT,
            position INTEGER NOT NULL DEFAULT 0
        );
        """
    )
    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS account_listening_device_days (
            device_id TEXT NOT NULL,
            day TEXT NOT NULL,
            plays INTEGER NOT NULL DEFAULT 0,
            seconds INTEGER NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (device_id, day)
        );
        """
    )
    conn.commit()
    deduplicate_existing_playlists(conn)
    migrate_legacy_playlists_to_account_sync(conn)
    conn.close()


def sanitize_avatar(raw):
    if raw is None:
        return None
    val = str(raw).strip()
    if not val:
        return None
    if len(val) > MAX_AVATAR_BYTES:
        raise ValueError("头像大小超过限制（最大 256KB）")
    if val.startswith("https://") or val.startswith("http://"):
        if len(val) > 2048:
            raise ValueError("头像 URL 过长")
        return val
    lower = val.lower()
    if any(
        lower.startswith(prefix)
        for prefix in (
            "data:image/png;base64,",
            "data:image/jpeg;base64,",
            "data:image/jpg;base64,",
            "data:image/webp;base64,",
            "data:image/gif;base64,",
        )
    ):
        return val
    raise ValueError("不支持的头像格式")


def user_payload(conn=None) -> dict:
    name = DISPLAY_NAME
    avatar = None
    if conn is not None:
        row = conn.execute(
            "SELECT display_name, avatar FROM account_sync_meta WHERE id = 1"
        ).fetchone()
        if row:
            if row["display_name"] and str(row["display_name"]).strip():
                name = str(row["display_name"]).strip()[:80]
            if row["avatar"] and str(row["avatar"]).strip():
                avatar = str(row["avatar"]).strip()
    return {
        "name": name,
        "displayName": name,
        "avatar": avatar,
        "provider": "custom",
        "providers": ["custom"],
    }


def clamp_int(val, low: int, high: int) -> int:
    try:
        n = int(val)
    except (TypeError, ValueError):
        return low
    return max(low, min(high, n))


def load_account_playlists(conn) -> list:
    rows = conn.execute(
        "SELECT sync_id, name, tracks_json, link_json FROM account_sync_playlists "
        "ORDER BY position ASC, sync_id ASC"
    ).fetchall()
    result = []
    for r in rows:
        try:
            tracks = json.loads(r["tracks_json"] or "[]")
        except Exception:
            tracks = []
        link = None
        if r["link_json"]:
            try:
                link = json.loads(r["link_json"])
            except Exception:
                link = None
        result.append(
            {
                "id": r["sync_id"],
                "name": r["name"],
                "tracks": tracks,
                "link": link,
            }
        )
    return result


def load_listening_days(conn) -> list:
    rows = conn.execute(
        """
        SELECT day, SUM(plays) AS plays, SUM(seconds) AS seconds
        FROM account_listening_device_days
        GROUP BY day
        ORDER BY day ASC
        """
    ).fetchall()
    values = [
        {
            "day": r["day"],
            "plays": clamp_int(r["plays"], 0, 100000),
            "seconds": clamp_int(r["seconds"], 0, 86400),
        }
        for r in rows
        if r["day"]
    ]
    if len(values) > MAX_LISTENING_DAYS:
        values = values[-MAX_LISTENING_DAYS:]
    return values


class SyncHandler(http.server.BaseHTTPRequestHandler):
    db_path = DEFAULT_DB

    def _send_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header(
            "Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS"
        )
        self.send_header(
            "Access-Control-Allow-Headers",
            "Content-Type, Authorization, X-Requested-With, X-Sync-Token",
        )
        self.send_header("Access-Control-Max-Age", "86400")

    def _send_json(self, code: int, data: dict):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._send_cors_headers()
        self.end_headers()
        self.wfile.write(body)

    def _send_error(self, code: int, message: str):
        self._send_json(code, {"error": message})

    def _extract_bearer(self) -> str:
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            return auth[7:].strip()
        header_tok = self.headers.get("X-Sync-Token", "").strip()
        if header_tok:
            return header_tok
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query)
        return qs.get("token", [""])[0].strip()

    def _check_legacy_auth(self) -> bool:
        if not AUTH_TOKEN:
            return True
        provided = self._extract_bearer()
        return bool(provided) and hmac.compare_digest(provided, AUTH_TOKEN)

    def _check_account_auth(self) -> bool:
        provided = self._extract_bearer()
        if not provided:
            return False
        if AUTH_TOKEN and hmac.compare_digest(provided, AUTH_TOKEN):
            return True
        th = hash_token(provided)
        with get_db(self.db_path) as conn:
            row = conn.execute(
                "SELECT 1 FROM custom_tokens WHERE token_hash = ?", (th,)
            ).fetchone()
        return row is not None

    def _read_json(self, allow_empty: bool = False):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("invalid Content-Length")
        if length < 0 or length > MAX_BODY_BYTES:
            raise ValueError("payload too large")
        if length == 0:
            if allow_empty:
                return {}
            raise ValueError("empty body")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors_headers()
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"

        if path in ("/health", "/api/v1/health"):
            with get_db(self.db_path) as conn:
                legacy_count = conn.execute("SELECT COUNT(*) FROM playlists").fetchone()[0]
                sync_count = conn.execute(
                    "SELECT COUNT(*) FROM account_sync_playlists"
                ).fetchone()[0]
            self._send_json(
                200,
                {
                    "status": "ok",
                    "service": "NonsPlayer Custom Sync Server",
                    "version": VERSION,
                    "apiVersion": API_VERSION,
                    "authModes": ["token"],
                    "authRequired": bool(AUTH_TOKEN),
                    "playlistsCount": legacy_count,
                    "syncPlaylistsCount": sync_count,
                    "timestamp": int(time.time()),
                },
            )
            return

        if path == "/v1/auth/me":
            if not self._check_account_auth():
                self._send_error(401, "登录已过期，请重新登录")
                return
            with get_db(self.db_path) as conn:
                user = user_payload(conn)
            self._send_json(200, {"user": user})
            return

        if not self._check_legacy_auth():
            self._send_error(401, "未授权：无效或缺失同步令牌")
            return

        if path == "/api/v1/playlists":
            with get_db(self.db_path) as conn:
                rows = conn.execute(
                    "SELECT id, name, playlist_type, covers_json, track_count, updated_at "
                    "FROM playlists ORDER BY updated_at DESC"
                ).fetchall()
            items = [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "playlistType": r["playlist_type"],
                    "covers": json.loads(r["covers_json"] or "[]"),
                    "trackCount": r["track_count"],
                    "updatedAt": r["updated_at"],
                }
                for r in rows
            ]
            self._send_json(200, {"playlists": items, "total": len(items)})
            return

        if path.startswith("/api/v1/playlists/"):
            playlist_id = path[len("/api/v1/playlists/") :]
            with get_db(self.db_path) as conn:
                row = conn.execute(
                    "SELECT id, name, playlist_type, covers_json, track_count, updated_at, tracks_json "
                    "FROM playlists WHERE id = ?",
                    (playlist_id,),
                ).fetchone()
            if not row:
                self._send_error(404, "歌单未找到")
                return
            self._send_json(
                200,
                {
                    "id": row["id"],
                    "name": row["name"],
                    "playlistType": row["playlist_type"],
                    "covers": json.loads(row["covers_json"] or "[]"),
                    "trackCount": row["track_count"],
                    "updatedAt": row["updated_at"],
                    "tracks": json.loads(row["tracks_json"] or "[]"),
                },
            )
            return

        self._send_error(404, "接口不存在")

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"

        # v2.0.0 custom server login (single-owner SYNC_TOKEN mode)
        if path == "/v1/auth/custom/login":
            try:
                payload = self._read_json(allow_empty=True)
            except Exception as exc:
                self._send_error(400, f"请求体无效：{exc}")
                return
            provided = str(payload.get("token", "") or "").strip()
            device_id = str(payload.get("deviceId", "") or "").strip()[:128]
            if AUTH_TOKEN and not (provided and hmac.compare_digest(provided, AUTH_TOKEN)):
                self._send_error(401, "invalid_token")
                return
            session_token = "cst_" + secrets.token_urlsafe(32)
            with get_db(self.db_path) as conn:
                conn.execute(
                    "INSERT INTO custom_tokens(token_hash, device_id, created_at) VALUES(?, ?, ?)",
                    (hash_token(session_token), device_id, now_ms()),
                )
                conn.commit()
                user = user_payload(conn)
            self._send_json(
                200,
                {
                    "token": session_token,
                    "user": user,
                },
            )
            return

        if path == "/v1/auth/profile":
            if not self._check_account_auth():
                self._send_error(401, "登录已过期，请重新登录")
                return
            try:
                payload = self._read_json()
                display_name = str(payload.get("displayName", "") or "").strip()[:80]
                if not display_name:
                    raise ValueError("昵称不能为空")
                avatar = sanitize_avatar(payload.get("avatar", None))
            except ValueError as exc:
                self._send_error(400, str(exc))
                return
            except Exception as exc:
                self._send_error(400, f"资料更新请求无效：{exc}")
                return
            with get_db(self.db_path) as conn:
                conn.execute(
                    "UPDATE account_sync_meta SET display_name = ?, avatar = ? WHERE id = 1",
                    (display_name, avatar),
                )
                conn.commit()
                user = user_payload(conn)
            self._send_json(200, {"user": user})
            return

        if path == "/v1/auth/logout":
            provided = self._extract_bearer()
            if provided:
                with get_db(self.db_path) as conn:
                    conn.execute(
                        "DELETE FROM custom_tokens WHERE token_hash = ?",
                        (hash_token(provided),),
                    )
                    conn.commit()
            self._send_json(200, {"success": True})
            return

        if path == "/v1/account/sync":
            if not self._check_account_auth():
                self._send_error(401, "登录已过期，请重新登录")
                return
            try:
                payload = self._read_json()
            except Exception as exc:
                self._send_error(400, f"同步请求无效：{exc}")
                return

            device_id = str(payload.get("deviceId", "") or "default").strip()[:128]
            client_playlists_at = clamp_int(payload.get("playlistsUpdatedAt", 0), 0, 9_999_999_999_999)
            client_playlists = payload.get("playlists", None)
            days = payload.get("days", [])
            if not isinstance(days, list):
                days = []

            ts_now = now_ms()
            with get_db(self.db_path) as conn:
                meta = conn.execute(
                    "SELECT playlists_updated_at, listening_updated_at "
                    "FROM account_sync_meta WHERE id = 1"
                ).fetchone()
                server_playlists_at = int(meta["playlists_updated_at"]) if meta else 0
                server_listening_at = int(meta["listening_updated_at"]) if meta else 0

                # 1. Decide playlist sync direction
                if isinstance(client_playlists, list) and client_playlists_at >= server_playlists_at:
                    if len(client_playlists) > 500:
                        self._send_error(400, "聚合歌单数量超过上限")
                        return
                    conn.execute("DELETE FROM account_sync_playlists")
                    for idx, pl in enumerate(client_playlists):
                        if not isinstance(pl, dict):
                            continue
                        sync_id = str(pl.get("id", "")).strip()
                        name = str(pl.get("name", "")).strip()
                        tracks = pl.get("tracks", [])
                        if not sync_id or not name or not isinstance(tracks, list):
                            continue
                        if len(tracks) > MAX_PLAYLIST_TRACKS:
                            self._send_error(400, "单个歌单曲目超过 10000 首上限")
                            return
                        link = pl.get("link", None)
                        link_json = (
                            json.dumps(link, ensure_ascii=False) if link is not None else None
                        )
                        conn.execute(
                            """
                            INSERT INTO account_sync_playlists
                                (sync_id, name, tracks_json, link_json, position)
                            VALUES (?, ?, ?, ?, ?)
                            """,
                            (
                                sync_id,
                                name,
                                json.dumps(tracks, ensure_ascii=False),
                                link_json,
                                idx,
                            ),
                        )
                    server_playlists_at = max(client_playlists_at, ts_now)
                    conn.execute(
                        "UPDATE account_sync_meta SET playlists_updated_at = ? WHERE id = 1",
                        (server_playlists_at,),
                    )
                    direction = "uploaded"
                    resp_playlists = None
                elif server_playlists_at > client_playlists_at:
                    direction = "downloaded"
                    resp_playlists = load_account_playlists(conn)
                else:
                    direction = "unchanged"
                    resp_playlists = None

                # 2. Upsert per-device listening days & aggregate
                listening_changed = False
                for item in days[:MAX_LISTENING_DAYS]:
                    if not isinstance(item, dict):
                        continue
                    day = str(item.get("day", "")).strip()
                    if len(day) != 10:
                        continue
                    plays = clamp_int(item.get("plays", 0), 0, 100000)
                    seconds = clamp_int(item.get("seconds", 0), 0, 86400)
                    conn.execute(
                        """
                        INSERT INTO account_listening_device_days
                            (device_id, day, plays, seconds, updated_at)
                        VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT(device_id, day) DO UPDATE SET
                            plays = excluded.plays,
                            seconds = excluded.seconds,
                            updated_at = excluded.updated_at
                        """,
                        (device_id, day, plays, seconds, ts_now),
                    )
                    listening_changed = True
                if listening_changed:
                    server_listening_at = max(server_listening_at, ts_now)
                    conn.execute(
                        "UPDATE account_sync_meta SET listening_updated_at = ? WHERE id = 1",
                        (server_listening_at,),
                    )
                conn.commit()
                merged_days = load_listening_days(conn)

            self._send_json(
                200,
                {
                    "direction": direction,
                    "playlistsUpdatedAt": server_playlists_at,
                    "listeningUpdatedAt": server_listening_at,
                    "playlists": resp_playlists,
                    "listeningDays": merged_days,
                },
            )
            return

        # Legacy v1.x endpoints
        if not self._check_legacy_auth():
            self._send_error(401, "未授权：无效或缺失同步令牌")
            return

        try:
            payload = self._read_json()
        except Exception as exc:
            self._send_error(400, f"请求体解析失败：{exc}")
            return

        if path == "/api/v1/playlists":
            pid = str(payload.get("id", "")).strip()
            name = str(payload.get("name", "")).strip()
            if not name:
                self._send_error(400, "歌单名称不能为空")
                return
            if not pid:
                pid = str(uuid.uuid4())
            ptype = str(payload.get("playlistType", "aggregate"))
            covers = payload.get("covers", [])
            tracks = payload.get("tracks", [])
            now = int(time.time())
            with get_db(self.db_path) as conn:
                conn.execute(
                    """
                    INSERT INTO playlists(id, name, playlist_type, covers_json, track_count, updated_at, tracks_json)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        name = excluded.name,
                        playlist_type = excluded.playlist_type,
                        covers_json = excluded.covers_json,
                        track_count = excluded.track_count,
                        updated_at = excluded.updated_at,
                        tracks_json = excluded.tracks_json
                    """,
                    (
                        pid,
                        name,
                        ptype,
                        json.dumps(covers, ensure_ascii=False),
                        len(tracks),
                        now,
                        json.dumps(tracks, ensure_ascii=False),
                    ),
                )
                conn.commit()
            self._send_json(200, {"success": True, "id": pid, "updatedAt": now})
            return

        if path == "/api/v1/sync":
            client_playlists = payload.get("playlists", [])
            updated_ids = []
            now = int(time.time())
            with get_db(self.db_path) as conn:
                existing_rows = conn.execute(
                    "SELECT id, name, playlist_type, covers_json, updated_at, tracks_json FROM playlists"
                ).fetchall()
                by_name = {r["name"].strip(): r for r in existing_rows}

                for cp in client_playlists:
                    name = str(cp.get("name", "")).strip()
                    if not name:
                        continue
                    ptype = str(cp.get("playlistType", "aggregate"))
                    c_covers = cp.get("covers", [])
                    c_tracks = cp.get("tracks", [])
                    c_updated = int(cp.get("updatedAt", now) or now)
                    existing = by_name.get(name)
                    if existing is None:
                        sid = str(cp.get("id", "")).strip() or str(uuid.uuid4())
                        conn.execute(
                            """
                            INSERT OR REPLACE INTO playlists
                                (id, name, playlist_type, covers_json, track_count, updated_at, tracks_json)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                sid,
                                name,
                                ptype,
                                json.dumps(c_covers, ensure_ascii=False),
                                len(c_tracks),
                                c_updated,
                                json.dumps(c_tracks, ensure_ascii=False),
                            ),
                        )
                        updated_ids.append(sid)
                    else:
                        s_tracks = json.loads(existing["tracks_json"] or "[]")
                        s_covers = json.loads(existing["covers_json"] or "[]")
                        if c_updated >= existing["updated_at"]:
                            merged_tracks = merge_tracks(c_tracks, s_tracks)
                            merged_covers = merge_covers(c_covers, s_covers)
                            final_updated = c_updated
                        else:
                            merged_tracks = merge_tracks(s_tracks, c_tracks)
                            merged_covers = merge_covers(s_covers, c_covers)
                            final_updated = existing["updated_at"]
                        conn.execute(
                            """
                            UPDATE playlists SET
                                name = ?, playlist_type = ?, covers_json = ?,
                                track_count = ?, updated_at = ?, tracks_json = ?
                            WHERE id = ?
                            """,
                            (
                                name,
                                ptype,
                                json.dumps(merged_covers, ensure_ascii=False),
                                len(merged_tracks),
                                final_updated,
                                json.dumps(merged_tracks, ensure_ascii=False),
                                existing["id"],
                            ),
                        )
                        updated_ids.append(existing["id"])
                conn.commit()
                all_rows = conn.execute(
                    "SELECT id, name, playlist_type, covers_json, track_count, updated_at, tracks_json "
                    "FROM playlists ORDER BY updated_at DESC"
                ).fetchall()
            server_playlists = [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "playlistType": r["playlist_type"],
                    "covers": json.loads(r["covers_json"] or "[]"),
                    "trackCount": r["track_count"],
                    "updatedAt": r["updated_at"],
                    "tracks": json.loads(r["tracks_json"] or "[]"),
                }
                for r in all_rows
            ]
            self._send_json(
                200,
                {
                    "success": True,
                    "updatedIds": updated_ids,
                    "playlists": server_playlists,
                    "timestamp": now,
                },
            )
            return

        self._send_error(404, "接口不存在")

    def do_DELETE(self):
        if not self._check_legacy_auth():
            self._send_error(401, "未授权：无效或缺失同步令牌")
            return
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        if path.startswith("/api/v1/playlists/"):
            playlist_id = path[len("/api/v1/playlists/") :]
            with get_db(self.db_path) as conn:
                conn.execute("DELETE FROM playlists WHERE id = ?", (playlist_id,))
                conn.commit()
            self._send_json(200, {"success": True, "deletedId": playlist_id})
            return
        self._send_error(404, "接口不存在")

    def address_string(self):
        return self.client_address[0]

    def log_message(self, format, *args):
        try:
            msg = format % args
        except Exception:
            msg = " ".join(str(a) for a in args)
        sys.stderr.write(
            f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {self.address_string()} - {msg}\n"
        )


def main():
    global AUTH_TOKEN, DISPLAY_NAME
    parser = argparse.ArgumentParser(description="NonsPlayer 自定义歌单同步服务")
    parser.add_argument("--host", default=os.environ.get("SYNC_HOST", DEFAULT_HOST))
    parser.add_argument(
        "--port", type=int, default=int(os.environ.get("SYNC_PORT", DEFAULT_PORT))
    )
    parser.add_argument("--db", default=os.environ.get("SYNC_DB", DEFAULT_DB))
    parser.add_argument("--token", default=os.environ.get("SYNC_TOKEN", ""))
    parser.add_argument(
        "--display-name", default=os.environ.get("SYNC_DISPLAY_NAME", DEFAULT_USER_NAME)
    )
    args = parser.parse_args()

    AUTH_TOKEN = args.token
    DISPLAY_NAME = args.display_name
    SyncHandler.db_path = args.db

    init_db(args.db)

    httpd = http.server.ThreadingHTTPServer((args.host, args.port), SyncHandler)
    print("=" * 60)
    print(f"  NonsPlayer 自定义同步服务已启动 (v{VERSION})")
    print(f"  监听地址: http://{args.host}:{args.port}")
    print(f"  数据存储: {os.path.abspath(args.db)}")
    print(f"  安全认证: {'已启用 Token 认证' if AUTH_TOKEN else '开放访问 (无密码)'}")
    print(f"  健康检查: http://{args.host}:{args.port}/health")
    print("=" * 60)

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        httpd.server_close()


if __name__ == "__main__":
    main()
