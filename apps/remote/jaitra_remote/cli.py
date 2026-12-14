"""Setup-time commands: `python -m jaitra_remote.cli init|set-pin|status`."""

from __future__ import annotations

import argparse
import getpass
import json
import sys

from .config import hash_pin, load_config, save_config, valid_pin


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="jaitra_remote.cli")
    sub = parser.add_subparsers(dest="cmd", required=True)
    init = sub.add_parser("init", help="first-time configuration")
    init.add_argument("--login", required=True, help="Tailscale login (email) allowed to connect")
    init.add_argument("--owner-user", required=True, help=r"Windows account, e.g. JAITRAPC\mguru")
    init.add_argument("--repo", required=True)
    init.add_argument("--pin", help="6-12 digit PIN (prompted if omitted)")
    pin = sub.add_parser("set-pin")
    pin.add_argument("--pin")
    sub.add_parser("status")
    args = parser.parse_args(argv)

    cfg = load_config()
    if args.cmd in ("init", "set-pin"):
        value = args.pin
        if value is None and cfg.pin_hash and args.cmd == "init":
            value = ""
        while value is None or (value and not valid_pin(value)):
            value = getpass.getpass("Choose a 6-12 digit PIN for remote access: ").strip()
            again = getpass.getpass("Type it again: ").strip()
            if value != again:
                print("PINs did not match.")
                value = None
            elif not valid_pin(value):
                print("Use 6 to 12 digits.")
                value = None
        if value:
            cfg.pin_hash = hash_pin(value)
    if args.cmd == "init":
        login = args.login.strip().lower()
        if login not in cfg.allowed_logins:
            cfg.allowed_logins.append(login)
        cfg.owner_user = args.owner_user
        cfg.repo_dir = args.repo
    if args.cmd in ("init", "set-pin"):
        save_config(cfg)
        print("Saved.")
    summary = {"allowed_logins": cfg.allowed_logins, "owner_user": cfg.owner_user,
               "repo_dir": cfg.repo_dir, "pin_set": bool(cfg.pin_hash), "port": cfg.listen_port}
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
