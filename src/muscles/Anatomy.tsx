import { useState } from "react";
import { figures, muscles } from "./regions";
import { ZoomIn, ZoomOut } from "lucide-react";
export function Anatomy({
  selected,
  select,
  tones,
}: {
  selected: string;
  select: (s: string) => void;
  tones: Map<string, number>;
}) {
  const [zoom, setZoom] = useState(0);
  return (
    <div className="anatomy">
      <div className="anatomyTools">
        {["正面", "背面"].map((label, i) => {
          const active = zoom === i + 1;
          return (
            <button
              key={label}
              aria-pressed={active}
              onClick={() => setZoom(active ? 0 : i + 1)}
            >
              {active ? <ZoomOut /> : <ZoomIn />}
              {label}
            </button>
          );
        })}
      </div>
      <svg
        className="human"
        role="group"
        aria-label="可點選的人體肌群圖"
        viewBox={
          zoom
            ? zoom === 1
              ? "180 0 590 1000"
              : "768 0 590 1000"
            : "180 0 1176 1000"
        }
      >
        <image
          href={import.meta.env.BASE_URL + "muscles.webp"}
          width="1536"
          height="1024"
          style={{ filter: "grayscale(1)" }}
        />
        {figures.map(({ label, paths, axis }, i) =>
          zoom && zoom !== i + 1 ? null : (
            <g key={label}>
              {Object.entries(paths).map(([name, d]) => (
                <g
                  key={name}
                  role="button"
                  tabIndex={0}
                  aria-label={name}
                  aria-pressed={selected === name}
                  onClick={() => select(name)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      select(name);
                    }
                  }}
                >
                  {[false, true].map((mirror) => (
                    <path
                      key={String(mirror)}
                      d={d}
                      transform={
                        mirror
                          ? "translate(" + axis * 2 + " 0) scale(-1 1)"
                          : undefined
                      }
                      className={"tone" + (tones.get(name) || 0)}
                    />
                  ))}
                </g>
              ))}
            </g>
          ),
        )}
      </svg>
      <div className="muscleKey">
        <span>主要</span>
        <span>次要</span>
        <span>未標示</span>
      </div>
      <label className="musclePicker">
        肌群
        <select value={selected} onChange={(e) => select(e.target.value)}>
          <option value="">全部肌群</option>
          {muscles.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
