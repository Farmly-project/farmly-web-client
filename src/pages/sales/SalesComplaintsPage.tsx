import React, { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Loader2,
  MessageSquareWarning,
  RefreshCcw,
  RefreshCw,
  X,
  XCircle,
} from "lucide-react";
import {
  extractInternalErrorMessage,
  internalApi,
} from "../../services/internalApi";
import type {
  ComplaintRecord,
  ComplaintStatus,
  PaginationMeta,
} from "../../types/internalTypes";
import {
  formatCurrency,
  formatDate,
  formatDateTime,
} from "../../utils/formatters";

const STATUS_TABS: Array<{ key: ComplaintStatus; label: string }> = [
  { key: "pending", label: "Chờ xử lý (24h)" },
  { key: "resolved", label: "Đã giải quyết" },
  { key: "rejected", label: "Đã từ chối" },
  { key: "approved", label: "Đã duyệt" },
];

const STATUS_BADGE: Record<
  ComplaintStatus,
  { label: string; className: string }
> = {
  pending: {
    label: "Chờ xử lý",
    className: "bg-farmly-cream text-farmly-badge border border-farmly-soft",
  },
  approved: {
    label: "Đã duyệt",
    className: "bg-sky-50 text-sky-700 border border-sky-200",
  },
  resolved: {
    label: "Đã giải quyết",
    className: "bg-farmly-mint text-farmly-dark border border-farmly-soft",
  },
  rejected: {
    label: "Đã từ chối",
    className: "bg-red-50 text-red-700 border border-red-200",
  },
};

const REASON_LABELS: Record<string, string> = {
  damaged: "Dập nát / Hư hỏng khi vận chuyển",
  wrong_item: "Giao sai sản phẩm",
  missing_quantity: "Giao thiếu số lượng",
  expired_or_spoiled: "Hết hạn / Hỏng thối",
  late_delivery: "Giao trễ cam kết 6h",
  other: "Lý do khác",
};

