"use client";

import { useEffect, useRef } from "react";
import type { Estimate } from "@/lib/estimate";

const money = (amount: number) => "约 ¥" + amount.toLocaleString("zh-CN", {
  minimumFractionDigits: 2, maximumFractionDigits: 4,
});

export function EstimateDialog({ estimate, onDecision }: {
  estimate: Estimate;
  onDecision: (confirmed: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const source = estimate.lines.find((line) => line.source)?.source;

  return (
    <dialog ref={dialog} aria-labelledby="estimate-title"
      onCancel={(e) => { e.preventDefault(); onDecision(false); }}
      className="m-auto w-[min(92vw,640px)] max-w-none rounded-2xl bg-[#141720] p-0 text-[#F4F5F7] shadow-2xl ring-1 ring-white/15 backdrop:bg-black/75">
      <div className="flex max-h-[85dvh] flex-col text-sm">
        <header className="border-b border-white/10 px-5 py-4">
          <h2 id="estimate-title" className="text-lg font-semibold">{estimate.heading}</h2>
          <p className="mt-1 text-xs text-[#CBD5E1]">费用为估算，非账单。实际用量和扣费以服务商为准。</p>
        </header>
        <div className="min-h-0 overflow-y-auto px-5">
          {estimate.notes.length > 0 && (
            <ul className="my-3 space-y-1 border-l-2 border-[#E5A03C] pl-3 text-xs leading-relaxed text-[#FDE68A]">
              {estimate.notes.map((note, i) => <li key={i}>{note}</li>)}
            </ul>
          )}
          <ul className="divide-y divide-white/10">
            {estimate.lines.map((line, i) => (
              <li key={i} className="grid grid-cols-[1fr_auto] items-start gap-3 py-3">
                <div className="min-w-0 break-words">
                  <div className="font-medium">{line.label}</div>
                  <p className="mt-1 break-all text-xs text-[#CBD5E1]">{line.model}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#A7B0C0]">{line.detail}</p>
                </div>
                <span className="text-right text-xs tabular-nums text-[#E2E8F0]">
                  {line.local ? "本地执行" : line.costCny == null ? "费用未知" : money(line.costCny)}
                </span>
              </li>
            ))}
          </ul>
          {source && <p className="pb-4 text-xs text-[#9CA3AF]">
            <a className="underline underline-offset-4" href={source} target="_blank" rel="noreferrer">方舟官方按量单价</a>
            {" · "}{estimate.priceDate} 核对
          </p>}
        </div>
        <footer className="space-y-3 border-t border-white/10 bg-[#101219] px-5 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <div>
              <span className="mr-2 text-xs text-[#CBD5E1]">总费用估算</span>
              <strong className="text-base tabular-nums text-[#FDE68A]">
                {estimate.localOnly ? "无外部调用" : estimate.totalCny == null ? "未知" : money(estimate.totalCny)}
              </strong>
            </div>
            <span className="text-xs text-[#CBD5E1]">各项及总预计耗时未知</span>
          </div>
          {estimate.totalCny == null && estimate.subtotalCny != null && (
            <p className="text-xs text-[#CBD5E1]">已知项目小计 {money(estimate.subtotalCny)}，未含未知项。</p>
          )}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => onDecision(false)}
              className="rounded-lg px-4 py-2 text-xs ring-1 ring-white/20 hover:bg-white/10">取消</button>
            <button type="button" onClick={() => onDecision(true)}
              className="rounded-lg bg-[#E5A03C] px-5 py-2 text-xs font-semibold text-[#0B0C10] hover:bg-[#F1B355]">
              {estimate.staged ? "确认生成文本" : "确认执行"}
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
