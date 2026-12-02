import React, { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  Loader2,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Search,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import {
  extractInternalErrorMessage,
  internalApi,
} from "../../services/internalApi";
import type {
  FefoSuggestResult,
  OrderRecord,
  PaginationMeta,
} from "../../types/internalTypes";
import {
  formatCurrency,
  formatDate,
  formatDateTime,
} from "../../utils/formatters";

type OrderStatusFilter = "" | OrderRecord["status"];

const STATUS_TABS: Array<{ key: OrderStatusFilter; label: string }> = [
  { key: "pending", label: "Chờ duyệt FEFO" },
  { key: "confirmed", label: "Đã xuất kho FEFO" },
  { key: "preparing", label: "Đang đóng gói" },
  { key: "shipping", label: "Đang giao hàng" },
  { key: "delivered", label: "Đã giao" },
  { key: "cancelled", label: "Đã hủy" },
  { key: "", label: "Tất cả" },
];

const STATUS_BADGE: Record<
  OrderRecord["status"],
  { label: string; className: string }
> = {
  pending: {
    label: "Chờ duyệt FEFO",
    className: "bg-farmly-cream text-farmly-badge border border-farmly-soft",
  },
  confirmed: {
    label: "Đã xuất kho FEFO",
    className: "bg-farmly-mint text-farmly-dark border border-farmly-soft",
  },
  preparing: {
    label: "Đang đóng gói",
    className: "bg-sky-50 text-sky-700 border border-sky-200",
  },
  shipping: {
    label: "Đang giao",
    className: "bg-indigo-50 text-indigo-700 border border-indigo-200",
  },
  delivered: {
    label: "Đã giao",
    className: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  },
  cancelled: {
    label: "Đã hủy",
    className: "bg-red-50 text-red-700 border border-red-200",
  },
};

const ORDER_TYPE_LABEL: Record<OrderRecord["order_type"], string> = {
  retail: "Đơn lẻ",
  subscription: "Gói định kỳ",
  replacement: "Giao bù 0đ",
};

const NEXT_STATUS_ACTION: Partial<
  Record<
    OrderRecord["status"],
    { next: "preparing" | "shipping" | "delivered"; label: string }
  >
> = {
  confirmed: { next: "preparing", label: "Chuyển đóng gói" },
  preparing: { next: "shipping", label: "Bắt đầu giao vận" },
  shipping: { next: "delivered", label: "Xác nhận đã giao" },
};

function getFlashSaleEndIso(hours = 24): string {
  return new Date(Date.now() + hours * 3600 * 1000).toISOString();
}

export const SalesOrdersPage: React.FC = () => {
  const [statusFilter, setStatusFilter] =
    useState<OrderStatusFilter>("pending");
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total_items: 0,
    total_pages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<number | null>(null);

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Modal chi tiết đơn & kiểm tra gợi ý FEFO
  const [detailOrder, setDetailOrder] = useState<OrderRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [fefoSuggestions, setFefoSuggestions] = useState<
    Record<number, FefoSuggestResult>
  >({});
  const [fefoLoading, setFefoLoading] = useState(false);

  // Modal hủy đơn
  const [cancelTarget, setCancelTarget] = useState<OrderRecord | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), 5000);
    return () => clearTimeout(timer);
  }, [banner]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await internalApi.getOrders({
        page,
        limit,
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(appliedSearch ? { search: appliedSearch } : {}),
        ...(dateFilter ? { date: dateFilter } : {}),
      });
      const payload = res.data.data;
      setOrders(Array.isArray(payload?.items) ? payload.items : []);
      if (payload?.pagination) {
        setPagination(payload.pagination);
      }
    } catch (err: unknown) {
      setError(
        extractInternalErrorMessage(err, "Không thể tải danh sách đơn hàng."),
      );
    } finally {
      setLoading(false);
    }
  }, [page, limit, statusFilter, appliedSearch, dateFilter]);

  useEffect(() => {
    let cancelled = false;
    internalApi
      .getOrders({
        page,
        limit,
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(appliedSearch ? { search: appliedSearch } : {}),
        ...(dateFilter ? { date: dateFilter } : {}),
      })
      .then((res) => {
        if (cancelled) return;
        const payload = res.data.data;
        setOrders(Array.isArray(payload?.items) ? payload.items : []);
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
              "Không thể tải danh sách đơn hàng.",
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
  }, [page, limit, statusFilter, appliedSearch, dateFilter]);

  const openOrderDetail = async (orderId: number) => {
    setDetailLoading(true);
    setFefoSuggestions({});
    try {
      const res = await internalApi.getOrderDetail(orderId);
      const order = res.data.data;
      setDetailOrder(order);

      // Nếu đơn đang chờ duyệt, tự động tải gợi ý phân bổ FEFO cho từng sản phẩm
      if (
        order?.status === "pending" &&
        order.items &&
        order.items.length > 0
      ) {
        setFefoLoading(true);
        try {
          const results = await Promise.all(
            order.items.map((item) =>
              internalApi
                .suggestFefo(item.product_id, item.quantity)
                .then((r) => [item.product_id, r.data.data] as const),
            ),
          );
          setFefoSuggestions(Object.fromEntries(results));
        } catch {
          // Bỏ qua nếu không tải được gợi ý FEFO phụ
        } finally {
          setFefoLoading(false);
        }
      }
    } catch (err: unknown) {
      setBanner({
        type: "error",
        text: extractInternalErrorMessage(
          err,
          "Không thể tải chi tiết đơn hàng.",
        ),
      });
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmFefo = async (order: OrderRecord) => {
    setProcessingId(order.id);
    try {
      const res = await internalApi.confirmOrderFefo(order.id);
      setBanner({
        type: "success",
        text: `Đã duyệt đơn ${order.order_number} và tự động phân bổ trừ kho theo lô FEFO.`,
      });
      if (detailOrder?.id === order.id) {
        setDetailOrder(res.data.data);
      }
      await loadOrders();
    } catch (err: unknown) {
      setBanner({
        type: "error",
        text: extractInternalErrorMessage(
          err,
          "Không đủ tồn kho các lô còn hạn để duyệt đơn.",
        ),
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleNextStatus = async (order: OrderRecord) => {
    const action = NEXT_STATUS_ACTION[order.status];
    if (!action) return;
    setProcessingId(order.id);
    try {
      const res = await internalApi.updateOrderStatus(order.id, action.next);
      setBanner({
        type: "success",
        text: `Đã cập nhật đơn ${order.order_number} sang trạng thái "${STATUS_BADGE[action.next].label}".`,
      });
      if (detailOrder?.id === order.id) {
        setDetailOrder(res.data.data);
      }
      await loadOrders();
    } catch (err: unknown) {
      setBanner({
        type: "error",
        text: extractInternalErrorMessage(
          err,
          "Không thể cập nhật trạng thái giao hàng.",
        ),
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleCancelSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    const trimmedReason = cancelReason.trim();
    if (cancelTarget.status !== "pending" && !trimmedReason) {
      setCancelError(
        "Vui lòng nhập lý do hủy đơn khi hủy đơn đã xác nhận/đang giao.",
      );
      return;
    }

    setCancelSubmitting(true);
    setCancelError(null);
    try {
      if (cancelTarget.status === "pending") {
        await internalApi.cancelOrder(
          cancelTarget.id,
          trimmedReason || undefined,
        );
      } else {
        await internalApi.updateOrderStatus(
          cancelTarget.id,
          "cancelled",
          trimmedReason,
        );
      }
      setBanner({
        type: "success",
        text:
          cancelTarget.status === "pending"
            ? `Đã hủy đơn ${cancelTarget.order_number}.`
            : `Đã hủy đơn ${cancelTarget.order_number} và hoàn trả tồn kho về các lô FEFO.`,
      });
      if (detailOrder?.id === cancelTarget.id) {
        setDetailOrder(null);
      }
      setCancelTarget(null);
      setCancelReason("");
      await loadOrders();
    } catch (err: unknown) {
      setCancelError(
        extractInternalErrorMessage(err, "Không thể hủy đơn hàng."),
      );
    } finally {
      setCancelSubmitting(false);
    }
  };

  const handleQuickFlashSale = async (
    batchId: number,
    batchCode: string,
    suggestedBasePrice = 30000,
  ) => {
    const discountPrice = Math.max(1000, Math.round(suggestedBasePrice * 0.7));
    try {
      await internalApi.setBatchFlashSale(batchId, {
        flash_sale_price: discountPrice,
        flash_sale_ends_at: getFlashSaleEndIso(24),
      });
      setBanner({
        type: "success",
        text: `Đã bật Flash Sale ${formatCurrency(discountPrice)} (24h) cho lô ${batchCode}.`,
      });
      if (detailOrder) {
        void openOrderDetail(detailOrder.id);
      }
    } catch (err: unknown) {
      setBanner({
        type: "error",
        text: extractInternalErrorMessage(
          err,
          "Không thể cấu hình Flash Sale cho lô hàng.",
        ),
      });
    }
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setAppliedSearch(searchInput.trim());
    setPage(1);
  };

  const handleResetFilters = () => {
    setStatusFilter("pending");
    setSearchInput("");
    setAppliedSearch("");
    setDateFilter("");
    setPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-farmly-soft flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-farmly-dark flex items-center gap-2">
            <PackageCheck size={22} className="text-farmly-dot" />
            Duyệt đơn FEFO &amp; Điều phối Giao vận
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Kiểm tra gợi ý xuất kho FEFO (hạn dùng gần nhất trước), duyệt trừ
            kho tự động và cập nhật tiến độ giao hàng 6h
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadOrders()}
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
            key={tab.key || "all"}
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

      {/* Thanh tìm kiếm & Lọc ngày */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-white p-4 rounded-2xl border border-farmly-soft flex flex-wrap items-center gap-3"
      >
        <div className="relative flex-1 min-w-220px">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            maxLength={100}
            placeholder="Tìm mã đơn, tên khách hàng hoặc SĐT..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-farmly-soft text-sm focus:outline-none focus:border-farmly-dark"
          />
        </div>

        <div className="flex items-center gap-2">
          <Calendar size={15} className="text-slate-400" />
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-farmly-soft text-sm bg-white focus:outline-none focus:border-farmly-dark"
          />
        </div>

        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-farmly-dark text-white text-xs font-bold hover:bg-farmly-dark-hover transition"
        >
          Tìm kiếm
        </button>

        <button
          type="button"
          onClick={handleResetFilters}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-farmly-soft text-xs font-semibold text-slate-600 hover:bg-farmly-mint/50 transition"
        >
          <RotateCcw size={13} />
          Đặt lại
        </button>
      </form>

      {error && (
        <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 font-medium">
          {error}
        </div>
      )}

      {/* Bảng Đơn hàng */}
      <div className="bg-white rounded-2xl border border-farmly-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-farmly-mint text-farmly-dark font-semibold border-b border-farmly-soft">
              <tr>
                <th className="px-4 py-3">Mã đơn</th>
                <th className="px-4 py-3">Khách nhận &amp; Địa chỉ</th>
                <th className="px-4 py-3">Loại / Thanh toán</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Tổng tiền</th>
                <th className="px-4 py-3 text-right">Xử lý</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-farmly-soft/60">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={6} className="px-4 py-3.5">
                      <div className="h-10 rounded-xl bg-farmly-mint/40" />
                    </td>
                  </tr>
                ))
              ) : orders.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-12 text-center text-sm text-slate-500"
                  >
                    Không có đơn hàng nào phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                orders.map((ord) => {
                  const badge = STATUS_BADGE[ord.status] ?? {
                    label: ord.status,
                    className: "bg-slate-100 text-slate-700",
                  };
                  const nextAction = NEXT_STATUS_ACTION[ord.status];
                  const payment = ord.payments?.[0];
                  const isBusy = processingId === ord.id;

                  return (
                    <tr
                      key={ord.id}
                      className="hover:bg-farmly-mint/20 transition"
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono font-bold text-farmly-dark">
                          {ord.order_number}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatDateTime(ord.created_at)}
                        </p>
                      </td>

                      <td className="px-4 py-3 min-w-220px">
                        <p className="font-semibold text-farmly-dark">
                          {ord.customer_name} &bull; {ord.customer_phone}
                        </p>
                        <p className="text-xs text-slate-500 line-clamp-1">
                          {ord.shipping_address}
                        </p>
                        {ord.items && ord.items.length > 0 && (
                          <p className="text-[11px] text-farmly-dot font-medium mt-0.5">
                            {ord.items.length} sản phẩm (
                            {ord.items
                              .map((i) => `${i.product_name} ×${i.quantity}`)
                              .slice(0, 2)
                              .join(", ")}
                            {ord.items.length > 2 ? "..." : ""})
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-farmly-mint text-farmly-dark text-xs font-semibold">
                          {ORDER_TYPE_LABEL[ord.order_type] ?? ord.order_type}
                        </span>
                        {payment && (
                          <p className="text-[11px] text-slate-500 mt-1 uppercase">
                            {payment.payment_method} &bull; {payment.status}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-right font-bold text-farmly-dark whitespace-nowrap">
                        {formatCurrency(ord.total_amount)}
                        <p className="text-[11px] font-normal text-slate-500">
                          Ship: {formatCurrency(ord.shipping_fee)}
                        </p>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openOrderDetail(ord.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-farmly-soft text-farmly-dark text-xs font-semibold hover:bg-farmly-mint/60 transition"
                          >
                            <Eye size={13} />
                            Chi tiết &amp; FEFO
                          </button>

                          {ord.status === "pending" && (
                            <button
                              type="button"
                              onClick={() => void handleConfirmFefo(ord)}
                              disabled={isBusy}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-farmly-dark text-white text-xs font-semibold hover:bg-farmly-dark-hover disabled:opacity-50 transition"
                            >
                              {isBusy ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <CheckCircle2 size={13} />
                              )}
                              {isBusy ? "Đang trừ kho..." : "Duyệt & Trừ FEFO"}
                            </button>
                          )}

                          {nextAction && (
                            <button
                              type="button"
                              onClick={() => void handleNextStatus(ord)}
                              disabled={isBusy}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-farmly-dot text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition"
                            >
                              {isBusy ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Truck size={13} />
                              )}
                              {nextAction.label}
                            </button>
                          )}

                          {ord.status !== "delivered" &&
                            ord.status !== "cancelled" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelTarget(ord);
                                  setCancelReason("");
                                  setCancelError(null);
                                }}
                                disabled={isBusy}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-farmly-cream text-farmly-badge text-xs font-semibold hover:opacity-85 disabled:opacity-50 transition"
                              >
                                <XCircle size={13} />
                                Hủy
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Phân trang */}
        <div className="px-4 py-3 bg-[#F7FBF7] border-t border-farmly-soft flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-3">
            <span>
              Hiển thị{" "}
              <strong className="text-farmly-dark">{orders.length}</strong> /{" "}
              {pagination.total_items} đơn hàng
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
      </div>

      {/* Modal Chi tiết Đơn hàng & Phân bổ FEFO */}
      {(detailLoading || detailOrder) && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-farmly-soft shadow-xl max-w-3xl w-full overflow-hidden">
            <div className="px-6 py-4 bg-farmly-mint border-b border-farmly-soft flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-farmly-dark">
                  {detailOrder
                    ? `Chi tiết Đơn ${detailOrder.order_number}`
                    : "Đang tải chi tiết đơn hàng..."}
                </h3>
                {detailOrder && (
                  <p className="text-xs text-slate-600 mt-0.5">
                    {ORDER_TYPE_LABEL[detailOrder.order_type]} &bull; Đặt lúc{" "}
                    {formatDateTime(detailOrder.created_at)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="p-1.5 rounded-lg text-farmly-dark hover:bg-white/70 transition"
                aria-label="Đóng"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 max-h-[82vh] overflow-y-auto space-y-5">
              {detailLoading || !detailOrder ? (
                <div className="py-12 flex flex-col items-center gap-2 text-sm text-slate-500">
                  <Loader2
                    size={24}
                    className="animate-spin text-farmly-dark"
                  />
                  <span>Đang tải thông tin đơn hàng &amp; lô FEFO...</span>
                </div>
              ) : (
                <>
                  {/* Thông tin nhận hàng */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-[#F7FBF7] border border-farmly-soft text-xs">
                    <div className="space-y-1">
                      <p className="text-slate-500 font-semibold uppercase">
                        Người nhận &amp; Địa chỉ
                      </p>
                      <p className="text-sm font-bold text-farmly-dark">
                        {detailOrder.customer_name} &bull;{" "}
                        {detailOrder.customer_phone}
                      </p>
                      <p className="text-slate-600">
                        {detailOrder.shipping_address}
                      </p>
                      {detailOrder.customer_note && (
                        <p className="text-farmly-badge font-medium pt-1">
                          Ghi chú: {detailOrder.customer_note}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1 sm:text-right">
                      <p className="text-slate-500 font-semibold uppercase">
                        Thanh toán &amp; Trạng thái
                      </p>
                      <p className="text-sm font-extrabold text-farmly-dark">
                        Tổng: {formatCurrency(detailOrder.total_amount)}
                      </p>
                      <p className="text-slate-600">
                        Phí ship ({detailOrder.distance_km} km):{" "}
                        {formatCurrency(detailOrder.shipping_fee)}
                      </p>
                      {detailOrder.delivered_at && (
                        <p className="text-emerald-700 font-semibold">
                          Giao lúc: {formatDateTime(detailOrder.delivered_at)}
                        </p>
                      )}
                      {detailOrder.cancel_reason && (
                        <p className="text-red-600 font-semibold">
                          Lý do hủy: {detailOrder.cancel_reason}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Danh sách sản phẩm + Lô FEFO */}
                  <div className="space-y-3">
                    <h4 className="text-sm font-bold text-farmly-dark flex items-center justify-between">
                      <span>Sản phẩm &amp; Phân bổ Lô FEFO</span>
                      {fefoLoading && (
                        <span className="text-xs font-normal text-slate-500 inline-flex items-center gap-1">
                          <Loader2 size={12} className="animate-spin" />
                          Đang kiểm tra tồn FEFO...
                        </span>
                      )}
                    </h4>

                    {(detailOrder.items ?? []).map((item) => {
                      const allocations =
                        item.batch_allocations ?? item.order_details ?? [];
                      const fefoPreview = fefoSuggestions[item.product_id];

                      return (
                        <div
                          key={item.id}
                          className="p-4 rounded-2xl border border-farmly-soft bg-white space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="font-bold text-farmly-dark text-sm">
                                {item.product_name}
                              </p>
                              <p className="text-xs text-slate-500">
                                Số lượng đặt: <strong>{item.quantity}</strong>{" "}
                                &times; {formatCurrency(item.unit_price)}
                              </p>
                            </div>
                            <span className="font-bold text-farmly-dark text-sm">
                              {formatCurrency(item.unit_price * item.quantity)}
                            </span>
                          </div>

                          {/* Nếu đã xuất kho: hiển thị lô đã trừ */}
                          {allocations.length > 0 && (
                            <div className="p-3 rounded-xl bg-farmly-mint/45 border border-farmly-soft text-xs space-y-1.5">
                              <p className="font-bold text-farmly-dark">
                                Lô đã xuất kho theo FEFO:
                              </p>
                              {allocations.map((a) => (
                                <div
                                  key={a.id}
                                  className="flex items-center justify-between text-slate-700"
                                >
                                  <span className="font-mono font-semibold text-farmly-dark">
                                    {a.batch?.batch_code ?? `Lô #${a.batch_id}`}
                                  </span>
                                  <span>
                                    SL: <strong>{a.quantity}</strong> &bull;
                                    HSD: {formatDate(a.batch?.exp_date)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Nếu đang pending: hiển thị gợi ý FEFO từ GET /batches/fefo/suggest */}
                          {detailOrder.status === "pending" && fefoPreview && (
                            <div
                              className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                                fefoPreview.is_sufficient
                                  ? "bg-[#F7FBF7] border-farmly-soft"
                                  : "bg-red-50 border-red-200"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-farmly-dark">
                                  Dự kiến phân bổ FEFO (Khả dụng:{" "}
                                  {fefoPreview.total_available_quantity})
                                </span>
                                {fefoPreview.is_sufficient ? (
                                  <span className="px-2 py-0.5 rounded-full bg-farmly-mint text-farmly-dark font-bold text-[11px]">
                                    Đủ hàng xuất kho
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full bg-red-600 text-white font-bold text-[11px]">
                                    Thiếu {fefoPreview.shortage_quantity}
                                  </span>
                                )}
                              </div>

                              {(fefoPreview.allocations ?? []).map((alloc) => (
                                <div
                                  key={alloc.batch_id}
                                  className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-farmly-soft/50"
                                >
                                  <div>
                                    <span className="font-mono font-bold text-farmly-dark">
                                      #{alloc.priority} {alloc.batch_code}
                                    </span>
                                    <span className="text-slate-500 ml-2">
                                      HSD: {formatDate(alloc.exp_date)}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-farmly-dot font-bold">
                                      Lấy {alloc.allocated_quantity} /{" "}
                                      {alloc.available_quantity}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleQuickFlashSale(
                                          alloc.batch_id,
                                          alloc.batch_code,
                                          item.unit_price,
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-farmly-cream text-farmly-badge font-bold hover:opacity-85"
                                      title="Bật Flash Sale -30% cho lô này"
                                    >
                                      <Flame size={11} />
                                      Xả -30%
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Hành động nhanh trong modal */}
                  <div className="flex flex-wrap justify-end gap-2.5 pt-3 border-t border-farmly-soft">
                    {detailOrder.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => void handleConfirmFefo(detailOrder)}
                        disabled={processingId === detailOrder.id}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-farmly-dark text-white text-xs font-semibold hover:bg-farmly-dark-hover disabled:opacity-50"
                      >
                        <CheckCircle2 size={14} />
                        Duyệt đơn &amp; Trừ kho FEFO
                      </button>
                    )}

                    {NEXT_STATUS_ACTION[detailOrder.status] && (
                      <button
                        type="button"
                        onClick={() => void handleNextStatus(detailOrder)}
                        disabled={processingId === detailOrder.id}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-farmly-dot text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                      >
                        <Truck size={14} />
                        {NEXT_STATUS_ACTION[detailOrder.status]?.label}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setDetailOrder(null)}
                      className="px-4 py-2 rounded-xl border border-farmly-soft text-xs font-semibold text-farmly-dark hover:bg-farmly-mint/50"
                    >
                      Đóng
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Hủy đơn hàng */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-farmly-soft shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 bg-farmly-cream border-b border-farmly-soft flex items-center justify-between">
              <div className="flex items-center gap-2 text-farmly-badge">
                <XCircle size={18} />
                <h3 className="font-bold text-sm">
                  Hủy đơn {cancelTarget.order_number}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                disabled={cancelSubmitting}
                className="p-1 rounded-lg text-farmly-badge hover:bg-white/60"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCancelSubmit} className="p-5 space-y-4">
              {cancelError && (
                <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                  {cancelError}
                </div>
              )}

              <p className="text-xs text-slate-600">
                {cancelTarget.status === "pending"
                  ? "Đơn hàng chưa trừ kho. Bạn có thể hủy nhanh đơn này."
                  : "Đơn hàng đã trừ kho FEFO. Khi hủy, hệ thống sẽ tự động hoàn trả số lượng về các lô tương ứng."}
              </p>

              <div>
                <label className="block text-xs font-bold text-farmly-dark mb-1">
                  Lý do hủy đơn{" "}
                  {cancelTarget.status !== "pending" && (
                    <span className="text-red-500">*</span>
                  )}
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  required={cancelTarget.status !== "pending"}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Nhập lý do hủy đơn (tối đa 500 ký tự)..."
                  className="w-full px-3.5 py-2 rounded-xl border border-farmly-soft text-sm focus:outline-none focus:border-farmly-dark"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  disabled={cancelSubmitting}
                  className="px-4 py-2 rounded-xl border border-farmly-soft text-xs font-semibold text-farmly-dark hover:bg-farmly-mint/50"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={cancelSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-farmly-badge text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60"
                >
                  {cancelSubmitting && (
                    <Loader2 size={14} className="animate-spin" />
                  )}
                  Xác nhận hủy đơn
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default SalesOrdersPage;
