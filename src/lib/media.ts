import fs from "fs/promises";
import path from "path";
import { isUsableRemoteImage } from "./references";
import { buildAssetApiUrl, getProjectDir } from "./storage";
import { refreshDependencies } from "./versions";
import type { DramaProject } from "./types";

// Only inspect the selected files. An old "completed" flag or a URL in JSON is not
// evidence that a local file can still be used. Do not contact remote services here.
export async function localFile(projectId: string, rel?: string) {
  if (!rel) return;
  const root = path.resolve(getProjectDir(projectId), "assets") + path.sep;
  const abs = path.resolve(getProjectDir(projectId), rel);
  if (!abs.startsWith(root)) return;
  try {
    const real = await fs.realpath(abs);
    if (!real.startsWith(await fs.realpath(root) + path.sep)) return;
    const stat = await fs.stat(real);
    if (stat.isFile() && stat.size > 0) return real;
  } catch {
    return;
  }
}

export async function inspectLocalImage(projectId: string, relativePath?: string) {
  if (!relativePath || !/\.(png|jpe?g|webp)$/i.test(relativePath)) return;
  const file = await localFile(projectId, relativePath);
  if (!file) return;
  const handle = await fs.open(file, "r").catch(() => null);
  if (!handle) return;
  try {
    const header = Buffer.alloc(12);
    await handle.read(header, 0, 12, 0);
    if (header[0] === 255 && header[1] === 216 && header[2] === 255) return "jpeg";
    if (header.toString("hex", 0, 8) === "89504e470d0a1a0a") return "png";
    if (header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8) === "WEBP") return "webp";
  } finally {
    await handle.close();
  }
}

async function isPreview(id: string, rel?: string) {
  return !!rel && /\.svg$/i.test(rel) && !!(await localFile(id, rel));
}

export async function inspectMedia(project: DramaProject) {
  const id = project.id;
  for (const ch of project.characters) {
    const local = await inspectLocalImage(id, ch.localImagePath);
    ch.mockPreview = await isPreview(id, ch.localImagePath);
    ch.imageAvailable = !!local || isUsableRemoteImage(ch.remoteImageUrl);
    ch.imageRemoteOnly = !local && ch.imageAvailable;
    if (ch.localImagePath && (local || ch.mockPreview)) {
      ch.imageUrl = buildAssetApiUrl(id, ch.localImagePath);
    }
  }
  for (const ep of project.episodes) {
    const local = await inspectLocalImage(id, ep.localSceneImagePath);
    ep.mockScenePreview = await isPreview(id, ep.localSceneImagePath);
    ep.sceneImageAvailable = !!local || isUsableRemoteImage(ep.remoteSceneImageUrl);
    ep.sceneRemoteOnly = !local && ep.sceneImageAvailable;
    if (ep.localSceneImagePath && (local || ep.mockScenePreview)) {
      ep.sceneImageUrl = buildAssetApiUrl(id, ep.localSceneImagePath);
    }
    for (const asset of [...ep.shots, ...(ep.composed ? [ep.composed] : [])]) {
      asset.videoAvailable = !!(await localFile(id, asset.localVideoPath));
      if (asset.videoAvailable && asset.localVideoPath) {
        asset.videoUrl = buildAssetApiUrl(id, asset.localVideoPath);
      }
    }
  }
  refreshDependencies(project);
  return project;
}
