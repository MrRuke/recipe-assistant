"""Creates logins and resets passwords.

python scripts/manage_users.py add NAME | password NAME | remove NAME | list
"""

import argparse
import os
import sys
from getpass import getpass

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import accounts  # noqa: E402


def ask_password() -> str:
    password = getpass(
        f"New password, at least {accounts.SHORTEST_PASSWORD} characters (it stays invisible): "
    )
    if getpass("Once more: ") != password:
        raise accounts.AccountError("The two passwords differ. Nothing was changed.")
    return password


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Manage the logins of the family.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("list")
    for command in ("add", "password", "remove"):
        commands.add_parser(command).add_argument("name")
    options = parser.parse_args(arguments)
    try:
        if options.command == "list":
            print("\n".join(accounts.list_users()) or "No accounts yet")
        elif options.command == "add":
            accounts.add_user(options.name, ask_password())
            print(f"{options.name} can log in now.")
        elif options.command == "password":
            accounts.set_password(options.name, ask_password())
            print("Password changed. All devices of this account were logged out.")
        else:
            accounts.remove_user(options.name)
            print(f"{options.name} can no longer log in. Recipes and diaries are kept.")
    except accounts.AccountError as problem:
        sys.exit(str(problem))


if __name__ == "__main__":
    main()
