import fs from "fs/promises";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { resolveFfmpegBin } from "./ffmpeg-bin";

const execFileAsync = promisify(execFile);

export interface SubtitleCue {
  speaker?: string;
  text: string;
  start: number;
  end: number;
}

const JXA_RENDER_SCRIPT = `
ObjC.import("Foundation");
ObjC.import("AppKit");
ObjC.import("CoreGraphics");

function run(argv) {
  var manifestPath = argv[0];
  var nsStr = $.NSString.stringWithContentsOfFileEncodingError(
    manifestPath,
    $.NSUTF8StringEncoding,
    null
  );
  var spec = JSON.parse(nsStr.js);
  var width = spec.width;
  var height = spec.height;
  var fontSize = spec.fontSize;
  var speakerFontSize = Math.round(fontSize * 0.62);

  for (var i = 0; i < spec.items.length; i++) {
    var item = spec.items[i];
    var rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
      null,
      width,
      height,
      8,
      4,
      true,
      false,
      $.NSCalibratedRGBColorSpace,
      0,
      0
    );

    var ctx = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
    $.NSGraphicsContext.saveGraphicsState;
    $.NSGraphicsContext.setCurrentContext(ctx);

    // Clear transparent canvas
    $.NSColor.clearColor.set;
    $.NSRectFill($.NSMakeRect(0, 0, width, height));

    var font = $.NSFont.fontWithNameSize("PingFangSC-Semibold", fontSize);
    if (!font || font.isNil()) {
      font = $.NSFont.boldSystemFontOfSize(fontSize);
    }

    var strokeAttrs = $.NSMutableDictionary.dictionary;
    strokeAttrs.setObjectForKey(font, $.NSFontAttributeName);
    strokeAttrs.setObjectForKey(
      $.NSColor.colorWithCalibratedRedGreenBlueAlpha(0.03, 0.04, 0.07, 0.98),
      $.NSForegroundColorAttributeName
    );
    strokeAttrs.setObjectForKey(
      $.NSColor.colorWithCalibratedRedGreenBlueAlpha(0.03, 0.04, 0.07, 0.98),
      $.NSStrokeColorAttributeName
    );
    strokeAttrs.setObjectForKey($.NSNumber.numberWithFloat(8.0), $.NSStrokeWidthAttributeName);

    var fillAttrs = $.NSMutableDictionary.dictionary;
    fillAttrs.setObjectForKey(font, $.NSFontAttributeName);
    fillAttrs.setObjectForKey(
      $.NSColor.colorWithCalibratedRedGreenBlueAlpha(0.99, 0.99, 1.0, 1.0),
      $.NSForegroundColorAttributeName
    );

    var lines = item.text.split("\\n").filter(function (l) { return l.length > 0; });
    var lineMetrics = [];
    var maxLineW = 0;
    var lineGap = 8;
    var totalTextH = 0;
    for (var li = 0; li < lines.length; li++) {
      var nsLine = $.NSString.stringWithString(lines[li]);
      var sz = nsLine.sizeWithAttributes(fillAttrs);
      lineMetrics.push({ nsLine: nsLine, w: sz.width, h: sz.height });
      if (sz.width > maxLineW) maxLineW = sz.width;
      totalTextH += sz.height;
      if (li > 0) totalTextH += lineGap;
    }

    var boxW = Math.min(width - 44, Math.max(Math.ceil(maxLineW) + 52, 180));
    var boxH = Math.ceil(totalTextH) + 28;
    var boxX = Math.round((width - boxW) / 2);
    var boxY = 18;

    // Subtle dark cinema backdrop pill for high readability
    var pill = $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius(
      $.NSMakeRect(boxX, boxY, boxW, boxH),
      14,
      14
    );
    $.NSColor.colorWithCalibratedRedGreenBlueAlpha(0.04, 0.05, 0.09, 0.72).setFill;
    pill.fill;

    // Draw each line dead-center (AppKit y=0 is bottom, so line 0 sits highest)
    var curTopY = boxY + boxH - 14;
    for (var lj = 0; lj < lineMetrics.length; lj++) {
      var m = lineMetrics[lj];
      var drawY = curTopY - m.h;
      var drawX = Math.round((width - m.w) / 2);
      m.nsLine.drawAtPointWithAttributes($.NSMakePoint(drawX, drawY), strokeAttrs);
      m.nsLine.drawAtPointWithAttributes($.NSMakePoint(drawX, drawY), fillAttrs);
      curTopY = drawY - lineGap;
    }

    // Optional amber speaker tag centered right above pill
    if (item.speaker && item.speaker.length > 0 && item.speaker !== "旁白") {
      var spFont = $.NSFont.fontWithNameSize("PingFangSC-Semibold", speakerFontSize);
      if (!spFont || spFont.isNil()) {
        spFont = $.NSFont.boldSystemFontOfSize(speakerFontSize);
      }
      var spAttrs = $.NSMutableDictionary.dictionary;
      spAttrs.setObjectForKey(spFont, $.NSFontAttributeName);
      spAttrs.setObjectForKey(
        $.NSColor.colorWithCalibratedRedGreenBlueAlpha(0.95, 0.68, 0.25, 1.0),
        $.NSForegroundColorAttributeName
      );
      var nsSp = $.NSString.stringWithString(item.speaker);
      var spSz = nsSp.sizeWithAttributes(spAttrs);
      var spW = Math.ceil(spSz.width) + 28;
      var spH = Math.ceil(spSz.height) + 10;
      var spX = Math.round((width - spW) / 2);
      var spY = boxY + boxH + 8;
      var spPill = $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius(
        $.NSMakeRect(spX, spY, spW, spH),
        8,
        8
      );
      $.NSColor.colorWithCalibratedRedGreenBlueAlpha(0.05, 0.06, 0.1, 0.85).setFill;
      spPill.fill;
      nsSp.drawAtPointWithAttributes(
        $.NSMakePoint(Math.round((width - spSz.width) / 2), spY + 5),
        spAttrs
      );
    }

    $.NSGraphicsContext.restoreGraphicsState;

    var pngData = rep.representationUsingTypeProperties(
      $.NSBitmapImageFileTypePNG,
      $.NSDictionary.dictionary
    );
    pngData.writeToFileAtomically(item.outputPath, true);
  }
  return "OK";
}
`;

