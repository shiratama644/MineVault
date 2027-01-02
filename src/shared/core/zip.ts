/**
 * ZIP 書き出しの公開入口（層 2）。UI（features・app）は adapters を直接 import せず、ここを経由する（AR-3）。
 */
export { buildZip, type ZipBuildEntry } from "@shared/infra/adapters/zipExport"
