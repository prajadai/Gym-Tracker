from datetime import date

from sqlalchemy import UniqueConstraint
from pydantic import field_validator
from sqlmodel import Field, SQLModel


class Nutrients(SQLModel):
    protein: float | None = Field(default=None, ge=0, le=5000)
    carbs: float | None = Field(default=None, ge=0, le=5000)
    fat: float | None = Field(default=None, ge=0, le=5000)


class FoodInput(Nutrients):
    description: str = Field(min_length=1, max_length=300)
    calories: int = Field(ge=0, le=20000)
    kind: str = "meal"

    @field_validator("kind")
    @classmethod
    def valid_kind(cls, value):
        if value not in ("meal", "drink", "snack"):
            raise ValueError("Choose a meal, drink or snack")
        return value

    @field_validator("description")
    @classmethod
    def clean_description(cls, value):
        if not value.strip():
            raise ValueError("Enter a description")
        return value.strip()


class MealInput(FoodInput):
    client_id: str | None = None
    day: date


class Meal(MealInput, table=True):
    __table_args__ = (UniqueConstraint("user_id", "client_id", name="uq_meal_client"),)
    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", ondelete="CASCADE", index=True)


class MealTemplate(FoodInput, table=True):
    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", ondelete="CASCADE", index=True)


class GoalInput(Nutrients):
    calories: int | None = Field(default=None, gt=0, le=20000)


class NutritionGoal(GoalInput, table=True):
    user_id: int = Field(foreign_key="user.id", ondelete="CASCADE", primary_key=True)


class MeasurementInput(SQLModel):
    weight_kg: float | None = Field(default=None, gt=0, le=1000)
    waist_cm: float | None = Field(default=None, gt=0, le=1000)


class Measurement(MeasurementInput, table=True):
    user_id: int = Field(foreign_key="user.id", ondelete="CASCADE", primary_key=True)
    day: date = Field(primary_key=True)


class MealEstimateUsage(SQLModel, table=True):
    user_id: int = Field(foreign_key="user.id", ondelete="CASCADE", primary_key=True)
    day: date
    used: int
