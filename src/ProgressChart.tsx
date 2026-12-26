import { display, type Point } from "./progress";

export function ProgressChart({
  points,
  index,
  select,
  label,
  unit,
  calendar = false,
}: {
  points: Point[];
  index: number;
  select: (day: string) => void;
  label: string;
  unit: string;
  calendar?: boolean;
}) {
  const values = points.flatMap((p) => (p.value === null ? [] : [p.value]));
  const first = points[0].day,
    last = points.at(-1)!.day;
  const low = Math.min(...values),
    high = Math.max(...values);
  const x = (i: number) =>
    points.length === 1
      ? 150
      : 12 +
        276 *
          (calendar
            ? (Date.parse(points[i].day) - Date.parse(first)) /
              (Date.parse(last) - Date.parse(first))
            : i / (points.length - 1));
  const y = (v: number) =>
    high === low ? 55 : 96 - (82 * (v - low)) / (high - low);
  return (
    <>
      {values.length > 0 && (
        <>
          <p className="plotBounds">
            圖表範圍 {display(low, unit)}
            {high !== low && " ～ " + display(high, unit)}
          </p>
          <svg
            viewBox="0 0 300 110"
            role="img"
            aria-label={
              label +
              "趨勢，最低 " +
              display(low, unit) +
              "，最高 " +
              display(high, unit) +
              "。下方可選日期"
            }
          >
            {[14, 55, 96].map((v) => (
              <path key={v} d={"M12 " + v + "H288"} stroke="var(--line)" />
            ))}
            {points.map(({ day, value }, i) => {
              const prev = points[i - 1]?.value;
              if (value === null) return null;
              return (
                <g key={day} onClick={() => select(day)}>
                  {prev != null && (
                    <line
                      x1={x(i - 1)}
                      x2={x(i)}
                      y1={y(prev)}
                      y2={y(value)}
                      stroke="var(--accent)"
                      pointerEvents="none"
                      strokeWidth="2"
                    />
                  )}
                  <circle
                    cx={x(i)}
                    cy={y(value)}
                    r={points.length > 32 ? 2 : 3}
                    fill="var(--accent)"
                  />
                  <circle
                    cx={x(i)}
                    cy={y(value)}
                    r={Math.max(3, Math.min(12, 138 / points.length))}
                    fill="transparent"
                    cursor="pointer"
                  />
                </g>
              );
            })}
            {points[index].value != null && (
              <circle
                cx={x(index)}
                cy={y(points[index].value)}
                r="5"
                fill="var(--mainMuscle, var(--blue))"
                stroke="var(--card)"
                pointerEvents="none"
              />
            )}
          </svg>
          <div className="bar">
            <span>{first.slice(5)}</span>
            <span>共 {points.length} 天</span>
            <span>{last.slice(5)}</span>
          </div>
        </>
      )}
      <label className="musclePicker">
        {calendar ? "量測日" : "訓練日"}
        <select
          value={points[index].day}
          onChange={(e) => select(e.target.value)}
        >
          {[...points].reverse().map((s) => (
            <option key={s.day} value={s.day}>
              {s.day}　{display(s.value, unit)}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
