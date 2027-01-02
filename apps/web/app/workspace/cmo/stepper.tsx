import { ChevronLeft, ChevronRight } from "lucide-react";
import css from "./cmo.module.css";
// Moves between months or quarters.
export function Stepper({
  label,
  name,
  note,
  back,
  next,
}: {
  label: "Month" | "Quarter";
  name: string;
  note?: string;
  // Missing at the end of the line.
  back?: () => void;
  next?: () => void;
}) {
  return (
    <div
      className={css.steps + " print:hidden"}
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        aria-label={label + " before"}
        disabled={!back}
        onClick={back}
      >
        <ChevronLeft size={18} aria-hidden />
      </button>
      <b aria-live="polite">{name}</b>
      <button
        type="button"
        aria-label={label + " after"}
        disabled={!next}
        onClick={next}
      >
        <ChevronRight size={18} aria-hidden />
      </button>
      {note && <span className="meta">{note}</span>}
    </div>
  );
}
