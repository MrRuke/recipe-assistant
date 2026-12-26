import os
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response

from .. import accounts
from ..schemas import LoginInput, PasswordInput

router = APIRouter(prefix="/api/auth", tags=["Login"])

User = Annotated[str, Depends(accounts.current_user)]


# Plain functions, so FastAPI runs the slow password check off the event loop.
@router.post("/login")
def log_in(form: LoginInput, response: Response):
    name = accounts.check_password(form.name, form.password)
    if name is None:
        raise HTTPException(status_code=401, detail="Wrong name or password")
    response.set_cookie(
        accounts.COOKIE,
        accounts.open_session(name),
        max_age=accounts.SESSION_SECONDS,
        httponly=True,
        samesite="strict",
        # Set when hosted; the app on one's own computer has no HTTPS.
        secure=os.environ.get("COOKIE_SECURE") == "1",
    )
    return {"name": name}


@router.get("/me")
async def who_am_i(user: User):
    return {"name": user}


@router.post("/logout")
async def log_out(user: User, response: Response, session: str = Cookie()):
    accounts.close_session(session)
    response.delete_cookie(accounts.COOKIE)
    return {"status": "success"}


@router.post("/password")
def change_password(user: User, form: PasswordInput, session: str = Cookie()):
    if accounts.check_password(user, form.current) is None:
        raise HTTPException(status_code=403, detail="The current password is wrong")
    accounts.set_password(user, form.new, keep_token=session)
    return {"status": "success"}
