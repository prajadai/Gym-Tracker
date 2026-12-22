from fastapi import APIRouter, Depends, HTTPException
from datetime import date
from sqlalchemy import case, func
from sqlmodel import Session, select
from app.models.exercise import Exercise
from app.models.session import WorkoutSession
from app.models.workout_set import WorkoutSet
from app.database import get_session
from app.schemas.session import SessionCreate, SessionRead, SessionReadGrouped, SessionRename
from app.crud import session as session_crud
from app.auth.dependencies import get_current_user
from app.models.user import User


router = APIRouter()


from uuid import UUID
from pydantic import Field
from sqlalchemy.exc import IntegrityError
from app.schemas.workout_set import WorkoutSetCreate
from app.routers.workout_sets import validate_measurement


class WorkoutDraft(SessionCreate):
    client_id: UUID
    sets: list[WorkoutSetCreate] = Field(min_length=1, max_length=500)


@router.post("/commit", response_model=SessionRead)
def commit_workout(draft: WorkoutDraft, current_user: User = Depends(get_current_user),
                   db: Session = Depends(get_session)):
    client_id = str(draft.client_id)
    lookup = select(WorkoutSession).where(WorkoutSession.user_id == current_user.id,
                                          WorkoutSession.client_id == client_id)
    existing = db.exec(lookup).first()
    if existing:
        return existing
    workout = WorkoutSession(user_id=current_user.id, client_id=client_id, date=draft.date,
                             name=draft.name, notes=draft.notes)
    ids = {row.exercise_id for row in draft.sets}
    exercises = {item.id: item for item in db.exec(select(Exercise).where(Exercise.id.in_(ids)))}
    for row in draft.sets:
        if row.exercise_id not in exercises:
            raise HTTPException(422, "Choose an exercise from the catalog")
        validate_measurement(exercises[row.exercise_id], row)
    try:
        db.add(workout)
        db.flush()
        db.add_all([WorkoutSet.model_validate(row, update={"session_id": workout.id}) for row in draft.sets])
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.exec(lookup).first()
        if existing:
            return existing
        raise HTTPException(409, "Workout could not be saved. Check the set numbers.")
    return workout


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


REMINDER_GROUPS = {
    "Chest": ("chest",),
    "Back": ("back", "lats", "middle back", "upper back", "lower back", "traps"),
    "Biceps": ("biceps",),
    "Triceps": ("triceps",),
    "Shoulder": ("shoulder", "shoulders", "rotator cuff"),
    "Legs": ("legs", "quadriceps", "quads", "hamstrings", "glutes", "calves",
             "hip abductors", "hip adductors", "hip flexors", "shins"),
}


@router.get("/reminders")
def training_reminders(today: date, current_user: User = Depends(get_current_user),
                       db: Session = Depends(get_session)):
    muscle = func.lower(func.trim(Exercise.muscle_group))
    category = case(*[(muscle.in_(groups), label) for label, groups in REMINDER_GROUPS.items()])
    latest = func.max(WorkoutSession.date)
    rows = db.exec(
        select(category, latest)
        .select_from(WorkoutSet)
        .join(Exercise, Exercise.id == WorkoutSet.exercise_id)
        .join(WorkoutSession, WorkoutSession.id == WorkoutSet.session_id)
        .where(WorkoutSession.user_id == current_user.id, WorkoutSession.date <= today,
               category.is_not(None))
        .group_by(category)
        .order_by(latest, category)
    ).all()
    return [{"muscle_group": group, "days_since": (today - last).days}
            for group, last in rows if (today - last).days >= 7]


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

@router.patch("/{session_id}", response_model=SessionRead)
def rename_workout(session_id: int, changes: SessionRename,
                   current_user: User = Depends(get_current_user), db: Session = Depends(get_session)):
    workout = session_crud.get_session_for_user(db, session_id, current_user.id)
    if workout is None:
        raise HTTPException(404, "Session not found")
    workout.name = changes.name
    db.commit()
    db.refresh(workout)
    return workout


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


@router.post("/{target_id}/merge/{source_id}", response_model=SessionRead)
def merge_workout_sessions(target_id: int, source_id: int,
                           current_user: User = Depends(get_current_user),
                           db: Session = Depends(get_session)):
    if target_id == source_id:
        raise HTTPException(400, "Choose two different workouts")

    workouts = db.exec(
        select(WorkoutSession)
        .where(WorkoutSession.id.in_([target_id, source_id]),
               WorkoutSession.user_id == current_user.id)
        .order_by(WorkoutSession.id)
        .with_for_update()
    ).all()
    by_id = {workout.id: workout for workout in workouts}
    if len(by_id) != 2:
        raise HTTPException(404, "Workout not found")
    target, source = by_id[target_id], by_id[source_id]
    if target.date != source.date:
        raise HTTPException(400, "Workouts must be on the same date")

    last_number = {}
    for workout_set in target.sets:
        exercise_id = workout_set.exercise_id
        last_number[exercise_id] = max(last_number.get(exercise_id, 0), workout_set.set_number)
    for workout_set in sorted(source.sets, key=lambda row: (row.exercise_id, row.set_number)):
        exercise_id = workout_set.exercise_id
        last_number[exercise_id] = last_number.get(exercise_id, 0) + 1
        workout_set.session = target
        workout_set.set_number = last_number[exercise_id]

    target.notes = "\n\n".join(note for note in (target.notes, source.notes) if note) or None
    db.flush()
    db.delete(source)
    db.commit()
    db.refresh(target)
    return target
