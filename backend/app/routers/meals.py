from datetime import date, timedelta
from sqlalchemy.exc import IntegrityError
from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile
from sqlmodel import Session, select

from app.auth.dependencies import get_current_user
from app.database import get_session
from app.config import settings
from app.services.meal_quota import estimate_usage, reserve_estimate
from app.models.meal import (
    FoodInput, GoalInput, Meal, MealInput, MealTemplate, Measurement,
    MeasurementInput, NutritionGoal,
)
from app.models.user import User
from app.services.meal_estimator import MealEstimate, estimate_meal

router = APIRouter()


def own_meal(meal_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_session)):
    meal = db.get(Meal, meal_id)
    if meal is None or meal.user_id != user.id:
        raise HTTPException(404, "Meal not found")
    return meal


@router.get("/measurements")
def measurement_history(day: date, user: User = Depends(get_current_user), db: Session = Depends(get_session)):
    return db.exec(select(Measurement).where(
        Measurement.user_id == user.id, Measurement.day <= day,
        Measurement.day >= day - timedelta(days=89)).order_by(Measurement.day)).all()


@router.get("/")
def diary(day: date, user: User = Depends(get_current_user), db: Session = Depends(get_session)):
    monday = day - timedelta(days=day.weekday())
    week = db.exec(select(Meal).where(
        Meal.user_id == user.id, Meal.day >= monday, Meal.day <= monday + timedelta(days=6)
    ).order_by(Meal.day, Meal.id)).all()
    meals = [item for item in week if item.day == day]
    templates = db.exec(select(MealTemplate).where(
        MealTemplate.user_id == user.id).order_by(MealTemplate.id.desc())).all()
    recent = db.exec(select(Meal).where(Meal.user_id == user.id)
                     .order_by(Meal.id.desc()).limit(40)).all()
    measurements = measurement_history(day, user, db)
    return {
        "meals": meals, "total_calories": sum(meal.calories for meal in meals),
        "week": week, "templates": templates, "recent": recent,
        "goals": db.get(NutritionGoal, user.id), "measurements": measurements,
    }


@router.post("/templates", response_model=MealTemplate)
def save_template(data: FoodInput, user: User = Depends(get_current_user), db: Session = Depends(get_session)):
    template = MealTemplate.model_validate(data, update={"user_id": user.id})
    db.add(template)
    db.commit()
    db.refresh(template)
    return template


@router.delete("/templates/{template_id}", status_code=204)
def remove_template(template_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_session)):
    template = db.get(MealTemplate, template_id)
    if template is None or template.user_id != user.id:
        raise HTTPException(404, "Template not found")
    db.delete(template)
    db.commit()


@router.put("/goals", status_code=204)
def set_goals(data: GoalInput, user: User = Depends(get_current_user), db: Session = Depends(get_session)):
    db.merge(NutritionGoal(user_id=user.id, **data.model_dump()))
    db.commit()


@router.put("/measurements/{day}", status_code=204)
def measure(day: date, data: MeasurementInput, user: User = Depends(get_current_user),
            db: Session = Depends(get_session)):
    if data.weight_kg is None and data.waist_cm is None:
        existing = db.get(Measurement, (user.id, day))
        if existing:
            db.delete(existing)
    else:
        db.merge(Measurement(day=day, user_id=user.id, **data.model_dump()))
    db.commit()


@router.post("/", response_model=Meal)
def create(data: MealInput, user: User = Depends(get_current_user), db: Session = Depends(get_session)):
    meal = Meal.model_validate(data, update={"user_id": user.id})
    db.add(meal)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if data.client_id:
            existing = db.exec(select(Meal).where(Meal.user_id == user.id, Meal.client_id == data.client_id)).first()
            if existing:
                return existing
        raise
    db.refresh(meal)
    return meal


def read_photo(photo: UploadFile):
    limit = 8 * 1024 * 1024
    image = photo.file.read(limit + 1)
    if len(image) > limit:
        raise HTTPException(413, "Photo exceeds 8 MB.")
    if image.startswith(b"\xff\xd8\xff"):
        mime = "image/jpeg"
    elif image.startswith(b"\x89PNG\r\n\x1a\n"):
        mime = "image/png"
    elif image.startswith(b"RIFF") and image[8:12] == b"WEBP":
        mime = "image/webp"
    else:
        raise HTTPException(415, "Choose a JPEG, PNG or WebP meal photo.")
    return image, mime


@router.get("/estimate-usage")
def usage(user: User = Depends(get_current_user), db: Session = Depends(get_session)):
    return estimate_usage(db, user.id)


@router.post("/estimate", response_model=MealEstimate)
def estimate(photo: UploadFile | None = None, notes: str = Form("", max_length=901),
             user: User = Depends(get_current_user), db: Session = Depends(get_session)):
    if photo is None and not notes.strip():
        raise HTTPException(422, "Describe a meal or choose a photo.")
    image, mime = read_photo(photo) if photo else (None, None)
    if not settings.gemini_api_key:
        raise HTTPException(503, "Meal estimates need a Gemini API key on the server. You can enter a meal manually.")
    reserve_estimate(db, user.id)
    return estimate_meal(image, mime, notes.strip())


@router.put("/{meal_id}", response_model=Meal)
def update(data: MealInput, meal: Meal = Depends(own_meal), db: Session = Depends(get_session)):
    meal.sqlmodel_update(data.model_dump(exclude_unset=True, exclude={"client_id"}))
    db.commit()
    db.refresh(meal)
    return meal


@router.delete("/{meal_id}", status_code=204)
def delete(meal: Meal = Depends(own_meal), db: Session = Depends(get_session)):
    db.delete(meal)
    db.commit()
