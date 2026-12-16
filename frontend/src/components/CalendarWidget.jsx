import React, { useMemo } from "react";

export function toDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function CalendarWidget({ sessions, viewDate, onMonthChange, onSelectSession, onSelectDay }) {

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  const byDate = useMemo(() => {
    const map = {};
    sessions.forEach((s) => {
      (map[s.date] = map[s.date] || []).push(s);
    });
    return map;
  }, [sessions]);

  const title = viewDate.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  const firstOfMonth = new Date(year, month, 1);
  const startWeekday = firstOfMonth.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayStr = toDateKey(new Date());

  const handleDayClick = (dateKey, sessionsOnDay) => {
    if (!sessionsOnDay?.length) return;
    if (sessionsOnDay.length === 1) {
      onSelectSession(sessionsOnDay[0].id);
    } else {
      onSelectDay(dateKey);
    }
  };

  const cells = [];
  for (let i = 0; i < startWeekday; i++) {
    cells.push(<div key={`empty-${i}`} className="calendar-day is-empty" />);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = toDateKey(new Date(year, month, day));
    const sessionsOnDay = byDate[dateKey];
    const hasSession = Boolean(sessionsOnDay?.length);
    const isToday = dateKey === todayStr;

    const classes = ["calendar-day"];
    if (hasSession) classes.push("has-session");
    if (isToday) classes.push("is-today");

    cells.push(
      <button type="button" disabled={!hasSession} aria-label={dateKey}
        key={dateKey}
        className={classes.join(" ")}
        title={
          hasSession
            ? `${sessionsOnDay.length} session${sessionsOnDay.length > 1 ? "s" : ""} recorded`
            : ""
        }
        onClick={() => handleDayClick(dateKey, sessionsOnDay)}
      >
        {day}
      </button>
    );
  }

  return (
    <div className="calendar-card">
      <div className="calendar-header">
        <button
          type="button"
          className="btn-icon"
          aria-label="Previous month"
          onClick={() => onMonthChange(new Date(year, month - 1, 1))}
        >
          ‹
        </button>
        <span className="calendar-title">{title}</span>
        <button
          type="button"
          className="btn-icon"
          aria-label="Next month"
          onClick={() => onMonthChange(new Date(year, month + 1, 1))}
        >
          ›
        </button>
      </div>
      <div className="calendar-weekdays">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="calendar-grid">{cells}</div>
    </div>
  );
}