from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import Date, bindparam, text
from sqlmodel import Session

from app.models.meal import MealEstimateUsage

DAILY_LIMIT = 10
DIARY_ZONE = ZoneInfo("Asia/Kathmandu")


def quota_day():
    return datetime.now(DIARY_ZONE).date()


def estimate_usage(db: Session, user_id: int):
    today = quota_day()
    row = db.get(MealEstimateUsage, user_id)
    used = row.used if row and row.day == today else 0
    reset = datetime.combine(today + timedelta(days=1), time.min, tzinfo=DIARY_ZONE)
    return {"remaining": DAILY_LIMIT - used, "limit": DAILY_LIMIT, "resets_at": reset}


def reserve_estimate(db: Session, user_id: int):
    # A single conditional upsert serializes simultaneous requests on SQLite and Postgres.
    statement = text("""
        INSERT INTO mealestimateusage (user_id, day, used) VALUES (:user_id, :today, 1)
        ON CONFLICT (user_id) DO UPDATE SET
            day = excluded.day,
            used = CASE WHEN mealestimateusage.day < excluded.day THEN 1
                        ELSE mealestimateusage.used + 1 END
        WHERE mealestimateusage.day < excluded.day
           OR (mealestimateusage.day = excluded.day AND mealestimateusage.used < :daily_limit)
        RETURNING used
    """).bindparams(bindparam("today", type_=Date()))
    used = db.execute(statement, {
        "user_id": user_id, "today": quota_day(), "daily_limit": DAILY_LIMIT,
    }).scalar_one_or_none()
    if used is None:
        db.rollback()
        raise HTTPException(429, "Daily estimate limit reached. Try again at midnight Nepal time or log manually.")
    # Commit before contacting Gemini so failures and discarded estimates still count.
    db.commit()