function wrapSubtitleLine(text: string, maxChars: number): string {
  const clean = text.trim().replace(/\s+/g, " ");
  if (clean.length <= maxChars) return clean;
  // Prefer splitting near Chinese punctuation if available
  const mid = Math.ceil(clean.length / 2);
  let splitIdx = -1;
  for (let offset = 0; offset <= 4; offset++) {
    for (const candidate of [mid + offset, mid - offset]) {
      if (
        candidate > 2 &&
        candidate < clean.length - 2 &&
        /[，。！？、；：]/.test(clean[candidate])
      ) {
        splitIdx = candidate + 1;
        break;
      }
    }
    if (splitIdx !== -1) break;
  }
  if (splitIdx === -1) splitIdx = maxChars;
  return `${clean.slice(0, splitIdx).trim()}\n${clean.slice(splitIdx).trim()}`;
}

/**
 * Burns crisp Chinese short-drama subtitles into an MP4 using macOS native AppKit PNG
 * rasterization + FFmpeg's universal `overlay` filter (works without libass/libfreetype).
 */
export async function burnSubtitlesViaPngOverlay(params: {
  inputVideoPath: string;
  outputVideoPath: string;
  workDir: string;
  videoWidth: number;
  videoHeight: number;
  cues: SubtitleCue[];
}): Promise<boolean> {
  if (process.platform !== "darwin") return false;
  const validCues = params.cues.filter((c) => c.text.trim().length > 0);
  if (validCues.length === 0) return false;

  const isVertical = params.videoHeight > params.videoWidth;
  const stripHeight = isVertical ? 230 : 185;
  const fontSize = isVertical ? 34 : 38;
  const maxChars = isVertical ? 14 : 22;
  const bottomMargin = isVertical ? 90 : 34;

  const manifestItems = validCues.map((cue, idx) => ({
    speaker: cue.speaker || "",
    text: wrapSubtitleLine(cue.text, maxChars),
    outputPath: path.join(params.workDir, `sub_${String(idx).padStart(3, "0")}.png`),
  }));

  const manifestPath = path.join(params.workDir, "sub_manifest.json");
  const scriptPath = path.join(params.workDir, "render_subs.js");

  await fs.writeFile(
    manifestPath,
    JSON.stringify({
      width: params.videoWidth,
      height: stripHeight,
      fontSize,
      items: manifestItems,
    }),
    "utf-8"
  );
  await fs.writeFile(scriptPath, JXA_RENDER_SCRIPT, "utf-8");

  // Render all transparent subtitle PNGs in one fast native AppKit pass
  await execFileAsync("osascript", ["-l", "JavaScript", scriptPath, manifestPath], {
    timeout: 30000,
  });

  // Chain FFmpeg overlay filters timed precisely to each cue
  const ffmpegBin = resolveFfmpegBin();
  const inputs: string[] = ["-y", "-i", params.inputVideoPath];
  for (const item of manifestItems) {
    inputs.push("-i", item.outputPath);
  }

  const filterParts: string[] = [];
  let prev = "[0:v]";
  for (let i = 0; i < validCues.length; i++) {
    const cue = validCues[i];
    const start = Math.max(0, cue.start).toFixed(2);
    const end = Math.max(cue.start + 0.4, cue.end).toFixed(2);
    const out = i === validCues.length - 1 ? "[vsub]" : `[vs${i}]`;
    filterParts.push(
      `${prev}[${i + 1}:v]overlay=x=0:y=H-h-${bottomMargin}:enable='between(t,${start},${end})'${out}`
    );
    prev = out;
  }

  await execFileAsync(
    ffmpegBin,
    [
      ...inputs,
      "-filter_complex",
      filterParts.join(";"),
      "-map",
      "[vsub]",
      "-map",
      "0:a:0?",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "copy",
      "-movflags",
      "+faststart",
      params.outputVideoPath,
    ],
    { timeout: 180000 }
  );

  return true;
}
