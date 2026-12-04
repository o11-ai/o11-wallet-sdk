"""The o11 rules any Python seller needs: check the pass and request, then run each Buy, Update and End at most once."""

import base64
import hashlib
import hmac
import json
import os
import re
import sqlite3
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone

import jwt

SELLER_ID = os.environ.get("SELLER_ID", "example-plans")
SELLER_URL = os.environ.get("SELLER_URL", "http://localhost:3000/o11")
ISSUER = "https://go.o11.ai"
# Set O11_KEYS_URL only for testing. Leave it unset in production.
KEYS = jwt.PyJWKClient(os.environ.get("O11_KEYS_URL", f"{ISSUER}/.well-known/o11-buyer-keys.json"), lifespan=300, timeout=5)
DATABASE = os.environ.get("SELLER_DB", "seller.sqlite")

MAXIMUM_BYTES = 256 * 1024
RUN_SECONDS = 60
CLOCK_SECONDS = 30
USD = re.compile(r"(0|[1-9][0-9]{0,8})(\.[0-9]{1,6})?")
CLAIMS = ["iss", "aud", "sub", "iat", "exp", "jti", "act", "ver", "htm", "htu", "bsh"]


class Answer(Exception):
    """Any answer but a 200."""

    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


class Refusal(Answer):
    """A clear no from the seller's own rules. Nothing was started or changed."""

    def __init__(self, message):
        super().__init__(422, message)


@contextmanager
def transaction():
    """One database transaction. It takes the lock first, so every request sees what earlier ones saved."""
    db = sqlite3.connect(DATABASE, timeout=10, isolation_level=None)
    db.row_factory = sqlite3.Row
    try:
        db.execute("BEGIN IMMEDIATE")
        yield db
        db.execute("COMMIT")
    finally:
        # Anything not committed is undone.
        db.close()


def create_operations():
    with transaction() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS o11_operation (id TEXT PRIMARY KEY, action TEXT NOT NULL, buyer_id TEXT NOT NULL,
            body_hash TEXT NOT NULL, version INTEGER NOT NULL, running_until REAL NOT NULL, status INTEGER, answer TEXT)""")


# ---- The buyer pass ----


def check_pass(token, body):
    """Checks the signature, the address we saved (never the Host header) and the exact body."""
    if not token:
        raise Answer(401, "This needs a buyer pass from o11.")
    try:
        header = jwt.get_unverified_header(token)
        if header.get("alg") != "ES256" or header.get("typ") != "o11-buyer-pass+jwt" or not isinstance(header.get("kid"), str):
            raise jwt.InvalidTokenError("wrong kind of pass")
        # Only our saved key address is read. Any key or address inside the pass is ignored.
        key = KEYS.get_signing_key(header["kid"]).key
    except (jwt.PyJWKClientConnectionError, jwt.PyJWKSetError, json.JSONDecodeError) as error:
        raise Answer(503, "Buyer passes can't be checked right now.") from error
    except jwt.PyJWTError as error:
        raise Answer(401, "This buyer pass isn't valid.") from error
    try:
        claims = jwt.decode(
            token, key, algorithms=["ES256"], issuer=ISSUER, audience=f"urn:o11:seller:{SELLER_ID}", leeway=CLOCK_SECONDS,
            options={"require": CLAIMS, "strict_aud": True},
        )
    except (jwt.PyJWTError, TypeError, ValueError) as error:
        raise Answer(401, "This buyer pass isn't valid, or it has expired.") from error
    texts = all(isinstance(claims[name], str) and claims[name] for name in ("sub", "jti", "act", "htm", "htu", "bsh"))
    times = all(type(claims[name]) is int for name in ("iat", "exp", "ver"))
    if not texts or not times or claims["exp"] - claims["iat"] > 60 or time.time() - claims["iat"] > 60 + CLOCK_SECONDS:
        raise Answer(401, "This buyer pass isn't valid, or it has expired.")
    body_hash = base64.urlsafe_b64encode(hashlib.sha256(body).digest()).rstrip(b"=").decode()
    if claims["htm"] != "POST" or claims["htu"] != SELLER_URL or not hmac.compare_digest(claims["bsh"].encode(), body_hash.encode()):
        raise Answer(401, "This buyer pass is for a different request.")
    return claims, body_hash


# ---- The request ----


def need(condition):
    if not condition:
        raise Answer(400, "This request doesn't match the o11 seller contract.")


def is_uuid(value):
    try:
        return isinstance(value, str) and str(uuid.UUID(value)) == value.lower()
    except ValueError:
        return False


def read_time(value):
    need(isinstance(value, str))
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        parsed = None
    need(parsed is not None and parsed.tzinfo is not None)
    return parsed


def is_usd(value):
    return isinstance(value, str) and USD.fullmatch(value) is not None


def read_request(body):
    """Checks everything this seller uses. Fields it doesn't know are ignored. openapi.yaml has the full shapes."""
    try:
        request = json.loads(body.decode("utf-8"))
    except (ValueError, RecursionError) as error:
        raise Answer(400, "Send JSON.") from error
    need(isinstance(request, dict) and type(request.get("version")) is int and request["version"] == 1)
    need(request.get("test", True) is True)
    buyer, action = request.get("buyer"), request.get("action")
    need(isinstance(buyer, dict) and isinstance(buyer.get("id"), str) and 16 <= len(buyer["id"]) <= 64)
    need(buyer.get("account") in ("person", "workspace") and isinstance(buyer.get("address", ""), str))
    need(action in ("price", "buy", "check", "update", "end"))
    need(action == "price" or is_uuid(request.get("purchaseId")))
    need(action not in ("update", "end") or is_uuid(request.get("operationId")))
    if action in ("price", "buy"):
        need(isinstance(request.get("order"), dict))
    if action == "buy":
        need(isinstance(request.get("terms"), dict) and is_usd(request.get("limit")))
        read_time(request.get("startBy"))
    if action == "end":
        need(request.get("when") in ("now", "period_end"))
    change = request.get("change") if action == "update" else request
    need(isinstance(change, dict) and is_usd(change.get("limit", "0")) and isinstance(change.get("order", {}), dict))
    need(change.get("pause", True) is True and change.get("resume", True) is True)
    if "paidUntil" in change:
        read_time(change["paidUntil"])
    return request


