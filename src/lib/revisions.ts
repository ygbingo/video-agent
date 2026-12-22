import { randomUUID } from "crypto";
import fs from "fs/promises";
import path from "path";
import { getProjectDir } from "./storage";
import type { DramaProject } from "./types";

// A new script, outline or storyboard can replace IDs, so individual asset
// version stacks alone cannot restore the former relationships.
export async function snapshotProject(project: DramaProject, label: string) {
  const id = randomUUID();
  const dir = path.join(getProjectDir(project.id), "revisions");
  await fs.mkdir(dir, { recursive: true });
  const { revisions, logs, ...state } = project;
  await fs.writeFile(path.join(dir, id + ".json"), JSON.stringify(state), { flag: "wx" });
  project.revisions = [{ id, label, savedAt: new Date().toISOString() }, ...(revisions || [])];
}

export async function restoreProject(project: DramaProject, id: string) {
  if (!/^[a-f0-9-]{36}$/.test(id) || !project.revisions?.some((r) => r.id === id)) {
    throw new Error("未找到指定项目快照");
  }
  const file = path.join(getProjectDir(project.id), "revisions", id + ".json");
  const state = JSON.parse(await fs.readFile(file, "utf8"));
  if (state.id !== project.id) throw new Error("项目快照不匹配");
  await snapshotProject(project, "恢复前");
  return { ...state, logs: project.logs, revisions: project.revisions } as DramaProject;
}
