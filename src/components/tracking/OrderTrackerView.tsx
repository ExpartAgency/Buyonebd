import React, { useEffect, useState } from 'react';
import {
  Search,
  Package,
  Truck,
  MapPin,
  Phone,
  MessageSquare,
  ArrowLeft,
  Printer,
  User
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { Order } from '../../types';

const safeNum = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const getItemUnitPrice = (item: any): number =>
  safeNum(item?.price ?? item?.unitPrice ?? item?.product?.price, 0);

const getItemQuantity = (item: any): number =>
  Math.max(1, Math.round(safeNum(item?.quantity, 1)));

export const OrderTrackerView: React.FC = () => {
  const {
    orders,
    settings,
    trackingSearchQuery,
    setActiveView,
    setIsWhatsAppOpen,
    startAICall,
    addToast,
    lang,
    t
  } = useStore();

  const [query, setQuery] = useState(trackingSearchQuery || orders[0]?.id || 'BD-98241');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(() => {
    if (trackingSearchQuery) {
      const clean = trackingSearchQuery.trim().toUpperCase();
      const cleanDigits = trackingSearchQuery.replace(/[^0-9]/g, '');
      const found = orders.find(
        (o) =>
          String(o.id || '').toUpperCase() === clean ||
          (cleanDigits.length >= 4 &&
            String(o.customer?.phone || '').replace(/[^0-9]/g, '').includes(cleanDigits)) ||
          String(o.courier?.trackingCode || '').toUpperCase() === clean
      );
      if (found) return found;
    }
    return orders[0] || null;
  });

  useEffect(() => {
    if (trackingSearchQuery) {
      setQuery(trackingSearchQuery);
      const clean = trackingSearchQuery.trim().toUpperCase();
      const cleanDigits = trackingSearchQuery.replace(/[^0-9]/g, '');
      const found = orders.find(
        (o) =>
          String(o.id || '').toUpperCase() === clean ||
          (cleanDigits.length >= 4 &&
            String(o.customer?.phone || '').replace(/[^0-9]/g, '').includes(cleanDigits)) ||
          String(o.courier?.trackingCode || '').toUpperCase() === clean
      );
      if (found) {
        setSelectedOrder(found);
        return;
      }
    }
    if (!selectedOrder && orders.length > 0) {
      setSelectedOrder(orders[0]);
      if (!trackingSearchQuery) setQuery(orders[0].id);
    }
  }, [trackingSearchQuery, orders]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim().toUpperCase();
    if (!clean) return;

    const cleanDigits = query.replace(/[^0-9]/g, '');
    const matched = orders.find(
      (o) =>
        String(o.id || '').toUpperCase() === clean ||
        (cleanDigits.length >= 4 &&
          String(o.customer?.phone || '').replace(/[^0-9]/g, '').includes(cleanDigits)) ||
        String(o.courier?.trackingCode || '').toUpperCase() === clean
    );

    if (matched) {
      setSelectedOrder(matched);
    } else {
      addToast(
        'warning',
        t('অর্ডার পাওয়া যায়নি', 'Order Not Found'),
        t(
          'এই নম্বরে কোনো অর্ডার খুঁজে পাওয়া যায়নি। অনুগ্রহ করে সঠিক অর্ডার আইডি বা মোবাইল নম্বর দিন।',
          'No order found with this ID or phone number.'
        )
      );
    }
  };

  const getStepProgress = (status?: Order['status']) => {
    switch (status) {
      case 'pending': return 1;
      case 'ai_confirmed': return 2;
      case 'processing': return 3;
      case 'shipped': return 4;
      case 'delivered': return 5;
      case 'cancelled': return 0;
      default: return 1;
    }
  };

  const currentStep = selectedOrder ? getStepProgress(selectedOrder.status) : 1;
  const safeItems = Array.isArray(selectedOrder?.items) ? selectedOrder.items.filter(Boolean) : [];
  const safeCourierHistory = Array.isArray(selectedOrder?.courier?.history)
    ? selectedOrder.courier.history.filter(Boolean)
    : [];
  const safeCustomerPhone = String(selectedOrder?.customer?.phone || '');
  const waCustomerDigits = safeCustomerPhone.replace(/[^0-9]/g, '');
  const waCustomerHrefPhone = waCustomerDigits.startsWith('88') ? waCustomerDigits : `88${waCustomerDigits}`;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-5 w-full overflow-hidden">
      {/* Top back button and title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <button
            onClick={() => setActiveView('store')}
            className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-emerald-600 transition-colors mb-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('স্টোরফ্রন্টে ফিরে যান', 'Back to Store')}
          </button>
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t('রিয়েল-টাইম অর্ডার ও পার্সেল ট্র্যাকিং', 'Real-Time Order & Parcel Tracker')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {t('আপনার অর্ডার আইডি (যেমন BD-98241) বা মোবাইল নম্বর দিয়ে পার্সেল ট্র্যাক করুন', 'Enter Order ID or phone number to see live status')}
          </p>
        </div>

        {selectedOrder && (
          <button
            onClick={handlePrint}
            className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 px-3.5 py-2 rounded-xl font-bold text-xs shadow-sm cursor-pointer transition-all w-fit shrink-0"
          >
            <Printer className="w-4 h-4" />
            {t('চালান প্রিন্ট করুন', 'Print Invoice')}
          </button>
        )}
      </div>

      {/* Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 sm:w-5 sm:h-5 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('অর্ডার আইডি (যেমন BD-98241) বা ফোন নম্বর লিখুন...', 'Enter Order ID (e.g. BD-98241) or phone number...')}
              className="w-full pl-10 sm:pl-11 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
            />
          </div>
          <button
            type="submit"
            className="w-full sm:w-auto px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold text-xs sm:text-sm rounded-xl transition-all shadow-md shadow-emerald-600/20 cursor-pointer shrink-0"
          >
            {t('ট্র্যাক করুন', 'Track Order')}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] sm:text-xs text-slate-500">
          <span>{t('স্যাম্পল অর্ডার:', 'Sample orders:')}</span>
          {orders.slice(0, 3).map((o) => (
            <button
              key={o.id}
              onClick={() => {
                setQuery(o.id);
                setSelectedOrder(o);
              }}
              className="px-2 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-600 rounded-lg font-mono text-[11px] font-semibold transition-colors cursor-pointer"
            >
              #{o.id} ({String(o.customer?.name || 'Customer').split(' ')[0]})
            </button>
          ))}
        </div>
      </div>

      {/* Tracking Details View */}
      {selectedOrder ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 min-w-0">
          {/* Main Status & Timeline */}
          <div className="lg:col-span-2 space-y-5 min-w-0">
            {/* Status Card Header */}
            <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div className="min-w-0">
                  <span className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider">
                    {t('অর্ডার নম্বর', 'Order Number')}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 mt-0.5">
                    <h2 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white font-mono">
                      #{selectedOrder.id}
                    </h2>
                    <span
                      className={`text-[10px] sm:text-xs font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                        selectedOrder.status === 'delivered'
                          ? 'bg-emerald-100 text-emerald-700'
                          : selectedOrder.status === 'shipped'
                          ? 'bg-blue-100 text-blue-700'
                          : selectedOrder.status === 'ai_confirmed'
                          ? 'bg-purple-100 text-purple-700'
                          : selectedOrder.status === 'cancelled'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {selectedOrder.status === 'ai_confirmed'
                        ? t('এআই কল ভেরিফাইড', 'AI Verified')
                        : selectedOrder.status === 'shipped'
                        ? t('কুরিয়ার ট্রানজিটে', 'In Transit')
                        : selectedOrder.status === 'delivered'
                        ? t('ডেলিভারি সম্পন্ন', 'Delivered')
                        : selectedOrder.status === 'cancelled'
                        ? t('বাতিলকৃত', 'Cancelled')
                        : t('অপেক্ষমান', 'Pending')}
                    </span>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <span className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider">
                    {t('সম্ভাব্য ডেলিভারি', 'Estimated Delivery')}
                  </span>
                  <p className="text-xs sm:text-sm font-bold text-emerald-600 mt-0.5">
                    {selectedOrder.courier?.estimatedDelivery || '24-72h'}
                  </p>
                </div>
              </div>

              {/* Mobile-Responsive 5-Step Progress Milestones */}
              <div className="mt-6 mb-3">
                <div className="grid grid-cols-5 gap-1 relative">
                  <div className="absolute top-3.5 sm:top-4 left-4 sm:left-6 right-4 sm:right-6 h-1 bg-slate-200 dark:bg-slate-800 -z-0">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(0, ((currentStep - 1) / 4) * 100))}%` }}
                    />
                  </div>

                  {[
                    { step: 1, bn: 'অর্ডার', en: 'Placed' },
                    { step: 2, bn: 'এআই কল', en: 'AI Call' },
                    { step: 3, bn: 'প্যাকড', en: 'Packed' },
                    { step: 4, bn: 'ট্রানজিট', en: 'Transit' },
                    { step: 5, bn: 'ডেলিভার্ড', en: 'Delivered' }
                  ].map((s) => (
                    <div key={s.step} className="flex flex-col items-center text-center relative z-10 min-w-0">
                      <div
                        className={`w-7 h-7 sm:w-9 sm:h-9 rounded-full flex items-center justify-center font-bold text-[10px] sm:text-xs transition-colors ${
                          currentStep >= s.step
                            ? 'bg-emerald-600 text-white shadow-md shadow-emerald-500/30'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {currentStep >= s.step ? '✓' : s.step}
                      </div>
                      <span className="text-[9px] sm:text-[11px] font-bold text-slate-700 dark:text-slate-300 mt-1.5 leading-tight break-words px-0.5">
                        {t(s.bn, s.en)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* AI Call Status Banner */}
              <div className="mt-5 bg-slate-900 text-white rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-slate-800">
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold shrink-0">
                    🤖
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-slate-200 flex flex-wrap items-center gap-1.5">
                      <span>{t('অটোমেটেড এআই ভয়েস কল হিস্টোরি', 'Automated AI Voice Call Status')}</span>
                      {selectedOrder.aiCallStatus?.called && (
                        <span className="bg-emerald-500 text-slate-950 text-[10px] font-black px-1.5 py-0.5 rounded-full">
                          {t('সম্পন্ন', 'Done')}
                        </span>
                      )}
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-0.5 break-words">
                      {selectedOrder.aiCallStatus?.called
                        ? t(
                            `এআই কল সময়: ${selectedOrder.aiCallStatus?.callTimestamp || 'আজ'} | কাস্টমার নিশ্চিতকৃত`,
                            `Call logged: ${selectedOrder.aiCallStatus?.callTimestamp || 'Today'} | Customer verified`
                          )
                        : t('অর্ডারটি এখনো এআই কলের অপেক্ষায় রয়েছে।', 'Awaiting automated AI confirmation call.')}
                    </p>
                  </div>
                </div>

                {!selectedOrder.aiCallStatus?.called && (
                  <button
                    onClick={() => startAICall(selectedOrder)}
                    className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl shadow cursor-pointer transition-colors shrink-0 w-full sm:w-auto"
                  >
                    {t('এখনই কল করুন', 'Call Now (Test)')}
                  </button>
                )}
              </div>
            </div>

            {/* Courier Dispatch & Timeline Details */}
            <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-6 shadow-sm border border-slate-200 dark:border-slate-800 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3 mb-4">
                <h3 className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm flex items-center gap-2">
                  <Truck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{t('কুরিয়ার ট্র্যাকিং ও লোকেশন হিস্টোরি', 'Live Courier Tracking Updates')}</span>
                </h3>
                <span className="font-mono text-[11px] sm:text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 break-all">
                  {selectedOrder.courier?.provider || 'Steadfast'}: {selectedOrder.courier?.trackingCode || t('অপেক্ষমাণ', 'Pending')}
                </span>
              </div>

              {selectedOrder.courier?.riderName && (
                <div className="mb-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {t('ডেলিভারি রাইডার:', 'Delivery Rider:')} {selectedOrder.courier.riderName}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                        {t('কুরিয়ার হাব:', 'Hub:')} {selectedOrder.courier?.currentLocation || 'Warehouse'}
                      </p>
                    </div>
                  </div>
                  {selectedOrder.courier?.riderPhone && (
                    <a
                      href={`tel:${selectedOrder.courier.riderPhone}`}
                      className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-white dark:bg-slate-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 px-3 py-1.5 rounded-xl shadow-sm hover:bg-emerald-100 transition-colors shrink-0"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>{selectedOrder.courier.riderPhone}</span>
                    </a>
                  )}
                </div>
              )}

              {/* History list */}
              <div className="space-y-4 relative pl-4 border-l border-slate-200 dark:border-slate-700 ml-2">
                {safeCourierHistory.length > 0 ? (
                  safeCourierHistory.map((h, idx) => (
                    <div key={idx} className="relative">
                      <div className="absolute -left-[23px] top-1 w-3.5 h-3.5 rounded-full bg-emerald-600 border-2 border-white dark:border-slate-900 ring-2 ring-emerald-200 dark:ring-emerald-900" />
                      <div>
                        <div className="flex flex-wrap items-baseline justify-between gap-1">
                          <h5 className="text-xs font-bold text-slate-900 dark:text-white">{h.status}</h5>
                          <span className="text-[10px] text-slate-400 font-medium">{h.time}</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 break-words">{h.note}</p>
                        <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 mt-1">
                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{h.location}</span>
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400">
                    {t('কুরিয়ার ট্র্যাকিং আপডেট শিগগিরই যুক্ত হবে।', 'Courier tracking updates will appear shortly.')}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Customer Info & Ordered Items Summary */}
          <div className="space-y-5 min-w-0">
            {/* Customer Details */}
            <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 shadow-sm border border-slate-200 dark:border-slate-800 space-y-3 min-w-0">
              <h3 className="font-bold text-slate-900 dark:text-white text-sm border-b border-slate-100 dark:border-slate-800 pb-2.5">
                {t('ডেলিভারি গ্রহীতার তথ্য', 'Customer Details')}
              </h3>

              <div className="space-y-2 text-xs">
                <div>
                  <span className="text-slate-400">{t('নাম:', 'Name:')}</span>
                  <p className="font-bold text-slate-800 dark:text-slate-200 break-words">{selectedOrder.customer?.name || 'Customer'}</p>
                </div>
                <div>
                  <span className="text-slate-400">{t('মোবাইল নম্বর:', 'Phone:')}</span>
                  <p className="font-bold font-mono text-slate-800 dark:text-slate-200">{safeCustomerPhone || 'N/A'}</p>
                </div>
                <div>
                  <span className="text-slate-400">{t('ঠিকানা:', 'Address:')}</span>
                  <p className="font-medium text-slate-700 dark:text-slate-300 break-words">
                    {[selectedOrder.customer?.address, selectedOrder.customer?.thana, selectedOrder.customer?.district]
                      .filter(Boolean)
                      .join(', ') || 'Bangladesh'}
                  </p>
                </div>
                {selectedOrder.customer?.note && (
                  <div>
                    <span className="text-slate-400">{t('বিশেষ নোট:', 'Special Note:')}</span>
                    <p className="italic text-slate-600 dark:text-slate-400 break-words">{selectedOrder.customer.note}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Items in Parcel */}
            <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 shadow-sm border border-slate-200 dark:border-slate-800 space-y-3 min-w-0">
              <h3 className="font-bold text-slate-900 dark:text-white text-sm border-b border-slate-100 dark:border-slate-800 pb-2.5">
                {t('পার্সেলের পণ্যসমূহ', 'Items in Package')}
              </h3>

              <div className="space-y-2.5">
                {safeItems.map((item, i) => {
                  const unitPrice = getItemUnitPrice(item);
                  const qty = getItemQuantity(item);
                  const title =
                    lang === 'bn'
                      ? item.productTitleBn || item.productTitle || 'পণ্য'
                      : item.productTitle || item.productTitleBn || 'Product';
                  return (
                    <div key={i} className="flex items-center gap-3 min-w-0">
                      {item.image?.trim() ? (
                        <img
                          src={item.image}
                          alt={title}
                          className="w-12 h-12 object-cover rounded-xl border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-xs text-slate-900 dark:text-white truncate">{title}</p>
                        {(item.selectedColor || item.selectedSize) && (
                          <p className="text-[11px] text-slate-500 truncate">
                            {item.selectedColor && `Color: ${item.selectedColor} `}
                            {item.selectedSize && `| Size: ${item.selectedSize}`}
                          </p>
                        )}
                        <p className="text-xs font-bold text-emerald-600">
                          ৳ {unitPrice.toLocaleString()} x {qty}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                <div className="flex justify-between gap-2">
                  <span>{t('পেমেন্ট পদ্ধতি:', 'Payment Method:')}</span>
                  <span className="font-bold uppercase text-slate-800 dark:text-slate-200">
                    {selectedOrder.payment?.method || 'cod'}
                  </span>
                </div>
                {selectedOrder.payment?.trxId && (
                  <div className="flex justify-between gap-2">
                    <span>{t('TrxID:', 'TrxID:')}</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200 break-all">
                      {selectedOrder.payment.trxId}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span>{t('ডেলিভারি চার্জ:', 'Delivery Fee:')}</span>
                  <span>৳ {safeNum(selectedOrder.pricing?.deliveryFee, 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between gap-2 font-bold text-sm text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-700 pt-2">
                  <span>{t('সর্বমোট মূল্য:', 'Grand Total:')}</span>
                  <span className="text-emerald-600">
                    ৳ {safeNum(selectedOrder.pricing?.total, 0).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* 1-Click WhatsApp Order Communication */}
            <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-3xl p-4 shadow-sm space-y-2.5">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-extrabold text-xs">
                <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{t('১-ক্লিক হোয়াটসঅ্যাপ সার্ভিস', '1-Click WhatsApp Service')}</span>
              </div>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 leading-snug">
                {t('অর্ডার সংক্রান্ত যেকোনো তথ্য জানতে বা মেমো পেতে সরাসরি হোয়াটসঅ্যাপে মেসেজ দিন।', 'Get instant order status, invoices and courier rider updates on WhatsApp.')}
              </p>
              <a
                href={`https://wa.me/${waCustomerHrefPhone}?text=${encodeURIComponent(
                  lang === 'bn'
                    ? `আসসালামু আলাইকুম ${selectedOrder.customer?.name || 'গ্রাহক'},\nBuyOne BD থেকে আপনার অর্ডার #${selectedOrder.id}-এর বর্তমান আপডেট:\nস্ট্যাটাস: ${String(selectedOrder.status || 'pending').toUpperCase()}\nকুরিয়ার: ${selectedOrder.courier?.provider || 'Steadfast'} (${selectedOrder.courier?.trackingCode || 'Pending'})\nবর্তমান অবস্থান: ${selectedOrder.courier?.currentLocation || 'Warehouse'}\nমোট বিল: ৳${safeNum(selectedOrder.pricing?.total, 0)}\nধন্যবাদ!`
                    : `Assalamu Alaikum ${selectedOrder.customer?.name || 'Customer'},\nLive update for your BuyOne BD Order #${selectedOrder.id}:\nStatus: ${String(selectedOrder.status || 'pending').toUpperCase()}\nCourier: ${selectedOrder.courier?.provider || 'Steadfast'} (${selectedOrder.courier?.trackingCode || 'Pending'})\nCurrent Location: ${selectedOrder.courier?.currentLocation || 'Warehouse'}\nTotal Bill: ৳${safeNum(selectedOrder.pricing?.total, 0)}\nThank you!`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 shadow transition-colors cursor-pointer"
              >
                <MessageSquare className="w-4 h-4 fill-white/20 shrink-0" />
                <span>{t('গ্রাহকের হোয়াটসঅ্যাপে মেসেজ দিন', 'Send WhatsApp to Customer')}</span>
              </a>
            </div>

            {/* Need Help WhatsApp card */}
            <div className="bg-gradient-to-r from-emerald-600 to-teal-700 text-white rounded-3xl p-4 shadow-md flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="font-bold text-xs">{t('অর্ডারে কোনো সমস্যা?', 'Need help with this order?')}</h4>
                <p className="text-[11px] text-emerald-100 mt-0.5">{t('এআই প্রতিনিধির সাথে চ্যাট করুন', 'Chat with AI Assistant')}</p>
              </div>
              <button
                onClick={() => setIsWhatsAppOpen(true)}
                className="bg-white text-emerald-800 font-bold text-xs px-3 py-1.5 rounded-xl shadow cursor-pointer hover:bg-emerald-50 transition-colors shrink-0"
              >
                {t('চ্যাট শুরু করুন', 'Live Chat')}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 p-8 sm:p-12 text-center rounded-3xl border border-slate-200 dark:border-slate-800">
          <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="font-bold text-slate-700 dark:text-slate-200 text-base">{t('কোনো অর্ডার সিলেক্ট করা নেই', 'No Order Selected')}</h3>
          <p className="text-xs text-slate-500 mt-1">{t('উপরের সার্চ বক্সে আপনার অর্ডার আইডি দিয়ে সার্চ করুন', 'Search above using Order ID or phone number')}</p>
        </div>
      )}

      {/* Strict 1-Copy Printable Customer Invoice (Matched with @media print #buyone-print-root) */}
      {selectedOrder && (
        <div id="buyone-print-root" className="hidden print:block bg-white text-slate-950 p-6 max-w-[780px] mx-auto">
          <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4 mb-4">
            <div>
              <h2 className="text-2xl font-black uppercase tracking-tight">
                {lang === 'bn' ? (settings.storeNameBn || settings.storeName || 'BuyOne BD') : (settings.storeName || 'BuyOne BD')}
              </h2>
              <p className="text-xs text-slate-600">{settings.whatsappNumber} · {settings.supportEmail}</p>
            </div>
            <div className="text-right">
              <p className="text-xs uppercase font-bold text-slate-500">{t('কাস্টমার ইনভয়েস', 'Customer Invoice')}</p>
              <p className="text-lg font-mono font-black">#{selectedOrder.id}</p>
              <p className="text-[11px] text-slate-600">
                {selectedOrder.createdAt ? new Date(selectedOrder.createdAt).toLocaleDateString() : ''}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs mb-5 p-3 border border-slate-300 rounded">
            <div>
              <p className="font-black uppercase text-slate-500 text-[10px]">{t('বিল গ্রহণকারী', 'Bill To')}</p>
              <p className="font-bold text-sm">{selectedOrder.customer?.name || 'Customer'}</p>
              <p className="font-mono font-bold">{safeCustomerPhone || 'N/A'}</p>
              <p>
                {[selectedOrder.customer?.address, selectedOrder.customer?.thana, selectedOrder.customer?.district]
                  .filter(Boolean)
                  .join(', ') || 'Bangladesh'}
              </p>
            </div>
            <div className="text-right">
              <p className="font-black uppercase text-slate-500 text-[10px]">{t('শিপিং ও পেমেন্ট', 'Shipping & Payment')}</p>
              <p>{t('অবস্থা:', 'Status:')} <strong className="uppercase">{selectedOrder.status || 'pending'}</strong></p>
              <p>{t('পদ্ধতি:', 'Method:')} <strong className="uppercase">{selectedOrder.payment?.method || 'cod'}</strong></p>
              <p>
                {t('কুরিয়ার:', 'Courier:')} {selectedOrder.courier?.provider || 'Steadfast'} ({selectedOrder.courier?.trackingCode || t('অপেক্ষমাণ', 'Pending')})
              </p>
            </div>
          </div>

          <table className="w-full text-xs border-collapse mb-4">
            <thead>
              <tr className="border-y border-slate-900 text-left">
                <th className="py-2">{t('পণ্য', 'Item')}</th>
                <th className="py-2 text-center">{t('পরিমাণ', 'Qty')}</th>
                <th className="py-2 text-right">{t('একক মূল্য', 'Unit')}</th>
                <th className="py-2 text-right">{t('মোট', 'Total')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {safeItems.map((item, idx) => {
                const unitPrice = getItemUnitPrice(item);
                const qty = getItemQuantity(item);
                const title =
                  lang === 'bn'
                    ? item.productTitleBn || item.productTitle || 'পণ্য'
                    : item.productTitle || item.productTitleBn || 'Product';
                return (
                  <tr key={idx}>
                    <td className="py-2">
                      <span className="font-bold">{title}</span>
                      {(item.selectedColor || item.selectedSize) && (
                        <span className="text-[11px] text-slate-600"> ({[item.selectedColor, item.selectedSize].filter(Boolean).join(', ')})</span>
                      )}
                    </td>
                    <td className="py-2 text-center font-mono">{qty}</td>
                    <td className="py-2 text-right font-mono">৳{unitPrice.toLocaleString()}</td>
                    <td className="py-2 text-right font-mono font-bold">৳{(unitPrice * qty).toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="ml-auto max-w-xs space-y-1 text-xs font-mono border-t border-slate-900 pt-3">
            <div className="flex justify-between"><span>{t('পণ্যের মূল্য:', 'Subtotal:')}</span><span>৳{safeNum(selectedOrder.pricing?.subtotal, 0).toLocaleString()}</span></div>
            <div className="flex justify-between"><span>{t('ডেলিভারি চার্জ:', 'Delivery Fee:')}</span><span>৳{safeNum(selectedOrder.pricing?.deliveryFee, 0).toLocaleString()}</span></div>
            {safeNum(selectedOrder.pricing?.discount, 0) > 0 && (
              <div className="flex justify-between"><span>{t('ডিসকাউন্ট:', 'Discount:')}</span><span>-৳{safeNum(selectedOrder.pricing?.discount, 0).toLocaleString()}</span></div>
            )}
            {safeNum(selectedOrder.pricing?.advancePaid, 0) > 0 && (
              <div className="flex justify-between"><span>{t('অগ্রিম পরিশোধিত:', 'Advance Paid:')}</span><span>৳{safeNum(selectedOrder.pricing?.advancePaid, 0).toLocaleString()}</span></div>
            )}
            <div className="flex justify-between font-black text-sm border-t border-slate-300 pt-1">
              <span>{t('সর্বমোট বিল:', 'Grand Total:')}</span><span>৳{safeNum(selectedOrder.pricing?.total, 0).toLocaleString()}</span>
            </div>
            {safeNum(selectedOrder.payment?.dueAmount, 0) > 0 && (
              <div className="flex justify-between font-bold text-rose-700">
                <span>{t('বকেয়া (COD):', 'Balance Due (COD):')}</span><span>৳{safeNum(selectedOrder.payment?.dueAmount, 0).toLocaleString()}</span>
              </div>
            )}
          </div>

          <p className="text-center text-[10px] text-slate-500 mt-8 border-t border-slate-200 pt-3">
            {t(
              `${settings.storeNameBn || settings.storeName || 'BuyOne BD'}-এর সাথে কেনাকাটার জন্য ধন্যবাদ!`,
              `Thank you for shopping with ${settings.storeName || 'BuyOne BD'}!`
            )}
          </p>
        </div>
      )}
    </div>
  );
};
