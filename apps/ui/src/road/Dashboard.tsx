import type { Cruise } from "./cruise";
type Data = ReturnType<Cruise["snapshot"]>;
export function Dashboard({
  data: d,
  engine = 0,
  act,
  still,
}: {
  data: Data;
  engine?: number;
  act: (key: string) => void;
  still: boolean;
}) {
  const accent = ["#56efdc", "#ffc868", "#7fe4ff", "#f59aff"][engine];
  return (
    <>
      {!still && d.speed > 85 && <div className="rush" style={{ opacity: (d.speed - 85) / 160 }} />}
      {d.rain && <div className="rain">{d.wipe && <i />}</div>}
      <div className="cluster" style={{ borderColor: accent }}>
        <svg viewBox="0 0 260 186" aria-label="km/h">
          <path
            d="M40 173 A105 105 0 1 1 220 173"
            fill="none"
            stroke={accent}
            strokeWidth="8"
            strokeLinecap="round"
          />
          {Array.from({ length: 23 }, (_, i) => (
            <path
              key={i}
              transform={"rotate(" + (-120 + (i * 240) / 22) + " 130 120)"}
              d={i % 2 ? "M130 24v7" : "M130 24v14"}
              stroke="white"
              strokeWidth="3"
            />
          ))}
          <path
            d="M125 120L130 29L135 120Z"
            fill="#ff7351"
            transform={"rotate(" + (-120 + (d.speed * 240) / 220) + " 130 120)"}
          />
          <circle cx="130" cy="120" r="48" fill="#112747" />
          <text x="130" y="137" textAnchor="middle" fontSize="55" fill="white">
            {d.speed}
          </text>
          <text x="130" y="168" textAnchor="middle" fontSize="20" fill={accent}>
            km/h · G{d.gear}
          </text>
        </svg>
        ⛽ <progress value={d.fuel} max="100" /> <br />⚡ <progress value={d.nitro} max="100" />
        <div>{d.mission}</div>
      </div>
      <div className="extras">
        {Object.entries({
          slow: "−20",
          pump: "✊✊",
          wave: "👋",
          lights: "💡",
          hazard: "⚠️",
          party: "🪩",
          tone: ["📣", "🎵", "🐄", "🚂"][d.horn],
        }).map(([k, v]) => (
          <button
            key={k}
            aria-label={k}
            aria-pressed={
              k === "lights" ? d.lights : k === "party" ? d.party : k === "hazard" ? d.hazard : undefined
            }
            onClick={() => act(k)}
          >
            {v}
          </button>
        ))}
      </div>
      <div className="guide">
        <span>👍</span> +20　✋ 🛑　✊✊ +40　<span>👈 👉</span>　😮 📣　😁 ⚡　👏 💡
      </div>
    </>
  );
}
