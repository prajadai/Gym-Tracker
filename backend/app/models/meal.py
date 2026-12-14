from datetime import date
from sqlmodel import Field, SQLModel


class MealInput(SQLModel):
    day: date
    description: str = Field(min_length=1, max_length=300)
    calories: int = Field(ge=0, le=20000)


class Meal(MealInput, table=True):
    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", ondelete="CASCADE", index=True)
