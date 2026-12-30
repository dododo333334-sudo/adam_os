import { builtIns, shortcut } from "./shortcuts";
import { useState } from "react";
import {
  colors,
  icons,
  safe,
  type Group,
  type Tool,
  type State,
} from "./model";
import { Sheet, Button } from "./ui";
import { Trash2, Check } from "lucide-react";
export function Editor({
  value,
  state,
  save,
  close,
}: {
  value: Group | Tool;
  state: State;
  save: (s: Partial<State>) => void;
  close: () => void;
}) {
  const [x, set] = useState(value);
  const t = "cat" in x ? x : null;
  const [fav, favorite] = useState(state.favorites.includes(x.id));
  const patch = (p: Partial<Tool>) => set({ ...x, ...p });
  const exists = !!x.id;
  const kind = t ? "工具" : "分類";
  function submit() {
    const id = x.id || crypto.randomUUID(),
      base = { ...x, name: x.name.trim(), id };
    save(
      t
        ? {
            tools: exists
              ? state.tools.map((v) => (v.id === id ? { ...t, ...base } : v))
              : [...state.tools, { ...t, ...base }],
            favorites: fav
              ? [...new Set([...state.favorites, id])]
              : state.favorites.filter((i) => i !== id),
          }
        : {
            groups: exists
              ? state.groups.map((v) => (v.id === id ? base : v))
              : [...state.groups, base],
          },
    );
    close();
  }
  function remove() {
    const tools = state.tools.filter((v) =>
      t ? v.id !== x.id : v.cat !== x.id,
    );
    if (
      confirm(
        "確定刪除「" +
          x.name +
          "」" +
          (t
            ? ""
            : "及其中的 " + (state.tools.length - tools.length) + " 項工具") +
          "？",
      )
    ) {
      const groups = state.groups.filter((g) => g.id !== x.id);
      const catalog = [...tools, ...builtIns(groups, tools)];
      save({
        tools,
        groups,
        favorites: state.favorites.filter((i) =>
          catalog.some((v) => v.id === i),
        ),
      });
      close();
    }
  }
  return (
    <Sheet title={(exists ? "編輯" : "新增") + kind} close={close}>
      <label>
        {kind}名稱
        <input
          maxLength={50}
          value={x.name}
          onChange={(e) => patch({ name: e.target.value })}
        />
      </label>
      {t && (
        <>
          <label>
            網址
            <input
              placeholder={
                shortcut({ ...t, url: "" }).path
                  ? "留空使用中心捷徑"
                  : "https://　留空表示尚未設定"
              }
              type="url"
              maxLength={2048}
              value={t.url}
              onChange={(e) => patch({ url: e.target.value.trim() })}
            />
          </label>
          {!safe(t.url) && (
            <p className="danger">請輸入不含帳密或金鑰的 HTTPS 網址</p>
          )}
          <label>
            分類
            <select
              value={t.cat}
              onChange={(e) => patch({ cat: e.target.value })}
            >
              {state.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            描述
            <input
              maxLength={300}
              value={t.description}
              onChange={(e) => patch({ description: e.target.value })}
            />
          </label>
        </>
      )}
      <div className="bar my-3">
        {colors.map((color, i) => (
          <button
            key={color}
            aria-label={"顏色 " + (i + 1)}
            onClick={() => patch({ color: i })}
          >
            <span className="swatch" style={{ background: color }}>
              {x.color === i && <Check />}
            </span>
          </button>
        ))}
      </div>
      <div className="choices">
        {icons.map((I, i) => (
          <button
            aria-label={"圖示 " + (i + 1)}
            key={i}
            style={
              i === x.icon
                ? { background: colors[x.color], color: "white" }
                : {}
            }
            onClick={() => patch({ icon: i })}
          >
            <I />
          </button>
        ))}
      </div>
      {t && (
        <>
          {["收藏至常用工具", "隱藏工具", "在新分頁開啟"].map((label, i) => (
            <label className="bar" key={i}>
              {label}
              <input
                type="checkbox"
                checked={[fav, t.hidden, t.blank][i]}
                onChange={(e) => {
                  const v = e.target.checked;
                  if (i === 0) favorite(v);
                  else patch(i === 1 ? { hidden: v } : { blank: v });
                }}
              />
            </label>
          ))}
        </>
      )}
      <div className="bar mt-4">
        {exists && (
          <Button className="danger" onClick={remove}>
            <Trash2 />
            刪除
          </Button>
        )}
        <Button
          variant="primary"
          className="grow"
          disabled={!x.name.trim() || (!!t && !safe(t.url))}
          onClick={submit}
        >
          儲存
        </Button>
      </div>
    </Sheet>
  );
}
