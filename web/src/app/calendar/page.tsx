"use client";

import ClientAvatar from "@/components/ClientAvatar";
import NewClientForm, { type NewClientFormHandle } from "@/components/NewClientForm";
import { Switch } from "@/components/ui/switch";
import { Suspense, useEffect, useState, useMemo, useRef, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import RequireAuth from "@/components/RequireAuth";
import { apiFetch, getCurrentUserId, getCurrentUserRole, imgUrl } from "@/lib/api";
import { may } from "@/lib/workerPerms";
import VikiWorkerCard from "@/components/viki/VikiWorkerCard";
import { toLocalDateStr, whatsappNumber } from "@/lib/format";
import PaymentModal from "@/components/PaymentModal";
import DepositConfirmModal, { type DepositToConfirm } from "@/components/DepositConfirmModal";
import { statusMeta } from "@/lib/appointment-status";
import AppointmentCard, { startOfTimeText } from "@/components/AppointmentCard";
import { mobileOverlapLayout, MobileLayeredCard } from "@/components/calendar/OverlapCard";
import CalendarToolbar, { type CalendarView } from "@/components/calendar/CalendarToolbar";
import { DayHeader, EventShell } from "@/components/calendar/look";
import HealthDeclarations from "@/components/health/HealthDeclarations";
import ServicePicker, { type PickService } from "@/components/calendar/ServicePicker";
import DayList, { type DayItem } from "@/components/calendar/DayList";
import { IconGlyph } from "@/components/serviceIcons/ServiceIcon";
import { resolveServiceIcon, serviceIconKey, type IconKey } from "@/lib/serviceIcons/resolve";
import { FIELD, FieldLabel, PickerValue } from "@/components/calendar/booking-ui";
import PickerBox from "@/components/ui/picker-box";
import BottomSheet from "@/components/ui/bottom-sheet";
import { HIDE_BOOKING_BANNER_KEY } from "@/lib/localPrefs";
import StaffReminderRulesSettings from "@/components/StaffReminderRulesSettings";
import { Users, UsersRound, CalendarPlus, Pin, X, Clock, Repeat, TriangleAlert, BellRing, CircleCheck, Hourglass, Coffee, Lock, Undo2, SlidersHorizontal, Settings, UserPlus, Plus, ChevronDown, CalendarDays, Search, User, CreditCard, FileText, CalendarCheck, Footprints, MessageCircle, Pencil, Phone, Camera, Loader2, Tag, Receipt, Printer, Megaphone, Trash2 } from "lucide-react";
import { ICON_STROKE } from "@/lib/design";
import { cn } from "@/lib/utils";
import type { ClassSession, Room } from "@/lib/classes";
import { SessionSheet } from "@/components/classes/ClassSchedule";
import { TemplateSheet, type TemplatePreset } from "@/components/classes/ClassTemplates";
import type { ClassPolicy } from "@/components/classes/ClassPolicies";
import { useTerms } from "@/lib/useTerms";

// What the "הצגת חגים" panel lets you switch on/off, one group at a time.
type HolidayCat = "chagim" | "modern" | "fasts" | "roshChodesh" | "parsha";
const HOLIDAY_CATS: { key: HolidayCat; label: string }[] = [
    { key: "chagim", label: tx("חגים ומועדים") },
    { key: "modern", label: tx("ימי זיכרון ולאום") },
    { key: "fasts", label: tx("צומות") },
    { key: "roshChodesh", label: tx("ראשי חודשים") },
    { key: "parsha", label: tx("פרשת השבוע ושבתות מיוחדות") },
];
const DEFAULT_HOLIDAY_CATS: Record<HolidayCat, boolean> = { chagim: true, modern: true, fasts: true, roshChodesh: true, parsha: true };
const HOLIDAY_CATS_KEY = "biz_holiday_cats";

function readHolidayCats(): Record<HolidayCat, boolean> {
    try {
        const raw = localStorage.getItem(HOLIDAY_CATS_KEY);
        return raw ? { ...DEFAULT_HOLIDAY_CATS, ...JSON.parse(raw) } : DEFAULT_HOLIDAY_CATS;
    } catch {
        return DEFAULT_HOLIDAY_CATS;
    }
}

// Which group a hebcal event belongs to (flag bits from @hebcal/core's `flags`).
function holidayCategory(f: number, F: Record<string, number>): HolidayCat {
    if (f & F.CHAG) return "chagim";
    if (f & F.ROSH_CHODESH) return "roshChodesh";
    if (f & (F.MINOR_FAST | F.MAJOR_FAST)) return "fasts";
    if (f & (F.PARSHA_HASHAVUA | F.SPECIAL_SHABBAT)) return "parsha";
    if (f & F.MODERN_HOLIDAY) return "modern";
    return "chagim";
}

// Emoji for a Jewish-calendar event (hebcal gives the English name + flag bits).
function holidayEmoji(desc: string, f: number, F: Record<string, number>): string {
    const d = desc.toLowerCase();
    if (f & F.PARSHA_HASHAVUA) return "📖";
    if (f & F.ROSH_CHODESH) return "🌙";
    if (d.includes("rosh hashana")) return "🍎";
    if (d.includes("yom kippur")) return "🤍";
    if (d.includes("sukkot") || d.includes("hoshana")) return "🌿";
    if (d.includes("shmini atzeret") || d.includes("simchat torah")) return "📜";
    if (d.includes("chanukah")) return "🕎";
    if (d.includes("tu bishvat")) return "🌳";
    if (d.includes("purim")) return "🎭";
    if (d.includes("pesach")) return "🫓";
    if (d.includes("shavuot")) return "🌾";
    if (d.includes("lag b")) return "🔥";
    if (d.includes("tish") && d.includes("av")) return "🖤";
    if (d.includes("yom hashoah") || d.includes("yom hazikaron")) return "🕯️";
    if (d.includes("yom haatzma") || d.includes("yom ha'atzma")) return "🇮🇱";
    if (d.includes("yom yerushalayim")) return "🏙️";
    if (f & (F.MINOR_FAST | F.MAJOR_FAST)) return "🕯️";
    return "✡️";
}

import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import heLocale from '@fullcalendar/core/locales/he';
import type { DayHeaderContentArg, NowIndicatorContentArg } from "@fullcalendar/core";

import { tx, intl } from "@/lib/i18n";

/** A name in a narrow column — a word a line, each cut with "…" when it doesn't fit; never broken between its letters
 *  (the owner, 2026-12-18 — and words on lines of their own, not cut to one line: the owner, 2026-10-11) */
function WordLines({ text }: { text: string }) {
    return <>{String(text || "").split(/\s+/).filter(Boolean).map((w, i) => <span key={i} className="block truncate">{w}</span>)}</>;
}
type Client = { id: string; full_name: string; phone?: string | null; is_walk_in?: boolean; cancellation_count?: number; no_show_count?: number; };
type Artist = { id: string; email: string; display_name?: string | null; calendar_color?: string | null };
// a deposit to give back after a cancellation in time (services/deposit_refund)
type RefundOffer = { invoice_id: string; amount: number; client_name: string; days_before: number; free_days: number };
type Appointment = {
    id: string;
    title: string;
    starts_at: string;
    ends_at: string;
    status: string;
    client_id?: string | null;
    client_name?: string | null;
    client_avatar_version?: string | null;
    artist_name?: string | null;
    artist_color?: string | null;
    notes?: string | null;
    google_event_id?: string | null;
    paid_cents?: number;
    remaining_cents?: number;
    client_loyalty_points?: number;
    deposit_amount_cents?: number;
    payment_sent_at?: string | null;       // the client tapped "שילמתי" on the payment page
    payment_verified_at?: string | null;   // the business approved the deposit
    payment_proof_url?: string | null;     // the picture of the payment the client attached
    created_at?: string;
    created_by_name?: string | null;       // who set it (the owner, 2026-12-13) — none on appointments from before
    created_via?: string | null;           // calendar | request (an online request approved)
};

type TaskInstance = {
    id: string;
    title: string;
    date: string;
    start_time?: string | null;
    end_time?: string | null;
    notes?: string | null;
    color: string;
    recurrence_type: string;
    is_recurring: boolean;
    // a task for a worker (app/services/team_tasks): who, and this occurrence's state
    assignee_id?: string | null;
    assignee_name?: string | null;
    done?: boolean;
    overdue?: boolean;
    locks?: boolean;            // it has hours and locks the calendar (app/services/calendar_blocks)
    kind?: string;              // "break": a break or a meeting — nothing to mark
};

export default function CalendarPage() {
    return <Suspense fallback={null}><Calendar /></Suspense>;
}

// the hours as "09:00" — one object, so the calendar doesn't take it as a new setting on every render
const HOUR_FORMAT = { hour: "2-digit", minute: "2-digit", hour12: false } as const;

function Calendar() {
    const router = useRouter();
    const calendarRef = useRef<FullCalendar>(null);
    // ?appt=<id> — opens that appointment (the notification "the client says they paid the deposit", 2026-10-15)
    const linkedApptId = useSearchParams().get("appt");
    // approving a deposit — the same window as לוח בקרה's (components/DepositConfirmModal)
    const [depositToConfirm, setDepositToConfirm] = useState<DepositToConfirm | null>(null);
    const touchStartX = useRef<number | null>(null);
    const touchStartY = useRef<number | null>(null);
    const isDraggingEvent = useRef(false);

    const handleTouchStart = useCallback((e: React.TouchEvent) => {
        touchStartX.current = e.touches[0].clientX;
        touchStartY.current = e.touches[0].clientY;
    }, []);

    const handleTouchEnd = useCallback((e: React.TouchEvent) => {
        if (touchStartX.current === null || touchStartY.current === null) return;
        // If FullCalendar is handling an event drag, don't also navigate weeks
        if (isDraggingEvent.current) {
            touchStartX.current = null;
            touchStartY.current = null;
            return;
        }
        const dx = touchStartX.current - e.changedTouches[0].clientX;
        const dy = touchStartY.current - e.changedTouches[0].clientY;
        // רק אם התנועה היא בעיקרה אופקית (לא גלילה אנכית)
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            const api = calendarRef.current?.getApi();
            if (dx > 0) {
                api?.prev();  // החלקה שמאלה → שבוע קודם (RTL: שמאל = ישן יותר)
            } else {
                api?.next(); // החלקה ימינה → שבוע הבא (RTL: ימין = חדש יותר)
            }
        }
        touchStartX.current = null;
        touchStartY.current = null;
    }, []);
    const [clients, setClients] = useState<Client[]>([]);
    const [artists, setArtists] = useState<Artist[]>([]);
    const [appointments, setAppointments] = useState<Appointment[]>([]);
    const myRole = getCurrentUserRole();
    // tasks are set by the owner and the managers; a worker sees the team's and their own and marks them done
    const canSetTasks = myRole !== "artist" && myRole !== "staff";
    const [tasks, setTasks] = useState<TaskInstance[]>([]);
    const [loading, setLoading] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [calendarStartHour, setCalendarStartHour] = useState("08:00:00");
    const [calendarEndHour, setCalendarEndHour] = useState("23:00:00");
    const [draftStartHour, setDraftStartHour] = useState("08:00");
    const [draftEndHour, setDraftEndHour] = useState("23:00");
    // The single service catalog — used both for the appointment-creation
    // picker and the sidebar filter (previously two separate, disconnected
    // lists: this real catalog, fetched but never rendered, and a JSON blob
    // of free-text "treatment type" names on studio_settings with its own
    // deposit/aftercare flags unrelated to any real Service row).
    const [services, setServices] = useState<(PickService & { color: string; requires_consultation: boolean; requires_deposit: boolean; deposit_amount_cents: number; staff_ids?: string[] })[]>([]);
    // An appointment can be several treatments together — "הלבנת שיניים + ניקוי אבנית" (the owner, 2026-10-12): the
    // services picked, in the order picked; the first is the appointment's service_id
    const [pickedServiceIds, setPickedServiceIds] = useState<string[]>([]);
    // the services the appointment had when its form opened — its price follows the price list only when they change
    const initialPicks = useRef<string[]>([]);
    // the appointment window (the owner's mockup, 2026-12-18): the free title box opened, and the deposit switch — on
    // while an amount is asked, or turned on and waiting for one; off keeps the amount to bring back
    const [freeTitle, setFreeTitle] = useState(false);
    const [depositWanted, setDepositWanted] = useState(false);
    const depositStash = useRef<number | "">("");
    const depositInput = useRef<HTMLInputElement>(null);

    const [showCalSettings, setShowCalSettings] = useState(false);
    const calSettingsRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!showCalSettings) return;
        function handleClickOutside(e: MouseEvent) {
            if (calSettingsRef.current && !calSettingsRef.current.contains(e.target as Node)) {
                setShowCalSettings(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [showCalSettings]);
    const [selfBookingEnabled, setSelfBookingEnabled] = useState<boolean | null>(null);
    const [dismissedBookingBanner, setDismissedBookingBanner] = useState(() => {
        if (typeof window === "undefined") return false;
        try { return localStorage.getItem(HIDE_BOOKING_BANNER_KEY) === "1"; } catch { return false; }
    });
    const [creatingApptInvoice, setCreatingApptInvoice] = useState(false);
    const [apptInvoiceId, setApptInvoiceId] = useState<string | null>(null);
    const [apptInvoiceData, setApptInvoiceData] = useState<any | null>(null);

    // Type chooser (appointment vs task)
    const [showTypeChooser, setShowTypeChooser] = useState(false);
    const [pendingSelectInfo, setPendingSelectInfo] = useState<any>(null);

    // Task modal state
    const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
    const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
    const [taskTitle, setTaskTitle] = useState("");
    const [taskDate, setTaskDate] = useState("");
    const [taskStartTime, setTaskStartTime] = useState("");
    const [taskEndTime, setTaskEndTime] = useState("");
    const [taskNotes, setTaskNotes] = useState("");
    const [taskColor, setTaskColor] = useState("#8b5cf6");
    const [taskRecurrence, setTaskRecurrence] = useState<"none"|"weekly"|"monthly"|"yearly">("none");
    const [taskRecurrenceDay, setTaskRecurrenceDay] = useState<number|"">("");
    const [taskRecurrenceMonth, setTaskRecurrenceMonth] = useState<number|"">("");
    const [taskRecurrenceDaysOfWeek, setTaskRecurrenceDaysOfWeek] = useState<number[]>([]);
    const [taskRecurrenceEndDate, setTaskRecurrenceEndDate] = useState("");
    // the worker it's for ("" — the whole team), and the occurrence clicked — done, or late (the owner, 2026-10-15)
    const [taskAssigneeId, setTaskAssigneeId] = useState("");
    // a break or a meeting — a time that locks the calendar, nothing to mark; a task with hours locks it unless switched
    // off (the owner, 2026-10-15: "anything that isn't an appointment — no appointment on it")
    const [taskKind, setTaskKind] = useState<"task" | "break">("task");
    const [taskLocks, setTaskLocks] = useState(true);
    const [taskOccurrence, setTaskOccurrence] = useState<{ date: string; done: boolean; overdue: boolean; assigneeName: string | null } | null>(null);
    const [toast, setToast] = useState<{message: string; type: "success"|"error"} | null>(null);
    const [todayBroadcasts, setTodayBroadcasts] = useState<{id: string; title: string; scheduled_at: string}[]>([]);
    // Deliberately starts false — matching what the server always renders (no
    // `window` there) — and gets corrected in the effect below, right after
    // mount. Reading window.innerWidth directly in the initializer (the
    // previous code) runs during the client's FIRST render too, so on any
    // real phone it returned true immediately while the server had rendered
    // for false — a server/client markup mismatch that crashed the page with
    // "Application error: a client-side exception" specifically on mobile
    // (desktop never mismatches, since it's false on both sides either way).
    const [isMobile, setIsMobile] = useState(false);
    // Same hydration-mismatch risk as isMobile above — starts at the SSR
    // default (true) and gets corrected from localStorage post-mount, only
    // if the saved value actually differs (avoids an unnecessary re-render).
    const [showHolidays, setShowHolidays] = useState(true);
    useEffect(() => {
        const saved = localStorage.getItem("biz_show_holidays");
        if (saved !== null) setShowHolidays(saved === "true");
    }, []);
    const [holidayCats, setHolidayCats] = useState<Record<HolidayCat, boolean>>(readHolidayCats);
    const toggleHolidayCat = useCallback((k: HolidayCat) => {
        setHolidayCats(prev => {
            const next = { ...prev, [k]: !prev[k] };
            try { localStorage.setItem(HOLIDAY_CATS_KEY, JSON.stringify(next)); } catch { /* preference only */ }
            return next;
        });
    }, []);
    // the dates on screen, for the toolbar (components/calendar/CalendarToolbar) — in full, and short for a phone
    const [currentDateRange, setCurrentDateRange] = useState({ long: "", short: "" });
    const [viewType, setViewType] = useState<string>("timeGridWeek");
    // the day on screen — the phone's day list (components/calendar/DayList) shows it
    const [viewDate, setViewDate] = useState<Date | null>(null);
    const [holidayPopup, setHolidayPopup] = useState<{ emoji: string; name: string; info: string } | null>(null);

    useEffect(() => {
        // Set the real value once mounted (client-only, post-hydration — safe).
        // On a phone too the calendar opens on the whole week (the owner, 2026-10-11).
        setIsMobile(window.innerWidth < 768);
        const onResize = () => setIsMobile(window.innerWidth < 768);
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, []);

    const toggleHolidays = useCallback(() => {
        setShowHolidays(prev => {
            const next = !prev;
            localStorage.setItem("biz_show_holidays", String(next));
            return next;
        });
    }, []);

    // Tracks the date window actually covered by the last fetch, so navigating
    // within it (or into the pre-fetched buffer either side) never re-fetches —
    // only crossing outside the buffered window triggers a new loadData().
    const loadedRangeRef = useRef<{ start: Date; end: Date } | null>(null);

    const handleDatesSet = useCallback((info: any) => {
        // the dates on screen, written by the language's own rules ("13–19 בדצמבר 2026", "29 נובמבר – 5 דצמבר 2026");
        // the month view by its month, the day view by its day
        const start = new Date(info.start);
        const end   = new Date(info.end);
        end.setDate(end.getDate() - 1);
        const loc = intl();
        const type: string = info.view.type;
        setViewType(type);
        setViewDate(prev => (prev && toLocalDateStr(prev) === toLocalDateStr(start) ? prev : start));
        let long: string, short: string;
        if (type === "dayGridMonth") {
            long = short = new Date(info.view.currentStart).toLocaleDateString(loc, { month: "long", year: "numeric" });
        } else if (type === "timeGridDay") {
            long = start.toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
            short = start.toLocaleDateString(loc, { weekday: "short", day: "numeric", month: "numeric" });
        } else {
            long = new Intl.DateTimeFormat(loc, { day: "numeric", month: "long", year: "numeric" }).formatRange(start, end);
            short = new Intl.DateTimeFormat(loc, { day: "numeric", month: "numeric" }).formatRange(start, end);
        }
        // the same dates keep the same value — a new one each time re-rendered the calendar, which reported its
        // dates again, without end
        setCurrentDateRange(prev => (prev.long === long && prev.short === short ? prev : { long, short }));

        // Fetch only the visible range, padded by one extra view-duration on each
        // side (so navigating exactly one day/week forward or back is already
        // covered by the previous fetch — a simple, automatic prefetch).
        const viewStart = new Date(info.start);
        const viewEnd = new Date(info.end);
        const duration = viewEnd.getTime() - viewStart.getTime();
        const paddedStart = new Date(viewStart.getTime() - duration);
        const paddedEnd = new Date(viewEnd.getTime() + duration);

        const loaded = loadedRangeRef.current;
        const alreadyCovered = loaded && viewStart >= loaded.start && viewEnd <= loaded.end;
        if (!alreadyCovered) {
            loadedRangeRef.current = { start: paddedStart, end: paddedEnd };
            setFrom(paddedStart.toISOString());
            setTo(paddedEnd.toISOString());
        }
    }, []);

    const showToast = (message: string, type: "success"|"error" = "success") => {
        setToast({ message, type });
        setTimeout(() => setToast(null), 3500);
    };

    // Initial range before FullCalendar's own datesSet narrows this to the
    // actual visible (+ prefetch buffer) window — see handleDatesSet below.
    const [from, setFrom] = useState(() => {
        const d = new Date();
        d.setDate(d.getDate() - 7);
        return d.toISOString();
    });
    const [to, setTo] = useState(() => {
        const d = new Date();
        d.setDate(d.getDate() + 7);
        return d.toISOString();
    });

    // Modal State
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [selectedEventId, setSelectedEventId] = useState<string | null>(null); // null = Creating new

    // Quick-actions view sheet shown on clicking an appointment, before
    // (optionally) opening the full edit form. Holds the raw extendedProps
    // of the clicked FullCalendar event.
    const [viewSheetAppt, setViewSheetAppt] = useState<any>(null);
    const [uploadingViewPhoto, setUploadingViewPhoto] = useState(false);

    // Calendar filters (staff / treatment / status) — empty array = no filter
    // on that dimension. Matches by name (not id) for staff/treatment since
    // that's what the appointment payload reliably carries — same convention
    // handleEventClick already uses to re-match an artist by display_name.
    const [showFiltersSheet, setShowFiltersSheet] = useState(false);
    const [filterArtistNames, setFilterArtistNames] = useState<string[]>([]);
    const [filterTreatments, setFilterTreatments] = useState<string[]>([]);
    const [filterStatuses, setFilterStatuses] = useState<string[]>([]);
    // Group classes (the "classes" module): shown in their color; a click opens the class right here (its
    // class list, attendance, change/cancel); a click on an empty slot can also start a new class.
    const terms = useTerms();
    const [classesOn, setClassesOn] = useState(false);
    const [classModules, setClassModules] = useState<Record<string, boolean> | null>(null);
    const [openClassId, setOpenClassId] = useState<string | null>(null);
    const [classPreset, setClassPreset] = useState<TemplatePreset | null>(null);
    const [classPolicies, setClassPolicies] = useState<ClassPolicy[] | null>(null);
    const canSetUpClasses = myRole === "owner" || myRole === "admin" || myRole === "superadmin";
    const [classSessions, setClassSessions] = useState<ClassSession[]>([]);
    const [classRooms, setClassRooms] = useState<Room[]>([]);
    const [filterRoomIds, setFilterRoomIds] = useState<string[]>([]);
    const activeFilterCount = filterArtistNames.length + filterTreatments.length + filterStatuses.length + filterRoomIds.length;
    const toggleInArray = (arr: string[], val: string) => arr.includes(val) ? arr.filter(v => v !== val) : [...arr, val];

    // Past-date confirmation
    const [pastDateConfirm, setPastDateConfirm] = useState<null | { onConfirm: () => void; onCancel: () => void }>(null);
    const [dragConfirm, setDragConfirm] = useState<null | { label: string; onConfirm: () => void; onCancel: () => void }>(null);

    // Delete Modal State
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [deleteReason, setDeleteReason] = useState("");
    const [refundOffer, setRefundOffer] = useState<RefundOffer | null>(null);

    // Payment Modal State
    const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
    const [paymentAppt, setPaymentAppt] = useState<any>(null);

    // Modal Form State
    const [title, setTitle] = useState("");
    const [startAt, setStartAt] = useState("");
    const [endAt, setEndAt] = useState("");
    const [clientId, setClientId] = useState("");
    const [clientSearch, setClientSearch] = useState("");
    const [isWalkIn, setIsWalkIn] = useState(false);
    const [isClientDropdownOpen, setIsClientDropdownOpen] = useState(false);
    const [artistId, setArtistId] = useState("");
    const [status, setStatus] = useState("scheduled");
    const [notes, setNotes] = useState("");
    const [depositAmount, setDepositAmount] = useState<number | "">("");

    // New client mini-form state
    const [showNewClientForm, setShowNewClientForm] = useState(false);

    // Restore scroll position to whatever time the appointment modal was
    // showing when it closes, instead of resetting to the top of the day —
    // startAt already holds that time for both the "edit existing" and
    // "create from a clicked slot" paths.
    useEffect(() => {
        if (!linkedApptId) return;
        apiFetch<Appointment & { client_id: string }>(`/api/appointments/${linkedApptId}`)
            .then(a => {
                setViewSheetAppt({ ...a, isWalkIn: false, isExternalGoogle: false });
                // the calendar may still be drawing — go to the appointment's day once it is
                setTimeout(() => calendarRef.current?.getApi().gotoDate(a.starts_at), 300);
            })
            .catch(() => showToast(tx("התור לא נמצא"), "error"))
            .finally(() => router.replace("/calendar"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [linkedApptId]);

    const wasModalOpenRef = useRef(false);
    useEffect(() => {
        if (wasModalOpenRef.current && !isModalOpen && startAt) {
            const t = new Date(startAt);
            if (!isNaN(t.getTime())) {
                const hh = String(t.getHours()).padStart(2, "0");
                const mm = String(t.getMinutes()).padStart(2, "0");
                calendarRef.current?.getApi().scrollToTime(`${hh}:${mm}:00`);
            }
        }
        wasModalOpenRef.current = isModalOpen;
    }, [isModalOpen, startAt]);

    const loadData = async () => {
        setLoading(true);
        setErr(null);
        try {
            const fromDate = from.split("T")[0];
            const toDate = to.split("T")[0];
            const [c, a, arts, settings, t] = await Promise.all([
                apiFetch<Client[]>("/api/clients?limit=500"),
                apiFetch<Appointment[]>(`/api/appointments?start=${encodeURIComponent(from)}&end=${encodeURIComponent(to)}`),
                apiFetch<Artist[]>("/api/users/artists"),
                apiFetch<any>("/api/studio/automation"),
                apiFetch<TaskInstance[]>(`/api/tasks?from_date=${fromDate}&to_date=${toDate}`),
            ]);
            setClients(c);
            setAppointments(a);
            setArtists(arts);
            setTasks(t);
            if (settings) {
                setSelfBookingEnabled(settings.self_booking_enabled ?? false);
                if (settings.calendar_start_hour) {
                    const sh = settings.calendar_start_hour.slice(0, 5);
                    setCalendarStartHour(`${sh}:00`);
                    setDraftStartHour(sh);
                }
                if (settings.calendar_end_hour) {
                    const eh = settings.calendar_end_hour.slice(0, 5);
                    setCalendarEndHour(eh === "00:00" ? "24:00:00" : `${eh}:00`);
                    setDraftEndHour(eh);
                }
            }
            // Load service catalog
            try {
                const svcs = await apiFetch<typeof services>("/api/services?active_only=true");
                setServices(svcs);
            } catch { /* services not critical */ }
        } catch (e: any) {
            setErr(e?.message || tx("שגיאה בטעינת נתוני היומן"));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [from, to]);

    useEffect(() => {
        apiFetch<Record<string, boolean>>("/api/modules/me").then(m => {
            if (!m?.classes) return;
            setClassesOn(true);
            setClassModules(m);
            if (m.rooms) apiFetch<Room[]>("/api/classes/rooms").then(setClassRooms).catch(() => {});
        }).catch(() => {});
    }, []);

    const loadClassSessions = useCallback(() => {
        if (!classesOn) return;
        apiFetch<ClassSession[]>(`/api/classes/sessions?start=${encodeURIComponent(from)}&end=${encodeURIComponent(to)}`)
            .then(setClassSessions)
            .catch(() => setClassSessions([]));
    }, [classesOn, from, to]);
    useEffect(() => { loadClassSessions(); }, [loadClassSessions]);

    // A new class from an empty slot: its day, start time and length come from the slot.
    const openNewClass = (info: { startStr?: string; start?: Date; end?: Date } | null) => {
        const day = info?.startStr?.split("T")[0] || toLocalDateStr(new Date());
        const start = info?.startStr?.match(/T(\d{2}:\d{2})/)?.[1] ?? "18:00";
        const picked = info?.start && info?.end && info.startStr?.includes("T")
            ? Math.round((new Date(info.end).getTime() - new Date(info.start).getTime()) / 60000) : 0;
        const minutes = picked > 30 ? picked : 60;      // a single click is one 30-minute slot — a class is longer
        const preset = { day, start_time: start, duration_minutes: minutes };
        if (classPolicies) { setClassPreset(preset); return; }
        apiFetch<ClassPolicy[]>("/api/classes/settings").catch(() => [] as ClassPolicy[])
            .then(p => { setClassPolicies(p); setClassPreset(preset); });
    };

    const classEvents = useMemo(() => classSessions
        .filter(s => filterRoomIds.length === 0 || (s.room_id !== null && filterRoomIds.includes(s.room_id)))
        .map(s => ({
            id: `class-${s.id}`,
            title: s.name,
            start: s.starts_at,
            end: s.ends_at,
            // the block draws its own light card in this colour (components/calendar/look EventShell)
            backgroundColor: "transparent",
            borderColor: "transparent",
            textColor: "#0f172a",
            editable: false,
            classNames: s.status === "scheduled" || s.status === "done" ? ["bc-block"] : ["bc-block", "opacity-50", "line-through"],
            extendedProps: { isClass: true, sessionId: s.id, booked: s.booked, capacity: s.capacity, room_name: s.room_name, status: s.status, accent: s.color },
        })), [classSessions, filterRoomIds]);

    // Cross-device live sync: poll a cheap "version" signal every few
    // seconds so a change made on another device/tab (a payment recorded, a
    // reschedule, a new booking) shows up here on its own — no manual
    // refresh. Only the lightweight version check runs on every tick; the
    // real (heavier) appointment refetch only fires when it actually changed.
    useEffect(() => {
        let lastVersion: string | null = null;
        let cancelled = false;

        const poll = async () => {
            if (document.visibilityState === "hidden") return;
            try {
                const { version } = await apiFetch<{ version: string }>("/api/appointments/version");
                if (cancelled) return;
                if (lastVersion !== null && lastVersion !== version) {
                    loadData();
                }
                lastVersion = version;
            } catch { /* transient network error — retry next tick */ }
        };

        const interval = setInterval(poll, 6000);
        return () => { cancelled = true; clearInterval(interval); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [from, to]);

    // Load today's scheduled broadcasts once on mount
    useEffect(() => {
        apiFetch<{id: string; title: string; scheduled_at: string; status: string}[]>("/api/broadcasts")
            .then(list => {
                const todayStr = new Date().toDateString();
                setTodayBroadcasts(
                    list.filter(b => b.status === "scheduled" && new Date(b.scheduled_at).toDateString() === todayStr)
                );
            })
            .catch(() => {});
    }, []);

    // Jewish calendar, computed for the range on screen (not a fixed list) so every holiday, fast, Rosh
    // Chodesh, weekly Torah portion and Israeli national/memorial day is exact for any year, forever.
    // Loaded on demand — it is a big library and only this page needs it.
    const [hebcal, setHebcal] = useState<typeof import("@hebcal/core") | null>(null);
    useEffect(() => {
        import("@hebcal/core").then(setHebcal).catch(() => { /* holidays simply don't show */ });
    }, []);

    const holidayEvents = useMemo(() => {
        if (!showHolidays || !hebcal) return [];
        const { HebrewCalendar, Locale, flags: F } = hebcal;
        const heb = (t: string) => Locale.hebrewStripNikkud(t);
        const pad = (n: number) => String(n).padStart(2, "0");
        const styleFor = (f: number, cat: HolidayCat) => {
            if (cat === "chagim") return f & F.CHAG
                ? { bg: "#e0f2fe", border: "#7dd3fc", text: "#0369a1" }        // yom tov
                : { bg: "#f0f9ff", border: "#bae6fd", text: "#0369a1" };       // erev, chol hamoed, chanukah, minor holidays
            if (cat === "fasts") return { bg: "#f1f5f9", border: "#cbd5e1", text: "#475569" };
            if (cat === "roshChodesh") return { bg: "#eef2ff", border: "#c7d2fe", text: "#4338ca" };
            if (cat === "modern") return { bg: "#ecfeff", border: "#a5f3fc", text: "#0e7490" };
            return { bg: "#f8fafc", border: "#e2e8f0", text: "#64748b" };       // parsha / special shabbat
        };
        const wanted = HebrewCalendar.calendar({ start: new Date(from), end: new Date(to), il: true, sedrot: true })
            .filter(ev => holidayCats[holidayCategory(ev.getFlags(), F as unknown as Record<string, number>)]);
        return wanted.map(ev => {
            const f = ev.getFlags();
            const hd = ev.getDate();
            const g = hd.greg();
            const iso = `${g.getFullYear()}-${pad(g.getMonth() + 1)}-${pad(g.getDate())}`;
            const name = intl() === "en-GB" ? ev.render("en") : heb(ev.render("he"));     // the holiday in the chosen language
            const emoji = holidayEmoji(ev.getDesc(), f, F as unknown as Record<string, number>);
            const c = styleFor(f, holidayCategory(f, F as unknown as Record<string, number>));
            return {
                id: `holiday-${iso}-${ev.getDesc()}`,
                title: `${emoji} ${name}`,
                start: iso,
                allDay: true,
                display: "block" as const,
                backgroundColor: c.bg,
                borderColor: c.border,
                textColor: c.text,
                classNames: ["holiday-event"],
                extendedProps: {
                    isHoliday: true,
                    holidayEmoji: emoji,
                    holidayName: name,
                    holidayInfo: `${heb(hd.renderGematriya())} · ${g.getDate()}.${g.getMonth() + 1}.${g.getFullYear()}`,
                },
            };
        });
    }, [showHolidays, hebcal, from, to, holidayCats]);

    // Format appointments for FullCalendar
    const events = useMemo(() => {
        return appointments
            .filter(app => {
                if (filterStatuses.length > 0) {
                    if (!filterStatuses.includes(app.status)) return false;
                } else if (app.status === "canceled" || app.status === "no_show") {
                    return false;
                }
                if (filterArtistNames.length > 0 && !filterArtistNames.includes(app.artist_name || "")) return false;
                if (filterTreatments.length > 0 && !String(app.title || "").split(" + ").some((n: string) => filterTreatments.includes(n))) return false;
                return true;
            })
            .map(app => {
                const isExternalGoogle = app.id === "00000000-0000-0000-0000-000000000000";
                const clientObj = clients.find(c => c.id === app.client_id);
                const isWalkIn = !!clientObj?.is_walk_in;

                return {
                    id: app.id,
                    // Plain-text fallback for accessibility/list-view — the actual
                    // on-screen rendering comes from the eventContent AppointmentCard.
                    title: isExternalGoogle ? app.title : `${app.title} - ${app.client_name || tx("ללא לקוח")}`,
                    start: app.starts_at,
                    end: app.ends_at,
                    // the worker's colour, or the status's (as always) — the block draws its own light card in it
                    // (AppointmentCard → components/calendar/look EventShell)
                    backgroundColor: "transparent",
                    borderColor: "transparent",
                    textColor: "#0f172a",
                    classNames: ["bc-block"],
                    editable: !isExternalGoogle,
                    extendedProps: {
                        ...app,
                        isExternalGoogle,
                        isWalkIn,
                        accent: app.artist_color || statusMeta(app.status).color,
                    }
                };
            });
    }, [appointments, clients, filterArtistNames, filterTreatments, filterStatuses]);

    // All appointments retain their actual event dates and IDs; only horizontal placement changes in the mobile week.
    const mobileLayout = useMemo(() => isMobile && viewType === "timeGridWeek" ? mobileOverlapLayout(events) : { events, css: "" }, [events, isMobile, viewType]);

    // how many appointments each day has — the ones on screen (the filters as they are), for the day's header
    const apptCountByDay = useMemo(() => {
        const m = new Map<string, number>();
        for (const e of events) {
            if (e.extendedProps.isExternalGoogle) continue;
            const k = toLocalDateStr(new Date(e.start));
            m.set(k, (m.get(k) ?? 0) + 1);
        }
        return m;
    }, [events]);

    // The deposit comes from the services chosen for the appointment (each service's own amount — the one place for it,
    // the owner 2026-10-24); a time picked before any service has none yet.
    function autoDeposit(_startIso: string, _endIso: string): number | "" {
        return "";
    }

    // a business with one person on its team — they're the one; "איש צוות" left empty failed the save (2026-10-15)
    // a worker sets appointments in their own calendar — always theirs (the server makes sure too); otherwise the one
    // performer when there's only one
    // (a worker the owner opened the whole team's calendar to picks the staff member like the management — lib/workerPerms)
    const soleArtist = (myRole === "artist" || myRole === "staff") && !may("all_calendars") ? (getCurrentUserId() || "")
        : artists.length === 1 ? artists[0].id : "";

    // A new appointment from the button (the phone's round "+", the toolbar's "+ הוספת תור") — the same window a
    // click on an empty slot opens, from the next round half hour: "now" to the minute was already past by the save,
    // and asked "a date in the past?" every time (2026-10-15)
    const openNewAppointmentNow = (day?: unknown) => {
        const now = new Date();
        now.setSeconds(0, 0);
        now.setMinutes(Math.ceil((now.getMinutes() + 1) / 30) * 30);
        // the phone's day list of another day: that day, at the same next half hour
        if (day instanceof Date && toLocalDateStr(day) !== toLocalDateStr(now)) now.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
        const later = new Date(now.getTime() + 2 * 60 * 60 * 1000);
        const pad = (n: number) => String(n).padStart(2, "0");
        const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
        setSelectedEventId(null);
        setTitle("");
        setStartAt(fmt(now));
        setEndAt(fmt(later));
        setDepositAmount(autoDeposit(now.toISOString(), later.toISOString()));
        setClientId(""); setClientSearch(""); setIsWalkIn(false);
        setArtistId(soleArtist); setStatus("scheduled"); setNotes(""); setPickedServiceIds([]);
        initialPicks.current = []; setFreeTitle(false); setDepositWanted(false); depositStash.current = "";
        setShowNewClientForm(false);
        setIsModalOpen(true);
    };

    const openAppointmentModal = (selectInfo: any) => {
        const localStart = new Date(selectInfo.startStr);
        const localEnd = new Date(selectInfo.endStr);
        const pad = (n: number) => String(n).padStart(2, "0");
        const formatForInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
        setSelectedEventId(null);
        setTitle("");
        setStartAt(formatForInput(localStart));
        setEndAt(formatForInput(localEnd));
        setDepositAmount(autoDeposit(localStart.toISOString(), localEnd.toISOString()));
        setClientId(""); setClientSearch(""); setIsWalkIn(false);
        setArtistId(soleArtist); setStatus("scheduled"); setNotes(""); setPickedServiceIds([]);
        initialPicks.current = []; setFreeTitle(false); setDepositWanted(false); depositStash.current = "";
        setShowNewClientForm(false);
        setIsModalOpen(true);
    };

    // Handle Calendar Actions
    const handleDateSelect = (selectInfo: any) => {
        selectInfo.view.calendar.unselect();
        setPendingSelectInfo(selectInfo);
        setShowTypeChooser(true);
    };

    // Populates and opens the full edit form for a given appointment — used
    // directly on desktop, and from the mobile view-sheet's "עריכה מלאה" button.
    const openEditModalFor = (app: any) => {
        setSelectedEventId(app.id);
        setTitle(app.title);

        const pad = (n: number) => String(n).padStart(2, "0");
        const formatForInput = (dStr: string) => {
            const d = new Date(dStr);
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
        };

        setStartAt(formatForInput(app.starts_at));
        setEndAt(formatForInput(app.ends_at));
        setClientId(app.client_id || "");
        setClientSearch(app.client_name || "");
        setIsWalkIn(!!(clients.find(c => c.id === app.client_id)?.is_walk_in));

        // Find matching artist ID if possible. Currently artist_name is returned. We might need a heuristic or the API to return artist_id.
        // Assuming the app has artist_name, let's try to match it, otherwise leave blank to force selection.
        const foundArtist = artists.find(a => a.display_name === app.artist_name || a.email === app.artist_name);
        setArtistId(foundArtist?.id || "");

        setStatus(app.status);
        setNotes(app.notes || "");
        setDepositAmount(app.deposit_amount_cents ? Math.round(app.deposit_amount_cents / 100) : "");
        {   // the services back from the title ("א + ב"), or the one saved
            const names: string[] = String(app.title || "").split(" + ");
            const ids = names.map(n => services.find(s => s.name === n)?.id).filter((x): x is string => !!x);
            const picks = ids.length === names.length ? ids : app.service_id ? [app.service_id] : [];
            setPickedServiceIds(picks);
            initialPicks.current = picks;
        }
        setFreeTitle(false); setDepositWanted(false); depositStash.current = "";
        setApptInvoiceId(null);
        setApptInvoiceData(null);
        setShowNewClientForm(false);
        setIsModalOpen(true);
        // Load existing invoice for this appointment (avoid duplicate creation)
        apiFetch<{ items: any[]; total: number }>(`/api/invoices?appointment_id=${app.id}&limit=1`)
            .then(r => {
                if (r.items.length > 0) {
                    setApptInvoiceId(r.items[0].id);
                    setApptInvoiceData(r.items[0]);
                }
            })
            .catch(() => {});
    };

    const handleEventClick = (clickInfo: any) => {
        // Block spurious click that fires right after a touch drag completes
        if (isDraggingEvent.current) return;
        const app = clickInfo.event.extendedProps;
        if (app.isClass) {
            setOpenClassId(app.sessionId);
            return;
        }
        if (app.isHoliday) {
            setHolidayPopup({ emoji: app.holidayEmoji, name: app.holidayName, info: app.holidayInfo });
            return;
        }
        if (app.isTask) {
            setSelectedTaskId(app.taskId);
            setTaskTitle(app.title);
            setTaskDate(app.date || "");
            setTaskStartTime(app.start_time || "");
            setTaskEndTime(app.end_time || "");
            setTaskNotes(app.notes || "");
            setTaskColor(app.color || "#8b5cf6");
            setTaskRecurrence((app.recurrence_type || "none") as "none"|"weekly"|"monthly"|"yearly");
            setTaskAssigneeId(app.assignee_id || "");
            setTaskKind(app.kind === "break" ? "break" : "task");
            setTaskLocks(true);
            setTaskOccurrence({ date: app.date, done: !!app.done, overdue: !!app.overdue, assigneeName: app.assignee_name || null });
            // Load full task to get recurrence details
            apiFetch<any>(`/api/tasks/${app.taskId}`).then(full => {
                setTaskRecurrenceDay(full.recurrence_day ?? "");
                setTaskRecurrenceMonth(full.recurrence_month ?? "");
                setTaskRecurrenceDaysOfWeek(
                    full.recurrence_days_of_week
                        ? full.recurrence_days_of_week.split(",").filter((s: string) => s !== "").map(Number)
                        : []
                );
                setTaskRecurrenceEndDate(full.recurrence_end_date || "");
                setTaskLocks(full.blocks_booking ?? true);
            }).catch(() => {});
            setIsTaskModalOpen(true);
            return;
        }
        if (app.isExternalGoogle) {
            showToast(tx("זהו אירוע מיומן גוגל — לא ניתן לערוך אותו מכאן."), "error");
            return;
        }

        // Clicking an appointment always opens the lightweight view sheet
        // first (quick actions: call, WhatsApp, status, payment) — "עריכה
        // מלאה" inside it opens the full edit form. Previously desktop
        // skipped straight to the edit form, which meant those quick actions
        // (WhatsApp in particular) only existed on mobile — unified so both
        // behave the same way.
        setViewSheetAppt(app);
    };

    const handleQuickStatusChange = async (appointmentId: string, newStatus: string) => {
        try {
            await apiFetch(`/api/appointments/${appointmentId}`, { method: "PATCH", body: JSON.stringify({ status: newStatus }) });
            setViewSheetAppt(null);
            loadData();
            showToast(tx("הסטטוס עודכן"));
        } catch (e: any) {
            showToast(e?.message || tx("שגיאה בעדכון סטטוס"), "error");
        }
    };

    // Upload a treatment photo straight from the view sheet, tagged to this
    // specific appointment — same endpoint/storage as the client profile
    // page's photo card (app/api/client_routes.py), just reachable without
    // navigating away from the calendar.
    const uploadViewSheetPhoto = async (clientId: string, appointmentId: string, e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploadingViewPhoto(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            fd.append("appointment_id", appointmentId);
            const { getToken } = await import("@/lib/api");
            const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
            const res = await fetch(`${API_BASE}/api/clients/${clientId}/photos`, {
                method: "POST",
                headers: { Authorization: `Bearer ${getToken()}` },
                body: fd,
            });
            if (!res.ok) throw new Error(await res.text());
            showToast(tx("התמונה נשמרה"));
        } catch (err: any) {
            showToast(err?.message || tx("שגיאה בהעלאת תמונה"), "error");
        } finally {
            setUploadingViewPhoto(false);
            e.target.value = "";
        }
    };

    // Resize (change duration) — show confirmation, capture times BEFORE revert
    const handleEventResize = async (resizeInfo: any) => {
        const app = resizeInfo.event.extendedProps;
        if (app.isExternalGoogle || app.isClass) { resizeInfo.revert(); return; }
        // A task pulled longer (or shorter) keeps its new end hour (the owner, 2026-11-08) — it used to
        // snap back. Its end is only an hour of the day, so a pull past midnight is refused.
        if (app.isTask) {
            const startDay = resizeInfo.event.startStr.split("T")[0];
            const [endDay, endClock] = (resizeInfo.event.endStr || "").split("T");
            const endTime = endClock?.slice(0, 5);
            if (!endTime || endDay !== startDay) { resizeInfo.revert(); return; }
            try {
                await apiFetch(`/api/tasks/${app.taskId}`, { method: "PUT", body: JSON.stringify({ end_time: endTime }) });
                setTasks(prev => prev.map(t => t.id === app.taskId ? { ...t, end_time: endTime } : t));
            } catch {
                showToast(tx("שגיאה בעדכון שעת הסיום של המשימה"), "error");
                resizeInfo.revert();
            }
            return;
        }

        // Capture new times BEFORE revert — revert mutates event object back to original
        const newStartStr = resizeInfo.event.startStr;
        const newEndStr = resizeInfo.event.endStr;
        const eventId = resizeInfo.event.id;
        const clientName = resizeInfo.event.extendedProps?.client_name || resizeInfo.event.title || tx("התור");
        const newEnd = new Date(newEndStr);
        const endLabel = newEnd.toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" });

        resizeInfo.revert();

        setDragConfirm({
            label: tx("לשנות את משך \"{0}\" לסיום בשעה {1}?", { 0: clientName, 1: endLabel }),
            onConfirm: async () => {
                setDragConfirm(null);
                try {
                    // Resizing only changes the end time — deliberately not sending
                    // starts_at here (even though it's logically unchanged) avoids a
                    // false-positive "reschedule" notification: the backend compares
                    // it against the stored value with a naive tz-unaware check, and
                    // FullCalendar's re-serialized local-time string doesn't match the
                    // UTC-stored value byte-for-byte even when the instant is the same.
                    await apiFetch(`/api/appointments/${eventId}`, {
                        method: "PATCH",
                        body: JSON.stringify({ ends_at: newEndStr }),
                    });
                    setAppointments(prev => prev.map(a => a.id === eventId ? { ...a, ends_at: newEndStr } : a));
                    showToast(tx("משך התור עודכן"));
                } catch (e: any) {
                    showToast(tx("שגיאה בעדכון משך התור: ") + (e?.message || ""), "error");
                }
            },
            onCancel: () => setDragConfirm(null),
        });
    };

    const handleEventDrop = async (dropInfo: any) => {
        const app = dropInfo.event.extendedProps;
        if (app.isClass) { dropInfo.revert(); return; }
        if (app.isExternalGoogle) {
            showToast(tx("לא ניתן להזיז אירועים מגוגל קלנדר חיצוני."), "error");
            dropInfo.revert();
            return;
        }
        if (app.isTask) {
            const startStr = dropInfo.event.startStr;
            const newDate = startStr.split("T")[0];
            const [, month, day] = newDate.split("-").map(Number);
            const timeMatch = startStr.match(/T(\d{2}:\d{2})/);
            const newTime = (!dropInfo.event.allDay && timeMatch) ? timeMatch[1] : null;
            // a task with an end moves whole — its end hour goes along (it stayed behind, so 12:00–14:00
            // moved to 15:00 ended before it began)
            const [endDay, endClock] = (dropInfo.event.endStr || "").split("T");
            const newEnd = (newTime && app.end_time && endDay === newDate && endClock) ? endClock.slice(0, 5) : null;
            const body: Record<string, unknown> = app.is_recurring
                ? { recurrence_day: day, recurrence_month: month }
                : { task_date: newDate };
            if (newTime) body.start_time = newTime;
            if (newEnd) body.end_time = newEnd;
            try {
                await apiFetch(`/api/tasks/${app.taskId}`, {
                    method: "PUT",
                    body: JSON.stringify(body),
                });
                setTasks(prev => prev.map(t => t.id === app.taskId
                    ? { ...t, date: newDate, ...(newTime ? { start_time: newTime } : {}), ...(newEnd ? { end_time: newEnd } : {}) }
                    : t
                ));
            } catch {
                showToast(tx("שגיאה בהזזת המשימה"), "error");
                dropInfo.revert();
            }
            return;
        }

        // Capture new times BEFORE revert — revert mutates the event object
        const newStartStr = dropInfo.event.startStr;
        const newEndStr = dropInfo.event.endStr;
        const eventId = dropInfo.event.id;
        const clientName = dropInfo.event.extendedProps?.client_name || dropInfo.event.title || tx("התור");

        // Revert visually first, then ask for confirmation (mobile + desktop)
        dropInfo.revert();
        const newStart = new Date(newStartStr);
        const isPast = newStart < new Date();
        const dateLabel = newStart.toLocaleDateString(intl(), { weekday: "long", day: "2-digit", month: "2-digit" });
        const timeLabel = newStart.toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" });

        setDragConfirm({
            label: tx("להזיז את \"{0}\" ל-{1} בשעה {2}?{3}", { 0: clientName, 1: dateLabel, 2: timeLabel, 3: isPast ? tx("\nשים לב — תאריך זה כבר עבר.") : "" }),
            onConfirm: async () => {
                setDragConfirm(null);
                try {
                    await apiFetch(`/api/appointments/${eventId}`, {
                        method: "PATCH",
                        body: JSON.stringify({ starts_at: newStartStr, ends_at: newEndStr }),
                    });
                    setAppointments(prev => prev.map(a => a.id === eventId ? { ...a, starts_at: newStartStr, ends_at: newEndStr } : a));
                    showToast(tx("התור הוזז בהצלחה"));
                } catch (e: any) {
                    showToast(tx("שגיאה בהזזת התור: ") + (e?.message || ""), "error");
                }
            },
            onCancel: () => setDragConfirm(null),
        });
    };

    // one save at a time — a second tap while it's being saved would set the appointment twice
    // the client's next appointments, in a new appointment's form — so the same appointment isn't set twice by
    // mistake, and two messages sent to the client (the owner, 2026-12-13)
    const [clientUpcoming, setClientUpcoming] = useState<Appointment[]>([]);
    useEffect(() => {
        if (!isModalOpen || selectedEventId || !clientId) { setClientUpcoming([]); return; }
        const now = new Date(), until = new Date(now.getTime() + 730 * 864e5);
        apiFetch<Appointment[]>(`/api/appointments?client_id=${clientId}&start=${encodeURIComponent(now.toISOString())}&end=${encodeURIComponent(until.toISOString())}`)
            .then(list => setClientUpcoming(list.filter(a => a.status === "scheduled")))
            .catch(() => setClientUpcoming([]));
    }, [isModalOpen, selectedEventId, clientId]);
    const openUpcoming = (a: Appointment) => {
        setIsModalOpen(false);
        setViewSheetAppt({ ...a, isWalkIn: false, isExternalGoogle: false });
        setTimeout(() => calendarRef.current?.getApi().gotoDate(a.starts_at), 300);
    };
    const whenText = (iso: string) => new Date(iso).toLocaleString(intl(), { weekday: "short", day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });

    const [savingAppt, setSavingAppt] = useState(false);
    const newClientForm = useRef<NewClientFormHandle>(null);
    const saveOnce = async () => {
        if (savingAppt) return;
        setSavingAppt(true);
        try {
            // a new client typed into the open form is saved first, then the appointment with them — one tap on
            // "קבע תור חדש" (the owner, 2026-12-14: name + phone filled in, the appointment wasn't set)
            let cid = clientId;
            if (showNewClientForm && newClientForm.current) {
                const created = await newClientForm.current.submit();
                if (!created) return;
                cid = created.id;
            }
            await handleSaveAppointment(false, cid);
        } finally { setSavingAppt(false); }
    };

    // the services picked (components/calendar/ServicePicker decides what a tap does); the title joins them and the
    // deposit is the sum of theirs (the owner changes it as before)
    const choosePickedServices = (ids: string[]) => {
        const picked = ids.map(x => services.find(s => s.id === x)).filter((s): s is (typeof services)[number] => !!s);
        setPickedServiceIds(ids);
        setTitle(picked.map(s => s.name).join(" + "));
        const deposit = picked.filter(s => s.requires_deposit).reduce((sum, s) => sum + (s.deposit_amount_cents / 100 || 0), 0);
        setDepositAmount(deposit || "");
        setDepositWanted(false);
    };

    const handleSaveAppointment = async (skipPastCheck = false, cid = clientId) => {
        // say exactly what's missing — not the whole list
        const missing = [!title && (services.length ? tx("שירות / טיפול") : tx("כותרת")), (!startAt || !endAt) && tx("זמנים"), !artistId && tx("איש צוות"), !cid && tx("לקוח")]
            .filter(Boolean);
        if (missing.length) {
            showToast(tx("יש למלא: {0}", { 0: missing.join(", ") }), "error");
            return;
        }

        const chosenStart = new Date(startAt);
        const original = selectedEventId ? appointments.find(a => a.id === selectedEventId) : null;
        const intoThePast = chosenStart < new Date() && (!original || new Date(original.starts_at).getTime() !== chosenStart.getTime());
        if (!skipPastCheck && intoThePast) {
            setPastDateConfirm({
                onConfirm: () => { setPastDateConfirm(null); handleSaveAppointment(true, cid); },
                onCancel: () => setPastDateConfirm(null),
            });
            return;
        }

        // another appointment for this client was set minutes ago — most likely the same one again (12.12: the same
        // client twice, 4 minutes apart, a month apart)
        const recent = !selectedEventId && cid === clientId && clientUpcoming.find(a => a.created_at && Date.now() - new Date(a.created_at).getTime() < 30 * 60 * 1000);
        if (recent && !confirm(tx("לפני {0} דקות כבר נקבע ל{1} תור ל-{2}. לקבוע עוד תור?\n\nאם רצית לתקן או להזיז את התור הקיים — לחצו ביטול ופתחו אותו.", {
            0: Math.max(1, Math.round((Date.now() - new Date(recent.created_at!).getTime()) / 60000)),
            1: recent.client_name || tx("הלקוח"),
            2: whenText(recent.starts_at),
        }))) return;

        try {
            const body: Record<string, unknown> = {
                title,
                client_id: cid,
                artist_id: artistId,
                starts_at: new Date(startAt).toISOString(),
                ends_at: new Date(endAt).toISOString(),
                status,
                notes: notes || null,
                deposit_amount_cents: depositAmount !== "" ? Math.round(Number(depositAmount) * 100) : 0,
            };
            if (pickedServiceIds.length) body.service_id = pickedServiceIds[0];
            // several services — the price is all of theirs, not the first one's alone (the server filled in only the
            // first's); a new appointment, or one whose services were changed. Services with no price add nothing, and
            // none priced leaves the price as it was.
            const listPrice = pickedServiceIds.reduce((c, id) => c + (services.find(s => s.id === id)?.price_cents || 0), 0);
            const picksChanged = !selectedEventId || pickedServiceIds.join() !== initialPicks.current.join();
            if (listPrice > 0 && picksChanged) body.total_price_cents = listPrice;

            if (selectedEventId) {
                await apiFetch(`/api/appointments/${selectedEventId}`, { method: "PATCH", body: JSON.stringify(body) });
            } else {
                await apiFetch("/api/appointments", { method: "POST", body: JSON.stringify(body) });
            }

            setIsModalOpen(false);
            loadData();
        } catch (e: any) {
            showToast(e?.message || tx("שגיאה בשמירת התור"), "error");
        }
    };

    const handlePaymentClick = (apptOverride?: any) => {
        // apptOverride lets a caller (e.g. the mobile view sheet) pass the
        // appointment directly instead of relying on selectedEventId, which
        // would still be stale in this same synchronous handler if it was
        // just set via setSelectedEventId() moments earlier.
        const appt = apptOverride || (selectedEventId ? appointments.find(a => a.id === selectedEventId) : null);
        if (!appt) return;

        setPaymentAppt({
            appointment_id: appt.id,
            client_id: appt.client_id,
            client_name: appt.client_name,
            client_loyalty_points: appt.client_loyalty_points || 0,
            remaining_cents: appt.remaining_cents || 0
        });
        setIsPaymentModalOpen(true);
    };

    const handlePaymentSuccess = () => {
        setIsPaymentModalOpen(false);
        setIsModalOpen(false);
        loadData();
        showToast(tx("התשלום אושר בהצלחה!"));
    };

    // Cancel / delete: a scheduled appointment, or one marked done that paid nothing — a payment that closed it and was
    // credited back (the owner, 2026-10-29: "it wasn't really done, and there's nowhere to cancel it"). One really paid
    // is credited first; the server says so (crud/appointment.cancel_appointment).
    const cancellable = (a: { status?: string; paid_cents?: number }) =>
        a.status === "scheduled" || (a.status === "done" && !((a.paid_cents ?? 0) > 0));

    const handleDeleteClick = () => {
        setDeleteReason("");
        setIsDeleteModalOpen(true);
    };

    const confirmDelete = async () => {
        if (!selectedEventId) return;
        const canceledId = selectedEventId;
        try {
            const url = deleteReason ? `/api/appointments/${selectedEventId}?reason=${deleteReason}` : `/api/appointments/${selectedEventId}`;
            await apiFetch(url, { method: "DELETE" });
            setIsDeleteModalOpen(false);
            setIsModalOpen(false);
            loadData();
            // canceled in time with a deposit paid — ask whether to give it back (the owner, 2026-10-26;
            // services/deposit_refund). A no-show isn't a cancellation; only who may issue a credit note is asked.
            if (deleteReason !== "no_show" && (myRole === "owner" || myRole === "admin")) {
                apiFetch<{ offer: RefundOffer | null }>(`/api/appointments/${canceledId}/deposit-refund`)
                    .then(r => { if (r.offer) setRefundOffer(r.offer); })
                    .catch(() => {});
            }
        } catch (e: any) {
            showToast(e?.message || tx("שגיאה במחיקת התור"), "error");
        }
    };

    const filteredClients = useMemo(() => {
        return clients.filter(c =>
            (c.full_name || "").toLowerCase().includes(clientSearch.toLowerCase()) ||
            (c.phone || "").includes(clientSearch)
        );
    }, [clients, clientSearch]);

    // Task events for FullCalendar
    const taskEvents = useMemo(() => tasks.map(t => ({
        id: `task-${t.id}-${t.date}`,
        title: `${t.is_recurring ? "🔁 " : "📌 "}${t.title}`,
        start: t.start_time ? `${t.date}T${t.start_time}` : t.date,
        end: t.end_time ? `${t.date}T${t.end_time}` : undefined,
        allDay: !t.start_time,
        // the block draws its own light card in the task's colour (red when it's late) — components/calendar/look
        backgroundColor: "transparent",
        borderColor: "transparent",
        textColor: "#0f172a",
        classNames: t.done ? ["bc-task", "bc-block", "opacity-55"] : ["bc-task", "bc-block"],
        editable: canSetTasks,

        extendedProps: { isTask: true, taskId: t.id, ...t, accent: t.overdue ? "#dc2626" : t.color },
    })), [tasks, canSetTasks]);

    // A day on a phone is a list (the owner's mockup, 2026-12-18) — the week stays the grid, the computer its day grid
    const mobileDayList = isMobile && viewType === "timeGridDay";
    const dayItems = useMemo<DayItem[]>(() => {
        if (!mobileDayList || !viewDate) return [];
        const day = toLocalDateStr(viewDate);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const all = [...events, ...classEvents, ...holidayEvents, ...taskEvents] as any[];
        return all.flatMap(e => {
            const raw = String(e.start ?? "");
            const dateOnly = raw.length === 10;                       // "2026-12-18" — an all-day thing
            const start = dateOnly ? new Date(`${raw}T00:00:00`) : new Date(raw);
            if (Number.isNaN(start.getTime()) || toLocalDateStr(start) !== day) return [];
            return [{ id: String(e.id), start, end: e.end ? new Date(e.end) : null, allDay: dateOnly || !!e.allDay,
                      title: String(e.title ?? ""), props: e.extendedProps ?? {} }];
        });
    }, [mobileDayList, viewDate, events, classEvents, holidayEvents, taskEvents]);
    // a block on screen keeps its size: the grid comes back from behind the list at its right size
    useEffect(() => {
        if (!mobileDayList) requestAnimationFrame(() => calendarRef.current?.getApi().updateSize());
    }, [mobileDayList]);

    // an appointment's service icon (lib/serviceIcons): its service's, else what its title says — none when it says
    // nothing (never an arbitrary one), and none at all when the business hid the icons
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const apptIcon = (p: Record<string, any>): IconKey | null => {
        if (terms.show_service_icons === false || p.isExternalGoogle || p.isTask || p.isClass || p.isHoliday) return null;
        const svc = p.service_id ? services.find(s => s.id === p.service_id) : null;
        if (svc) return serviceIconKey(svc, terms.business_type);
        const r = resolveServiceIcon(String(p.title || "").split(" + ")[0], null, terms.business_type);
        return r.how === "default" ? null : r.key;
    };

    const openNewTaskModal = (dateStr: string, startTime: string = "", endTime: string = "", kind: "task" | "break" = "task") => {
        setSelectedTaskId(null);
        setTaskKind(kind);
        setTaskLocks(true);
        setTaskTitle("");
        setTaskDate(dateStr);
        setTaskStartTime(startTime);
        setTaskEndTime(endTime);
        setTaskNotes("");
        setTaskColor(kind === "break" ? "#64748b" : "#8b5cf6");
        setTaskRecurrence("none");
        setTaskRecurrenceDay("");
        setTaskRecurrenceMonth("");
        setTaskRecurrenceDaysOfWeek([]);
        setTaskRecurrenceEndDate("");
        setTaskAssigneeId("");
        setTaskOccurrence(null);
        setIsTaskModalOpen(true);
    };

    // done — this occurrence (a recurring task is done one by one); a worker's tells the owner and the managers
    const toggleTaskDone = async () => {
        if (!selectedTaskId || !taskOccurrence) return;
        try {
            if (taskOccurrence.done) {
                await apiFetch(`/api/tasks/${selectedTaskId}/done?date=${taskOccurrence.date}`, { method: "DELETE" });
            } else {
                await apiFetch(`/api/tasks/${selectedTaskId}/done`, { method: "POST", body: JSON.stringify({ date: taskOccurrence.date }) });
            }
            setIsTaskModalOpen(false);
            loadData();
            showToast(taskOccurrence.done ? tx("הסימון בוטל") : tx("המשימה סומנה כבוצעה"));
        } catch (e: unknown) {
            showToast((e as { message?: string })?.message || tx("הסימון לא נשמר"), "error");
        }
    };

    const handleSaveTask = async () => {
        if (!taskTitle.trim()) { showToast(tx("יש להזין כותרת למשימה"), "error"); return; }
        if (taskKind === "break" && (!taskStartTime || !taskEndTime)) { showToast(tx("להפסקה או לפגישה צריך שעת התחלה ושעת סיום"), "error"); return; }
        if (taskRecurrence === "none" && !taskDate) { showToast(tx("יש לבחור תאריך"), "error"); return; }
        if (taskRecurrence === "weekly" && taskRecurrenceDaysOfWeek.length === 0) { showToast(tx("יש לבחור לפחות יום אחד בשבוע"), "error"); return; }
        if (taskRecurrence === "monthly" && !taskRecurrenceDay) { showToast(tx("יש לבחור יום בחודש"), "error"); return; }
        if (taskRecurrence === "yearly" && (!taskRecurrenceDay || !taskRecurrenceMonth)) { showToast(tx("יש לבחור יום וחודש"), "error"); return; }

        const body: any = {
            title: taskTitle.trim(),
            task_date: taskRecurrence === "none" ? taskDate : null,
            start_time: taskStartTime || null,
            end_time: taskEndTime || null,
            notes: taskNotes || null,
            color: taskColor,
            recurrence_type: taskRecurrence,
            recurrence_day: taskRecurrenceDay !== "" ? Number(taskRecurrenceDay) : null,
            recurrence_month: taskRecurrenceMonth !== "" ? Number(taskRecurrenceMonth) : null,
            recurrence_days_of_week: taskRecurrence === "weekly" ? taskRecurrenceDaysOfWeek.slice().sort().join(",") : null,
            recurrence_end_date: taskRecurrenceEndDate || null,
            assignee_id: taskAssigneeId || null,
            kind: taskKind,
            blocks_booking: taskKind === "break" ? true : taskLocks,
        };

        try {
            if (selectedTaskId) {
                await apiFetch(`/api/tasks/${selectedTaskId}`, { method: "PUT", body: JSON.stringify(body) });
            } else {
                await apiFetch("/api/tasks", { method: "POST", body: JSON.stringify(body) });
            }
            setIsTaskModalOpen(false);
            loadData();
            showToast(taskKind === "break" ? tx("נשמר ביומן — השעות האלה נעולות לתורים") : selectedTaskId ? tx("המשימה עודכנה") : tx("המשימה נוספה"));
        } catch (e: any) {
            showToast(e?.message || tx("שגיאה בשמירת המשימה"), "error");
        }
    };

    const handleDeleteTask = async () => {
        if (!selectedTaskId) return;
        if (!confirm(tx("למחוק את המשימה?"))) return;
        try {
            await apiFetch(`/api/tasks/${selectedTaskId}`, { method: "DELETE" });
            setIsTaskModalOpen(false);
            loadData();
            showToast(tx("המשימה נמחקה"));
        } catch (e: any) {
            showToast(e?.message || tx("שגיאה במחיקת המשימה"), "error");
        }
    };

    // First-load scroll position: roughly an hour before "now" so the current
    // time has some lead-in context, instead of opening at the top of the
    // configured business hours. Computed once — subsequent scroll position is
    // handled imperatively (see wasModalOpenRef effect above).
    const scrollTimeDefault = useMemo(() => {
        const d = new Date();
        d.setHours(d.getHours() - 1);
        const hh = String(Math.max(0, d.getHours())).padStart(2, "0");
        return `${hh}:00:00`;
    }, []);

    const saveCalendarHours = async () => {
        const toMins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
        const startMins = toMins(draftStartHour);
        const endMins = toMins(draftEndHour);
        // Any end time <= start time means "past midnight" → treat as midnight (24:00)
        const isMidnight = endMins <= startMins;
        const fcEnd = isMidnight ? "24:00:00" : `${draftEndHour}:00`;
        const saveEnd = isMidnight ? "00:00" : draftEndHour;
        setCalendarStartHour(`${draftStartHour}:00`);
        setCalendarEndHour(fcEnd);
        if (isMidnight) setDraftEndHour("00:00");
        try {
            await apiFetch("/api/studio/automation", { method: "PATCH", body: JSON.stringify({ calendar_start_hour: draftStartHour, calendar_end_hour: saveEnd }) });
        } catch { /* silent */ }
    };

    const calendarSettingsBody = (
        <>
            {/* Holidays toggle */}
            <button
                type="button"
                onClick={() => { toggleHolidays(); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-control border transition-all mb-3 min-h-11 ${showHolidays ? "bg-brand-soft border-brand/25 text-brand-text" : "bg-surface-muted border-line text-ink-muted"}`}
            >
                <span>{tx("הצגת חגים")}</span>
                <Switch as="span" size="sm" checked={showHolidays} onColor="bg-brand" />
            </button>
            {showHolidays && (
                <div className="mb-3 -mt-1 px-3 py-2 rounded-control border border-line bg-white space-y-1.5">
                    {HOLIDAY_CATS.map(c => (
                        <label key={c.key} className="flex items-center gap-2 text-xs text-ink-muted cursor-pointer min-h-6">
                            <input type="checkbox" checked={holidayCats[c.key]} onChange={() => toggleHolidayCat(c.key)} className="accent-brand" />
                            {c.label}
                        </label>
                    ))}
                </div>
            )}

            {/* Start / End hour inputs — side by side, a gap between them */}
            <div className="grid grid-cols-2 gap-3 mb-2">
                <div className="min-w-0">
                    <div className="text-xs font-bold text-ink-muted mb-1 flex items-center gap-1"><Clock className="w-3.5 h-3.5" aria-hidden />{tx(" התחלה")}</div>
                    <PickerBox type="time" label={tx("שעת התחלה")} value={draftStartHour} onChange={setDraftStartHour}
                        className="border border-line rounded-control px-2 py-2.5 text-sm font-semibold text-ink" />
                </div>
                <div className="min-w-0">
                    <div className="text-xs font-bold text-ink-muted mb-1 flex items-center gap-1"><Clock className="w-3.5 h-3.5" aria-hidden />{tx(" סיום")}</div>
                    <PickerBox type="time" label={tx("שעת סיום")} value={draftEndHour} onChange={setDraftEndHour}
                        className="border border-line rounded-control px-2 py-2.5 text-sm font-semibold text-ink" />
                </div>
            </div>
            <button
                type="button"
                onClick={saveCalendarHours}
                className="w-full py-1.5 rounded-control bg-brand hover:bg-brand-hover text-on-brand text-xs font-bold transition-colors min-h-11">
                {tx("שמור שעות")}
            </button>

            {/* Same component /automation's policy tab uses — one set of
                rules, reachable from both places, and live on the native app
                too since it's the same site. */}
            <div className="mt-3 pt-3 border-t border-line">
                <StaffReminderRulesSettings compact />
            </div>
        </>
    );

    return (
        <RequireAuth>
            <AppShell
                fullBleed={isMobile}
                title={tx("יומן תורים")}
                titleAction={
                    isMobile ? (
                        <>
                            {/* Mobile header: just two entry points — filters, and a single
                                "options" menu (new client + calendar settings) — instead of
                                cramming several buttons in a row. Both open as bottom sheets. */}
                            <button
                                type="button"
                                onClick={() => setShowFiltersSheet(true)}
                                aria-label={tx("פילטרים")}
                                className="relative w-11 h-11 flex items-center justify-center rounded-control bg-white text-ink hover:bg-surface-muted transition-colors border border-line shadow-raised"
                            >
                                <SlidersHorizontal className="h-5 w-5" strokeWidth={ICON_STROKE} aria-hidden />
                                {activeFilterCount > 0 && (
                                    <span className="absolute -top-1 -end-1 bg-brand text-on-brand text-[10px] font-bold rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1">
                                        {activeFilterCount}
                                    </span>
                                )}
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowCalSettings(true)}
                                aria-label={tx("אפשרויות יומן")}
                                className="w-11 h-11 flex items-center justify-center rounded-control bg-white text-ink hover:bg-surface-muted transition-colors border border-line shadow-raised"
                            >
                                <Settings className="h-5 w-5" strokeWidth={ICON_STROKE} aria-hidden />
                            </button>
                            <BottomSheet open={showCalSettings} onClose={() => setShowCalSettings(false)} title={tx("אפשרויות יומן")}>
                                <button
                                    type="button"
                                    onClick={() => { setShowCalSettings(false); router.push("/clients?create=1"); }}
                                    className="w-full flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-control text-sm font-bold bg-brand text-on-brand hover:bg-brand-hover transition-colors mb-4 min-h-11"
                                >
                                    <span className="text-base leading-none">+</span>
                                    {tx("לקוח חדש")}
                                </button>
                                {calendarSettingsBody}
                            </BottomSheet>
                            <BottomSheet
                                open={showFiltersSheet}
                                onClose={() => setShowFiltersSheet(false)}
                                title={tx("סינון יומן")}
                                footer={
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => { setFilterArtistNames([]); setFilterTreatments([]); setFilterStatuses([]); setFilterRoomIds([]); }}
                                            className="flex-1 min-h-11 rounded-control bg-surface-muted text-ink-muted text-sm font-bold"
                                        >
                                            {tx("נקה הכל")}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setShowFiltersSheet(false)}
                                            className="flex-1 min-h-11 rounded-control bg-brand text-on-brand text-sm font-bold"
                                        >
                                            {tx("הצג תוצאות")}
                                        </button>
                                    </div>
                                }
                            >
                                {artists.length > 0 && (
                                    <div className="mb-4">
                                        <div className="text-xs font-bold text-ink-subtle mb-2">{tx("איש צוות")}</div>
                                        <div className="flex flex-wrap gap-2">
                                            {artists.map(a => {
                                                const name = a.display_name || a.email;
                                                const active = filterArtistNames.includes(name);
                                                return (
                                                    <button
                                                        key={a.id}
                                                        type="button"
                                                        onClick={() => setFilterArtistNames(prev => toggleInArray(prev, name))}
                                                        className={`min-h-11 px-3 rounded-control text-sm font-semibold border transition-colors ${active ? "bg-brand border-brand-text text-on-brand" : "bg-white border-line text-ink"}`}
                                                    >
                                                        {name}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {classRooms.length > 0 && (
                                    <div className="mb-4">
                                        <div className="text-xs font-bold text-ink-subtle mb-2">{tx("חדר (שיעורים)")}</div>
                                        <div className="flex flex-wrap gap-2">
                                            {classRooms.filter(r => r.is_active).map(r => {
                                                const active = filterRoomIds.includes(r.id);
                                                return (
                                                    <button
                                                        key={r.id}
                                                        type="button"
                                                        onClick={() => setFilterRoomIds(prev => toggleInArray(prev, r.id))}
                                                        className={`min-h-11 px-3 rounded-control text-sm font-semibold border transition-colors ${active ? "bg-brand border-brand-text text-on-brand" : "bg-white border-line text-ink"}`}
                                                    >
                                                        {r.name}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {services.length > 0 && (
                                    <div className="mb-4">
                                        <div className="text-xs font-bold text-ink-subtle mb-2">{tx("סוג טיפול")}</div>
                                        <div className="flex flex-wrap gap-2">
                                            {services.map(s => {
                                                const active = filterTreatments.includes(s.name);
                                                return (
                                                    <button
                                                        key={s.id}
                                                        type="button"
                                                        onClick={() => setFilterTreatments(prev => toggleInArray(prev, s.name))}
                                                        className={`min-h-11 px-3 rounded-control text-sm font-semibold border transition-colors ${active ? "bg-brand border-brand-text text-on-brand" : "bg-white border-line text-ink"}`}
                                                    >
                                                        {s.name}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                <div>
                                    <div className="text-xs font-bold text-ink-subtle mb-2">{tx("סטטוס")}</div>
                                    <div className="flex flex-wrap gap-2">
                                        {(["scheduled", "done", "canceled", "no_show"] as const).map(s => {
                                            const active = filterStatuses.includes(s);
                                            const meta = statusMeta(s);
                                            return (
                                                <button
                                                    key={s}
                                                    type="button"
                                                    onClick={() => setFilterStatuses(prev => toggleInArray(prev, s))}
                                                    className={`min-h-11 px-3 rounded-control text-sm font-semibold border transition-colors ${active ? "bg-brand border-brand-text text-on-brand" : "bg-white border-line text-ink"}`}
                                                >
                                                    <meta.Icon className="inline h-4 w-4 align-[-3px] me-1" aria-hidden />{meta.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </BottomSheet>
                        </>
                    ) : undefined
                }
            >
                {/* ויקי for a team member — their month: the goal, their tasks, their appointments (2026-10-27) */}
                {myRole !== "owner" && myRole !== "superadmin" && (
                    <div className="mx-4 mt-3 md:mx-0 md:mt-0"><VikiWorkerCard /></div>
                )}

                {/* Self-booking prompt banner — the management's setting, not a worker's */}
                {selfBookingEnabled === false && !dismissedBookingBanner && canSetTasks && (
                    <div className="mx-4 mt-3 md:mx-0 md:mt-0 mb-3 flex items-center gap-3 bg-success-soft border border-success/25 rounded-control px-4 py-2.5 text-sm">
                        <CalendarDays className="h-5 w-5 shrink-0 text-success" aria-hidden />
                        <div className="flex-1 min-w-0">
                            <span className="font-bold text-success">{tx("רוצה שלקוחות יקבעו תורים עצמאית? ")}</span>
                            <a href="/automation?tab=policy" className="text-success underline font-semibold">{tx("הפעל קביעת תורים אונליין ←")}</a>
                        </div>
                        <button type="button" onClick={() => { setDismissedBookingBanner(true); try { localStorage.setItem(HIDE_BOOKING_BANNER_KEY, "1"); } catch {} }}
                            className="text-success hover:text-success font-bold text-base leading-none shrink-0">✕</button>
                    </div>
                )}

                {/* Today's broadcast banner */}
                {todayBroadcasts.length > 0 && (
                    <div className="mb-3 flex items-center gap-3 bg-brand-soft border border-brand/25 rounded-control px-4 py-2.5 text-sm">
                        <Megaphone className="h-5 w-5 shrink-0 text-brand-text" aria-hidden />
                        <div className="flex-1 min-w-0">
                            <span className="font-bold text-brand-text">{tx("תפוצה מתוזמנת היום: ")}</span>
                            {todayBroadcasts.map((b, i) => (
                                <span key={b.id} className="text-brand-text">
                                    {b.title}
                                    {` · ${new Date(b.scheduled_at).toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" })}`}
                                    {i < todayBroadcasts.length - 1 ? " | " : ""}
                                </span>
                            ))}
                        </div>
                        <a href="/broadcasts" className="text-xs font-bold text-brand-text hover:text-brand-text shrink-0 border border-brand/25 rounded-control px-2 py-1 hover:bg-brand-soft-strong transition">
                            {tx("לניהול ←")}
                        </a>
                        <button type="button" onClick={() => setTodayBroadcasts([])} className="text-brand-text hover:text-brand-text text-lg leading-none shrink-0">×</button>
                    </div>
                )}

                {/* Toast Notification */}
                {toast && (
                    <div
                        className={`fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-[200] flex items-center gap-3 px-5 py-3 rounded-card shadow-overlay text-white text-sm font-bold transition-all animate-in fade-in slide-in-from-bottom-4 duration-300 ${toast.type === "success" ? "bg-success" : "bg-danger"}`}
                    >
                        {toast.message}
                    </div>
                )}
                <style dangerouslySetInnerHTML={{
                    __html: `
                    .fc-timegrid-slot { height: 1.5em !important; }
                    /* The hours don't stretch past their ends — on a phone the pull at the top opened a white gap
                       between "כל היום" and the first hour (the owner, 2026-10-11) */
                    .fc .fc-scroller { overscroll-behavior: none; }
                    .holiday-event { font-size: 0.7rem !important; opacity: 0.9; }
                    .fc-timegrid-axis { width: 3.5rem !important; }

                    /* ── the look (the owner's mockup, 2026-12-18) — the grid's lines, today, the hours, the red line;
                       the blocks draw their own card (components/calendar/look EventShell). Where a block sits and how
                       tall it is stays FullCalendar's. ── */
                    .bc-cal .fc {
                        --bc-today-line: color-mix(in srgb, var(--primary) 25%, var(--surface));
                        /* the design system's tokens (BizControl 2.0) — the theme's brand flows into today and the picks */
                        --fc-border-color: var(--line);
                        --fc-page-bg-color: var(--surface);
                        --fc-neutral-bg-color: var(--surface-muted);
                        --fc-today-bg-color: color-mix(in srgb, var(--primary) 5%, var(--surface));
                        --fc-now-indicator-color: var(--danger);
                        --fc-event-bg-color: var(--primary-soft-strong);
                        --fc-event-border-color: color-mix(in srgb, var(--primary) 40%, var(--surface));
                        --fc-event-text-color: var(--foreground);
                        --fc-highlight-color: color-mix(in srgb, var(--primary) 8%, transparent);
                    }
                    .bc-cal .fc-theme-standard .fc-scrollgrid { border: 0; }
                    /* the half hours fainter than the hours */
                    .bc-cal .fc .fc-timegrid-slot-minor { border-top-style: dashed; border-top-color: color-mix(in srgb, var(--foreground) 6%, var(--surface)); }
                    /* the days' header */
                    .bc-cal .fc .fc-col-header-cell { background: var(--surface); vertical-align: middle; }
                    .bc-cal .fc .fc-col-header-cell-cushion { display: block; padding: 4px 2px; color: inherit; text-decoration: none; }
                    /* today — a light tint of the brand down its whole column, a fine frame of it */
                    .bc-cal .fc .fc-col-header-cell.fc-day-today { background: var(--primary-soft); box-shadow: inset 1px 0 0 var(--bc-today-line), inset -1px 0 0 var(--bc-today-line), inset 0 1px 0 var(--bc-today-line); }
                    .bc-cal .fc .fc-timegrid-col.fc-day-today,
                    .bc-cal .fc .fc-timegrid .fc-daygrid-day.fc-day-today { box-shadow: inset 1px 0 0 var(--bc-today-line), inset -1px 0 0 var(--bc-today-line); }
                    /* the hours, and "כל היום" */
                    .bc-cal .fc .fc-timegrid-slot-label { color: var(--foreground-muted); font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
                    .bc-cal .fc .fc-timegrid-slot-label-cushion { padding: 0 6px; }
                    .bc-cal .fc .fc-timegrid-axis-cushion { color: var(--foreground-subtle); font-size: 11px; font-weight: 600; }
                    /* a block's outer box only holds its card */
                    .bc-cal .fc .fc-event.bc-block,
                    .bc-cal .fc .fc-event.bc-block:hover { background: transparent !important; border: 0 !important; box-shadow: none !important; }
                    .bc-cal .fc .fc-event.bc-block .fc-event-main { padding: 0 !important; }
                    .bc-cal .fc .fc-daygrid-event.bc-block { margin-top: 2px; }
                    .bc-cal .fc .bc-block.fc-event-mirror { opacity: 0.85; }
                    .bc-cal .fc .holiday-event { border-radius: 8px !important; }
                    /* the red line now, and the time beside it on the hours' side */
                    .bc-cal .fc .fc-timegrid-now-indicator-line { border-color: var(--danger); border-width: 2px 0 0; }
                    .bc-cal .fc .fc-timegrid-now-indicator-arrow { border: 0 !important; margin-top: -10px !important; left: 0 !important; right: 0 !important; display: flex; justify-content: center; z-index: 5; }
                    .bc-now-tag { display: inline-block; height: 20px; padding: 0 6px; border-radius: 9999px; background: var(--danger); color: #ffffff; font-size: 11px; font-weight: 700; line-height: 20px; font-variant-numeric: tabular-nums; box-shadow: 0 2px 6px -2px color-mix(in srgb, var(--danger) 60%, transparent); }
                    /* the month */
                    .bc-cal .fc .fc-daygrid-day-number { font-size: 13px; font-weight: 700; color: var(--foreground); padding: 6px 8px; text-decoration: none; }
                    .bc-cal .fc .fc-daygrid-day.fc-day-today .fc-daygrid-day-number { margin: 4px; min-width: 26px; padding: 2px 7px; border-radius: 9999px; background: var(--primary); color: var(--on-primary); text-align: center; }
                    .bc-cal .fc .fc-day-other .fc-daygrid-day-top { opacity: 0.45; }
                    .bc-cal .fc .fc-daygrid-more-link { font-size: 11px; font-weight: 700; color: var(--primary-text); }

                    @media (max-width: 768px) {
                        /* Bigger slots — comfortable finger tap */
                        .fc-timegrid-slot { height: 2.5rem !important; }
                        ${mobileLayout.css}
                        /* Readable time labels */
                        .fc-timegrid-slot-label { font-size: 0.72rem !important; color: var(--foreground-muted) !important; font-weight: 600 !important; }
                        /* The hours and "כל היום" on the right side of their column; "כל היום" smaller, its row thin —
                           the room goes to the days (the owner, 2026-10-11) */
                        .fc-timegrid-axis { width: 2.5rem !important; }
                        .fc-direction-rtl .fc-timegrid-slot-label-frame { text-align: right !important; }
                        .fc .fc-timegrid-axis-frame { justify-content: flex-start !important; }
                        .fc .fc-timegrid-axis-cushion { font-size: 0.62rem !important; line-height: 1.1 !important; padding: 0 2px !important; white-space: normal !important; }
                        .fc .fc-timegrid .fc-daygrid-body-natural .fc-daygrid-day-events { margin-bottom: 2px !important; }
                        .bc-cal .fc .fc-timegrid-slot-label-cushion { padding: 0 3px; }
                        .bc-now-tag { height: 18px; padding: 0 4px; font-size: 10px; line-height: 18px; }
                        /* Events — full text, wraps inside block */
                        .fc-event { font-size: 0.82rem !important; border-radius: 6px !important; }
                        .fc-event-title { font-size: 0.82rem !important; font-weight: 700 !important; white-space: normal !important; word-break: break-word !important; overflow: hidden !important; text-overflow: unset !important; line-height: 1.25 !important; }
                        .fc-event-time { font-size: 0.74rem !important; opacity: 0.88; }
                        /* 1px — the block's own content has its padding; a week's columns are narrow */
                        .fc-timegrid-event .fc-event-main { padding: 1px !important; }
                        .fc-timegrid-event .fc-event-main-frame { overflow: hidden !important; }
                        /* Timed task cards fill the real time span; never collapse to their text height.
                           Keep the task's existing stacking priority above overlapping appointments. */
                        .fc-timegrid-event-harness:has(> .bc-task) { z-index: 20 !important; }
                        .fc-timegrid-event-harness > .fc-timegrid-event.bc-task { bottom: 0 !important; }
                        .fc-timegrid-event.bc-task .fc-event-main { height: 100% !important; min-height: 0; }
                        .bc-cal .fc .fc-timegrid .fc-daygrid-day-events { min-height: 0 !important; margin-bottom: 0 !important; }
                        .bc-cal .fc .fc-timegrid .fc-daygrid-event { margin-top: 1px !important; }
                        .bc-cal .fc .fc-timegrid .fc-daygrid-more-link { font-size: 10px; line-height: 13px; padding: 0 1px; }
                        .bc-cal .fc .fc-popover .bc-all-day-label { white-space: normal; overflow: visible; text-overflow: clip; text-align: start; }
                        /* Day header */
                        .fc-col-header-cell { font-size: 0.88rem !important; font-weight: 700 !important; }
                        .fc-col-header-cell-cushion { padding: 2px 1px !important; }
                        .fc-scrollgrid { border-radius: 0 !important; }
                        .fc-timegrid-slot-lane { cursor: pointer !important; }
                    }
                `}} />
                {/* on a phone the calendar fills what's left of the screen below the banners and above the bottom bar — 12px
                    from the sides (+ its own 4px), not touching them */}
                <div className={`px-3 py-1 md:p-2 max-w-[1600px] w-full mx-auto flex flex-col ${isMobile ? "flex-1 min-h-0" : "h-[calc(100dvh-5rem)]"}`}>

                    {/* Minimal top bar — only error/loading, no date range or holidays toggle */}
                    {(loading || err) && (
                        <div className="flex items-center gap-2 mb-1">
                            {loading && <div className="animate-spin h-4 w-4 border-2 border-ink-subtle border-t-transparent rounded-full flex-shrink-0"></div>}
                            {err && <div className="text-xs font-medium text-danger bg-danger-soft px-2 py-1 rounded">{err}</div>}
                        </div>
                    )}

                    {/* the toolbar (the owner's mockup, 2026-12-18) — FullCalendar's own navigation, the page's actions */}
                    <div className={isMobile ? "mb-2" : "mb-3"}>
                        <CalendarToolbar
                            compact={isMobile}
                            range={isMobile ? currentDateRange.short : currentDateRange.long}
                            view={viewType}
                            onPrev={() => calendarRef.current?.getApi().prev()}
                            onNext={() => calendarRef.current?.getApi().next()}
                            onToday={() => calendarRef.current?.getApi().today()}
                            onView={(v: CalendarView) => calendarRef.current?.getApi().changeView(v)}
                        >
                            <div className="flex items-center gap-2 relative" ref={calSettingsRef}>
                                {/* the workers — the same filter the phone's "סינון יומן" sets (one worker, or all of them) */}
                                {artists.length > 1 && (
                                    <label className="relative flex items-center">
                                        <span className="sr-only">{tx("איש צוות")}</span>
                                        <select
                                            value={filterArtistNames.length === 1 ? filterArtistNames[0] : ""}
                                            onChange={e => setFilterArtistNames(e.target.value ? [e.target.value] : [])}
                                            className="h-10 rounded-control border border-line bg-white shadow-raised transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-text/40 appearance-none ps-3 pe-8 text-sm font-semibold text-ink cursor-pointer"
                                        >
                                            <option value="">{tx("כל העובדים")}</option>
                                            {artists.map(a => { const name = a.display_name || a.email; return <option key={a.id} value={name}>{name}</option>; })}
                                        </select>
                                        <ChevronDown className="pointer-events-none absolute end-2.5 h-4 w-4 text-ink-muted" strokeWidth={ICON_STROKE} aria-hidden />
                                    </label>
                                )}
                                {classRooms.length > 1 && (
                                    <select
                                        value={filterRoomIds[0] ?? ""}
                                        onChange={e => setFilterRoomIds(e.target.value ? [e.target.value] : [])}
                                        aria-label={tx("חדר")}
                                        className="h-10 rounded-control border border-line bg-white shadow-raised transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-text/40 px-3 text-sm font-semibold text-ink"
                                    >
                                        <option value="">{tx("שיעורים: כל החדרים")}</option>
                                        {classRooms.filter(r => r.is_active).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                                    </select>
                                )}
                                <button
                                    type="button"
                                    onClick={() => router.push("/clients?create=1")}
                                    aria-label={tx("לקוח חדש")}
                                    title={tx("לקוח חדש")}
                                    className="h-10 rounded-control border border-line bg-white shadow-raised transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-text/40 flex w-10 items-center justify-center text-ink"
                                >
                                    <UserPlus className="h-[18px] w-[18px]" strokeWidth={ICON_STROKE} aria-hidden />
                                </button>
                                {/* Calendar settings button */}
                                <button
                                    type="button"
                                    onClick={() => setShowCalSettings(s => !s)}
                                    aria-label={tx("הגדרות יומן")}
                                    aria-expanded={showCalSettings}
                                    title={tx("הגדרות יומן")}
                                    className={`h-10 rounded-control border border-line bg-white shadow-raised transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-text/40 flex w-10 items-center justify-center ${showCalSettings ? "text-brand-text" : "text-ink"}`}
                                >
                                    <SlidersHorizontal className="h-[18px] w-[18px]" strokeWidth={ICON_STROKE} aria-hidden />
                                </button>
                                {showCalSettings && (
                                    <div className="absolute top-12 end-0 z-50 bg-white rounded-control shadow-overlay border border-line p-3 w-64 text-sm">
                                        <div className="font-bold text-ink mb-3 text-xs uppercase tracking-wide border-b pb-2">{tx("הגדרות יומן")}</div>
                                        {calendarSettingsBody}
                                    </div>
                                )}
                                <button
                                    type="button"
                                    onClick={openNewAppointmentNow}
                                    className="flex h-10 items-center gap-1.5 rounded-control bg-brand px-4 text-sm font-bold text-on-brand shadow-[0_6px_16px_-8px_rgba(37,99,235,0.7)] transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-text/40 focus-visible:ring-offset-2"
                                >
                                    <Plus className="h-4 w-4" strokeWidth={2} aria-hidden />{tx("הוספת תור")}
                                </button>
                            </div>
                        </CalendarToolbar>
                    </div>

                    {/* Calendar Container */}
                    <div
                        data-tour="calendar-grid"
                        className="bc-cal flex-1 min-h-0 bg-white rounded-card border border-line/80 shadow-[0_1px_3px_rgba(15,23,42,0.05),0_12px_32px_-20px_rgba(15,23,42,0.18)] overflow-hidden relative"
                        onTouchStart={handleTouchStart}
                        onTouchEnd={handleTouchEnd}
                    >
                        {/* dayMinWidth was removed from the FullCalendar props below — it forces
                            FullCalendar's horizontal-scroll layout (renderHScrollLayout), which
                            requires a premium ScrollGrid plugin we don't have installed and throws
                            "No ScrollGrid implementation" — confirmed in @fullcalendar/daygrid's own
                            source. Crashed every time on mobile (isMobile ? 130 : undefined), never
                            on desktop (always undefined there). Week view on mobile just renders at
                            whatever width the simple (non-scrolling) layout gives it for now. */}
                        {/* a day on a phone — the list; the grid stays behind it (its dates and the navigation are FullCalendar's) */}
                        {mobileDayList && (
                            <DayList items={dayItems} onOpen={props => handleEventClick({ event: { extendedProps: props } })}
                                showMoney={myRole === "owner" || myRole === "superadmin"} iconFor={apptIcon} />
                        )}
                        <div className={mobileDayList ? "hidden" : "h-full"}>
                        <FullCalendar
                            ref={calendarRef}
                            plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
                            initialView="timeGridWeek"
                            // its own toolbar is ours now (components/calendar/CalendarToolbar, above) — the same prev /
                            // next / today / changeView
                            headerToolbar={false}
                            footerToolbar={false}
                            locales={[heLocale]}
                            locale={intl() === "en-GB" ? "en" : "he"}
                            direction={intl() === "en-GB" ? "ltr" : "rtl"}
                            // the hours as "09:00" in both languages (the owner's mockup, 2026-12-18)
                            slotLabelFormat={HOUR_FORMAT}
                            {...(intl() === "en-GB" ? { eventTimeFormat: HOUR_FORMAT } : {})}
                            // a day's header — the weekday, the date, how many appointments, "היום" (components/calendar/look)
                            dayHeaderContent={(arg: DayHeaderContentArg) => arg.view.type === "dayGridMonth"
                                ? <span className="text-xs font-bold text-ink-muted">{arg.text}</span>
                                : <DayHeader date={arg.date} isToday={arg.isToday} count={apptCountByDay.get(toLocalDateStr(arg.date)) ?? 0} />}
                            // the time now, on the hours' side, as a small red tag beside the red line
                            nowIndicatorContent={(arg: NowIndicatorContentArg) => arg.isAxis
                                ? <span className="bc-now-tag">{arg.date.toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit", hour12: false })}</span>
                                : null}
                            selectable={true}
                            editable={true}
                            selectMirror={true}
                            longPressDelay={300}
                            eventLongPressDelay={300}
                            selectLongPressDelay={300}
                            dayMaxEvents={true}
                            views={{ timeGridWeek: { dayMaxEventRows: isMobile ? 2 : true, dayMaxEvents: isMobile ? 2 : true } }}
                            nowIndicator={true}
                            scrollTime={scrollTimeDefault}
                            allDaySlot={true}
                            slotMinTime={calendarStartHour}
                            slotMaxTime={calendarEndHour}
                            expandRows={!isMobile}
                            stickyHeaderDates={true}
                            slotDuration="00:30:00"
                            slotLabelInterval="01:00"
                            // appointments at the same hours side by side — one on top of another hid the one under it,
                            // its client and whether its deposit was paid (the owner, 2026-12-18, the phone and the
                            // computer; was on top of each other since 2026-11-08). A narrow one draws its short card
                            // (components/AppointmentCard), every one stays a tap away.
                            slotEventOverlap={false}
                            // a phone: a day's header opens that day's list (the owner's mockup) — the week stays the default
                            navLinks={isMobile}
                            navLinkDayClick={(date: Date) => calendarRef.current?.getApi().changeView("timeGridDay", date)}
                            events={[...mobileLayout.events, ...classEvents, ...holidayEvents, ...taskEvents]}
                            select={handleDateSelect}
                            eventClick={handleEventClick}
                            eventDragStart={() => { isDraggingEvent.current = true; }}
                            eventDragStop={() => { setTimeout(() => { isDraggingEvent.current = false; }, 300); }}
                            eventDrop={handleEventDrop}
                            eventResize={handleEventResize}
                            datesSet={handleDatesSet}
                            eventContent={(arg: any) => {
                                const p = arg.event.extendedProps;
                                // Holidays and untimed tasks have no client/status/payment —
                                // routing them through AppointmentCard (built for real
                                // appointments) rendered a bogus "ללא לקוח" line plus a broken
                                // status icon for every single one, and their 3-line height
                                // is exactly why the all-day row looked oversized. A plain
                                // single-line label is both correct and compact. No hardcoded
                                // text color here — inherit it, since holiday events set a dark
                                // textColor (#0369a1) while tasks set white; AppointmentCard's
                                // hardcoded text-white silently broke holiday's own color.
                                const inMonth = arg.view.type === "dayGridMonth";
                                if (p.mobileLayered && isMobile && arg.view.type === "timeGridWeek") return <MobileLayeredCard eventId={arg.event.id} timeText={arg.timeText} p={p} />;
                                if (isMobile && arg.view.type === "timeGridWeek" && arg.event.allDay && (p.isTask || p.isHoliday)) {
                                    const label = p.isHoliday ? arg.event.title : p.title;
                                    return <div title={label} className="bc-all-day-label w-full truncate px-0.5 py-px text-[10px] font-semibold leading-tight text-center" style={p.isTask ? {backgroundColor:"#e8eeea",color:"#243c34",borderRadius:4}:undefined}>{label}</div>;
                                }
                                if (p.isClass) {
                                    return (
                                        <EventShell accent={p.accent || "#3b82f6"} fit={inMonth ? "auto" : "fill"}>
                                        <div className="px-1.5 py-1 h-full w-full overflow-hidden text-[11px] leading-tight">
                                            <div className="font-bold truncate"><span className="font-semibold tabular-nums text-ink">{arg.timeText}</span> {arg.event.title}</div>
                                            <div className="flex items-center gap-1 text-ink-muted truncate">
                                                <Users className="w-3 h-3 shrink-0" aria-hidden />
                                                <span className="tabular-nums">{p.booked}/{p.capacity}</span>
                                                {p.room_name && <span className="truncate">· {p.room_name}</span>}
                                                {p.status !== "scheduled" && p.status !== "done" && <span>{tx("· בוטל")}</span>}
                                            </div>
                                        </div>
                                        </EventShell>
                                    );
                                }
                                // Holidays and tasks wrap onto more lines instead of being cut to "ראש", "פרש" or "📌 לז"; a
                                // task with hours shows them and its name at the top of its block, not lost in the middle
                                // (the owner, 2026-10-11).
                                if (p.isHoliday) {
                                    return (
                                        <div className="px-1 py-0.5 w-full text-[10px] font-semibold leading-tight whitespace-normal break-words">
                                            {/* a phone's narrow column: a word a line, "…" when a word is too long — never cut between letters */}
                                            {isMobile ? <WordLines text={arg.event.title} /> : arg.event.title}
                                        </div>
                                    );
                                }
                                if (p.isTask) {
                                    const TaskIcon = p.done ? CircleCheck : p.overdue ? TriangleAlert : p.kind === "break" ? Coffee
                                        : p.locks ? Lock : p.is_recurring ? Repeat : Pin;
                                    // an all-day task is a chip in the all-day row (a recurring one with its repeat mark); a
                                    // task with hours a block like an appointment's — both in the task's own colour
                                    return (
                                        <EventShell accent={p.accent || "#8b5cf6"} fit={arg.event.allDay || inMonth ? "auto" : "fill"} strip={!arg.event.allDay} title={[arg.timeText,p.title,p.assignee_name].filter(Boolean).join(" · ")}
                                            className={arg.event.allDay ? "rounded-control" : ""}>
                                        <div data-task-span className="px-1 md:px-1.5 py-0.5 h-full w-full text-[11px] @max-[3.5rem]:text-[9.5px] font-semibold leading-tight whitespace-normal break-words @max-[1.75rem]:[writing-mode:vertical-rl] @max-[1.75rem]:rotate-180 @max-[1.75rem]:px-0">
                                            {!arg.event.allDay && (
                                                <div className="tabular-nums whitespace-nowrap @max-[1.75rem]:hidden [@container(max-height:1.8rem)]:hidden">
                                                    <span className="@max-[6rem]:hidden">{arg.timeText}</span>
                                                    <span className="hidden @max-[6rem]:inline">{startOfTimeText(arg.timeText)}</span>
                                                </div>
                                            )}
                                            <div className="flex items-start gap-1">
                                                <TaskIcon className="w-3 h-3 shrink-0 mt-px @max-[3.5rem]:hidden" style={{ color: p.accent }} aria-hidden />
                                                <span className={`min-w-0 @max-[3.5rem]:hidden ${p.done ? "line-through" : ""}`}>{p.title}{p.assignee_name ? ` · ${p.assignee_name}` : ""}</span>
                                                {/* a narrow block (a week on a phone): a word a line, "…" when a word is too long */}
                                                <span className={`hidden min-w-0 flex-1 @max-[3.5rem]:block ${p.done ? "line-through" : ""}`}><WordLines text={p.title} /></span>
                                            </div>
                                        </div>
                                        </EventShell>
                                    );
                                }
                                return (
                                    <AppointmentCard
                                        timeText={arg.timeText}
                                        title={p.title}
                                        clientName={p.client_name || tx("ללא לקוח")}
                                        clientId={p.client_id}
                                        clientAvatarVersion={p.client_avatar_version}
                                        artistName={p.artist_name}
                                        status={p.status}
                                        paidCents={p.paid_cents}
                                        remainingCents={p.remaining_cents}
                                        deposit={p.deposit_amount_cents > 0 && !p.payment_verified_at && p.status === "scheduled"
                                            ? (p.payment_sent_at ? "reported" : "waiting") : null}
                                        depositCents={p.deposit_amount_cents || 0}
                                        isWalkIn={p.isWalkIn}
                                        isExternalGoogle={p.isExternalGoogle}
                                        accent={p.accent || "#3b82f6"}
                                        inMonth={inMonth}
                                        icon={(() => { const k = apptIcon(p); return k ? <IconGlyph iconKey={k} className="size-3.5" /> : null; })()}
                                    />
                                );
                            }}
                            height="100%"
                        />
                        </div>
                    </div>
                </div>

                {/* Mobile quick-actions view sheet — tapping an appointment opens this
                    first; "עריכה מלאה" hands off to the existing edit form below. */}
                {viewSheetAppt && (() => {
                    const app = viewSheetAppt;
                    const client = clients.find(c => c.id === app.client_id);
                    const meta = statusMeta(app.status);
                    const timeStr = (iso: string) => new Date(iso).toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" });
                    const dateStr = (iso: string) => new Date(iso).toLocaleDateString(intl(), { weekday: "long", day: "numeric", month: "long" });
                    const depositCents = app.deposit_amount_cents || 0;
                    const depositApproved = !!app.payment_verified_at;
                    const depositReported = !depositApproved && !!app.payment_sent_at;
                    const depositILS = `₪${(depositCents / 100).toLocaleString(intl())}`;
                    // money — the owner's and the managers', and a worker's the owner allowed payments (lib/workerPerms)
                    const mayApprove = may("payments");
                    return (
                        <BottomSheet open={true} onClose={() => setViewSheetAppt(null)} title={app.client_name || tx("ללא לקוח")}>
                            {app.client_avatar_version && <div className="flex items-center gap-2.5 mb-3">
                                <ClientAvatar clientId={app.client_id} version={app.client_avatar_version} name={app.client_name} className="size-10 flex text-sm" />
                                <span className="font-bold text-ink">{app.client_name}</span>
                            </div>}
                            <div className="space-y-1 mb-4 text-sm text-ink-muted">
                                <div className="flex items-center gap-2"><CalendarDays className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden />{dateStr(app.starts_at)}</div>
                                <div className="flex items-center gap-2"><Clock className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden /><span dir="ltr">{timeStr(app.starts_at)}–{timeStr(app.ends_at)}</span></div>
                                {app.title && <div className="flex items-center gap-2"><Tag className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden />{app.title}</div>}
                                {app.artist_name && <div className="flex items-center gap-2"><User className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden />{app.artist_name}</div>}
                                {/* who set it, and when (the owner, 2026-12-13: "מי קבע את התור הזה") */}
                                {app.created_by_name && app.created_at && (
                                    <div className="text-xs text-ink-muted">
                                        {tx(app.created_via === "request" ? "אושר מבקשה אונליין על ידי {0} · {1}" : "נקבע על ידי {0} · {1}", {
                                            0: app.created_by_name,
                                            1: new Date(app.created_at).toLocaleString(intl(), { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }),
                                        })}
                                    </div>
                                )}
                                <div className="flex items-center gap-2">
                                    <meta.Icon className="h-4 w-4 shrink-0" style={{ color: meta.color }} aria-hidden />
                                    <span>{meta.label}</span>
                                </div>
                            </div>

                            {depositCents > 0 && (
                                <div className={`mb-4 rounded-card border p-3 ${depositApproved ? "bg-success-soft border-success/25" : depositReported ? "bg-brand-soft border-brand/25" : "bg-warning-soft border-warning/25"}`}>
                                    <div className={`flex items-center gap-2 text-sm font-bold ${depositApproved ? "text-success" : depositReported ? "text-brand-text" : "text-warning"}`}>
                                        {depositApproved ? <CircleCheck className="w-4 h-4 shrink-0" aria-hidden />
                                            : depositReported ? <BellRing className="w-4 h-4 shrink-0" aria-hidden />
                                            : <Hourglass className="w-4 h-4 shrink-0" aria-hidden />}
                                        {depositApproved ? tx("המקדמה אושרה ({0})", { 0: depositILS })
                                            : depositReported ? tx("הלקוח דיווח ששילם מקדמה של {0}", { 0: depositILS })
                                            : tx("ממתין למקדמה של {0}", { 0: depositILS })}
                                    </div>
                                    {depositReported && (
                                        <div className="text-xs text-brand-text mt-0.5 ms-6">
                                            {new Date(app.payment_sent_at).toLocaleString(intl(), { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}
                                        </div>
                                    )}
                                    {!depositApproved && app.payment_proof_url && (
                                        <a href={imgUrl(app.payment_proof_url)} target="_blank" rel="noopener noreferrer"
                                            className="mt-2 flex items-center gap-3 rounded-control bg-white border border-line p-2 hover:bg-surface-muted transition">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={imgUrl(app.payment_proof_url)} alt={tx("צילום התשלום ששלח הלקוח")} className="w-12 h-16 object-cover rounded-control border border-line" />
                                            <span className="text-sm font-semibold text-ink">{tx("הצילום ששלח הלקוח — לחיצה פותחת בגודל מלא")}</span>
                                        </a>
                                    )}
                                    {!depositApproved && mayApprove && (
                                        <button type="button" data-tour="deposit-approve"
                                            onClick={() => {
                                                setDepositToConfirm({ appointmentId: app.id, amountCents: depositCents, clientName: app.client_name || "",
                                                                      proofUrl: app.payment_proof_url, reportedAt: app.payment_sent_at });
                                                setViewSheetAppt(null);
                                            }}
                                            className="mt-2 w-full min-h-11 rounded-control bg-success hover:bg-success/90 text-white text-sm font-black transition">
                                            {tx("אישור המקדמה")}
                                        </button>
                                    )}
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-2 mb-4">
                                <a
                                    href={client?.phone ? `tel:${client.phone}` : undefined}
                                    className={`min-h-11 flex items-center justify-center gap-1.5 rounded-control text-sm font-bold border ${client?.phone ? "bg-white border-line text-ink hover:bg-surface-muted" : "bg-surface-muted border-line text-ink-subtle pointer-events-none"}`}
                                >
                                    <Phone className="h-4 w-4" aria-hidden />{tx("התקשר")}
                                </a>
                                <a
                                    href={client?.phone ? `https://wa.me/${whatsappNumber(client.phone)}` : undefined}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={`min-h-11 flex items-center justify-center gap-1.5 rounded-control text-sm font-bold border ${client?.phone ? "bg-success-soft border-success/25 text-success hover:bg-success/15" : "bg-surface-muted border-line text-ink-subtle pointer-events-none"}`}
                                >
                                    <MessageCircle className="h-4 w-4" aria-hidden />{tx("וואטסאפ")}
                                </a>
                            </div>

                            {/* No manual "done" toggle — an appointment is marked done automatically
                                by the backend the moment a full payment is recorded
                                (app/crud/payment.py), via the payment button below. "No-show" stays
                                a direct status toggle since it has nothing to do with payment. */}
                            <div className="text-xs font-bold text-ink-subtle mb-2">{tx("סטטוס")}</div>
                            <div className="flex flex-wrap gap-2 mb-2">
                                <span className="min-h-11 flex items-center px-3 rounded-control text-sm font-semibold border bg-surface-muted border-line text-ink-muted">
                                    {(() => { const M = statusMeta(app.status); return <><M.Icon className="h-4 w-4 me-1.5" aria-hidden />{M.label}</>; })()}
                                </span>
                                {app.status === "scheduled" && (
                                    <button
                                        type="button"
                                        onClick={() => handleQuickStatusChange(app.id, "no_show")}
                                        className="min-h-11 px-3 rounded-control text-sm font-semibold border bg-white border-line text-ink hover:bg-surface-muted transition-colors"
                                    >
                                        <TriangleAlert className="h-4 w-4 me-1.5" aria-hidden />{statusMeta("no_show").label}
                                    </button>
                                )}
                            </div>
                            {app.status === "scheduled" && (
                                <button
                                    type="button"
                                    onClick={() => { setSelectedEventId(app.id); setViewSheetAppt(null); handlePaymentClick(app); }}
                                    className="w-full min-h-11 rounded-control bg-success-soft hover:bg-success/15 text-success text-sm font-bold transition-colors mb-4 flex items-center justify-center gap-1.5"
                                >
                                    <CreditCard className="h-4 w-4" aria-hidden />{tx("חיוב לתשלום")}
                                </button>
                            )}

                            <label
                                className={`w-full min-h-11 rounded-control border text-sm font-bold transition-colors mb-4 flex items-center justify-center gap-1.5 cursor-pointer ${uploadingViewPhoto ? "bg-surface-muted border-line text-ink-subtle cursor-not-allowed" : "bg-brand-soft border-brand/25 text-brand-text hover:bg-brand-soft-strong"}`}
                            >
                                {uploadingViewPhoto ? <><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />{tx("מעלה...")}</> : <><Camera className="h-4 w-4" aria-hidden />{tx("הוסף תמונת טיפול")}</>}
                                <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    disabled={uploadingViewPhoto}
                                    onChange={e => uploadViewSheetPhoto(app.client_id, app.id, e)}
                                />
                            </label>

                            {/* the health declaration — fill and sign now, or send the link (owner, 2026-10-11) */}
                            {app.client_id && (
                                <HealthDeclarations clientId={app.client_id} appointmentId={app.id}
                                    boxClassName="mb-4 rounded-control border border-line bg-surface-muted p-3" />
                            )}

                            <div className="space-y-2">
                                <button
                                    type="button"
                                    onClick={() => { setViewSheetAppt(null); openEditModalFor(app); }}
                                    className="w-full min-h-11 rounded-control bg-brand hover:bg-brand-hover text-on-brand text-sm font-bold transition-colors flex items-center justify-center gap-1.5"
                                >
                                    <Pencil className="h-4 w-4" aria-hidden />{tx("עריכה מלאה")}
                                </button>
                                {cancellable(app) && (
                                    <button
                                        type="button"
                                        onClick={() => { setSelectedEventId(app.id); setViewSheetAppt(null); handleDeleteClick(); }}
                                        className="w-full min-h-11 rounded-control bg-danger-soft hover:bg-danger/15 text-danger text-sm font-bold transition-colors flex items-center justify-center gap-1.5"
                                    >
                                        <X className="h-4 w-4" aria-hidden />{tx("בטל תור")}
                                    </button>
                                )}
                            </div>
                        </BottomSheet>
                    );
                })()}

                {/* Appointment Modal — the owner's mockup (2026-12-18): a wide window on a computer, the whole screen on a
                    phone; the title and the buttons stay in place, only the form scrolls */}
                {isModalOpen && (
                    <div className={`fixed inset-0 z-[60] bg-ink/45 backdrop-blur-sm animate-in fade-in duration-200 ${isMobile ? "flex items-stretch" : "flex items-center justify-center p-4"}`}>
                        <div data-tour="appointment-form" role="dialog" aria-modal="true" aria-labelledby="appt-form-title"
                            className={cn("@container/booking flex w-full flex-col overflow-hidden bg-white",
                                isMobile ? "h-[100dvh] animate-in slide-in-from-bottom duration-300"
                                    : "max-h-[90dvh] max-w-[1040px] rounded-dialog shadow-[0_24px_64px_-12px_rgba(15,23,42,0.35)] ring-1 ring-ink-subtle/5 animate-in zoom-in-95 duration-300")}>
                            {/* the calendar icon, the title, the close button */}
                            <div className="flex shrink-0 items-center gap-3 border-b border-line bg-brand-soft px-4 py-3.5 @3xl/booking:px-7 @3xl/booking:py-4"
                                style={isMobile ? { paddingTop: "max(0.875rem, env(safe-area-inset-top))" } : undefined}>
                                <span className="grid size-11 shrink-0 place-items-center rounded-control border-2 border-brand-text/80 bg-white text-brand-text">
                                    <CalendarPlus className="size-5" strokeWidth={ICON_STROKE} aria-hidden />
                                </span>
                                <h3 id="appt-form-title" className="min-w-0 flex-1 text-center text-xl font-extrabold text-ink @3xl/booking:text-start @3xl/booking:text-2xl">
                                    {selectedEventId ? tx("עריכת תור") : tx("קביעת תור חדש")}
                                </h3>
                                <button type="button" onClick={() => setIsModalOpen(false)} aria-label={tx("סגור")}
                                    className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-ink-muted shadow-[0_1px_3px_rgba(15,23,42,0.14)] transition hover:text-ink hover:shadow-md">
                                    <X className="size-5" aria-hidden />
                                </button>
                            </div>

                            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 [scroll-padding-bottom:5rem] @3xl/booking:px-7 @3xl/booking:py-5">
                              <div className="flex flex-col gap-5">
                                {/* The date and the two hours — one row on a wide screen, the date over the hours on a phone, so
                                    none of them is cut (the phone's own date box cut the 12 off — the owner, 2026-10-11) */}
                                <section className="grid grid-cols-2 gap-3 @xl/booking:grid-cols-[1.7fr_1fr_1fr] @3xl/booking:rounded-card @3xl/booking:border @3xl/booking:border-line @3xl/booking:bg-surface-muted/70 @3xl/booking:p-4">
                                    <div className="col-span-2 min-w-0 @xl/booking:col-span-1">
                                        <FieldLabel icon={CalendarDays}>{tx("תאריך")}</FieldLabel>
                                        <PickerBox
                                            type="date"
                                            label={tx("תאריך התור")}
                                            clearable={false}
                                            value={startAt.split("T")[0] || ""}
                                            onChange={newDate => {
                                                const startTime = startAt.split("T")[1] || "10:00";
                                                const endTime = endAt.split("T")[1] || "11:00";
                                                setStartAt(`${newDate}T${startTime}`);
                                                setEndAt(`${newDate}T${endTime}`);
                                            }}
                                            display={<PickerValue>{(() => {
                                                const d = new Date(startAt);
                                                return startAt && !isNaN(d.getTime())
                                                    ? d.toLocaleDateString(intl(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })
                                                    : tx("בחירת תאריך");
                                            })()}</PickerValue>}
                                            className={FIELD}
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <FieldLabel icon={Clock}>{tx("שעת התחלה")}</FieldLabel>
                                        <PickerBox
                                            type="time"
                                            label={tx("שעת התחלה")}
                                            value={startAt.split("T")[1] || ""}
                                            onChange={t => setStartAt(`${startAt.split("T")[0]}T${t}`)}
                                            display={<PickerValue center>{(startAt.split("T")[1] || "").slice(0, 5) || "--:--"}</PickerValue>}
                                            className={FIELD}
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <FieldLabel icon={Clock}>{tx("שעת סיום")}</FieldLabel>
                                        <PickerBox
                                            type="time"
                                            label={tx("שעת סיום")}
                                            value={endAt.split("T")[1] || ""}
                                            onChange={t => setEndAt(`${startAt.split("T")[0]}T${t}`)}
                                            display={<PickerValue center>{(endAt.split("T")[1] || "").slice(0, 5) || "--:--"}</PickerValue>}
                                            className={FIELD}
                                        />
                                    </div>
                                </section>

                                {/* The client — its name beside the field on a wide screen (the mockup), over it on a phone */}
                                <section className="border-t border-line pt-5 @3xl/booking:grid @3xl/booking:grid-cols-[8.5rem_1fr] @3xl/booking:items-start @3xl/booking:gap-4">
                                    <FieldLabel icon={User} required htmlFor="appt-client" className="@3xl/booking:mb-0 @3xl/booking:h-11">{tx("לקוח")}</FieldLabel>
                                    <div className="min-w-0">
                                        {/* relative, so the client list under the search is as wide as this row, not the page (2026-11-09) */}
                                        <div className="relative flex flex-wrap items-center gap-2">
                                            {/* a basis, not a min-width — on a phone globals.css zeroes every flex item's min-width */}
                                            <div className="relative flex-[1_1_11rem]">
                                                <Search className="pointer-events-none absolute start-3.5 top-1/2 size-[1.1rem] -translate-y-1/2 text-ink-subtle" strokeWidth={ICON_STROKE} aria-hidden />
                                                <input
                                                    id="appt-client" data-tour={!clientId ? "appointment-client" : undefined}
                                                    type="text"
                                                    autoComplete="off"
                                                    placeholder={tx("חיפוש לקוח לפי שם או טלפון...")}
                                                    value={clientSearch}
                                                    onChange={e => { setClientSearch(e.target.value); setClientId(""); setIsWalkIn(false); setIsClientDropdownOpen(true); }}
                                                    onFocus={() => setIsClientDropdownOpen(true)}
                                                    onBlur={() => setTimeout(() => setIsClientDropdownOpen(false), 200)}
                                                    className={cn(FIELD, "pe-10 ps-10 font-medium")}
                                                />
                                                {clientSearch && clientId && (
                                                    <button type="button" onClick={() => { setClientSearch(""); setClientId(""); setIsWalkIn(false); }} aria-label={tx("ניקוי")}
                                                        className="absolute end-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-ink-subtle transition hover:bg-danger-soft hover:text-danger">
                                                        <X className="size-4" aria-hidden />
                                                    </button>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setShowNewClientForm(v => !v)}
                                                aria-pressed={showNewClientForm}
                                                className={cn("inline-flex h-11 shrink-0 items-center gap-1.5 rounded-control border px-4 text-sm font-bold transition",
                                                    showNewClientForm ? "border-brand-text bg-brand text-on-brand" : "border-brand/25 bg-brand-soft text-brand-text hover:bg-brand-soft-strong")}
                                            >
                                                <Plus className="size-4" strokeWidth={2.5} aria-hidden />
                                                {tx("לקוח חדש")}
                                            </button>
                                            <button
                                                type="button"
                                                aria-pressed={isWalkIn}
                                                onClick={async () => {
                                                    try {
                                                        const wi = await apiFetch<Client>("/api/clients/walk-in");
                                                        setClientId(wi.id);
                                                        setClientSearch(tx("לקוח מזדמן"));
                                                        setIsWalkIn(true);
                                                        setIsClientDropdownOpen(false);
                                                        setShowNewClientForm(false);
                                                    } catch (e: any) { showToast(tx("שגיאה בלקוח מזדמן"), "error"); }
                                                }}
                                                className={cn("inline-flex h-11 shrink-0 items-center gap-1.5 rounded-control border px-3.5 text-sm font-bold transition",
                                                    isWalkIn ? "border-warning bg-warning text-white" : "border-line bg-white text-ink-muted hover:border-warning/25 hover:text-warning")}
                                            >
                                                <Footprints className="size-4" strokeWidth={ICON_STROKE} aria-hidden />
                                                {isWalkIn ? tx("מזדמן ✓") : tx("לקוח מזדמן")}
                                            </button>
                                            {(() => {
                                                const selectedClient = clients.find(c => c.id === clientId);
                                                if (!selectedClient?.phone) return null;
                                                return (
                                                    <a
                                                        href={`https://wa.me/${whatsappNumber(selectedClient.phone)}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        title={tx("שלח וואטסאפ ללקוח")}
                                                        aria-label={tx("שלח וואטסאפ ללקוח")}
                                                        className="grid size-11 shrink-0 place-items-center rounded-control border border-success/25 bg-success-soft text-success transition hover:bg-success/15"
                                                    >
                                                        <MessageCircle className="size-5" strokeWidth={ICON_STROKE} aria-hidden />
                                                    </a>
                                                );
                                            })()}
                                            {isClientDropdownOpen && (
                                                <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-control border border-line bg-white shadow-overlay">
                                                    {filteredClients.filter(c => !c.is_walk_in).length > 0 ? (
                                                        filteredClients.filter(c => !c.is_walk_in).map(c => (
                                                            <div key={c.id} className="cursor-pointer border-b border-line px-4 py-2 text-start last:border-0 hover:bg-surface-muted"
                                                                onMouseDown={() => { setClientId(c.id); setClientSearch(c.full_name || c.phone || ""); setIsWalkIn(false); setIsClientDropdownOpen(false); }}>
                                                                <div className="text-sm font-semibold leading-tight text-ink">{c.full_name}</div>
                                                                {/* the number right under the name, on the name's side — only the number itself is LTR */}
                                                                {c.phone && <div className="mt-0.5 text-xs leading-tight text-ink-muted tabular-nums"><span dir="ltr">{c.phone}</span></div>}
                                                            </div>
                                                        ))
                                                    ) : (
                                                        <div className="px-4 py-3 text-center text-sm text-ink-muted">{tx("לא נמצאו לקוחות")}</div>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        {/* the client's next appointments — open one instead of setting it again */}
                                        {!selectedEventId && clientUpcoming.length > 0 && (
                                            <div className="mt-2 rounded-control border border-warning/25 bg-warning-soft px-3 py-2 text-sm text-warning">
                                                <div className="font-bold">{tx("ללקוח כבר יש תור קרוב:")}</div>
                                                {clientUpcoming.slice(0, 3).map(a => (
                                                    <button key={a.id} type="button" onClick={() => openUpcoming(a)}
                                                        className="block min-h-9 w-full text-start underline underline-offset-2 hover:text-warning">
                                                        {whenText(a.starts_at)} · {a.title}{a.artist_name ? ` · ${a.artist_name}` : ""}
                                                    </button>
                                                ))}
                                            </div>
                                        )}

                                        {/* New client mini-form — one form for every place a client is added (components/NewClientForm) */}
                                        {showNewClientForm && (
                                            <div className="mt-2 rounded-control border border-line bg-surface-muted p-3">
                                                <NewClientForm handle={newClientForm} onCancel={() => setShowNewClientForm(false)} onCreated={created => {
                                                    const c = created as unknown as Client;
                                                    setClients(prev => [c, ...prev]);
                                                    setClientId(c.id);
                                                    setClientSearch(c.full_name);
                                                    setIsWalkIn(false);
                                                    setShowNewClientForm(false);
                                                }} />
                                            </div>
                                        )}

                                        {clientId && !isWalkIn && (() => {
                                            const sc = clients.find(c => c.id === clientId);
                                            if (sc && ((sc.cancellation_count || 0) > 0 || (sc.no_show_count || 0) > 0)) {
                                                return (
                                                    <div className="mt-2 flex items-start gap-2 rounded-control border border-warning/25 bg-warning-soft p-2.5 text-sm font-medium text-warning">
                                                        <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden />
                                                        <span>
                                                            {tx("לקוח מועד לפורענות:")}
                                                            {(sc.cancellation_count || 0) > 0 && tx(" ביטל {0} תורים", { 0: sc.cancellation_count })}
                                                            {(sc.cancellation_count || 0) > 0 && (sc.no_show_count || 0) > 0 && tx(" ו-")}
                                                            {(sc.no_show_count || 0) > 0 && tx("לא הגיע ל-{0} תורים", { 0: sc.no_show_count })}.
                                                        </span>
                                                    </div>
                                                );
                                            }
                                            return null;
                                        })()}
                                    </div>
                                </section>

                                {/* The services — the business's categories, the services under them, several in one
                                    appointment (components/calendar/ServicePicker); a title of its own for anything else */}
                                <section data-tour={clientId && !title && pickedServiceIds.length === 0 ? "appointment-service" : undefined} className="border-t border-line pt-5">
                                    <ServicePicker services={services} picked={pickedServiceIds} onChange={choosePickedServices}
                                        startAt={startAt} endAt={endAt} onFitEnd={setEndAt}
                                        businessType={terms.business_type} showIcons={terms.show_service_icons !== false} />
                                    {services.length === 0 || freeTitle || (pickedServiceIds.length === 0 && !!title) ? (
                                        <div className="mt-3">
                                            {/* a name for this one appointment — it never adds a service to the list (the owner asked, 2026-12-18) */}
                                            {services.length > 0 && <label htmlFor="appt-title" className="mb-1.5 block text-xs font-bold text-ink-muted">{tx("שם לתור הזה בלבד — לא נוסף לרשימת השירותים")}</label>}
                                            <input
                                                id="appt-title"
                                                value={title}
                                                onChange={e => { setTitle(e.target.value); setPickedServiceIds([]); }}
                                                placeholder={services.length > 0 ? tx("טיפול שלא ברשימה — כתבו אותו כאן") : tx("כותרת הטיפול")}
                                                aria-label={tx("כותרת הטיפול")}
                                                className={cn(FIELD, "font-medium")}
                                            />
                                            {pickedServiceIds.length > 0 && <p className="mt-1 text-xs text-ink-muted">{tx("כתיבה כאן מחליפה את השירותים שנבחרו")}</p>}
                                        </div>
                                    ) : (
                                        <button type="button" onClick={() => setFreeTitle(true)}
                                            className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-control px-2 text-sm font-semibold text-ink-muted transition hover:bg-surface-muted hover:text-ink">
                                            <Pencil className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden />
                                            {tx("טיפול שלא ברשימה? שם לתור הזה בלבד")}
                                        </button>
                                    )}
                                </section>

                                {/* Staff member and deposit, side by side */}
                                <section className="grid gap-4 border-t border-line pt-5 @md/booking:grid-cols-2 @3xl/booking:grid-cols-[1.25fr_1fr] @3xl/booking:gap-6">
                                    {/* Staff member — hidden for a worker (their own calendar, pre-filled by backend), unless the
                                        owner opened them the whole team's calendar */}
                                    {(myRole !== "artist" && myRole !== "staff" || may("all_calendars")) && (() => {
                                        const who = artists.find(x => x.id === artistId);
                                        const name = who ? (who.display_name || who.email) : "";
                                        // a service the services page gives to other workers only — said, never blocked
                                        const notTheirs = artistId ? pickedServiceIds
                                            .map(id => services.find(s => s.id === id))
                                            .filter((s): s is (typeof services)[number] => !!s && (s.staff_ids?.length ?? 0) > 0 && !s.staff_ids!.includes(artistId)) : [];
                                        return (
                                            <div className="min-w-0">
                                                <FieldLabel icon={Users} htmlFor="appt-staff">{tx("איש צוות")}</FieldLabel>
                                                <div className="relative">
                                                    <span aria-hidden className="pointer-events-none absolute start-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-sm font-bold text-white"
                                                        style={{ background: who?.calendar_color || "#94a3b8" }}>
                                                        {who ? (name.trim()[0] || "?").toUpperCase() : <User className="size-4" strokeWidth={ICON_STROKE} />}
                                                    </span>
                                                    <select id="appt-staff" value={artistId} onChange={e => setArtistId(e.target.value)} className={cn(FIELD, "appearance-none pe-10 ps-12")}>
                                                        <option value="">{tx("בחירה...")}</option>
                                                        {artists.map(a => <option key={a.id} value={a.id}>{a.display_name || a.email}</option>)}
                                                    </select>
                                                    <ChevronDown className="pointer-events-none absolute end-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted" strokeWidth={ICON_STROKE} aria-hidden />
                                                </div>
                                                {notTheirs.length > 0 && (
                                                    <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-warning">
                                                        <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden />
                                                        {tx("בדף השירותים {0} לא מסומן/ת כמבצע/ת: {1}", { 0: name, 1: notTheirs.map(s => s.name).join(", ") })}
                                                    </p>
                                                )}
                                            </div>
                                        );
                                    })()}

                                    {/* Deposit — the switch says whether one is asked; off keeps the amount to bring back */}
                                    {(() => {
                                        const depositOn = (depositAmount !== "" && Number(depositAmount) > 0) || depositWanted;
                                        return (
                                            <div className="min-w-0">
                                                <div className="mb-1.5 flex items-center justify-between gap-2">
                                                    <FieldLabel icon={CreditCard} htmlFor="appt-deposit" className="mb-0">{tx("מקדמה (₪)")}</FieldLabel>
                                                    <span className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
                                                        <span aria-hidden className="hidden @3xl/booking:inline">{tx("גביית מקדמה")}</span>
                                                        <Switch checked={depositOn} label={tx("גביית מקדמה")} onColor="bg-brand" onChange={on => {
                                                            if (!on) {
                                                                depositStash.current = depositAmount;
                                                                setDepositAmount("");
                                                                setDepositWanted(false);
                                                            } else if (depositStash.current !== "" && Number(depositStash.current) > 0) {
                                                                setDepositAmount(depositStash.current);
                                                            } else {
                                                                setDepositWanted(true);
                                                                setTimeout(() => depositInput.current?.focus(), 0);
                                                            }
                                                        }} />
                                                    </span>
                                                </div>
                                                <div className="relative">
                                                    <input
                                                        id="appt-deposit"
                                                        ref={depositInput}
                                                        type="number"
                                                        inputMode="numeric"
                                                        min="0"
                                                        value={depositAmount}
                                                        onChange={e => { setDepositAmount(e.target.value === "" ? "" : Number(e.target.value)); setDepositWanted(false); }}
                                                        placeholder={tx("ללא מקדמה")}
                                                        className={cn(FIELD, "pe-9 tabular-nums")}
                                                    />
                                                    <span aria-hidden className="pointer-events-none absolute end-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-ink-subtle">₪</span>
                                                </div>
                                            </div>
                                        );
                                    })()}
                                </section>

                                {/* the health declaration — of the appointment as saved (its client) */}
                                {(() => {
                                    const saved = selectedEventId ? appointments.find(a => a.id === selectedEventId) : null;
                                    return saved?.client_id ? (
                                        <HealthDeclarations clientId={saved.client_id} appointmentId={saved.id}
                                            boxClassName="rounded-control border border-line bg-surface-muted p-3" />
                                    ) : null;
                                })()}

                                {/* Internal notes — never shown to the client */}
                                <section className="border-t border-line pt-5 @3xl/booking:grid @3xl/booking:grid-cols-[8.5rem_1fr] @3xl/booking:items-start @3xl/booking:gap-4">
                                    <FieldLabel icon={FileText} htmlFor="appt-notes" className="@3xl/booking:mb-0 @3xl/booking:pt-3">{tx("הערות פנימיות")}</FieldLabel>
                                    <textarea id="appt-notes" value={notes} onChange={e => setNotes(e.target.value)} rows={2}
                                        placeholder={tx("הוסף הערה לשימוש פנימי (לא מוצג ללקוח)...")}
                                        className={cn(FIELD, "h-auto min-h-[4.5rem] resize-y py-2.5 font-medium leading-relaxed")} />
                                </section>
                              </div>
                            </div>

                            {/* The buttons — always in sight; an existing appointment's own actions beside them */}
                            <div className="flex shrink-0 flex-col gap-2 border-t border-line bg-white px-4 pt-3 @3xl/booking:flex-row @3xl/booking:items-center @3xl/booking:justify-between @3xl/booking:px-7 @3xl/booking:py-4"
                                style={{ paddingBottom: isMobile ? "max(0.75rem, env(safe-area-inset-bottom))" : undefined }}>
                                <div className="flex flex-wrap items-center gap-1 empty:hidden">
                                    {selectedEventId && cancellable({ status, paid_cents: appointments.find(a => a.id === selectedEventId)?.paid_cents }) && (
                                        <button onClick={handleDeleteClick} className="px-4 py-2 text-sm font-bold text-danger hover:bg-danger-soft rounded-control transition-colors flex items-center gap-1">
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                                            {tx("מחק תור")}
                                        </button>
                                    )}
                                    {/* charging is money: the management's, and a worker's the owner allowed payments */}
                                    {selectedEventId && new Date(startAt) < new Date() && status === "scheduled" && may("payments") && (
                                        <button
                                            onClick={handlePaymentClick}
                                            className="px-4 py-2 text-sm font-bold text-success hover:bg-success-soft rounded-control transition-colors flex items-center gap-1"
                                        >
                                            <CreditCard className="h-4 w-4" aria-hidden />
                                            {tx("לחייב לתשלום")}
                                        </button>
                                    )}
                                    {/* receipts are the owner's and the managers' — a worker's server refuses them (2026-10-13) */}
                                    {selectedEventId && myRole !== "artist" && myRole !== "staff" && (() => {
                                        const appt = appointments.find(a => a.id === selectedEventId);
                                        const paidCents = appt?.paid_cents || 0;
                                        if (paidCents <= 0) return null;
                                        const printInv = (invData: any) => {
                                            const isCredit = invData.doc_type === "credit";
                                            const hasVat = invData.shows_vat ?? (invData.business_type !== "osek_patur" && (invData.vat_amount_ils || 0) > 0); const vatNote = invData.vat_note ?? (hasVat ? null : 'עוסק פטור, אינו חייב במע"מ');
                                            const acc = isCredit ? "#c0392b" : "#1a1a2e";
                                            const fmtN = (n: number) => `₪${Math.abs(n || 0).toFixed(2)}`;
                                            const fmtD = (s: string) => new Date(s).toLocaleString("he-IL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
                                            const methodLabels: Record<string, string> = { cash: "מזומן", bit: "Bit", paybox: "PayBox", credit_card: "כרטיס אשראי", bank_transfer: "העברה בנקאית", check: "צ'ק", other: "אחר" };
                                            const itemsHtml = (invData.items || []).map((it: any) => `<tr><td style="padding:8px 10px;text-align:right;border-bottom:1px solid #f0f0f0">${it.description}</td><td style="padding:8px 10px;text-align:center;border-bottom:1px solid #f0f0f0">${it.quantity}</td><td style="padding:8px 10px;text-align:center;border-bottom:1px solid #f0f0f0">${fmtN((it.unit_price_cents || 0) / 100)}</td><td style="padding:8px 10px;text-align:left;border-bottom:1px solid #f0f0f0;font-weight:700">${fmtN((it.total_price_cents || 0) / 100)}</td></tr>`).join("");
                                            const w = window.open("", "_blank");
                                            if (!w) return;
                                            w.document.write(`<!DOCTYPE html><html dir="rtl" lang="he"><head><meta charset="UTF-8"><title>${invData.doc_type_label || "קבלה"} #${invData.doc_number}</title><style>@import url('https://fonts.googleapis.com/css2?family=Heebo:wght@400;700;900&display=swap');*{box-sizing:border-box;margin:0;padding:0}body{font-family:'Heebo',Arial,sans-serif;direction:rtl;background:#fff;color:#1a1a2e}.page{max-width:680px;margin:0 auto}.header{background:${acc};color:#fff;padding:24px 28px 20px}.biz-bar{background:#f8f9fa;padding:14px 28px;border-bottom:1px solid #e5e7eb;font-size:12px;color:#444}.section{padding:20px 28px;border-bottom:1px solid #f0f0f0}.section-label{font-size:11px;font-weight:700;color:#94a3b8;text-transform:uppercase;margin-bottom:8px}table{width:100%;border-collapse:collapse}thead tr{background:${acc};color:#fff}thead th{padding:10px;font-size:12px;font-weight:700}.totals{padding:20px 28px}.total-row{display:flex;justify-content:space-between;font-size:13px;color:#64748b;margin-bottom:6px}.total-final{display:flex;justify-content:space-between;font-size:18px;font-weight:900;color:${acc};padding-top:10px;border-top:2px solid ${acc};margin-top:6px}.footer{background:#f0f0f0;text-align:center;padding:12px;font-size:11px;color:#888;margin-top:20px}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body><div class="page"><div class="header"><div style="font-size:18px;font-weight:700;float:left">#${invData.doc_number}</div><div style="font-size:22px;font-weight:900">${invData.business_name || "העסק שלי"}</div><div style="font-size:12px;opacity:.75">${invData.doc_type_label || "קבלה"}</div></div><div class="biz-bar">${invData.business_number ? `ח.פ/ע.מ: ${invData.business_number}` : ""}${invData.business_address ? ` &nbsp;|&nbsp; ${invData.business_address}${invData.business_city ? ", " + invData.business_city : ""}` : ""}${invData.business_phone ? ` &nbsp;|&nbsp; טל: ${invData.business_phone}` : ""}<span style="float:left">תאריך: ${fmtD(invData.issued_at || new Date().toISOString())}</span></div>${invData.client_name ? `<div class="section"><div class="section-label">לכבוד</div><div style="font-size:16px;font-weight:700">${invData.client_name}</div>${invData.client_phone ? `<div style="font-size:13px;color:#64748b">${invData.client_phone}</div>` : ""}</div>` : ""}<div class="section" style="padding-bottom:0"><div class="section-label">פירוט</div><table><thead><tr><th style="text-align:right;padding:10px">תיאור</th><th style="text-align:center;padding:10px">כמות</th><th style="text-align:center;padding:10px">מחיר</th><th style="text-align:left;padding:10px">סה"כ</th></tr></thead><tbody>${itemsHtml}</tbody></table></div><div class="totals">${hasVat ? `<div class="total-row"><span>לפני מע"מ</span><span>${fmtN(invData.subtotal_ils || 0)}</span></div><div class="total-row"><span>מע"מ ${invData.vat_rate ?? 18}%</span><span>${fmtN(invData.vat_amount_ils || 0)}</span></div>` : ""}<div class="total-final"><span>סה"כ לתשלום</span><span>${fmtN(Math.abs(invData.total_ils || 0))}</span></div>${vatNote ? `<div style="font-size:11px;color:#94a3b8;margin-top:6px">* ${vatNote}</div>` : ""}${invData.payment_method ? `<div style="font-size:12px;color:#64748b;margin-top:12px">אמצעי תשלום: ${methodLabels[invData.payment_method] || invData.payment_method}</div>` : ""}</div><div class="footer">הופק באמצעות מערכת BizControl | מסמך ממוחשב חתום דיגיטלית</div></div><script>window.onload=()=>{window.print()}</script></body></html>`);
                                            w.document.close();
                                        };

                                        return apptInvoiceId ? (
                                            <button type="button"
                                                onClick={async () => {
                                                    try {
                                                        const invData = apptInvoiceData || await apiFetch<any>(`/api/invoices/${apptInvoiceId}`);
                                                        if (!apptInvoiceData) setApptInvoiceData(invData);
                                                        printInv(invData);
                                                    } catch { showToast(tx("שגיאה בטעינת קבלה"), "error"); }
                                                }}
                                                className="px-4 py-2 text-sm font-bold text-brand-text hover:bg-brand-soft rounded-control transition-colors flex items-center gap-1">
                                                <Printer className="h-4 w-4" aria-hidden /> {tx("הדפסה / הורד קבלה")}
                                            </button>
                                        ) : (
                                            <button type="button" disabled={creatingApptInvoice}
                                                onClick={async () => {
                                                    const appt = appointments.find(a => a.id === selectedEventId);
                                                    if (!appt) return;
                                                    setCreatingApptInvoice(true);
                                                    try {
                                                        const inv = await apiFetch<any>("/api/invoices", {
                                                            method: "POST",
                                                            body: JSON.stringify({
                                                                doc_type: "invoice_tax_receipt",   // the business's own: a VAT-exempt one gets a receipt
                                                                client_id: appt.client_id || undefined,
                                                                client_name: appt.client_name || undefined,
                                                                source: "appointment",
                                                                source_id: appt.id,
                                                                items: [{ description: appt.title, quantity: 1, unit_price_cents: paidCents }],
                                                            }),
                                                        });
                                                        setApptInvoiceId(inv.id);
                                                        setApptInvoiceData(inv);
                                                        printInv(inv);
                                                    } catch (e: any) {
                                                        showToast(e?.message || tx("שגיאה בהפקת קבלה"), "error");
                                                    } finally { setCreatingApptInvoice(false); }
                                                }}
                                                className="px-4 py-2 text-sm font-bold text-brand-text hover:bg-brand-soft rounded-control transition-colors flex items-center gap-1 disabled:opacity-50">
                                                <Receipt className="h-4 w-4" aria-hidden />
                                                {creatingApptInvoice ? tx("מפיק...") : tx("הפק קבלה")}
                                            </button>
                                        );
                                    })()}
                                </div>
                                {/* a phone: save on the right and wide (the mockup); a computer: ביטול, then save at the end */}
                                <div className="flex gap-3">
                                    <button type="button" onClick={() => setIsModalOpen(false)}
                                        className="order-2 h-12 flex-1 whitespace-nowrap rounded-control border border-line bg-white px-4 text-[15px] font-bold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:bg-surface-muted @3xl/booking:order-1 @3xl/booking:min-w-[8.5rem] @3xl/booking:flex-none @3xl/booking:px-6">
                                        {tx("ביטול")}
                                    </button>
                                    <button type="button" data-tour={clientId && (title || pickedServiceIds.length > 0) && !selectedEventId ? "appointment-save" : undefined} onClick={saveOnce} disabled={savingAppt} aria-busy={savingAppt}
                                        className="order-1 inline-flex h-12 flex-[2] items-center justify-center gap-2 whitespace-nowrap rounded-control bg-brand px-4 text-[15px] font-bold text-on-brand shadow-raised transition hover:bg-brand-hover disabled:opacity-60 @3xl/booking:order-2 @3xl/booking:px-7 @3xl/booking:min-w-[15rem] @3xl/booking:flex-none">
                                        <CalendarCheck className="size-5" strokeWidth={ICON_STROKE} aria-hidden />
                                        {savingAppt ? tx("שומר…") : selectedEventId ? tx("שמור שינויים") : tx("שמור וקבע תור")}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Delete Confirmation Modal */}
                {isDeleteModalOpen && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
                        <div className="bg-white rounded-dialog w-full max-w-sm shadow-overlay overflow-hidden animate-in zoom-in-95 duration-200">
                            <div className="p-6">
                                <h3 className="text-xl font-bold text-ink mb-2">{tx("מחיקת תור")}</h3>
                                <p className="text-sm text-ink-muted mb-5">{tx("מדוע התור נמחק מיומן המערכת?")}</p>

                                <div className="space-y-3">
                                    <label className={`flex items-start gap-3 p-3 rounded-control border cursor-pointer transition-colors ${deleteReason === "" ? "border-ink-subtle bg-surface-muted" : "border-line hover:bg-surface-muted"}`}>
                                        <input type="radio" name="deleteReason" checked={deleteReason === ""} onChange={() => setDeleteReason("")} className="mt-1" />
                                        <div>
                                            <div className="font-semibold text-ink text-sm">{tx("ביטול רגיל / טעות ברישום")}</div>
                                            <div className="text-xs text-ink-muted">{tx("התור פשוט יימחק מבלי להשפיע על הלקוח.")}</div>
                                        </div>
                                    </label>

                                    <label className={`flex items-start gap-3 p-3 rounded-control border cursor-pointer transition-colors ${deleteReason === "client_cancelled" ? "border-warning bg-warning-soft" : "border-line hover:bg-surface-muted"}`}>
                                        <input type="radio" name="deleteReason" checked={deleteReason === "client_cancelled"} onChange={() => setDeleteReason("client_cancelled")} className="mt-1" />
                                        <div>
                                            <div className="font-semibold text-warning text-sm">{tx("הלקוח הודיע על ביטול")}</div>
                                            <div className="text-xs text-warning/80">{tx("ייספר ללקוח כביטול תור.")}</div>
                                        </div>
                                    </label>

                                    <label className={`flex items-start gap-3 p-3 rounded-control border cursor-pointer transition-colors ${deleteReason === "no_show" ? "border-danger bg-danger-soft" : "border-line hover:bg-surface-muted"}`}>
                                        <input type="radio" name="deleteReason" checked={deleteReason === "no_show"} onChange={() => setDeleteReason("no_show")} className="mt-1" />
                                        <div>
                                            <div className="font-semibold text-danger text-sm">{tx("הלקוח לא הגיע (No-Show)")}</div>
                                            <div className="text-xs text-danger/80">{tx("ייספר ללקוח כהברזה.")}</div>
                                        </div>
                                    </label>
                                </div>
                            </div>

                            <div className="bg-surface-muted p-4 flex justify-end gap-3 rounded-b-dialog border-t border-line">
                                <button onClick={() => setIsDeleteModalOpen(false)} className="px-4 py-2 text-sm font-bold text-ink-muted hover:bg-line rounded-control transition-colors">{tx("בטל החלטה")}</button>
                                <button onClick={confirmDelete} className="px-5 py-2 text-sm font-bold text-white bg-danger shadow-raised hover:bg-danger/90 hover:-translate-y-0.5 rounded-control transition-all">
                                    {tx("אישור מחיקה")}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* After a cancellation in time: give the deposit back? A yes opens its receipt with the credit note */}
                {refundOffer && (() => {
                    const days = (n: number) => n === 1 ? tx("יום אחד") : tx("{0} ימים", { 0: n });
                    return (
                        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
                            <div className="bg-white rounded-dialog w-full max-w-sm shadow-overlay overflow-hidden animate-in zoom-in-95 duration-200">
                                <div className="p-6">
                                    <div className="w-11 h-11 rounded-card bg-warning-soft text-warning flex items-center justify-center mb-3">
                                        <Undo2 size={22} />
                                    </div>
                                    <h3 className="text-xl font-bold text-ink mb-2">{tx("להחזיר את המקדמה?")}</h3>
                                    <p className="text-sm text-ink-muted leading-relaxed">
                                        {tx("על התור של {0} התקבלה מקדמה של ₪{1}. הוא בוטל {2} לפני מועדו — בתוך זמן הביטול שלך ({3} לפני), ולפי מדיניות הביטולים מגיע החזר מלא.", {
                                            0: refundOffer.client_name || tx("הלקוח"), 1: refundOffer.amount.toLocaleString(),
                                            2: days(refundOffer.days_before), 3: days(refundOffer.free_days),
                                        })}
                                    </p>
                                    <p className="text-xs text-ink-subtle mt-2">{tx("בלחיצה על זיכוי תעבור לקבלה של המקדמה — שם בוחרים איך הכסף מוחזר ומפיקים את הזיכוי.")}</p>
                                </div>
                                <div className="bg-surface-muted p-4 flex justify-end gap-3 rounded-b-dialog border-t border-line">
                                    <button onClick={() => setRefundOffer(null)} className="px-4 py-2 text-sm font-bold text-ink-muted hover:bg-line rounded-control transition-colors">{tx("לא עכשיו")}</button>
                                    <button onClick={() => router.push(`/invoices?credit=${refundOffer.invoice_id}`)}
                                        className="px-5 py-2 text-sm font-bold text-white bg-danger shadow-raised hover:bg-danger/90 rounded-control transition-all">
                                        {tx("כן, לזיכוי המקדמה")}
                                    </button>
                                </div>
                            </div>
                        </div>
                    );
                })()}

                {/* Type Chooser — appointment vs task */}
                {showTypeChooser && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4 animate-in fade-in duration-150"
                        onClick={() => setShowTypeChooser(false)}>
                        <div className={`bg-surface rounded-dialog shadow-overlay p-5 sm:p-6 w-full max-h-[90dvh] overflow-y-auto ${canSetTasks || (classesOn && canSetUpClasses) ? "max-w-md sm:max-w-2xl" : "max-w-xs"} animate-in zoom-in-95 duration-200`}
                            onClick={e => e.stopPropagation()}>
                            <h3 className="text-lg font-bold text-ink mb-1 text-center">{tx("מה תרצה להוסיף?")}</h3>
                            <p className="text-xs text-ink-subtle text-center mb-5">{tx("בחר סוג האירוע ביומן")}</p>
                            <div className={`grid grid-cols-1 gap-2.5 sm:gap-3 ${canSetTasks ? (classesOn && canSetUpClasses ? "sm:grid-cols-4" : "sm:grid-cols-3") : (classesOn && canSetUpClasses ? "sm:grid-cols-2" : "sm:grid-cols-1")}`}>
                                <button
                                    data-tour="type-appointment"
                                    onClick={() => { setShowTypeChooser(false); openAppointmentModal(pendingSelectInfo); }}
                                    className="flex min-w-0 items-center gap-3 px-3 py-3.5 sm:flex-col sm:items-center sm:justify-start sm:px-3 sm:py-5 rounded-card border text-start sm:text-center focus-visible:outline-2 focus-visible:outline-brand-text border-brand/25 bg-brand-soft hover:bg-brand-soft-strong transition-colors"
                                >
                                    <CalendarPlus className="w-7 h-7 shrink-0 text-brand-text" aria-hidden />
                                    <span className="min-w-0">
                                        <span className="block text-sm font-bold text-brand-text">{tx("קביעת תור")}</span>
                                        <span className="mt-1 block text-xs leading-relaxed text-ink-muted">{tx("טיפול ללקוח, כולל שירות ומחיר.")}</span>
                                    </span>
                                </button>
                                {canSetTasks && (<button
                                    data-tour="type-task"
                                    onClick={() => {
                                        setShowTypeChooser(false);
                                        // Preserve the specific slot the user selected on the time grid
                                        // (month-view day clicks have no time component — startStr is
                                        // just a date, so this naturally falls back to an all-day task).
                                        const dateStr = pendingSelectInfo?.startStr?.split("T")[0] || toLocalDateStr(new Date());
                                        const startMatch = pendingSelectInfo?.startStr?.match(/T(\d{2}:\d{2})/);
                                        const endMatch = pendingSelectInfo?.endStr?.match(/T(\d{2}:\d{2})/);
                                        openNewTaskModal(dateStr, startMatch?.[1] || "", endMatch?.[1] || "");
                                    }}
                                    className="flex min-w-0 items-center gap-3 px-3 py-3.5 sm:flex-col sm:items-center sm:justify-start sm:px-3 sm:py-5 rounded-card border text-start sm:text-center focus-visible:outline-2 focus-visible:outline-brand-text border-[#a5c9d9] bg-[#e7f3f9] hover:bg-[#d8ebf5] transition-colors"
                                >
                                    <Pin className="w-7 h-7 shrink-0 text-[#205a70]" aria-hidden />
                                    <span className="min-w-0">
                                        <span className="block text-sm font-bold text-[#205a70]">{tx("משימה / תזכורת")}</span>
                                        <span className="mt-1 block text-xs leading-relaxed text-ink-muted">{tx("משימה לצוות, תזכורת ומעקב ביצוע.")}</span>
                                    </span>
                                </button>)}
                                {canSetTasks && (<button
                                    onClick={() => {
                                        setShowTypeChooser(false);
                                        const dateStr = pendingSelectInfo?.startStr?.split("T")[0] || toLocalDateStr(new Date());
                                        const startMatch = pendingSelectInfo?.startStr?.match(/T(\d{2}:\d{2})/);
                                        const endMatch = pendingSelectInfo?.endStr?.match(/T(\d{2}:\d{2})/);
                                        openNewTaskModal(dateStr, startMatch?.[1] || "", endMatch?.[1] || "", "break");
                                    }}
                                    className="flex min-w-0 items-center gap-3 px-3 py-3.5 sm:flex-col sm:items-center sm:justify-start sm:px-3 sm:py-5 rounded-card border text-start sm:text-center focus-visible:outline-2 focus-visible:outline-brand-text border-line bg-surface-muted hover:bg-line/70 transition-colors"
                                >
                                    <Coffee className="w-7 h-7 shrink-0 text-ink-muted" aria-hidden />
                                    <span className="min-w-0">
                                        <span className="block text-sm font-bold text-ink">{tx("הפסקה / פגישה")}</span>
                                        <span className="mt-1 block text-xs leading-relaxed text-ink-muted">{tx("חסימת זמן ביומן, ללא קביעת תורים.")}</span>
                                    </span>
                                </button>)}
                                {classesOn && canSetUpClasses && (
                                    <button
                                        onClick={() => { setShowTypeChooser(false); openNewClass(pendingSelectInfo); }}
                                        className="flex min-w-0 items-center gap-3 px-3 py-3.5 sm:flex-col sm:items-center sm:justify-start sm:px-3 sm:py-5 rounded-card border text-start sm:text-center focus-visible:outline-2 focus-visible:outline-brand-text border-brand/25 bg-brand-soft hover:bg-brand-soft-strong transition-colors"
                                    >
                                        <UsersRound className="w-7 h-7 shrink-0 text-brand-text" aria-hidden />
                                        <span className="min-w-0">
                                        <span className="block text-sm font-bold text-brand-text">{tx("שיעור")}</span>
                                        <span className="mt-1 block text-xs leading-relaxed text-ink-muted">{tx("מפגש קבוצתי עם משתתפים.")}</span>
                                    </span>
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {openClassId && (
                    <SessionSheet id={openClassId} rooms={classRooms} staff={artists} terms={terms}
                        role={myRole} userId={getCurrentUserId()}
                        onClose={() => setOpenClassId(null)} onChanged={loadClassSessions} />
                )}
                {classPreset && classPolicies && (
                    <TemplateSheet tpl={null} preset={classPreset} rooms={classRooms} staff={artists} services={services}
                        policies={classPolicies} terms={terms} modules={classModules}
                        onClose={() => setClassPreset(null)} onSaved={() => { setClassPreset(null); loadClassSessions(); }} />
                )}

                {/* Task Modal */}
                {isTaskModalOpen && (
                    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-ink/50 backdrop-blur-sm sm:p-4 animate-in fade-in duration-200">
                        <div className="bg-white rounded-t-dialog sm:rounded-dialog w-full sm:max-w-md shadow-overlay overflow-hidden max-h-[85dvh] flex flex-col animate-in slide-in-from-bottom sm:zoom-in-95 duration-300">
                            <div className="bg-brand-soft border-b border-brand/25 p-5 flex items-center justify-between flex-shrink-0">
                                <h3 className="text-xl font-bold text-brand-text">{taskKind === "break" ? (selectedTaskId && canSetTasks ? tx("עריכת הפסקה / פגישה") : tx("הפסקה / פגישה"))
                                    : !canSetTasks ? tx("משימה") : selectedTaskId ? tx("עריכת משימה") : tx("משימה / תזכורת חדשה")}</h3>
                                <button onClick={() => setIsTaskModalOpen(false)} className="text-ink-subtle hover:text-ink-muted p-2 bg-white rounded-full shadow-raised">✕</button>
                            </div>

                            <div className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
                                {/* this occurrence: whose, done or late — and marking it */}
                                {selectedTaskId && taskOccurrence && taskKind === "task" && (
                                    <div className={`rounded-card border p-3 ${taskOccurrence.done ? "bg-success-soft border-success/25" : taskOccurrence.overdue ? "bg-danger-soft border-danger/25" : "bg-surface-muted border-line"}`}>
                                        <div className={`flex items-center gap-2 text-sm font-bold ${taskOccurrence.done ? "text-success" : taskOccurrence.overdue ? "text-danger" : "text-ink"}`}>
                                            {taskOccurrence.done ? <CircleCheck className="w-4 h-4 shrink-0" aria-hidden />
                                                : taskOccurrence.overdue ? <TriangleAlert className="w-4 h-4 shrink-0" aria-hidden />
                                                : <Clock className="w-4 h-4 shrink-0" aria-hidden />}
                                            {taskOccurrence.done ? tx("בוצע") : taskOccurrence.overdue ? tx("עבר הזמן — עוד לא בוצע") : tx("עוד לא בוצע")}
                                            <span className="ms-auto text-xs font-semibold text-ink-muted">
                                                {taskOccurrence.assigneeName ? tx("ל{0}", { 0: taskOccurrence.assigneeName }) : tx("לכל הצוות")} · {new Date(taskOccurrence.date).toLocaleDateString(intl(), { day: "numeric", month: "numeric" })}
                                            </span>
                                        </div>
                                        <button type="button" onClick={toggleTaskDone}
                                            className={`mt-2 w-full min-h-11 rounded-control text-sm font-black transition ${taskOccurrence.done ? "bg-white border border-line text-ink-muted hover:bg-line/70" : "bg-success hover:bg-success/90 text-white"}`}>
                                            {taskOccurrence.done ? tx("ביטול הסימון") : tx("בוצע")}
                                        </button>
                                    </div>
                                )}

                                {!canSetTasks ? (
                                    <div className="space-y-2 text-sm text-ink">
                                        <div className="text-lg font-bold text-ink">{taskTitle}</div>
                                        {(taskStartTime || taskEndTime) && (
                                            <div className="flex items-center gap-2"><Clock className="w-4 h-4 text-ink-subtle" aria-hidden />{taskStartTime}{taskEndTime ? `–${taskEndTime}` : ""}</div>
                                        )}
                                        {taskNotes && <p className="whitespace-pre-line bg-surface-muted rounded-control p-3">{taskNotes}</p>}
                                    </div>
                                ) : (<>
                                {/* Title */}
                                <div>
                                    <label className="block text-sm font-semibold text-ink mb-1">{tx("כותרת *")}</label>
                                    <input value={taskTitle} onChange={e => setTaskTitle(e.target.value)}
                                        placeholder={taskKind === "break" ? tx("לדוגמה: הפסקת צהריים, פגישה עם ספק...") : tx("לדוגמה: ארנונה, מרפאה, חופשה...")}
                                        className="w-full bg-surface-muted border border-line rounded-control px-4 py-2.5 outline-none focus:ring-2 focus:ring-brand-text text-sm" />
                                </div>

                                {/* For whom — a worker hears at once, and is reminded until it's marked done */}
                                <div data-tour="task-assignee">
                                    <label className="block text-sm font-semibold text-ink mb-1">{taskKind === "break" ? tx("למי") : tx("למי המשימה")}</label>
                                    <select value={taskAssigneeId} onChange={e => setTaskAssigneeId(e.target.value)}
                                        className="w-full bg-surface-muted border border-line rounded-control px-3 py-2.5 outline-none focus:ring-2 focus:ring-brand-text text-sm">
                                        <option value="">{tx("כל הצוות")}</option>
                                        {artists.map(a => <option key={a.id} value={a.id}>{a.display_name || a.email}</option>)}
                                    </select>
                                    {taskAssigneeId && (
                                        <p className="text-xs text-ink-muted mt-1">{taskKind === "break"
                                            ? tx("היומן שלו נעול בשעות האלה — לא ייקבעו לו תורים")
                                            : tx("העובד מקבל הודעה כשהמשימה נמסרת לו, ותזכורת כל עוד היא לא סומנה כבוצעה")}</p>
                                    )}
                                </div>

                                {/* Recurrence */}
                                <div>
                                    <label className="block text-sm font-semibold text-ink mb-2">{tx("סוג חזרה")}</label>
                                    <div className="flex gap-2">
                                        {(["none","weekly","monthly","yearly"] as const).map(r => (
                                            <button key={r} type="button" onClick={() => setTaskRecurrence(r)}
                                                className={`flex-1 py-2 rounded-control text-xs font-bold border-2 transition-all ${taskRecurrence === r ? "bg-brand border-brand-text text-on-brand" : "bg-surface-muted border-line text-ink-muted hover:border-brand/25"}`}>
                                                {r === "none" ? tx("חד פעמי") : r === "weekly" ? tx("שבועי") : r === "monthly" ? tx("חודשי") : tx("שנתי")}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Date / Recurrence day */}
                                {taskRecurrence === "none" && (
                                    <div>
                                        <label className="block text-sm font-semibold text-ink mb-1">{tx("תאריך *")}</label>
                                        <PickerBox type="date" label={tx("תאריך המשימה")} value={taskDate} onChange={v => setTaskDate(v)} className="w-full bg-surface-muted border border-line rounded-control px-4 py-2.5 outline-none focus:ring-2 focus:ring-brand-text text-sm text-start" />
                                    </div>
                                )}
                                {taskRecurrence === "weekly" && (
                                    <div>
                                        <label className="block text-sm font-semibold text-ink mb-2">{tx("בימים * (אפשר לבחור כמה)")}</label>
                                        <div className="flex gap-1.5">
                                            {[tx("ראשון"),tx("שני"),tx("שלישי"),tx("רביעי"),tx("חמישי"),tx("שישי"),tx("שבת")].map((label, jsDay) => {
                                                const active = taskRecurrenceDaysOfWeek.includes(jsDay);
                                                return (
                                                    <button key={jsDay} type="button"
                                                        onClick={() => setTaskRecurrenceDaysOfWeek(prev =>
                                                            prev.includes(jsDay) ? prev.filter(d => d !== jsDay) : [...prev, jsDay]
                                                        )}
                                                        className={`flex-1 py-2 rounded-control text-[11px] font-bold border-2 transition-all ${active ? "bg-brand border-brand-text text-on-brand" : "bg-surface-muted border-line text-ink-muted hover:border-brand/25"}`}>
                                                        {label[0]}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                                {taskRecurrence === "monthly" && (
                                    <div>
                                        <label className="block text-sm font-semibold text-ink mb-1">{tx("ביום ה-__ לכל חודש *")}</label>
                                        <input type="number" min={1} max={31} value={taskRecurrenceDay}
                                            onChange={e => setTaskRecurrenceDay(e.target.value === "" ? "" : Number(e.target.value))}
                                            placeholder="1–31"
                                            className="w-full bg-surface-muted border border-line rounded-control px-4 py-2.5 outline-none focus:ring-2 focus:ring-brand-text text-sm" dir="ltr" />
                                    </div>
                                )}
                                {taskRecurrence === "yearly" && (
                                    <div className="flex gap-3">
                                        <div className="flex-1">
                                            <label className="block text-sm font-semibold text-ink mb-1">{tx("חודש *")}</label>
                                            <select value={taskRecurrenceMonth} onChange={e => setTaskRecurrenceMonth(Number(e.target.value))}
                                                className="w-full bg-surface-muted border border-line rounded-control px-3 py-2.5 outline-none focus:ring-2 focus:ring-brand-text text-sm">
                                                <option value="">{tx("בחר...")}</option>
                                                {[tx("ינואר"),tx("פברואר"),tx("מרץ"),tx("אפריל"),tx("מאי"),tx("יוני"),tx("יולי"),tx("אוגוסט"),tx("ספטמבר"),tx("אוקטובר"),tx("נובמבר"),tx("דצמבר")].map((m,i) => (
                                                    <option key={i} value={i+1}>{m}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="w-28">
                                            <label className="block text-sm font-semibold text-ink mb-1">{tx("יום *")}</label>
                                            <input type="number" min={1} max={31} value={taskRecurrenceDay}
                                                onChange={e => setTaskRecurrenceDay(e.target.value === "" ? "" : Number(e.target.value))}
                                                placeholder="1–31"
                                                className="w-full bg-surface-muted border border-line rounded-control px-3 py-2.5 outline-none focus:ring-2 focus:ring-brand-text text-sm" dir="ltr" />
                                        </div>
                                    </div>
                                )}

                                {/* Recurring end date */}
                                {taskRecurrence !== "none" && (
                                    <div>
                                        <label className="block text-sm font-semibold text-ink mb-1">{tx("תאריך סיום חזרה (אופציונלי)")}</label>
                                        <PickerBox type="date" label={tx("תאריך סיום החזרה")} value={taskRecurrenceEndDate} onChange={v => setTaskRecurrenceEndDate(v)} className="w-full bg-surface-muted border border-line rounded-control px-4 py-2.5 outline-none focus:ring-2 focus:ring-brand-text text-sm text-start" />
                                    </div>
                                )}

                                {/* Time — side by side, a gap between them */}
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="min-w-0">
                                        <label className="block text-sm font-semibold text-ink mb-1">{tx("שעת התחלה")}</label>
                                        <PickerBox type="time" label={tx("שעת התחלה")} value={taskStartTime} onChange={setTaskStartTime}
                                            className="bg-surface-muted border border-line rounded-control px-3 py-2.5 text-sm" />
                                    </div>
                                    <div className="min-w-0">
                                        <label className="block text-sm font-semibold text-ink mb-1">{tx("שעת סיום")}</label>
                                        <PickerBox type="time" label={tx("שעת סיום")} value={taskEndTime} onChange={setTaskEndTime}
                                            className="bg-surface-muted border border-line rounded-control px-3 py-2.5 text-sm" />
                                    </div>
                                </div>

                                {/* Locking the calendar — a break always; a task with hours unless switched off */}
                                {taskKind === "break" ? (
                                    <div className="flex items-start gap-2 rounded-control bg-surface-muted border border-line p-3 text-xs text-ink-muted">
                                        <Lock className="w-4 h-4 shrink-0 text-ink-muted" aria-hidden />
                                        <span>{tx("נועל את היומן ")}{taskAssigneeId ? tx("של {0}", { 0: artists.find(a => a.id === taskAssigneeId)?.display_name || tx("העובד") }) : tx("של כל הצוות")}{tx(" בשעות האלה — לא ייקבעו תורים, גם לא בקביעה עצמית של לקוחות.")}</span>
                                    </div>
                                ) : taskStartTime && taskEndTime ? (
                                    <div className="flex items-start gap-3 rounded-control bg-surface-muted border border-line p-3">
                                        <Switch size="sm" checked={taskLocks} onChange={setTaskLocks} onColor="bg-brand"
                                            title={taskLocks ? tx("לבטל את נעילת היומן") : tx("לנעול את היומן")} />
                                        <span className="text-xs text-ink-muted">
                                            <span className="block font-semibold text-ink">{tx("נועל את היומן בשעות האלה")}</span>
                                            {taskLocks
                                                ? tx("לא ייקבעו תורים {0} בשעות האלה, גם לא בקביעה עצמית של לקוחות.", { 0: taskAssigneeId ? tx("ל{0}", { 0: artists.find(a => a.id === taskAssigneeId)?.display_name || tx("עובד") }) : tx("לאף אחד בצוות") })
                                                : tx("אפשר לקבוע תורים בשעות האלה.")}
                                        </span>
                                    </div>
                                ) : null}

                                {/* Color */}
                                <div>
                                    <label className="block text-sm font-semibold text-ink mb-2">{tx("צבע")}</label>
                                    <div className="flex gap-2 flex-wrap">
                                        {["#8b5cf6","#3b82f6","#10b981","#f59e0b","#ef4444","#f97316","#ec4899","#6b7280"].map(c => (
                                            <button key={c} type="button" onClick={() => setTaskColor(c)}
                                                style={{ backgroundColor: c }}
                                                className={`w-8 h-8 rounded-full transition-transform ${taskColor === c ? "scale-125 ring-2 ring-offset-2 ring-line-strong" : "hover:scale-110"}`} />
                                        ))}
                                    </div>
                                </div>

                                {/* Notes */}
                                <div>
                                    <label className="block text-sm font-semibold text-ink mb-1">{tx("הערות")}</label>
                                    <textarea value={taskNotes} onChange={e => setTaskNotes(e.target.value)} rows={2}
                                        className="w-full bg-surface-muted border border-line rounded-control px-4 py-2 outline-none focus:ring-2 focus:ring-brand-text text-sm" />
                                </div>
                                </>)}
                            </div>

                            <div className="bg-surface-muted px-4 py-3 flex justify-between items-center border-t border-line flex-shrink-0">
                                <div>
                                    {selectedTaskId && canSetTasks && (
                                        <button onClick={handleDeleteTask} className="px-4 py-2 text-sm font-bold text-danger hover:bg-danger-soft rounded-control transition-colors flex items-center gap-1.5">
                                            <Trash2 className="h-4 w-4" aria-hidden />{tx("מחק")}
                                        </button>
                                    )}
                                </div>
                                <div className="flex gap-3">
                                    <button onClick={() => setIsTaskModalOpen(false)} className="px-5 py-2 text-sm font-bold text-ink-muted hover:bg-line rounded-control transition-colors">{tx("סגור")}</button>
                                    {canSetTasks && <button onClick={handleSaveTask} className="px-6 py-2 text-sm font-bold text-on-brand bg-brand shadow-raised hover:bg-brand-hover hover:-translate-y-0.5 rounded-control transition-all">
                                        {selectedTaskId ? tx("שמור שינויים") : taskKind === "break" ? tx("הוסף ליומן") : tx("הוסף משימה")}
                                    </button>}
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Holiday popup */}
                {holidayPopup && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/40 backdrop-blur-sm p-4 animate-in fade-in duration-200" onClick={() => setHolidayPopup(null)}>
                        <div className="bg-white rounded-dialog shadow-overlay p-6 max-w-xs w-full text-center animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                            <div className="text-4xl mb-2">{holidayPopup.emoji}</div>
                            <h3 className="text-lg font-bold text-ink mb-1">{holidayPopup.name}</h3>
                            <p className="text-sm text-ink-muted mb-4">{holidayPopup.info}</p>
                            <div className="flex gap-2">
                                <button
                                    onClick={() => { toggleHolidays(); setHolidayPopup(null); }}
                                    className="flex-1 py-2 rounded-control text-sm border border-line text-ink-muted hover:bg-surface-muted transition-colors"
                                >
                                    {tx("הסתר חגים")}
                                </button>
                                <button
                                    onClick={() => setHolidayPopup(null)}
                                    className="flex-1 py-2 rounded-control text-sm bg-brand text-on-brand font-semibold hover:bg-ink-muted transition-colors"
                                >
                                    {tx("סגור")}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Mobile FAB */}
                <button
                    data-tour="appointment-new"
                    className="fixed bottom-28 end-4 z-40 sm:hidden w-14 h-14 bg-brand text-on-brand rounded-full shadow-overlay flex items-center justify-center text-3xl font-light active:scale-95 transition-transform"
                    aria-label={tx("הוספת תור")}
                    onClick={() => openNewAppointmentNow(mobileDayList ? viewDate : undefined)}
                >
                    +
                </button>

                <PaymentModal
                    isOpen={isPaymentModalOpen}
                    onClose={() => setIsPaymentModalOpen(false)}
                    onSuccess={handlePaymentSuccess}
                    appointment={paymentAppt}
                />

                {depositToConfirm && (
                    <DepositConfirmModal deposit={depositToConfirm} onClose={() => setDepositToConfirm(null)}
                        onConfirmed={() => { loadData(); showToast(tx("המקדמה אושרה")); }} />
                )}

                {/* Past-date confirmation dialog */}
                {dragConfirm && (
                    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-ink/40">
                        <div className="bg-white rounded-card shadow-overlay w-full max-w-sm mx-4 overflow-hidden">
                            <div className="bg-brand-soft border-b border-brand/25 px-5 py-4 flex items-start gap-3">
                                <CalendarDays className="h-6 w-6 shrink-0 mt-0.5 text-brand-text" aria-hidden />
                                <div>
                                    <div className="font-bold text-brand-text text-base">{tx("אישור הזזת תור")}</div>
                                    <div className="text-sm text-brand-text mt-1 whitespace-pre-line">{dragConfirm.label}</div>
                                </div>
                            </div>
                            <div className="flex gap-3 px-5 py-4">
                                <button onClick={dragConfirm.onCancel}
                                    className="flex-1 py-2.5 rounded-control border border-line text-ink font-semibold text-sm hover:bg-surface-muted transition-colors">
                                    {tx("ביטול")}
                                </button>
                                <button onClick={dragConfirm.onConfirm}
                                    className="flex-1 py-2.5 rounded-control bg-brand hover:bg-brand-hover text-on-brand font-bold text-sm transition-colors">
                                    {tx("כן, הזז תור")}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {pastDateConfirm && (
                    <div className="fixed inset-0 z-9999 flex items-center justify-center bg-ink/40">
                        <div className="bg-white rounded-card shadow-overlay w-full max-w-sm mx-4 overflow-hidden">
                            <div className="bg-warning-soft border-b border-warning/25 px-5 py-4 flex items-start gap-3">
                                <TriangleAlert className="w-6 h-6 mt-0.5 shrink-0 text-warning" aria-hidden />
                                <div>
                                    <div className="font-bold text-warning text-base">{tx("תאריך שעבר")}</div>
                                    <div className="text-sm text-warning mt-1">
                                        {tx("התאריך שבחרת כבר עבר. האם אתה בטוח שברצונך לשמור תור בעבר?")}
                                    </div>
                                </div>
                            </div>
                            <div className="flex gap-3 px-5 py-4">
                                <button
                                    onClick={pastDateConfirm.onCancel}
                                    className="flex-1 py-2.5 rounded-control border border-line text-ink font-semibold text-sm hover:bg-surface-muted transition-colors"
                                >
                                    {tx("ביטול")}
                                </button>
                                <button
                                    onClick={pastDateConfirm.onConfirm}
                                    className="flex-1 py-2.5 rounded-control bg-warning hover:bg-warning/90 text-white font-bold text-sm transition-colors"
                                >
                                    {tx("כן, שמור בכל זאת")}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

            </AppShell>
        </RequireAuth>
    );
}
