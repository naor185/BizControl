// The services' icons — the pictures and their names, one entry per key of ./resolve.ts (the engine that picks them).
// Lucide's line icons, the system's own (same stroke everywhere); the few a beauty / tattoo business needs and Lucide
// lacks are drawn here in its style (24×24, round lines) with createLucideIcon, so they look like the rest.
import type { LucideIcon } from "lucide-react";
import {
    Accessibility, Activity, Aperture, Apple, Baby, Bath, BedSingle, BicepsFlexed, Bike, Bone, BookOpen, Brain, Briefcase,
    Brush, CalendarDays, Camera, Car, CarFront, Cat, ClipboardCheck, ClipboardList, ConciergeBell, Crown, Dog, Droplet,
    Droplets, Dumbbell, Ear, Eraser, Eye, Feather, Flame, Flower, Flower2, Footprints, Gem, Gift, GraduationCap, Hand,
    HandHeart, Handshake, Heart, HeartHandshake, HeartPulse, Hexagon, House, Image, Layers, LayoutGrid, Leaf, Lightbulb,
    MessagesSquare, Package, Paintbrush, Palette, PawPrint, PenLine, PenTool, PersonStanding, Pill, Presentation, Salad,
    ScanFace, Scissors, Smile, Snowflake, Sparkle, Sparkles, SprayCan, Star, Stethoscope, Sun, Syringe, Target, TestTube,
    Timer, TrendingUp, Trophy, Type, UserRound, Users, Utensils, Video, Waves, Weight, Wind, Wrench, Zap, Bandage,
    createLucideIcon,
} from "lucide-react";
import { intl } from "@/lib/i18n";
import { DOMAINS, ICONS_BY_DOMAIN, type Domain, type IconKey } from "./resolve";

// ── drawn here, in Lucide's style ──────────────────────────────────────────────────────────────────────────────────
const NailPolish = createLucideIcon("nail-polish", [
    ["rect", { x: "6", y: "11", width: "12", height: "10", rx: "2", key: "a" }],
    ["path", { d: "M9 11V8h6v3", key: "b" }],
    ["rect", { x: "10", y: "2", width: "4", height: "6", rx: "1", key: "c" }],
    ["path", { d: "M9.5 15v2.5", key: "d" }],
]);
const Eyelash = createLucideIcon("eyelash", [
    ["path", { d: "M3 10c2.5 3.3 5.5 5 9 5s6.5-1.7 9-5", key: "a" }],
    ["path", { d: "M12 15v3.5", key: "b" }],
    ["path", { d: "m7.6 13.9-1.5 2.9", key: "c" }],
    ["path", { d: "m16.4 13.9 1.5 2.9", key: "d" }],
    ["path", { d: "m4.6 12.1-2 2", key: "e" }],
    ["path", { d: "m19.4 12.1 2 2", key: "f" }],
]);
const HairDryer = createLucideIcon("hair-dryer", [
    ["path", { d: "M7 3h8l5 2v4l-5 2H7a4 4 0 0 1 0-8z", key: "a" }],
    ["circle", { cx: "7", cy: "7", r: "1.5", key: "b" }],
    ["path", { d: "m9 11 1.4 8.6a1.2 1.2 0 0 0 1.2 1h.9a1.2 1.2 0 0 0 1.2-1.3L13 11", key: "c" }],
]);
const Razor = createLucideIcon("razor", [
    ["rect", { x: "4", y: "3", width: "16", height: "5", rx: "1.5", key: "a" }],
    ["path", { d: "M7 5.5h10", key: "b" }],
    ["path", { d: "M12 8v13", key: "c" }],
    ["path", { d: "M10.5 14h3", key: "d" }],
    ["path", { d: "M10.5 17h3", key: "e" }],
]);
const TattooPen = createLucideIcon("tattoo-pen", [
    ["path", { d: "m14 4 4 4-9 9-4-4z", key: "a" }],
    ["path", { d: "m16 2 6 6", key: "b" }],
    ["path", { d: "m9.5 10.5 4 4", key: "c" }],
    ["path", { d: "m7 15-4 4", key: "d" }],
]);
const Nose = createLucideIcon("nose", [
    ["path", { d: "M14 3c-.5 4-2.5 8-5.5 11a2.5 2.5 0 0 0 2.5 3.5h2", key: "a" }],
    ["circle", { cx: "15.5", cy: "17.5", r: "2", key: "b" }],
]);
const Hoop = createLucideIcon("hoop", [
    ["path", { d: "M15.9 5.2A7 7 0 1 1 8.1 5.2", key: "a" }],
    ["circle", { cx: "12", cy: "4", r: "2", key: "b" }],
]);

