import type { NextConfig } from "next";

const config: NextConfig = { serverExternalPackages: ["exceljs", "pg"], devIndicators: false };
export default config;
