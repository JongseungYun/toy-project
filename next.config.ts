import type { NextConfig } from "next";
import { cpSync } from "node:fs";
import { join } from "node:path";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";
import { version } from "pdfjs-dist/package.json";

// 서버에서 보내는 조회도 가로채는 별도 e2e 서버에서만 켠다.
const readTests = process.env.NEXT_TEST_PROXY === "1" && process.env.NODE_ENV !== "production";
const nextConfig: NextConfig = readTests
  ? { distDir: ".next-test-proxy", experimental: { testProxy: true } }
  : {};

export default function config(phase: string): NextConfig {
  // 워커와 한글 문자표는 PDF.js와 같은 버전을 앱 자체에서 제공한다.
  if (phase === PHASE_DEVELOPMENT_SERVER || phase === PHASE_PRODUCTION_BUILD) {
    for (const asset of ["legacy/build/pdf.worker.min.mjs", "cmaps", "standard_fonts", "iccs", "wasm", "LICENSE"]) {
      cpSync(join("node_modules/pdfjs-dist", asset), join("public/pdfjs", version, asset), { recursive: true });
    }
  }
  return nextConfig;
}