type Info = { icon: LucideIcon; he: string; en: string };

/** Every key's picture and name (Hebrew / English — a table of its own, like the business types) */
export const ICON_INFO: Record<IconKey, Info> = {
    // tattoo
    "tattoo": { icon: TattooPen, he: "קעקוע", en: "Tattoo" },
    "fine-line": { icon: Feather, he: "פיין ליין", en: "Fine line" },
    "realism": { icon: Image, he: "ריאליזם", en: "Realism" },
    "blackwork": { icon: Droplet, he: "בלאקוורק", en: "Blackwork" },
    "geometric": { icon: Hexagon, he: "גיאומטרי", en: "Geometric" },
    "color-tattoo": { icon: Palette, he: "קעקוע צבעוני", en: "Color tattoo" },
    "lettering": { icon: Type, he: "כיתוב", en: "Lettering" },
    "cover-up": { icon: Layers, he: "כיסוי", en: "Cover-up" },
    "tattoo-removal": { icon: Eraser, he: "הסרת קעקוע", en: "Tattoo removal" },
    "design": { icon: PenTool, he: "עיצוב וסקיצה", en: "Design" },
    "touch-up": { icon: PenLine, he: "תיקון ורענון", en: "Touch-up" },
    // piercing
    "ear": { icon: Ear, he: "פירסינג באוזן", en: "Ear piercing" },
    "nose": { icon: Nose, he: "נזם", en: "Nose" },
    "hoop": { icon: Hoop, he: "טבעת פירסינג", en: "Piercing ring" },
    "jewelry": { icon: Gem, he: "תכשיט", en: "Jewelry" },
    // nails
    "nail-polish": { icon: NailPolish, he: "לק ג'ל", en: "Gel polish" },
    "manicure": { icon: Hand, he: "מניקור", en: "Manicure" },
    "pedicure": { icon: Footprints, he: "פדיקור", en: "Pedicure" },
    // beauty
    "face": { icon: ScanFace, he: "טיפול פנים", en: "Facial" },
    "lotus": { icon: Flower2, he: "אסתטיקה", en: "Aesthetics" },
    "injection": { icon: Syringe, he: "הזרקה", en: "Injection" },
    "drops": { icon: Droplets, he: "לחות", en: "Hydration" },
    "glow": { icon: Sparkles, he: "הבהרה וזוהר", en: "Glow" },
    "spray-tan": { icon: SprayCan, he: "שיזוף בהתזה", en: "Spray tan" },
    "makeup": { icon: Brush, he: "איפור", en: "Makeup" },
    "sun": { icon: Sun, he: "שיזוף", en: "Tanning" },
    // lashes & brows
    "eyelash": { icon: Eyelash, he: "ריסים", en: "Lashes" },
    "brows": { icon: Eye, he: "גבות", en: "Brows" },
    // laser
    "laser": { icon: Zap, he: "לייזר", en: "Laser" },
    "ipl": { icon: Sparkle, he: "IPL ופיגמנטציה", en: "IPL" },
    "cryo": { icon: Snowflake, he: "קריו", en: "Cryo" },
    // fitness
    "dumbbell": { icon: Dumbbell, he: "אימון אישי", en: "Personal training" },
    "strength": { icon: BicepsFlexed, he: "כוח וחיטוב", en: "Strength" },
    "cardio": { icon: HeartPulse, he: "אירובי", en: "Cardio" },
    "spinning": { icon: Bike, he: "ספינינג", en: "Spinning" },
    "hiit": { icon: Timer, he: "אינטרוולים", en: "HIIT" },
    "challenge": { icon: Trophy, he: "אתגר", en: "Challenge" },
    "training-plan": { icon: ClipboardList, he: "תוכנית אימון", en: "Training plan" },
    // pilates & yoga
    "pilates": { icon: PersonStanding, he: "פילאטיס ויוגה", en: "Pilates & yoga" },
    "reformer": { icon: BedSingle, he: "מכשירים", en: "Reformer" },
    "meditation": { icon: Flower, he: "מדיטציה", en: "Meditation" },
    "breathing": { icon: Wind, he: "נשימות", en: "Breathing" },
    // hair
    "scissors": { icon: Scissors, he: "תספורת", en: "Haircut" },
    "hair-dryer": { icon: HairDryer, he: "פן", en: "Blow-dry" },
    "hair-color": { icon: Paintbrush, he: "צבע לשיער", en: "Hair color" },
    "straightening": { icon: Waves, he: "החלקה וטיפול", en: "Straightening" },
    // barber
    "razor": { icon: Razor, he: "זקן וגילוח", en: "Beard & shave" },
    // spa
    "massage": { icon: HandHeart, he: "עיסוי", en: "Massage" },
    "bath": { icon: Bath, he: "אמבטיה וג'קוזי", en: "Bath" },
    "sauna": { icon: Flame, he: "סאונה", en: "Sauna" },
    // physio
    "physio": { icon: Activity, he: "פיזיותרפיה", en: "Physiotherapy" },
    "rehab": { icon: Bone, he: "שיקום", en: "Rehab" },
    "balance": { icon: Accessibility, he: "שיווי משקל", en: "Balance" },
    "sports-injury": { icon: Bandage, he: "פציעות ספורט", en: "Sports injury" },
    // nutrition
    "nutrition": { icon: Apple, he: "תזונה", en: "Nutrition" },
    "meal-plan": { icon: Salad, he: "תפריט", en: "Meal plan" },
    "weight": { icon: Weight, he: "שקילה", en: "Weigh-in" },
    "meal": { icon: Utensils, he: "ארוחות", en: "Meals" },
    // health
    "medical": { icon: Stethoscope, he: "בדיקה רפואית", en: "Medical" },
    "pill": { icon: Pill, he: "תרופות ותוספים", en: "Medication" },
    "lab-test": { icon: TestTube, he: "בדיקת מעבדה", en: "Lab test" },
    "natural": { icon: Leaf, he: "טיפול טבעי", en: "Natural therapy" },
    // dental
    "dental": { icon: Smile, he: "שיניים", en: "Dental" },
    // psychology
    "therapy": { icon: Brain, he: "טיפול רגשי", en: "Therapy" },
    "support": { icon: HeartHandshake, he: "ליווי", en: "Coaching" },
    // photo
    "camera": { icon: Camera, he: "צילום", en: "Photography" },
    "studio": { icon: Aperture, he: "סטודיו", en: "Studio" },
    "video": { icon: Video, he: "וידאו", en: "Video" },
    // education
    "course": { icon: GraduationCap, he: "קורס", en: "Course" },
    "lesson": { icon: BookOpen, he: "שיעור", en: "Lesson" },
    "workshop": { icon: Presentation, he: "סדנה", en: "Workshop" },
    // business
    "business": { icon: Briefcase, he: "ייעוץ עסקי", en: "Business" },
    "partnership": { icon: Handshake, he: "ליווי עסקי", en: "Partnership" },
    "growth": { icon: TrendingUp, he: "צמיחה", en: "Growth" },
    "idea": { icon: Lightbulb, he: "רעיונות", en: "Ideas" },
    "goals": { icon: Target, he: "מטרות", en: "Goals" },
    // pets
    "pets": { icon: PawPrint, he: "בעלי חיים", en: "Pets" },
    "dog": { icon: Dog, he: "כלבים", en: "Dogs" },
    "cat": { icon: Cat, he: "חתולים", en: "Cats" },
    // car
    "car": { icon: Car, he: "רכב", en: "Car" },
    "car-wash": { icon: CarFront, he: "שטיפת רכב", en: "Car wash" },
    "repair": { icon: Wrench, he: "טיפול ותיקון", en: "Repair" },
    // general
    "general": { icon: ConciergeBell, he: "שירות", en: "Service" },
    "meeting": { icon: CalendarDays, he: "פגישה", en: "Meeting" },
    "consult": { icon: MessagesSquare, he: "ייעוץ", en: "Consultation" },
    "checkup": { icon: ClipboardCheck, he: "ביקורת", en: "Follow-up" },
    "star": { icon: Star, he: "VIP", en: "VIP" },
    "other": { icon: LayoutGrid, he: "אחר", en: "Other" },
    "gift": { icon: Gift, he: "שובר מתנה", en: "Gift card" },
    "package": { icon: Package, he: "חבילה", en: "Package" },
    "user": { icon: UserRound, he: "אישי", en: "Private" },
    "users": { icon: Users, he: "קבוצה", en: "Group" },
    "heart": { icon: Heart, he: "זוגי", en: "Couples" },
    "crown": { icon: Crown, he: "כלה", en: "Bridal" },
    "home": { icon: House, he: "ביקור בית", en: "Home visit" },
    "baby": { icon: Baby, he: "ילדים", en: "Kids" },
};

