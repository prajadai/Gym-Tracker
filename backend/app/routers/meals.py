from datetime import date
from fastapi import APIRouter, Depends, HTTPException, UploadFile
from sqlmodel import Session, select

from app.auth.dependencies import get_current_user
from app.database import get_session
from app.models.meal import Meal, MealInput
from app.models.user import User
from app.services.meal_estimator import PhotoEstimate, estimate_meal

router = APIRouter()


def own_meal(meal_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_session)):
    meal = db.get(Meal, meal_id)
    if meal is None or meal.user_id != user.id:
        raise HTTPException(404, "Meal not found")
    return meal


@router.get("/")
def diary(day: date, user: User = Depends(get_current_user), db: Session = Depends(get_session)):
    meals = db.exec(select(Meal).where(Meal.user_id == user.id, Meal.day == day).order_by(Meal.id)).all()
    return {"meals": meals, "total_calories": sum(meal.calories for meal in meals)}


@router.post("/", response_model=Meal)
def create(data: MealInput, user: User = Depends(get_current_user), db: Session = Depends(get_session)):
    meal = Meal.model_validate(data, update={"user_id": user.id})
    db.add(meal)
    db.commit()
    db.refresh(meal)
    return meal


@router.post("/estimate", response_model=PhotoEstimate)
def estimate(photo: UploadFile, user: User = Depends(get_current_user)):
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
    return estimate_meal(image, mime)


@router.put("/{meal_id}", response_model=Meal)
def update(data: MealInput, meal: Meal = Depends(own_meal), db: Session = Depends(get_session)):
    meal.sqlmodel_update(data.model_dump())
    db.commit()
    db.refresh(meal)
    return meal


@router.delete("/{meal_id}", status_code=204)
def delete(meal: Meal = Depends(own_meal), db: Session = Depends(get_session)):
    db.delete(meal)
    db.commit()
