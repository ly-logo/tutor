from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.auth import UserRegister, UserLogin, UserUpdate, UserResponse, TokenResponse
from app.schemas.assessment import ApiResponse
from app.services import auth_service
from app.api.deps import get_current_user
from app.models.user import User

router = APIRouter(prefix="/auth", tags=["用户认证"])


def _user_to_response(u: User) -> dict:
    return {
        "user_id": u.id,
        "username": u.username,
        "real_name": u.real_name,
        "email": u.email,
        "nickname": u.nickname,
        "avatar": u.avatar,
        "role": u.role,
        "status": u.status,
        "created_at": u.created_at.isoformat() if u.created_at else "",
        "updated_at": u.updated_at.isoformat() if u.updated_at else "",
    }


@router.post("/register", response_model=ApiResponse)
def register(body: UserRegister, db: Session = Depends(get_db)):
    try:
        user = auth_service.register_user(
            db, body.username, body.password, body.email, body.real_name, body.nickname
        )
        return ApiResponse(success=True, message="用户注册成功", data=_user_to_response(user))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/login", response_model=ApiResponse)
def login(body: UserLogin, db: Session = Depends(get_db)):
    try:
        user, token = auth_service.login_user(db, body.username, body.password)
        return ApiResponse(
            success=True,
            message="登录成功",
            data={
                "access_token": token,
                "token_type": "Bearer",
                "expires_in": 1800,
                "user": _user_to_response(user),
            },
        )
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e))


@router.post("/logout", response_model=ApiResponse)
def logout(current_user: User = Depends(get_current_user)):
    return ApiResponse(success=True, message="退出成功", data=None)


@router.get("/user", response_model=ApiResponse)
def get_user(current_user: User = Depends(get_current_user)):
    return ApiResponse(success=True, message="获取成功", data=_user_to_response(current_user))


@router.put("/user", response_model=ApiResponse)
def update_user(body: UserUpdate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        user = auth_service.update_user(
            db, current_user.id, body.nickname, body.email, body.avatar
        )
        return ApiResponse(success=True, message="用户信息更新成功", data=_user_to_response(user))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
