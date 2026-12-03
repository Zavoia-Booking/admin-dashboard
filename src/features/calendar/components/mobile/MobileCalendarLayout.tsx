import { type FC, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import {
  getMonthViewDisplayStart,
  getSelectedDate,
  getSelectedLocationId,
  getViewModeSelector,
  getViewTypeSelector,
  getDayFilters,
  getCalendarTimezone,
  getDayDataLoading,
} from "../../selectors";
import { setDisplayedMonthAction, fetchDayData } from "../../actions";
import { MobileCalendarHeader } from "./MobileCalendarHeader";
import { MobileWeekStrip } from "./MobileWeekStrip";
import { MobileViewRouter } from "./MobileViewRouter";
import { AppointmentViewMode, AppointmentViewType } from "../../types";
import { wallDateKey } from "../../timezone";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";
import { MobilePullToRefreshIndicator } from "./MobilePullToRefreshIndicator";
import { MobileClearFiltersFab } from "./MobileClearFiltersFab";
import { getNativePlatform } from "../../../../app/config/env";
import { MobileCalendarDragContext } from "./mobileDragContext";
import { ErrorState } from "../../../../shared/components/common/ErrorState";


const SWIPE_THRESHOLD = 50;
const TOOLBAR_HEIGHT = 62;

interface MobileCalendarLayoutProps {
  onOpenSettings: () => void;
  loadError?: string | null;
  onRetryLoad?: () => void;
}

export const MobileCalendarLayout: FC<MobileCalendarLayoutProps> = ({
  onOpenSettings,
  loadError,
  onRetryLoad,
}) => {
  const { t } = useTranslation("calendar");
  const dispatch = useDispatch();
  const selectedLocationId = useSelector(getSelectedLocationId);
  const viewMode = useSelector(getViewModeSelector);
  const viewType = useSelector(getViewTypeSelector);
  const selectedDate = useSelector(getSelectedDate);
  const displayedMonthStart = useSelector(getMonthViewDisplayStart);
  const dayFilters = useSelector(getDayFilters);
  const timezone = useSelector(getCalendarTimezone);
  const isDayLoading = useSelector(getDayDataLoading);

  const nativePlatform = getNativePlatform();
  const showWeekStrip = viewMode === AppointmentViewMode.DAY;
  const stabilizeDayList =
    nativePlatform === "ios" && showWeekStrip && viewType === AppointmentViewType.LIST;
  const isMonthView = viewMode === AppointmentViewMode.MONTH;
  // Day-view week navigation is owned by the week strip's own scroll-snap;
  // only Month-view month navigation uses the content-area swipe.
  const isSwipeEnabled = isMonthView;

  const touchRef = useRef({ startX: 0, startY: 0 });

  /* Scroll-direction collapse: hide the location header when scrolling down,
   * show it when scrolling up. Uses a scroll listener on the content area. */
  const contentRef = useRef<HTMLDivElement>(null);
  const chromeRef = useRef<HTMLDivElement>(null);
  const lastScrollY = useRef(0);
  const cumDelta = useRef(0);
  const [headerCollapsed, setHeaderCollapsed] = useState(false);
  const [listTopInset, setListTopInset] = useState(0);
  // Set by `MobileDayTimeline` via `MobileCalendarDragContext` while the user
  // long-presses and drags an appointment. Consumed to suppress pull-to-refresh
  // so a vertical drag near the top of the grid doesn't trigger a refresh.
  const [dragActive, setDragActive] = useState(false);
  const dragContextValue = useMemo(
    () => ({ dragActive, setDragActive }),
    [dragActive],
  );

  useLayoutEffect(() => {
    const chrome = chromeRef.current;
    if (!stabilizeDayList || !chrome) return;

    // Reserve the expanded toolbar and week strip in the scrollable content.
    // Moving the controls above it then leaves both scroll dimensions stable.
    const measure = () => setListTopInset(chrome.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(chrome);
    return () => observer.disconnect();
  }, [stabilizeDayList]);

  // Reset header to expanded on any view/date/location change
  useEffect(() => {
    setHeaderCollapsed(false);
    lastScrollY.current = stabilizeDayList ? Math.max(0, contentRef.current?.scrollTop ?? 0) : 0;
    cumDelta.current = 0;
  }, [viewMode, selectedDate, selectedLocationId, displayedMonthStart, stabilizeDayList]);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;

    const THRESHOLD = 15;
    let frame: number | null = null;
    let lastMaxScroll = el.scrollHeight - el.clientHeight;

    const update = () => {
      frame = null;
      const maxScroll = el.scrollHeight - el.clientHeight;
      const rawY = el.scrollTop;
      const y = Math.max(0, stabilizeDayList ? Math.min(rawY, maxScroll) : rawY);
      const delta = y - lastScrollY.current;
      lastScrollY.current = y;

      if (stabilizeDayList) {
        // Keep the toolbar visible while its reserved space is still on screen.
        if (y < TOOLBAR_HEIGHT) setHeaderCollapsed(false);
        // Ignore iOS rubber-banding and offsets clamped after a real size change.
        if (rawY !== y || maxScroll !== lastMaxScroll) {
          lastMaxScroll = maxScroll;
          cumDelta.current = 0;
          return;
        }
        if (delta === 0) return;
      }

      // Accumulate delta in current direction; reset on direction change
      if ((delta > 0 && cumDelta.current >= 0) || (delta < 0 && cumDelta.current <= 0)) {
        cumDelta.current += delta;
      } else {
        cumDelta.current = delta;
      }

      // The stable list already discarded elastic offsets above.
      if (stabilizeDayList || (y > 10 && y < maxScroll - 10)) {
        if (cumDelta.current > THRESHOLD && (!stabilizeDayList || y >= TOOLBAR_HEIGHT)) {
          setHeaderCollapsed(true);
          cumDelta.current = 0;
        } else if (cumDelta.current < -THRESHOLD) {
          setHeaderCollapsed(false);
          cumDelta.current = 0;
        }
      }
    };

    const onScroll = () => {
      if (frame === null) frame = requestAnimationFrame(update);
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [stabilizeDayList]);

  /* Pull-to-refresh: Android + Day mode only. The onRefresh promise resolves
   * when the next fetchDayData cycle settles (loading true → false) so the
   * indicator can unwind exactly when the data lands. */
  const ptrEnabled =
    !!selectedLocationId &&
    viewMode === AppointmentViewMode.DAY &&
    nativePlatform === "android" &&
    !dragActive;

  const refreshResolverRef = useRef<(() => void) | null>(null);
  const wasLoadingRef = useRef(isDayLoading);
  useEffect(() => {
    if (wasLoadingRef.current && !isDayLoading) {
      refreshResolverRef.current?.();
      refreshResolverRef.current = null;
    }
    wasLoadingRef.current = isDayLoading;
  }, [isDayLoading]);

  const handleRefresh = useCallback(() => {
    if (!selectedLocationId || !selectedDate) return Promise.resolve();
    const dateStr = wallDateKey(selectedDate);
    dispatch(
      fetchDayData.request({
        locationId: selectedLocationId,
        date: dateStr,
        filters: dayFilters,
      }),
    );
    return new Promise<void>((resolve) => {
      refreshResolverRef.current = resolve;
      // Safety: resolve anyway after 5s in case the saga never settles.
      window.setTimeout(() => {
        if (refreshResolverRef.current === resolve) {
          refreshResolverRef.current = null;
          resolve();
        }
      }, 5000);
    });
  }, [dispatch, selectedLocationId, selectedDate, timezone, dayFilters]);

  const { pull, refreshing } = usePullToRefresh(contentRef, handleRefresh, {
    enabled: ptrEnabled,
  });

  const handleContentTouchStart = useCallback((e: React.TouchEvent) => {
    touchRef.current.startX = e.touches[0].clientX;
    touchRef.current.startY = e.touches[0].clientY;
  }, []);

  const handleContentTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (!isMonthView) return;
      const dx = e.changedTouches[0].clientX - touchRef.current.startX;
      const dy = e.changedTouches[0].clientY - touchRef.current.startY;
      if (Math.abs(dx) <= SWIPE_THRESHOLD || Math.abs(dx) <= Math.abs(dy) * 1.5) {
        return;
      }
      const dir: 1 | -1 = dx < 0 ? 1 : -1;
      const base =
        displayedMonthStart ??
        new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
      const target = new Date(base.getFullYear(), base.getMonth() + dir, 1);
      dispatch(setDisplayedMonthAction(target));
    },
    [dispatch, isMonthView, displayedMonthStart, selectedDate],
  );

  return (
    <div
      className={`flex min-h-0 flex-1 flex-col bg-white dark:bg-surface ${stabilizeDayList ? "relative" : ""}`}
      style={{ overscrollBehaviorY: "contain" }}
    >
      {/* Keep the controls outside the iOS list scroller so their menus and the
       *  week strip retain their existing scroll and hit-testing behavior.
       *  Use a positional offset to avoid the previous WebKit paint issue
       *  when a transformed toolbar re-entered the app's content pane. */}
      <div
        ref={chromeRef}
        className={stabilizeDayList
          ? "relative z-50 shrink-0 transition-[top] duration-150 ease-out"
          : "contents"}
        style={stabilizeDayList ? { top: headerCollapsed ? -TOOLBAR_HEIGHT : 0 } : undefined}
      >
        <div
          className="relative z-50 transition-[margin] duration-150 ease-out"
          style={stabilizeDayList ? undefined : { marginTop: headerCollapsed ? -TOOLBAR_HEIGHT : 0 }}
        >
          <MobileCalendarHeader onOpenSettings={onOpenSettings} />
        </div>
        {/* The week strip owns horizontal swipes for Day navigation. */}
        {selectedLocationId && showWeekStrip && <MobileWeekStrip />}
      </div>

      {/* Content area — horizontal swipe navigates months in Month view only.
       *  Wrapped in a `relative` container so the PTR indicator can absolutely
       *  pin to the top while the scrollable element keeps its normal layout. */}
      <div className={`flex min-h-0 flex-col ${stabilizeDayList ? "absolute inset-0" : "relative flex-1"}`}>
        <MobilePullToRefreshIndicator pull={pull} refreshing={refreshing} />
        <div
          ref={contentRef}
          className="flex-1 flex flex-col overflow-auto"
          style={stabilizeDayList ? { paddingTop: listTopInset } : undefined}
          onTouchStart={isSwipeEnabled ? handleContentTouchStart : undefined}
          onTouchEnd={isSwipeEnabled ? handleContentTouchEnd : undefined}
        >
          {loadError ? (
            <div className="flex flex-1 min-h-64 items-center justify-center px-6">
              <ErrorState body={loadError} onRetry={onRetryLoad} className="w-auto" />
            </div>
          ) : !selectedLocationId ? (
            <div className="flex flex-col items-center justify-center h-64 px-6 text-center">
              <p className="text-sm text-muted-foreground">
                {t("page.appointments.selectLocation")}
              </p>
            </div>
          ) : (
            <MobileCalendarDragContext.Provider value={dragContextValue}>
              <MobileViewRouter />
            </MobileCalendarDragContext.Provider>
          )}
        </div>
        {selectedLocationId && !loadError && <MobileClearFiltersFab />}
      </div>
    </div>
  );
};
