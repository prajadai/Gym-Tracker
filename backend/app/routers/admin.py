from sqlalchemy import delete, func
from app.crud.analytics import get_exercise_progress
from app.crud.session import get_session_grouped_by_exercise
from app.schemas.analytics import ExerciseProgressResponse
from app.schemas.session import SessionRead, SessionReadGrouped
from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select
from app.database import get_session
from app.auth.dependencies import get_current_admin
from app.models.user import User
from app.models.session import WorkoutSession
from app.models.workout_set import WorkoutSet
from app.models.exercise import Exercise
from app.schemas.user import AdminUserRead

router = APIRouter()


def require_superadmin(admin: User = Depends(get_current_admin)) -> User:
    if not admin.is_superadmin:
        raise HTTPException(403, "Superadmin privileges required")
    return admin


@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    current_admin: User = Depends(require_superadmin),
    db: Session = Depends(get_session),
):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if user.is_superadmin:
        raise HTTPException(status_code=403, detail="Cannot delete a superadmin")


    # manually cascade: delete sets -> sessions -> user (no ON DELETE CASCADE set up)
    sessions = db.exec(select(WorkoutSession).where(WorkoutSession.user_id == user_id)).all()
    for s in sessions:
        sets = db.exec(select(WorkoutSet).where(WorkoutSet.session_id == s.id)).all()
        for st in sets:
            db.delete(st)
        db.delete(s)

    db.delete(user)
    db.commit()
    return {"detail": f"User {user_id} and all associated data deleted"}


@router.delete("/sessions/{session_id}")
def delete_session(
    session_id: int,
    current_admin: User = Depends(require_superadmin),
    db: Session = Depends(get_session),
):
    session_obj = db.get(WorkoutSession, session_id)
    if not session_obj:
        raise HTTPException(status_code=404, detail="Session not found")

    sets = db.exec(select(WorkoutSet).where(WorkoutSet.session_id == session_id)).all()
    for st in sets:
        db.delete(st)

    db.delete(session_obj)
    db.commit()
    return {"detail": f"Session {session_id} deleted"}


@router.get("/users", response_model=list[AdminUserRead])
def list_all_users(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_session),
):
    return db.exec(select(User).order_by(func.lower(User.username))).all()

@router.delete("/workout-sets/{set_id}")
def delete_workout_set(
    set_id: int,
    current_admin: User = Depends(require_superadmin),
    db: Session = Depends(get_session),
):
    workout_set = db.get(WorkoutSet, set_id)
    if not workout_set:
        raise HTTPException(status_code=404, detail="Workout set not found")

    db.delete(workout_set)
    db.commit()
    return {"detail": f"Workout set {set_id} deleted"}

@router.get("/overview")
def overview(current_admin: User = Depends(get_current_admin), db: Session = Depends(get_session)):
    return {
        "can_manage_records": current_admin.is_superadmin,
        "users": db.exec(select(func.count(User.id))).one(),
        "sessions": db.exec(select(func.count(WorkoutSession.id))).one(),
        "sets": db.exec(select(func.count(WorkoutSet.id))).one(),
        "exercises": db.exec(select(func.count(Exercise.id))).one(),
        "volume": db.exec(select(func.coalesce(func.sum(WorkoutSet.weight * WorkoutSet.reps), 0))).one(),
    }


@router.get("/users/{user_id}/sessions", response_model=list[SessionRead])
def user_sessions(user_id: int, current_admin: User = Depends(get_current_admin),
                  db: Session = Depends(get_session)):
    if db.get(User, user_id) is None:
        raise HTTPException(404, "User not found")
    return db.exec(select(WorkoutSession).where(WorkoutSession.user_id == user_id)
                   .order_by(WorkoutSession.date.desc(), WorkoutSession.id.desc())).all()


@router.get("/users/{user_id}/sessions/{session_id}", response_model=SessionReadGrouped)
def user_session(user_id: int, session_id: int, current_admin: User = Depends(get_current_admin),
                 db: Session = Depends(get_session)):
    session = get_session_grouped_by_exercise(db, session_id, user_id)
    if session is None:
        raise HTTPException(404, "Workout not found")
    return session


@router.get("/users/{user_id}/progress/{exercise_id}", response_model=ExerciseProgressResponse)
def user_progress(user_id: int, exercise_id: int, current_admin: User = Depends(get_current_admin),
                  db: Session = Depends(get_session)):
    if db.get(User, user_id) is None:
        raise HTTPException(404, "User not found")
    progress = get_exercise_progress(db, exercise_id, user_id)
    if progress is None:
        raise HTTPException(404, "Exercise not found")
    return progress



@router.delete("/sessions/{session_id}/exercises/{exercise_id}", status_code=204)
def delete_session_exercise(session_id: int, exercise_id: int,
                            admin: User = Depends(require_superadmin),
                            db: Session = Depends(get_session)):
    result = db.execute(delete(WorkoutSet).where(
        WorkoutSet.session_id == session_id, WorkoutSet.exercise_id == exercise_id
    ))
    if not result.rowcount:
        raise HTTPException(404, "Exercise not found in workout")
    db.commit()
