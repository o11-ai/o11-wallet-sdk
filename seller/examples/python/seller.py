"""A complete o11 seller with two monthly plans, using only Python and PyJWT. Its o11 rules are in o11_rules.py.

Needs Python 3.11 or newer and: pip install "PyJWT[crypto]>=2.15.1"
Run it behind HTTPS with: SELLER_URL=https://api.example.com/o11 python3 seller.py
"""

import json
import os
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

from o11_rules import (
    MAXIMUM_BYTES, SELLER_URL, Answer, Refusal, check_match, check_pass, create_operations, is_bought, read_request, read_time,
    run_once, transaction,
)

PRICES = {"small": Decimal("5.00"), "large": Decimal("12.00")}


def create_plans():
    with transaction() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS plan (purchase_id TEXT PRIMARY KEY, buyer_id TEXT NOT NULL, test INTEGER NOT NULL,
            size TEXT NOT NULL, status TEXT NOT NULL, total TEXT NOT NULL, purchase_limit TEXT NOT NULL, paid_until TEXT NOT NULL,
            end_at_period_end INTEGER NOT NULL, report INTEGER NOT NULL)""")


def money(value):
    return format(value.quantize(Decimal("0.01")), "f")


def plan_size(order):
    if not isinstance(order.get("size"), str) or order["size"] not in PRICES:
        raise Refusal("Choose a small or large plan.")
    return order["size"]


def charge(total, limit):
    """The total can never go above the limit, so anything that would cost more is refused before it starts."""
    if total > Decimal(limit):
        raise Refusal("This costs more than the approved limit.")
    return money(total)


def save_plan(db, plan):
    db.execute("INSERT OR REPLACE INTO plan VALUES (:purchase_id, :buyer_id, :test, :size, :status, :total, :purchase_limit, "
               ":paid_until, :end_at_period_end, :report)", plan)
    return {"report": plan["report"], "status": plan["status"], "total": plan["total"], "currency": "USD", "limit": plan["purchase_limit"],
            "paidUntil": plan["paid_until"], "result": {"size": plan["size"]}}


def find_plan(db, request):
    """Always finds a plan by both its purchase number and its buyer. Use it everywhere a plan is used, so it stops on time."""
    row = db.execute("SELECT * FROM plan WHERE purchase_id = ? AND buyer_id = ?", (request["purchaseId"], request["buyer"]["id"])).fetchone()
    if row is None:
        raise LookupError("A bought plan is missing")
    plan = dict(row)
    # When its paid time runs out, it pauses until a renewal, or ends if it was set to. A change raises its report number.
    status = "ended" if plan["end_at_period_end"] else "paused"
    if plan["status"] not in ("ended", status) and read_time(plan["paid_until"]) <= datetime.now(timezone.utc):
        plan.update(status=status, report=plan["report"] + 1)
    return plan


def price(request):
    size = plan_size(request["order"])
    amount = money(PRICES[size])
    return {"title": f"{size.title()} plan", "charge": "period_start", "currency": "USD", "maximum": amount, "total": amount,
            "period": {"every": "month", "count": 1}, "renews": True,
            "expiresAt": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(timespec="seconds")}


def buy(db, request):
    size = plan_size(request["order"])
    if "paidUntil" not in request:
        raise Refusal("This plan needs a paid-until time.")
    # A real seller would skip anything that costs money when request["test"] is true.
    return save_plan(db, {"purchase_id": request["purchaseId"], "buyer_id": request["buyer"]["id"], "test": int("test" in request), "size": size,
                          "status": "active", "total": charge(PRICES[size], request["limit"]), "purchase_limit": request["limit"],
                          "paid_until": request["paidUntil"], "end_at_period_end": 0, "report": 1})


def check(request):
    with transaction() as db:
        return save_plan(db, find_plan(db, request))


def change_plan(db, request, change):
    plan = find_plan(db, request)
    if plan["status"] == "ended":
        raise Refusal("This plan has ended.")
    change(plan)
    plan["report"] += 1
    return save_plan(db, plan)


def update(db, request):
    asked = request["change"]

    def change(plan):
        # A new size is charged from the next renewal.
        if "order" in asked:
            plan["size"] = plan_size(asked["order"])
        plan["purchase_limit"] = asked.get("limit", plan["purchase_limit"])
        # A later paid-until time is a renewal. Its price is added now, so it counts before the next one.
        if "paidUntil" in asked:
            if read_time(asked["paidUntil"]) > read_time(plan["paid_until"]):
                plan["status"] = "active"
                plan["total"] = charge(Decimal(plan["total"]) + PRICES[plan["size"]], plan["purchase_limit"])
            plan["paid_until"] = asked["paidUntil"]
        if "pause" in asked or "resume" in asked:
            plan["status"] = "paused" if "pause" in asked else "active"

    return change_plan(db, request, change)


def end(db, request):
    return change_plan(db, request, lambda plan: plan.update({"status": "ended"} if request["when"] == "now" else {"end_at_period_end": 1}))


WORK = {"buy": buy, "update": update, "end": end}


# ---- The endpoint ----


def answer_request(token, body):
    claims, body_hash = check_pass(token, body)
    request = read_request(body)
    check_match(claims, request)
    action = request["action"]
    if action == "price":
        return 200, price(request)
    if action != "buy" and not is_bought(request):
        return (200, {"status": "not_found"}) if action == "check" else (404, {"message": "Purchase not found."})
    return (200, check(request)) if action == "check" else run_once(request, body_hash, WORK[action])


class Endpoint(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 30

    def do_POST(self):
        try:
            # Only the path chooses what runs. The pass is checked against the address we saved.
            if self.path.split("?")[0] != (urlsplit(SELLER_URL).path or "/"):
                raise Answer(404, "Not found.")
            length = self.headers.get("Content-Length", "")
            if "Transfer-Encoding" in self.headers or not length.isascii() or not length.isdigit():
                raise Answer(411, "Send the body's length.")
            if int(length) > MAXIMUM_BYTES:
                raise Answer(413, "Keep the request under 256 KB.")
            body = self.rfile.read(int(length))
            status, answer = answer_request(self.headers.get("O11-Buyer-Pass"), body)
        except Answer as error:
            # The body may not have been read, so this connection can't be used again.
            self.close_connection = True
            status, answer = error.status, {"message": error.message}
        except Exception as error:  # It may have worked. o11 asks again, and never sees the details.
            self.close_connection = True
            self.log_error("%s", repr(error))
            status, answer = 500, {"message": "Something went wrong."}
        self.reply(status, answer)

    def do_GET(self):
        self.close_connection = True
        self.reply(405, {"message": "Use POST."})

    do_PUT = do_PATCH = do_DELETE = do_HEAD = do_GET

    def reply(self, status, answer):
        data = json.dumps(answer).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        if status == 405:
            self.send_header("Allow", "POST")
        if status == 503:
            self.send_header("Retry-After", "30")
        if self.close_connection:
            self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)


if __name__ == "__main__":
    create_operations()
    create_plans()
    ThreadingHTTPServer(("127.0.0.1", int(os.environ.get("PORT", "3000"))), Endpoint).serve_forever()
