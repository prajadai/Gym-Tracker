import { useEffect, useId, useRef, useState } from "react";

export default function ExercisePicker({ exercises, value, onChange, label }) {
  const id = useId();
  const input = useRef(null);
  const selected = exercises.find((exercise) => String(exercise.id) === String(value));
  const [query, setQuery] = useState(selected?.name || "");

  useEffect(() => {
    setQuery(selected?.name || "");
    input.current?.setCustomValidity("");
  }, [selected?.id, selected?.name]);

  function edit(event) {
    const text = event.target.value;
    const match = exercises.find((exercise) => exercise.name === text)
      || exercises.find((exercise) => exercise.name.toLowerCase() === text.trim().toLowerCase());
    setQuery(match?.name || text);
    event.target.setCustomValidity(match ? "" : "Choose an exercise from the list.");
    if (match) onChange(String(match.id));
  }

  return (
    <>
      {label && <label htmlFor={id}>{label}</label>}
      <input ref={input} id={id} list={id + "-options"} value={query} required
        aria-label={label || "Exercise"} placeholder="Search exercises"
        autoComplete="off" onFocus={(event) => event.target.select()} onChange={edit} />
      <datalist id={id + "-options"}>
        {exercises.map((exercise) => <option key={exercise.id} value={exercise.name} />)}
      </datalist>
    </>
  );
}
