"use client";

import { useState } from "react";
import type { VersionTarget } from "@/lib/versions";

export function VersionPicker({ options, target, onSelect, disabled, impact }: {
  options: string[];
  target: Omit<VersionTarget, "index">;
  onSelect: (target: VersionTarget) => Promise<void>;
  disabled: boolean;
  impact: string;
}) {
  const [selected, setSelected] = useState("");
  if (!options.length) return null;
  return (
    <div className="w-full min-w-0 space-y-2">
      <select aria-label="切换素材版本" value={selected} disabled={disabled}
        className="w-full max-w-full truncate rounded-lg bg-[#0D0F15] px-2 py-1.5 text-xs text-[#CBD5E1] ring-1 ring-white/15 disabled:opacity-50"
        onChange={(event) => setSelected(event.target.value)}>
        <option value="">切换版本 · {options.length} 个历史版本</option>
        {options.map((option, i) => <option key={i} value={i}>{i + 1} · {option}</option>)}
      </select>
      {selected !== "" && (
        <div className="space-y-2 text-xs leading-relaxed text-[#CBD5E1]">
          <p>只切换素材，保留当前文字和所有版本。{impact}</p>
          <div className="flex items-center justify-end gap-3">
            <button type="button" onClick={() => setSelected("")}>取消</button>
            <button type="button" disabled={disabled}
              className="rounded-md bg-[#E5A03C] px-3 py-1 font-semibold text-[#0B0C10] disabled:opacity-50"
              onClick={() => {
                setSelected("");
                void onSelect({ ...target, index: Number(selected) });
              }}>确认切换</button>
          </div>
        </div>
      )}
    </div>
  );
}
