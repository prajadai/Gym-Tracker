from fastapi import APIRouter, Depends, HTTPException
from datetime import date
from sqlalchemy import func
from sqlmodel import Session, select
from app.models.exercise import Exercise
from app.models.session import WorkoutSession
from app.models.workout_set import WorkoutSet
from app.database import get_session
from app.schemas.session import SessionCreate, SessionRead, SessionReadGrouped
from app.crud import session as session_crud
from app.auth.dependencies import get_current_user
from app.models.user import User


router = APIRouter()


@router.post("/", response_model=SessionRead)
def create_workout_session(
    session_in: SessionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_session),
):
    return session_crud.create_session(db, session_in, current_user.id)


@router.get("/", response_model=list[SessionRead])
def list_workout_sessions(
    current_user: User = Depends(get_current_user),
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_session),
):
    return session_crud.get_sessions(db, current_user.id, skip, limit)


@router.get("/reminders")
def training_reminders(today: date, current_user: User = Depends(get_current_user),
                       db: Session = Depends(get_session)):
    latest = func.max(WorkoutSession.date)
    rows = db.exec(
        select(Exercise.muscle_group, latest)
        .select_from(WorkoutSet)
        .join(Exercise, Exercise.id == WorkoutSet.exercise_id)
        .join(WorkoutSession, WorkoutSession.id == WorkoutSet.session_id)
        .where(WorkoutSession.user_id == current_user.id, WorkoutSession.date <= today,
               Exercise.muscle_group.is_not(None), Exercise.muscle_group != "")
        .group_by(Exercise.muscle_group)
        .order_by(latest, Exercise.muscle_group)
    ).all()
    return [{"muscle_group": group, "days_since": (today - last).days}
            for group, last in rows if (today - last).days >= 7]


@router.delete("/day/{workout_date}", status_code=204)
def delete_workout_day(workout_date: date, current_user: User = Depends(get_current_user),
                       db: Session = Depends(get_session)):
    workouts = db.exec(select(WorkoutSession).where(
        WorkoutSession.user_id == current_user.id, WorkoutSession.date == workout_date
    ).with_for_update()).all()
    for workout in workouts:
        for workout_set in workout.sets:
            db.delete(workout_set)
        db.delete(workout)
    db.commit()


@router.get("/{session_id}", response_model=SessionReadGrouped)
def read_workout_session(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_session),
):
    result = session_crud.get_session_grouped_by_exercise(db, session_id, current_user.id)
    if not result:
        raise HTTPException(status_code=404, detail="Session not found")
    return result

@router.delete("/{session_id}", status_code=204)
def delete_own_session(session_id: int, current_user: User = Depends(get_current_user),
                       db: Session = Depends(get_session)):
    workout = session_crud.get_session_for_user(db, session_id, current_user.id)
    if workout is None:
        raise HTTPException(404, "Session not found")
    for workout_set in workout.sets:
        db.delete(workout_set)
    db.delete(workout)
    db.commit()
