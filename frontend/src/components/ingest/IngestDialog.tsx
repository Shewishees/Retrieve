import { useState } from "react";
import {
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Globe,
  Loader2,
  PenLine,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { ImportNote } from "@/types/dataset";

interface IngestDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (newDatasetId?: number) => void;
  notes: ImportNote[];
}

type IngestTab = "url" | "pdf" | "excel" | "manual";

export function IngestDialog({ open, onOpenChange, onImported, notes }: IngestDialogProps) {
  const [tab, setTab] = useState<IngestTab>("url");
  const [submitting, setSubmitting] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);

  const [urlVal, setUrlVal] = useState("");
  const [urlDomain, setUrlDomain] = useState("");
  const [urlName, setUrlName] = useState("");
  const [urlCustodian, setUrlCustodian] = useState("");
  const [useLlm, setUseLlm] = useState(true);
  const [urlMessage, setUrlMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfDomain, setPdfDomain] = useState("");
  const [pdfName, setPdfName] = useState("");
  const [pdfUrl, setPdfUrl] = useState("");

  const [excelFile, setExcelFile] = useState<File | null>(null);

  const [manDomain, setManDomain] = useState("");
  const [manName, setManName] = useState("");
  const [manUrl, setManUrl] = useState("");
  const [manSummary, setManSummary] = useState("");
  const [manNotes, setManNotes] = useState("");
  const [manSize, setManSize] = useState("");
  const [manCustodian, setManCustodian] = useState("");

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setUrlMessage(null);
    try {
      const res = await api.ingestUrl({
        url: urlVal.trim(),
        domain: urlDomain.trim(),
        name: urlName.trim(),
        custodian: urlCustodian.trim(),
        use_llm: useLlm,
        save_to_db: true,
      });
      toast.success("URL 收录成功！");
      setUrlMessage({ ok: true, text: `已收录：${res.dataset.name}（${res.message}）` });
      onImported(res.dataset.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setUrlMessage({ ok: false, text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePdfSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile) return;
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("file", pdfFile);
      fd.append("domain", pdfDomain.trim());
      fd.append("name", pdfName.trim());
      fd.append("url", pdfUrl.trim());
      const res = await api.ingestPdf(fd);
      toast.success("文档解析并收录成功！");
      onOpenChange(false);
      onImported(res.dataset.id);
    } catch (err) {
      toast.error("收录失败：" + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSubmitting(false);
    }
  };

  const handleExcelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!excelFile) return;
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("file", excelFile);
      const res = await api.ingestExcel(fd);
      toast.success(`批量导入完成：${res.imported} 条记录，${res.notes_saved} 条备注`);
      onOpenChange(false);
      onImported();
    } catch (err) {
      toast.error("导入失败：" + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await api.createDataset({
        domain: manDomain.trim(),
        name: manName.trim(),
        summary: manSummary.trim(),
        purpose_or_notes: manNotes.trim(),
        size_raw: manSize.trim(),
        custodian: manCustodian.trim(),
        links: manUrl.trim() ? [{ label: "", url: manUrl.trim(), is_primary: true }] : [],
      });
      toast.success("数据集已创建并自动生成检索关键词");
      onOpenChange(false);
      onImported(created.id);
    } catch (err) {
      toast.error("创建失败：" + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent maxWidthClass="max-w-2xl">
        <DialogHeader>
          <DialogTitle>收录数据集工作台</DialogTitle>
          <DialogDescription>
            支持公开链接抓取、论文 PDF/文档解析、Excel/CSV 批量导入及手动新建
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <SegmentedControl
            layoutId="ingest-tab-segment"
            size="sm"
            value={tab}
            onValueChange={setTab}
            className="w-full justify-between"
            options={[
              { value: "url", label: "网址抓取", icon: <Globe className="h-3.5 w-3.5" strokeWidth={1.65} /> },
              { value: "pdf", label: "PDF / 文档", icon: <FileText className="h-3.5 w-3.5" strokeWidth={1.65} /> },
              { value: "excel", label: "表格批量", icon: <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.65} /> },
              { value: "manual", label: "手动新建", icon: <PenLine className="h-3.5 w-3.5" strokeWidth={1.65} /> },
            ]}
          />

          {tab === "url" && (
            <form onSubmit={handleUrlSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  公开数据集网址（支持 GitHub / Zenodo / Mendeley / Figshare / UCI / HuggingFace / ArXiv / 官网）
                </label>
                <Input
                  type="url"
                  required
                  value={urlVal}
                  onChange={(e) => setUrlVal(e.target.value)}
                  placeholder="https://zenodo.org/records/..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    领域（可留空自动识别）
                  </label>
                  <Input
                    value={urlDomain}
                    onChange={(e) => setUrlDomain(e.target.value)}
                    placeholder="电池 / 发动机 / 轴承..."
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    数据集名称（可留空）
                  </label>
                  <Input
                    value={urlName}
                    onChange={(e) => setUrlName(e.target.value)}
                    placeholder="自动从页面标题抓取"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    录入负责人（可选）
                  </label>
                  <Input
                    value={urlCustodian}
                    onChange={(e) => setUrlCustodian(e.target.value)}
                    placeholder="姓名"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-[0.78rem] text-[var(--text-secondary)] cursor-pointer select-none">
                <Checkbox
                  checked={useLlm}
                  onCheckedChange={(chk) => setUseLlm(chk === true)}
                />
                <span>若已配置 .env LLM 接口，优先使用 LLM 深度抽取（否则自动用 PHM 规则引擎）</span>
              </label>

              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.65} />}
                {submitting ? "正在抓取并分析..." : "抓取并分析收录"}
              </Button>

              {urlMessage && (
                <div
                  className={`rounded-[12px] border px-3.5 py-2.5 text-[0.78rem] ${
                    urlMessage.ok
                      ? "border-[#C3E6CE] bg-[#E5F4EA] text-[#1B5730] dark:border-[#7DD497]/24 dark:bg-[#7DD497]/14 dark:text-[#88DBA0]"
                      : "border-[#C23B2B]/25 bg-[#C23B2B]/[0.09] text-[#A32E20] dark:border-[#F08074]/25 dark:bg-[#F08074]/12 dark:text-[#F08074]"
                  }`}
                >
                  {urlMessage.text}
                </div>
              )}
            </form>
          )}

          {tab === "pdf" && (
            <form onSubmit={handlePdfSubmit} className="space-y-3.5">
              <label className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-recessed)]/65 px-4 py-7 text-center cursor-pointer hover:bg-[var(--surface-recessed)] transition-colors">
                <UploadCloud className="h-7 w-7 text-[var(--accent)] mb-2" strokeWidth={1.65} />
                <span className="text-[0.8125rem] font-medium text-[var(--text-primary)]">
                  {pdfFile ? pdfFile.name : "点击选择论文 PDF 或说明文档 (.pdf / .md / .txt)"}
                </span>
                <span className="text-[0.7rem] text-[var(--text-muted)] mt-0.5">
                  将自动提取摘要、工况描述并生成检索关键词
                </span>
                <input
                  type="file"
                  accept=".pdf,.md,.txt"
                  required
                  className="hidden"
                  onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    领域（可选）
                  </label>
                  <Input
                    value={pdfDomain}
                    onChange={(e) => setPdfDomain(e.target.value)}
                    placeholder="电池 / 发动机 / 轴承"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    数据集名称（可选）
                  </label>
                  <Input
                    value={pdfName}
                    onChange={(e) => setPdfName(e.target.value)}
                    placeholder="留空从文件提取"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    附带链接（可选）
                  </label>
                  <Input
                    type="url"
                    value={pdfUrl}
                    onChange={(e) => setPdfUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
              </div>

              <Button type="submit" variant="primary" disabled={submitting || !pdfFile}>
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.65} />}
                解析文档并收录
              </Button>
            </form>
          )}

          {tab === "excel" && (
            <div className="space-y-4">
              <form onSubmit={handleExcelSubmit} className="space-y-4">
                <label className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-recessed)]/65 px-4 py-8 text-center cursor-pointer hover:bg-[var(--surface-recessed)] transition-colors">
                  <FileSpreadsheet className="h-7 w-7 text-[var(--accent)] mb-2" strokeWidth={1.65} />
                  <span className="text-[0.8125rem] font-medium text-[var(--text-primary)]">
                    {excelFile ? excelFile.name : "上传性能退化数据集表格 (.xlsx 或 .csv)"}
                  </span>
                  <span className="text-[0.7rem] text-[var(--text-muted)] mt-0.5">
                    兼容腾讯文档 / WPS 导出格式，自动识别超链接与尾注备注
                  </span>
                  <input
                    type="file"
                    accept=".xlsx,.csv"
                    required
                    className="hidden"
                    onChange={(e) => setExcelFile(e.target.files?.[0] || null)}
                  />
                </label>

                <Button type="submit" variant="primary" disabled={submitting || !excelFile}>
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.65} />}
                  一键批量导入并生成关键词
                </Button>
              </form>

              {notes.length > 0 && (
                <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--surface-recessed)] px-3.5 py-2.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setNotesExpanded((v) => !v)}
                    className="flex w-full items-center justify-between font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <span>历史表格导入尾注备注 ({notes.length})</span>
                    <ChevronDown
                      className={cn(
                        "h-3.5 w-3.5 transition-transform duration-150",
                        notesExpanded && "rotate-180"
                      )}
                      strokeWidth={1.65}
                    />
                  </button>
                  {notesExpanded && (
                    <ul className="mt-2 list-disc pl-5 space-y-1 text-[var(--text-muted)]">
                      {notes.map((n, i) => (
                        <li key={i}>
                          <strong className="font-medium text-[var(--text-primary)]">
                            {n.source_file}
                          </strong>{" "}
                          (第 {n.row_num} 行)：{n.note_text}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === "manual" && (
            <form onSubmit={handleManualSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    领域 *
                  </label>
                  <Input
                    required
                    value={manDomain}
                    onChange={(e) => setManDomain(e.target.value)}
                    placeholder="电池 / 发动机 / 轴承"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    数据集名称 *
                  </label>
                  <Input
                    required
                    value={manName}
                    onChange={(e) => setManName(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  数据集链接
                </label>
                <Input
                  type="url"
                  value={manUrl}
                  onChange={(e) => setManUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  简介
                </label>
                <Textarea
                  rows={3}
                  value={manSummary}
                  onChange={(e) => setManSummary(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  用途 / 工况说明
                </label>
                <Textarea
                  rows={2}
                  value={manNotes}
                  onChange={(e) => setManNotes(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    大小
                  </label>
                  <Input
                    value={manSize}
                    onChange={(e) => setManSize(e.target.value)}
                    placeholder="例如：约 200MB"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    负责人
                  </label>
                  <Input
                    value={manCustodian}
                    onChange={(e) => setManCustodian(e.target.value)}
                  />
                </div>
              </div>

              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.65} />}
                新建并自动分析
              </Button>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