export const SalesComplaintsPage: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState<ComplaintStatus>("pending");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total_items: 0,
    total_pages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<number | null>(null);

  const [rejectNoteMap, setRejectNoteMap] = useState<Record<number, string>>(
    {},
  );
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Modal chi tiết & xử lý nâng cao
  const [detailComplaint, setDetailComplaint] =
    useState<ComplaintRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [handleMode, setHandleMode] = useState<
    "refund" | "replacement" | "reject"
  >("refund");
  const [refundAmountInput, setRefundAmountInput] = useState("");
  const [autoConfirmReplacement, setAutoConfirmReplacement] = useState(true);
  const [salesNoteInput, setSalesNoteInput] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), 5000);
    return () => clearTimeout(timer);
  }, [banner]);

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await internalApi.getComplaints({
        page,
        limit,
        status: statusFilter,
      });
      const payload = res.data.data;
      setComplaints(Array.isArray(payload?.items) ? payload.items : []);
      if (payload?.pagination) {
        setPagination(payload.pagination);
      }
    } catch (err: unknown) {
      setError(
        extractInternalErrorMessage(
          err,
          "Không thể tải danh sách hàng đợi khiếu nại.",
        ),
      );
    } finally {
      setLoading(false);
    }
  }, [page, limit, statusFilter]);

  useEffect(() => {
    let cancelled = false;
    internalApi
      .getComplaints({
        page,
        limit,
        status: statusFilter,
      })
      .then((res) => {
        if (cancelled) return;
        const payload = res.data.data;
        setComplaints(Array.isArray(payload?.items) ? payload.items : []);
        if (payload?.pagination) {
          setPagination(payload.pagination);
        }
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            extractInternalErrorMessage(
              err,
              "Không thể tải danh sách hàng đợi khiếu nại.",
            ),
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [page, limit, statusFilter]);

  const getMaxRefund = (c: ComplaintRecord): number => {
    const unitPrice = Number(c.order_item?.unit_price ?? 0);
    const affectedQty = Number(c.quantity_affected ?? 0);
    return Math.round(unitPrice * affectedQty);
  };

  const openComplaintDetail = async (id: number) => {
    setDetailLoading(true);
    setModalError(null);
    try {
      const res = await internalApi.getComplaintDetail(id);
      const data = res.data.data;
      setDetailComplaint(data);
      const defaultMode =
        data.requested_resolution === "replacement" ? "replacement" : "refund";
      setHandleMode(defaultMode);
      setRefundAmountInput(String(getMaxRefund(data) || ""));
      setAutoConfirmReplacement(true);
      setSalesNoteInput(data.sales_note ?? "");
    } catch (err: unknown) {
      setBanner({
        type: "error",
        text: extractInternalErrorMessage(
          err,
          "Không thể tải chi tiết khiếu nại.",
        ),
      });
    } finally {
      setDetailLoading(false);
    }
  };

  const handleQuickResolve = async (
    c: ComplaintRecord,
    resolution: "refund" | "replacement",
  ) => {
    setProcessingId(c.id);
    try {
      await internalApi.handleComplaint(c.id, {
        action: "approve",
        resolution,
        ...(resolution === "refund"
          ? { refund_amount: getMaxRefund(c) }
          : { auto_confirm_replacement: true }),
        sales_note:
          resolution === "refund"
            ? "Đã duyệt hoàn tiền qua PayOS"
            : "Đã duyệt tạo đơn giao bù 0đ và trừ kho FEFO",
      });
      setBanner({
        type: "success",
        text:
          resolution === "refund"
            ? `Đã duyệt hoàn tiền cho khiếu nại #${c.id}.`
            : `Đã tạo đơn giao bù 0đ cho khiếu nại #${c.id}.`,
      });
      await loadComplaints();
    } catch (err: unknown) {
      setBanner({
        type: "error",
        text: extractInternalErrorMessage(
          err,
          "Không thể xử lý yêu cầu khiếu nại.",
        ),
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleQuickReject = async (c: ComplaintRecord) => {
    const note = rejectNoteMap[c.id]?.trim();
    if (!note) {
      setBanner({
        type: "error",
        text: "Vui lòng nhập lý do từ chối khiếu nại trước khi xác nhận.",
      });
      return;
    }
    setProcessingId(c.id);
    try {
      await internalApi.handleComplaint(c.id, {
        action: "reject",
        sales_note: note,
      });
      setBanner({
        type: "success",
        text: `Đã từ chối khiếu nại #${c.id}.`,
      });
      await loadComplaints();
    } catch (err: unknown) {
      setBanner({
        type: "error",
        text: extractInternalErrorMessage(err, "Không thể từ chối khiếu nại."),
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleModalSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!detailComplaint) return;
    setModalError(null);

    const trimmedNote = salesNoteInput.trim();
    if (handleMode === "reject" && !trimmedNote) {
      setModalError("Khi từ chối khiếu nại bắt buộc nhập lý do vào ghi chú.");
      return;
    }

    const maxRefund = getMaxRefund(detailComplaint);
    let parsedRefund: number | undefined;
    if (handleMode === "refund") {
      parsedRefund = Number(refundAmountInput);
      if (Number.isNaN(parsedRefund) || parsedRefund <= 0) {
        setModalError("Số tiền hoàn phải lớn hơn 0đ.");
        return;
      }
      if (maxRefund > 0 && parsedRefund > maxRefund) {
        setModalError(
          `Số tiền hoàn không được vượt quá giá trị hàng lỗi (${formatCurrency(maxRefund)}).`,
        );
        return;
      }
    }

    setProcessingId(detailComplaint.id);
    try {
      await internalApi.handleComplaint(detailComplaint.id, {
        action: handleMode === "reject" ? "reject" : "approve",
        ...(handleMode !== "reject" ? { resolution: handleMode } : {}),
        ...(handleMode === "refund" ? { refund_amount: parsedRefund } : {}),
        ...(handleMode === "replacement"
          ? { auto_confirm_replacement: autoConfirmReplacement }
          : {}),
        ...(trimmedNote ? { sales_note: trimmedNote } : {}),
      });
      setBanner({
        type: "success",
        text: `Đã xử lý khiếu nại #${detailComplaint.id} thành công.`,
      });
      setDetailComplaint(null);
      await loadComplaints();
    } catch (err: unknown) {
      setModalError(
        extractInternalErrorMessage(err, "Xử lý khiếu nại thất bại."),
      );
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-farmly-soft flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-farmly-dark flex items-center gap-2">
            <MessageSquareWarning size={22} className="text-farmly-badge" />
            Khiếu nại &amp; Đổi trả trong 24h
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Xác minh ảnh/video minh chứng nông sản lỗi, truy vết lô giao và
            duyệt hoàn tiền PayOS hoặc tạo đơn giao bù 0đ
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadComplaints()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-farmly-soft bg-white text-farmly-dark text-xs font-semibold hover:bg-farmly-mint/50 disabled:opacity-60 transition self-start lg:self-auto"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          Làm mới
        </button>
      </div>

      {/* Banner thông báo */}
      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-sm font-medium ${
            banner.type === "success"
              ? "bg-farmly-mint border-farmly-soft text-farmly-dark"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === "success" ? (
              <CheckCircle2 size={17} className="shrink-0" />
            ) : (
              <AlertTriangle size={17} className="shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded-lg hover:bg-white/60 transition"
            aria-label="Đóng thông báo"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Tabs trạng thái */}
      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setStatusFilter(tab.key);
              setPage(1);
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              statusFilter === tab.key
                ? "bg-farmly-dark text-white shadow-sm"
                : "bg-white border border-farmly-soft text-farmly-dark hover:bg-farmly-mint"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 font-medium">
          {error}
        </div>
      )}

      {/* Danh sách khiếu nại */}
      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white p-5 rounded-2xl border border-farmly-soft animate-pulse space-y-3"
            >
              <div className="h-5 w-1/3 rounded bg-farmly-mint/60" />
              <div className="h-14 rounded bg-farmly-mint/35" />
            </div>
          ))}
        </div>
      ) : complaints.length === 0 ? (
        <div className="bg-white p-12 rounded-2xl border border-farmly-soft text-center text-sm text-slate-500">
          Không có yêu cầu khiếu nại nào ở trạng thái{" "}
          <strong>
            {STATUS_TABS.find((t) => t.key === statusFilter)?.label}
          </strong>
          .
        </div>
      ) : (
        <div className="space-y-4">
          {complaints.map((c) => {
            const statusMeta = STATUS_BADGE[c.status] ?? {
              label: c.status,
              className: "bg-slate-100 text-slate-700",
            };
            const maxRefund = getMaxRefund(c);
            const isBusy = processingId === c.id;

            return (
              <div
                key={c.id}
                className="bg-white p-5 rounded-2xl border border-farmly-soft space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-farmly-soft pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-farmly-cream text-farmly-badge text-xs font-bold">
                        Khiếu nại #{c.id}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusMeta.className}`}
                      >
                        {statusMeta.label}
                      </span>
                      <span className="font-bold text-farmly-dark">
                        {c.order_item?.product_name} (SL lỗi:{" "}
                        {c.quantity_affected} / {c.order_item?.quantity})
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5 flex flex-wrap items-center gap-2">
                      <span>
                        Đơn:{" "}
                        <strong className="font-mono text-farmly-dark">
                          {c.order_item?.order?.order_number}
                        </strong>
                      </span>
                      <span>&bull;</span>
                      <span>
                        Khách: {c.order_item?.order?.customer_name} (
                        {c.order_item?.order?.customer_phone})
                      </span>
                      <span>&bull;</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} />
                        {formatDateTime(c.created_at)}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-bold uppercase px-3 py-1 rounded-xl bg-farmly-mint text-farmly-dark">
                      Đề xuất:{" "}
                      {c.requested_resolution === "refund"
                        ? `Hoàn tiền (${formatCurrency(maxRefund)})`
                        : "Giao bù 0đ"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void openComplaintDetail(c.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-farmly-soft text-xs font-semibold text-farmly-dark hover:bg-farmly-mint/60 transition"
                    >
                      <Eye size={13} />
                      Chi tiết
                    </button>
                  </div>
                </div>

                <div className="text-sm text-slate-700 space-y-1">
                  <p>
                    <strong>
                      Lý do ({REASON_LABELS[c.reason] ?? c.reason}):
                    </strong>{" "}
                    {c.description || "Khách không nhập mô tả thêm."}
                  </p>
                  {c.order_item?.batch_allocations &&
                    c.order_item.batch_allocations.length > 0 && (
                      <p className="text-xs text-slate-500">
                        Lô đã xuất:{" "}
                        {c.order_item.batch_allocations
                          .map(
                            (b) =>
                              `${b.batch?.batch_code ?? "N/A"} (SL ${b.quantity}, HSD ${formatDate(b.batch?.exp_date)})`,
                          )
                          .join(" • ")}
                      </p>
                    )}
                </div>

                {/* Ảnh/Video minh chứng */}
                {c.media && c.media.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {c.media.map((m) =>
                      m.media_type === "image" ? (
                        <a
                          key={m.id}
                          href={m.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block"
                        >
                          <img
                            src={m.url}
                            alt="Minh chứng"
                            className="w-24 h-24 object-cover rounded-xl border border-farmly-soft hover:opacity-90 transition"
                          />
                        </a>
                      ) : (
                        <video
                          key={m.id}
                          src={m.url}
                          controls
                          className="w-44 h-24 rounded-xl border border-farmly-soft"
                        />
                      ),
                    )}
                  </div>
                )}

                {/* Kết quả đã xử lý */}
                {c.status !== "pending" && (
                  <div className="p-3 rounded-xl bg-[#F7FBF7] border border-farmly-soft text-xs text-slate-700 space-y-1">
                    {c.refund_amount !== null &&
                      c.refund_amount !== undefined && (
                        <p className="font-bold text-farmly-dot">
                          Số tiền đã hoàn: {formatCurrency(c.refund_amount)}
                        </p>
                      )}
                    {c.sales_note && (
                      <p>
                        <strong>Ghi chú Sales:</strong> {c.sales_note}
                      </p>
                    )}
                    {c.handler && (
                      <p className="text-slate-500">
                        Người xử lý: {c.handler.full_name} ({c.handler.email})
                      </p>
                    )}
                  </div>
                )}

                {/* Thanh hành động nhanh của Sales khi đang pending */}
                {c.status === "pending" && (
                  <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pt-2 border-t border-farmly-soft/60">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleQuickResolve(c, "refund")}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-farmly-dark text-white text-xs font-semibold hover:bg-farmly-dark-hover disabled:opacity-50 transition"
                      >
                        <Check size={14} />
                        Duyệt Hoàn {formatCurrency(maxRefund)}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleQuickResolve(c, "replacement")
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-farmly-dot text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition"
                      >
                        <RefreshCcw size={14} />
                        Tạo đơn Giao bù 0đ
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        placeholder="Nhập lý do nếu từ chối..."
                        value={rejectNoteMap[c.id] || ""}
                        onChange={(e) =>
                          setRejectNoteMap({
                            ...rejectNoteMap,
                            [c.id]: e.target.value,
                          })
                        }
                        className="px-3 py-2 rounded-xl border border-farmly-soft text-xs flex-1 min-w-200px focus:outline-none focus:border-farmly-dark"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleQuickReject(c)}
                        className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-farmly-badge text-white text-xs font-semibold shrink-0 hover:opacity-90 disabled:opacity-50 transition"
                      >
                        <XCircle size={14} />
                        Từ chối
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Phân trang */}
      <div className="bg-white px-4 py-3 rounded-2xl border border-farmly-soft flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
        <div className="flex items-center gap-3">
          <span>
            Hiển thị{" "}
            <strong className="text-farmly-dark">{complaints.length}</strong> /{" "}
            {pagination.total_items} khiếu nại
          </span>
          <select
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(1);
            }}
            className="px-2 py-1 rounded-lg border border-farmly-soft bg-white text-xs"
          >
            <option value={10}>10 / trang</option>
            <option value={20}>20 / trang</option>
            <option value={50}>50 / trang</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-farmly-soft bg-white text-farmly-dark font-semibold disabled:opacity-45 hover:bg-farmly-mint/50 transition"
          >
            <ChevronLeft size={14} />
            Trước
          </button>
          <span className="px-3 py-1 font-semibold text-farmly-dark">
            Trang {pagination.page} / {Math.max(1, pagination.total_pages)}
          </span>
          <button
            type="button"
            disabled={page >= Math.max(1, pagination.total_pages)}
            onClick={() => setPage((p) => p + 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-farmly-soft bg-white text-farmly-dark font-semibold disabled:opacity-45 hover:bg-farmly-mint/50 transition"
          >
            Sau
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Modal Chi tiết & Xử lý Khiếu nại */}
      {(detailLoading || detailComplaint) && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-farmly-soft shadow-xl max-w-2xl w-full overflow-hidden">
            <div className="px-6 py-4 bg-farmly-mint border-b border-farmly-soft flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-farmly-dark">
                  {detailComplaint
                    ? `Chi tiết Khiếu nại #${detailComplaint.id}`
                    : "Đang tải chi tiết khiếu nại..."}
                </h3>
                {detailComplaint && (
                  <p className="text-xs text-slate-600">
                    Đơn {detailComplaint.order_item?.order?.order_number} &bull;{" "}
                    {detailComplaint.order_item?.product_name}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailComplaint(null)}
                className="p-1.5 rounded-lg text-farmly-dark hover:bg-white/70"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 max-h-[82vh] overflow-y-auto space-y-4">
              {detailLoading || !detailComplaint ? (
                <div className="py-10 flex flex-col items-center gap-2 text-sm text-slate-500">
                  <Loader2
                    size={24}
                    className="animate-spin text-farmly-dark"
                  />
                  <span>Đang tải thông tin khiếu nại...</span>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-[#F7FBF7] border border-farmly-soft text-xs">
                    <div className="space-y-1">
                      <p className="font-bold text-farmly-dark">
                        {detailComplaint.order_item?.order?.customer_name}{" "}
                        &bull;{" "}
                        {detailComplaint.order_item?.order?.customer_phone}
                      </p>
                      <p className="text-slate-600">
                        {detailComplaint.order_item?.order?.shipping_address}
                      </p>
                      {detailComplaint.order_item?.order?.delivered_at && (
                        <p className="text-slate-500">
                          Nhận hàng:{" "}
                          {formatDateTime(
                            detailComplaint.order_item.order.delivered_at,
                          )}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1 sm:text-right">
                      <p className="font-bold text-farmly-dark">
                        SL lỗi: {detailComplaint.quantity_affected} /{" "}
                        {detailComplaint.order_item?.quantity}
                      </p>
                      <p className="text-slate-600">
                        Đơn giá:{" "}
                        {formatCurrency(
                          detailComplaint.order_item?.unit_price ?? 0,
                        )}
                      </p>
                      <p className="font-bold text-farmly-badge">
                        Mức hoàn tối đa:{" "}
                        {formatCurrency(getMaxRefund(detailComplaint))}
                      </p>
                    </div>
                  </div>

                  {detailComplaint.replacement_order && (
                    <div className="p-3 rounded-xl bg-farmly-mint/50 border border-farmly-soft text-xs">
                      Đơn giao bù 0đ đã tạo:{" "}
                      <strong className="font-mono text-farmly-dark">
                        {detailComplaint.replacement_order.order_number}
                      </strong>{" "}
                      ({detailComplaint.replacement_order.status})
                    </div>
                  )}

                  {detailComplaint.status === "pending" && (
                    <form
                      onSubmit={handleModalSubmit}
                      className="p-4 rounded-2xl bg-farmly-mint/35 border border-farmly-soft space-y-3"
                    >
                      <h4 className="text-xs font-bold text-farmly-dark uppercase tracking-wider">
                        Phương án xử lý của Sales
                      </h4>

                      {modalError && (
                        <div className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                          {modalError}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {(
                          [
                            { value: "refund", label: "Hoàn tiền" },
                            { value: "replacement", label: "Giao bù 0đ" },
                            { value: "reject", label: "Từ chối" },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setHandleMode(opt.value)}
                            className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                              handleMode === opt.value
                                ? "bg-farmly-dark text-white border-farmly-dark"
                                : "bg-white text-farmly-dark border-farmly-soft hover:bg-farmly-mint/50"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      {handleMode === "refund" && (
                        <div>
                          <label className="block text-xs font-bold text-farmly-dark mb-1">
                            Số tiền hoàn (VNĐ) — Tối đa{" "}
                            {formatCurrency(getMaxRefund(detailComplaint))}
                          </label>
                          <input
                            type="number"
                            min={1000}
                            max={getMaxRefund(detailComplaint) || undefined}
                            value={refundAmountInput}
                            onChange={(e) =>
                              setRefundAmountInput(e.target.value)
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-farmly-soft bg-white text-sm focus:outline-none focus:border-farmly-dark"
                          />
                        </div>
                      )}

                      {handleMode === "replacement" && (
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-farmly-dark cursor-pointer">
                          <input
                            type="checkbox"
                            checked={autoConfirmReplacement}
                            onChange={(e) =>
                              setAutoConfirmReplacement(e.target.checked)
                            }
                            className="accent-[#1e4620]"
                          />
                          Tự động duyệt và trừ kho FEFO ngay cho đơn giao bù 0đ
                        </label>
                      )}

                      <div>
                        <label className="block text-xs font-bold text-farmly-dark mb-1">
                          Ghi chú xử lý / Phản hồi khách hàng{" "}
                          {handleMode === "reject" && (
                            <span className="text-red-500">*</span>
                          )}
                        </label>
                        <textarea
                          rows={2}
                          maxLength={1000}
                          required={handleMode === "reject"}
                          value={salesNoteInput}
                          onChange={(e) => setSalesNoteInput(e.target.value)}
                          placeholder={
                            handleMode === "reject"
                              ? "Bắt buộc nhập lý do từ chối khiếu nại..."
                              : "Ghi chú thêm gửi cho khách hàng..."
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-farmly-soft bg-white text-sm focus:outline-none focus:border-farmly-dark"
                        />
                      </div>

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setDetailComplaint(null)}
                          className="px-4 py-2 rounded-xl border border-farmly-soft bg-white text-xs font-semibold text-farmly-dark"
                        >
                          Đóng
                        </button>
                        <button
                          type="submit"
                          disabled={processingId === detailComplaint.id}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-farmly-dark text-white text-xs font-semibold hover:bg-farmly-dark-hover disabled:opacity-50"
                        >
                          {processingId === detailComplaint.id && (
                            <Loader2 size={14} className="animate-spin" />
                          )}
                          Xác nhận xử lý
                        </button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SalesComplaintsPage;
