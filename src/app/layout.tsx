import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "剧片工坊 DramaForge · AI 短剧全流程 Agent 工作台",
  description:
    "从剧本构建、人物定妆（Seedream）、分集剧情、分段镜头、分段视频（Seedance）到 FFmpeg 拼接成片的一体化 AI 短剧生产工作台。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen overflow-x-hidden bg-[#0B0C10] text-[#F4F5F7]">
        {children}
      </body>
    </html>
  );
}