/** The fields — the picker's groups */
export const DOMAIN_LABEL: Record<Domain, { he: string; en: string }> = {
    tattoo: { he: "קעקועים", en: "Tattoo" }, piercing: { he: "פירסינג", en: "Piercing" }, nails: { he: "ציפורניים", en: "Nails" },
    beauty: { he: "טיפולי יופי ואסתטיקה", en: "Beauty & aesthetics" }, lashes: { he: "ריסים וגבות", en: "Lashes & brows" },
    laser: { he: "לייזר", en: "Laser" }, fitness: { he: "כושר ואימונים", en: "Fitness" }, pilates: { he: "פילאטיס, יוגה ותנועה", en: "Pilates, yoga & movement" },
    hair: { he: "מספרה ועיצוב שיער", en: "Hair" }, barber: { he: "ברברשופ", en: "Barbershop" }, spa: { he: "ספא ועיסוי", en: "Spa & massage" },
    physio: { he: "פיזיותרפיה", en: "Physiotherapy" }, nutrition: { he: "תזונה", en: "Nutrition" }, health: { he: "בריאות", en: "Health" },
    dental: { he: "שיניים", en: "Dental" }, psychology: { he: "טיפול וליווי", en: "Therapy & coaching" }, photo: { he: "צילום", en: "Photography" },
    education: { he: "הדרכה וקורסים", en: "Courses & lessons" }, business: { he: "ייעוץ עסקי", en: "Business" }, pets: { he: "בעלי חיים", en: "Pets" },
    car: { he: "רכב", en: "Car" }, general: { he: "שירותים כלליים", en: "General" },
};

const english = () => intl() === "en-GB";
export const iconLabel = (key: IconKey) => (english() ? ICON_INFO[key].en : ICON_INFO[key].he);
export const domainLabel = (d: Domain) => (english() ? DOMAIN_LABEL[d].en : DOMAIN_LABEL[d].he);

/** The picker's groups, the business's own field first */
export function iconGroups(first?: Domain | null): { domain: Domain; keys: IconKey[] }[] {
    const order = first ? [first, ...DOMAINS.filter(d => d !== first)] : DOMAINS;
    return order.map(domain => ({ domain, keys: [...ICONS_BY_DOMAIN[domain]] as IconKey[] }));
}
