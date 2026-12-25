from uuid import UUID
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select
from sqlalchemy import and_, or_
from app.models.session import WorkoutSession
from app.services.set_logging import logging_mode
from app.database import get_session
from app.schemas.workout_set import WorkoutSetCreate, WorkoutSetRead
from app.crud import workout_set as workout_set_crud
from app.crud import session as session_crud
from app.auth.dependencies import get_current_user
from sqlalchemy.exc import IntegrityError
from app.models.exercise import Exercise
from app.models.workout_set import WorkoutSet
from app.models.user import User

router = APIRouter()


def validate_measurement(exercise: Exercise, set_in: WorkoutSetCreate):
    mode = logging_mode(exercise.name, exercise.equipment)
    if mode == "timed":
        if set_in.duration_seconds is None or set_in.reps is not None:
            raise HTTPException(422, "Enter the duration in seconds for this exercise")
    elif set_in.reps is None or set_in.duration_seconds is not None:
        raise HTTPException(422, "Enter reps for this exercise")
    if set_in.weight is None:
        if mode == "weighted":
            raise HTTPException(422, "Enter the weight for this exercise")
        set_in.weight = 0


@router.post("/{session_id}", response_model=WorkoutSetRead)
def create_workout_set(
    session_id: int,
    set_in: WorkoutSetCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_session),
):
    workout_session = session_crud.get_session_for_user(db, session_id, current_user.id)
    if not workout_session:
        raise HTTPException(status_code=404, detail="Session not found")
    exercise = db.get(Exercise, set_in.exercise_id)
    if not exercise:
        raise HTTPException(404, "Exercise not found")
    validate_measurement(exercise, set_in)
    try:
        return workout_set_crud.create_workout_set(db, set_in, session_id)
    except IntegrityError:
        db.rollback()
        if set_in.client_id:
            existing = db.exec(select(WorkoutSet).where(WorkoutSet.session_id == session_id, WorkoutSet.client_id == set_in.client_id)).first()
            if existing:
                return existing
        raise HTTPException(409, "Set number already used or workout data changed")


class BatchSet(WorkoutSetCreate):
    client_id: str = Field(min_length=36, max_length=36)


class ExerciseBatch(BaseModel):
    client_id: UUID
    sets: list[BatchSet] = Field(min_length=1, max_length=500)


@router.post("/{session_id}/batch", response_model=list[WorkoutSetRead])
def save_exercise(session_id: int, batch: ExerciseBatch, current_user: User = Depends(get_current_user),
                  db: Session = Depends(get_session)):
    if not session_crud.get_session_for_user(db, session_id, current_user.id):
        raise HTTPException(404, "Session not found")
    exercise_id = batch.sets[0].exercise_id
    if any(row.exercise_id != exercise_id for row in batch.sets):
        raise HTTPException(422, "Choose one exercise per table")
    exercise = db.get(Exercise, exercise_id)
    if not exercise:
        raise HTTPException(404, "Exercise not found")
    records = []
    for row in batch.sets:
        validate_measurement(exercise, row)
        records.append(WorkoutSet.model_validate(row, update={
            "session_id": session_id
        }))
    keys = [record.client_id for record in records]
    try:
        db.add_all(records)
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.exec(select(WorkoutSet).where(WorkoutSet.session_id == session_id,
                                                     WorkoutSet.client_id.in_(keys))).all()
        if len(existing) != len(keys):
            raise HTTPException(409, "Set numbers changed. Review this exercise before saving again.")
        return sorted(existing, key=lambda row: row.set_number)
    return records


@router.get("/{session_id}", response_model=list[WorkoutSetRead])
def list_workout_sets(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_session),
):
    workout_session = session_crud.get_session_for_user(db, session_id, current_user.id)
    if not workout_session:
        raise HTTPException(status_code=404, detail="Session not found")
    return workout_set_crud.get_sets_for_session(db, session_id)

@router.delete("/{session_id}/{set_id}", status_code=204)
def delete_own_set(session_id: int, set_id: int, current_user: User = Depends(get_current_user),
                   db: Session = Depends(get_session)):
    workout = session_crud.get_session_for_user(db, session_id, current_user.id)
    if workout is None:
        raise HTTPException(404, "Session not found")
    workout_set = db.get(WorkoutSet, set_id)
    if workout_set is None or workout_set.session_id != session_id:
        raise HTTPException(404, "Set not found")
    db.delete(workout_set)
    db.commit()


@router.get("/{session_id}/previous/{exercise_id}", response_model=list[WorkoutSetRead])
def previous_sets(session_id: int, exercise_id: int, current_user: User = Depends(get_current_user),
                  db: Session = Depends(get_session)):
    current = session_crud.get_session_for_user(db, session_id, current_user.id)
    if current is None:
        raise HTTPException(404, "Session not found")
    previous = db.exec(select(WorkoutSession.id).join(WorkoutSet)
        .where(WorkoutSession.user_id == current_user.id, WorkoutSet.exercise_id == exercise_id,
               or_(WorkoutSession.date < current.date,
                   and_(WorkoutSession.date == current.date, WorkoutSession.id < current.id)))
        .order_by(WorkoutSession.date.desc(), WorkoutSession.id.desc()).limit(1)).first()
    if previous is None:
        return []
    return db.exec(select(WorkoutSet).where(WorkoutSet.session_id == previous,
        WorkoutSet.exercise_id == exercise_id).order_by(WorkoutSet.set_number)).all()
