import type { NextConfig } from "next";

const pages = process.env.NEXT_PUBLIC_DEPLOY_TARGET === "github-pages";
const basePath = pages ? "/excelencia-5-estrelas-2027" : "";

const nextConfig: NextConfig = {
  ...(pages ? { output: "export" as const, basePath, trailingSlash: true } : {}),
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  images: { unoptimized: true },
};

export default nextConfig;
