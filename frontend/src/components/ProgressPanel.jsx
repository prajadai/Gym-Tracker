import { useWeightUnit } from "./WeightUnits";
import { displayWeight, formatRationale, formatWeight } from "../units";
import ExercisePicker from "./ExercisePicker";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Chart from "chart.js/auto";
import { Api } from "../api/client";
import BarbellLoader from "./BarbellLoader";
import { formatDate } from "./SessionsPanel";

export default function ProgressPanel({ exercises, theme = "dark", showToast }) {
  const unit = useWeightUnit();
  const [selectedId, setSelectedId] = useState("");
  const [range, setRange] = useState("1m");
  const [progressData, setProgressData] = useState(null);
  const [recommendation, setRecommendation] = useState(null);
  const [loading, setLoading] = useState(false);

  const timed = exercises.find(ex => String(ex.id) === selectedId)?.logging_mode === "timed";
  const canvasRef = useRef(null);
  const chartRef = useRef(null);

  // Fetch both progress history and AI Coach recommendation for the chosen exercise
  useEffect(() => {
    if (!selectedId) {
      setProgressData(null);
      setRecommendation(null);
      return;
    }

    let cancelled = false;
    setLoading(true);

    Promise.all([
      Api.getExerciseProgress(Number(selectedId)),
      Api.getExerciseRecommendation(Number(selectedId)).catch(() => null),
    ])
      .then(([prog, rec]) => {
        if (cancelled) return;
        setProgressData(prog);
        setRecommendation(rec);
      })
      .catch((err) => {
        if (!cancelled) showToast(err.message, true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, showToast]);

  // Filter full exercise history to 1 month or 6 months
  const filteredHistory = useMemo(() => {
    if (!progressData?.history?.length) return [];
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - (range === "6m" ? 6 : 1));
    return progressData.history.filter(
      (point) => new Date(`${point.date}T00:00:00`) >= cutoff
    );
  }, [progressData, range]);

  // Build / rebuild Chart.js whenever filtered points or active theme changes
  useEffect(() => {
    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const canvas = canvasRef.current;
    if (!canvas || !filteredHistory.length) return;

    const styles = getComputedStyle(document.documentElement);
    const accent = styles.getPropertyValue("--accent").trim() || "#84cc16";
    const accentGlow =
      styles.getPropertyValue("--accent-glow").trim() || "rgba(132, 204, 22, 0.16)";
    const textPrimary = styles.getPropertyValue("--text").trim() || "#f1f5f9";
    const textMuted = styles.getPropertyValue("--text-muted").trim() || "#94a3b8";
    const border = styles.getPropertyValue("--border").trim() || "#263247";
    const surfaceRaised = styles.getPropertyValue("--surface-raised").trim() || "#1b2434";

    chartRef.current = new Chart(canvas.getContext("2d"), {
      type: "line",
      data: {
        labels: filteredHistory.map((p) =>
          new Date(`${p.date}T00:00:00`).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          })
        ),
        datasets: [
          {
            label: timed ? "Total duration (s)" : `Max weight (${unit})`,
            data: filteredHistory.map((p) => timed ? p.total_seconds : displayWeight(p.max_weight, unit)),
            borderColor: accent,
            backgroundColor: accentGlow,
            pointBackgroundColor: accent,
            pointBorderColor: accent,
            pointRadius: filteredHistory.length > 25 ? 0 : 3,
            pointHoverRadius: 5,
            borderWidth: 2,
            tension: 0.25,
            fill: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: surfaceRaised,
            borderColor: border,
            borderWidth: 1,
            titleColor: textPrimary,
            bodyColor: textPrimary,
            padding: 10,
            displayColors: false,
            callbacks: {
              label: (ctx) => `${ctx.parsed.y}${timed ? "s" : unit}`,
            },
          },
        },
        scales: {
          x: {
            grid: { color: border, drawTicks: false },
            ticks: {
              color: textMuted,
              font: { family: "JetBrains Mono", size: 11 },
              maxRotation: 0,
            },
          },
          y: {
            grid: { color: border, drawTicks: false },
            ticks: {
              color: textMuted,
              font: { family: "JetBrains Mono", size: 11 },
              callback: (val) => `${val}${timed ? "s" : unit}`,
            },
          },
        },
      },
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [filteredHistory, theme, timed, unit]);

  if (!exercises.length) {
    return (
      <section className="panel">
        <div className="empty-state">Add an exercise first to see progress.</div>
      </section>
    );
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <h2>Exercise Progress</h2>
        <div className="progress-controls">
          <ExercisePicker exercises={exercises} value={selectedId} onChange={setSelectedId} />
          <div className="range-toggle">
            {["1m", "6m"].map((r) => (
              <button
                key={r}
                type="button"
                className={`range-btn ${range === r ? "active" : ""}`}
                onClick={() => setRange(r)}
              >
                {r.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!selectedId ? (
        <div className="empty-state">Search for an exercise to see its progress.</div>
      ) : loading ? (
        <BarbellLoader label="Calculating progression…" />
      ) : !progressData || !progressData.history.length ? (
        <div className="empty-state">No sets logged for this exercise yet.</div>
      ) : (
        <>
          {recommendation && !timed && (
            <div className={`recommendation-card status-${recommendation.status}`}>
              <div className="rec-header">
                <strong>
                  NextRep Target:{" "}
                  {recommendation.recommended_weight != null
                    ? formatWeight(recommendation.recommended_weight, unit)
                    : "—"}
                  {recommendation.recommended_reps_range
                    ? ` × ${recommendation.recommended_reps_range} reps`
                    : ""}
                </strong>
                <span className="rec-badge">
                  {recommendation.status.replace("_", " ")}
                </span>
              </div>
              <div className="rec-rationale">{formatRationale(recommendation.rationale, unit)}</div>
              {recommendation.estimated_1rm != null && (
                <div className="rec-meta">
                  Est. 1RM: {formatWeight(recommendation.estimated_1rm, unit)}
                </div>
              )}
            </div>
          )}

          {!timed && <div className="progress-summary">
            <div className="pb-block">
              <div className="pb-value">{formatWeight(progressData.personal_best_weight, unit)}</div>
              <div className="pb-label">Personal best</div>
            </div>
          </div>}

          <div className="progress-chart-card">
            <canvas ref={canvasRef} />
          </div>

          {!filteredHistory.length ? (
            <div className="empty-state">No sets logged in this time frame.</div>
          ) : (
            <div className="progress-history">
              {[...filteredHistory].reverse().map((point) => (
                <div key={point.session_id} className="progress-row">
                  <span className="row-date">{formatDate(point.date)}</span>
                  {!timed && <span className="row-max">{formatWeight(point.max_weight, unit)}</span>}
                  <span>{point.total_sets} sets</span>
                  <span>{timed ? `${point.total_seconds} s total` : `${formatWeight(point.total_volume, unit)} vol`}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}