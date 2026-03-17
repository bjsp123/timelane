import json
import os
import re
from pathlib import Path

from dotenv import load_dotenv
load_dotenv(Path(__file__).parent.parent / ".env")

from flask import Flask, jsonify, request, session, redirect, send_from_directory, abort
from google_auth_oauthlib.flow import Flow

BASE_DIR = Path(__file__).parent.parent
STANDARD_DIR = BASE_DIR / "standard_timelines"
DATA_DIR = BASE_DIR / "data"
CLIENT_DIR = BASE_DIR / "client"
DIST_DIR = CLIENT_DIR / "dist"

app = Flask(__name__, static_folder=None)
app.secret_key = os.environ.get("SECRET_KEY", "dev-secret-change-in-production")

GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "")
REDIRECT_URI = os.environ.get("REDIRECT_URI", "http://localhost:5000/auth/callback")

# Allow HTTP for local dev
os.environ.setdefault("OAUTHLIB_INSECURE_TRANSPORT", "1")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "timeline"


def current_user():
    return session.get("user")


def require_auth():
    if not current_user():
        abort(401, "Login required")


def timeline_path(tid: str) -> Path:
    if tid.startswith("builtin:"):
        return STANDARD_DIR / f"{tid[8:]}.json"
    if tid.startswith("user:"):
        rest = tid[5:]
        parts = rest.split("/", 1)
        if len(parts) != 2:
            abort(400, "Invalid timeline id")
        email, name = parts
        return DATA_DIR / email / f"{name}.json"
    abort(400, "Invalid timeline id")


def read_json(path: Path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json(path: Path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


# ---------------------------------------------------------------------------
# Static files
# ---------------------------------------------------------------------------

@app.route("/")
def index():
    return send_from_directory(CLIENT_DIR, "index.html")


@app.route("/style.css")
def stylesheet():
    return send_from_directory(CLIENT_DIR, "style.css")


@app.route("/dist/<path:filename>")
def dist(filename):
    return send_from_directory(DIST_DIR, filename)


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------

def make_flow():
    return Flow.from_client_config(
        {
            "web": {
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "auth_uri": "https://accounts.google.com/o/oauth2/auth",
                "token_uri": "https://oauth2.googleapis.com/token",
            }
        },
        scopes=["openid", "https://www.googleapis.com/auth/userinfo.email",
                "https://www.googleapis.com/auth/userinfo.profile"],
        redirect_uri=REDIRECT_URI,
    )


@app.route("/auth/login")
def auth_login():
    if not GOOGLE_CLIENT_ID:
        return jsonify({"error": "OAuth not configured"}), 501
    flow = make_flow()
    url, state = flow.authorization_url(prompt="consent")
    session["oauth_state"] = state
    session["code_verifier"] = flow.code_verifier
    return redirect(url)


@app.route("/auth/callback")
def auth_callback():
    flow = make_flow()
    flow.code_verifier = session.pop("code_verifier", None)
    flow.fetch_token(authorization_response=request.url,
                     state=session.pop("oauth_state", None))
    id_info = flow.credentials.id_token  # already decoded by google-auth
    if isinstance(id_info, str):
        import google.auth.transport.requests
        import google.oauth2.id_token
        req = google.auth.transport.requests.Request()
        id_info = google.oauth2.id_token.verify_oauth2_token(
            id_info, req, GOOGLE_CLIENT_ID)
    session["user"] = {"email": id_info["email"], "name": id_info.get("name", id_info["email"])}
    return redirect("/")


@app.route("/auth/logout")
def auth_logout():
    session.pop("user", None)
    return redirect("/")


@app.route("/auth/me")
def auth_me():
    return jsonify(current_user())


# ---------------------------------------------------------------------------
# Timeline API
# ---------------------------------------------------------------------------

@app.route("/api/timelines")
def list_timelines():
    result = []
    # Built-in
    for p in sorted(STANDARD_DIR.glob("*.json")):
        try:
            data = read_json(p)
            result.append({
                "id": f"builtin:{p.stem}",
                "name": data["timeline"]["name"],
                "owner": "builtin",
            })
        except Exception:
            pass
    # User timelines
    user = current_user()
    if user:
        user_dir = DATA_DIR / user["email"]
        if user_dir.exists():
            for p in sorted(user_dir.glob("*.json")):
                try:
                    data = read_json(p)
                    result.append({
                        "id": f"user:{user['email']}/{p.stem}",
                        "name": data["timeline"]["name"],
                        "owner": "user",
                    })
                except Exception:
                    pass
    return jsonify(result)


@app.route("/api/timelines/<path:tid>")
def get_timeline(tid):
    path = timeline_path(tid)
    if not path.exists():
        abort(404, "Timeline not found")
    return jsonify(read_json(path))


@app.route("/api/timelines", methods=["POST"])
def create_timeline():
    require_auth()
    data = request.get_json(force=True)
    name = data.get("timeline", {}).get("name", "untitled")
    user = current_user()
    s = slug(name)
    path = DATA_DIR / user["email"] / f"{s}.json"
    # Avoid overwriting
    counter = 1
    while path.exists():
        path = DATA_DIR / user["email"] / f"{s}-{counter}.json"
        counter += 1
    write_json(path, data)
    return jsonify({"id": f"user:{user['email']}/{path.stem}"}), 201


@app.route("/api/timelines/<path:tid>", methods=["PUT"])
def save_timeline(tid):
    require_auth()
    if not tid.startswith("user:"):
        abort(403, "Cannot overwrite built-in timelines")
    user = current_user()
    rest = tid[5:]
    owner_email = rest.split("/")[0]
    if owner_email != user["email"]:
        abort(403, "Not your timeline")
    path = timeline_path(tid)
    data = request.get_json(force=True)
    write_json(path, data)
    return jsonify({"id": tid})


@app.route("/api/timelines/<path:tid>", methods=["DELETE"])
def delete_timeline(tid):
    require_auth()
    if not tid.startswith("user:"):
        abort(403, "Cannot delete built-in timelines")
    user = current_user()
    rest = tid[5:]
    owner_email = rest.split("/")[0]
    if owner_email != user["email"]:
        abort(403, "Not your timeline")
    path = timeline_path(tid)
    if path.exists():
        path.unlink()
    return jsonify({"ok": True})


if __name__ == "__main__":
    app.run(debug=True, port=5000)
