from typing import Optional, Annotated
from pydantic import StringConstraints, computed_field
from app.services.set_logging import logging_mode
from sqlmodel import SQLModel


class ExerciseCreate(SQLModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    muscle_group: Optional[str] = None
    equipment: Optional[str] = None


class ExerciseRead(SQLModel):
    id: int
    name: str
    muscle_group: Optional[str] = None
    equipment: Optional[str] = None

    @computed_field
    @property
    def logging_mode(self) -> str:
        return logging_mode(self.name, self.equipment)
