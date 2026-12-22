import { hasCut, hasVideo } from "@/lib/assets";
import type { DramaProject, Episode } from "@/lib/types";

export function AssetSummary({ project, episode, busy, onRestore }: {
  project: DramaProject;
  episode?: Episode;
  busy: boolean;
  onRestore: (id: string) => Promise<void>;
}) {
  const shots = episode?.shots || [];
  const ready = shots.filter(hasVideo);
  const missing = project.characters.filter((c) => !c.imageAvailable);
  const total = project.characters.length;
  const previews = missing.filter((c) => c.mockPreview).length;
  const remote = project.characters.filter((c) => c.imageRemoteOnly).length;
  const cut = episode?.composed;
  const unknown = ready.filter((shot) => !shot.videoInput).length;
  const allShots = project.episodes.flatMap((ep) => ep.shots);
  const missingFiles = shots.filter((s) => s.videoStatus === "completed" && !hasVideo(s));
  const cutStatus = hasCut(cut) ? cut?.stale ? "旧版，待重合成" : "已导出"
    : cut?.status === "completed" ? "文件缺失" : cut?.status === "failed" ? "合成失败" : "未导出";
  if (!total && !project.episodes.length && !project.revisions?.length) return null;

  return (
    <section aria-label="素材状态" className="mb-5 space-y-2 border-b border-white/10 pb-3 text-xs text-[#CBD5E1]">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 tabular-nums">
        <span>全剧可用定妆 <b className="text-white">{total - missing.length}/{total}</b></span>
        <span>全剧已生成镜头 <b className="text-white">{allShots.filter((s) => s.videoStatus === "completed").length}/{allShots.length}</b></span>
        {episode && <>
          <span>第 {episode.episodeNumber} 集可拼接 <b className="text-white">{ready.length}/{shots.length}</b></span>
          <span>本集成片 <b className={cut?.stale ? "text-[#FDE68A]" : "text-white"}>{cutStatus}</b></span>
        </>}
        {!!project.revisions?.length && (
          <select aria-label="恢复项目快照" disabled={busy} value=""
            onChange={(e) => {
              const id = e.target.value;
              if (window.confirm("恢复整个项目到所选快照？当前状态会另存为快照，素材文件保持不变。")) void onRestore(id);
            }}
            className="ml-auto max-w-full rounded-lg bg-[#171A24] px-2 py-1 ring-1 ring-white/10">
            <option value="" disabled>恢复项目快照 ({project.revisions.length})</option>
            {project.revisions.map((r) => (
              <option key={r.id} value={r.id}>{r.label} · {new Date(r.savedAt).toLocaleString("zh-CN")}</option>
            ))}
          </select>
        )}
      </div>
      {(!!missing.length || !!remote || !!unknown || !!missingFiles.length || (hasCut(cut) && !cut?.shotPaths)) && (
        <p className="leading-relaxed text-[#E6C589]">
          {missing.length > 0 && `${missing.map((c) => c.name).join("、")} 缺少可用定妆。`}
          {previews > 0 && ` ${previews} 张演示图仅供预览。`}
          {remote > 0 && ` ${remote} 张仅有远程参考，未验证可访问性。`}
          {missing.length > 0 && ready.length > 0 && " 补图不会改变已生成的镜头和成片。"}
          {unknown > 0 && ` 本集 ${unknown} 个片段的生成来源及当时参考未知。`}
          {missingFiles.length > 0 && ` 本集 ${missingFiles.length} 个已生成片段缺少本地文件。`}
          {hasCut(cut) && !cut?.shotPaths && " 成片所用片段版本未知。"}
        </p>
      )}
    </section>
  );
}
