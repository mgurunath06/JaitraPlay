// Picture guide for a pre-reader: "do this" → "this happens", with the keyboard key for grown-ups.
// The chip for the move that just worked lights up; the chip Mimo is asking for pulses.
export function Guide({
  rail,
  room,
  lit,
  hint,
}: {
  rail: boolean;
  room: boolean;
  lit: string;
  hint: string[];
}) {
  const items: [key: string, gesture: string, result: string, label: string][] = [
    ["go", room ? (rail ? "💪" : "🏃") : "👍", rail ? "🚂💨" : "🚗💨", "↑"],
    ["stop", room ? "🙌" : "✋", "🛑", "↓"],
    ["left", room ? "👈" : "↖️🧒", rail ? "⬅️🛤️" : "⬅️🛣️", "←"],
    ["right", room ? "👉" : "🧒↗️", rail ? "🛤️➡️" : "🛣️➡️", "→"],
    ["horn", "😮", rail ? "🎶" : "📣", rail ? "W" : "H"],
    ["wave", "👋", "🙋", rail ? "V" : "W"],
    ["turbo", room ? "🦘" : "😁", "⚡", "␣"],
  ];
  return (
    <div className="guide" aria-label="How to play">
      {items.map(([key, gesture, result, label]) => (
        <span
          key={key}
          className="chip"
          data-key={key}
          data-lit={lit === key || undefined}
          data-hint={hint.includes(key) || undefined}
        >
          <b>{gesture}</b>
          <i>{result}</i>
          <small>{label}</small>
        </span>
      ))}
    </div>
  );
}