def check_match(claims, request):
    """Every part of the pass must name what the body asks for, and nothing else."""
    action = request["action"]
    purchase = None if action == "price" else request["purchaseId"]
    operation = request["operationId"] if action in ("update", "end") else purchase if action == "buy" else None
    named = (claims["act"], claims["ver"], claims["sub"], claims.get("pid"), claims.get("oid"), claims.get("adr"))
    if named != (action, request["version"], request["buyer"]["id"], purchase, operation, request["buyer"].get("address")):
        raise Answer(401, "This buyer pass is for a different request.")


# ---- Running Buy, Update and End at most once ----


def too_late(request):
    return request["action"] == "buy" and read_time(request["startBy"]) <= datetime.now(timezone.utc)


LATE = "It's past the time this had to start by. Nothing was started."


def finish(db, number, version, status, answer):
    """Saves the answer, unless another request took this operation over. That undoes the work in this transaction too."""
    saved = db.execute("UPDATE o11_operation SET status = ?, answer = ? WHERE id = ? AND version = ? AND answer IS NULL",
                       (status, json.dumps(answer), number, version))
    if saved.rowcount != 1:
        raise Answer(409, "This is still running.")
    return status, answer


def reserve(request, number, body_hash):
    """Saves the number, buyer and body hash before anything starts. Returns the saved answer, or this run's version."""
    action, buyer_id = request["action"], request["buyer"]["id"]
    with transaction() as db:
        saved = db.execute("SELECT * FROM o11_operation WHERE id = ?", (number,)).fetchone()
        if saved:
            if (saved["action"], saved["buyer_id"], saved["body_hash"]) != (action, buyer_id, body_hash):
                raise Answer(422, "This number was already used for a different request.")
            if saved["answer"]:
                return (saved["status"], json.loads(saved["answer"])), None
            if saved["running_until"] > time.time():
                raise Answer(409, "This is still running.")
        # Here, the first run was interrupted. This seller saves its work and its answer in one transaction, so no answer
        # means nothing happened, and it may run again. If yours calls another service, ask that service what happened.
        # Save its answer if it happened. Until you are sure, answer 503 to this and to Check, and start nothing.
        if too_late(request):
            return (finish(db, number, saved["version"], 422, {"message": LATE}) if saved else (422, {"message": LATE})), None
        version = saved["version"] + 1 if saved else 1
        db.execute("""INSERT INTO o11_operation (id, action, buyer_id, body_hash, version, running_until) VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO UPDATE SET version = excluded.version, running_until = excluded.running_until""",
                   (number, action, buyer_id, body_hash, version, time.time() + RUN_SECONDS))
        return None, version


def run_once(request, body_hash, work):
    """Runs `work(db, request)` at most once. It returns the state to send, and its changes are saved with that answer."""
    number = request["purchaseId"] if request["action"] == "buy" else request["operationId"]
    saved, version = reserve(request, number, body_hash)
    if saved:
        return saved
    try:
        with transaction() as db:
            # Saving the number may have been slow, and nothing may start after the start-by time.
            if too_late(request):
                raise Refusal(LATE)
            return finish(db, number, version, 200, work(db, request))
    except Refusal as refusal:
        with transaction() as db:
            return finish(db, number, version, refusal.status, {"message": refusal.message})


def is_bought(request):
    """Whether this buyer bought it. Someone else's purchase looks exactly like one that doesn't exist."""
    with transaction() as db:
        saved = db.execute("SELECT * FROM o11_operation WHERE id = ? AND action = 'buy' AND buyer_id = ?",
                           (request["purchaseId"], request["buyer"]["id"])).fetchone()
    # It may be starting right now, so it can't be called not found.
    if saved and not saved["answer"] and saved["running_until"] > time.time():
        raise Answer(409, "This is still running.")
    return saved is not None and saved["status"] == 200
